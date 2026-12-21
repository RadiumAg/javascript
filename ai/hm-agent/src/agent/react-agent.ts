import { createAgent } from 'langchain';
import { chatModel } from '../utils/util';
import { loadSystemPrompts } from '../utils/prompt-loader';
import {
  fetchExtranalData,
  fillContextForReport,
  getCurrentMonth,
  getUserId,
  getUserLocation,
  getWeather,
  ragSummarize,
} from './tools/agent-tools';
import {
  logBeforeModel,
  monitorTool,
  reportPromptSwitch,
} from './tools/middleware';

export class ReactAgent {
  private agent: ReturnType<typeof createAgent>;

  constructor() {
    this.agent = createAgent({
      model: chatModel,
      systemPrompt: loadSystemPrompts(),
      tools: [
        ragSummarize,
        getWeather,
        getUserLocation,
        getUserId,
        getCurrentMonth,
        fetchExtranalData,
        fillContextForReport,
      ],
      middleware: [monitorTool, logBeforeModel, reportPromptSwitch],
    });
  }

  async *executeStream(query: string) {
    const stream = await this.agent.stream(
      {
        messages: [{ role: 'user', content: query }],
      },
      { streamMode: 'values', context: { report: false } },
    );

    for await (const chunk of stream) {
      const latestMessage = chunk.messages[chunk.messages.length - 1];
      if (latestMessage.content) {
        yield String(latestMessage.content).trim() + '\n';
      }
    }
  }
}

const reactAgent = new ReactAgent();

reactAgent.executeStream('日常保养信息');
