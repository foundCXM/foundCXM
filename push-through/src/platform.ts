const STORAGE_KEY = 'push_through_progress_v1';
const MUTE_STORAGE_KEY = 'push_through_muted_v1';
const TIMER_STORAGE_KEY = 'push_through_timer_mode_v1';
const memoryFallback = new Map<string, string>();

interface SavedProgress {
  level: number;
}

function readLocalFallback(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

function writeLocalFallback(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memoryFallback.set(key, value);
  }
}

async function readStoredValue<T>(key: string): Promise<T | null> {
  try {
    const pfStorage = window.pillowfort?.storage;
    if (pfStorage && typeof pfStorage.get === 'function') {
      const result = await Promise.race([
        pfStorage.get<T>(key, undefined),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
      ]);
      if (result !== null && result !== undefined) {
        return result;
      }
    } else if (pfStorage && typeof pfStorage.getItem === 'function') {
      const raw = await Promise.race([
        Promise.resolve(pfStorage.getItem(key)),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
      ]);
      if (raw !== null && raw !== undefined) {
        return JSON.parse(raw) as T;
      }
    }

    const localRaw = readLocalFallback(key);
    if (localRaw !== null) {
      return JSON.parse(localRaw) as T;
    }
  } catch {
    // Ignore malformed or unavailable storage
  }
  return null;
}

function writeStoredValue<T>(key: string, value: T): void {
  const payload = JSON.stringify(value);
  try {
    const pfStorage = window.pillowfort?.storage;
    if (pfStorage && typeof pfStorage.set === 'function') {
      void Promise.resolve(pfStorage.set(key, value)).catch(() => {});
    } else if (pfStorage && typeof pfStorage.setItem === 'function') {
      void Promise.resolve(pfStorage.setItem(key, payload)).catch(() => {});
    }
  } catch {
    // Ignore platform storage errors
  }
  // Always mirror to localStorage fallback when accessible
  writeLocalFallback(key, payload);
}

export async function loadSavedLevel(): Promise<number | null> {
  const parsed = await readStoredValue<Partial<SavedProgress> | string>(STORAGE_KEY);
  if (!parsed) return null;
  if (typeof parsed === 'string') {
    try {
      const obj = JSON.parse(parsed) as Partial<SavedProgress>;
      if (typeof obj.level === 'number' && Number.isInteger(obj.level) && obj.level >= 1) {
        return obj.level;
      }
    } catch {
      return null;
    }
  } else if (typeof parsed.level === 'number' && Number.isInteger(parsed.level) && parsed.level >= 1) {
    return parsed.level;
  }
  return null;
}

export function saveLevel(level: number): void {
  writeStoredValue<SavedProgress>(STORAGE_KEY, { level });
}

export function readMutedSync(): boolean {
  const raw = readLocalFallback(MUTE_STORAGE_KEY);
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return false;
}

export async function loadMutedSetting(): Promise<boolean | null> {
  const val = await readStoredValue<boolean | string>(MUTE_STORAGE_KEY);
  if (typeof val === 'boolean') return val;
  if (val === 'true' || val === '1') return true;
  if (val === 'false' || val === '0') return false;
  return null;
}

export function saveMutedSetting(muted: boolean): void {
  writeStoredValue<boolean>(MUTE_STORAGE_KEY, muted);
}

export function readTimerModeSync(): boolean {
  const raw = readLocalFallback(TIMER_STORAGE_KEY);
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return false;
}

export async function loadTimerModeSetting(): Promise<boolean | null> {
  const val = await readStoredValue<boolean | string>(TIMER_STORAGE_KEY);
  if (typeof val === 'boolean') return val;
  if (val === 'true' || val === '1') return true;
  if (val === 'false' || val === '0') return false;
  return null;
}

export function saveTimerModeSetting(enabled: boolean): void {
  writeStoredValue<boolean>(TIMER_STORAGE_KEY, enabled);
}

export function triggerHaptic(durationMs = 8): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Haptics unsupported or blocked
  }
}
