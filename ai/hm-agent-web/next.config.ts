import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 需要编译 ../hm-agent 的源码，把 workspace 根扩到 ai/
  turbopack: {
    root: path.resolve(process.cwd(), '..'),
  },
};

export default nextConfig;
