import { useContext } from 'react';
import {
  WorkspaceOverlayScaleContext,
  WorkspaceOverlayZIndexContext,
} from './workspaceOverlayContext';

export const useWorkspaceOverlayScale = (): number => useContext(WorkspaceOverlayScaleContext);

export const useWorkspaceOverlayZIndex = (): number => useContext(WorkspaceOverlayZIndexContext);
