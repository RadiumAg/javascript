import { StringOutputParser } from '@langchain/core/output_parsers';
import { PromptTemplate } from '@langchain/core/prompts';
import {
  RunnableSequence,
  RunnableWithMessageHistory,
} from '@langchain/core/runnables';
import { chatModel } from './util';
import { InMemoryChatMessageHistory } from '@langchain/core/chat_history';
import { BaseMessage } from '@langchain/core/messages';

export async function run() {
  const prompt = PromptTemplate.fromTemplate(
    '你要根据会话历史回应用户问题。对话历史：{chat_history}，用户提问：{input}，请回答',
  );

  const strParser = new StringOutputParser();

  const chain = RunnableSequence.from([
    {
      input: (x: { input: string; chat_history?: BaseMessage[] }) => x.input,
      chat_history: (x: { input: string; chat_history?: BaseMessage[] }) =>
        x.chat_history ?? [],
    },
    (ctx) => {
      console.log(ctx);
      return ctx;
    },
    prompt,
    chatModel,
    strParser,
  ]);

  const store: Record<string, InMemoryChatMessageHistory> = {};

  const converstationChain = new RunnableWithMessageHistory({
    runnable: chain,
    inputMessagesKey: 'input',
    historyMessagesKey: 'chat_history',
    getMessageHistory: (sessionId) => {
      if (store[sessionId] == null) {
        store[sessionId] = new InMemoryChatMessageHistory();
      }

      console.log('[DEBUG] getMessageHistory', store[sessionId]);

      return store[sessionId];
    },
  });

  const sessionId = 'test';

  await converstationChain.invoke(
    {
      input: '你记一下，左边是一只猫',
    },
    {
      configurable: {
        sessionId,
      },
    },
  );

  await converstationChain.invoke(
    {
      input: '你记一下，右边是一只狗',
    },
    {
      configurable: {
        sessionId,
      },
    },
  );

  const result = await converstationChain.invoke(
    {
      input: '请问我刚才说左边是什么？',
    },
    {
      configurable: {
        sessionId,
      },
    },
  );

  console.log(result);
}
