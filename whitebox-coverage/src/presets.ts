import type { Case, CaseValues } from "./engine/types";

export type PresetKey = "two" | "combo" | "path";

const base = (
  rows: Array<[a: number, b: number, x: number]>
): Case[] =>
  rows.map(([a, b, x], i) => ({
    id: `t${i + 1}`,
    values: { a, b, x },
  }));

export interface Preset {
  key: PresetKey;
  name: string;
  note: string;
  cases: Case[];
}

export const presets: Preset[] = [
  {
    key: "two",
    name: "仅 2 用例",
    note: "语句/判定/条件覆盖已满，但组合与路径只有一半",
    cases: base([
      [2, 0, 4],
      [1, 1, 0],
    ]),
  },
  {
    key: "combo",
    name: "组合覆盖满",
    note: "条件组合覆盖 100%，但路径覆盖不足（缺 A→E）",
    cases: base([
      [2, 0, 4],
      [2, 1, 1],
      [1, 0, 2],
      [1, 1, 0],
    ]),
  },
  {
    key: "path",
    name: "路径覆盖满",
    note: "路径覆盖 100%，但条件组合覆盖不足",
    cases: base([
      [2, 0, 4],
      [3, 0, 1],
      [1, 0, 2],
      [1, 1, 0],
    ]),
  },
];

export function valuesToText(v: CaseValues, vars: string[]): string {
  return vars.map((k) => `${k}=${v[k]}`).join(", ");
}
