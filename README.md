<p align="center">
  <img src="./resources/taskflow-logo-light.png" alt="TaskFlow" width="160" />
</p>

<h1 align="center">TaskFlow</h1>

<p align="center">
  A local-first desktop workspace: boards, notes, tasks, calendar and time tracking on one canvas, with an AI that can build and edit it for you.
</p>

<p align="center">
  <a href="https://github.com/veldu/taskflow/releases/latest"><strong>Download for macOS</strong></a> (Apple Silicon)
</p>

<p align="center">
  <img src="./docs/images/workspace.png" alt="A mobile app launch workspace with a board, weekly calendar, running time tracker, epics, notes and a checklist" width="900" />
</p>

## What it does

- **Canvas of widgets.** Kanban, notes, task lists, checklists, calendar, time tracker, clock, epics and a workflow builder. Move, resize and minimise them freely.
- **One task, many views.** A task moved on a board changes in the task list, the calendar and the tracker, because they all read the same record.
- **Custom workflows.** Define states and allowed transitions, and share a workflow between boards.
- **AI that acts.** Ask for changes in plain language, or describe a project and get a complete workspace. It runs on your Mac with MLX or against any OpenAI-compatible provider.
- **Templates.** Five ready-made workspaces to start from.
- **Your data stays yours.** Everything lives in a SQLite file on your computer, with daily backups and per-workspace export and import. In local AI mode, prompts never leave the machine.

<p align="center">
  <img src="./docs/images/templates.png" alt="Template picker" width="700" />
</p>

## Install

You need a Mac with Apple Silicon.

1. Download the `.dmg` from the [latest release](https://github.com/veldu/taskflow/releases/latest), open it and drag TaskFlow to Applications.
2. Open TaskFlow. The app is not notarised, so macOS blocks it the first time.
3. Go to **System Settings > Privacy & Security** and choose **Open Anyway**.

## How it is built

```text
Electron
├── Renderer: React 19 · TypeScript · Zustand · TipTap · dnd-kit
│     optimistic updates, rolled back if the backend rejects them
└── Sidecar: FastAPI · SQLModel · SQLite · Alembic
      ├── domain services (tasks, workflows, time, calendar)
      ├── AI orchestrator: prompt → validated tool calls → domain services
      └── LLM layer: local (MLX) or cloud (OpenAI-compatible)
```

Decisions worth a look:

- **The model never writes to the database.** It returns tool calls that are checked against Pydantic schemas and run through the same services as the UI. See [`features/orchestrator`](./backend/app/features/orchestrator).
- **AI workspaces are built deterministically.** The conversation ends in a frozen blueprint, and plain code turns it into widgets. Templates use the same builder. See [`features/workspace_creation`](./backend/app/features/workspace_creation).
- **The local API only answers to the app.** Requests from other origins or hosts are rejected. See [`core/local_access.py`](./backend/app/core/local_access.py).
- **Upgrades protect data.** Versioned migrations run at startup, after an automatic backup. See [`db/schema.py`](./backend/app/db/schema.py).
- **API keys live in the system keychain**, not in the database or the renderer.

## Run it from source

You need Node.js 24 and Python 3.12. Local AI also needs a Mac with Apple Silicon.

```bash
npm install
(cd frontend && npm install)
(cd backend && python3.12 -m venv venv && venv/bin/pip install -r requirements-dev.txt)
npm run dev
```

For local AI, also install `requirements-mlx.txt`. Without it, choose cloud mode in Settings.

## Build the macOS app

```bash
(cd backend && venv/bin/pip install -r requirements-package.txt)
(cd frontend && npm run package)
```

The `.dmg` is written to `frontend/release`. It is not notarised, so other computers need the steps in [Install](#install).

## Checks

```bash
(cd frontend && npm run check)                   # types, lint, Vitest
(cd backend && venv/bin/ruff check . && venv/bin/pytest)
```

The same checks are defined for GitHub Actions in [`ci.yml`](./.github/workflows/ci.yml).

## Documentation

- [User guide](./docs/user/README.md) (Spanish)
- [Architecture](./docs/agents/project-overview.md): [frontend](./docs/agents/frontend-architecture.md), [backend](./docs/agents/backend-architecture.md), [AI](./docs/agents/ai-orchestration.md) (Spanish)

## Background

TaskFlow began as Óscar Velduque Almenara's final degree project in Computer Engineering at the Universitat Politècnica de València, supervised by Antonio Molina Marco.
