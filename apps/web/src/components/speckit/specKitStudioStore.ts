import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";

export const SPECKIT_CONVERGE_TAB_ID = "__speckit_converge__";

const DEFAULT_CHAT_DOCK_WIDTH = 400;
const MIN_CHAT_DOCK_WIDTH = 300;
const MAX_CHAT_DOCK_WIDTH = 640;

export function clampSpecKitChatDockWidth(width: number): number {
  return Math.max(MIN_CHAT_DOCK_WIDTH, Math.min(MAX_CHAT_DOCK_WIDTH, Math.round(width)));
}

interface SpecKitStudioStoreState {
  readonly openByThreadKey: Record<string, boolean>;
  readonly activeFeatureByThreadKey: Record<string, string | null>;
  readonly openTabsBySpecKey: Record<string, ReadonlyArray<string>>;
  readonly activeTabBySpecKey: Record<string, string | null>;
  readonly explorerOpen: boolean;
  readonly chatDockOpen: boolean;
  readonly chatDockWidth: number;
  readonly openStudio: (threadRef: ScopedThreadRef, featurePath?: string | null) => void;
  readonly closeStudio: (threadRef: ScopedThreadRef) => void;
  readonly setActiveFeature: (threadRef: ScopedThreadRef, featurePath: string | null) => void;
  readonly openSpecTab: (specKey: string, tabId: string) => void;
  readonly closeSpecTab: (specKey: string, tabId: string) => void;
  readonly setActiveSpecTab: (specKey: string, tabId: string | null) => void;
  readonly seedSpecTabs: (specKey: string, tabs: ReadonlyArray<string>) => void;
  readonly toggleExplorer: () => void;
  readonly toggleChatDock: () => void;
  readonly setChatDockOpen: (open: boolean) => void;
  readonly setChatDockWidth: (width: number) => void;
}

export const useSpecKitStudioStore = create<SpecKitStudioStoreState>((set) => ({
  openByThreadKey: {},
  activeFeatureByThreadKey: {},
  openTabsBySpecKey: {},
  activeTabBySpecKey: {},
  explorerOpen: true,
  chatDockOpen: true,
  chatDockWidth: DEFAULT_CHAT_DOCK_WIDTH,

  openStudio: (threadRef, featurePath) => {
    const key = scopedThreadKey(threadRef);
    set((state) => ({
      openByThreadKey: { ...state.openByThreadKey, [key]: true },
      ...(featurePath !== undefined
        ? { activeFeatureByThreadKey: { ...state.activeFeatureByThreadKey, [key]: featurePath } }
        : {}),
    }));
  },

  closeStudio: (threadRef) => {
    const key = scopedThreadKey(threadRef);
    set((state) => {
      if (!state.openByThreadKey[key]) return state;
      return {
        openByThreadKey: { ...state.openByThreadKey, [key]: false },
      };
    });
  },

  setActiveFeature: (threadRef, featurePath) => {
    const key = scopedThreadKey(threadRef);
    set((state) => ({
      activeFeatureByThreadKey: { ...state.activeFeatureByThreadKey, [key]: featurePath },
    }));
  },

  openSpecTab: (specKey, tabId) => {
    set((state) => {
      const existing = state.openTabsBySpecKey[specKey] ?? [];
      const nextTabs = existing.includes(tabId) ? existing : [...existing, tabId];
      return {
        openTabsBySpecKey: { ...state.openTabsBySpecKey, [specKey]: nextTabs },
        activeTabBySpecKey: { ...state.activeTabBySpecKey, [specKey]: tabId },
      };
    });
  },

  closeSpecTab: (specKey, tabId) => {
    set((state) => {
      const existing = state.openTabsBySpecKey[specKey] ?? [];
      const index = existing.indexOf(tabId);
      if (index === -1) return state;
      const nextTabs = existing.filter((entry) => entry !== tabId);
      const currentActive = state.activeTabBySpecKey[specKey] ?? null;
      const nextActive =
        currentActive === tabId ? (nextTabs[Math.max(0, index - 1)] ?? null) : currentActive;
      return {
        openTabsBySpecKey: { ...state.openTabsBySpecKey, [specKey]: nextTabs },
        activeTabBySpecKey: { ...state.activeTabBySpecKey, [specKey]: nextActive },
      };
    });
  },

  setActiveSpecTab: (specKey, tabId) => {
    set((state) => ({
      activeTabBySpecKey: { ...state.activeTabBySpecKey, [specKey]: tabId },
    }));
  },

  seedSpecTabs: (specKey, tabs) => {
    set((state) => {
      if (state.openTabsBySpecKey[specKey] !== undefined) return state;
      return {
        openTabsBySpecKey: { ...state.openTabsBySpecKey, [specKey]: tabs },
        activeTabBySpecKey: { ...state.activeTabBySpecKey, [specKey]: tabs[0] ?? null },
      };
    });
  },

  toggleExplorer: () => set((state) => ({ explorerOpen: !state.explorerOpen })),
  toggleChatDock: () => set((state) => ({ chatDockOpen: !state.chatDockOpen })),
  setChatDockOpen: (open) => set({ chatDockOpen: open }),
  setChatDockWidth: (width) => set({ chatDockWidth: clampSpecKitChatDockWidth(width) }),
}));

export function selectSpecKitStudioOpen(
  openByThreadKey: Record<string, boolean>,
  threadRef: ScopedThreadRef | null,
): boolean {
  if (!threadRef) return false;
  return openByThreadKey[scopedThreadKey(threadRef)] === true;
}

export function selectSpecKitActiveFeature(
  activeFeatureByThreadKey: Record<string, string | null>,
  threadRef: ScopedThreadRef | null,
): string | null {
  if (!threadRef) return null;
  return activeFeatureByThreadKey[scopedThreadKey(threadRef)] ?? null;
}
