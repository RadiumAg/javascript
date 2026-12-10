import http from 'node:http';
import { RedisLock } from './lock.js';
import { createRedisClient } from './redis-client.js';

const PORT = Number(process.env.PORT || 3002);
const redis = createRedisClient();
redis.on('error', () => {});
const lock = new RedisLock(redis);

const stockKey = (product) => `stock:${product}`;
const lockKey = (product) => `lock:stock:${product}`;

// 模拟业务耗时，放大"读-改-写"竞态窗口
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function deductUnsafe(product) {
  const stock = Number(await redis.get(stockKey(product)));
  await sleep(50);
  if (stock <= 0) return { ok: false, stock };
  await redis.set(stockKey(product), stock - 1);
  return { ok: true, stock: stock - 1 };
}

async function deductLocked(product) {
  return lock.withLock(lockKey(product), () => deductUnsafe(product));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const product = url.searchParams.get('product') || 'iphone';
  const send = (code, body) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  try {
    if (req.method === 'POST' && url.pathname === '/reset') {
      const n = Number(url.searchParams.get('stock') || 100);
      await redis.set(stockKey(product), n);
      return send(200, { product, stock: n });
    }
    if (req.method === 'GET' && url.pathname === '/stock') {
      return send(200, {
        product,
        stock: Number(await redis.get(stockKey(product))),
      });
    }
    if (req.method === 'POST' && url.pathname === '/deduct') {
      const mode = url.searchParams.get('mode') || 'none';
      const result =
        mode === 'lock'
          ? await deductLocked(product)
          : await deductUnsafe(product);
      return send(200, { port: PORT, mode, ...result });
    }
    send(404, { error: 'not found' });
  } catch (err) {
    send(500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(
    `[server] pid=${process.pid} listening on http://localhost:${PORT}`,
  );
});
