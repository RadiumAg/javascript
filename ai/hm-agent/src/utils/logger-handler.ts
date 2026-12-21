import fs from 'fs';
import path from 'path';
import util from 'util';
import { getProjectRoot } from './path-tool';

// 简单日志工具：分级 + 时间戳 + 控制台彩色输出 + 写入文件
// 用法：import { logger } from './logger-handler';
//       logger.info('服务启动', { port: 3000 });

type Level = 'debug' | 'info' | 'warn' | 'error';

const levelPriority: Record<Level, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const levelColor: Record<Level, string> = {
  debug: '\x1b[90m', // 灰
  info: '\x1b[32m', // 绿
  warn: '\x1b[33m', // 黄
  error: '\x1b[31m', // 红
};
const RESET = '\x1b[0m';

// 低于该级别的日志不输出，可用环境变量 LOG_LEVEL 控制
let minLevel: Level =
  (process.env.LOG_LEVEL as Level) in levelPriority
    ? (process.env.LOG_LEVEL as Level)
    : 'debug';

const logFile = path.join(getProjectRoot(), 'src/logs/app.log');

function log(level: Level, args: unknown[]) {
  if (levelPriority[level] < levelPriority[minLevel]) return;

  const time = new Date().toLocaleString('zh-CN', { hour12: false });
  // util.format 和 console.log 一样，支持占位符和对象展开
  const text = util.format(...args);
  const line = `[${time}] [${level.toUpperCase()}] ${text}`;

  if (level === 'error') console.error(levelColor[level] + line + RESET);
  else console.log(levelColor[level] + line + RESET);

  // 文件里不带颜色控制符；目录不存在时先创建
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.appendFileSync(logFile, line + '\n');
}

const logger = {
  debug: (...args: unknown[]) => log('debug', args),
  info: (...args: unknown[]) => log('info', args),
  warn: (...args: unknown[]) => log('warn', args),
  error: (...args: unknown[]) => log('error', args),
  setLevel: (level: Level) => {
    minLevel = level;
  },
};

export { logger };
