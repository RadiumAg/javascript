import { condEvaluators } from "./program";
import { execCase } from "./exec";
import type { Case, ExecResult, Program } from "./types";

function pct(a: number, b: number): number {
  if (b === 0) return 100;
  return Math.round((a / b) * 100);
}

// 枚举 start→end 的所有简单路径（遇环即停）。
// 本示例图无环，可穷举；若图含环，路径数无穷，此函数只返回简单路径。
export function allPaths(program: Program): string[][] {
  const adj = new Map<string, string[]>();
  for (const e of program.edges) {
    const arr = adj.get(e.from) ?? [];
    arr.push(e.to);
    adj.set(e.from, arr);
  }
  const endIds = new Set(
    program.nodes.filter((n) => n.kind === "end").map((n) => n.id)
  );
  const results: string[][] = [];

  const dfs = (id: string, acc: string[], visited: Set<string>) => {
    if (visited.has(id)) return;
    const next = [...acc, id];
    if (endIds.has(id)) {
      results.push(next);
      return;
    }
    const nvisited = new Set(visited);
    nvisited.add(id);
    for (const nb of adj.get(id) ?? []) dfs(nb, next, nvisited);
  };

  dfs(program.start, [], new Set());
  return results;
}

export interface CoverageResult {
  stmt: { total: number; covered: number; pct: number; missing: string[] };
  decision: {
    total: number;
    covered: number;
    pct: number;
    items: { nodeId: string; label: string; T: boolean; F: boolean }[];
  };
  condition: {
    total: number;
    covered: number;
    pct: number;
    items: { id: string; label: string; T: boolean; F: boolean }[];
  };
  combination: {
    total: number;
    covered: number;
    pct: number;
    groups: { nodeId: string; label: string; combos: { key: string; hit: boolean }[] }[];
  };
  path: {
    total: number;
    covered: number;
    pct: number;
    paths: { key: string; hit: boolean }[];
  };
}

export interface CoverageOutput {
  execs: ExecResult[];
  cov: CoverageResult;
}

export function computeCoverage(
  program: Program,
  cases: Case[]
): CoverageOutput {
  const execs = cases.map((c) => execCase(program, c));

  // 语句覆盖：被走过的节点 / 全部节点
  const walked = new Set<string>();
  for (const e of execs) for (const n of e.path) walked.add(n);
  const allNodeIds = program.nodes.map((n) => n.id);
  const missing = allNodeIds.filter((id) => !walked.has(id));
  const stmt = {
    total: allNodeIds.length,
    covered: allNodeIds.length - missing.length,
    pct: pct(allNodeIds.length - missing.length, allNodeIds.length),
    missing,
  };

  const decisionNodes = program.nodes.filter((n) => n.kind === "decision");

  // 全求值：每个条件按输入独立算出真值（不受 && / || 短路影响）。
  // 这是"条件覆盖 / 条件组合覆盖"的教材口径——判定被拆成独立布尔条件。
  const caseCondVals = cases.map((c) => {
    const m: Record<string, boolean> = {};
    for (const dn of decisionNodes) {
      for (const cc of dn.conditions ?? []) {
        m[cc.id] = condEvaluators[cc.id](c.values);
      }
    }
    return m;
  });

  // 判定覆盖
  const dItems = decisionNodes.map((dn) => {
    let T = false;
    let F = false;
    for (const e of execs) {
      const r = e.decisionResults[dn.id];
      if (r === true) T = true;
      if (r === false) F = true;
    }
    return { nodeId: dn.id, label: dn.label, T, F };
  });
  const dCov = dItems.reduce((s, d) => s + (d.T ? 1 : 0) + (d.F ? 1 : 0), 0);
  const decision = {
    total: decisionNodes.length * 2,
    covered: dCov,
    pct: pct(dCov, decisionNodes.length * 2),
    items: dItems,
  };

  // 条件覆盖：每个原子条件的 T/F 是否都出现过
  const allConds = decisionNodes.flatMap((dn) => dn.conditions ?? []);
  const cItems = allConds.map((c) => {
    let T = false;
    let F = false;
    for (const vals of caseCondVals) {
      const r = vals[c.id];
      if (r === true) T = true;
      if (r === false) F = true;
    }
    return { id: c.id, label: c.label, T, F };
  });
  const cCov = cItems.reduce((s, c) => s + (c.T ? 1 : 0) + (c.F ? 1 : 0), 0);
  const condition = {
    total: allConds.length * 2,
    covered: cCov,
    pct: pct(cCov, allConds.length * 2),
    items: cItems,
  };

  // 条件组合覆盖：每个判定内，所有条件取值组合是否出现
  // 注：短路求值会让某些组合永远不可达，此处如实反映。
  const groups = decisionNodes.map((dn) => {
    const conds = dn.conditions ?? [];
    const combos: { key: string; hit: boolean }[] = [];
    for (let mask = 0; mask < 1 << conds.length; mask++) {
      const bits = conds.map((_, i) => ((mask >> i) & 1) === 1);
      const key = conds.map((c, i) => `${c.label}=${bits[i] ? "T" : "F"}`).join(" ");
      const hit = caseCondVals.some((vals) =>
        conds.every((c, i) => vals[c.id] === bits[i])
      );
      combos.push({ key, hit });
    }
    return { nodeId: dn.id, label: dn.label, combos };
  });
  const comboTotal = groups.reduce((s, g) => s + g.combos.length, 0);
  const comboHit = groups.reduce(
    (s, g) => s + g.combos.filter((c) => c.hit).length,
    0
  );
  const combination = {
    total: comboTotal,
    covered: comboHit,
    pct: pct(comboHit, comboTotal),
    groups,
  };

  // 路径覆盖
  const paths = allPaths(program);
  const hitSet = new Set(execs.map((e) => e.path.join(">")));
  const pItems = paths.map((p) => ({
    key: p.join("→"),
    hit: hitSet.has(p.join(">")),
  }));
  const pHits = pItems.filter((p) => p.hit).length;
  const path = {
    total: paths.length,
    covered: pHits,
    pct: pct(pHits, paths.length),
    paths: pItems,
  };

  return { execs, cov: { stmt, decision, condition, combination, path } };
}
