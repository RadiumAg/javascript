import { execFileSync } from 'node:child_process'
import Redis from 'ioredis'
import { createSentinelClient } from '../src/client.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const t0 = Date.now()
const ts = () => `[${String(((Date.now() - t0) / 1000).toFixed(1)).padStart(5)}s]`

// 订阅哨兵的 +switch-master 频道，亲眼看到故障转移事件
const watcher = new Redis({ host: '127.0.0.1', port: 26379 })
watcher.on('error', () => {})
await watcher.subscribe('+switch-master', '+sdown', '+odrain', '+promoted-slave')
watcher.on('message', (ch, msg) => console.log(ts(), `哨兵事件 ${ch}: ${msg}`))

// 订阅模式的连接只能收消息，查询命令走独立连接
const admin = new Redis({ host: '127.0.0.1', port: 26379 })
admin.on('error', () => {})

const client = createSentinelClient()
client.on('error', () => {})
await new Promise((r) => client.once('ready', r))

await client.set('failover:counter', 0)
console.log(ts(), '初始写入 counter=0，开始每 300ms 写一次心跳')

let ok = 0
let fail = 0
let stopped = false
const heartbeat = setInterval(async () => {
  try {
    const n = await client.incr('failover:counter')
    ok++
    if (stopped && n % 5 === 0) console.log(ts(), `写入恢复 counter=${n}`)
  } catch (e) {
    fail++
    if (fail === 1 || fail % 10 === 0) console.log(ts(), `写入失败(${fail}): ${e.message.slice(0, 60)}`)
  }
}, 300)

await sleep(1500)
console.log(ts(), '>>> 杀掉主节点 (SHUTDOWN NOSAVE) <<<')
stopped = true
try {
  execFileSync('docker', ['exec', 'redis-sentinel', 'redis-cli', '-p', '6380', 'shutdown', 'nosave'], { stdio: 'inherit' })
} catch {
  // SHUTDOWN 会直接断开连接，redis-cli 可能报连接错误，属预期
}

// 等故障转移完成：哨兵报告的新主节点不再是 6380
for (let i = 0; i < 60; i++) {
  await sleep(1000)
  const [host, port] = await admin.call('SENTINEL', 'get-master-addr-by-name', 'mymaster')
  if (port !== '6380') {
    console.log(ts(), `故障转移完成，新主节点: ${host}:${port}`)
    break
  }
}

await sleep(2000)
clearInterval(heartbeat)
const final = await client.get('failover:counter')
console.log(ts(), `最终 counter=${final}（成功写入 ${ok} 次，失败 ${fail} 次）`)
console.log(final === String(ok) ? '✓ 数据一致：切换后计数与成功写入数完全吻合' : '✗ 有丢失写入，检查副本同步')

client.disconnect()
watcher.disconnect()
admin.disconnect()