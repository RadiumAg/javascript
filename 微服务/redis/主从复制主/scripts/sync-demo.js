import { execFileSync } from 'node:child_process';
import Redis from 'ioredis';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const master = new Redis({ host: '127.0.0.1', port: 6390 });
const replica = new Redis({ host: '127.0.0.1', port: 6391 });
master.on('error', () => {});
replica.on('error', () => {});

const docker = (...args) =>
  execFileSync('docker', ['exec', 'redis-replication', ...args], {
    encoding: 'utf8',
  });
const stat = async (name) => {
  const info = await master.info('stats');
  return Number(info.match(new RegExp(`${name}:(\\d+)`))?.[1] ?? -1);
};
const offsets = async () => {
  const m = await master.info('replication');
  const r = await replica.info('replication');
  return {
    master: Number(m.match(/master_repl_offset:(\d+)/)?.[1]),
    replica: Number(r.match(/slave_repl_offset:(\d+)/)?.[1]),
    backlogHistlen: Number(m.match(/repl_backlog_histlen:(\d+)/)?.[1]),
  };
};

console.log('=== 阶段1：全量同步（首次建立复制时已发生）===');
// 等两个从节点都完成首次全量同步
for (let i = 0; i < 30; i++) {
  const info = await replica.info('replication').catch(() => '');
  if (/master_link_status:up/.test(info)) break;
  await sleep(500);
}
console.log(
  `master 累计 sync_full=${await stat('sync_full')}（两个从节点各触发一次 RDB 全量）`,
);
console.log('容器日志证据:');
const logs = docker('sh', '-c', 'cat /cluster/data/redis-639*.log');
console.log(
  logs
    .split('\n')
    .filter((l) =>
      /BGSAVE for SYNC|Full resync|Loading DB|MASTER <-> REPLICA|partial resynchronization/.test(
        l,
      ),
    )
    .map((l) => '  ' + l.replace(/^\d+:[A-Z] \S+ /, ''))
    .join('\n'),
);

console.log('\n=== 阶段2：增量同步（命令传播）===');
const before = await offsets();
const pipeline = master.pipeline();
for (let i = 0; i < 100; i++) pipeline.set(`incr:${i}`, `v${i}`);
await pipeline.exec();
await sleep(500);
const after = await offsets();
console.log(
  `写入 100 个 key：master offset ${before.master} → ${after.master}，replica offset ${before.replica} → ${after.replica}`,
);
console.log(
  `偏移量一致: ${after.master === after.replica ? '✓' : '✗'}（复制流实时追平，backlog 历史 ${after.backlogHistlen} 字节）`,
);
console.log('从节点读回 incr:42 =', await replica.get('incr:42'));
try {
  await replica.set('should-fail', 'x');
} catch (e) {
  console.log('从节点写入被拒绝:', e.message.slice(0, 60));
}

console.log('\n=== 阶段3：断线部分重同步（PSYNC，走 backlog 增量补齐）===');
const fullBefore = await stat('sync_full');
const partialBefore = await stat('sync_partial_ok');
console.log(
  '>>> CLIENT KILL TYPE replica：掐断主从连接，从节点 1 秒内自动重连 <<<',
);
await master.call('CLIENT', 'KILL', 'TYPE', 'replica');
await sleep(2500);
const fullAfter = await stat('sync_full');
const partialAfter = await stat('sync_partial_ok');
console.log(
  `sync_partial_ok: ${partialBefore} → ${partialAfter}（部分重同步成功次数）`,
);
console.log(`sync_full: ${fullBefore} → ${fullAfter}（没有触发全量！）`);
const o = await offsets();
console.log(
  `重连后 offset 追平: master=${o.master} replica=${o.replica} ${o.master === o.replica ? '✓' : '✗'}`,
);

console.log('\n=== 阶段4：强制全量同步（新从节点、无历史身份）===');
const fullBefore2 = await stat('sync_full');
docker('redis-cli', '-p', '6391', 'shutdown', 'nosave');
await sleep(500);
// 用全新空数据目录重启 6391：没有 RDB、没有缓存的 replid，只能 PSYNC ? -1 → FULLRESYNC
docker(
  'redis-server',
  '--port',
  '6391',
  '--replicaof',
  '127.0.0.1',
  '6390',
  '--dir',
  '/cluster/fresh',
  '--logfile',
  '/cluster/fresh/redis-6391.log',
  '--daemonize',
  'yes',
);
// 等新从节点完成 RDB 加载、复制链路 up
for (let i = 0; i < 30; i++) {
  await sleep(500);
  const info = await replica.info('replication').catch(() => '');
  if (/master_link_status:up/.test(info)) break;
}
const fullAfter2 = await stat('sync_full');
console.log(
  `sync_full: ${fullBefore2} → ${fullAfter2}（新从节点触发了一次 RDB 全量）`,
);
console.log(
  '全量后从节点 dbsize =',
  await replica.dbsize(),
  '，读回 incr:42 =',
  await replica.get('incr:42'),
);

master.disconnect();
replica.disconnect();
