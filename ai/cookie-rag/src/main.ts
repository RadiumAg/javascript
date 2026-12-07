import fs from 'fs';
import path from 'path';
import { Document } from 'langchain/document';
import { randomUUID, createHash } from 'crypto';
import { MarkdownHeaderTextSplitter } from './markdownHeaderTextSplitter';
import { MemoryVectorStore } from '@langchain/classic/vectorstores/memory';
import type { EmbeddingsInterface } from '@langchain/core/embeddings';
import type { BaseRetriever } from '@langchain/core/retrievers';
import { BM25Retriever } from '@langchain/community/retrievers/bm25';
import { embeddingsModel, tokenize } from './util';

const DEFAULT_CHUNK_SIZE = 1000;

class DataPreparationModule {
  data_path: string | undefined;
  documents: Document[] = [];
  chunks: Document[] = [];
  parentChildMap: Record<string, string> = {};
  constructor(
    data_path: string,
    documents: Document[],
    chunks: Document[],
    parentChildMap: Record<string, string>,
  ) {
    this.data_path = data_path;
    this.documents = documents;
    this.chunks = chunks;
    this.parentChildMap = parentChildMap;
  }

  loadDocuments(): Document[] {
    const documents: Document[] = [];
    const root = this.data_path;
    if (!root) {
      throw new Error('data_path 未设置');
    }

    // rglob("*.md")：recursive readdir 拿相对路径，再筛 .md
    let entries: string[];
    try {
      entries = fs.readdirSync(root, {
        recursive: true,
        encoding: 'utf8',
      }) as string[];
    } catch (error) {
      throw new Error(`读取目录失败: ${root} - ${(error as Error).message}`);
    }

    for (const rel of entries) {
      if (!rel.endsWith('.md')) continue;
      const mdFile = path.join(root, rel);

      // 使用 lstatSync 避免跟随符号链接，防止路径遍历攻击
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(mdFile);
      } catch {
        continue; // 文件可能已被删除或无权限访问
      }
      if (!stat.isFile()) continue;

      // 读取文件内容，保持Markdown格式；跳过无法读取的单个文件
      let content: string;
      try {
        content = fs.readFileSync(mdFile, 'utf8');
      } catch {
        continue;
      }

      // 为每个父文档分配唯一ID
      const parent_id = randomUUID();

      documents.push(
        new Document({
          pageContent: content,
          metadata: {
            source: mdFile,
            parent_id,
            doc_type: 'parent', // 标记为父文档
          },
        }),
      );
    }

    // 增强文档元数据
    for (const doc of documents) {
      this.enhanceMetadata(doc);
    }

    this.documents = documents;
    return documents;
  }

  /** 增强文档元数据 */
  private enhanceMetadata(doc: Document): void {
    const filePath = (doc.metadata['source'] as string) ?? '';
    const parts = filePath.split(path.sep);

    // 提取菜品分类
    const categoryMapping: Record<string, string> = {
      meat_dish: '荤菜',
      vegetable_dish: '素菜',
      soup: '汤品',
      dessert: '甜品',
      breakfast: '早餐',
      staple: '主食',
      aquatic: '水产',
      condiment: '调料',
      drink: '饮品',
    };

    // 从文件路径推断分类
    doc.metadata['category'] = '其他';
    for (const [key, value] of Object.entries(categoryMapping)) {
      if (parts.includes(key)) {
        doc.metadata['category'] = value;
        break;
      }
    }

    // 提取菜品名称（Path.stem = 去扩展名的文件名）
    doc.metadata['dish_name'] = path.basename(filePath, path.extname(filePath));

    // 分析难度等级：从多星到少星匹配，★★★★★ 必须先于 ★★★★ 判断（子串关系）
    const content = doc.pageContent;
    const difficultyLevels: [string, string][] = [
      ['★★★★★', '非常困难'],
      ['★★★★', '困难'],
      ['★★★', '中等'],
      ['★★', '简单'],
      ['★', '容易'],
    ];
    doc.metadata['difficulty'] = '未知';
    for (const [stars, label] of difficultyLevels) {
      if (content.includes(stars)) {
        doc.metadata['difficulty'] = label;
        break;
      }
    }
  }

  /**
   * 将父文档切分为子块，并建立 parent_id -> child_id 映射
   * @param chunkSize 每个子块的最大字符数
   */
  chunkDocuments(chunkSize: number = DEFAULT_CHUNK_SIZE): Document[] {
    if (!this.documents || this.documents.length === 0) {
      throw new Error('请先加载文档');
    }

    const allChunks: Document[] = [];
    for (const doc of this.documents) {
      const parent_id = doc.metadata['parent_id'] as string;
      const md_chunks = this.markdownHeaderSplit([doc]);

      md_chunks.forEach((chunk, i) => {
        // 为子块分配唯一ID并建立父子关系
        const child_id = randomUUID();
        Object.assign(chunk.metadata, doc.metadata);
        Object.assign(chunk.metadata, {
          chunk_id: child_id,
          parent_id,
          doc_type: 'child', // 标记为子文档
          chunk_index: i, // 在父文档中的位置
        });

        // 建立父子映射关系
        this.parentChildMap[child_id] = parent_id;
      });

      allChunks.push(...md_chunks);
    }

    this.chunks = allChunks;
    return allChunks;
  }

  /** 根据子块获取对应的父文档（智能去重） */
  getParentDocuments(child_chunks: Document[]): Document[] {
    // 统计每个父文档被匹配的次数（相关性指标）
    const parent_relevance: Record<string, number> = {};
    const parent_docs_map: Record<string, Document> = {};

    // 收集所有相关的父文档ID和相关性分数
    for (const chunk of child_chunks) {
      const parent_id = chunk.metadata['parent_id'] as string | undefined;
      if (parent_id) {
        // 增加相关性计数
        parent_relevance[parent_id] = (parent_relevance[parent_id] ?? 0) + 1;

        // 缓存父文档（避免重复查找）
        if (!(parent_id in parent_docs_map)) {
          for (const doc of this.documents) {
            if (doc.metadata['parent_id'] === parent_id) {
              parent_docs_map[parent_id] = doc;
              break;
            }
          }
        }
      }
    }

    // 按相关性排序并构建去重后的父文档列表
    const sorted_parent_ids = Object.keys(parent_relevance).sort(
      (a, b) => parent_relevance[b] - parent_relevance[a],
    );

    // 构建去重后的父文档列表
    const parent_docs: Document[] = [];
    for (const parent_id of sorted_parent_ids) {
      if (parent_id in parent_docs_map) {
        parent_docs.push(parent_docs_map[parent_id]);
      }
    }

    return parent_docs;
  }

  markdownHeaderSplit(documents: Document[] = this.documents): Document[] {
    const headers_to_split_on: [string, string][] = [
      ['#', '主标题'], // 菜品名称
      ['##', '二级标题'], // 必备原料、计算、操作等
      ['###', '三级标题'], // 简易版本、复杂版本等
    ];

    const markdown_splitter = new MarkdownHeaderTextSplitter({
      headersToSplitOn: headers_to_split_on,
    });

    const allChunks: Document[] = [];

    for (const doc of documents) {
      // 对每个文档进行markdown分割
      const mdChunks = markdown_splitter.splitText(doc.pageContent);

      // 为每个字块建立与父文档的关系
      const parentId = doc.metadata.parent_id;

      for (const chunk of mdChunks) {
        chunk.metadata.parent_id = parentId;
        allChunks.push(chunk);
      }
    }

    return allChunks;
  }
}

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

  /** 从磁盘还原索引 */
  async loadIndex(): Promise<MemoryVectorStore> {
    if (!this.embeddings) {
      throw new Error('请先初始化嵌入模型');
    }

    const indexFile = path.join(this.index_save_path, 'index.json');
    if (!fs.existsSync(indexFile)) {
      throw new Error(`索引文件不存在: ${indexFile}`);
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

const DEFAULT_RETRIEVAL_K = 5;

/**
 * 检索优化模块 - 负责混合检索和过滤
 *
 * @class RetrievalOptimizationModule
 */
class RetrievalOptimizationModule {
  vectorstore: MemoryVectorStore;
  chunks: Document[];
  vector_retriever!: BaseRetriever;
  bm25_retriever!: BM25Retriever;

  constructor(vectorstore: MemoryVectorStore, chunks: Document[]) {
    this.vectorstore = vectorstore;
    this.chunks = chunks;
    this.setupRetrievers();
  }

  /** 设置向量检索器和 BM25 检索器 */
  setupRetrievers(): void {
    console.log('正在设置检索器...');

    // 向量检索器
    this.vector_retriever = this.vectorstore.asRetriever({
      searchType: 'similarity',
      k: DEFAULT_RETRIEVAL_K,
    });

    // BM25 检索器：默认按空格分词，中文整句会变成一个 token，所以先用 tokenize 预切
    this.bm25_retriever = BM25Retriever.fromDocuments(
      this.chunks.map(
        (doc, index) =>
          new Document({
            pageContent: tokenize(doc.pageContent).join(' '),
            // __chunk_index 用于把 BM25 命中的分词副本映射回原始 chunk
            metadata: { ...doc.metadata, __chunk_index: index },
          }),
      ),
      { k: DEFAULT_RETRIEVAL_K },
    );

    console.log('检索器设置完成');
  }

  /**
   * 混合检索 - 结合向量检索和 BM25 检索，使用 RRF 重排
   * @param query 查询文本
   * @param topK 返回结果数量
   */
  async hybridSearch(query: string, topK = 3): Promise<Document[]> {
    const vectorDocs = await this.vector_retriever.invoke(query);
    // 查询侧必须用同一套分词，否则和库里的 token 对不上
    const bm25Docs = await this.bm25_retriever.invoke(
      tokenize(query).join(' '),
    );

    return this.rrfRerank(vectorDocs, bm25Docs).slice(0, topK);
  }

  /**
   * 带元数据过滤的检索
   * @param query 查询文本
   * @param filters 元数据过滤条件，值为数组时按「属于其中之一」匹配
   * @param topK 返回结果数量
   */
  async metadataFilteredSearch(
    query: string,
    filters: Record<string, any>,
    topK = 5,
  ): Promise<Document[]> {
    // 先混合检索拿更多候选，过滤掉不满足条件的之后才够 topK
    const docs = await this.hybridSearch(query, topK * 3);

    const filteredDocs: Document[] = [];
    for (const doc of docs) {
      let match = true;
      for (const [key, value] of Object.entries(filters)) {
        if (!(key in doc.metadata)) {
          match = false;
          break;
        }
        if (Array.isArray(value)) {
          if (!value.includes(doc.metadata[key])) {
            match = false;
            break;
          }
        } else if (doc.metadata[key] !== value) {
          match = false;
          break;
        }
      }

      if (match) {
        filteredDocs.push(doc);
        if (filteredDocs.length >= topK) {
          break;
        }
      }
    }

    return filteredDocs;
  }

  /**
   * 使用 RRF (Reciprocal Rank Fusion) 重排文档
   * @param k RRF 参数，用于平滑排名
   */
  private rrfRerank(
    vectorDocs: Document[],
    bm25Docs: Document[],
    k = 60,
  ): Document[] {
    const docScores = new Map<string, number>();
    const docObjects = new Map<string, Document>();

    // 两路的 pageContent 不同（BM25 那路是预分词串），所以统一映射回原始 chunk 再算 id
    const originalOf = (doc: Document): Document => {
      const index = doc.metadata?.['__chunk_index'];
      return typeof index === 'number' ? (this.chunks[index] ?? doc) : doc;
    };
    const docIdOf = (doc: Document): string =>
      createHash('md5').update(doc.pageContent, 'utf8').digest('hex');

    for (const [rank, list] of [vectorDocs, bm25Docs].entries()) {
      const source = rank === 0 ? '向量检索' : 'BM25检索';
      list.forEach((item, position) => {
        const doc = originalOf(item);
        const docId = docIdOf(doc);
        docObjects.set(docId, doc);

        // RRF公式: 1 / (k + rank)
        const rrfScore = 1 / (k + position + 1);
        docScores.set(docId, (docScores.get(docId) ?? 0) + rrfScore);
        console.log(
          `${source} - 文档${position + 1}: RRF分数 = ${rrfScore.toFixed(4)}`,
        );
      });
    }

    const sortedDocs = [...docScores.entries()].sort((a, b) => b[1] - a[1]);

    const rerankedDocs: Document[] = [];
    for (const [docId, finalScore] of sortedDocs) {
      const doc = docObjects.get(docId);
      if (!doc) {
        continue;
      }
      // 将 RRF 分数添加到文档元数据中
      doc.metadata['rrf_score'] = finalScore;
      rerankedDocs.push(doc);
      console.log(
        `最终排序 - 文档: ${doc.pageContent.slice(0, 50)}... 最终RRF分数: ${finalScore.toFixed(4)}`,
      );
    }

    console.log(
      `RRF重排完成: 向量检索${vectorDocs.length}个文档, BM25检索${bm25Docs.length}个文档, 合并后${rerankedDocs.length}个文档`,
    );

    return rerankedDocs;
  }
}
