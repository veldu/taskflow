import React from 'react';
import {
  WorkspaceOverlayScaleContext,
  WorkspaceOverlayZIndexContext,
} from './workspaceOverlayContext';

interface WorkspaceOverlayScaleProviderProps {
  value: number;
  children: React.ReactNode;
}

export const WorkspaceOverlayScaleProvider: React.FC<WorkspaceOverlayScaleProviderProps> = ({
  value,
  children,
}) => (
  <WorkspaceOverlayScaleContext.Provider value={value > 0 ? value : 1}>
    {children}
  </WorkspaceOverlayScaleContext.Provider>
);

interface WorkspaceOverlayLayerProviderProps {
  zIndex: number;
  children: React.ReactNode;
}

export const WorkspaceOverlayLayerProvider: React.FC<WorkspaceOverlayLayerProviderProps> = ({
  zIndex,
  children,
}) => (
  <WorkspaceOverlayZIndexContext.Provider value={zIndex}>
    {children}
  </WorkspaceOverlayZIndexContext.Provider>
);
