#!/usr/bin/env node
// MySQL 主从同步可视化操作工具
// 用法：node repl.js <command>
//   topology            主从两节点的关键参数对照
//   status              复制线程状态 + GTID + 行数
//   sync                主库写一条 -> 测出真实同步延迟
//   watch [秒]          持续刷新 status（默认 2s）
//   sql "<SQL>" [--slave]  任意 SQL，结果按表格输出

import mysql from 'mysql2/promise';

const CFG = {
  user: 'root',
  password: process.env.MYSQL_ROOT_PASSWORD || 'rootpass',
  database: process.env.APP_DB || 'app_db',
  master: { host: '127.0.0.1', port: Number(process.env.MASTER_PORT || 33060) },
  slave: { host: '127.0.0.1', port: Number(process.env.SLAVE_PORT || 33061) },
};

const c = {
  bold: (s) => `\x1b[1m${s}\x1b[22m`,
  dim: (s) => `\x1b[2m${s}\x1b[22m`,
  red: (s) => `\x1b[31m${s}\x1b[39m`,
  green: (s) => `\x1b[32m${s}\x1b[39m`,
  yellow: (s) => `\x1b[33m${s}\x1b[39m`,
  cyan: (s) => `\x1b[36m${s}\x1b[39m`,
};

async function conn(role) {
  return mysql.createConnection({ ...CFG[role], user: CFG.user, password: CFG.password, database: CFG.database });
}

async function q(role, sql, params = []) {
  const cn = await conn(role);
  try {
    const [rows] = await cn.query(sql, params);
    return rows;
  } finally {
    await cn.end();
  }
}

function printTable(rows) {
  if (!rows || rows.length === 0) return console.log(c.dim('  (无结果)'));
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (r, k) => {
    const v = r[k];
    if (v === null || v === undefined) return 'NULL';
    if (v instanceof Date) return v.toISOString().replace('T', ' ').slice(0, 19);
    return String(v);
  };
  const w = cols.map((k) => Math.max(k.length, ...rows.map((r) => cell(r, k).length)));
  const line = (sep) => '  ' + cols.map((_, i) => sep.repeat(w[i])).join(sep === '-' ? '-+-' : ' | ');
  console.log('  ' + cols.map((k, i) => c.bold(k.padEnd(w[i]))).join(' | '));
  console.log(line('-'));
  for (const r of rows) console.log('  ' + cols.map((k, i) => cell(r, k).padEnd(w[i])).join(' | '));
}

const yn = (v) => (String(v).toUpperCase() === 'ON' ? c.green(String(v)) : c.yellow(String(v)));

// 着色串里 ANSI 码不算可见宽度，padding 要按去色后的长度算
const stripAnsi = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');
const pad = (s, n) => String(s) + ' '.repeat(Math.max(0, n - stripAnsi(s).length));

async function topology() {
  const vars = [
    ['version', '@@version'],
    ['server_id', '@@server_id'],
    ['log_bin', '@@log_bin'],
    ['gtid_mode', '@@gtid_mode'],
    ['enforce_gtid_consistency', '@@enforce_gtid_consistency'],
    ['log_replica_updates', '@@log_replica_updates'],
    ['read_only', '@@read_only'],
    ['super_read_only', '@@super_read_only'],
    ['binlog_format', '@@binlog_format'],
  ];
  const pick = async (role) => {
    const sql = 'SELECT ' + vars.map(([, v]) => v).join(', ');
    const [row] = await q(role, sql);
    return row;
  };
  const [m, s] = await Promise.all([pick('master'), pick('slave')]);
  const keys = Object.keys(m);
  console.log(c.bold('\n主从参数对照'));
  console.log('  ' + c.bold('参数'.padEnd(26)) + ' | ' + c.cyan('master:' + CFG.master.port) + ' | ' + c.yellow('slave:' + CFG.slave.port));
  console.log('  ' + '-'.repeat(26) + '-+-' + '-'.repeat(20) + '-+-' + '-'.repeat(20));
  for (let i = 0; i < keys.length; i++) {
    const name = vars[i][0];
    const mv = String(m[keys[i]]);
    const sv = String(s[keys[i]]);
    const fmt = (v) => (v === 'ON' || v === '1' ? c.green(v) : v === 'OFF' || v === '0' ? c.red(v) : v);
    console.log('  ' + pad(name, 26) + ' | ' + pad(fmt(mv), 20) + ' | ' + pad(fmt(sv), 20));
  }
  console.log();
}

async function status() {
  const rs = await q('slave', 'SHOW REPLICA STATUS');
  console.log(c.bold('\n复制状态'));
  if (!rs.length) {
    console.log('  ' + c.red('从库尚未配置复制（先跑 ./setup-replication.sh）') + '\n');
    return false;
  }
  const st = rs[0];
  const io = st.Replica_IO_Running === 'Yes';
  const sql = st.Replica_SQL_Running === 'Yes';
  console.log('  IO 线程   : ' + (io ? c.green('Yes') : c.red(st.Replica_IO_Running)));
  console.log('  SQL 线程  : ' + (sql ? c.green('Yes') : c.red(st.Replica_SQL_Running)));
  console.log('  复制延迟  : ' + (st.Seconds_Behind_Source === null ? c.yellow('NULL') : c.green(st.Seconds_Behind_Source) + ' s'));
  console.log('  源        : ' + c.dim(`${st.Source_Host}:${st.Source_Port}  Auto_Position=${st.Auto_Position}`));
  if (st.Last_IO_Error) console.log('  ' + c.red('IO 错误: ' + st.Last_IO_Error));
  if (st.Last_SQL_Error) console.log('  ' + c.red('SQL 错误: ' + st.Last_SQL_Error));
  const [gm] = await q('master', 'SELECT @@GLOBAL.gtid_executed AS g');
  const [gs] = await q('slave', 'SELECT @@GLOBAL.gtid_executed AS g');
  console.log('  主 GTID   : ' + c.dim(gm.g));
  console.log('  从 GTID   : ' + c.dim(gs.g));
  const [cm] = await q('master', 'SELECT COUNT(*) AS n FROM demo_item');
  const [cs] = await q('slave', 'SELECT COUNT(*) AS n FROM demo_item');
  const same = cm.n === cs.n;
  console.log('  行数      : master=' + cm.n + '  slave=' + cs.n + '  ' + (same ? c.green('一致') : c.yellow('不一致（可能还在追）')));
  console.log();
  return io && sql;
}

async function sync() {
  const mark = `js-${Date.now()}`;
  const t0 = Date.now();
  await q('master', 'INSERT INTO demo_item (name) VALUES (?)', [mark]);
  console.log(c.bold('\n写入主库'), mark);
  let waited = 0;
  while (Date.now() - t0 < 20000) {
    const [r] = await q('slave', 'SELECT COUNT(*) AS n FROM demo_item WHERE name = ?', [mark]);
    if (r.n > 0) {
      waited = Date.now() - t0;
      console.log('  ' + c.green(`已同步到从库，实测延迟 ${waited} ms`) + '\n');
      return true;
    }
    await new Promise((res) => setTimeout(res, 100));
  }
  console.log('  ' + c.red('20s 内未同步到从库') + '\n');
  return false;
}

async function sqlCmd(text, onSlave) {
  const role = onSlave ? 'slave' : 'master';
  console.log(c.bold(`\n${role} 执行: `) + c.dim(text));
  const rows = await q(role, text);
  if (Array.isArray(rows) && rows.length && typeof rows[0] === 'object') printTable(rows.slice(0, 50));
  else console.log(c.dim('  影响行数: ' + (rows?.affectedRows ?? '-')));
  console.log();
}

async function watch(sec) {
  const loop = async () => {
    console.clear();
    console.log(c.bold('MySQL 主从实时状态') + c.dim(`  每 ${sec}s 刷新，Ctrl+C 退出`));
    const ok = await status();
    if (!ok) console.log(c.red('复制异常，停止刷新'));
    else setTimeout(loop, sec * 1000);
  };
  await loop();
}

const [cmd, ...rest] = process.argv.slice(2);
try {
  if (cmd === 'topology') await topology();
  else if (cmd === 'status') await status();
  else if (cmd === 'sync') await sync();
  else if (cmd === 'watch') await watch(Number(rest[0] || 2));
  else if (cmd === 'sql') await sqlCmd(rest[0], rest.includes('--slave'));
  else {
    console.log(`用法: node repl.js <topology|status|sync|watch [秒]|sql "<SQL>" [--slave]>`);
    process.exitCode = cmd ? 1 : 0;
  }
} catch (e) {
  console.error(c.red('\n出错: ' + e.message));
  console.error(c.dim('确认容器在跑：docker ps --filter name=mysql- ；没起就先 ./setup-replication.sh'));
  process.exitCode = 1;
}
