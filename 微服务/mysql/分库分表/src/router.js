const mysql = require("mysql2/promise");
const { shards, TABLE_COUNT, PASSWORD } = require("./config");
const { shardOf, tableOf } = require("./id");

class ShardRouter {
  constructor() {
    this.pools = shards.map((s) =>
      mysql.createPool({
        host: s.host,
        port: s.port,
        user: "root",
        password: PASSWORD,
        database: s.database,
        // 本地可信 docker 网络：允许明文连接获取 RSA 公钥（caching_sha2_password）
        allowPublicKeyRetrieval: true,
        waitForConnections: true,
        connectionLimit: 4,
      })
    );
  }

  // ---- 路由规则（本 demo 的灵魂）----
  // 分库：user_id % 2；分表：user_id % 4（同一用户的订单永远落同一张表）
  // 发号时把这两个结果编进 ID 低位 → 按 ID 查也能精确路由（绑定表思想）
  routeByUser(userId) {
    return { dbIdx: userId % shards.length, tableIdx: userId % TABLE_COUNT };
  }
  routeById(orderId) {
    return { dbIdx: shardOf(orderId), tableIdx: tableOf(orderId) };
  }
  // ----------------------------------

  async insertOrder(order) {
    const { dbIdx, tableIdx } = this.routeByUser(order.user_id);
    // 校验发号器与路由的一致性（ID 低位必须等于表号，否则按 ID 查会找错表）
    if (order.id % TABLE_COUNT !== tableIdx) {
      throw new Error(
        `ID 与路由不一致: id=${order.id} 低位=${order.id % TABLE_COUNT}, 应落 t_order_${tableIdx}`
      );
    }
    const table = `t_order_${tableIdx}`;
    await this.pools[dbIdx].execute(
      `INSERT INTO ${table} (id, user_id, order_no, amount, status) VALUES (?, ?, ?, ?, ?)`,
      [order.id, order.user_id, order.order_no, order.amount, order.status || "NEW"]
    );
    return { shard: shards[dbIdx].name, table };
  }

  // 精确路由 1：按订单 ID → 分库号/分表号都编在 ID 里，只打 1 张表
  async findOrderById(orderId) {
    const { dbIdx, tableIdx } = this.routeById(orderId);
    const table = `t_order_${tableIdx}`;
    const t0 = Date.now();
    const [rows] = await this.pools[dbIdx].query(
      `SELECT * FROM ${table} WHERE id = ?`,
      [orderId]
    );
    return {
      rows,
      plan: `精确路由 → ${shards[dbIdx].name}.${table}（1 次查询）`,
      costMs: Date.now() - t0,
    };
  }

  // 精确路由 2：按用户查订单 → 分片键命中，也只打 1 张表
  async findOrdersByUser(userId) {
    const { dbIdx, tableIdx } = this.routeByUser(userId);
    const table = `t_order_${tableIdx}`;
    const t0 = Date.now();
    const [rows] = await this.pools[dbIdx].query(
      `SELECT * FROM ${table} WHERE user_id = ?`,
      [userId]
    );
    return {
      rows,
      plan: `分片键命中 → ${shards[dbIdx].name}.${table}（1 次查询，跳过其余 ${
        shards.length * TABLE_COUNT - 1
      } 张表）`,
      costMs: Date.now() - t0,
    };
  }

  // 广播查询：条件里没有分片键 → 2 库 × 4 表全打一遍，内存归并
  async broadcastTopOrders(limit = 5) {
    const t0 = Date.now();
    const all = [];
    for (const pool of this.pools) {
      for (let i = 0; i < TABLE_COUNT; i++) {
        const [rows] = await pool.query(
          `SELECT * FROM t_order_${i} ORDER BY amount DESC LIMIT ?`,
          [limit]
        );
        all.push(...rows);
      }
    }
    // 归并：各分片取 TopN → 全局排序 → 再截断
    // （注意：LIMIT 10000, 5 这种深分页在分片下要拉 10005×8 行，代价爆炸）
    all.sort((a, b) => Number(b.amount) - Number(a.amount));
    return {
      rows: all.slice(0, limit),
      plan: `无分片键 → 广播 ${shards.length * TABLE_COUNT} 张表 + 内存归并（分片后“随便查”的代价）`,
      costMs: Date.now() - t0,
    };
  }

  async distribution() {
    const out = [];
    for (let d = 0; d < this.pools.length; d++) {
      for (let i = 0; i < TABLE_COUNT; i++) {
        const [[{ c }]] = await this.pools[d].query(
          `SELECT COUNT(*) c FROM t_order_${i}`
        );
        out.push({ shard: shards[d].name, table: `t_order_${i}`, count: c });
      }
    }
    return out;
  }

  async close() {
    await Promise.all(this.pools.map((p) => p.end()));
  }
}

module.exports = { ShardRouter };
