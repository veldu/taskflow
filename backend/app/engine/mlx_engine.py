import asyncio
import logging
import os
import time
from typing import Any, Dict, List, Optional, Union

logger = logging.getLogger(__name__)

DEFAULT_SPOTLIGHT_MODEL_PATH = "mlx-community/Qwen2.5-7B-Instruct-4bit"
DEFAULT_CREATE_MODEL_PATH = "mlx-community/Qwen2.5-14B-Instruct-4bit"


def get_spotlight_model_path() -> str:
    configured_spotlight = os.getenv("TASKFLOW_MLX_SPOTLIGHT_MODEL", "").strip()
    if configured_spotlight:
        return configured_spotlight

    legacy_model = os.getenv("TASKFLOW_MLX_MODEL", "").strip()
    if legacy_model:
        return legacy_model

    return DEFAULT_SPOTLIGHT_MODEL_PATH


def get_create_model_path() -> str:
    configured_create = os.getenv("TASKFLOW_MLX_CREATE_MODEL", "").strip()
    if configured_create:
        return configured_create
    return DEFAULT_CREATE_MODEL_PATH


class _MLXModelEngine:
    """
    Handle independiente por modelo con carga lazy y TTL propio.
    """

    def __init__(self, model_path: str, ttl_seconds: int = 600):
        self.model_path = model_path
        self.model: Optional[Any] = None
        self.tokenizer: Optional[Any] = None
        self.last_used_time: float = 0.0
        self.ttl_seconds = ttl_seconds
        self.lock = asyncio.Lock()
        self.ttl_task: Optional[asyncio.Task] = None

    async def _load_model_if_needed(self) -> None:
        if self.model is None or self.tokenizer is None:
            from mlx_lm import load

            logger.info("Cargando el modelo MLX %s en memoria unificada...", self.model_path)
            self.model, self.tokenizer = await asyncio.to_thread(load, self.model_path)
            logger.info("Modelo MLX %s cargado correctamente.", self.model_path)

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
                    logger.info("Modelo MLX %s inactivo por %.1fs. Descargando.", self.model_path, idle_time)
                    self.model = None
                    self.tokenizer = None
                    self.ttl_task = None
                    break

    async def unload(self, reason: str = "") -> None:
        async with self.lock:
            if self.model is None and self.tokenizer is None:
                return

            if reason:
                logger.info("Descargando modelo MLX %s. Motivo: %s", self.model_path, reason)
            else:
                logger.info("Descargando modelo MLX %s.", self.model_path)

            self.model = None
            self.tokenizer = None
            self.last_used_time = 0.0

            if self.ttl_task is not None:
                self.ttl_task.cancel()
                self.ttl_task = None

    async def generate_response(
        self,
        prompt: Union[str, List[Dict[str, str]]],
        max_tokens: int = 512,
        temperature: float = 0.1,
    ) -> str:
        async with self.lock:
            await self._load_model_if_needed()
            self.last_used_time = time.time()

            resolved_prompt = prompt
            if isinstance(resolved_prompt, list):
                resolved_prompt = self.tokenizer.apply_chat_template(
                    resolved_prompt,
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
                    max_tokens=max_tokens,
                    sampler=make_sampler(temp=temperature),
                )

            try:
                return await asyncio.to_thread(_sync_generate)
            finally:
                self.last_used_time = time.time()

    async def warmup(self) -> None:
        warmup_messages = [
            {"role": "system", "content": "You are performing a model warmup. Reply with a single token."},
            {"role": "user", "content": "Warm up."},
        ]
        await self.generate_response(warmup_messages, max_tokens=1, temperature=0.0)


class MLXEngineRegistry:
    """
    Registry ligero de engines MLX por model_path.
    """

    def __init__(self, ttl_seconds: int = 600):
        self.ttl_seconds = ttl_seconds
        self._engines: Dict[str, _MLXModelEngine] = {}
        self._registry_lock = asyncio.Lock()
        self._residency_lock = asyncio.Lock()

    async def _get_engine(self, model_path: Optional[str] = None) -> _MLXModelEngine:
        target_model_path = (model_path or get_spotlight_model_path()).strip()
        if not target_model_path:
            target_model_path = get_spotlight_model_path()

        cached_engine = self._engines.get(target_model_path)
        if cached_engine is not None:
            return cached_engine

        async with self._registry_lock:
            cached_engine = self._engines.get(target_model_path)
            if cached_engine is None:
                cached_engine = _MLXModelEngine(target_model_path, ttl_seconds=self.ttl_seconds)
                self._engines[target_model_path] = cached_engine
            return cached_engine

    async def generate_response(
        self,
        prompt: Union[str, List[Dict[str, str]]],
        max_tokens: int = 512,
        temperature: float = 0.1,
        model_path: Optional[str] = None,
    ) -> str:
        async with self._residency_lock:
            model_engine = await self._get_engine(model_path=model_path)
            await self._unload_other_engines(target_model_path=model_engine.model_path)
            return await model_engine.generate_response(
                prompt,
                max_tokens=max_tokens,
                temperature=temperature,
            )

    async def generate_response_with_fallback(
        self,
        prompt: Union[str, List[Dict[str, str]]],
        *,
        max_tokens: int = 512,
        temperature: float = 0.1,
        primary_model_path: str,
        fallback_model_path: Optional[str] = None,
    ) -> str:
        try:
            return await self.generate_response(
                prompt,
                max_tokens=max_tokens,
                temperature=temperature,
                model_path=primary_model_path,
            )
        except Exception as primary_exc:
            clean_fallback = (fallback_model_path or "").strip()
            if not clean_fallback or clean_fallback == primary_model_path:
                raise

            logger.warning(
                "Modelo MLX primario %s falló. Reintentando con fallback %s. Error: %s",
                primary_model_path,
                clean_fallback,
                primary_exc,
            )
            return await self.generate_response(
                prompt,
                max_tokens=max_tokens,
                temperature=temperature,
                model_path=clean_fallback,
            )

    async def warmup(self, model_path: Optional[str] = None) -> None:
        async with self._residency_lock:
            model_engine = await self._get_engine(model_path=model_path)
            await self._unload_other_engines(target_model_path=model_engine.model_path)
            await model_engine.warmup()

    async def unload_model(self, model_path: Optional[str]) -> None:
        clean_model_path = (model_path or "").strip()
        if not clean_model_path:
            return

        async with self._residency_lock:
            model_engine = self._engines.get(clean_model_path)
            if model_engine is None:
                return
            await model_engine.unload(reason="explicit release after request completion")

    async def _unload_other_engines(self, target_model_path: str) -> None:
        for model_path, model_engine in self._engines.items():
            if model_path == target_model_path:
                continue
            await model_engine.unload(
                reason="single-resident policy before activating {target}".format(
                    target=target_model_path,
                )
            )


engine = MLXEngineRegistry()
