import Redis from 'ioredis';

// 三种后端对锁代码完全透明：RedisLock 只用单 key 命令（SET/GET/EVAL），
// 哨兵模式自动跟随主从切换，集群模式按槽路由（单 key EVAL 合法）
export function createRedisClient(backend = process.env.BACKEND || 'standalone') {
  if (backend === 'sentinel') {
    return new Redis({
      sentinels: [
        { host: '127.0.0.1', port: 26379 },
        { host: '127.0.0.1', port: 26380 },
        { host: '127.0.0.1', port: 26381 },
      ],
      name: 'mymaster',
    });
  }
  if (backend === 'cluster') {
    return new Redis.Cluster([
      { host: '127.0.0.1', port: 7001 },
      { host: '127.0.0.1', port: 7002 },
      { host: '127.0.0.1', port: 7003 },
    ]);
  }
  return new Redis({ host: '127.0.0.1', port: 6379 });
}