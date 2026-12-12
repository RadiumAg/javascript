import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { embeddingsModel } from './util';
import {
  CHUNK_OVERLOAP,
  CHUNK_SIZE,
  COLLECTION_NAME,
  MAX_SPLIT_CHAR_NUMBER,
  SEPARATORS,
} from './config-data';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';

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
  public chorma: Chroma;
  public spliter: RecursiveCharacterTextSplitter;

  constructor() {
    this.chorma = new Chroma(embeddingsModel, {
      collectionName: COLLECTION_NAME,
      url: 'http://localhost:8000',
    });

    this.spliter = new RecursiveCharacterTextSplitter({
      chunkSize: CHUNK_SIZE,
      chunkOverlap: CHUNK_OVERLOAP,
      separators: SEPARATORS,
    });
  }

  async uploadByStr(data: string, fileName: string) {
    const md5_hex = getStringMd5(data);
    let knowledgeChunks: string[] = [];

    if (checkMd5(md5_hex, fileName)) {
      return '【跳过】内容已经存在知识库中';
    }

    if (data.length > MAX_SPLIT_CHAR_NUMBER) {
      knowledgeChunks = await this.spliter.splitText(data);
    } else {
      knowledgeChunks = [data];
    }

    const metadata = { fileName };
    const documents = knowledgeChunks.map((chunk) => ({
      pageContent: chunk,
      metadata,
    }));

    await this.chorma.addDocuments(documents);
    saveMd5(md5_hex, fileName);
    return '[成功]内容已经成功上传载入向量库';
  }
}

export const knowledgeBaseService = new KnowledgeBaseService();
