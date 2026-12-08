export interface RAGConfig {
  data_path: string;
  index_save_path: string;
  embedding_model: string;
  llm_model: string;
  temperature: number;
  max_tokens: number;
  top_k: number;
}

export const DEFAULT_CONFIG: RAGConfig = {
  data_path: './data/HowToCook/dishes',
  index_save_path: './vector_index',
  embedding_model: 'text-embedding-v3',
  llm_model: 'qwen3.8-flash',
  temperature: 0.1,
  max_tokens: 2048,
  top_k: 5,
};