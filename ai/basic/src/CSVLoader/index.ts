import { CSVLoader } from '@langchain/community/document_loaders/fs/csv';
import { Document } from '@langchain/core/documents';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

// LangChain.js 的 CSVLoader 只有 load()，没有 lazy_load()；这里用 async generator 实现：
// 逐行读文件，每解析一行就 yield 一个 Document，不用一次性把全部文档放进内存
async function* lazyLoadCsv(filePath: string) {
  const rl = createInterface({
    input: createReadStream(filePath, 'utf8'),
    crlfDelay: Infinity,
  });
  let header: string[] = [];
  let line = 0;
  for await (const raw of rl) {
    if (!raw.trim()) continue;
    if (header.length === 0) {
      header = splitCsvLine(raw).map((h) => h.trim());
      continue;
    }
    const cells = splitCsvLine(raw);
    const pageContent = header
      .map((key, i) => `${key}: ${(cells[i] ?? '').trim()}`)
      .join('\n');
    line += 1;
    yield new Document({ pageContent, metadata: { source: filePath, line } });
  }
}

export async function run() {
  const csvPath = path.join(import.meta.dirname, './test.csv');
  const loader = new CSVLoader(csvPath, {});
  // 批量加载
  const documents = await loader.load();
  console.log('documents', documents);

  // 懒加载：逐条消费
  for await (const doc of lazyLoadCsv(csvPath)) {
    console.log('lazy', doc);
  }
}
