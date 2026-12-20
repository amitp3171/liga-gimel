import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';

/** Injection token for the shared ioredis client. */
export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

function createRedisClient(config: AppConfig): Redis {
  const logger = new Logger('Redis');
  const client = new Redis(config.REDIS_URL, {
    // Commands sent before the connection is ready wait for it (offline queue),
    // but fail after one reconnect attempt instead of waiting indefinitely.
    maxRetriesPerRequest: 1,
  });
  // Without a listener, ioredis reports connection errors as unhandled events.
  client.on('error', (error: Error) => {
    logger.warn(`Redis connection error: ${error.message}`);
  });
  return client;
}

@Global()
@Module({
  providers: [{ provide: REDIS_CLIENT, inject: [APP_CONFIG], useFactory: createRedisClient }],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status === 'end') return;
    try {
      await this.redis.quit();
    } catch {
      // quit fails if the connection never opened; fall back to closing the socket.
      this.redis.disconnect();
    }
  }
}
