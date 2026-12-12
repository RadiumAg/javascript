import CONFIG from '@/config-data';
import { embeddingsModel } from '@/util';
import { Chroma } from '@langchain/community/vectorstores/chroma';
import { EmbeddingDistance } from 'langchain/smith';

class VectorStoreServices {
  embeding: EmbeddingDistance;
  vectorStore;
  constructor(embeding: EmbeddingDistance) {
    this.embeding = embeding;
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
