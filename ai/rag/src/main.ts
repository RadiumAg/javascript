import * as dotenv from 'dotenv';
import { readFile } from './util';
import { Document } from 'langchain/document';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
dotenv.config();

async function setup() {
  // 1. 读取文档
  const content = readFile('../data/C1/markdown/easy-rl-chapter1.md');
  // 尝试使用一些列预设的分隔符["\n\n" (段落), "\n" (行), " " (空格), "" (字符)]来递归分割文本
  const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 10,
    chunkOverlap: 1,
  });

  try {
    const texts = await textSplitter.createDocuments([content]);

    // 2. 构建索引

    console.log('[DEBUG] texts', texts);
  } catch (e) {
    console.error(e);
  }
}

setup();
