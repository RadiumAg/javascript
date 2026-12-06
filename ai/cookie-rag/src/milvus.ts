import { MilvusClient } from '@zilliz/milvus2-sdk-node';

const milvusAddress = process.env.MILVUS_ADDRESS as string;

const milvusClient = new MilvusClient({
  address: milvusAddress,
  token: process.env.MILVUS_TOKEN,
  database: process.env.MILVUS_DB,
  password: process.env.MILVUS_PASSWORD,
});

export { milvusAddress, milvusClient };
