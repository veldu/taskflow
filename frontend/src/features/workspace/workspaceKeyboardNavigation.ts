import type { WorkspaceKeyboardNavigationPreset } from '../../types/settings';

export const WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE = 'data-workspace-keyboard-blocking';
export const WORKSPACE_KEYBOARD_IGNORE_ATTRIBUTE = 'data-workspace-keyboard-ignore';

export const WORKSPACE_KEYBOARD_PAN_SPEED = 920;
export const WORKSPACE_KEYBOARD_ZOOM_SPEED = 0.75;

export type WorkspaceKeyboardAction =
  | 'move-up'
  | 'move-down'
  | 'move-left'
  | 'move-right'
  | 'zoom-out'
  | 'zoom-in';

type WorkspaceKeyboardPresetDefinition = {
  label: string;
  description: string;
  bindings: Record<WorkspaceKeyboardAction, string>;
};

export const WORKSPACE_KEYBOARD_PRESETS: Record<
  WorkspaceKeyboardNavigationPreset,
  WorkspaceKeyboardPresetDefinition
> = {
  wasd: {
    label: 'WASD + Q/E',
    description: 'Move with WASD and zoom with Q/E.',
    bindings: {
      'move-up': 'w',
      'move-down': 's',
      'move-left': 'a',
      'move-right': 'd',
      'zoom-out': 'q',
      'zoom-in': 'e',
    },
  },
  'left-handed-ijkl': {
    label: 'IJKL + U/O',
    description: 'Move with IJKL and zoom with U/O.',
    bindings: {
      'move-up': 'i',
      'move-down': 'k',
      'move-left': 'j',
      'move-right': 'l',
      'zoom-out': 'u',
      'zoom-in': 'o',
    },
  },
};

const EDITABLE_TARGET_SELECTOR = [
  `[${WORKSPACE_KEYBOARD_IGNORE_ATTRIBUTE}="true"]`,
  'input',
  'textarea',
  'select',
  '[role="textbox"]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[contenteditable="plaintext-only"]',
  '[contenteditable]',
].join(', ');

const normalizeTargetElement = (target: EventTarget | null): Element | null => {
  if (target instanceof Element) {
    return target;
  }

  if (target instanceof Node) {
    return target.parentElement;
  }

  return null;
};

export const normalizeWorkspaceKeyboardKey = (key: string): string => key.trim().toLowerCase();

export const getWorkspaceKeyboardAction = (
  key: string,
  preset: WorkspaceKeyboardNavigationPreset,
): WorkspaceKeyboardAction | null => {
  const normalizedKey = normalizeWorkspaceKeyboardKey(key);
  const bindings = WORKSPACE_KEYBOARD_PRESETS[preset].bindings;

  for (const [action, binding] of Object.entries(bindings) as Array<[WorkspaceKeyboardAction, string]>) {
    if (binding === normalizedKey) {
      return action;
    }
  }

  return null;
};

export const getWorkspaceKeyboardIntent = (
  pressedKeys: Iterable<string>,
  preset: WorkspaceKeyboardNavigationPreset,
) => {
  const normalized = new Set(Array.from(pressedKeys, normalizeWorkspaceKeyboardKey));
  const bindings = WORKSPACE_KEYBOARD_PRESETS[preset].bindings;

  return {
    horizontal:
      Number(normalized.has(bindings['move-right'])) - Number(normalized.has(bindings['move-left'])),
    vertical:
      Number(normalized.has(bindings['move-down'])) - Number(normalized.has(bindings['move-up'])),
    zoom:
      Number(normalized.has(bindings['zoom-in'])) - Number(normalized.has(bindings['zoom-out'])),
  };
};

export const getWorkspaceKeyboardFrameDelta = ({
  pressedKeys,
  preset,
  deltaMs,
  scale,
}: {
  pressedKeys: Iterable<string>;
  preset: WorkspaceKeyboardNavigationPreset;
  deltaMs: number;
  scale: number;
}) => {
  const intent = getWorkspaceKeyboardIntent(pressedKeys, preset);
  const safeScale = scale > 0 ? scale : 1;
  const vectorLength = Math.hypot(intent.horizontal, intent.vertical) || 1;
  const viewportDistance = (WORKSPACE_KEYBOARD_PAN_SPEED * deltaMs) / 1000;
  const worldDistance = viewportDistance / safeScale;

  return {
    canvasDeltaX: intent.horizontal ? -((intent.horizontal / vectorLength) * worldDistance) : 0,
    canvasDeltaY: intent.vertical ? -((intent.vertical / vectorLength) * worldDistance) : 0,
    zoomFactor: Math.exp(((WORKSPACE_KEYBOARD_ZOOM_SPEED * deltaMs) / 1000) * intent.zoom),
  };
};

export const isEditableWorkspaceKeyboardTarget = (target: EventTarget | null): boolean => {
  const element = normalizeTargetElement(target);
  if (!element) {
    return false;
  }

  if (element instanceof HTMLElement && element.isContentEditable) {
    return true;
  }

  return element.closest(EDITABLE_TARGET_SELECTOR) !== null;
};

export const hasBlockingWorkspaceOverlay = (root: ParentNode = document): boolean =>
  root.querySelector(`[${WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE}="true"]`) !== null;

export const shouldHandleWorkspaceKeyboardNavigation = ({
  event,
  activeWorkspaceId,
  isEnabled,
  preset,
  root = document,
}: {
  event: KeyboardEvent;
  activeWorkspaceId: string | null;
  isEnabled: boolean;
  preset: WorkspaceKeyboardNavigationPreset;
  root?: ParentNode;
}): boolean => {
  if (!activeWorkspaceId || !isEnabled) {
    return false;
  }

  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }

  if (!getWorkspaceKeyboardAction(event.key, preset)) {
    return false;
  }

  if (hasBlockingWorkspaceOverlay(root)) {
    return false;
  }

  if (isEditableWorkspaceKeyboardTarget(event.target) || isEditableWorkspaceKeyboardTarget(document.activeElement)) {
    return false;
  }

  return true;
};
