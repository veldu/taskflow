export const MIN_WORKSPACE_ZOOM = 0.35;
export const DEFAULT_WORKSPACE_ZOOM = 1;
export const MAX_WORKSPACE_ZOOM = 1.5;
export const WORKSPACE_ZOOM_STEP = 0.12;
export const WORKSPACE_PINCH_ZOOM_FACTOR = 0.0018;
export const WORKSPACE_WHEEL_ZOOM_FACTOR = 0.0012;

export const clampWorkspaceZoom = (value: number) =>
  Math.min(Math.max(value, MIN_WORKSPACE_ZOOM), MAX_WORKSPACE_ZOOM);
