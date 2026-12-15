import { CSVLoader } from '@langchain/community/document_loaders/fs/csv';
import path from 'node:path';

export async function run() {
  const loader = new CSVLoader(
    path.join(import.meta.dirname, './test.csv'),
    {},
  );
  // 批量加载
  const documents = await loader.load();
  console.log('documents', documents);
}
