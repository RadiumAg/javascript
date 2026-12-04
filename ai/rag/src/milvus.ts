import { MilvusClient } from '@zilliz/milvus2-sdk-node';

const milvusAddress = '127.0.0.1:19530';

const milvusClient = new MilvusClient({ address: milvusAddress });

export { milvusAddress, milvusClient };
