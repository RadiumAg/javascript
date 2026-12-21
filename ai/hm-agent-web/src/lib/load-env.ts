import fs from 'node:fs';
import path from 'node:path';

// hm-agent 的模型/Chroma 配置都在 ../hm-agent/.env，Next 不会自动加载，这里手动读一次
const envPath = path.resolve(process.cwd(), '../hm-agent/.env');
if (fs.existsSync(envPath)) {
  process.loadEnvFile(envPath);
}
