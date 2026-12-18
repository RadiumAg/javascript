import crypto from 'crypto';
import fs from 'fs';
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
    while ((bytesRead = fs.readSync(fd, buffer, 0, chunkSize)) > 0) {
      // 最后一块通常不满 4096，只取实际读到的字节，否则 md5 会算错
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

export function listDirWithAllowedType() {}

export function pdfLoader() {}

export function textLoader() {}
