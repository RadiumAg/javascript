import fs from 'fs';
import path from 'path';
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { embeddingsModel } from '../utils/util';
import {
  getFileMd5Hex,
  listDirWithAllowedType,
  pdfLoader,
  textLoader,
} from '../utils/file-handler';
import { getAbsPath } from '../utils/path-tool';
import { logger } from '../utils/logger-handler';

const CHROMA_URL = 'http://localhost:8000';
const RETRIEVER_K = 5;

class VectorStoreService {
  vectorStore: Chroma;
  spliter: RecursiveCharacterTextSplitter;

  constructor() {
    this.vectorStore = new Chroma(embeddingsModel, {
      collectionName: process.env.COLLECTION_NAME,
      url: CHROMA_URL,
    });

    this.spliter = new RecursiveCharacterTextSplitter({
      chunkSize: Number(process.env.CHUNK_SIZE),
      chunkOverlap: Number(process.env.CHUNK_OVERLAP),
      // .env 里存的是 JSON 数组字符串，直接当数组用会退化成按字符切分
      separators: JSON.parse(process.env.SEPARATORS ?? '["\\n\\n", "\\n"]'),
    });
  }

  getRetriever() {
    return this.vectorStore.asRetriever({ k: RETRIEVER_K });
  }

  async loadDocument(dirPath: string) {
    const files = listDirWithAllowedType(dirPath, ['.pdf', '.txt', '.md']);
    const md5Store = getAbsPath(process.env.MD5_HEX_STORE ?? 'md5.txt');
    const result = { success: 0, skipped: 0, failed: 0 };

    for (const filePath of files) {
      const fileName = path.basename(filePath);
      try {
        const md5 = getFileMd5Hex(filePath);
        if (!md5) {
          result.failed++;
          continue;
        }
        if (checkMd5(md5)) {
          logger.info(`[文档入库]${fileName}内容已存在，跳过`);
          result.skipped++;
          continue;
        }

        const ext = path.extname(filePath).toLowerCase();
        const loader =
          ext === '.pdf' ? pdfLoader(filePath) : textLoader(filePath);
        const chunks = await this.spliter.splitDocuments(await loader.load());
        if (chunks.length === 0) {
          logger.warn(`[文档入库]${fileName}没有可入库的内容`);
          result.skipped++;
          continue;
        }

        await this.vectorStore.addDocuments(chunks);
        fs.appendFileSync(md5Store, md5 + '\n');
        logger.info(`[文档入库]${fileName}入库${chunks.length}个分块`);
        result.success++;
      } catch (err) {
        logger.error(`[文档入库]${fileName}失败:`, err);
        result.failed++;
      }
    }

    logger.info(
      `[文档入库]完成: 成功${result.success}，跳过${result.skipped}，失败${result.failed}`,
    );
    return result;
  }
}

function checkMd5(md5: string) {
  const md5Store = getAbsPath(process.env.MD5_HEX_STORE ?? 'md5.txt');
  if (!fs.existsSync(md5Store)) return false;

  return fs
    .readFileSync(md5Store, 'utf8')
    .split('\n')
    .some((line) => line.trim() === md5);
}

export const vectorStoreService = new VectorStoreService();
