import React, { useMemo } from 'react';
import type { TaskListWidgetConfig } from '../../types/widget';
import { normalizeTaskListConfig } from './taskListUtils';

interface TaskListWidgetSettingsProps {
  config: unknown;
  onConfigChange: (config: TaskListWidgetConfig) => void;
}

const DISPLAY_OPTIONS: { key: keyof TaskListWidgetConfig['display']; label: string; description: string }[] = [
  { key: 'showCompleteButton', label: 'Completion button', description: 'Circle button to mark tasks as done.' },
  { key: 'showWorkflow', label: 'Workflow', description: 'Shows the workflow name next to the state.' },
  { key: 'showState', label: 'State', description: 'Colored pill with the current task state.' },
  { key: 'showDueDate', label: 'Due date', description: 'Date badge in the secondary row.' },
  { key: 'showTaskType', label: 'Task type', description: 'Type label with icon in the secondary row.' },
  { key: 'showEpic', label: 'Epic', description: 'Epic name in the secondary row.' },
  { key: 'showTags', label: 'Tags', description: 'Tag pills in the secondary row.' },
];

export const TaskListWidgetSettings: React.FC<TaskListWidgetSettingsProps> = ({ config, onConfigChange }) => {
  const taskListConfig = useMemo(() => normalizeTaskListConfig(config), [config]);

  const setDisplay = (key: keyof TaskListWidgetConfig['display'], value: boolean) => {
    onConfigChange({ ...taskListConfig, display: { ...taskListConfig.display, [key]: value } });
  };

  return (
    <div className="space-y-3">
      {DISPLAY_OPTIONS.map(({ key, label, description }) => (
        <div
          key={key}
          className="rounded-[1.25rem] border p-4"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={taskListConfig.display[key]}
              onChange={(event) => setDisplay(key, event.target.checked)}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-bold text-[var(--text-primary)]">{label}</span>
              <span className="mt-1 block text-sm text-[var(--text-secondary)]">{description}</span>
            </span>
          </label>
        </div>
      ))}
    </div>
  );
};
