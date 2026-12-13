import { ChatOpenAI, ChatOpenAICallOptions } from '@langchain/openai';
import { chatModel } from './util';
import { vectoreStoreServices, VectorStoreServices } from './vector-store';
import { FileChatMessageHistory } from './file-history-store';
import {
  ChatPromptTemplate,
  MessagesPlaceholder,
} from '@langchain/core/prompts';
import { Document } from 'langchain/document';
import {
  RunnableSequence,
  RunnableWithMessageHistory,
} from '@langchain/core/runnables';
import { formatDocument } from 'langchain/schema/prompt_template';
import { StringOutputParser } from '@langchain/core/output_parsers';
import { BaseMessage } from '@langchain/core/messages';

class RagService {
  private chatModel: ChatOpenAI<ChatOpenAICallOptions>;

  private vectorService: VectorStoreServices;

  private chain: ReturnType<typeof this.getChain>;

  private promptTemplate: ReturnType<typeof ChatPromptTemplate.fromMessages>;

  constructor() {
    this.vectorService = vectoreStoreServices;
    this.promptTemplate = ChatPromptTemplate.fromMessages([
      {
        role: 'system',
        content: '简洁和专业的回答用户问题。参考资料:{context}。',
      },
      new MessagesPlaceholder('history'),
      { role: 'user', content: '请回答用户提问：{input}' },
    ]);
    this.chatModel = chatModel;
    this.chain = this.getChain();
  }

  private getChain() {
    const retriever = this.vectorService.getRetriever();

    function formatDocuments(docs: Document[]) {
      if (docs == null || docs.length === 0) {
        return '无相关资料';
      }

      let formateedStr = '';
      for (const doc of docs) {
        formateedStr += `文档片段：${doc.pageContent}\n文档元数据：${doc.metadata}\n\n`;
      }

      return formateedStr;
    }

    const chain = RunnableSequence.from([
      {
        input: (x: { input: string; history?: BaseMessage[] }) => x.input,
        context: RunnableSequence.from([
          (x: { input: string; history?: BaseMessage[] }) => x.input,
          retriever,
          formatDocuments,
        ]),
        history: (x: { input: string; history?: BaseMessage[] }) =>
          x.history ?? [],
      },
      this.promptTemplate,
      this.chatModel,
      new StringOutputParser(),
    ]);

    const chainWithHistory = new RunnableWithMessageHistory({
      runnable: chain,
      getMessageHistory: (sessionId: string) =>
        new FileChatMessageHistory(sessionId, './chat_history'),
      inputMessagesKey: 'input',
      historyMessagesKey: 'history',
    });

    return chainWithHistory;
  }
}

export const ragService = new RagService();
