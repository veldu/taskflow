# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### Start everything
```bash
npm run dev           # frontend + backend in parallel (from root)
npm run dev:front     # frontend only
npm run dev:back      # backend only
```

### Frontend (from `frontend/`)
```bash
npm run dev           # Vite + Electron together
npm run dev:react     # Vite renderer only
npm run electron      # Electron process only
npm run lint          # ESLint on src/**/*.{ts,tsx}
npm run test          # Vitest (single run)
npm run test:watch    # Vitest in watch mode
```

### Backend (from `backend/`)
```bash
source venv/bin/activate
uvicorn main:app --reload --port 8000   # or: npm run dev
pytest                                   # run all tests
pytest path/to/test_file.py::test_name  # run a single test
```

> Backend runs Python 3.9. **Do not use `A | B` union syntax** at runtime — use `Optional[...]` or `Union[...]`.

---

## Architecture

TaskFlow is an Electron desktop app (local-first). The frontend is a React renderer talking to a FastAPI sidecar over `http://localhost:8000/api`.

### Data flow
```
React UI → Zustand stores (optimistic) → FastAPI backend → SQLite
                                            ↑
                                     source of truth
```

Mutations are always atomic and resource-scoped (`PATCH /widgets/:id/config`, etc.). The frontend updates stores optimistically and rolls back on failure. Widget `config` changes are debounced 300 ms via `workspaceWidgetPersistence.ts`. Pending saves are flushed before app quit via Electron's `before-quit` IPC bridge (`flush-pending-saves`).

### Key source files

| Concern | File |
|---|---|
| DB models | `backend/app/db/models.py` |
| Workspace domain store | `frontend/src/store/useWorkspaceStore.ts` |
| Widget types (TS) | `frontend/src/types/widget.ts` |
| Widget catalog + defaults | `frontend/src/lib/widgetCatalog.ts` |
| Widget config defaults | `frontend/src/store/workspaceStoreUtils.ts` |
| Debounced persistence | `frontend/src/store/workspaceWidgetPersistence.ts` |
| AI mutations applied in frontend | `frontend/src/store/workspaceAIOperations.ts` |
| Shell/navigation UI state | `frontend/src/store/useWorkspaceUIStore.ts` |
| Create With AI session store | `frontend/src/store/useWorkspaceCreationStore.ts` |
| AI settings (local/cloud) | `frontend/src/store/useAISettingsStore.ts` |
| LLM abstraction layer | `backend/app/llm/service.py` |
| Spotlight orchestrator | `backend/app/features/orchestrator/service.py` |
| Spotlight tool schemas | `backend/app/schemas/tools.py` |
| Spotlight tool handlers | `backend/app/features/orchestrator/handlers.py` |
| Create With AI (main) | `backend/app/features/workspace_creation/__init__.py` |
| Create With AI flow/stages | `backend/app/features/workspace_creation/flow.py`, `strategy.py`, `enrichment.py`, `builder.py` |
| AI/cloud settings | `backend/app/features/settings/service.py` |

### Shell views
There are three top-level shell views (not routes):
- `home` — workspace launcher
- `create_with_ai` — conversational workspace creation
- `workspace` — the canvas with widgets

`create_with_ai` has its own input bar, its own lightweight store, and its own backend session (`WorkspaceCreationSession`). It must not share the spotlight `AIInputBar` or `ChatHistory`.

### Backend feature slices
Complex domains live in `backend/app/features/<feature>/` as vertical slices. The two main ones are:
- `features/orchestrator/` — spotlight IA command execution
- `features/workspace_creation/` — conversational workspace builder

`app/services/` and `app/api/` contain older or thinner modules and compatibility shims.

### AI execution modes
The LLM layer (`app/llm/`) supports two execution modes resolved from `AppSetting` in SQLite:
- `local` → MLX via `providers/mlx.py` (Apple Silicon)
- `cloud` → OpenAI-compatible via `providers/openai_compatible.py`

Model routing uses logical roles (`spotlight`, `create`), not model paths. API keys live in system keychain via `keyring`, not in SQLite or `localStorage`.

### Create With AI pipeline
```
Intent classification → Interview (max 2 follow-ups) → Strategy Synthesis
  → Blueprint Enricher (per widget family) → Freeze/Validate → Build
```
Eight strategy archetypes: `software_product`, `discovery_plus_delivery`, `client_pipeline`, `content_creation`, `operations_sop`, `research_project`, `personal_productivity`, `single_execution_flow`. Fallback is `single_execution_flow` when confidence < 0.60.

Frontend reads `next_action`, `presentation`, `context_chips`, and `proposal_preview` from backend responses — it never parses free text to infer state. The build CTA calls `POST /workspace_creation/sessions/:id/build` directly.

### Widget domain rules
- **Never touch `config` freely** — each widget type has a typed structure consumed by the UI.
- `layout.minimized` / `layout.minimizedAt` persist widget minimized state (not `config` or UI store).
- `layout.zIndex` is persisted per widget and kept compactly reindexed (not ever-growing).
- Notes content is TipTap **HTML**, not Markdown.
- `Initiative` is the internal name; in product UI it's always called **Epic**.
- `Task.due_date` means **Deadline** in product, not a calendar slot.
- `tracked_minutes` on `Task` is a cache — source of truth is `TaskTimeEntry`.
- Canvas drag must feel 1:1 with the mouse: `dragElastic={0}`, `dragMomentum={false}` in Framer Motion. Do not add easing or smoothing.

### Detailed docs
The `docs/agents/` directory has authoritative per-domain guides:
- `project-overview.md` — stack, scripts, principles
- `frontend-architecture.md` — stores, shell views, UX rules
- `backend-architecture.md` — models, endpoints, services
- `ai-orchestration.md` — spotlight flow, Create With AI pipeline
- `widget-domain.md` — widget catalog and contracts
- `conventions.md` — implementation checklist by change type

When the docs conflict with the actual code, **the code wins**.
