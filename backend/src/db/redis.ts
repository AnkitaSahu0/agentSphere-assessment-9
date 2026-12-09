import Redis from 'ioredis';
import { env } from '../config/env';

export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  incrWindow(key: string, windowSeconds: number): Promise<number>;
  ping(): Promise<string>;
  mode: 'redis' | 'memory';
  close(): Promise<void>;
}

class MemoryStore implements CacheStore {
  mode: 'memory' = 'memory';
  private store = new Map<string, { value: string; expiresAt: number | null }>();
  private counters = new Map<string, { count: number; expiresAt: number }>();

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : null;
    this.store.set(key, { value, expiresAt });
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  async incrWindow(key: string, windowSeconds: number): Promise<number> {
    const now = Date.now();
    const cur = this.counters.get(key);
    if (!cur || now > cur.expiresAt) {
      this.counters.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
      return 1;
    }
    cur.count += 1;
    return cur.count;
  }

  async ping(): Promise<string> {
    return 'PONG (in-memory)';
  }

  async close(): Promise<void> {
    this.store.clear();
    this.counters.clear();
  }
}

let cacheInstance: CacheStore | null = null;

export function getCache(): CacheStore {
  if (cacheInstance) return cacheInstance;

  if (env.REDIS_URL && env.NODE_ENV !== 'test') {
    const client = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 2,
      connectTimeout: 3000,
      lazyConnect: true,
    });
    const memFallback = new MemoryStore();

    cacheInstance = {
      mode: 'redis',
      async get(key: string) {
        try {
          return await client.get(key);
        } catch {
          return memFallback.get(key);
        }
      },
      async set(key: string, value: string, ttlSeconds?: number) {
        try {
          if (ttlSeconds) await client.set(key, value, 'EX', ttlSeconds);
          else await client.set(key, value);
        } catch {
          await memFallback.set(key, value, ttlSeconds);
        }
      },
      async del(key: string) {
        try {
          await client.del(key);
        } catch {
          await memFallback.del(key);
        }
      },
      async incrWindow(key: string, windowSeconds: number) {
        try {
          const val = await client.incr(key);
          if (val === 1) await client.expire(key, windowSeconds);
          return val;
        } catch {
          return memFallback.incrWindow(key, windowSeconds);
        }
      },
      async ping() {
        try {
          return await client.ping();
        } catch {
          return 'FALLBACK_MEMORY';
        }
      },
      async close() {
        try {
          await client.quit();
        } catch {
          // ignore
        }
      },
    };
    return cacheInstance;
  }

  cacheInstance = new MemoryStore();
  return cacheInstance;
}
