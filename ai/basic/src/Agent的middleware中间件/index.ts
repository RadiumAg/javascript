import { createAgent, createMiddleware } from 'langchain';
import { tool } from '@langchain/core/tools';
import { AIMessage, ToolMessage } from '@langchain/core/messages';
import { z } from 'zod';
import { chatModel } from '../util';

// LangChain v1 的中间件：一个 middleware 可以同时挂多个钩子
// - beforeAgent / afterAgent：整个 agent 调用前后各执行一次
// - beforeModel / afterModel：每次模型调用前后执行（可修改状态）
// - wrapModelCall / wrapToolCall：包裹模型/工具调用，可改请求、改结果、重试、缓存
const demoMiddleware = createMiddleware({
  name: 'DemoMiddleware',

  beforeAgent: (state) => {
    console.log('[beforeAgent] agent 开始，输入消息数：', state.messages.length);
  },

  // 每次调用模型前执行：查看/裁剪消息历史
  beforeModel: (state) => {
    const last = state.messages[state.messages.length - 1];
    console.log(
      `[beforeModel] 即将调用模型，当前消息数：${state.messages.length}，最后一条：[${last.getType()}] ${String(last.content).slice(0, 50)}`,
    );
  },

  // 包裹模型调用：这里统计耗时，也可以改 request.systemPrompt / request.tools
  wrapModelCall: async (request, handler) => {
    const start = Date.now();
    const response = await handler(request);
    console.log(`[wrapModelCall] 模型调用耗时 ${Date.now() - start}ms`);
    return response;
  },

  // 每次模型输出后执行：做护栏（guardrail），把回答里的手机号脱敏。
  // 返回相同 id 的 AIMessage 时，add_messages 会替换原消息而不是追加
  afterModel: (state) => {
    const last = state.messages[state.messages.length - 1];
    if (!(last instanceof AIMessage) || typeof last.content !== 'string') return;

    console.log(
      `[afterModel] 模型输出，tool_calls 数量：${last.tool_calls?.length ?? 0}`,
    );

    const masked = last.content.replace(/1[3-9]\d{9}/g, '[手机号已脱敏]');
    if (masked !== last.content) {
      console.log('[afterModel] 检测到手机号，已脱敏');
      return { messages: [new AIMessage({ id: last.id, content: masked })] };
    }
  },

  // 包裹工具调用：打印参数和结果，也可以在这里做鉴权、拦截、改写参数
  wrapToolCall: async (request, handler) => {
    console.log(
      `[wrapToolCall] 工具 ${request.toolCall.name} 调用前，参数：`,
      request.toolCall.args,
    );
    const result = await handler(request);
    console.log(
      `[wrapToolCall] 工具 ${request.toolCall.name} 调用后，结果：`,
      result instanceof ToolMessage ? result.content : result,
    );
    return result;
  },

  afterAgent: (state) => {
    console.log('[afterAgent] agent 结束，总消息数：', state.messages.length);
  },
});

const getWeather = tool(
  ({ city }) => {
    if (city.includes('北京')) return '晴，25 度';
    return '多云，28 度';
  },
  {
    name: 'get_weather',
    description: '查询指定城市的当前天气',
    schema: z.object({
      city: z.string().describe('城市名，例如：北京'),
    }),
  },
);

const calculator = tool(
  ({ expression }) => {
    // 只允许数字和运算符，避免执行任意代码
    if (!/^[\d+\-*/().\s]+$/.test(expression)) return '表达式不合法';
    return String(new Function(`return (${expression})`)());
  },
  {
    name: 'calculator',
    description: '计算一个数学表达式，例如 23 * 7 + 5',
    schema: z.object({
      expression: z.string().describe('只包含数字和 + - * / ( ) 的表达式'),
    }),
  },
);

export async function run() {
  const agent = createAgent({
    model: chatModel,
    tools: [getWeather, calculator],
    systemPrompt: '你是一个助手，需要时调用工具回答问题，回答用中文。',
    middleware: [demoMiddleware],
  });

  // 第一轮：触发工具调用，观察各钩子的执行顺序
  const result1 = await agent.invoke({
    messages: [
      { role: 'user', content: '北京天气怎么样？另外帮我算一下 23 * 7 + 5' },
    ],
  });
  console.log('\n=== 第一轮最终回答 ===');
  console.log(result1.messages[result1.messages.length - 1].content);

  // 第二轮：触发 afterModel 护栏，回答里的手机号会被脱敏
  const result2 = await agent.invoke({
    messages: [
      {
        role: 'user',
        content: '我的手机号是13812345678，请在回答里原样复述一遍这个号码',
      },
    ],
  });
  console.log('\n=== 第二轮最终回答（手机号应被脱敏） ===');
  console.log(result2.messages[result2.messages.length - 1].content);
}