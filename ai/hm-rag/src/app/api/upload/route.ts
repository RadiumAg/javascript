import { NextResponse } from 'next/server';
import { knowledgeBaseService } from '../../../knowledge-base';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: '请通过 multipart/form-data 上传文件（字段名 file）' },
      { status: 400 },
    );
  }

  const content = await file.text();
  if (!content.trim()) {
    return NextResponse.json({ error: '文件内容为空' }, { status: 400 });
  }

  try {
    const message = await knowledgeBaseService.uploadByStr(content, file.name);
    return NextResponse.json({ message });
  } catch (err) {
    return NextResponse.json(
      { error: '入库失败: ' + (err as Error).message },
      { status: 500 },
    );
  }
}
