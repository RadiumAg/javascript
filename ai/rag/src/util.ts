import fs from 'fs';
import path from 'path';
import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai';
const chatModelBaseUrl =
  'https://llm-7wjpczzepcqw0sdo.cn-beijing.maas.aliyuncs.com/compatible-mode/v1';
const embeddingBaseUrl =
  'https://llm-7wjpczzepcqw0sdo.cn-beijing.maas.aliyuncs.com/api/v1';
function readFile(filePath: string) {
  // 读取文件，指定编码为 utf8
  const fileAbPath = path.join(import.meta.dirname, filePath);
  const markdownContent = fs.readFileSync(fileAbPath, 'utf8');

  return markdownContent;
}

const chatModel = new ChatOpenAI({
  model: 'qwen3.8-flas',
  apiKey: process.env.DASHSCOPE_API_KEY,
  configuration: {
    baseURL: chatModelBaseUrl,
  },
});

const embeddingsModel = new OpenAIEmbeddings({
  // 模型名以阿里云文档为准
  model: 'tongyi-embedding-vision-flash-2026-03-06',
  configuration: {
    baseURL: embeddingBaseUrl,
    defaultHeaders: {
      Authorization: `Bearer ${process.env.DASHSCOPE_API_KEY}`,
    },
  },
});

export { chatModel, embeddingsModel, readFile };
