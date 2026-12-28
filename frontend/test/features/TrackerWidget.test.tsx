import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TrackerWidget } from '../../src/features/TrackerWidget/TrackerWidget';
import { useCalendarStore } from '../../src/store/useCalendarStore';
import { useTaskStore } from '../../src/store/useTaskStore';
import { useWorkspaceStore } from '../../src/store/useWorkspaceStore';
import type { TaskEntity } from '../../src/types/widget';

const task = {
  id: 'task-1',
  title: 'Write report',
  description: '',
  tags: [],
  initiative_id: null,
  current_state_id: 'todo',
  workflow_id: 'wf',
  workflow: { columns: {}, column_order: [], completion_mode: 'manual' },
  tracked_minutes: 0,
  estimate_minutes: null,
} as unknown as TaskEntity;

const onSave = vi.fn();
const createTimeEntry = vi.fn();
const updateTimeEntry = vi.fn();

const Harness = () => {
  const [config, setConfig] = useState<unknown>({ version: 1, focusNote: 'Deep work' });
  return (
    <TrackerWidget
      widgetId="tracker"
      config={config}
      onConfigChange={(next) => {
        onSave(next);
        setConfig(next);
      }}
    />
  );
};

describe('TrackerWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useWorkspaceStore.setState({ activeWorkspaceId: 'ws' });
    useTaskStore.setState({
      tasksByWorkspace: { ws: [task] },
      tasksLoadedByWorkspace: { ws: true },
      tasksLoadingByWorkspace: { ws: false },
    });
    useCalendarStore.setState({
      activeTimeEntryByWorkspace: { ws: null },
      ensureTrackerBootstrap: vi.fn(),
      createTimeEntry,
      updateTimeEntry,
    });
  });

  it('keeps the chosen task, saves it and can start the timer', async () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();

    await userEvent.click(screen.getByPlaceholderText('Search or select task...'));
    await userEvent.click(screen.getByRole('button', { name: /Write report/ }));

    expect(onSave).toHaveBeenCalledWith({ version: 1, focusNote: 'Deep work', selectedTaskId: 'task-1' });
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(createTimeEntry).toHaveBeenCalledWith('ws', expect.objectContaining({ taskId: 'task-1' }));

    await userEvent.click(screen.getByRole('button', { name: 'Clear selected task' }));
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ selectedTaskId: null }));
  });

  it('keeps a task selected after pausing a timer started elsewhere', async () => {
    useCalendarStore.setState({
      activeTimeEntryByWorkspace: {
        ws: { id: 'entry', task_id: 'task-1', started_at: new Date().toISOString() } as never,
      },
    });
    render(<Harness />);

    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));

    await waitFor(() => expect(updateTimeEntry).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ selectedTaskId: 'task-1' }));
  });
});
