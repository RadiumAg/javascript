import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { TextLoader } from '@langchain/classic/document_loaders/fs/text';
import { logger } from './logger-handler';

export function getFileMd5Hex(filePath: string) {
  if (!fs.existsSync(filePath)) {
    logger.error(`[md5计算]文件${filePath}不存在`);
    return;
  }

  if (!fs.statSync(filePath).isFile()) {
    logger.error(`[md5计算]文件${filePath}不是文件`);
    return;
  }
  const chunkSize = 4096;
  const hash = crypto.createHash('md5');
  const fd = fs.openSync(filePath, 'r');
  const buffer = Buffer.alloc(chunkSize);
  try {
    let bytesRead: number;
    while ((bytesRead = fs.readSync(fd, buffer, 0, chunkSize, null)) > 0) {
      // 最后一块通常不满 4096，只取实际读到的字节，否则 md5 会算错
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

// allowedTypes 传扩展名（带点），例如 ['.pdf', '.txt', '.md']，返回匹配文件的完整路径
export function listDirWithAllowedType(
  filePath: string,
  allowedTypes: string[],
) {
  const files: string[] = [];
  if (!fs.existsSync(filePath)) {
    logger.error(`[目录遍历]${filePath}不存在`);
    return files;
  }
  if (!fs.statSync(filePath).isDirectory()) {
    logger.error(`[目录遍历]${filePath}不是目录`);
    return files;
  }

  for (const element of fs.readdirSync(filePath)) {
    const fullPath = path.join(filePath, element);
    // 跳过子目录，只收集文件
    if (!fs.statSync(fullPath).isFile()) continue;
    const ext = path.extname(element).toLowerCase();
    if (allowedTypes.includes(ext)) {
      files.push(fullPath);
    }
  }
  return files;
}

// 返回 loader 实例，调用方自己 await loader.load()
// community 版 PDFLoader 没暴露 password，通过 pdfjs 选项包一层 getDocument 注入
export function pdfLoader(
  filePath: string,
  password: string | undefined = undefined,
) {
  return new PDFLoader(filePath, {
    pdfjs: async () => {
      // @ts-expect-error pdf-parse 深层路径无类型声明
      const mod = await import('pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js');
      return {
        isV2: false,
        version: mod.version,
        getDocument: (src: any) => mod.getDocument({ ...src, password }),
      };
    },
  });
}

export function textLoader(filePath: string) {
  return new TextLoader(filePath);
}
