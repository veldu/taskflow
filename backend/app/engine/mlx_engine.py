import asyncio
import time
import logging
import os
from typing import Optional, Any, Union, List, Dict

# mlx_lm genera outputs síncronos, por lo que bloquea el hilo principal si no se aísla
from mlx_lm import load, generate
from mlx_lm.sample_utils import make_sampler

logger = logging.getLogger(__name__)

class MLXEngine:
    """
    Singleton que gestiona el ciclo de vida del modelo LLM usando Apple MLX.
    Implementa un TTL (Time-To-Live) con recolección de basura segura 
    gracias a un asyncio.Lock para prevenir Segmentation Faults o cuelgues del kernel.
    """
    _instance: Optional['MLXEngine'] = None
    
    def __new__(cls, *args, **kwargs):
        if not cls._instance:
            cls._instance = super(MLXEngine, cls).__new__(cls, *args, **kwargs)
        return cls._instance
        
    def __init__(self):
        # Evitamos la reinicialización involuntaria del Singleton
        if hasattr(self, "_initialized") and self._initialized:
            return
            
        self._initialized = True
        self.default_model_path = os.getenv("TASKFLOW_MLX_MODEL", "mlx-community/Qwen2.5-7B-Instruct-4bit")
        self.model_path = self.default_model_path
        self.model: Optional[Any] = None
        self.tokenizer: Optional[Any] = None
        
        self.last_used_time: float = 0.0
        self.ttl_seconds: int = 600  # 10 minutos
        
        # Lock crucial para evitar la descarga de VRAM mientras se procesa inferencia
        self.lock = asyncio.Lock()
        
        self.ttl_task: Optional[asyncio.Task] = None

    async def _load_model_if_needed(self, model_path: Optional[str] = None):
        """
        Carga el modelo en memoria VRAM de Apple Silicon si no está cargado.
        Inicia la tarea de monitoreo TTL si no existe.
        """
        target_model_path = model_path or self.default_model_path
        if target_model_path != self.model_path:
            logger.info("Cambiando modelo MLX activo de %s a %s.", self.model_path, target_model_path)
            self.model = None
            self.tokenizer = None
            self.model_path = target_model_path

        if self.model is None or self.tokenizer is None:
            logger.info(f"Cargando el modelo {self.model_path} en memoria unificada (MLX)...")
            # to_thread es vital ya que load() puede ser lento y es bloqueante
            self.model, self.tokenizer = await asyncio.to_thread(load, self.model_path)
            logger.info("Modelo cargado exitosamente.")
            
            task_is_done = self.ttl_task.done() if self.ttl_task else True
            if self.ttl_task is None or task_is_done:
                self.ttl_task = asyncio.create_task(self._ttl_monitor())

    async def _ttl_monitor(self):
        """
        Tarea en segundo plano que monitorea el tiempo inactivo.
        Si se supera el TTL, adquiere el Lock y descarga el modelo para liberar VRAM.
        """
        while True:
            await asyncio.sleep(60)  # Verificamos cada minuto
            
            # Adquirimos el lock para no interferir con inferencias en curso
            async with self.lock:
                if self.model is not None:
                    idle_time = time.time() - self.last_used_time
                    if idle_time > self.ttl_seconds:
                        logger.info(f"Modelo inactivo por {idle_time:.1f}s. Descargando de VRAM.")
                        self.model = None
                        self.tokenizer = None
                        self.ttl_task = None
                        # Python Garbage Collector liberará los objetos, 
                        # y por ende MLX liberará la VRAM en Apple Silicon de inmediato.
                        break

    async def generate_response(
        self, 
        prompt: Union[str, List[Dict[str, str]]], 
        max_tokens: int = 512, 
        temperature: float = 0.1,
        model_path: Optional[str] = None,
    ) -> str:
        """
        Genera una respuesta en base a un prompt, bloqueando de forma segura
        la concurrencia y delegando el cómputo pesado a un thread externo (to_thread).
        Si el prompt es una lista de roles (dict), usa el tokenizer para aplicarle
        la plantilla nativa (apply_chat_template).
        """
        # Protegemos la carga, inferencia y posible descarga con un Lock
        async with self.lock:
            await self._load_model_if_needed(model_path=model_path)
            self.last_used_time = time.time()
            
            # Si nos pasan mensajes estructurados, delegamos al tokenizer
            if isinstance(prompt, list):
                prompt = self.tokenizer.apply_chat_template(
                    prompt, 
                    tokenize=False, 
                    add_generation_prompt=True
                )
            
            def _sync_generate():
                return generate(
                    self.model, 
                    self.tokenizer, 
                    prompt=prompt, 
                    max_tokens=max_tokens, 
                    sampler=make_sampler(temp=temperature)
                )
            
            response = ""
            try:
                # La inferencia dura varios segundos. DEBE ir a un hilo del threadpool 
                # para que FastAPI siga despachando el Event Loop principal, 
                # evitando el colapso del servidor.
                response = await asyncio.to_thread(_sync_generate)
            finally:
                # Renovamos el timestamp de último uso tras acabar la inferencia
                self.last_used_time = time.time()
                
            return response

    async def warmup(self):
        """
        Ejecuta una inferencia mínima para precargar el modelo y reducir la latencia
        del primer prompt real del usuario.
        """
        warmup_messages = [
            {"role": "system", "content": "You are performing a model warmup. Reply with a single token."},
            {"role": "user", "content": "Warm up."}
        ]
        await self.generate_response(warmup_messages, max_tokens=1, temperature=0.0)

# Creamos y exportamos la instancia global (Singleton)
engine = MLXEngine()
