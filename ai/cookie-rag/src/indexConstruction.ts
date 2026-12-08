import fs from 'fs';
import path from 'path';
import { Document } from 'langchain/document';
import { MemoryVectorStore } from '@langchain/classic/vectorstores/memory';
import type { EmbeddingsInterface } from '@langchain/core/embeddings';
import { embeddingsModel } from './util';

const DEFAULT_MODEL_NAME = 'text-embedding-v3';
const DEFAULT_INDEX_SAVE_PATH = './vector_index';

type SavedIndex = {
  model_name: string;
  vectors: MemoryVectorStore['memoryVectors'];
};

/**
 * 构建索引模块 - 负责向量化和索引构建
 *
 * @class IndexConstructionModule
 */
export class IndexConstructionModule {
  model_name: string;
  index_save_path: string;
  embeddings: EmbeddingsInterface | null = null;
  vectorstore: MemoryVectorStore | null = null;

  constructor(
    model_name: string = DEFAULT_MODEL_NAME,
    index_save_path: string = DEFAULT_INDEX_SAVE_PATH,
  ) {
    this.model_name = model_name;
    this.index_save_path = index_save_path;
    this.setupEmbeddings();
  }

  /** 初始化嵌入模型：复用 util 中已配置好的实例，避免重复维护 baseURL / batchSize */
  setupEmbeddings(): void {
    this.embeddings = embeddingsModel;
  }

  /** 将子块向量化并构建内存索引 */
  async buildIndex(chunks: Document[]): Promise<MemoryVectorStore> {
    if (!this.embeddings) {
      throw new Error('请先初始化嵌入模型');
    }
    if (chunks.length === 0) {
      throw new Error('没有可索引的子块，请先切分文档');
    }

    this.vectorstore = await MemoryVectorStore.fromDocuments(
      chunks,
      this.embeddings,
    );
    return this.vectorstore;
  }

  /** 将索引落盘到 index_save_path/index.json */
  async saveIndex(): Promise<void> {
    if (!this.vectorstore) {
      throw new Error('请先构建索引');
    }

    const payload: SavedIndex = {
      model_name: this.model_name,
      vectors: this.vectorstore.memoryVectors,
    };

    fs.mkdirSync(this.index_save_path, { recursive: true });
    fs.writeFileSync(
      path.join(this.index_save_path, 'index.json'),
      JSON.stringify(payload),
      'utf8',
    );
  }

  /** 从磁盘还原索引；索引文件不存在时返回 null（对应 Python 的 None） */
  async loadIndex(): Promise<MemoryVectorStore | null> {
    if (!this.embeddings) {
      throw new Error('请先初始化嵌入模型');
    }

    const indexFile = path.join(this.index_save_path, 'index.json');
    if (!fs.existsSync(indexFile)) {
      return null;
    }

    const payload = JSON.parse(
      fs.readFileSync(indexFile, 'utf8'),
    ) as SavedIndex;
    // 不同模型产出的向量不在同一空间，混用会让检索结果变成噪声
    if (payload.model_name !== this.model_name) {
      throw new Error(
        `索引模型不匹配: 文件为 ${payload.model_name}，当前为 ${this.model_name}`,
      );
    }

    const store = new MemoryVectorStore(this.embeddings);
    await store.addVectors(
      payload.vectors.map((v) => v.embedding),
      payload.vectors.map(
        (v) =>
          new Document({
            pageContent: v.content,
            metadata: v.metadata,
            id: v.id,
          }),
      ),
    );

    this.vectorstore = store;
    return store;
  }
}
