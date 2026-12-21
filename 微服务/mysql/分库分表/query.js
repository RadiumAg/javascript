// 三种查询路径对比：node query.js
const { ShardRouter } = require("./src/router");

function print(label, res) {
  console.log(`\n${label}`);
  console.log(`  路由计划: ${res.plan}`);
  console.log(`  耗时: ${res.costMs}ms，返回 ${res.rows.length} 行`);
  for (const r of res.rows.slice(0, 3)) {
    console.log(
      `    id=${r.id} user=${r.user_id} amount=${r.amount} status=${r.status}`
    );
  }
}

async function main() {
  const router = new ShardRouter();
  const userId = 1001;

  // 先按用户拿到一个订单 ID，再演示按 ID 查
  const byUser = await router.findOrdersByUser(userId);
  print("① 按用户查（分片键 user_id 命中）", byUser);

  if (byUser.rows.length) {
    const orderId = Number(byUser.rows[0].id);
    const byId = await router.findOrderById(orderId);
    print(`② 按订单 ID 查（分片信息编在 ID 里，id=${orderId}）`, byId);
  }

  const top = await router.broadcastTopOrders(5);
  print("③ 金额 Top5（没有分片键 → 广播全部 8 张表）", top);

  console.log(
    "\n结论：带分片键的查询只打 1 张表；不带分片键的查询要打全部分片再归并。"
  );
  console.log("      所以分片键 = 你最常用的查询维度，选错键 = 天天广播。");

  await router.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
