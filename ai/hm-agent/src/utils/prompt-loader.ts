import { logger } from '../utils/logger-handler';

export function loadSystemPrompts() {
  const prompt = process.env.SYSTEM_PROMPT;
  if (!prompt) {
    logger.error('[提示词加载]环境变量SYSTEM_PROMPT未配置');
    return '';
  }
  return prompt;
}

export function loadReportPromts() {
  const prompt = process.env.REPORT_PROMPT;
  if (!prompt) {
    logger.error('[提示词加载]环境变量REPORT_PROMPT未配置');
    return '';
  }
  return prompt;
}
