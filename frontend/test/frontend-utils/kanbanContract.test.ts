import { describe, expect, it } from 'vitest';
import {
  createDefaultKanbanBoardConfig,
  normalizeKanbanBoardConfig,
} from '../../src/features/KanbanWidget/kanbanContract';

describe('kanbanContract', () => {
  it('normalizes columns, order and deduplicated tag catalog entries', () => {
    const normalized = normalizeKanbanBoardConfig({
      workflowId: 'workflow-1',
      completionMode: 'workflow_terminal',
      taskTypeIds: ['type-a', null, '', 'type-b'],
      columnOrder: ['column-2'],
      columns: {
        'column-1': {
          title: '',
          color: '',
          kind: 'unknown',
        },
        'column-2': {
          title: 'Doing',
          color: '#38bdf8',
          kind: 'active',
        },
        'column-bad': null,
      },
      tagCatalog: [
        { id: 'tag-1', label: 'Urgent', color: '#ef4444' },
        { id: 'tag-2', label: 'urgent', color: '#22c55e' },
        { label: 'Review' },
      ],
    });

    expect(normalized.workflowId).toBe('workflow-1');
    expect(normalized.completionMode).toBe('workflow_terminal');
    expect(normalized.taskTypeIds).toEqual(['type-a', 'type-b']);
    expect(normalized.columnOrder).toEqual(['column-2', 'column-1']);
    expect(normalized.columns['column-1']).toMatchObject({
      id: 'column-1',
      title: 'Nueva columna',
      color: '#94a3b8',
      kind: 'pending',
    });
    expect(normalized.tagCatalog).toHaveLength(2);
    expect(normalized.tagCatalog[0]).toEqual({
      id: 'tag-1',
      label: 'Urgent',
      color: '#ef4444',
    });
    expect(normalized.tagCatalog[1]).toMatchObject({
      label: 'Review',
      color: '#38bdf8',
    });
    expect(typeof normalized.tagCatalog[1]?.id).toBe('string');
  });

  it('falls back to the default board config when no valid columns remain', () => {
    const normalized = normalizeKanbanBoardConfig({
      columnOrder: [],
      columns: {
        broken: null,
      },
    });

    const defaultConfig = createDefaultKanbanBoardConfig();

    expect(normalized.version).toBe(6);
    expect(normalized.workflowId).toBe(null);
    expect(normalized.columnOrder).toHaveLength(defaultConfig.columnOrder.length);
    expect(Object.keys(normalized.columns)).toHaveLength(Object.keys(defaultConfig.columns).length);
  });
});
