import fs from 'fs';
import readline from 'readline/promises';
import { pathToFileURL } from 'url';
import { DataPreparationModule } from './dataPreparation';
import { IndexConstructionModule } from './indexConstruction';
import { RetrievalOptimizationModule } from './retrievalOptimization';
import { DEFAULT_CONFIG, type RAGConfig } from './config';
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
export class GenerationIntegrationModule {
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

/**
 * 食谱RAG系统主类
 */
export class RecipeRAGSystem {
  config: RAGConfig;
  data_module: DataPreparationModule | null = null;
  index_module: IndexConstructionModule | null = null;
  retrieval_module: RetrievalOptimizationModule | null = null;
  generation_module: GenerationIntegrationModule | null = null;

  constructor(config: RAGConfig = DEFAULT_CONFIG) {
    this.config = config;

    // 检查数据路径
    if (!fs.existsSync(this.config.data_path)) {
      throw new Error(`数据路径不存在: ${this.config.data_path}`);
    }

    // 检查API密钥（教程用 MOONSHOT_API_KEY，这里复用 util.ts 的 DASHSCOPE）
    if (!process.env.DASHSCOPE_API_KEY) {
      throw new Error('请设置 DASHSCOPE_API_KEY 环境变量');
    }
  }

  /** 初始化所有模块 */
  initializeSystem(): void {
    console.log('🚀 正在初始化RAG系统...');

    // 1. 初始化数据准备模块
    console.log('初始化数据准备模块...');
    this.data_module = new DataPreparationModule(
      this.config.data_path,
      [],
      [],
      {},
    );

    // 2. 初始化索引构建模块
    console.log('初始化索引构建模块...');
    this.index_module = new IndexConstructionModule(
      this.config.embedding_model,
      this.config.index_save_path,
    );

    // 3. 初始化生成集成模块
    console.log('🤖 初始化生成集成模块...');
    this.generation_module = new GenerationIntegrationModule(
      this.config.llm_model,
      this.config.temperature,
      this.config.max_tokens,
    );

    console.log('✅ 系统初始化完成！');
  }

  /** 构建知识库 */
  async buildKnowledgeBase(): Promise<void> {
    console.log('\n正在构建知识库...');
    const data = this.data_module!;
    const index = this.index_module!;

    // 1. 尝试加载已保存的索引
    let vectorstore = await index.loadIndex();
    let chunks: Document[];

    if (vectorstore !== null) {
      console.log('✅ 成功加载已保存的向量索引！');
      // 仍需要加载文档和分块用于检索模块
      console.log('加载食谱文档...');
      data.loadDocuments();
      console.log('进行文本分块...');
      chunks = data.chunkDocuments();
    } else {
      console.log('未找到已保存的索引，开始构建新索引...');

      // 2. 加载文档
      console.log('加载食谱文档...');
      data.loadDocuments();

      // 3. 文本分块
      console.log('进行文本分块...');
      chunks = data.chunkDocuments();

      // 4. 构建向量索引
      console.log('构建向量索引...');
      vectorstore = await index.buildIndex(chunks);

      // 5. 保存索引
      console.log('保存向量索引...');
      await index.saveIndex();
    }

    // 6. 初始化检索优化模块
    console.log('初始化检索优化...');
    this.retrieval_module = new RetrievalOptimizationModule(
      vectorstore,
      chunks,
    );

    // 7. 显示统计信息
    const stats = data.getStatistics();
    console.log(`\n📊 知识库统计:`);
    console.log(`   文档总数: ${stats.total_documents}`);
    console.log(`   文本块数: ${stats.total_chunks}`);
    console.log(`   菜品分类: ${Object.keys(stats.categories)}`);
    console.log(`   难度分布:`, stats.difficulties);

    console.log('✅ 知识库构建完成！');
  }

  /** 回答用户问题 */
  async askQuestion(
    question: string,
    stream: boolean = false,
  ): Promise<string | AsyncGenerator<string>> {
    const data = this.data_module;
    const retrieval = this.retrieval_module;
    const generation = this.generation_module;
    if (!retrieval || !generation || !data) {
      throw new Error('请先构建知识库');
    }

    console.log(`\n❓ 用户问题: ${question}`);

    // 1. 查询路由
    const route_type = await generation.queryRouter(question);
    console.log(`🎯 查询类型: ${route_type}`);

    // 2. 智能查询重写（根据路由类型）
    let rewritten_query: string;
    if (route_type === 'list') {
      // 列表查询保持原查询
      rewritten_query = question;
      console.log(`📝 列表查询保持原样: ${question}`);
    } else {
      // 详细查询和一般查询使用智能重写
      console.log('🤖 智能分析查询...');
      rewritten_query = await generation.queryRewrite(question);
    }

    // 3. 检索相关子块（自动应用元数据过滤）
    console.log('🔍 检索相关文档...');
    const filters = this._extractFiltersFromQuery(question);
    let relevant_chunks: Document[];
    if (Object.keys(filters).length > 0) {
      console.log(`应用过滤条件:`, filters);
      relevant_chunks = await retrieval.metadataFilteredSearch(
        rewritten_query,
        filters,
        this.config.top_k,
      );
    } else {
      relevant_chunks = await retrieval.hybridSearch(
        rewritten_query,
        this.config.top_k,
      );
    }

    // 显示检索到的子块信息
    if (relevant_chunks.length > 0) {
      const chunk_info: string[] = [];
      for (const chunk of relevant_chunks) {
        const dish_name = (chunk.metadata['dish_name'] as string) ?? '未知菜品';
        // 尝试从内容中提取章节标题
        const content_preview = chunk.pageContent.slice(0, 100).trim();
        if (content_preview.startsWith('#')) {
          // 如果是标题开头，提取标题（仅取第一行）
          const title_end = content_preview.includes('\n')
            ? content_preview.indexOf('\n')
            : content_preview.length;
          const section_title = content_preview
            .slice(0, title_end)
            .replaceAll('#', '')
            .trim();
          chunk_info.push(`${dish_name}(${section_title})`);
        } else {
          chunk_info.push(`${dish_name}(内容片段)`);
        }
      }

      console.log(
        `找到 ${relevant_chunks.length} 个相关文档块: ${chunk_info.join(', ')}`,
      );
    } else {
      console.log(`找到 ${relevant_chunks.length} 个相关文档块`);
    }

    // 4. 检查是否找到相关内容
    if (relevant_chunks.length === 0) {
      return '抱歉，没有找到相关的食谱信息。请尝试其他菜品名称或关键词。';
    }

    // 5. 根据路由类型选择回答方式
    if (route_type === 'list') {
      // 列表查询：直接返回菜品名称列表
      console.log('📋 生成菜品列表...');
      const relevant_docs = data.getParentDocuments(relevant_chunks);

      // 显示找到的文档名称
      const doc_names: string[] = [];
      for (const doc of relevant_docs) {
        doc_names.push((doc.metadata['dish_name'] as string) ?? '未知菜品');
      }

      if (doc_names.length > 0) {
        console.log(`找到文档: ${doc_names.join(', ')}`);
      }

      return generation.generateListAnswer(question, relevant_docs);
    } else {
      // 详细查询：获取完整文档并生成详细回答
      console.log('获取完整文档...');
      const relevant_docs = data.getParentDocuments(relevant_chunks);

      // 显示找到的文档名称
      const doc_names: string[] = [];
      for (const doc of relevant_docs) {
        doc_names.push((doc.metadata['dish_name'] as string) ?? '未知菜品');
      }

      if (doc_names.length > 0) {
        console.log(`找到文档: ${doc_names.join(', ')}`);
      } else {
        console.log(`对应 ${relevant_docs.length} 个完整文档`);
      }

      console.log('✍️ 生成详细回答...');

      // 根据路由类型自动选择回答模式
      if (route_type === 'detail') {
        // 详细查询使用分步指导模式
        if (stream) {
          return generation.generateStepByStepAnswerStream(
            question,
            relevant_docs,
          );
        } else {
          return await generation.generateStepByStepAnswer(
            question,
            relevant_docs,
          );
        }
      } else {
        // 一般查询使用基础回答模式
        if (stream) {
          return generation.generateBasicAnswerStream(question, relevant_docs);
        } else {
          return await generation.generateBasicAnswer(question, relevant_docs);
        }
      }
    }
  }

  /** 从用户问题中提取元数据过滤条件 */
  private _extractFiltersFromQuery(query: string): Record<string, string> {
    const filters: Record<string, string> = {};
    // 分类关键词
    const category_keywords = DataPreparationModule.getSupportedCategories();
    for (const cat of category_keywords) {
      if (query.includes(cat)) {
        filters['category'] = cat;
        break;
      }
    }

    // 难度关键词
    const difficulty_keywords =
      DataPreparationModule.getSupportedDifficulties();
    for (const diff of [...difficulty_keywords].sort(
      (a, b) => b.length - a.length,
    )) {
      if (query.includes(diff)) {
        filters['difficulty'] = diff;
        break;
      }
    }

    return filters;
  }

  /** 运行交互式问答 */
  async runInteractive(): Promise<void> {
    console.log('='.repeat(60));
    console.log('🍽️  尝尝咸淡RAG系统 - 交互式问答  🍽️');
    console.log('='.repeat(60));
    console.log("💡 解决您的选择困难症，告别'今天吃什么'的世纪难题！");

    // 初始化系统
    this.initializeSystem();

    // 构建知识库
    await this.buildKnowledgeBase();

    console.log("\n交互式问答 (输入'退出'结束):");

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: false,
    });
    // 异步迭代器逐行取输入：两次读取之间暂停 stdin，
    // 管道一次性灌入多行时不会丢行（等价 Python input()）
    const lines = rl[Symbol.asyncIterator]();
    const ask = async (prompt: string): Promise<string | null> => {
      process.stdout.write(prompt);
      const { value, done } = await lines.next();
      return done ? null : value;
    };
    // Ctrl+C 关闭 readline，迭代器随之结束
    process.once('SIGINT', () => rl.close());

    while (true) {
      try {
        const input_line = await ask('\n您的问题: ');
        if (input_line === null) break;
        const user_input = input_line.trim();
        if (['退出', 'quit', 'exit', ''].includes(user_input.toLowerCase())) {
          break;
        }

        // 询问是否使用流式输出
        const stream_choice = (
          (await ask('是否使用流式输出? (y/n, 默认y): ')) ?? ''
        )
          .trim()
          .toLowerCase();
        const use_stream = stream_choice !== 'n';

        console.log('\n回答:');
        const answer = await this.askQuestion(user_input, use_stream);
        if (typeof answer === 'string') {
          // 普通输出
          console.log(`${answer}\n`);
        } else {
          // 流式输出
          for await (const chunk of answer) {
            process.stdout.write(chunk);
          }
          process.stdout.write('\n\n');
        }
      } catch (e) {
        console.log(`处理问题时出错: ${(e as Error).message}`);
      }
    }

    rl.close();
    console.log('\n感谢使用尝尝咸淡RAG系统！');
  }
}

/** 主函数 */
async function main(): Promise<void> {
  try {
    // 创建RAG系统
    const rag_system = new RecipeRAGSystem();

    // 运行交互式问答
    await rag_system.runInteractive();
  } catch (e) {
    console.error(`系统运行出错: ${(e as Error).message}`);
    console.log(`系统错误: ${(e as Error).message}`);
  }
}

// 等价于 Python 的 if __name__ == '__main__'
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
