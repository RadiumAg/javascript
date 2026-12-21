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

class ReactAgent {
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
    });
  }
}
