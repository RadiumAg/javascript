import { createMiddleware } from 'langchain';
import { z } from 'zod';
import { logger } from '../../utils/logger-handler';
import {
  loadReportPromts,
  loadSystemPrompts,
} from '../../utils/prompt-loader';

const contextSchema = z.object({
  report: z.boolean(),
});

// 监控工具调用：日志记录、异常捕获、标记报告场景
export const monitorTool = createMiddleware({
  name: 'monitorTool',
  contextSchema,
  wrapToolCall: async (request, handler) => {
    logger.info(`[tool monitor]执行工具：${request.toolCall.name}`);
    logger.info(
      `[tool monitor]传入参数：${JSON.stringify(request.toolCall.args)}`,
    );

    try {
      const result = await handler(request);
      logger.info(`[tool monitor]工具${request.toolCall.name}调用成功`);

      if (request.toolCall.name === 'fill_context_for_report') {
        request.runtime.context.report = true;
      }

      return result;
    } catch (err) {
      logger.error(`工具${request.toolCall.name}调用失败，原因：`, err);
      throw err;
    }
  },
});

export const logBeforeModel = createMiddleware({
  name: 'logBeforeModel',
  beforeModel: (state) => {
    logger.info(
      `[log_before_model]即将调用模型，带有${state.messages.length}条消息。`,
    );

    const last = state.messages[state.messages.length - 1];
    logger.debug(`[log_before_model]${last.getType()} | ${last.content}`);

    return undefined;
  },
});

// JS 版没有 dynamicPrompt，改在 wrapModelCall 里换 systemPrompt
export const reportPromptSwitch = createMiddleware({
  name: 'reportPromptSwitch',
  contextSchema,
  wrapModelCall: async (request, handler) => {
    const isReport = request.runtime.context.report;
    return handler({
      ...request,
      systemPrompt: isReport ? loadReportPromts() : loadSystemPrompts(),
    });
  },
});