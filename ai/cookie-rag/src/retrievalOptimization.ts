import { createHash } from 'crypto';
import { Document } from 'langchain/document';
import { MemoryVectorStore } from '@langchain/classic/vectorstores/memory';
import type { BaseRetriever } from '@langchain/core/retrievers';
import { BM25Retriever } from '@langchain/community/retrievers/bm25';
import { tokenize } from './util';

const DEFAULT_RETRIEVAL_K = 5;

/**
 * 检索优化模块 - 负责混合检索和过滤
 *
 * @class RetrievalOptimizationModule
 */
export class RetrievalOptimizationModule {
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
