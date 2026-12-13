import { NextResponse } from 'next/server';
import { ragService } from '@/rag';
import { FileChatMessageHistory } from '@/file-history-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// sessionId 会被拼进文件名，限制成 UUID/简单 id 的字符集，防止路径穿越
const SESSION_ID_RE = /^[A-Za-z0-9-]{1,64}$/;

export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get('sessionId');

  if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
    return NextResponse.json({ error: 'sessionId 缺失或不合法' }, { status: 400 });
  }

  const history = new FileChatMessageHistory(sessionId, './chat_history');
  const messages = await history.getMessages();

  return NextResponse.json({
    messages: messages
      .filter((m) => m._getType() === 'human' || m._getType() === 'ai')
      .map((m) => ({
        role: m._getType() === 'human' ? 'user' : 'ai',
        content: String(m.content),
      })),
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const question = body?.question;
  const sessionId = body?.sessionId;

  if (typeof question !== 'string' || !question.trim()) {
    return NextResponse.json({ error: '缺少 question 字段' }, { status: 400 });
  }

  if (typeof sessionId !== 'string' || !SESSION_ID_RE.test(sessionId)) {
    return NextResponse.json({ error: 'sessionId 缺失或不合法' }, { status: 400 });
  }

  try {
    const answerStream = await ragService.chain.stream(
      { input: question },
      { configurable: { sessionId } },
    );

    const encoder = new TextEncoder();
    const readable = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const chunk of answerStream) {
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
