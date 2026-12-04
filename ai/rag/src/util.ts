import fs from 'fs';
import path from 'path';
import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai';
const chatModelBaseUrl = 'https://maas.qianwenaiapi.com/compatible-mode/v1';
const embeddingBaseUrl = 'https://maas.qianwenaiapi.com/compatible-mode/v1';
function readFile(filePath: string) {
  // 读取文件，指定编码为 utf8
  const fileAbPath = path.join(import.meta.dirname, filePath);
  const markdownContent = fs.readFileSync(fileAbPath, 'utf8');

  return markdownContent;
}

const chatModel = new ChatOpenAI({
  model: 'qwen3.8-flash',
  apiKey: process.env.DASHSCOPE_API_KEY,
  configuration: {
    baseURL: chatModelBaseUrl,
  },
});

const embeddingsModel = new OpenAIEmbeddings({
  model: 'text-embedding-v3',
  // DashScope text-embedding-v3 单次请求最多 10 条，langchain 默认 512 会被拒
  batchSize: 10,
  configuration: {
    baseURL: embeddingBaseUrl,
    apiKey: process.env.DASHSCOPE_API_KEY,
  },
});

/**
 * 无分词器依赖的 TF-IDF 稀疏向量生成器，形状对齐 BGEM3EmbeddingFunction：
 * encode_documents 建词表并产出文档稀疏向量，encode_queries 复用同一词表编码查询。
 * （词表必须共享，否则 query 的 id 和已存文档的 id 对不上，检索恒为噪声。）
 * 返回的 { [termId]: weight } 就是 SDK 的 SparseVectorDic，可直接写入 SparseFloatVector 列。
 * 换成 bge-m3 的 learned sparse 时，只需要替换这两个方法，其余代码不动。
 */
function tokenize(text: string): string[] {
  const tokens: string[] = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  for (const run of text.match(/[\u4e00-\u9fff]+/g) ?? []) {
    for (const ch of run) tokens.push(ch);
    for (let i = 0; i + 1 < run.length; i++) tokens.push(run.slice(i, i + 2));
  }
  return tokens;
}

function createSparseVectorizer(docs: string[]): {
  vectors: Record<string, number>[];
  vocabSize: number;
  encodeQueries: (queries: string[]) => Record<string, number>[];
} {
  // 词 → 从 1 开始的 id（Milvus 稀疏下标必须是正整数，0 不合法）
  const vocab = new Map<string, number>();
  const idOf = (term: string) => {
    let id = vocab.get(term);
    if (id === undefined) {
      id = vocab.size + 1;
      vocab.set(term, id);
    }
    return id;
  };

  const docTokens = docs.map(tokenize);

  // 文档频率（跨全语料），用于 idf
  const docFreq = new Map<string, number>();
  for (const tokens of docTokens) {
    for (const term of new Set(tokens)) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }
  }

  const toSparse = (tokens: string[]) => {
    const tf = new Map<string, number>();
    for (const term of tokens) tf.set(term, (tf.get(term) ?? 0) + 1);

    const sparse: Record<string, number> = {};
    for (const [term, count] of tf) {
      const idf =
        Math.log((docs.length + 1) / ((docFreq.get(term) ?? 0) + 1)) + 1;
      sparse[String(idOf(term))] = Number(
        ((count / tokens.length) * idf).toFixed(6),
      );
    }
    return sparse;
  };

  return {
    vectors: docTokens.map(toSparse),
    // 词表在 encodeQueries 期间还可能增长，用 getter 保证读到的是当前值
    get vocabSize() {
      return vocab.size + 1;
    },
    // 查询里的新词会拿到一个语料外的 id，自然匹配不到任何文档，行为与 bge-m3 一致
    encodeQueries: (queries: string[]) =>
      queries.map((q) => toSparse(tokenize(q))),
  };
}

export {
  chatModel,
  embeddingsModel,
  readFile,
  tokenize,
  createSparseVectorizer,
};
