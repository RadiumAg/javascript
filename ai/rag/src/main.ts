import * as dotenv from 'dotenv';
import { embeddingsModel, readFile } from './util';
import { Document } from 'langchain/document';
import { OpenAIEmbeddings } from '@langchain/openai';
import { MemoryVectorStore } from '@langchain/classic/vectorstores/memory';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
import { ChatPromptTemplate } from '@langchain/core/prompts';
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
  const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 10,
    chunkOverlap: 1,
  });

  try {
    // 1. 创建document
    const texts = await textSplitter.createDocuments([content]);
    // 2. 创建向量并且构建索引
    const vectorstore = new MemoryVectorStore(embeddingsModel);
    await vectorstore.addDocuments(texts);
    // 3. 查询
    const retrievedDocs = await vectorstore.similaritySearch(question);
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
      question: prompt,
      context: docContent,
    });

    console.log('result', result.toChatMessages());
  } catch (e) {
    console.error(e);
  }
}

setup();
