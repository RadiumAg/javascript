import { Document } from 'langchain/document';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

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
    const entries = fs.readdirSync(root, {
      recursive: true,
      encoding: 'utf8',
    }) as string[];
    for (const rel of entries) {
      if (!rel.endsWith('.md')) continue;
      const mdFile = path.join(root, rel);
      if (!fs.statSync(mdFile).isFile()) continue;

      // 读取文件内容，保持Markdown格式
      const content = fs.readFileSync(mdFile, 'utf8');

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

    // 提取菜品分类
    const categoryMapping: Record<string, string> = {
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

    // 从文件路径推断分类
    doc.metadata['category'] = '其他';
    for (const [key, value] of Object.entries(categoryMapping)) {
      if (parts.includes(key)) {
        doc.metadata['category'] = value;
        break;
      }
    }

    // 提取菜品名称（Path.stem = 去扩展名的文件名）
    doc.metadata['dish_name'] = path.basename(filePath, path.extname(filePath));

    // 分析难度等级：从多星到少星匹配，★★★★★ 必须先于 ★★★★ 判断（子串关系）
    const content = doc.pageContent;
    const difficultyLevels: [string, string][] = [
      ['★★★★★', '非常困难'],
      ['★★★★', '困难'],
      ['★★★', '中等'],
      ['★★', '简单'],
      ['★', '容易'],
    ];
    doc.metadata['difficulty'] = '未知';
    for (const [stars, label] of difficultyLevels) {
      if (content.includes(stars)) {
        doc.metadata['difficulty'] = label;
        break;
      }
    }
  }

  enchanceMetaData(doc: Document) {
    const filePath = doc.metadata.source || '';
  }
}
