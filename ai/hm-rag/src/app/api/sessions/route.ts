import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STORAGE_DIR = './chat_history';
// 与 /api/chat 保持一致，挡掉非法文件名
const SESSION_ID_RE = /^[A-Za-z0-9-]{1,64}$/;

interface StoredMessage {
  type: string;
  data?: { content?: unknown };
}

function readTitle(filePath: string, sessionId: string) {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredMessage[];
    const firstHuman = data.find((m) => m.type === 'human');
    const content = firstHuman?.data?.content;
    if (typeof content === 'string' && content.trim()) {
      return content.trim().slice(0, 30);
    }
  } catch {
    // 文件损坏或正在写入，退回用 sessionId 当标题
  }
  return sessionId;
}

export async function GET() {
  if (!fs.existsSync(STORAGE_DIR)) {
    return NextResponse.json({ sessions: [] });
  }

  const sessions = fs
    .readdirSync(STORAGE_DIR)
    .filter((file) => file.endsWith('.json') && SESSION_ID_RE.test(file.slice(0, -5)))
    .map((file) => {
      const sessionId = file.slice(0, -5);
      const filePath = path.join(STORAGE_DIR, file);
      return {
        sessionId,
        title: readTitle(filePath, sessionId),
        updatedAt: fs.statSync(filePath).mtimeMs,
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);

  return NextResponse.json({ sessions });
}

export async function DELETE(req: Request) {
  const sessionId = new URL(req.url).searchParams.get('sessionId');

  if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
    return NextResponse.json({ error: 'sessionId 缺失或不合法' }, { status: 400 });
  }

  const filePath = path.join(STORAGE_DIR, `${sessionId}.json`);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: '会话不存在' }, { status: 404 });
  }

  fs.unlinkSync(filePath);
  return NextResponse.json({ deleted: true });
}
