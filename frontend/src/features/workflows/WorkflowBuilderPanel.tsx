import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type { WorkflowEntity, WorkflowStateCategory } from '../../types/workflow';

const CATEGORY_ITEMS: DropdownSelectItem[] = [
  { id: 'pending', label: 'Pending', description: 'Backlog or waiting state.' },
  { id: 'active', label: 'Active', description: 'Work in progress.' },
  { id: 'done', label: 'Done', description: 'Terminal completed state.' },
  { id: 'cancelled', label: 'Cancelled', description: 'Terminal discarded state.' },
];

interface WorkflowBuilderPanelProps {
  workspaceId: string;
  workflows: WorkflowEntity[];
  selectedWorkflowId: string | null;
  currentBoardWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string | null) => void;
}

export const WorkflowBuilderPanel: React.FC<WorkflowBuilderPanelProps> = ({
  workspaceId,
  workflows,
  selectedWorkflowId,
  currentBoardWorkflowId,
  onSelectWorkflow,
}) => {
  const createWorkflow = useWorkflowStore((state) => state.createWorkflow);
  const updateWorkflow = useWorkflowStore((state) => state.updateWorkflow);
  const deleteWorkflow = useWorkflowStore((state) => state.deleteWorkflow);
  const createWorkflowState = useWorkflowStore((state) => state.createWorkflowState);
  const updateWorkflowState = useWorkflowStore((state) => state.updateWorkflowState);
  const deleteWorkflowState = useWorkflowStore((state) => state.deleteWorkflowState);
  const createWorkflowTransition = useWorkflowStore((state) => state.createWorkflowTransition);
  const deleteWorkflowTransition = useWorkflowStore((state) => state.deleteWorkflowTransition);

  const [workflowNameDraft, setWorkflowNameDraft] = useState('');
  const [stateDrafts, setStateDrafts] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedWorkflow = useMemo(
    () => workflows.find((workflow) => workflow.id === selectedWorkflowId) ?? workflows[0] ?? null,
    [selectedWorkflowId, workflows],
  );
  const orderedStates = useMemo(
    () => selectedWorkflow?.states.slice().sort((left, right) => left.position - right.position) ?? [],
    [selectedWorkflow],
  );
  const doneStates = useMemo(
    () => orderedStates.filter((state) => state.category === 'done'),
    [orderedStates],
  );
  const cancelledStates = useMemo(
    () => orderedStates.filter((state) => state.category === 'cancelled'),
    [orderedStates],
  );
  const completionMode = doneStates.length > 0 ? 'workflow_terminal' : 'manual';
  const transitionIdByPair = useMemo(() => {
    const pairs = new Map<string, string>();
    selectedWorkflow?.transitions.forEach((transition) => {
      pairs.set(`${transition.from_state_id}:${transition.to_state_id}`, transition.id);
    });
    return pairs;
  }, [selectedWorkflow]);
  const workflowItems = useMemo<DropdownSelectItem[]>(
    () => workflows.map((workflow) => ({
      id: workflow.id,
      label: workflow.name,
      description: `${workflow.states.length} states`,
    })),
    [workflows],
  );

  useEffect(() => {
    if (!selectedWorkflowId && workflows[0]) {
      onSelectWorkflow(workflows[0].id);
    }
  }, [onSelectWorkflow, selectedWorkflowId, workflows]);

  useEffect(() => {
    setWorkflowNameDraft(selectedWorkflow?.name ?? '');
    setStateDrafts(
      Object.fromEntries((selectedWorkflow?.states ?? []).map((state) => [state.id, state.name])),
    );
    setErrorMessage(null);
  }, [selectedWorkflow]);

  const commitWorkflowName = async () => {
    if (!selectedWorkflow) {
      return;
    }

    const nextName = workflowNameDraft.trim();
    if (!nextName || nextName === selectedWorkflow.name) {
      setWorkflowNameDraft(selectedWorkflow.name);
      return;
    }

    try {
      setErrorMessage(null);
      await updateWorkflow(workspaceId, selectedWorkflow.id, { name: nextName });
    } catch (error) {
      console.error('Error renombrando workflow', error);
      setErrorMessage('No se pudo guardar el nombre del workflow.');
      setWorkflowNameDraft(selectedWorkflow.name);
    }
  };

  const commitStateName = async (stateId: string) => {
    if (!selectedWorkflow) {
      return;
    }

    const state = selectedWorkflow.states.find((item) => item.id === stateId);
    const nextName = (stateDrafts[stateId] ?? '').trim();
    if (!state || !nextName || nextName === state.name) {
      setStateDrafts((current) => ({
        ...current,
        [stateId]: state?.name ?? current[stateId] ?? '',
      }));
      return;
    }

    try {
      setErrorMessage(null);
      await updateWorkflowState(workspaceId, stateId, { name: nextName });
    } catch (error) {
      console.error('Error renombrando estado', error);
      setErrorMessage('No se pudo guardar el nombre del estado.');
      setStateDrafts((current) => ({
        ...current,
        [stateId]: state.name,
      }));
    }
  };

  const handleCreateWorkflow = async () => {
    try {
      setErrorMessage(null);
      const workflow = await createWorkflow(workspaceId, 'New Workflow');
      onSelectWorkflow(workflow.id);
    } catch (error) {
      console.error('Error creando workflow', error);
      setErrorMessage('No se pudo crear el workflow.');
    }
  };

  const handleDeleteWorkflow = async () => {
    if (!selectedWorkflow || selectedWorkflow.id === currentBoardWorkflowId) {
      return;
    }

    try {
      setErrorMessage(null);
      await deleteWorkflow(workspaceId, selectedWorkflow.id);
      const remainingWorkflow = workflows.find((workflow) => workflow.id !== selectedWorkflow.id) ?? null;
      onSelectWorkflow(remainingWorkflow?.id ?? null);
    } catch (error) {
      console.error('Error borrando workflow', error);
      setErrorMessage('No se pudo borrar el workflow. Puede estar en uso por tareas.');
    }
  };

  const handleReorderState = async (stateId: string, direction: -1 | 1) => {
    const currentIndex = orderedStates.findIndex((state) => state.id === stateId);
    if (currentIndex === -1) {
      return;
    }

    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= orderedStates.length) {
      return;
    }

    try {
      setErrorMessage(null);
      await updateWorkflowState(workspaceId, stateId, { position: targetIndex });
    } catch (error) {
      console.error('Error reordenando estado', error);
      setErrorMessage('No se pudo reordenar el estado.');
    }
  };

  const handleCreateState = async () => {
    if (!selectedWorkflow) {
      return;
    }

    try {
      setErrorMessage(null);
      await createWorkflowState(workspaceId, selectedWorkflow.id, {
        name: 'New State',
        color: '#94a3b8',
        position: orderedStates.length,
        category: 'pending',
      });
    } catch (error) {
      console.error('Error creando estado', error);
      setErrorMessage('No se pudo crear el estado.');
    }
  };

  const handleDeleteState = async (stateId: string) => {
    try {
      setErrorMessage(null);
      await deleteWorkflowState(workspaceId, stateId);
    } catch (error) {
      console.error('Error borrando estado', error);
      setErrorMessage('No se pudo borrar el estado. Puede estar en uso por tareas.');
    }
  };

  const handleUpdateStateColor = async (stateId: string, color: string) => {
    try {
      setErrorMessage(null);
      await updateWorkflowState(workspaceId, stateId, { color });
    } catch (error) {
      console.error('Error actualizando color del estado', error);
      setErrorMessage('No se pudo actualizar el color del estado.');
    }
  };

  const handleUpdateStateCategory = async (stateId: string, category: WorkflowStateCategory) => {
    try {
      setErrorMessage(null);
      await updateWorkflowState(workspaceId, stateId, { category });
    } catch (error) {
      console.error('Error actualizando categoria del estado', error);
      setErrorMessage('No se pudo actualizar la categoria del estado.');
    }
  };

  const handleToggleTransition = async (fromStateId: string, toStateId: string) => {
    if (!selectedWorkflow || fromStateId === toStateId) {
      return;
    }

    const pairKey = `${fromStateId}:${toStateId}`;
    const transitionId = transitionIdByPair.get(pairKey);

    try {
      setErrorMessage(null);
      if (transitionId) {
        await deleteWorkflowTransition(workspaceId, transitionId);
      } else {
        await createWorkflowTransition(workspaceId, selectedWorkflow.id, {
          from_state_id: fromStateId,
          to_state_id: toStateId,
        });
      }
    } catch (error) {
      console.error('Error actualizando transicion', error);
      setErrorMessage('No se pudo actualizar la transicion.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
          Reusable workflows
        </p>
        <button
          type="button"
          onClick={() => void handleCreateWorkflow()}
          className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition"
          style={{ borderColor: 'var(--surface-border)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)' }}
        >
          <Plus size={14} />
          New Workflow
        </button>
      </div>

      <DropdownSelect
        menuTitle="Reusable Workflows"
        items={workflowItems}
        selectedId={selectedWorkflow?.id ?? ''}
        onSelect={(workflowId) => onSelectWorkflow(workflowId || null)}
        emptyLabel="No reusable workflows"
      />

      {selectedWorkflow ? (
        <div className="space-y-4 rounded-[1.5rem] border p-4" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <label className="mb-2 block text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                Workflow name
              </label>
              <input
                value={workflowNameDraft}
                onChange={(event) => setWorkflowNameDraft(event.target.value)}
                onBlur={() => void commitWorkflowName()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void commitWorkflowName();
                  }
                }}
                className="w-full rounded-2xl border px-4 py-3 text-sm font-semibold text-[var(--text-primary)] outline-none"
                style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
              />
            </div>
            <button
              type="button"
              onClick={() => void handleDeleteWorkflow()}
              disabled={selectedWorkflow.id === currentBoardWorkflowId}
              className="mt-7 inline-flex items-center gap-2 rounded-xl border px-3 py-3 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition disabled:cursor-not-allowed disabled:opacity-40"
              style={{ borderColor: 'rgba(239,68,68,0.35)', background: 'rgba(239,68,68,0.08)' }}
            >
              <Trash2 size={14} />
              Delete
            </button>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Completion rule
            </p>
            <div
              className="rounded-[1.25rem] border p-4"
              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
                  style={{
                    borderColor: completionMode === 'workflow_terminal' ? 'rgba(34,197,94,0.4)' : 'rgba(148,163,184,0.4)',
                    background: completionMode === 'workflow_terminal' ? 'rgba(34,197,94,0.12)' : 'rgba(148,163,184,0.12)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {completionMode === 'workflow_terminal' ? 'Workflow Terminal' : 'Manual'}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  {completionMode === 'workflow_terminal'
                    ? 'Tasks become completed automatically when they enter a done state.'
                    : 'This workflow has no done state yet, so completion stays manual in consuming views.'}
                </span>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <div
                  className="rounded-[1rem] border p-3"
                  style={{ borderColor: 'rgba(34,197,94,0.2)', background: 'rgba(34,197,94,0.06)' }}
                >
                  <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                    Done states
                  </p>
                  {doneStates.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {doneStates.map((state) => (
                        <span
                          key={state.id}
                          className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
                          style={{
                            borderColor: `${state.color}88`,
                            background: `${state.color}22`,
                            color: 'var(--text-primary)',
                          }}
                        >
                          {state.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--text-secondary)]">
                      No done states yet.
                    </p>
                  )}
                </div>

                <div
                  className="rounded-[1rem] border p-3"
                  style={{ borderColor: 'rgba(239,68,68,0.16)', background: 'rgba(239,68,68,0.05)' }}
                >
                  <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                    Cancelled states
                  </p>
                  {cancelledStates.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {cancelledStates.map((state) => (
                        <span
                          key={state.id}
                          className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em]"
                          style={{
                            borderColor: `${state.color}88`,
                            background: `${state.color}22`,
                            color: 'var(--text-primary)',
                          }}
                        >
                          {state.name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--text-secondary)]">
                      Cancelled states stay terminal-looking in the workflow, but they do not mark tasks as completed.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                States
              </p>
              <button
                type="button"
                onClick={() => void handleCreateState()}
                className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-primary)] transition"
                style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.05)' }}
              >
                <Plus size={14} />
                Add State
              </button>
            </div>

            <div className="space-y-3">
              {orderedStates.map((state, index) => (
                <div
                  key={state.id}
                  className="grid gap-3 rounded-[1.25rem] border p-3 lg:grid-cols-[auto_minmax(0,1fr)_12rem_auto_auto]"
                  style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
                >
                  <div className="flex items-center gap-2">
                    <ColorPickerPopover
                      color={state.color}
                      onChange={(color) => void handleUpdateStateColor(state.id, color)}
                      title="State color"
                    />
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => void handleReorderState(state.id, -1)}
                        disabled={index === 0}
                        className="rounded-lg border p-1 text-[var(--text-primary)] disabled:opacity-30"
                        style={{ borderColor: 'var(--surface-border)' }}
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReorderState(state.id, 1)}
                        disabled={index === orderedStates.length - 1}
                        className="rounded-lg border p-1 text-[var(--text-primary)] disabled:opacity-30"
                        style={{ borderColor: 'var(--surface-border)' }}
                      >
                        <ArrowDown size={12} />
                      </button>
                    </div>
                  </div>

                  <input
                    value={stateDrafts[state.id] ?? state.name}
                    onChange={(event) => setStateDrafts((current) => ({
                      ...current,
                      [state.id]: event.target.value,
                    }))}
                    onBlur={() => void commitStateName(state.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void commitStateName(state.id);
                      }
                    }}
                    className="w-full rounded-2xl border px-4 py-3 text-sm font-semibold text-[var(--text-primary)] outline-none"
                    style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
                  />

                  <div className="relative z-10">
                    <DropdownSelect
                      menuTitle="State category"
                      items={CATEGORY_ITEMS}
                      selectedId={state.category}
                      onSelect={(value) => void handleUpdateStateCategory(state.id, value as WorkflowStateCategory)}
                    />
                  </div>

                  <div className="flex items-center text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                    {state.id.slice(0, 8)}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDeleteState(state.id)}
                    className="inline-flex items-center justify-center rounded-xl border p-3 text-[var(--text-primary)] transition"
                    style={{ borderColor: 'rgba(239,68,68,0.28)', background: 'rgba(239,68,68,0.08)' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Allowed transitions
            </p>
            <div className="space-y-3">
              {orderedStates.map((fromState) => (
                <div
                  key={fromState.id}
                  className="rounded-[1.25rem] border p-3"
                  style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: fromState.color }} />
                    <p className="text-sm font-black text-[var(--text-primary)]">{fromState.name}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {orderedStates
                      .filter((toState) => toState.id !== fromState.id)
                      .map((toState) => {
                        const active = transitionIdByPair.has(`${fromState.id}:${toState.id}`);
                        return (
                          <button
                            key={`${fromState.id}:${toState.id}`}
                            type="button"
                            onClick={() => void handleToggleTransition(fromState.id, toState.id)}
                            className="rounded-full border px-3 py-1 text-[11px] font-black uppercase tracking-[0.12em] transition"
                            style={{
                              borderColor: active ? `${toState.color}cc` : `${toState.color}55`,
                              background: active ? `${toState.color}22` : 'transparent',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {toState.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Mini preview
            </p>
            <div className="flex gap-3 overflow-x-auto pb-1">
              {orderedStates.map((state) => (
                <div
                  key={state.id}
                  className="min-w-[140px] rounded-[1.25rem] border p-3"
                  style={{ borderColor: `${state.color}55`, background: `${state.color}16` }}
                >
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: state.color }} />
                    <p className="text-sm font-black text-[var(--text-primary)]">{state.name}</p>
                  </div>
                  <p className="mt-2 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                    {state.category}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {errorMessage ? (
            <div className="rounded-[1rem] border px-3 py-2 text-sm text-[var(--text-primary)]" style={{ borderColor: 'rgba(239,68,68,0.28)', background: 'rgba(239,68,68,0.08)' }}>
              {errorMessage}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="rounded-[1.5rem] border border-dashed p-4 text-sm text-[var(--text-secondary)]" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
          Create a reusable workflow to start editing states and transitions.
        </div>
      )}
    </div>
  );
};
