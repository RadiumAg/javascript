import { NextResponse } from 'next/server';
import { ragService } from '@/rag';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const question = body?.question;
  const sessionId = body?.sessionId;

  if (typeof question !== 'string' || !question.trim()) {
    return NextResponse.json({ error: '缺少 question 字段' }, { status: 400 });
  }

  if (typeof sessionId !== 'string' || !sessionId.trim()) {
    return NextResponse.json({ error: '缺少 sessionId 字段' }, { status: 400 });
  }

  try {
    const answer = await ragService.chain.invoke(
      { input: question },
      { configurable: { sessionId } },
    );
    return NextResponse.json({ answer });
  } catch (err) {
    console.error('chat 接口调用失败', err);
    return NextResponse.json(
      { error: '生成回答失败: ' + (err as Error).message },
      { status: 500 },
    );
  }
}
