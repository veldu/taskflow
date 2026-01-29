# Modelo Qwen 2.5 14B Instruct (versión cuantizada a 4-bit)

Se han ejecutado una serie de pruebas con el M4 pro y el modelo parece el correcto. Para probar su efinciencia en la máquina de quien instale el
repo, se deja el archivo de test:

```bash
backend/app/engine/tests/test_model_efficiency.py
```

## Pros

### Buena velocidad de lectura

En pruebas de lectura de propmts largos (10 000 caracteres) procesó a 193 tokens/segundo.

### Velociad de escritura decente

Se obtuvieron durante las pruebas mínimos de 25 tokens/segundo depués de leer un prompt muy largo.

Lo normal es que se mantuviese estable en 29 token/segundo con prompts no muy extensos.

Velocidad decente.

### RAM de sobra

Picos de 10GB de hasta los 24 que podemos optar.

## Contras

### Velocidad de escritura

Aunque es decente para tareas que conllevasen editar un workspace muy complejo podría demorarse más de lo esperado aunque necesitamos
su "inteligencia" de un modelo más o menos pesado.

Problemática: Ajustar velocidad vs precisión.

### Origen del Modelo:
Qwen es excelente, pero es de Alibaba. En temas extremadamente sensibles de cultura occidental o censura política muy específica, podría tener algún sesgo (aunque en ingeniería es irrelevante).

# Conlusión

El modelo parece cumplir con lo que el sistema necesita con un buen balance entre eficiencia vs calidad de respuesta.

Será el modelo con el que inicialmente trabajaremos.