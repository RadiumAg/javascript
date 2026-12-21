import { PromptTemplate } from '@langchain/core/prompts';
import { VectorStoreService, vectorStoreService } from './vector-store';
import { chatModel } from '../utils/util';
import { loadRagPrompts } from '../utils/prompt-loader';
import {
  RunnablePassthrough,
  RunnableSequence,
} from '@langchain/core/runnables';
import { StringOutputParser } from '@langchain/core/output_parsers';

class RagSummarizeService {
  private verctorStore: VectorStoreService;
  private retirever: ReturnType<(typeof vectorStoreService)['getRetriever']>;
  private promptText: string;
  private promptTemplate: PromptTemplate;
  private model = chatModel;

  chain: RunnableSequence<any, any>;

  constructor() {
    this.verctorStore = vectorStoreService;
    this.retirever = vectorStoreService.getRetriever();
    this.promptText = loadRagPrompts();
    this.promptTemplate = PromptTemplate.fromTemplate(this.promptText);
    this.chain = this.initChain();
  }

  initChain() {
    const chain = RunnableSequence.from([
      this.promptTemplate,
      chatModel,
      new StringOutputParser(),
    ]);
    return chain;
  }

  retireverDocs(query: string) {
    return this.retirever.invoke(query);
  }

  ragSummarize() {}
}
