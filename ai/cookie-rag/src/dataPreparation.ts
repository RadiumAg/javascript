import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { Document } from 'langchain/document';
import { MarkdownHeaderTextSplitter } from './markdownHeaderTextSplitter';

const DEFAULT_CHUNK_SIZE = 1000;

// 提取菜品分类
const CATEGORY_MAPPING: Record<string, string> = {
  meat_dish: '荤菜',
  vegetable_dish: '素菜',
  soup: '汤品',
  dessert: '甜品',
  breakfast: '早餐',
  staple: '主食',
  aquatic: '水产',
  condiment: '调料',
  drink: '饮品',
};

// 分析难度等级：从多星到少星匹配，★★★★★ 必须先于 ★★★★ 判断（子串关系）
const DIFFICULTY_LEVELS: [string, string][] = [
  ['★★★★★', '非常困难'],
  ['★★★★', '困难'],
  ['★★★', '中等'],
  ['★★', '简单'],
  ['★', '容易'],
];

export class DataPreparationModule {
  data_path: string | undefined;
  documents: Document[] = [];
  chunks: Document[] = [];
  parentChildMap: Record<string, string> = {};
  constructor(
    data_path: string,
    documents: Document[],
    chunks: Document[],
    parentChildMap: Record<string, string>,
  ) {
    this.data_path = data_path;
    this.documents = documents;
    this.chunks = chunks;
    this.parentChildMap = parentChildMap;
  }

  loadDocuments(): Document[] {
    const documents: Document[] = [];
    const root = this.data_path;
    if (!root) {
      throw new Error('data_path 未设置');
    }

    // rglob("*.md")：recursive readdir 拿相对路径，再筛 .md
    let entries: string[];
    try {
      entries = fs.readdirSync(root, {
        recursive: true,
        encoding: 'utf8',
      }) as string[];
    } catch (error) {
      throw new Error(`读取目录失败: ${root} - ${(error as Error).message}`);
    }

    for (const rel of entries) {
      if (!rel.endsWith('.md')) continue;
      const mdFile = path.join(root, rel);

      // 使用 lstatSync 避免跟随符号链接，防止路径遍历攻击
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(mdFile);
      } catch {
        continue; // 文件可能已被删除或无权限访问
      }
      if (!stat.isFile()) continue;

      // 读取文件内容，保持Markdown格式；跳过无法读取的单个文件
      let content: string;
      try {
        content = fs.readFileSync(mdFile, 'utf8');
      } catch {
        continue;
      }

      // 为每个父文档分配唯一ID
      const parent_id = randomUUID();

      documents.push(
        new Document({
          pageContent: content,
          metadata: {
            source: mdFile,
            parent_id,
            doc_type: 'parent', // 标记为父文档
          },
        }),
      );
    }

    // 增强文档元数据
    for (const doc of documents) {
      this.enhanceMetadata(doc);
    }

    this.documents = documents;
    return documents;
  }

  /** 增强文档元数据 */
  private enhanceMetadata(doc: Document): void {
    const filePath = (doc.metadata['source'] as string) ?? '';
    const parts = filePath.split(path.sep);

    // 从文件路径推断分类
    doc.metadata['category'] = '其他';
    for (const [key, value] of Object.entries(CATEGORY_MAPPING)) {
      if (parts.includes(key)) {
        doc.metadata['category'] = value;
        break;
      }
    }

    // 提取菜品名称（Path.stem = 去扩展名的文件名）
    doc.metadata['dish_name'] = path.basename(filePath, path.extname(filePath));

    const content = doc.pageContent;
    doc.metadata['difficulty'] = '未知';
    for (const [stars, label] of DIFFICULTY_LEVELS) {
      if (content.includes(stars)) {
        doc.metadata['difficulty'] = label;
        break;
      }
    }
  }

  /**
   * 将父文档切分为子块，并建立 parent_id -> child_id 映射
   * @param chunkSize 每个子块的最大字符数
   */
  chunkDocuments(chunkSize: number = DEFAULT_CHUNK_SIZE): Document[] {
    if (!this.documents || this.documents.length === 0) {
      throw new Error('请先加载文档');
    }

    const allChunks: Document[] = [];
    for (const doc of this.documents) {
      const parent_id = doc.metadata['parent_id'] as string;
      const md_chunks = this.markdownHeaderSplit([doc]);

      md_chunks.forEach((chunk, i) => {
        // 为子块分配唯一ID并建立父子关系
        const child_id = randomUUID();
        Object.assign(chunk.metadata, doc.metadata);
        Object.assign(chunk.metadata, {
          chunk_id: child_id,
          parent_id,
          doc_type: 'child', // 标记为子文档
          chunk_index: i, // 在父文档中的位置
        });

        // 建立父子映射关系
        this.parentChildMap[child_id] = parent_id;
      });

      allChunks.push(...md_chunks);
    }

    this.chunks = allChunks;
    return allChunks;
  }

  /** 根据子块获取对应的父文档（智能去重） */
  getParentDocuments(child_chunks: Document[]): Document[] {
    // 统计每个父文档被匹配的次数（相关性指标）
    const parent_relevance: Record<string, number> = {};
    const parent_docs_map: Record<string, Document> = {};

    // 收集所有相关的父文档ID和相关性分数
    for (const chunk of child_chunks) {
      const parent_id = chunk.metadata['parent_id'] as string | undefined;
      if (parent_id) {
        // 增加相关性计数
        parent_relevance[parent_id] = (parent_relevance[parent_id] ?? 0) + 1;

        // 缓存父文档（避免重复查找）
        if (!(parent_id in parent_docs_map)) {
          for (const doc of this.documents) {
            if (doc.metadata['parent_id'] === parent_id) {
              parent_docs_map[parent_id] = doc;
              break;
            }
          }
        }
      }
    }

    // 按相关性排序并构建去重后的父文档列表
    const sorted_parent_ids = Object.keys(parent_relevance).sort(
      (a, b) => parent_relevance[b] - parent_relevance[a],
    );

    // 构建去重后的父文档列表
    const parent_docs: Document[] = [];
    for (const parent_id of sorted_parent_ids) {
      if (parent_id in parent_docs_map) {
        parent_docs.push(parent_docs_map[parent_id]);
      }
    }

    return parent_docs;
  }

  /** 知识库统计信息 */
  getStatistics(): {
    total_documents: number;
    total_chunks: number;
    categories: Record<string, number>;
    difficulties: Record<string, number>;
  } {
    const categories: Record<string, number> = {};
    const difficulties: Record<string, number> = {};
    for (const doc of this.documents) {
      const category = (doc.metadata['category'] as string) ?? '其他';
      const difficulty = (doc.metadata['difficulty'] as string) ?? '未知';
      categories[category] = (categories[category] ?? 0) + 1;
      difficulties[difficulty] = (difficulties[difficulty] ?? 0) + 1;
    }
    return {
      total_documents: this.documents.length,
      total_chunks: this.chunks.length,
      categories,
      difficulties,
    };
  }

  /** 支持的菜品分类关键词 */
  static getSupportedCategories(): string[] {
    return Object.values(CATEGORY_MAPPING);
  }

  /** 支持的难度关键词 */
  static getSupportedDifficulties(): string[] {
    return DIFFICULTY_LEVELS.map(([, label]) => label);
  }

  markdownHeaderSplit(documents: Document[] = this.documents): Document[] {
    const headers_to_split_on: [string, string][] = [
      ['#', '主标题'], // 菜品名称
      ['##', '二级标题'], // 必备原料、计算、操作等
      ['###', '三级标题'], // 简易版本、复杂版本等
    ];

    const markdown_splitter = new MarkdownHeaderTextSplitter({
      headersToSplitOn: headers_to_split_on,
    });

    const allChunks: Document[] = [];

    for (const doc of documents) {
      // 对每个文档进行markdown分割
      const mdChunks = markdown_splitter.splitText(doc.pageContent);

      // 为每个字块建立与父文档的关系
      const parentId = doc.metadata.parent_id;

      for (const chunk of mdChunks) {
        chunk.metadata.parent_id = parentId;
        allChunks.push(chunk);
      }
    }

    return allChunks;
  }
}
