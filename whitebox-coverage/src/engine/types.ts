export type NodeKind = "start" | "end" | "decision" | "process";

export interface CondMeta {
  id: string;
  label: string;
}

export interface ProgramNode {
  id: string;
  kind: NodeKind;
  label: string;
  /** 仅 decision 节点：该判定的原子条件，按短路求值顺序。 */
  conditions?: CondMeta[];
}

export interface ProgramEdge {
  from: string;
  to: string;
  branch?: "T" | "F";
}

export interface Program {
  nodes: ProgramNode[];
  edges: ProgramEdge[];
  start: string;
  vars: string[];
}

export interface CaseValues {
  [v: string]: number;
}

export interface Case {
  id: string;
  values: CaseValues;
}

export interface CondOutcome {
  id: string;
  value: boolean;
}

export interface DecisionOutcome {
  nodeId: string;
  value: boolean;
}

export interface ExecResult {
  caseId: string;
  path: string[];
  condResults: Record<string, boolean>;
  decisionResults: Record<string, boolean>;
}
