// 简化版雪花 ID（学习用，刻意控制在 2^52 内，普通 Number 不丢精度）
//
//   布局： [ 32bit 秒级时间戳 ][ 2bit 分库号 ][ 16bit 序列 ][ 2bit 分表号 ]
//
//   为什么要自己生成 ID，而不是各表自增？
//   - 自增 ID 在多个分片里会重复（每个 t_order_x 都从 1 开始）
//   - 自增 ID 需要中心发号器（如 MySQL 号段表），成为新瓶颈
//
//   两个“编进 ID”的路由位是精髓：
//   - 中间 2bit = 分库号 → shardOf(id)  O(1) 反解该去哪个库
//   - 低位 2bit  = 分表号（= user_id % 4）→ 保证 id % 4 恒等于所在表号，
//     于是“按订单 ID 查”也能精确定位到唯一一张表，不用广播
const EPOCH_SEC = 1704067200; // 2024-01-01

let seq = Math.floor(Math.random() * 65536);

function generateId(shardIdx, tableIdx) {
  const ts = BigInt(Math.floor(Date.now() / 1000) - EPOCH_SEC);
  seq = (seq + 1) % 65536; // 16bit
  const id =
    (ts << 20n) |
    (BigInt(shardIdx & 0x3) << 18n) |
    (BigInt(seq) << 2n) |
    BigInt(tableIdx & 0x3);
  return Number(id);
}

// 从 ID 反解分库号：不需要查任何映射表
function shardOf(id) {
  return (id >>> 18) & 0x3;
}

// 从 ID 反解分表号：低位就是表号，所以 id % 4 === tableOf(id)
function tableOf(id) {
  return id % 4;
}

module.exports = { generateId, shardOf, tableOf };
