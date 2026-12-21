// 分片拓扑：2 个物理实例（分库）× 每库 4 张表（分表）
const shards = [
  { name: "shard-0", host: "127.0.0.1", port: 3307, database: "order_db_0" },
  { name: "shard-1", host: "127.0.0.1", port: 3308, database: "order_db_1" },
];

const TABLE_COUNT = 4;
const PASSWORD = "Dev@2026mysql";

module.exports = { shards, TABLE_COUNT, PASSWORD };
