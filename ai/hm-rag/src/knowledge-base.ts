import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const MD5_DIR = './md5';

function md5RecordPath(filename: string): string {
  return path.join(MD5_DIR, `${filename}.md5`);
}

export function checkMd5(md5: string, filename: string): boolean {
  const record = md5RecordPath(filename);
  if (!fs.existsSync(record)) return false;
  return fs.readFileSync(record, 'utf8').trim() === md5;
}

export function saveMd5(md5: string, filename: string): void {
  fs.mkdirSync(MD5_DIR, { recursive: true });
  fs.writeFileSync(md5RecordPath(filename), md5, 'utf8');
}

export function getStringMd5(data: string): string {
  return createHash('md5').update(data, 'utf8').digest('hex');
}

class KnowledgeBaseService {
  chorma = null;
  spliter = null;
  constructor() {}
}
