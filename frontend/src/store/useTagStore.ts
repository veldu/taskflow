import { create } from 'zustand';
import {
  fetchWorkspaceTags,
  createWorkspaceTagRequest,
  deleteWorkspaceTagRequest,
} from '../features/tags/tagApi';
import type { KanbanTaskTag } from '../types/widget';

type TagStore = {
  tagsByWorkspace: Record<string, KanbanTaskTag[]>;
  tagsLoadedByWorkspace: Record<string, boolean>;
  loadWorkspaceTags: (workspaceId: string) => Promise<void>;
  createTag: (workspaceId: string, tag: KanbanTaskTag) => Promise<KanbanTaskTag>;
  deleteTag: (workspaceId: string, tagId: string, tagLabel: string) => Promise<void>;
};

export const useTagStore = create<TagStore>()((set, get) => ({
  tagsByWorkspace: {},
  tagsLoadedByWorkspace: {},

  loadWorkspaceTags: async (workspaceId) => {
    if (get().tagsLoadedByWorkspace[workspaceId]) return;
    try {
      const tags = await fetchWorkspaceTags(workspaceId);
      set((state) => ({
        tagsByWorkspace: { ...state.tagsByWorkspace, [workspaceId]: tags },
        tagsLoadedByWorkspace: { ...state.tagsLoadedByWorkspace, [workspaceId]: true },
      }));
    } catch (error) {
      console.error('Error cargando tags del workspace', error);
    }
  },

  createTag: async (workspaceId, tag) => {
    const existing = (get().tagsByWorkspace[workspaceId] ?? []).find(
      (t) => t.label.toLowerCase() === tag.label.toLowerCase(),
    );
    if (existing) return existing;

    const created = await createWorkspaceTagRequest(workspaceId, tag);
    set((state) => ({
      tagsByWorkspace: {
        ...state.tagsByWorkspace,
        [workspaceId]: [...(state.tagsByWorkspace[workspaceId] ?? []), created],
      },
    }));
    return created;
  },

  deleteTag: async (workspaceId, tagId, tagLabel) => {
    await deleteWorkspaceTagRequest(workspaceId, tagId);
    const labelLower = tagLabel.toLowerCase();
    set((state) => ({
      tagsByWorkspace: {
        ...state.tagsByWorkspace,
        [workspaceId]: (state.tagsByWorkspace[workspaceId] ?? []).filter(
          (t) => t.label.toLowerCase() !== labelLower,
        ),
      },
    }));
  },
}));
