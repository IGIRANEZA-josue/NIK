import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

/**
 * Redis wrapper with in-memory fallback for local dev without Redis.
 * Used for booking holds (TTL), availability cache and job coordination.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private memory = new Map<string, { value: string; expiresAt: number }>();

  constructor() {
    const url = process.env.REDIS_URL;
    if (url) {
      try {
        this.client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1 });
        this.client.on('error', (e) => this.logger.warn(`Redis error (using memory fallback): ${e.message}`));
        this.client.connect().catch(() => { this.client = null; });
      } catch {
        this.client = null;
      }
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.client) {
      try {
        if (ttlSeconds) await this.client.set(key, value, 'EX', ttlSeconds);
        else await this.client.set(key, value);
        return;
      } catch { /* fall through to memory */ }
    }
    this.memory.set(key, { value, expiresAt: Date.now() + (ttlSeconds ?? 3600) * 1000 });
  }

  async get(key: string): Promise<string | null> {
    if (this.client) {
      try { return await this.client.get(key); } catch { /* fall through */ }
    }
    const hit = this.memory.get(key);
    if (!hit) return null;
    if (hit.expiresAt < Date.now()) { this.memory.delete(key); return null; }
    return hit.value;
  }

  async del(key: string): Promise<void> {
    if (this.client) { try { await this.client.del(key); return; } catch { /* fall through */ } }
    this.memory.delete(key);
  }

  onModuleDestroy() {
    this.client?.disconnect();
  }
}
