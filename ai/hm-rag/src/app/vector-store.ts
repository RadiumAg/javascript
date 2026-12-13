import CONFIG from '@/config-data';
import { embeddingsModel } from '@/util';
import { Chroma } from '@langchain/community/vectorstores/chroma';

class VectorStoreServices {
  vectorStore;
  constructor() {
    this.vectorStore = new Chroma(embeddingsModel, {
      collectionName: CONFIG.COLLECTION_NAME,
    });
  }

  getRetriever() {
    return this.vectorStore.asRetriever({
      searchKwargs: { fetchK: CONFIG.SIMILARITY_THRESHOLD },
    });
  }
}

export const vectoreStoreServices = new VectorStoreServices();
