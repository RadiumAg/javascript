// 灌数据 + 观察分布：node insert.js
const { ShardRouter } = require("./src/router");
const { generateId } = require("./src/id");
const { shards, TABLE_COUNT } = require("./src/config");

async function main() {
  const router = new ShardRouter();

  // 6 个用户，user_id 故意取 1001~1006（%2、%4 覆盖所有分片组合）
  const userIds = [1001, 1002, 1003, 1004, 1005, 1006];
  const perUser = 3;

  console.log("写入过程（每行显示该订单被路由到了哪）：\n");
  for (const userId of userIds) {
    for (let n = 0; n < perUser; n) {
      n++;
      const dbIdx = userId % shards.length;
      const tableIdx = userId % TABLE_COUNT;
      const id = generateId(dbIdx, tableIdx);
      const route = await router.insertOrder({
        id,
        user_id: userId,
        order_no: `NO-${id}`,
        amount: (Math.random() * 1000).toFixed(2),
      });
      console.log(
        `  user=${userId} 订单#${n} id=${id} → ${route.shard}.${route.table}`
      );
    }
  }

  console.log("\n落库分布（COUNT(*) 逐表统计）：\n");
  const dist = await router.distribution();
  for (const d of dist) {
    const bar = "█".repeat(d.count);
    console.log(`  ${d.shard} . ${d.table} : ${String(d.count).padStart(2)} ${bar}`);
  }

  await router.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
