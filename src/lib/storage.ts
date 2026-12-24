// Safe localStorage wrapper with in-memory fallback for restricted/sandboxed iframes.
const memoryFallback = new Map<string, string>();

function getLocalStorageSafe(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const storage = window.localStorage;
    if (!storage) return null;
    return storage;
  } catch {
    return null;
  }
}

export function safeGetStorageItem(key: string): string | null {
  const storage = getLocalStorageSafe();
  if (storage) {
    try {
      return storage.getItem(key);
    } catch {
      // Fall through to in-memory store
    }
  }
  return memoryFallback.get(key) ?? null;
}

export function safeSetStorageItem(key: string, value: string): boolean {
  memoryFallback.set(key, value);
  const storage = getLocalStorageSafe();
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeRemoveStorageItem(key: string): void {
  memoryFallback.delete(key);
  const storage = getLocalStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Ignore restricted storage removal errors
  }
}

export function safeClearAppStorage(): void {
  memoryFallback.clear();
  const storage = getLocalStorageSafe();
  if (!storage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith('mehfooz_')) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => storage.removeItem(key));
  } catch {
    try {
      storage.clear();
    } catch {
      // Ignore clear error in restricted contexts
    }
  }
}

export function safeJsonParse<T>(raw: string | null, validator: (val: unknown) => val is T): T | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validator(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
