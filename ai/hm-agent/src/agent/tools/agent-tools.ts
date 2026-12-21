import fs from 'node:fs';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { ragSummarizeService } from '../../rag/rag-service';
import { getAbsPath } from '../../utils/path-tool';
import { logger } from '../../utils/logger-handler';

export const ragSummarize = tool(
  async ({ query }) => {
    return ragSummarizeService.ragSummarize(query);
  },
  {
    name: 'rag_summarize',
    description:
      '根据用户的查询内容，使用 RAG（检索增强生成）从知识库中检索相关文档并生成摘要。当用户需要查询特定文档或知识库内容时使用此工具。',
    schema: z.object({
      query: z.string().describe('用户的查询内容'),
    }),
  },
);

export const getWeather = tool(
  async ({ city }) => {
    return `${city}：晴，气温 26℃，东南风 2 级，湿度 45%，空气质量良`;
  },
  {
    name: 'get_weather',
    description:
      '查询指定城市的当前天气（天气现象、气温、风力、湿度、空气质量）。当用户询问某地天气、气温、是否适合出行等问题时使用此工具。',
    schema: z.object({
      city: z.string().describe('城市名称，例如 杭州'),
    }),
  },
);

export const getUserLocation = tool(
  async () => {
    return '浙江省杭州市西湖区';
  },
  {
    name: 'get_user_location',
    description:
      '获取用户当前所在的位置（省/市/区），无需入参。当用户问“我这里”“本地”“附近”的天气或信息、没有指明城市时，先用此工具确定位置。',
    schema: z.object({}),
  },
);

export const getUserId = tool(
  async () => {
    return 'u_10001';
  },
  {
    name: 'get_user_id',
    description:
      '获取当前用户的唯一标识（用户 ID），无需入参。当需要按用户查询其个人资料、订单、偏好或做个性化回答时，先用此工具拿到用户 ID。',
    schema: z.object({}),
  },
);

export const getCurrentMonth = tool(
  async () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  },
  {
    name: 'get_current_month',
    description:
      '获取当前月份，格式 YYYY-MM（例如 2025-01），无需入参。当需要按月份筛选用户使用记录、统计本月数据或生成月度报告时，先用此工具确定月份。',
    schema: z.object({}),
  },
);

type UsageRecord = {
  特征: string;
  效率: string;
  耗材: string;
  对比: string;
};

// 用户ID -> 月份 -> 使用记录
const externalData: Record<string, Record<string, UsageRecord>> = {};

function generateExternalData() {
  if (Object.keys(externalData).length > 0) return;

  const dataPath = getAbsPath('data/external/records.csv');
  if (!fs.existsSync(dataPath)) {
    throw new Error(`外部数据文件${dataPath}不存在`);
  }

  const lines = fs.readFileSync(dataPath, 'utf-8').split('\n').slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [userId, feature, efficiency, consumables, comparison, time] = line
      .trim()
      .split(',')
      .map((field) => field.replace(/"/g, ''));

    externalData[userId] ??= {};
    externalData[userId][time] = {
      特征: feature,
      效率: efficiency,
      耗材: consumables,
      对比: comparison,
    };
  }
}

export const fetchExtranalData = tool(
  async ({ user_id, month }) => {
    generateExternalData();

    const record = externalData[user_id]?.[month];
    if (!record) {
      logger.warn(
        `[fetch_external_data]未能检索到用户：${user_id}在${month}的使用记录数据`,
      );
      return '';
    }
    return JSON.stringify(record);
  },
  {
    name: 'fetch_external_data',
    description:
      '从外部系统中获取指定用户在指定月份的使用记录（特征、清洁效率、耗材、对比），以字符串形式返回；如果未检索到则返回空字符串。',
    schema: z.object({
      user_id: z.string().describe('用户ID，例如 1001'),
      month: z.string().describe('月份，格式 YYYY-MM，例如 2025-01'),
    }),
  },
);

export const fillContextForReport = tool(
  async () => {
    return 'fill_context_for_report已调用';
  },
  {
    name: 'fill_context_for_report',
    description:
      '无入参，无返回值，调用后触发中间件自动为报告生成的场景动态注入上下文信息，为后续提示词切换提供上下文信息。仅当明确识别出用户核心意图为生成/查询个人使用报告时调用。',
    schema: z.object({}),
  },
);
