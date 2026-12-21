import type { Program, CaseValues } from "./types";

// 经典双判定示例：P1 = (a>1 && b==0)，P2 = (a==2 || x>a)
export const program: Program = {
  vars: ["a", "b", "x"],
  start: "S",
  nodes: [
    { id: "S", kind: "start", label: "开始" },
    {
      id: "P1",
      kind: "decision",
      label: "a > 1 && b == 0",
      conditions: [
        { id: "a_gt_1", label: "a > 1" },
        { id: "b_eq_0", label: "b == 0" },
      ],
    },
    { id: "A", kind: "process", label: "语句块 A" },
    {
      id: "P2",
      kind: "decision",
      label: "a == 2 || x > a",
      conditions: [
        { id: "a_eq_2", label: "a == 2" },
        { id: "x_gt_a", label: "x > a" },
      ],
    },
    { id: "C", kind: "process", label: "语句块 C" },
    { id: "B", kind: "process", label: "语句块 B" },
    { id: "E", kind: "end", label: "结束" },
  ],
  edges: [
    { from: "S", to: "P1" },
    { from: "P1", to: "A", branch: "T" },
    { from: "P1", to: "B", branch: "F" },
    { from: "A", to: "P2" },
    { from: "B", to: "P2" },
    { from: "P2", to: "C", branch: "T" },
    { from: "P2", to: "E", branch: "F" },
    { from: "C", to: "E" },
  ],
};

export const condEvaluators: Record<string, (v: CaseValues) => boolean> = {
  a_gt_1: (v) => v.a > 1,
  b_eq_0: (v) => v.b === 0,
  a_eq_2: (v) => v.a === 2,
  x_gt_a: (v) => v.x > v.a,
};
