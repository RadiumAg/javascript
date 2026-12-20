import { Chroma } from '@langchain/community/vectorstores/chroma';
import { embeddingsModel } from '../utils/util';

const COLLECTION_NAME = 'hm-agent';
const CHROMA_URL = 'http://localhost:8000';
const RETRIEVER_K = 5;

class VectorStoreService {
  vectorStore: Chroma;

  constructor() {
    this.vectorStore = new Chroma(embeddingsModel, {
      collectionName: COLLECTION_NAME,
      url: CHROMA_URL,
    });
  }

  getRetriever() {
    return this.vectorStore.asRetriever({ k: RETRIEVER_K });
  }
}

export const vectorStoreService = new VectorStoreService();
