# TaskFlow AI: Sovereign Productivity Workspace

![Status](https://img.shields.io/badge/Status-Development-blue)
![Platform](https://img.shields.io/badge/Platform-macOS_Silicon-lightgrey)
![License](https://img.shields.io/badge/License-MIT-green)

> **Entorno de trabajo "Local-First" potenciado por IA Generativa.**
> Privacidad absoluta. Cero datos en la nube. Tu productividad, soberana.

## 📖 Descripción del Proyecto

**TaskFlow AI** es una aplicación de escritorio diseñada para resolver el dilema de la privacidad en la era de la IA. Permite a los usuarios interactuar con modelos de lenguaje avanzados (LLMs) para gestionar tareas, redactar documentos y organizar su agenda, asegurando que **ningún dato sensible abandone el dispositivo**.

Este proyecto combina una arquitectura de interfaz moderna y fluida con un motor de inferencia neuronal optimizado para Apple Silicon.

### 🌟 Propuesta de Valor (TFG)
* **Privacidad por Diseño:** Arquitectura desconectada (Offline-first).
* **IA Soberana:** Ejecución de modelos SLM (Small Language Models) vía framework MLX.
* **Interfaz Líquida:** Estética "Liquid Glass" con feedback nativo.

---

## 🛠 Stack Tecnológico

### Arquitectura Híbrida
La aplicación sigue el patrón **Electron Sidecar**, donde la interfaz gráfica gestiona un subproceso oculto de Python que actúa como API local y motor de inferencia.

| Capa | Tecnología | Descripción |
| :--- | :--- | :--- |
| **Frontend** | Electron + React (Vite) | Runtime de escritorio y renderizado. |
| **Estilos** | TailwindCSS | Sistema de diseño y componentes. |
| **Backend** | Python + FastAPI | API REST local para orquestación lógica. |
| **IA Engine** | Apple MLX | Framework de arrays para inferencia eficiente en Apple Silicon. |
| **Base de Datos** | **SQLite** (JSON Mode) | Persistencia híbrida (Relacional + Documental). |

---

## ⚡️ Funcionalidades Core (MVP)

1.  **AIPrompt Widget (The Brain):** Orquestador central basado en lenguaje natural.
2.  **Smart Kanban:** Tablero de tareas dinámico que se autogestiona según el contexto.
3.  **RAG Editor:** Editor Markdown con capacidad de "Chat with PDF" local.
4.  **Local Context:** Persistencia inteligente en SQLite sin servidores externos.

---

## 🚀 Instalación y Desarrollo

### Prerrequisitos
* Node.js v18+
* Python 3.10+
* macOS con Apple Silicon (M1/M2/M3) *Requerido para MLX*.

### 1. Clonar repositorio
```bash
git clone [https://github.com/tu-usuario/taskflow-ai.git](https://github.com/tu-usuario/taskflow-ai.git)
cd taskflow-ai
```

### 2. Configurar Backend (Python)
```Bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
# Descargar modelos MLX (script de utilidad)
python -m app.engine.download_models
```

### 3. Configurar Frontend (Node)

```Bash
cd ../frontend
npm install
```

### 4. Ejecutar en Modo Desarrollo (Monorepo)

Desde la raíz del proyecto:

```Bash
npm run dev
```

Esto iniciará concurrentemente el servidor FastAPI (puerto 8000) y la ventana de Electron (Vite).

---

## 📂 Estructura de carpetas

```bash
/taskflow-ai  (Raíz del Monorepo)
│
├── /backend                 # EL CEREBRO (Python + FastAPI + MLX)
│   ├── /app
│   │   ├── /api             # Endpoints (Rutas de FastAPI)
│   │   │   └── v1/          # Versionado de API
│   │   ├── /core            # Configuración global (Vars de entorno, Loggers)
│   │   ├── /db              # Capa de Datos (SQLite)
│   │   │   ├── database.py   # Conexión a SQLite
│   │   │   └── models.py    # Modelos ORM (SQLModel)
│   │   ├── /engine          # Lógica de IA (MLX / LLM)
│   │   │   ├── loader.py    # Carga del modelo en memoria
│   │   │   └── prompts.py   # Gestión de Prompts del sistema
│   │   ├── /schemas         # Pydantic Models (Validación de entrada/salida)
│   │   └── /services        # Lógica de Negocio (El puente entre API, DB e IA)
│   │       ├── kanban_service.py
│   │       └── rag_service.py
│   ├── main.py              # Punto de entrada (uvicorn)
│   └── requirements.txt
│
├── /frontend                # LA CARA (Electron + React)
│   ├── /electron            # Proceso Principal (Main Process)
│   │   ├── main.ts          # Ventana, ciclo de vida
│   │   └── preload.ts       # Puente seguro (ContextBridge)
│   ├── /src                 # Proceso de Renderizado (React + Vite)
│   │   ├── /assets          # Imágenes, fuentes
│   │   ├── /components      # UI Kit (Botones, Inputs - ShadcnUI)
│   │   │   └── /ui
│   │   ├── /features        # Feature-Based Architecture
│   │   │   ├── /dashboard   # Layout principal
│   │   │   ├── /kanban      # Componentes + Hooks del Kanban
│   │   │   ├── /editor      # Componentes + Hooks del Editor RAG
│   │   │   └── /chat        # El AIPrompt Widget
│   │   ├── /hooks           # Hooks globales
│   │   ├── /lib             # Utilidades (Cliente API, Helpers)
│   │   └── /types           # Interfaces TypeScript
│   ├── index.html
│   ├── tailwind.config.js
│   └── vite.config.ts
│
├── /resources               # Archivos extra para el build (Iconos app, binarios)
├── package.json             # Scripts globales (start:all, build:mac)
├── electron-builder.yml     # Configuración del empaquetado final
└── README.md
```

---

## Scripts de Desarrollo

El proyecto utiliza una arquitectura de Monorepo gestionada por **concurrently**:

* **Raíz:** Orquesta el arranque simultáneo del entorno React/Electron y el servidor FastAPI.

* **Frontend:** Gestiona el HMR (Hot Module Replacement) de Vite y el ciclo de vida de la ventana de Electron con nodemon.

* **Backend:** Levanta el motor de inferencia local con recarga automática.
    * **Nota:** *Aunque python no utilice package.json se ha añadido uno minimalista solo para exponer los scripts referentes a esta parte del proyecto.*

Se ha implementado una arquitectura de micro-servicios locales orquestados, permitiendo el desarrollo concurrente de la interfaz de usuario, la lógica de sistema (Electron) y el motor de inferencia (FastAPI), reduciendo los tiempos de iteración mediante Hot Reloading en todas las capas.