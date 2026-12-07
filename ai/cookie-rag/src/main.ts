import { DataPreparationModule } from './dataPreparation';
import { IndexConstructionModule } from './indexConstruction';
import { RetrievalOptimizationModule } from './retrievalOptimization';
import type { Document } from 'langchain/document';
import { ChatPromptTemplate, PromptTemplate } from '@langchain/core/prompts';
import {
  RunnablePassthrough,
  RunnableSequence,
} from '@langchain/core/runnables';
import { StringOutputParser } from '@langchain/core/output_parsers';
import type { ChatOpenAI } from '@langchain/openai';
import { chatModel } from './util';

const DEFAULT_MODEL_NAME = 'qwen3.8-flash';
const DEFAULT_TEMPERATURE = 0.1;
const DEFAULT_MAX_TOKENS = 2048;

/**
 * 生成集成模块 - 负责LLM集成和回答生成
 *
 * @class GenerationIntegrationModule
 */
class GenerationIntegrationModule {
  model_name: string;
  temperature: number;
  max_tokens: number;
  llm: ChatOpenAI | null = null;

  constructor(
    model_name: string = DEFAULT_MODEL_NAME,
    temperature: number = DEFAULT_TEMPERATURE,
    max_tokens: number = DEFAULT_MAX_TOKENS,
  ) {
    this.model_name = model_name;
    this.temperature = temperature;
    this.max_tokens = max_tokens;
    this.setup_llm();
  }

  /**
   * 初始化大语言模型
   *
   * 教程用 MoonshotChat + MOONSHOT_API_KEY，这里复用 util.ts 已配好的 chatModel，
   * 所以 model_name / temperature / max_tokens 只是记录，真正生效的配置在 util.ts。
   */
  setup_llm(): void {
    console.log(`正在初始化LLM: ${this.model_name}`);

    if (!process.env.DASHSCOPE_API_KEY) {
      throw new Error('请设置 DASHSCOPE_API_KEY 环境变量');
    }

    this.llm = chatModel;
    console.log('LLM初始化完成');
  }

  /** 生成基础回答 */
  async generateBasicAnswer(
    query: string,
    context_docs: Document[],
  ): Promise<string> {
    const context = this.buildContext(context_docs);

    const prompt = ChatPromptTemplate.fromTemplate(`
你是一位专业的烹饪助手。请根据以下食谱信息回答用户的问题。

用户问题: {question}

相关食谱信息:
{context}

请提供详细、实用的回答。如果信息不足，请诚实说明。

回答:`);

    const chain = this.buildChain(prompt, context);
    return chain.invoke(query) as Promise<string>;
  }

  /** 生成分步骤回答 */
  async generateStepByStepAnswer(
    query: string,
    context_docs: Document[],
  ): Promise<string> {
    const context = this.buildContext(context_docs);

    const prompt = ChatPromptTemplate.fromTemplate(`
你是一位专业的烹饪导师。请根据食谱信息，为用户提供详细的分步骤指导。

用户问题: {question}

相关食谱信息:
{context}

请灵活组织回答，建议包含以下部分（可根据实际内容调整）：

## 🥘 菜品介绍
[简要介绍菜品特点和难度]

## 🛒 所需食材
[列出主要食材和用量]

## 👨‍🍳 制作步骤
[详细的分步骤说明，每步包含具体操作和大概所需时间]

## 💡 制作技巧
[仅在有实用技巧时包含。优先使用原文中的实用技巧，如果原文的"附加内容"与烹饪无关或为空，可以基于制作步骤总结关键要点，或者完全省略此部分]

注意：
- 根据实际内容灵活调整结构
- 不要强行填充无关内容或重复制作步骤中的信息
- 重点突出实用性和可操作性
- 如果没有额外的技巧要分享，可以省略制作技巧部分

回答:`);

    const chain = this.buildChain(prompt, context);
    return chain.invoke(query) as Promise<string>;
  }

  /** 智能查询重写 - 让大模型判断是否需要重写查询 */
  async queryRewrite(query: string): Promise<string> {
    const prompt = PromptTemplate.fromTemplate(`
你是一个智能查询分析助手。请分析用户的查询，判断是否需要重写以提高食谱搜索效果。

原始查询: {query}

分析规则：
1. **具体明确的查询**（直接返回原查询）：
   - 包含具体菜品名称：如"宫保鸡丁怎么做"、"红烧肉的制作方法"
   - 明确的制作询问：如"蛋炒饭需要什么食材"、"糖醋排骨的步骤"
   - 具体的烹饪技巧：如"如何炒菜不粘锅"、"怎样调制糖醋汁"

2. **模糊不清的查询**（需要重写）：
   - 过于宽泛：如"做菜"、"有什么好吃的"、"推荐个菜"
   - 缺乏具体信息：如"川菜"、"素菜"、"简单的"
   - 口语化表达：如"想吃点什么"、"有饮品推荐吗"

重写原则：
- 保持原意不变
- 增加相关烹饪术语
- 优先推荐简单易做的
- 保持简洁性

示例：
- "做菜" → "简单易做的家常菜谱"
- "有饮品推荐吗" → "简单饮品制作方法"
- "推荐个菜" → "简单家常菜推荐"
- "川菜" → "经典川菜菜谱"
- "宫保鸡丁怎么做" → "宫保鸡丁怎么做"（保持原查询）
- "红烧肉需要什么食材" → "红烧肉需要什么食材"（保持原查询）

请输出最终查询（如果不需要重写就返回原查询）:`);

    const chain = RunnableSequence.from([
      { query: new RunnablePassthrough() },
      prompt,
      this.llm!,
      new StringOutputParser(),
    ]);

    const response = ((await chain.invoke(query)) as string).trim();

    if (response !== query) {
      console.log(`查询已重写: '${query}' → '${response}'`);
    } else {
      console.log(`查询无需重写: '${query}'`);
    }

    return response;
  }

  /** 查询路由 - 返回 list / detail / general */
  async queryRouter(query: string): Promise<string> {
    const prompt = ChatPromptTemplate.fromTemplate(`
根据用户的问题，将其分类为以下三种类型之一：

1. 'list' - 用户想要获取菜品列表或推荐，只需要菜名
   例如：推荐几个素菜、有什么川菜、给我3个简单的菜

2. 'detail' - 用户想要具体的制作方法或详细信息
   例如：宫保鸡丁怎么做、制作步骤、需要什么食材

3. 'general' - 其他一般性问题
   例如：什么是川菜、制作技巧、营养价值

请只返回分类结果：list、detail 或 general

用户问题: {query}

分类结果:`);

    const chain = RunnableSequence.from([
      { query: new RunnablePassthrough() },
      prompt,
      this.llm!,
      new StringOutputParser(),
    ]);

    const result = ((await chain.invoke(query)) as string).trim().toLowerCase();

    if (['list', 'detail', 'general'].includes(result)) {
      return result;
    }
    return 'general';
  }

  /** 生成列表式回答 - 适用于推荐类查询，不走 LLM */
  generateListAnswer(query: string, context_docs: Document[]): string {
    if (context_docs.length === 0) {
      return '抱歉，没有找到相关的菜品信息。';
    }

    const dish_names: string[] = [];
    for (const doc of context_docs) {
      const dishName = (doc.metadata['dish_name'] as string) ?? '未知菜品';
      if (!dish_names.includes(dishName)) {
        dish_names.push(dishName);
      }
    }

    if (dish_names.length === 1) {
      return `为您推荐：${dish_names[0]}`;
    }
    if (dish_names.length <= 3) {
      return (
        '为您推荐以下菜品：\n' +
        dish_names.map((name, i) => `${i + 1}. ${name}`).join('\n')
      );
    }
    return (
      '为您推荐以下菜品：\n' +
      dish_names
        .slice(0, 3)
        .map((name, i) => `${i + 1}. ${name}`)
        .join('\n') +
      `\n\n还有其他 ${dish_names.length - 3} 道菜品可供选择。`
    );
  }

  /** 生成基础回答 - 流式输出 */
  async *generateBasicAnswerStream(
    query: string,
    context_docs: Document[],
  ): AsyncGenerator<string> {
    const context = this.buildContext(context_docs);

    const prompt = ChatPromptTemplate.fromTemplate(`
你是一位专业的烹饪助手。请根据以下食谱信息回答用户的问题。

用户问题: {question}

相关食谱信息:
{context}

请提供详细、实用的回答。如果信息不足，请诚实说明。

回答:`);

    const chain = this.buildChain(prompt, context);

    for await (const chunk of await chain.stream(query)) {
      yield chunk as string;
    }
  }

  /** 生成详细步骤回答 - 流式输出 */
  async *generateStepByStepAnswerStream(
    query: string,
    context_docs: Document[],
  ): AsyncGenerator<string> {
    const context = this.buildContext(context_docs);

    const prompt = ChatPromptTemplate.fromTemplate(`
你是一位专业的烹饪导师。请根据食谱信息，为用户提供详细的分步骤指导。

用户问题: {question}

相关食谱信息:
{context}

请灵活组织回答，建议包含以下部分（可根据实际内容调整）：

## 🥘 菜品介绍
[简要介绍菜品特点和难度]

## 🛒 所需食材
[列出主要食材和用量]

## 👨‍🍳 制作步骤
[详细的分步骤说明，每步包含具体操作和大概所需时间]

## 💡 制作技巧
[仅在有实用技巧时包含。优先使用原文中的实用技巧，如果原文的"附加内容"与烹饪无关或为空，可以基于制作步骤总结关键要点，或者完全省略此部分]

注意：
- 根据实际内容灵活调整结构
- 不要强行填充无关内容或重复制作步骤中的信息
- 重点突出实用性和可操作性
- 如果没有额外的技巧要分享，可以省略制作技巧部分

回答:`);

    const chain = this.buildChain(prompt, context);

    for await (const chunk of await chain.stream(query)) {
      yield chunk as string;
    }
  }

  /** question 透传 + context 固定注入，四个生成方法共用 */
  private buildChain(
    prompt: ChatPromptTemplate,
    context: string,
  ): RunnableSequence {
    return RunnableSequence.from([
      { question: new RunnablePassthrough(), context: () => context },
      prompt,
      this.llm!,
      new StringOutputParser(),
    ]);
  }

  /** 构建上下文字符串；累计长度超过 max_length 即停止（与教程一致，后面的文档丢弃） */
  private buildContext(docs: Document[], max_length = 2000): string {
    if (docs.length === 0) {
      return '暂无相关食谱信息。';
    }

    const context_parts: string[] = [];
    let current_length = 0;

    for (const [index, doc] of docs.entries()) {
      let metadata_info = `【食谱 ${index + 1}】`;
      if ('dish_name' in doc.metadata) {
        metadata_info += ` ${doc.metadata['dish_name']}`;
      }
      if ('category' in doc.metadata) {
        metadata_info += ` | 分类: ${doc.metadata['category']}`;
      }
      if ('difficulty' in doc.metadata) {
        metadata_info += ` | 难度: ${doc.metadata['difficulty']}`;
      }

      const doc_text = `${metadata_info}\n${doc.pageContent}\n`;

      if (current_length + doc_text.length > max_length) {
        break;
      }

      context_parts.push(doc_text);
      current_length += doc_text.length;
    }

    const divider = `\n${'='.repeat(50)}\n`;
    // Python 是 str.join(list)，JS 反过来是 list.join(str)
    return divider + context_parts.join(divider);
  }
}
