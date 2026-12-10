import Redis from 'ioredis'
import { pathToFileURL } from 'node:url'

// 集群客户端：给几个种子节点即可，启动后自动 CLUSTER SLOTS 拉全量槽位表，
// 之后每个 key 先算 CRC16(key) % 16384 定位槽，直连对应节点；收到 MOVED 自动刷新路由
export function createClusterClient() {
  return new Redis.Cluster([
    { host: '127.0.0.1', port: 7001 },
    { host: '127.0.0.1', port: 7002 },
    { host: '127.0.0.1', port: 7003 },
  ])
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cluster = createClusterClient()
  cluster.on('error', (e) => console.error('集群错误:', e.message))
  await new Promise((r) => cluster.once('ready', r))

  const info = await cluster.cluster('INFO')
  console.log('集群状态:', info.match(/cluster_state:(\w+)/)?.[1], '| 已知节点:', info.match(/cluster_known_nodes:(\d+)/)?.[1])

  // 每个 key 落在哪个槽、哪个节点
  const slots = await cluster.cluster('SLOTS')
  const nodeOf = (slot) => {
    const range = slots.find(([start, end]) => slot >= start && slot <= end)
    return `${range[2][0]}:${range[2][1]}`
  }
  console.log('\n--- key 的槽位分布 ---')
  for (const key of ['user:1001', 'order:2002', 'product:3003', 'foo', 'bar']) {
    const slot = Number(await cluster.cluster('KEYSLOT', key))
    await cluster.set(key, `value-of-${key}`)
    console.log(`${key.padEnd(14)} → slot ${String(slot).padStart(5)} → 节点 ${nodeOf(slot)}`)
  }

  // 哈希标签：{} 内相同则强制同槽，才能用 mget/事务/Lua 多 key 操作
  console.log('\n--- 哈希标签 {user:1} ---')
  const s1 = Number(await cluster.cluster('KEYSLOT', '{user:1}:name'))
  const s2 = Number(await cluster.cluster('KEYSLOT', '{user:1}:age'))
  console.log(`{user:1}:name → slot ${s1}, {user:1}:age → slot ${s2}  ${s1 === s2 ? '✓ 同槽' : '✗'}`)
  await cluster.mset('{user:1}:name', 'zhangsan', '{user:1}:age', '25')
  console.log('同槽 mget:', await cluster.mget('{user:1}:name', '{user:1}:age'))

  console.log('\n--- 跨槽多 key 操作 ---')
  try {
    await cluster.mget('foo', 'bar')
  } catch (e) {
    console.log('跨槽 mget 被拒绝:', e.message)
  }

  cluster.disconnect()
}