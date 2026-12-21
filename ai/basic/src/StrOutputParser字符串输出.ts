import { StringOutputParser } from '@langchain/core/output_parsers';
import { PromptTemplate } from '@langchain/core/prompts';
import { RunnableSequence } from '@langchain/core/runnables';
import { chatModel } from './util';

export async function run() {
  const prompt = PromptTemplate.fromTemplate(
    '我邻居姓: {lastname}, 刚生了{gender}, 请起名, 仅告知我名字无需其它内容。',
  );
  const parser = new StringOutputParser();
  const chain = RunnableSequence.from([
    prompt,
    chatModel,
    parser,
    (ctx) => {
      console.log('ctx', ctx);
    },
  ]);

  const result = await chain.invoke({ lastname: '明', gender: '女孩' });

  console.log(result);
}
