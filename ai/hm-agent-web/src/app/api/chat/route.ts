import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HM_AGENT_API_URL = process.env.HM_AGENT_API_URL ?? 'http://localhost:3001';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const question = body?.question;

  if (typeof question !== 'string' || !question.trim()) {
    return NextResponse.json({ error: '缺少 question 字段' }, { status: 400 });
  }

  try {
    const upstream = await fetch(`${HM_AGENT_API_URL}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question }),
    });

    if (!upstream.ok || !upstream.body) {
      const data = await upstream.json().catch(() => ({}));
      return NextResponse.json(
        { error: data.error ?? `hm-agent 服务异常 (HTTP ${upstream.status})` },
        { status: 502 },
      );
    }

    return new Response(upstream.body, {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `无法连接 hm-agent 服务（${HM_AGENT_API_URL}）: ${(err as Error).message}`,
      },
      { status: 502 },
    );
  }
}
