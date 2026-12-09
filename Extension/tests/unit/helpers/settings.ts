// An in-memory storage area and change event, shaped like chrome.storage, for settings tests.
import { createSettingsStore, type SettingsStore } from "../../../src/settings";

type Listener = (changes: Record<string, { newValue?: unknown }>, area: string) => void;

export function memoryStorage(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const listeners = new Set<Listener>();
  const area = {
    async get(key: string) {
      return key in data ? { [key]: structuredClone(data[key]) } : {};
    },
    async set(items: Record<string, unknown>) {
      const changes: Record<string, { newValue?: unknown }> = {};
      for (const [k, v] of Object.entries(items)) {
        data[k] = structuredClone(v);
        changes[k] = { newValue: structuredClone(v) };
      }
      for (const l of listeners) l(changes, "local");
    },
  };
  const changed = {
    addListener: (l: Listener) => listeners.add(l),
    removeListener: (l: Listener) => listeners.delete(l),
  };
  const store: SettingsStore = createSettingsStore(area, changed);
  return { data, area, changed, store, listeners };
}
