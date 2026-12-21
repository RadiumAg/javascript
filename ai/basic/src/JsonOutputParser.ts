import {
  JsonOutputParser,
  StringOutputParser,
} from '@langchain/core/output_parsers';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { RunnableSequence } from '@langchain/core/runnables';
import { chatModel } from './util';

/**
 *
 * JsonOutputParser 完成多模型链
 */
export async function run() {
  const jsonParser = new JsonOutputParser();
  const prompt = ChatPromptTemplate.fromTemplate(
    `我邻居姓: {lastname}, 刚生了{gender}, 请起名, 并封装到JSON格式返回给我,
    要求key是name, value就是起的名字。请严格遵守格式要求`,
  );
  const secondPrompt =
    ChatPromptTemplate.fromTemplate(`姓名{name}，请帮我解析含义`);
  const chain = RunnableSequence.from([
    prompt,
    chatModel,
    jsonParser,
    secondPrompt,
    chatModel,
    new StringOutputParser(),
  ]);

  const result = await chain.invoke({
    lastname: '白',
    gender: '女',
  });

  console.log(result);
}
