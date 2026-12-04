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

export { chatModel, embeddingsModel, readFile };
