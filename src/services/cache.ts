interface CacheItem<T> {
  value: T;
  expiresAt: number;
  storedAt: number;
}

export class TtlCache {
  private memory = new Map<string, CacheItem<unknown>>();
  private storagePrefix: string;

  constructor(storagePrefix = 'tbz_cache:') {
    this.storagePrefix = storagePrefix;
  }

  get<T>(key: string): T | null {
    const now = Date.now();
    const mem = this.memory.get(key);
    if (mem) {
      if (mem.expiresAt > now) {
        return mem.value as T;
      }
      this.memory.delete(key);
    }

    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(this.storagePrefix + key);
        if (raw) {
          const parsed = JSON.parse(raw) as CacheItem<T>;
          if (parsed.expiresAt > now) {
            this.memory.set(key, parsed);
            return parsed.value;
          }
          localStorage.removeItem(this.storagePrefix + key);
        }
      } catch {
        // Ignore storage errors
      }
    }
    return null;
  }

  set<T>(key: string, value: T, ttlMinutes: number): void {
    if (ttlMinutes <= 0) return;
    const now = Date.now();
    const item: CacheItem<T> = {
      value,
      storedAt: now,
      expiresAt: now + ttlMinutes * 60_000,
    };
    this.memory.set(key, item);

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(this.storagePrefix + key, JSON.stringify(item));
      } catch {
        // Quota exceeded; keep in memory only
      }
    }
  }

  clear(): void {
    this.memory.clear();
    if (typeof localStorage !== 'undefined') {
      const toRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith(this.storagePrefix)) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        localStorage.removeItem(k);
      }
    }
  }

  countValid(): number {
    const now = Date.now();
    let count = 0;
    for (const [k, item] of this.memory.entries()) {
      if (item.expiresAt > now) {
        count += 1;
      } else {
        this.memory.delete(k);
      }
    }
    return count;
  }
}

export const frontendCache = new TtlCache();
