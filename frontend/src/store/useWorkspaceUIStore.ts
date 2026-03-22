import { create } from 'zustand';

type WorkspaceUIStore = {
  focusedWidgetId: string | null;
  setFocusedWidgetId: (id: string | null) => void;
};

export const useWorkspaceUIStore = create<WorkspaceUIStore>()((set) => ({
  focusedWidgetId: null,
  setFocusedWidgetId: (id) => set({ focusedWidgetId: id }),
}));
