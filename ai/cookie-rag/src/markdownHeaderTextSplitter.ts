import { Document } from '@langchain/core/documents';

interface MarkdownHeaderTextSplitterOptions {
  headersToSplitOn: [string, string][];
  stripHeaders?: boolean;
}

interface HeaderEntry {
  level: number;
  name: string;
  text: string;
}

/**
 * Python 版 langchain MarkdownHeaderTextSplitter 的 JS 等价实现：
 * 遇到配置的标题层级就切一刀，当前各级标题写入 chunk metadata，
 * 标题行本身默认不进 content；更深层标题在上级标题出现时清除。
 */
export class MarkdownHeaderTextSplitter {
  private headersToSplitOn: [string, string][];
  private stripHeaders: boolean;

  constructor(options: MarkdownHeaderTextSplitterOptions) {
    this.headersToSplitOn = options.headersToSplitOn;
    this.stripHeaders = options.stripHeaders ?? true;
  }

  splitText(text: string): Document[] {
    const splitLevels = new Map(
      this.headersToSplitOn.map(([marker, name]) => [marker.length, name]),
    );
    const docs: Document[] = [];
    const headerStack: HeaderEntry[] = [];
    let contentLines: string[] = [];

    const flush = () => {
      const content = contentLines.join('\n').trim();
      contentLines = [];
      if (content === '') {
        return;
      }
      const metadata: Record<string, string> = {};
      for (const h of headerStack) {
        metadata[h.name] = h.text;
      }
      docs.push(new Document({ pageContent: content, metadata }));
    };

    for (const line of text.split('\n')) {
      const match = line.match(/^(#{1,6})\s+(.+)$/);
      const level = match ? match[1].length : 0;
      if (match && splitLevels.has(level)) {
        flush();
        // 上级标题出现时，清除同级及更深的标题
        while (
          headerStack.length > 0 &&
          headerStack[headerStack.length - 1].level >= level
        ) {
          headerStack.pop();
        }
        headerStack.push({
          level,
          name: splitLevels.get(level)!,
          text: match[2].trim(),
        });
        if (!this.stripHeaders) {
          contentLines.push(line);
        }
        continue;
      }
      contentLines.push(line);
    }
    flush();
    return docs;
  }

  splitDocuments(documents: Document[]): Document[] {
    const chunks: Document[] = [];
    for (const doc of documents) {
      for (const chunk of this.splitText(doc.pageContent)) {
        chunks.push(
          new Document({
            pageContent: chunk.pageContent,
            metadata: { ...doc.metadata, ...chunk.metadata },
          }),
        );
      }
    }
    return chunks;
  }
}
