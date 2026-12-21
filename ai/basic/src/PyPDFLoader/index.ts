import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import path from 'node:path';

export async function run() {
  const pdfPath = path.join(import.meta.dirname, './notes.pdf');

  // 默认 splitPages: true，一页一个 Document
  const pages = await new PDFLoader(pdfPath).load();
  console.log('页数', pages.length);
  console.log('第一页 metadata', pages[0]?.metadata);
  console.log('第一页前 200 字', pages[0]?.pageContent.slice(0, 200));

  // splitPages: false，整份 PDF 合成一个 Document，页之间用 \n\n 连接
  const whole = await new PDFLoader(pdfPath, { splitPages: false }).load();
  console.log(
    '合并后文档数',
    whole.length,
    '总字符',
    whole[0]?.pageContent.length,
  );
}
