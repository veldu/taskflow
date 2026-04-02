import { describe, expect, it } from 'vitest';
import {
  appendWidgetToWorkspace,
  removeWidgetFromWorkspaces,
  updateWidgetInWorkspaces,
} from '../../src/store/workspaceDomainHelpers';
import { createWidget, createWorkspace } from '../helpers/fixtures';

describe('workspaceDomainHelpers', () => {
  it('updates only the targeted widget and preserves unrelated workspace references', () => {
    const untouchedWorkspace = createWorkspace({
      id: 'workspace-2',
      widgets: [createWidget({ id: 'widget-2', workspace_id: 'workspace-2' })],
    });
    const targetWorkspace = createWorkspace({
      id: 'workspace-1',
      widgets: [createWidget({ id: 'widget-1', name: 'Before' })],
    });

    const nextWorkspaces = updateWidgetInWorkspaces(
      [targetWorkspace, untouchedWorkspace],
      'widget-1',
      (widget) => ({ ...widget, name: 'After' }),
    );

    expect(nextWorkspaces[0].widgets[0].name).toBe('After');
    expect(nextWorkspaces[1]).toBe(untouchedWorkspace);
  });

  it('appends and removes widgets from the correct workspace only', () => {
    const widget = createWidget({ id: 'widget-added' });
    const baseWorkspaces = [
      createWorkspace({ id: 'workspace-1', widgets: [] }),
      createWorkspace({ id: 'workspace-2', widgets: [createWidget({ id: 'widget-keep', workspace_id: 'workspace-2' })] }),
    ];

    const appended = appendWidgetToWorkspace(baseWorkspaces, 'workspace-1', widget);
    expect(appended[0].widgets).toHaveLength(1);
    expect(appended[1].widgets[0].id).toBe('widget-keep');

    const removed = removeWidgetFromWorkspaces(appended, 'widget-added');
    expect(removed[0].widgets).toHaveLength(0);
    expect(removed[1].widgets[0].id).toBe('widget-keep');
  });
});
