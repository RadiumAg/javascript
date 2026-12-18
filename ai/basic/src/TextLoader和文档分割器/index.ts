import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { TextLoader } from '@langchain/classic/document_loaders/fs/text';
import path from 'node:path';

export async function run() {
  const textLoader = new TextLoader(
    path.join(import.meta.dirname, './text.txt'),
  );

  const docs = await textLoader.load();
  console.log(docs);

  const textSpliter = new RecursiveCharacterTextSplitter({
    chunkOverlap: 10,
    chunkSize: 20,
  });

  const documents = await textSpliter.splitDocuments(docs);
  console.log(documents);
}
