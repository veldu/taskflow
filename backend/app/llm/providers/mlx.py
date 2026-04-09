import asyncio
import logging
import os
import time
from typing import Any, AsyncGenerator, Dict, List, Optional

from app.llm.types import LLMRequest, LLMResult, LLMStreamChunk, LLMUsage

logger = logging.getLogger(__name__)

DEFAULT_SPOTLIGHT_MODEL_NAME = "mlx-community/Qwen2.5-7B-Instruct-4bit"
DEFAULT_CREATE_MODEL_NAME = "mlx-community/Qwen2.5-14B-Instruct-4bit"


def get_spotlight_model_name() -> str:
    configured_spotlight = os.getenv("TASKFLOW_LLM_SPOTLIGHT_MODEL", "").strip()
    if configured_spotlight:
        return configured_spotlight

    legacy_spotlight = os.getenv("TASKFLOW_MLX_SPOTLIGHT_MODEL", "").strip()
    if legacy_spotlight:
        return legacy_spotlight

    legacy_model = os.getenv("TASKFLOW_MLX_MODEL", "").strip()
    if legacy_model:
        return legacy_model

    return DEFAULT_SPOTLIGHT_MODEL_NAME


def get_create_model_name() -> str:
    configured_create = os.getenv("TASKFLOW_LLM_CREATE_MODEL", "").strip()
    if configured_create:
        return configured_create

    legacy_create = os.getenv("TASKFLOW_MLX_CREATE_MODEL", "").strip()
    if legacy_create:
        return legacy_create

    return DEFAULT_CREATE_MODEL_NAME


class _MLXModelHandle:
    def __init__(self, model_name: str, ttl_seconds: int = 600):
        self.model_name = model_name
        self.model: Optional[Any] = None
        self.tokenizer: Optional[Any] = None
        self.last_used_time: float = 0.0
        self.ttl_seconds = ttl_seconds
        self.lock = asyncio.Lock()
        self.ttl_task: Optional[asyncio.Task] = None

    async def _load_model_if_needed(self) -> None:
        if self.model is None or self.tokenizer is None:
            from mlx_lm import load

            logger.info("Cargando el modelo MLX %s en memoria unificada...", self.model_name)
            self.model, self.tokenizer = await asyncio.to_thread(load, self.model_name)
            logger.info("Modelo MLX %s cargado correctamente.", self.model_name)

            task_is_done = self.ttl_task.done() if self.ttl_task else True
            if self.ttl_task is None or task_is_done:
                self.ttl_task = asyncio.create_task(self._ttl_monitor())

    async def _ttl_monitor(self) -> None:
        while True:
            await asyncio.sleep(60)

            async with self.lock:
                if self.model is None:
                    break

                idle_time = time.time() - self.last_used_time
                if idle_time > self.ttl_seconds:
                    logger.info("Modelo MLX %s inactivo por %.1fs. Descargando.", self.model_name, idle_time)
                    self.model = None
                    self.tokenizer = None
                    self.ttl_task = None
                    break

    async def unload(self, reason: str = "") -> None:
        async with self.lock:
            if self.model is None and self.tokenizer is None:
                return

            if reason:
                logger.info("Descargando modelo MLX %s. Motivo: %s", self.model_name, reason)
            else:
                logger.info("Descargando modelo MLX %s.", self.model_name)

            self.model = None
            self.tokenizer = None
            self.last_used_time = 0.0

            if self.ttl_task is not None:
                self.ttl_task.cancel()
                self.ttl_task = None

    async def generate(self, request: LLMRequest) -> LLMResult:
        async with self.lock:
            await self._load_model_if_needed()
            self.last_used_time = time.time()

            prompt_messages = [message.model_dump() for message in request.messages]
            resolved_prompt = self.tokenizer.apply_chat_template(
                prompt_messages,
                tokenize=False,
                add_generation_prompt=True,
            )

            def _sync_generate() -> str:
                from mlx_lm import generate
                from mlx_lm.sample_utils import make_sampler

                return generate(
                    self.model,
                    self.tokenizer,
                    prompt=resolved_prompt,
                    max_tokens=request.options.max_tokens,
                    sampler=make_sampler(temp=request.options.temperature),
                )

            try:
                text = await asyncio.to_thread(_sync_generate)
            finally:
                self.last_used_time = time.time()

            return LLMResult(
                text=text,
                finish_reason="stop",
                usage=LLMUsage(),
            )


class MLXProvider:
    def __init__(self, ttl_seconds: int = 600):
        self.ttl_seconds = ttl_seconds
        self._engines: Dict[str, _MLXModelHandle] = {}
        self._registry_lock = asyncio.Lock()
        self._residency_lock = asyncio.Lock()

    async def _get_engine(self, model_name: str) -> _MLXModelHandle:
        target_model_name = (model_name or get_spotlight_model_name()).strip()
        if not target_model_name:
            target_model_name = get_spotlight_model_name()

        cached_engine = self._engines.get(target_model_name)
        if cached_engine is not None:
            return cached_engine

        async with self._registry_lock:
            cached_engine = self._engines.get(target_model_name)
            if cached_engine is None:
                cached_engine = _MLXModelHandle(target_model_name, ttl_seconds=self.ttl_seconds)
                self._engines[target_model_name] = cached_engine
            return cached_engine

    async def generate(self, request: LLMRequest) -> LLMResult:
        async with self._residency_lock:
            model_engine = await self._get_engine(request.model_name)
            target_model_name = getattr(
                model_engine,
                "model_name",
                getattr(model_engine, "model_path", request.model_name),
            )
            await self._unload_other_engines(target_model_name=target_model_name)
            return await model_engine.generate(request)

    async def stream(self, request: LLMRequest) -> AsyncGenerator[LLMStreamChunk, None]:
        result = await self.generate(request)
        yield LLMStreamChunk(
            delta=result.text,
            done=True,
            result=result,
        )

    async def release(self, model_name: Optional[str] = None) -> None:
        clean_model_name = (model_name or "").strip()

        async with self._residency_lock:
            if clean_model_name:
                model_engine = self._engines.get(clean_model_name)
                if model_engine is None:
                    return
                await model_engine.unload(reason="explicit release after request completion")
                return

            for model_engine in self._engines.values():
                await model_engine.unload(reason="explicit release of all models")

    async def _unload_other_engines(self, target_model_name: str) -> None:
        for model_name, model_engine in self._engines.items():
            if model_name == target_model_name:
                continue
            await model_engine.unload(
                reason="single-resident policy before activating {target}".format(
                    target=target_model_name,
                )
            )
