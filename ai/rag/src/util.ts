import fs from 'fs';
import path from 'path';
import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai';

function readFile(filePath: string) {
  // 读取文件，指定编码为 utf8
  const fileAbPath = path.join(import.meta.dirname, filePath);
  const markdownContent = fs.readFileSync(fileAbPath, 'utf8');

  return markdownContent;
}

const chatModel = new ChatOpenAI({
  model: 'qwen-flash',
  apiKey: process.env.DASHSCOPE_API_KEY,
  configuration: {
    baseURL: 'YOUR_DASHSCOPE_COMPATIBLE_URL',
  },
});

const embeddings = new OpenAIEmbeddings({
  // 模型名以阿里云文档为准
  model: 'YOUR_QWEN_EMBEDDING_MODEL',
  configuration: {
    baseURL: 'YOUR_DASHSCOPE_COMPATIBLE_URL',
    defaultHeaders: {
      Authorization: `Bearer ${process.env.DASHSCOPE_API_KEY}`,
    },
  },
});

export { chatModel, readFile };
