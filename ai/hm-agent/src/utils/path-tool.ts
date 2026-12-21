import path from 'node:path';

export function getProjectRoot() {
  return path.join(import.meta.dirname, '../../');
}

export function getAbsPath(relativePath: string) {
  const projectRoot = getProjectRoot();

  return path.join(projectRoot, relativePath);
}
