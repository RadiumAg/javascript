import {
  BaseTranslator,
  Comparators,
  Operators,
  type Comparison,
  type Operation,
  type StructuredQuery,
} from '@langchain/core/structured_query';
import type { Chroma } from '@langchain/community/vectorstores/chroma';

type Where = Chroma['FilterType'];

/**
 * Python 版 langchain ChromaTranslator 的 JS 等价实现：
 * 把 SelfQuery 的结构化查询翻译成 Chroma 的 where 语法
 * （BasicTranslator 运行时输出同形状，但泛型类型对不上 Chroma.FilterType）
 */
export class ChromaTranslator extends BaseTranslator<Chroma> {
  VisitOperationOutput: Where = {};
  VisitComparisonOutput: Where = {};
  VisitStructuredQueryOutput: { filter?: Where } = {};

  allowedComparators = [
    Comparators.eq,
    Comparators.ne,
    Comparators.gt,
    Comparators.gte,
    Comparators.lt,
    Comparators.lte,
  ];
  allowedOperators = [Operators.and, Operators.or];

  formatFunction(func: string): string {
    return `$${func}`;
  }

  visitOperation(operation: Operation): Where {
    const args = (operation.args ?? []).map((arg) => arg.accept(this) as Where);
    if (operation.operator === Operators.and) {
      return { $and: args };
    }
    if (operation.operator === Operators.or) {
      return { $or: args };
    }
    throw new Error(`不支持的操作符: ${operation.operator}`);
  }

  visitComparison(comparison: Comparison): Where {
    const attr = comparison.attribute;
    const value = comparison.value as string | number | boolean;
    switch (comparison.comparator) {
      case Comparators.eq:
        return { [attr]: { $eq: value } };
      case Comparators.ne:
        return { [attr]: { $ne: value } };
      case Comparators.gt:
        return { [attr]: { $gt: value } };
      case Comparators.gte:
        return { [attr]: { $gte: value } };
      case Comparators.lt:
        return { [attr]: { $lt: value } };
      case Comparators.lte:
        return { [attr]: { $lte: value } };
      default:
        throw new Error(`不支持的比较符: ${comparison.comparator}`);
    }
  }

  visitStructuredQuery(query: StructuredQuery): { filter?: Where } {
    if (query.filter) {
      return { filter: query.filter.accept(this) as Where };
    }
    return {};
  }

  mergeFilters(
    defaultFilter: Where | undefined,
    generatedFilter: Where | undefined,
    mergeType: 'and' | 'or' | 'replace' = 'and',
    forceDefaultFilter = false,
  ): Where | undefined {
    const emptyDefault =
      defaultFilter === undefined || Object.keys(defaultFilter).length === 0;
    const emptyGenerated =
      generatedFilter === undefined || Object.keys(generatedFilter).length === 0;

    if (emptyDefault && emptyGenerated) {
      return undefined;
    }
    if (emptyDefault || mergeType === 'replace') {
      return emptyGenerated ? undefined : generatedFilter;
    }
    if (emptyGenerated) {
      if (forceDefaultFilter) {
        return defaultFilter;
      }
      return mergeType === 'and' ? undefined : defaultFilter;
    }
    if (mergeType === 'and') {
      return { $and: [defaultFilter, generatedFilter] };
    }
    if (mergeType === 'or') {
      return { $or: [defaultFilter, generatedFilter] };
    }
    throw new Error(`未知的合并类型: ${mergeType}`);
  }
}