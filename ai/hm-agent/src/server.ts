import http from 'node:http';
import { ReactAgent } from './agent/react-agent';
import { getAbsPath } from './utils/path-tool';
import { vectorStoreService } from './rag/vector-store';
import { logger } from './utils/logger-handler';

const PORT = Number(process.env.HM_AGENT_PORT ?? 3001);

await vectorStoreService.loadDocument(getAbsPath('data'));
const reactAgent = new ReactAgent();

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method !== 'POST' || req.url !== '/api/chat') {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found' }));
    return;
  }

  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
  }

  let question = '';
  try {
    question = String(JSON.parse(raw || '{}').question ?? '').trim();
  } catch {
    // 非法 JSON 按缺少 question 处理
  }

  if (!question) {
    res.writeHead(400, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: '缺少 question 字段' }));
    return;
  }

  res.writeHead(200, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
  });

  try {
    let last = '';
    for await (const chunk of reactAgent.executeStream(question)) {
      // values 模式会吐中间态：跳过用户提问回显，相邻重复只发一次
      if (chunk === `${question}\n` || chunk === last) {
        continue;
      }
      last = chunk;
      res.write(chunk);
    }
  } catch (err) {
    logger.error('[server]对话流式中断', err);
    res.write(`\n[出错] ${(err as Error).message}`);
  } finally {
    res.end();
  }
});

server.listen(PORT, () => {
  logger.info(`[server]hm-agent 服务已启动: http://localhost:${PORT}`);
});
