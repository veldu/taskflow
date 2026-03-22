import { create } from 'zustand';

type WorkspaceUIStore = {
  focusedWidgetId: string | null;
  workspaceZoom: number;
  setFocusedWidgetId: (id: string | null) => void;
  setWorkspaceZoom: (zoom: number) => void;
};

export const useWorkspaceUIStore = create<WorkspaceUIStore>()((set) => ({
  focusedWidgetId: null,
  workspaceZoom: 1,
  setFocusedWidgetId: (id) => set({ focusedWidgetId: id }),
  setWorkspaceZoom: (zoom) => set({ workspaceZoom: zoom }),
}));
