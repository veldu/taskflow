import { useSettingsStore } from '../../src/store/useSettingsStore';
import { useWidgetStore } from '../../src/store/useWidgetStore';
import { useWorkspaceStore } from '../../src/store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../src/store/useWorkspaceUIStore';

type ResettableStore = {
  getInitialState: () => unknown;
  setState: (partial: unknown, replace?: boolean) => void;
};

const STORES: ResettableStore[] = [
  useWorkspaceUIStore,
  useSettingsStore,
  useWorkspaceStore,
  useWidgetStore,
];

const resetStore = (store: ResettableStore) => {
  store.setState(store.getInitialState(), true);
};

export const resetAllStores = () => {
  STORES.forEach(resetStore);
};
