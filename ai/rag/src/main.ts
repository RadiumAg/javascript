import * as dotenv from 'dotenv';
import {
  chatModel,
  createSparseVectorizer,
  embeddingsModel,
  readFile,
} from './util';
import { milvusAddress, milvusClient } from './milvus';
import { MemoryVectorStore } from '@langchain/classic/vectorstores/memory';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { Document } from '@langchain/core/documents';
import { UnstructuredLoader } from '@langchain/community/document_loaders/fs/unstructured';
import { Milvus } from '@langchain/community/vectorstores/milvus';
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { ChatOpenAI } from '@langchain/openai';
import path from 'path';
import { DataType, RRFRanker } from '@zilliz/milvus2-sdk-node';
import { BiliBiliLoader } from './bilibiliLoader';
import { AttributeInfo } from 'langchain/chains/query_constructor';
import { SelfQueryRetriever } from 'langchain/retrievers/self_query';
import { ChromaTranslator } from './chromaTranslator';

dotenv.config();

const question = '文中举了哪些例子';
const context = ``;

/**
 *
 * @description 基于 LangChain 框架的 RAG 实现
 */
async function setup() {
  // 1. 读取文档
  const content = readFile('../data/C1/markdown/easy-rl-chapter1.md');
  // 尝试使用一些列预设的分隔符["\n\n" (段落), "\n" (行), " " (空格), "" (字符)]来递归分割文本

  // [
  //   "\n\n", "\n", " ",
  //   ".", ",", "\u200b",      // 零宽空格(泰文、日文)
  //   "\uff0c", "\u3001",      // 全角逗号、表意逗号
  //    "\uff0e", "\u3002",     // 全角句号、表意句号
  //   ""]
  const textSplitter = new RecursiveCharacterTextSplitter({
    separators: [
      '\n\n',
      '\n',
      ' ',
      '.',
      ',',
      '\u200b',
      '\uff0c',
      '\u3001',
      '\uff0e',
      '\u3002',
      '',
    ],
    chunkSize: 500, // 不用切太细
    chunkOverlap: 1,
  });

  try {
    // 1. 创建document
    const texts = await textSplitter.createDocuments([content]);
    // 2. 创建向量并且构建索引
    const vectorstore = new MemoryVectorStore(embeddingsModel);
    await vectorstore.addDocuments(texts);
    // 3. 查询
    const retrievedDocs = await vectorstore.similaritySearch(question, 3);
    //使用 "\n\n" (双换行符) 而不是 "\n" (单换行符) 来连接不同的检索文档块，
    // 主要是为了在传递给大型语言模型（LLM）时，能够更清晰地在语义上区分这些独立的文本片段。
    // 双换行符通常代表段落的结束和新段落的开始
    // ，这种格式有助于LLM将每个块视为一个独立的上下文来源，
    // 从而更好地理解和利用这些信息来生成回答
    const docContent = retrievedDocs.map((doc) => doc.pageContent).join('\n\n');
    // 4. 生成集成
    const prompt = ChatPromptTemplate.fromTemplate(
      `请根据下面提供的上下文信息来回答问题。
        请确保你的回答完全基于这些上下文。
        如果上下文中没有足够的信息来回答问题，请直接告知：“抱歉，我无法根据提供的上下文找到相关信息来回答此问题。”
        上下文:
        {context}
        问题: {question}
        回答:"""`,
      {},
    );

    const result = await prompt.invoke({
      question,
      context: docContent,
    });

    const response = await chatModel.invoke(result);
    console.log(response.content);
  } catch (e) {
    console.error(e);
  }
}

/**
 *
 * 数据准备
 */
async function setup2() {
  const loader = new UnstructuredLoader(
    path.join(import.meta.dirname, '../data/C2/pdf/rag.pdf'),
    {
      strategy: 'hi_res',
      chunkingStrategy: 'by_title', // 按标题/语义块切，而不是按字数硬切
      maxCharacters: 1000,
      multiPageSections: true,
    },
  );
  const docs = await loader.load();

  console.log('docs', docs);
}

/**
 *
 * 混合检索
 *
 */
async function setup3() {
  const COLLECTION_NAME = 'dragon_hybrid_demo';
  const DATA_PATH = '../data/C4/metadata/dragon.json';
  const BATCH_SIZE = 50;

  // 1. 创建document
  async function createDocuments() {
    const content = readFile(DATA_PATH);
    const textSplitter = new RecursiveCharacterTextSplitter({
      separators: [
        '\n\n',
        '\n',
        ' ',
        '.',
        ',',
        '\u200b',
        '\uff0c',
        '\u3001',
        '\uff0e',
        '\u3002',
        '',
      ],
      chunkSize: 500, // 不用切太细
      chunkOverlap: 1,
    });
    return await textSplitter.createDocuments([content]);
  }

  // 2. 定义 Collection（已存在则先删除）
  async function createCollection() {
    const { value: exists } = await milvusClient.hasCollection({
      collection_name: COLLECTION_NAME,
    });

    if (exists) {
      console.log(`正在删除已存在的Collection ${COLLECTION_NAME}`);
      await milvusClient.dropCollection({ collection_name: COLLECTION_NAME });
    }

    console.log(`正在创建Collection ${COLLECTION_NAME}`);
    await milvusClient.createCollection({
      collection_name: COLLECTION_NAME,
      fields: [
        {
          name: 'pk',
          data_type: DataType.VarChar,
          is_primary_key: true,
          autoID: true,
          max_length: 100,
        },
        { name: 'img_id', data_type: DataType.VarChar, max_length: 100 },
        { name: 'path', data_type: DataType.VarChar, max_length: 256 },
        { name: 'title', data_type: DataType.VarChar, max_length: 256 },
        { name: 'description', data_type: DataType.VarChar, max_length: 4096 },
        { name: 'category', data_type: DataType.VarChar, max_length: 64 },
        { name: 'location', data_type: DataType.VarChar, max_length: 128 },
        { name: 'environment', data_type: DataType.VarChar, max_length: 64 },
        // 两列都由我们自己写入，所以都不是 function output
        { name: 'sparse_vector', data_type: DataType.SparseFloatVector },
        {
          name: 'dense_vector',
          data_type: DataType.FloatVector,
          type_params: { dim: '1024' },
        },
      ],
    });
    console.log('Collection创建成功');
  }

  // 3. 创建索引并加载到内存
  async function createIndexes() {
    console.log('正在为新集合创建索引');
    await milvusClient.createIndex({
      collection_name: COLLECTION_NAME,
      field_name: 'dense_vector',
      index_name: 'dense_idx',
      index_type: 'HNSW',
      metric_type: 'COSINE',
      params: { M: 16, efConstruction: 200 },
    });
    console.log('密集向量索引创建成功。');

    await milvusClient.createIndex({
      collection_name: COLLECTION_NAME,
      field_name: 'sparse_vector',
      index_name: 'sparse_idx',
      index_type: 'SPARSE_INVERTED_INDEX',
      metric_type: 'IP',
    });
    console.log('稀疏向量索引创建成功。');

    await milvusClient.loadCollection({ collection_name: COLLECTION_NAME });
    console.log(`Collection '${COLLECTION_NAME}' 已加载到内存。`);
  }

  // 4. 拼出要向量化的文本（教程里的 docs）
  function buildDocs() {
    const dataset = JSON.parse(readFile(DATA_PATH));
    const docs = [];
    const metadata = [];
    for (const item of dataset) {
      const getFileValue = (file: string) => item[file] || '';
      const parts = [
        getFileValue('title'),
        getFileValue('description'),
        getFileValue('location'),
        getFileValue('environment'),
      ];
      docs.push(parts.join(' '));
      metadata.push(item);
    }
    return { docs, metadata };
  }

  // 5. 获取两种向量并插入
  async function embedAndInsert(docs: string[], metadata: any[]) {
    console.log('--> 正在生成向量嵌入...');
    const sparse = createSparseVectorizer(docs);
    const sparse_vectors = sparse.vectors; // 稀疏向量：词频统计
    const dense_vectors = await embeddingsModel.embedDocuments(docs); // 密集向量：语义编码
    const rows = metadata.map((doc, i) => ({
      img_id: doc.img_id,
      path: doc.path,
      title: doc.title,
      description: doc.description,
      category: doc.category,
      location: doc.location,
      environment: doc.environment,
      dense_vector: dense_vectors[i], // number[1024]
      sparse_vector: sparse_vectors[i], // { [termId]: weight } = SparseVectorDic
    }));

    await milvusClient.insert({ data: rows, collection_name: COLLECTION_NAME });
  }

  // 6. 生成查询向量
  async function buildQueryVectors(searchQuery: string, docs: string[]) {
    const queryEmbeddings = createSparseVectorizer([searchQuery]);
    const queryDenseVec = await embeddingsModel.embedDocuments([searchQuery]);
    const querySparseVec = queryEmbeddings.vectors;
    return { queryDenseVec, querySparseVec };
  }

  // 7. 执行混合检索
  async function executeMixSearch() {
    const searchQuery = '悬崖上的巨龙';
    const searchFilter =
      'category in ["western_dragon", "chinese_dragon", "movie_character"]';
    const topk = 5;

    const { queryDenseVec, querySparseVec } = await buildQueryVectors(
      searchQuery,
      docs,
    );

    // 先执行单独的搜索
    console.log('单独 密集向量搜索结果');
    const denseResults = await milvusClient.search({
      data: queryDenseVec,
      metric_type: 'COSINE',
      params: { ef: 64 },
      output_fields: [
        'title',
        'path',
        'description',
        'category',
        'location',
        'environment',
      ],
      limit: topk,
      expr: searchFilter,
      anns_field: 'dense_vector',
      collection_name: COLLECTION_NAME,
    });

    denseResults.results.forEach((hit, i) => {
      console.log(`${i + 1}. ${hit.title} (Score: ${hit.score.toFixed(4)})`);
      console.log(`    路径: ${hit.path}`);
      console.log(`    描述: ${String(hit.description).slice(0, 100)}...`);
    });

    console.log('[混合] 稀疏+密集向量搜索结果');
    const rerank = RRFRanker(60);
    // 创建搜索请求：Python 的 AnnSearchRequest 在 JS 里就是 data 数组中的一项
    const denseReq = {
      anns_field: 'dense_vector',
      data: queryDenseVec,
      params: { metric_type: 'COSINE', ef: 64 },
      expr: searchFilter,
    };
    const sparseReq = {
      anns_field: 'sparse_vector',
      data: querySparseVec,
      params: { metric_type: 'IP', drop_ratio_search: 0.2 },
      expr: searchFilter,
    };
    const hybridResults = await milvusClient.hybridSearch({
      collection_name: COLLECTION_NAME,
      data: [denseReq, sparseReq],
      rerank,
      limit: topk,
      output_fields: [
        'title',
        'path',
        'description',
        'category',
        'location',
        'environment',
      ],
    });

    hybridResults.results.forEach((hit, i) => {
      console.log(`${i + 1}. ${hit.title} (Score: ${hit.score.toFixed(4)})`);
      console.log(`    路径: ${hit.path}`);
      console.log(`    描述: ${String(hit.description).slice(0, 100)}...`);
    });
  }

  await createDocuments();
  await createCollection();
  await createIndexes();
  const { docs, metadata } = buildDocs();
  await embedAndInsert(docs, metadata);
  await executeMixSearch();
}

// 查询构建
async function setup4() {
  //1. 初始化视频数据
  const videoUrls = [
    'https://www.bilibili.com/video/BV1Bo4y1A7FU',
    'https://www.bilibili.com/video/BV1ug4y157xA',
    'https://www.bilibili.com/video/BV1yh411V7ge',
  ];

  const bili = [];
  try {
    const loader = new BiliBiliLoader(videoUrls);
    const docs = await loader.load();
    console.log('docs', docs);

    for (const doc of docs) {
      const original = doc.metadata;
      // 提取基本元数据字段
      const metadata = {
        title: original['title'] || '未知标题',
        author: original['owner'] || '未知作者',
        source: original['bvid'] || '未知ID',
        view_count: original['view'] || 0,
        length: original['duration'] || 0,
      };
      doc.metadata = metadata;
      bili.push(doc);
    }
  } catch (e) {
    console.log(`加载BiliBili视频失败: ${e instanceof Error ? e.message : ''}`);
  }

  // 2. 创建向量存储
  const vectorstore = await Chroma.fromDocuments(bili, embeddingsModel, {
    collectionName: 'bili_videos',
    url: 'http://localhost:8000',
  });

  // 3. 配置元数据字段信息
  const metadataFiledInfo = [
    new AttributeInfo('title', 'string', '视频标题（字符串）'),
    new AttributeInfo('author', 'string', '视频作者（字符串）'),
    new AttributeInfo('view_count', 'integer', '视频观看次数（整数）'),
    new AttributeInfo('length', 'integer', '视频长度，以秒为单位的整数'),
  ];
  // 4. 创建自查询检索器
  const retriever = SelfQueryRetriever.fromLLM({
    llm: chatModel,
    vectorStore: vectorstore,
    documentContents: '记录视频标题、作者、观看次数等信息的视频元数据',
    attributeInfo: metadataFiledInfo,
    structuredQueryTranslator: new ChromaTranslator(),
    verbose: true,
  });
  // 5. 执行查询示例
  const queries = ['时间最短的视频', '时长大于600秒的视频'];

  for (const query of queries) {
    console.log(`查询: ${query}`);
    const result = await retriever.invoke(query);
    if (result.length > 0) {
      for (const doc of result) {
        const title = doc.metadata['title'] ?? '未知标题';
        const author = doc.metadata['author'] ?? '未知作者';
        const view_count = doc.metadata['view_count'] ?? '未知';
        const length = doc.metadata['length'] ?? '未知';
        console.log(`标题: ${title}`);
        console.log(`作者: ${author}`);
        console.log(`观看次数: ${view_count}`);
        console.log(`时长: ${length}秒`);
        console.log('='.repeat(50));
      }
    } else {
      console.log('未找到匹配的视频');
    }
  }
}

// 查询翻译
async function setup5() {
  const query = '时间最短的视频';
  const prompt = `你是一个智能助手，请将用户的问题转换成一个用于排序视频的JSON指令。

你需要识别用户想要排序的字段和排序方向。
- 排序字段必须是 'view_count' (观看次数) 或 'length' (时长) 之一。
- 排序方向必须是 'asc' (升序) 或 'desc' (降序) 之一。

例如:
- '时间最短的视频' 或 '哪个视频时间最短' 应转换为 {"sort_by": "length", "order": "asc"}
- '播放量最高的视频' 或 '哪个视频最火' 应转换为 {"sort_by": "view_count", "order": "desc"}

请根据以下问题生成JSON指令:
原始问题: "${query}"

JSON指令:`;

  try {
    // 请求LLM生成指令，并指定返回JSON格式
    // JS 版 temperature是构造参数（invoke options 不收），response_format 才是调用参数
    const jsonModel = new ChatOpenAI({
      model: chatModel.model,
      temperature: 0,
      apiKey: process.env.DASHSCOPE_API_KEY,
      configuration: {
        baseURL: 'https://maas.qianwenaiapi.com/compatible-mode/v1',
      },
    });
    const response = await jsonModel.invoke(prompt, {
      response_format: { type: 'json_object' },
    });
    const instruction = JSON.parse(response.content as string);
    console.log('排序指令:', instruction);
    // 解析指令并执行排序（LLM 按 prompt 约定返回 snake_case 的 sort_by）
    const sortBy = instruction.sort_by;
    const order = instruction.order;
    if (
      ['length', 'view_count'].includes(sortBy) &&
      ['asc', 'desc'].includes(order)
    ) {
      // 在代码中执行排序：先取回集合里全部文档
      const vectorstore = await Chroma.fromExistingCollection(embeddingsModel, {
        collectionName: 'bili_videos',
        url: 'http://localhost:8000',
      });
      const collection = await vectorstore.ensureCollection();
      const all = await collection.get();
      const allDocuments = (all.documents ?? []).map(
        (content, i) =>
          new Document({
            pageContent: content ?? '',
            metadata: all.metadatas?.[i] ?? {},
          }),
      );

      const reverseOrder = order === 'desc';
      const sortedDocs = [...allDocuments].sort((a, b) => {
        const av = Number(a.metadata[sortBy] ?? 0);
        const bv = Number(b.metadata[sortBy] ?? 0);
        return reverseOrder ? bv - av : av - bv;
      });

      // 获取排序后的第一个结果并打印
      if (sortedDocs.length > 0) {
        const doc = sortedDocs[0];
        console.log(`标题: ${doc.metadata['title'] ?? '未知标题'}`);
        console.log(`作者: ${doc.metadata['author'] ?? '未知作者'}`);
        console.log(`观看次数: ${doc.metadata['view_count'] ?? '未知'}`);
        console.log(`时长: ${doc.metadata['length'] ?? '未知'}秒`);
        console.log('='.repeat(50));
      }
    } else {
      console.log('无效的排序指令:', instruction);
    }
  } catch (e) {
    console.log(`解析或执行指令失败：${e instanceof Error ? e.message : ''}`);
  }
}

// setup1();
// setup2();
// setup3();
// setup4();
// setup5();
