import time
import psutil
import os
import json
import mlx.core as mx
from mlx_lm import load, generate

# --- CONFIGURACIÓN DEL TEST ---
MODEL_REPO = "mlx-community/Qwen2.5-14B-Instruct-4bit"

# Simulamos un Prompt Real de TaskFlow AI
# Inyectamos el "Schema" mental que el modelo debe respetar para que React funcione.
PROMPT_TEST = """<|im_start|>system
Actúa como el motor 'TaskFlow Engine'. Tu única función es generar estructuras JSON válidas para renderizar interfaces de usuario. NO expliques nada. Solo devuelve el JSON.

El esquema de salida debe ser estrictamente:
{
  "workspace_title": "string",
  "theme": "blue" | "green" | "purple",
  "widgets": [
    {
      "id": "unique_id",
      "type": "kanban" | "data_table",
      "title": "string",
      "content": { ... estructura variable según tipo ... }
    }
  ]
}
<|im_end|>
<|im_start|>user
Contexto: Estudiante de Ingeniería Informática.
Necesidad: "Quiero organizar la planificación de mi TFG. Necesito un Kanban con el flujo de desarrollo de software y una Tabla para controlar la bibliografía y papers que voy leyendo."

Instrucción: Genera el workspace con esos 2 widgets rellenos con al menos 3 datos de ejemplo realistas para un proyecto de IA.
<|im_end|>
<|im_start|>assistant
"""

class PerformanceMonitor:
    def __init__(self):
        self.process = psutil.Process(os.getpid())
        self.start_ram = 0

    def start_measure(self):
        mx.metal.clear_cache()
        self.start_ram = self.process.memory_info().rss / (1024 * 1024) # MB

    def get_ram_usage(self):
        current_ram = self.process.memory_info().rss / (1024 * 1024)
        return current_ram - self.start_ram

def run_benchmark():
    print(f"Iniciando Stress Test para TaskFlow AI Engine")
    print(f"Modelo: {MODEL_REPO}")
    print(f"Generación de JSON Estructurado Complejo")
    print("-" * 60)

    monitor = PerformanceMonitor()
    
    # 1. COLD START
    print("\n[1/4] Carga del Modelo en Memoria...")
    monitor.start_measure()
    start_load = time.perf_counter()
    
    model, tokenizer = load(MODEL_REPO, tokenizer_config={"trust_remote_code": True})
    
    end_load = time.perf_counter()
    ram_usage = monitor.get_ram_usage()
    print(f"Ready en: {end_load - start_load:.2f}s | RAM extra: {ram_usage:.2f} MB")

    # 2. INFERENCIA
    print("\n[2/4] Generando Workspace de Prueba...")
    start_gen = time.perf_counter()
    
    # Aumentamos max_tokens porque un JSON con 2 widgets ocupa bastante espacio
    response = generate(
        model, 
        tokenizer, 
        prompt=PROMPT_TEST, 
        max_tokens=2048, 
        verbose=False 
    )
    
    end_gen = time.perf_counter()
    total_gen_time = end_gen - start_gen
    token_count = len(tokenizer.encode(response))
    tps = token_count / total_gen_time

    print(f"Tiempo total: {total_gen_time:.2f}s")
    print(f"Tokens generados: {token_count}")
    print(f"Velocidad: {tps:.2f} tokens/seg")

    # 3. VALIDACIÓN DE CALIDAD (JSON PARSING)
    print("\n[3/4] Verificación de Integridad de Datos")
    is_valid_json = False
    try:
        # Intentamos parsear para ver si el modelo alucinó texto fuera del JSON
        data = json.loads(response)
        print("    JSON VÁLIDO. Estructura correcta.")
        print(f"   > Workspace: {data.get('workspace_title', 'Desconocido')}")
        print(f"   > Widgets generados: {len(data.get('widgets', []))}")
        is_valid_json = True
    except json.JSONDecodeError:
        print("❌ ERROR DE SINTAXIS JSON.")
        print("   El modelo incluyó texto extra o falló al cerrar llaves.")
        # Opcional: imprimir los primeros caracteres para debug
        print(f"   Inicio de respuesta: {response[:100]}...")

    # 4. DIAGNÓSTICO FINAL
    print("\n[4/4] Diagnóstico")
    print("-" * 60)
    
    threshold_tps = 20.0
    
    # Evaluación de Velocidad
    if tps > 35:
        speed_grade = "EXCELENTE (A+)"
    elif tps > 25:
        speed_grade = "BUENO (A)"
    elif tps > threshold_tps:
        speed_grade = "ACEPTABLE (B)"
    else:
        speed_grade = "LENTO (C-)"

    print(f"Rendimiento Motor: {speed_grade}")
    
    if is_valid_json and tps > threshold_tps:
        print("🎉 RESULTADO: El modelo Qwen2.5-14B es bueno para TaskFlow.")
        print("   Maneja lógica compleja y devuelve JSONs usables por React.")
        print("   TU MAQUINA SOPORTA BIEN EL MODELO.")
    elif not is_valid_json:
        print("⚠️ ALERTA: El modelo es rápido, pero 'tonto' con la sintaxis JSON.")
        print("   Solución: Necesitaremos 'Guidance' o gramáticas estrictas en el backend.")
    else:
        print("⚠️ ALERTA: El modelo es preciso pero lento.")
        print("   Solución: Considerar bajar a la versión de 7B o cuantización de 3-bit.")

if __name__ == "__main__":
    run_benchmark()