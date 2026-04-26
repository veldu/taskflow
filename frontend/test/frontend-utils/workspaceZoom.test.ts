import { describe, expect, it } from 'vitest';
import {
  MAX_WORKSPACE_ZOOM,
  MIN_WORKSPACE_ZOOM,
  clampWorkspaceZoom,
} from '../../src/features/workspace/workspaceZoom';

describe('workspaceZoom', () => {
  it('clamps zoom values to the supported range', () => {
    expect(clampWorkspaceZoom(MIN_WORKSPACE_ZOOM - 1)).toBe(MIN_WORKSPACE_ZOOM);
    expect(clampWorkspaceZoom(MAX_WORKSPACE_ZOOM + 1)).toBe(MAX_WORKSPACE_ZOOM);
    expect(clampWorkspaceZoom(0.72)).toBe(0.72);
  });
});
