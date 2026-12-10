import Redis from 'ioredis';
import { pathToFileURL } from 'node:url';

// 客户端只认识哨兵，不认识主节点：
// 启动时向哨兵问 "mymaster 现在是谁"，之后主从切换由哨兵推送 +switch-master 事件自动感知
export function createSentinelClient() {
  return new Redis({
    sentinels: [
      { host: '127.0.0.1', port: 26379 },
      { host: '127.0.0.1', port: 26380 },
      { host: '127.0.0.1', port: 26381 },
    ],
    name: 'mymaster',
    // 读写都走主节点；想读从节点加 scaleReads: 'slave'
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const client = createSentinelClient();
  client.on('ready', async () => {
    const info = await client.info('replication');
    const role = info.match(/role:(\w+)/)?.[1];
    console.log(`已连接，当前主节点角色: ${role}`);
    await client.set('sentinel:demo', `hello @ ${new Date().toISOString()}`);
    console.log('写入后读回:', await client.get('sentinel:demo'));
    client.disconnect();
  });
  client.on('error', (e) => console.error('连接错误:', e.message));
}
