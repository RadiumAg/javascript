import '@/lib/load-env';
import { NextResponse } from 'next/server';
import { ReactAgent } from '@agent/agent/react-agent';
import { getAbsPath } from '@agent/utils/path-tool';
import { vectorStoreService } from '@agent/rag/vector-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// 首次请求时同步 data/ 入库并创建 Agent，之后复用同一实例
let agentPromise: Promise<ReactAgent> | undefined;
function getAgent() {
  agentPromise ??= (async () => {
    await vectorStoreService.loadDocument(getAbsPath('data'));
    return new ReactAgent();
  })();
  return agentPromise;
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const question = body?.question;

  if (typeof question !== 'string' || !question.trim()) {
    return NextResponse.json({ error: '缺少 question 字段' }, { status: 400 });
  }

  try {
    const agent = await getAgent();
    const encoder = new TextEncoder();
    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        let last = '';
        try {
          for await (const chunk of agent.executeStream(question)) {
            // values 模式会吐中间态：跳过用户提问回显，相邻重复只发一次
            if (chunk === `${question}\n` || chunk === last) {
              continue;
            }
            last = chunk;
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        } catch (err) {
          console.error('chat 流式输出中断', err);
          controller.error(err);
        }
      },
    });

    return new Response(readable, {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
      },
    });
  } catch (err) {
    console.error('chat 接口调用失败', err);
    return NextResponse.json(
      { error: '生成回答失败: ' + (err as Error).message },
      { status: 500 },
    );
  }
}
