import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { ChevronDown, ChevronRight, GripVertical, Plus, Trash2 } from 'lucide-react';
import { DropdownSelect, type DropdownSelectItem } from '../../components/ui/DropdownSelect';
import { ColorPickerPopover } from '../../components/ui/ColorPickerPopover';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import type { WorkflowEntity, WorkflowStateCategory } from '../../types/workflow';
import { getTagTextColor } from '../KanbanWidget/kanbanUtils';
import { WorkflowPreviewDiagram } from './WorkflowPreviewDiagram';

const CATEGORY_ITEMS: DropdownSelectItem[] = [
  { id: 'pending', label: 'Pending', description: 'Backlog or waiting state.' },
  { id: 'active', label: 'Active', description: 'Work in progress.' },
  { id: 'done', label: 'Done', description: 'Terminal completed state.' },
  { id: 'cancelled', label: 'Cancelled', description: 'Terminal discarded state.' },
];

const sectionTitleClassName = 'text-[12px] font-bold uppercase tracking-[0.16em] text-[var(--text-secondary)]';

interface WorkflowBuilderPanelProps {
  workspaceId: string;
  workflows: WorkflowEntity[];
  selectedWorkflowId: string | null;
  currentBoardWorkflowId: string | null;
  onSelectWorkflow: (workflowId: string | null) => void;
}

type WorkflowNameFieldProps = {
  workspaceId: string;
  workflow: WorkflowEntity;
  updateWorkflow: ReturnType<typeof useWorkflowStore.getState>['updateWorkflow'];
  setErrorMessage: React.Dispatch<React.SetStateAction<string | null>>;
};

type WorkflowStateNameInputProps = {
  workspaceId: string;
  state: WorkflowEntity['states'][number];
  updateWorkflowState: ReturnType<typeof useWorkflowStore.getState>['updateWorkflowState'];
  setErrorMessage: React.Dispatch<React.SetStateAction<string | null>>;
};

type WorkflowStateMatrixRowProps = {
  workspaceId: string;
  state: WorkflowEntity['states'][number];
  index: number;
  orderedStates: WorkflowEntity['states'];
  transitionIdByPair: Map<string, string>;
  updateWorkflowState: ReturnType<typeof useWorkflowStore.getState>['updateWorkflowState'];
  setErrorMessage: React.Dispatch<React.SetStateAction<string | null>>;
  onDeleteState: (stateId: string) => void;
  onChangeColor: (stateId: string, color: string) => void;
  onChangeCategory: (stateId: string, category: WorkflowStateCategory) => void;
  onToggleTransition: (fromStateId: string, toStateId: string) => void;
};

type CompactStateCategorySelectProps = {
  stateName: string;
  value: WorkflowStateCategory;
  onChange: (category: WorkflowStateCategory) => void;
};

const sortStates = (states: WorkflowEntity['states']) =>
  states.slice().sort((left, right) => left.position - right.position);

const WorkflowNameField: React.FC<WorkflowNameFieldProps> = ({
  workspaceId,
  workflow,
  updateWorkflow,
  setErrorMessage,
}) => {
  const [workflowNameDraft, setWorkflowNameDraft] = useState(workflow.name);

  const commitWorkflowName = async () => {
    const nextName = workflowNameDraft.trim();
    if (!nextName || nextName === workflow.name) {
      setWorkflowNameDraft(workflow.name);
      return;
    }

    try {
      setErrorMessage(null);
      await updateWorkflow(workspaceId, workflow.id, { name: nextName });
    } catch (error) {
      console.error('Error renombrando workflow', error);
      setErrorMessage('No se pudo guardar el nombre del workflow.');
      setWorkflowNameDraft(workflow.name);
    }
  };

  return (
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
      aria-label="Workflow name"
      placeholder="Workflow name"
      className="w-full rounded-full border px-4 py-3 text-sm font-semibold text-[var(--text-primary)] outline-none transition-[border-color,background-color,color] placeholder:text-[var(--text-secondary)]"
      style={{ borderColor: 'var(--surface-border)', background: 'var(--bg-surface-hover)' }}
    />
  );
};

const WorkflowStateNameInput: React.FC<WorkflowStateNameInputProps> = ({
  workspaceId,
  state,
  updateWorkflowState,
  setErrorMessage,
}) => {
  const [stateNameDraft, setStateNameDraft] = useState(state.name);

  const commitStateName = async () => {
    const nextName = stateNameDraft.trim();
    if (!nextName || nextName === state.name) {
      setStateNameDraft(state.name);
      return;
    }

    try {
      setErrorMessage(null);
      await updateWorkflowState(workspaceId, state.id, { name: nextName });
    } catch (error) {
      console.error('Error renombrando estado', error);
      setErrorMessage('No se pudo guardar el nombre del estado.');
      setStateNameDraft(state.name);
    }
  };

  return (
    <input
      value={stateNameDraft}
      onChange={(event) => setStateNameDraft(event.target.value)}
      onBlur={() => void commitStateName()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          void commitStateName();
        }
      }}
      aria-label={`State name for ${state.name}`}
      className="min-w-0 flex-1 bg-transparent text-[15px] font-bold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
      placeholder="State name"
    />
  );
};

const CompactStateCategorySelect: React.FC<CompactStateCategorySelectProps> = ({
  stateName,
  value,
  onChange,
}) => (
  <label className="relative inline-flex items-center">
    <span className="sr-only">{`State category ${stateName}`}</span>
    <select
      aria-label={`State category ${stateName}`}
      value={value}
      onChange={(event) => onChange(event.target.value as WorkflowStateCategory)}
      className="h-8 appearance-none rounded-full border px-3 pr-10 text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-primary)] outline-none"
      style={{ borderColor: 'var(--surface-border)', background: 'var(--bg-surface-hover)' }}
    >
      {CATEGORY_ITEMS.map((item) => (
        <option key={item.id} value={item.id}>
          {item.label}
        </option>
      ))}
    </select>
    <ChevronDown
      size={14}
      className="pointer-events-none absolute right-3 text-[var(--text-secondary)]"
    />
  </label>
);

const WorkflowStateMatrixRow: React.FC<WorkflowStateMatrixRowProps> = ({
  workspaceId,
  state,
  index,
  orderedStates,
  transitionIdByPair,
  updateWorkflowState,
  setErrorMessage,
  onDeleteState,
  onChangeColor,
  onChangeCategory,
  onToggleTransition,
}) => {
  const { attributes, listeners, setNodeRef: setDraggableNodeRef, transform, isDragging } = useDraggable({
    id: `workflow-state-${state.id}`,
    data: {
      type: 'workflow-state',
      stateId: state.id,
      index,
    },
  });

  const { setNodeRef: setDroppableNodeRef, isOver } = useDroppable({
    id: `workflow-state-drop-${state.id}`,
    data: {
      type: 'workflow-state',
      stateId: state.id,
      index,
    },
  });

  const setNodeRef = useCallback((node: HTMLDivElement | null) => {
    setDraggableNodeRef(node);
    setDroppableNodeRef(node);
  }, [setDraggableNodeRef, setDroppableNodeRef]);

  return (
    <div
      ref={setNodeRef}
      className="grid items-stretch gap-px"
      style={{
        gridTemplateColumns: `minmax(300px, 1.2fr) repeat(${Math.max(orderedStates.length, 1)}, minmax(96px, 1fr))`,
        transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined,
        opacity: isDragging ? 0.56 : 1,
      }}
    >
      <div
        className="flex min-h-[116px] items-start gap-3 px-4 py-3 transition-colors"
        style={{
          background: isOver ? 'var(--bg-surface-hover)' : 'var(--bg-surface)',
        }}
      >
        <button
          type="button"
          className="mt-1 rounded-full p-1 text-[var(--text-secondary)]"
          aria-label={`Reorder state ${state.name}`}
          {...listeners}
          {...attributes}
        >
          <GripVertical size={15} />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <ColorPickerPopover
              color={state.color}
              onChange={(color) => onChangeColor(state.id, color)}
              title="State color"
              size="state"
            />

            <WorkflowStateNameInput
              key={`${state.id}:${state.name}:${state.updated_at}`}
              workspaceId={workspaceId}
              state={state}
              updateWorkflowState={updateWorkflowState}
              setErrorMessage={setErrorMessage}
            />

            <button
              type="button"
              onClick={() => onDeleteState(state.id)}
              className="rounded-full p-1 text-[var(--text-secondary)] hover:text-red-400"
              aria-label={`Delete state ${state.name}`}
            >
              <Trash2 size={14} />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <CompactStateCategorySelect
              stateName={state.name}
              value={state.category}
              onChange={(category) => onChangeCategory(state.id, category)}
            />
          </div>
        </div>
      </div>

      {orderedStates.map((toState) => {
        const isSelf = state.id === toState.id;
        const active = transitionIdByPair.has(`${state.id}:${toState.id}`);
        const activeTextColor = getTagTextColor(toState.color);

        return (
          <div
            key={`${state.id}:${toState.id}`}
            className="flex min-h-[116px] items-stretch justify-center px-2 py-2"
            style={{ background: 'var(--bg-surface)' }}
          >
            {isSelf ? (
              <div
                className="flex h-full min-h-[100px] w-full items-center justify-center rounded-[14px] border border-dashed text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)]"
                style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.03)' }}
              >
                Self
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onToggleTransition(state.id, toState.id)}
                aria-pressed={active}
                aria-label={`Toggle transition from ${state.name} to ${toState.name}`}
                className="flex h-full min-h-[100px] w-full items-center justify-center rounded-[14px] border px-2 text-center text-[11px] font-bold uppercase tracking-[0.12em] transition-all hover:-translate-y-[1px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)]"
                style={{
                  borderColor: active ? toState.color : `${toState.color}55`,
                  background: active ? toState.color : 'transparent',
                  color: active ? activeTextColor : 'var(--text-primary)',
                  boxShadow: active ? `0 10px 24px ${toState.color}22` : 'none',
                  opacity: active ? 1 : 0.92,
                }}
              >
                {toState.name}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};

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

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [newStateDraft, setNewStateDraft] = useState('');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const selectedWorkflow = useMemo(
    () => workflows.find((workflow) => workflow.id === selectedWorkflowId) ?? workflows[0] ?? null,
    [selectedWorkflowId, workflows],
  );
  const orderedStates = useMemo(
    () => sortStates(selectedWorkflow?.states ?? []),
    [selectedWorkflow],
  );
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

  const handleReorderState = async (stateId: string, targetIndex: number) => {
    const currentIndex = orderedStates.findIndex((state) => state.id === stateId);
    if (currentIndex === -1 || currentIndex === targetIndex) {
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

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) {
      return;
    }

    const activeData = active.data.current;
    const overData = over.data.current;
    if (activeData?.type !== 'workflow-state' || !activeData.stateId) {
      return;
    }

    const targetIndex = Number(overData?.index ?? -1);
    if (targetIndex < 0) {
      return;
    }

    void handleReorderState(String(activeData.stateId), targetIndex);
  };

  const handleCreateState = async () => {
    if (!selectedWorkflow) {
      return;
    }

    const trimmedName = newStateDraft.trim();
    if (!trimmedName) {
      setNewStateDraft('');
      return;
    }

    try {
      setErrorMessage(null);
      await createWorkflowState(workspaceId, selectedWorkflow.id, {
        name: trimmedName,
        color: '#94a3b8',
        position: orderedStates.length,
        category: 'pending',
      });
      setNewStateDraft('');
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={sectionTitleClassName}>
          Reusable workflows
        </p>
        <button
          type="button"
          onClick={() => void handleCreateWorkflow()}
          className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--bg-surface)' }}
        >
          <Plus size={14} />
          New Workflow
        </button>
      </div>

      <div className="space-y-5">
        <DropdownSelect
          menuTitle="Reusable Workflows"
          items={workflowItems}
          selectedId={selectedWorkflow?.id ?? ''}
          onSelect={(workflowId) => onSelectWorkflow(workflowId || null)}
          emptyLabel="No reusable workflows"
          triggerClassName="rounded-full"
        />

        {errorMessage ? (
          <div
            className="rounded-[12px] px-3 py-2 text-sm"
            style={{ background: 'rgba(239,68,68,0.08)', color: 'var(--text-primary)' }}
          >
            {errorMessage}
          </div>
        ) : null}

        {selectedWorkflow ? (
          <>
            <div className="space-y-3">
              <p className={sectionTitleClassName}>
                Workflow configuration
              </p>

              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <WorkflowNameField
                    key={`${selectedWorkflow.id}:${selectedWorkflow.name}:${selectedWorkflow.updated_at}`}
                    workspaceId={workspaceId}
                    workflow={selectedWorkflow}
                    updateWorkflow={updateWorkflow}
                    setErrorMessage={setErrorMessage}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handleDeleteWorkflow()}
                  disabled={selectedWorkflow.id === currentBoardWorkflowId}
                  className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-red-500/10 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Delete workflow"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <div className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className={sectionTitleClassName}>
                    States and transitions
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Define each state in the left column and click the matrix to allow transitions.
                  </p>
                </div>
              </div>

              <div
                className="overflow-x-auto rounded-[18px] border"
                style={{ borderColor: 'var(--surface-border)', background: 'rgba(255,255,255,0.03)' }}
              >
                <div className="min-w-[760px]">
                  <div
                    className="grid gap-px"
                    style={{
                      gridTemplateColumns: `minmax(300px, 1.2fr) repeat(${Math.max(orderedStates.length, 1)}, minmax(96px, 1fr))`,
                      background: 'rgba(255,255,255,0.05)',
                    }}
                  >
                    <div className="px-4 py-3" style={{ background: 'var(--bg-surface)' }}>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
                        State
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Name, category, color and order.
                      </p>
                    </div>

                    {orderedStates.length > 0 ? orderedStates.map((toState) => (
                      <div key={`header:${toState.id}`} className="px-3 py-3" style={{ background: 'var(--bg-surface)' }}>
                        <div className="flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: toState.color }} />
                          <p className="min-w-0 truncate text-[15px] font-bold text-[var(--text-primary)]">
                            {toState.name}
                          </p>
                        </div>
                      </div>
                    )) : (
                      <div className="px-3 py-3" style={{ background: 'var(--bg-surface)' }}>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Add the first state below to begin the matrix.
                        </p>
                      </div>
                    )}
                  </div>

                  <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
                    <div
                      className="grid gap-px"
                      style={{
                        background: 'rgba(255,255,255,0.05)',
                      }}
                    >
                      {orderedStates.map((state, index) => (
                        <WorkflowStateMatrixRow
                          key={`${state.id}:${state.updated_at}:${state.name}`}
                          workspaceId={workspaceId}
                          state={state}
                          index={index}
                          orderedStates={orderedStates}
                          transitionIdByPair={transitionIdByPair}
                          updateWorkflowState={updateWorkflowState}
                          setErrorMessage={setErrorMessage}
                          onDeleteState={(stateId) => void handleDeleteState(stateId)}
                          onChangeColor={(stateId, color) => void handleUpdateStateColor(stateId, color)}
                          onChangeCategory={(stateId, category) => void handleUpdateStateCategory(stateId, category)}
                          onToggleTransition={(fromStateId, toStateId) => void handleToggleTransition(fromStateId, toStateId)}
                        />
                      ))}

                      <div
                        className="grid gap-px"
                        style={{
                          gridTemplateColumns: `minmax(300px, 1.2fr) repeat(${Math.max(orderedStates.length, 1)}, minmax(96px, 1fr))`,
                        }}
                      >
                        <div
                          className="flex min-h-[116px] items-center gap-3 px-4 py-3"
                          style={{ background: 'var(--bg-surface)' }}
                        >
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)]">
                            <Plus size={14} />
                          </span>
                          <input
                            value={newStateDraft}
                            onChange={(event) => setNewStateDraft(event.target.value)}
                            onBlur={() => void handleCreateState()}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                void handleCreateState();
                              }
                            }}
                            placeholder="Add new state..."
                            className="min-w-0 flex-1 bg-transparent text-sm font-medium text-[var(--text-secondary)] outline-none placeholder:text-[var(--text-secondary)] placeholder:opacity-70 focus:text-[var(--text-primary)]"
                          />
                        </div>

                        {Array.from({ length: Math.max(orderedStates.length, 1) }).map((_, columnIndex) => (
                          <div
                            key={`new-row-placeholder:${columnIndex}`}
                            className="flex min-h-[116px] items-stretch justify-center px-2 py-2"
                            style={{ background: 'var(--bg-surface)' }}
                          >
                            <div
                              className="h-full min-h-[100px] w-full rounded-[14px] border border-dashed"
                              style={{ borderColor: 'rgba(148,163,184,0.18)', background: 'rgba(255,255,255,0.02)' }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </DndContext>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setIsPreviewOpen((current) => !current)}
                className="flex w-full items-center justify-between rounded-full px-3 py-2 text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                aria-expanded={isPreviewOpen}
              >
                <div className="flex items-center gap-2">
                  {isPreviewOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  <span className={sectionTitleClassName}>
                    Workflow preview
                  </span>
                </div>
                <span className="text-xs text-[var(--text-secondary)]">
                  Optional read-only map
                </span>
              </button>

              {isPreviewOpen ? (
                <WorkflowPreviewDiagram workflow={selectedWorkflow} />
              ) : null}
            </div>
          </>
        ) : (
          <div className="rounded-[12px] px-3 py-2 text-sm text-[var(--text-secondary)]" style={{ background: 'var(--bg-surface-hover)' }}>
            No reusable workflows yet. Create one to start defining states and transitions.
          </div>
        )}
      </div>
    </div>
  );
};
