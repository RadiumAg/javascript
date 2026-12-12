import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const question = body?.question;

  if (typeof question !== 'string' || !question.trim()) {
    return NextResponse.json({ error: '缺少 question 字段' }, { status: 400 });
  }

  return NextResponse.json({
    pending: true,
    message:
      '问答链路待接入：下一步在 /api/chat 里用 Chroma similaritySearch 召回相关片段，' +
      '拼进提示词交给 chatModel 生成回答。当前仅完成上传入库。',
  });
}