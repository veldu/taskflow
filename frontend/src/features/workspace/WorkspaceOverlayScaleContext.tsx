import React, { createContext, useContext } from 'react';

const WorkspaceOverlayScaleContext = createContext<number>(1);
const WorkspaceOverlayZIndexContext = createContext<number>(1000);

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

export const useWorkspaceOverlayScale = (): number => useContext(WorkspaceOverlayScaleContext);

export const useWorkspaceOverlayZIndex = (): number => useContext(WorkspaceOverlayZIndexContext);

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
