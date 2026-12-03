import fs from 'fs';
import path from 'path';

function readFile(filePath: string) {
  // 读取文件，指定编码为 utf8
  const fileAbPath = path.join(import.meta.dirname, filePath);
  const markdownContent = fs.readFileSync(fileAbPath, 'utf8');

  return markdownContent;
}

export { readFile };
