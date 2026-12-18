import { JSONLoader, JSONLinesLoader } from '@langchain/classic/document_loaders/fs/json';
import path from 'node:path';

export async function run() {
  const jsonPath = path.join(import.meta.dirname, './test.json');
  const jsonlPath = path.join(import.meta.dirname, './test.jsonl');

  // 不传 pointer：递归抽出 JSON 里所有字符串，每个字符串一个 Document（数字会被丢掉）
  const all = await new JSONLoader(jsonPath).load();
  console.log(
    'all strings',
    all.length,
    all.map((d) => d.pageContent)
  );

  // 传 pointer：JS 版用 JSON Pointer（RFC 6901），不是 Python 版的 jq schema
  const employees = await new JSONLoader(jsonPath, '/employees').load();
  console.log(
    'employees',
    employees.map((d) => d.pageContent)
  );

  // 多个 pointer：只取指定的几个字段
  const picked = await new JSONLoader(jsonPath, ['/employees/0/name', '/notice']).load();
  console.log('picked', picked);

  // JSON Lines：每行一个 JSON，pointer 只能传一个；取到对象时会 JSON.stringify
  const lines = await new JSONLinesLoader(jsonlPath, '/text').load();
  console.log('jsonl', lines);
}