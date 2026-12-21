import fs from 'node:fs';
import path from 'node:path';

export function getProjectRoot() {
  // esno 直接跑源码时按文件位置定位；被打包进 Next 后 import.meta.dirname 不可靠，再从 cwd 兜底找
  const candidates = [
    import.meta.dirname ? path.join(import.meta.dirname, '../../') : '',
    path.join(process.cwd(), '../hm-agent'),
    process.cwd(),
  ];

  for (const candidate of candidates) {
    if (
      candidate &&
      fs.existsSync(path.join(candidate, 'prompts/main_prompt.txt'))
    ) {
      return candidate;
    }
  }

  return path.join(import.meta.dirname ?? process.cwd(), '../../');
}

export function getAbsPath(relativePath: string) {
  const projectRoot = getProjectRoot();

  return path.join(projectRoot, relativePath);
}
