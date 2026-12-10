// 并发压测：重置库存为 N，向两个实例共发 N 个扣减请求，正确结果应为 0
const PORTS = [3001, 3002]
const N = 50
const product = 'iphone'

async function run(mode) {
  await fetch(`http://localhost:${PORTS[0]}/reset?product=${product}&stock=${N}`, { method: 'POST' })

  const results = await Promise.all(
    Array.from({ length: N }, (_, i) =>
      fetch(
        `http://localhost:${PORTS[i % PORTS.length]}/deduct?product=${product}&mode=${mode}`,
        { method: 'POST' },
      ).then((r) => r.json()),
    ),
  )

  const final = await fetch(`http://localhost:${PORTS[0]}/stock?product=${product}`).then((r) => r.json())
  const success = results.filter((r) => r.ok).length
  console.log(`mode=${mode.padEnd(4)} 成功扣减=${success}/${N}  最终库存=${final.stock}  ${final.stock === 0 ? '✓ 正确' : '✗ 超卖/少扣（丢失更新）'}`)
}

await run('none')
await run('lock')