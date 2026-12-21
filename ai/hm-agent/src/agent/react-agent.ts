import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAgent } from 'langchain';
import { chatModel } from '../utils/util';
import { getAbsPath } from '../utils/path-tool';
import { loadSystemPrompts } from '../utils/prompt-loader';
import { vectorStoreService } from '../rag/vector-store';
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

// 直接运行本文件时走命令行演示；被 server 等模块 import 时跳过
if (
  typeof import.meta.url === 'string' &&
  path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)
) {
  // 启动前把 data/ 里新增的文档同步进向量库，已入库的按 MD5 跳过
  await vectorStoreService.loadDocument(getAbsPath('data'));

  const reactAgent = new ReactAgent();
  const gen = reactAgent.executeStream('扫地机器人在为所在地区的气温下如何保养');

  while (true) {
    let genObj = await gen.next();
    console.log(genObj.value);

    if (genObj.done) {
      break;
    }
  }
}
