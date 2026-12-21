import fs from 'node:fs';
import { logger } from '../utils/logger-handler';
import { getAbsPath } from './path-tool';

export function loadSystemPrompts() {
  const promptPath = getAbsPath('prompts/main_prompt.txt');
  if (!fs.existsSync(promptPath)) {
    logger.error(`[提示词加载]提示词文件${promptPath}不存在`);
    return '';
  }
  return fs.readFileSync(promptPath, 'utf-8');
}

export function loadReportPromts() {
  const promptPath = getAbsPath('prompts/report_prompt.txt');
  if (!fs.existsSync(promptPath)) {
    logger.error(`[提示词加载]提示词文件${promptPath}不存在`);
    return '';
  }
  return fs.readFileSync(promptPath, 'utf-8');
}

export function loadRagPrompts() {
  const promptPath = getAbsPath('prompts/rag_summarize.txt');
  if (!fs.existsSync(promptPath)) {
    logger.error(`[提示词加载]提示词文件${promptPath}不存在`);
    return '';
  }
  return fs.readFileSync(promptPath, 'utf-8');
}
