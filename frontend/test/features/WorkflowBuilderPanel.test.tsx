import React from 'react';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import * as DndKit from '@dnd-kit/core';
import { WorkflowBuilderPanel } from '../../src/features/workflows/WorkflowBuilderPanel';
import type { WorkflowEntity, WorkflowStateCategory } from '../../src/types/workflow';
import { renderWithProviders } from '../helpers/renderWithProviders';

let workflowStoreState: Record<string, unknown>;

vi.mock('../../src/store/useWorkflowStore', () => {
  const useWorkflowStore = ((selector: (state: Record<string, unknown>) => unknown) => selector(workflowStoreState)) as
    ((selector: (state: Record<string, unknown>) => unknown) => unknown) & { getState: () => Record<string, unknown> };

  useWorkflowStore.getState = () => workflowStoreState;

  return { useWorkflowStore };
});

vi.mock('../../src/components/ui/DropdownSelect', () => ({
  DropdownSelect: ({
    label,
    menuTitle,
    items,
    selectedId,
    onSelect,
    emptyLabel = 'No options',
  }: {
    label?: string;
    menuTitle?: string;
    items: Array<{ id: string; label: string }>;
    selectedId: string;
    onSelect: (id: string) => void;
    emptyLabel?: string;
  }) => {
    const ariaLabel = menuTitle ?? label ?? 'Select';
    return (
      <label>
        <span>{ariaLabel}</span>
        <select
          aria-label={ariaLabel}
          value={selectedId}
          onChange={(event) => onSelect(event.target.value)}
        >
          <option value="">{emptyLabel}</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    );
  },
}));

vi.mock('../../src/components/ui/ColorPickerPopover', () => ({
  ColorPickerPopover: ({ title = 'State color' }: { title?: string }) => (
    <button type="button" aria-label={title}>
      color
    </button>
  ),
}));

vi.mock('../../src/features/workflows/WorkflowPreviewDiagram', () => ({
  WorkflowPreviewDiagram: ({ workflow }: { workflow: WorkflowEntity }) => (
    <div data-testid="workflow-preview-diagram">{workflow.name}</div>
  ),
}));

vi.mock('@dnd-kit/core', async () => {
  const ReactModule = await import('react');
  let latestOnDragEnd: ((event: unknown) => void) | null = null;

  return {
    DndContext: ({
      children,
      onDragEnd,
    }: {
      children: React.ReactNode;
      onDragEnd?: (event: unknown) => void;
    }) => {
      latestOnDragEnd = onDragEnd ?? null;
      return ReactModule.createElement(ReactModule.Fragment, null, children);
    },
    PointerSensor: class {},
    useSensor: () => ({}),
    useSensors: (...items: unknown[]) => items,
    useDraggable: () => ({
      attributes: {},
      listeners: {},
      setNodeRef: () => undefined,
      transform: null,
      isDragging: false,
    }),
    useDroppable: () => ({
      setNodeRef: () => undefined,
      isOver: false,
    }),
    __triggerDragEnd: (event: unknown) => latestOnDragEnd?.(event),
  };
});

const createWorkflowFixture = (): WorkflowEntity => ({
  id: 'workflow-1',
  workspace_id: 'workspace-1',
  name: 'Product Flow',
  mode: 'reusable',
  created_at: '2026-04-03T10:00:00.000Z',
  updated_at: '2026-04-03T10:00:00.000Z',
  states: [
    {
      id: 'state-backlog',
      workflow_id: 'workflow-1',
      name: 'Backlog',
      color: '#94a3b8',
      position: 0,
      category: 'pending',
      created_at: '2026-04-03T10:00:00.000Z',
      updated_at: '2026-04-03T10:00:00.000Z',
    },
    {
      id: 'state-progress',
      workflow_id: 'workflow-1',
      name: 'In Progress',
      color: '#38bdf8',
      position: 1,
      category: 'active',
      created_at: '2026-04-03T10:01:00.000Z',
      updated_at: '2026-04-03T10:01:00.000Z',
    },
    {
      id: 'state-done',
      workflow_id: 'workflow-1',
      name: 'Done',
      color: '#22c55e',
      position: 2,
      category: 'done',
      created_at: '2026-04-03T10:02:00.000Z',
      updated_at: '2026-04-03T10:02:00.000Z',
    },
  ],
  transitions: [
    {
      id: 'transition-backlog-progress',
      workflow_id: 'workflow-1',
      from_state_id: 'state-backlog',
      to_state_id: 'state-progress',
      created_at: '2026-04-03T10:03:00.000Z',
      updated_at: '2026-04-03T10:03:00.000Z',
    },
  ],
});

const sortStates = (states: WorkflowEntity['states']) =>
  states.slice().sort((left, right) => left.position - right.position);

const reindexStates = (states: WorkflowEntity['states']) =>
  states.map((state, index) => ({
    ...state,
    position: index,
    updated_at: `2026-04-03T10:${String(index).padStart(2, '0')}:00.000Z`,
  }));

const createHarness = (initialWorkflow: WorkflowEntity = createWorkflowFixture()) => {
  const createWorkflow = vi.fn();
  const updateWorkflow = vi.fn();
  const deleteWorkflow = vi.fn();
  const createWorkflowState = vi.fn();
  const updateWorkflowState = vi.fn();
  const deleteWorkflowState = vi.fn();
  const createWorkflowTransition = vi.fn();
  const deleteWorkflowTransition = vi.fn();

  const Harness = () => {
    const [workflows, setWorkflows] = React.useState<WorkflowEntity[]>([initialWorkflow]);
    const [selectedWorkflowId, setSelectedWorkflowId] = React.useState<string | null>(initialWorkflow.id);
    const [isReady, setIsReady] = React.useState(false);

    const store = React.useMemo(() => ({
      createWorkflow: createWorkflow.mockImplementation(async (workspaceId: string, name: string) => {
        const nextWorkflow: WorkflowEntity = {
          id: 'workflow-2',
          workspace_id: workspaceId,
          name,
          mode: 'reusable',
          created_at: '2026-04-03T12:00:00.000Z',
          updated_at: '2026-04-03T12:00:00.000Z',
          states: [],
          transitions: [],
        };
        setWorkflows((current) => [...current, nextWorkflow]);
        setSelectedWorkflowId(nextWorkflow.id);
        return nextWorkflow;
      }),
      updateWorkflow: updateWorkflow.mockImplementation(async (_workspaceId: string, workflowId: string, patch: { name?: string }) => {
        let nextWorkflow: WorkflowEntity | null = null;
        setWorkflows((current) => current.map((workflow) => {
          if (workflow.id !== workflowId) {
            return workflow;
          }

          nextWorkflow = {
            ...workflow,
            name: patch.name ?? workflow.name,
            updated_at: '2026-04-03T12:01:00.000Z',
          };
          return nextWorkflow;
        }));
        return nextWorkflow as WorkflowEntity;
      }),
      deleteWorkflow: deleteWorkflow.mockImplementation(async (_workspaceId: string, workflowId: string) => {
        setWorkflows((current) => current.filter((workflow) => workflow.id !== workflowId));
        setSelectedWorkflowId(null);
      }),
      createWorkflowState: createWorkflowState.mockImplementation(async (
        _workspaceId: string,
        workflowId: string,
        payload: {
          id?: string;
          name: string;
          color?: string;
          position?: number;
          category?: WorkflowStateCategory;
        },
      ) => {
        let nextWorkflow: WorkflowEntity | null = null;
        setWorkflows((current) => current.map((workflow) => {
          if (workflow.id !== workflowId) {
            return workflow;
          }

          const nextStates = sortStates(workflow.states);
          const insertAt = payload.position ?? nextStates.length;
          nextStates.splice(Math.max(0, Math.min(insertAt, nextStates.length)), 0, {
            id: payload.id ?? `state-${nextStates.length + 1}`,
            workflow_id: workflowId,
            name: payload.name,
            color: payload.color ?? '#94a3b8',
            position: insertAt,
            category: payload.category ?? 'pending',
            created_at: '2026-04-03T12:02:00.000Z',
            updated_at: '2026-04-03T12:02:00.000Z',
          });

          nextWorkflow = {
            ...workflow,
            states: reindexStates(nextStates),
            updated_at: '2026-04-03T12:02:00.000Z',
          };
          return nextWorkflow;
        }));
        return nextWorkflow as WorkflowEntity;
      }),
      updateWorkflowState: updateWorkflowState.mockImplementation(async (
        _workspaceId: string,
        stateId: string,
        patch: {
          name?: string;
          color?: string;
          position?: number;
          category?: WorkflowStateCategory;
        },
      ) => {
        let nextWorkflow: WorkflowEntity | null = null;
        setWorkflows((current) => current.map((workflow) => {
          if (!workflow.states.some((state) => state.id === stateId)) {
            return workflow;
          }

          let nextStates = sortStates(workflow.states).map((state) => (
            state.id === stateId
              ? {
                ...state,
                name: patch.name ?? state.name,
                color: patch.color ?? state.color,
                category: patch.category ?? state.category,
              }
              : state
          ));

          if (patch.position !== undefined) {
            const targetState = nextStates.find((state) => state.id === stateId);
            nextStates = nextStates.filter((state) => state.id !== stateId);
            nextStates.splice(Math.max(0, Math.min(patch.position, nextStates.length)), 0, targetState as WorkflowEntity['states'][number]);
          }

          nextWorkflow = {
            ...workflow,
            states: reindexStates(nextStates),
            updated_at: '2026-04-03T12:03:00.000Z',
          };
          return nextWorkflow;
        }));
        return nextWorkflow as WorkflowEntity;
      }),
      deleteWorkflowState: deleteWorkflowState.mockImplementation(async (_workspaceId: string, stateId: string) => {
        let nextWorkflow: WorkflowEntity | null = null;
        setWorkflows((current) => current.map((workflow) => {
          if (!workflow.states.some((state) => state.id === stateId)) {
            return workflow;
          }

          nextWorkflow = {
            ...workflow,
            states: reindexStates(workflow.states.filter((state) => state.id !== stateId)),
            transitions: workflow.transitions.filter((transition) => transition.from_state_id !== stateId && transition.to_state_id !== stateId),
            updated_at: '2026-04-03T12:04:00.000Z',
          };
          return nextWorkflow;
        }));
        return nextWorkflow as WorkflowEntity;
      }),
      createWorkflowTransition: createWorkflowTransition.mockImplementation(async (
        _workspaceId: string,
        workflowId: string,
        payload: { from_state_id: string; to_state_id: string },
      ) => {
        let nextWorkflow: WorkflowEntity | null = null;
        setWorkflows((current) => current.map((workflow) => {
          if (workflow.id !== workflowId) {
            return workflow;
          }

          nextWorkflow = {
            ...workflow,
            transitions: [
              ...workflow.transitions,
              {
                id: `transition-${payload.from_state_id}-${payload.to_state_id}`,
                workflow_id: workflowId,
                from_state_id: payload.from_state_id,
                to_state_id: payload.to_state_id,
                created_at: '2026-04-03T12:05:00.000Z',
                updated_at: '2026-04-03T12:05:00.000Z',
              },
            ],
            updated_at: '2026-04-03T12:05:00.000Z',
          };
          return nextWorkflow;
        }));
        return nextWorkflow as WorkflowEntity;
      }),
      deleteWorkflowTransition: deleteWorkflowTransition.mockImplementation(async (_workspaceId: string, transitionId: string) => {
        let nextWorkflow: WorkflowEntity | null = null;
        setWorkflows((current) => current.map((workflow) => {
          if (!workflow.transitions.some((transition) => transition.id === transitionId)) {
            return workflow;
          }

          nextWorkflow = {
            ...workflow,
            transitions: workflow.transitions.filter((transition) => transition.id !== transitionId),
            updated_at: '2026-04-03T12:06:00.000Z',
          };
          return nextWorkflow;
        }));
        return nextWorkflow as WorkflowEntity;
      }),
    }), []);

    React.useEffect(() => {
      workflowStoreState = store;
      setIsReady(true);
    }, [store]);

    if (!isReady) {
      return null;
    }

    return (
      <WorkflowBuilderPanel
        workspaceId="workspace-1"
        workflows={workflows}
        selectedWorkflowId={selectedWorkflowId}
        currentBoardWorkflowId={null}
        onSelectWorkflow={setSelectedWorkflowId}
      />
    );
  };

  return {
    Harness,
    spies: {
      createWorkflow,
      updateWorkflow,
      deleteWorkflow,
      createWorkflowState,
      updateWorkflowState,
      deleteWorkflowState,
      createWorkflowTransition,
      deleteWorkflowTransition,
    },
  };
};

describe('WorkflowBuilderPanel', () => {
  it('renders states and transitions in a single matrix', () => {
    const { Harness } = createHarness();

    renderWithProviders(<Harness />);

    expect(screen.getByLabelText('State name for Backlog')).toBeInTheDocument();
    expect(screen.getByLabelText('State category Backlog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Toggle transition from Backlog to In Progress' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Toggle transition from Backlog to Done' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('creates a new state from the matrix footer row', async () => {
    const user = userEvent.setup();
    const { Harness, spies } = createHarness();

    renderWithProviders(<Harness />);

    await user.type(screen.getByPlaceholderText('Add new state...'), 'Review{enter}');

    await waitFor(() => {
      expect(spies.createWorkflowState).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByLabelText('State name for Review')).toBeInTheDocument();
  });

  it('toggles transitions by clicking matrix cells', async () => {
    const user = userEvent.setup();
    const { Harness, spies } = createHarness();

    renderWithProviders(<Harness />);

    const backlogToDone = screen.getByRole('button', { name: 'Toggle transition from Backlog to Done' });
    await user.click(backlogToDone);

    await waitFor(() => {
      expect(spies.createWorkflowTransition).toHaveBeenCalledWith('workspace-1', 'workflow-1', {
        from_state_id: 'state-backlog',
        to_state_id: 'state-done',
      });
    });

    expect(screen.getByRole('button', { name: 'Toggle transition from Backlog to Done' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Toggle transition from Backlog to Done' }));

    await waitFor(() => {
      expect(spies.deleteWorkflowTransition).toHaveBeenCalledWith('workspace-1', 'transition-state-backlog-state-done');
    });

    expect(screen.getByRole('button', { name: 'Toggle transition from Backlog to Done' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('reorders states through drag and drop', async () => {
    const { Harness, spies } = createHarness();

    renderWithProviders(<Harness />);

    await act(async () => {
      (DndKit as { __triggerDragEnd: (event: unknown) => void }).__triggerDragEnd({
        active: {
          data: {
            current: {
              type: 'workflow-state',
              stateId: 'state-backlog',
              index: 0,
            },
          },
        },
        over: {
          data: {
            current: {
              type: 'workflow-state',
              stateId: 'state-done',
              index: 2,
            },
          },
        },
      });
    });

    await waitFor(() => {
      expect(spies.updateWorkflowState).toHaveBeenCalledWith('workspace-1', 'state-backlog', { position: 2 });
    });

    const stateLabels = Array.from(document.querySelectorAll('input[aria-label^="State name for "]'))
      .map((node) => node.getAttribute('aria-label'));

    expect(stateLabels).toEqual([
      'State name for In Progress',
      'State name for Done',
      'State name for Backlog',
    ]);
  });

  it('keeps the preview collapsed by default and opens it on demand', async () => {
    const user = userEvent.setup();
    const { Harness } = createHarness();

    renderWithProviders(<Harness />);

    expect(screen.queryByTestId('workflow-preview-diagram')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /workflow preview/i }));

    expect(screen.getByTestId('workflow-preview-diagram')).toBeInTheDocument();
  });
});
