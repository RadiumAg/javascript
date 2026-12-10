import { randomUUID } from 'node:crypto';

// 解锁必须"比对 value + 删除"原子执行：
// 若先 GET 再 DEL，两步之间锁可能恰好过期并被别人抢走，DEL 就会删掉别人的锁
const UNLOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

// 续期同理：只有锁还是自己的才允许 PEXPIRE
const RENEW_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("pexpire", KEYS[1], ARGV[2])
end
return 0
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class RedisLock {
  constructor(redis, { ttlMs = 30_000, retryIntervalMs = 50 } = {}) {
    this.redis = redis;
    this.ttlMs = ttlMs;
    this.retryIntervalMs = retryIntervalMs;
    // 看门狗周期 = ttl / 3，与 Redisson 的 lockWatchdogTimeout/3 一致
    this.renewIntervalMs = Math.floor(ttlMs / 3);
  }

  // 拿到锁返回句柄 { release }，等待超时返回 null
  async acquire(key, { waitMs = 10_000 } = {}) {
    // value 带上进程 pid + UUID：跨进程、跨线程都能区分"锁是谁的"
    const value = `${process.pid}:${randomUUID()}`;
    const deadline = Date.now() + waitMs;

    for (;;) {
      // SET key value NX PX ttl 一条命令完成"抢锁 + 设过期"，
      // 避免 SETNX 后再 EXPIRE 的两步写法（中间崩溃会留下永久死锁）
      const ok = await this.redis.set(key, value, 'PX', this.ttlMs, 'NX');
      if (ok === 'OK') {
        const timer = setInterval(async () => {
          const renewed = await this.redis.eval(
            RENEW_LUA,
            1,
            key,
            value,
            this.ttlMs,
          );
          if (renewed === 0) {
            // 锁已丢失（过期被抢），停止续期并告警，业务侧应自行检查
            clearInterval(timer);
            console.warn(`[lock] 续期失败，锁已丢失: ${key}`);
          }
        }, this.renewIntervalMs);
        timer.unref();

        let released = false;
        return {
          key,
          value,
          release: async () => {
            if (released) return;
            released = true;
            clearInterval(timer);
            return this.redis.eval(UNLOCK_LUA, 1, key, value);
          },
        };
      }
      if (Date.now() >= deadline) return null;
      await sleep(this.retryIntervalMs);
    }
  }

  // 便捷包装：await withLock(key, fn)，无论 fn 是否抛异常都会释放锁
  async withLock(key, fn, opts) {
    const lock = await this.acquire(key, opts);
    if (!lock) throw new Error(`获取锁超时: ${key}`);
    try {
      return await fn();
    } finally {
      await lock.release();
    }
  }
}
