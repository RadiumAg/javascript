import * as dotenv from 'dotenv';
import { readFile } from './util';
dotenv.config();

function setup() {
  const content = readFile('../data/C1/markdown/easy-rl-chapter1.md');

  console.log(content);
}

setup();
