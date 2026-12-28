import { describe, expect, it } from 'vitest';
import {
  getWorkspaceKeyboardFrameDelta,
  getWorkspaceKeyboardAction,
  getWorkspaceKeyboardIntent,
  shouldHandleWorkspaceKeyboardNavigation,
  WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE,
} from '../../src/features/workspace/workspaceKeyboardNavigation';

describe('workspaceKeyboardNavigation', () => {
  it('maps each preset to the expected movement and zoom keys', () => {
    expect(getWorkspaceKeyboardAction('w', 'wasd')).toBe('move-up');
    expect(getWorkspaceKeyboardAction('e', 'wasd')).toBe('zoom-in');
    expect(getWorkspaceKeyboardAction('i', 'left-handed-ijkl')).toBe('move-up');
    expect(getWorkspaceKeyboardAction('o', 'left-handed-ijkl')).toBe('zoom-in');
  });

  it('builds movement and zoom intent from the pressed key set', () => {
    expect(getWorkspaceKeyboardIntent(['w', 'd', 'e'], 'wasd')).toEqual({
      horizontal: 1,
      vertical: -1,
      zoom: 1,
    });

    expect(getWorkspaceKeyboardIntent(['i', 'j', 'u'], 'left-handed-ijkl')).toEqual({
      horizontal: -1,
      vertical: -1,
      zoom: -1,
    });
  });

  it('computes pan and zoom deltas for each preset without slowing movement at different zoom levels', () => {
    expect(getWorkspaceKeyboardFrameDelta({
      pressedKeys: ['w'],
      preset: 'wasd',
      deltaMs: 100,
      scale: 1,
    })).toMatchObject({
      canvasDeltaX: 0,
      canvasDeltaY: expect.any(Number),
      zoomFactor: 1,
    });
    expect(getWorkspaceKeyboardFrameDelta({
      pressedKeys: ['w'],
      preset: 'wasd',
      deltaMs: 100,
      scale: 0.5,
    }).canvasDeltaY).toBeGreaterThan(getWorkspaceKeyboardFrameDelta({
      pressedKeys: ['w'],
      preset: 'wasd',
      deltaMs: 100,
      scale: 1,
    }).canvasDeltaY);

    expect(getWorkspaceKeyboardFrameDelta({
      pressedKeys: ['o'],
      preset: 'left-handed-ijkl',
      deltaMs: 100,
      scale: 0.7,
    }).zoomFactor).toBeGreaterThan(1);
  });

  it('ignores navigation while typing or when a blocking overlay is open', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    const typingEvent = new KeyboardEvent('keydown', { key: 'w', bubbles: true });
    Object.defineProperty(typingEvent, 'target', { value: input });

    expect(shouldHandleWorkspaceKeyboardNavigation({
      event: typingEvent,
      activeWorkspaceId: 'workspace-1',
      isEnabled: true,
      preset: 'wasd',
    })).toBe(false);

    document.body.innerHTML = `<div ${WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE}="true"></div>`;

    const overlayEvent = new KeyboardEvent('keydown', { key: 'w', bubbles: true });
    Object.defineProperty(overlayEvent, 'target', { value: document.body });

    expect(shouldHandleWorkspaceKeyboardNavigation({
      event: overlayEvent,
      activeWorkspaceId: 'workspace-1',
      isEnabled: true,
      preset: 'wasd',
    })).toBe(false);

    document.body.innerHTML = '';
  });
});
