import { execFileSync } from 'node:child_process'
import Redis from 'ioredis'
import { createClusterClient } from '../src/client.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const t0 = Date.now()
const ts = () => `[${String(((Date.now() - t0) / 1000).toFixed(1)).padStart(5)}s]`

const admin = new Redis({ host: '127.0.0.1', port: 7001 })
admin.on('error', () => {})
const cluster = createClusterClient()
cluster.on('error', () => {})
await new Promise((r) => cluster.once('ready', r))

const KEY = 'cluster:counter'
await cluster.set(KEY, 0)

// 找出这个 key 所在槽的当前主节点
const slot = Number(await admin.call('CLUSTER', 'KEYSLOT', KEY))
const findMaster = async () => {
  const slots = await admin.call('CLUSTER', 'SLOTS')
  const range = slots.find(([start, end]) => slot >= start && slot <= end)
  return range ? Number(range[2][1]) : null
}
const masterPort = await findMaster()
console.log(ts(), `key=${KEY} slot=${slot}，当前主节点端口 ${masterPort}，开始每 300ms 心跳写入`)

let ok = 0
let fail = 0
const heartbeat = setInterval(async () => {
  try {
    await cluster.incr(KEY)
    ok++
  } catch (e) {
    fail++
    if (fail === 1 || fail % 10 === 0) console.log(ts(), `写入失败(${fail}): ${e.message.slice(0, 70)}`)
  }
}, 300)

await sleep(1500)
console.log(ts(), `>>> 杀掉主节点 ${masterPort} (SHUTDOWN NOSAVE) <<<`)
try {
  execFileSync('docker', ['exec', 'redis-cluster', 'redis-cli', '-p', String(masterPort), 'shutdown', 'nosave'], { stdio: 'inherit' })
} catch {
  // SHUTDOWN 直接断连，报错属预期
}

// 等该槽的主节点换成新端口（副本被提升）
let newMaster = null
for (let i = 0; i < 60; i++) {
  await sleep(1000)
  try {
    const port = await findMaster()
    if (port && port !== masterPort) {
      newMaster = port
      console.log(ts(), `故障转移完成：slot ${slot} 的新主节点端口 ${port}（原副本被提升）`)
      break
    }
  } catch {}
}

await sleep(2000)
clearInterval(heartbeat)
const final = await cluster.get(KEY)
console.log(ts(), `最终 counter=${final}（成功 ${ok} 次，失败 ${fail} 次）`)
console.log(final === String(ok) ? '✓ 数据一致' : '✗ 有丢失写入（异步复制窗口内的写入可能丢）')

cluster.disconnect()
admin.disconnect()