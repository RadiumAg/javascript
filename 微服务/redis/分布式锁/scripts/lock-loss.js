// 丢锁复现：BACKEND=sentinel 或 cluster
// 手法：掐断主从复制链路 → 确认锁只存在于主节点 → 立刻杀主节点
// 故障转移后新主没有这把锁 → 第二个客户端能再次"抢到" → 双持锁
import { execFileSync } from 'node:child_process';
import Redis from 'ioredis';
import { RedisLock } from '../src/lock.js';
import { createRedisClient } from '../src/redis-client.js';

const backend = process.env.BACKEND || 'sentinel';
const KEY = 'lock:loss-demo';
const container = backend === 'sentinel' ? 'redis-sentinel' : 'redis-cluster';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const ts = () => `[${String(((Date.now() - t0) / 1000).toFixed(1)).padStart(5)}s]`;
const docker = (...args) =>
  execFileSync('docker', ['exec', container, ...args], { encoding: 'utf8' });

// 看门狗续期在故障转移窗口内可能报错，属预期，不让它崩掉脚本
process.on('unhandledRejection', (e) =>
  console.log(ts(), '看门狗续期命令失败:', String(e.message).slice(0, 60)),
);

async function findMasterPort() {
  if (backend === 'sentinel') {
    const admin = new Redis({ host: '127.0.0.1', port: 26379 });
    admin.on('error', () => {});
    const [, port] = await admin.call('SENTINEL', 'get-master-addr-by-name', 'mymaster');
    admin.disconnect();
    return Number(port);
  }
  const admin = new Redis({ host: '127.0.0.1', port: 7001 });
  admin.on('error', () => {});
  const slot = Number(await admin.call('CLUSTER', 'KEYSLOT', KEY));
  const slots = await admin.call('CLUSTER', 'SLOTS');
  admin.disconnect();
  const range = slots.find(([s, e]) => slot >= s && slot <= e);
  return range ? Number(range[2][1]) : null;
}

console.log(`=== 后端: ${backend} ===`);
const clientA = createRedisClient(backend);
clientA.on('error', () => {});
const lockA = new RedisLock(clientA);
const hA = await lockA.acquire(KEY);
console.log(ts(), 'A 拿到锁:', hA.value);

const oldMaster = await findMasterPort();
const direct = new Redis({ host: '127.0.0.1', port: oldMaster });
direct.on('error', () => {});
console.log(ts(), `当前主节点端口 ${oldMaster}，掐断复制链路并立刻杀主`);

// 三步连发，赶在从节点 1 秒重连窗口之内
await direct.call('CLIENT', 'KILL', 'TYPE', 'replica');
console.log(ts(), '锁在主节点上存在:', await direct.get(KEY));
try {
  await direct.call('SHUTDOWN', 'NOSAVE');
} catch {}

let newMaster = null;
for (let i = 0; i < 60; i++) {
  await sleep(1000);
  try {
    const port = await findMasterPort();
    if (port && port !== oldMaster) {
      newMaster = port;
      break;
    }
  } catch {}
}
console.log(ts(), `故障转移完成，新主节点端口 ${newMaster}`);

const clientB = createRedisClient(backend);
clientB.on('error', () => {});
const lockB = new RedisLock(clientB);
const hB = await lockB.acquire(KEY, { waitMs: 3000 });
if (hB) {
  console.log(ts(), '✗ 丢锁复现成功：B 也拿到了同一把锁！');
  console.log('   A 自认为持有:', hA.value);
  console.log('   B 实际持有:  ', hB.value);
  console.log('   Redis 里现在是:', await clientB.get(KEY));
} else {
  console.log(ts(), '✓ B 拿不到锁（锁恰好已复制出去，本次未复现）');
}

// 等 A 的看门狗撞上新主，亲眼看到"续期失败，锁已丢失"
await sleep(11_000);
console.log(ts(), 'A 尝试释放锁，返回:', await hA.release(), '（0=删了个寂寞，锁早不是它的）');
if (hB) await hB.release();

// 旧主拉起来重新入群（哨兵/集群都会让它降级为从）
if (backend === 'sentinel') {
  docker('redis-server', '--port', String(oldMaster), '--daemonize', 'yes', '--dir', '/tmp');
} else {
  docker(
    'redis-server', '--port', String(oldMaster),
    '--cluster-enabled', 'yes',
    '--cluster-config-file', `/cluster/data/nodes-${oldMaster}.conf`,
    '--cluster-node-timeout', '5000',
    '--dir', '/cluster/data', '--daemonize', 'yes',
  );
}
console.log(ts(), `旧主 ${oldMaster} 已重启，等待自动降级为从节点`);

clientA.disconnect();
clientB.disconnect();
direct.disconnect();