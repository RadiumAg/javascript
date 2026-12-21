import { condEvaluators } from "./program";
import type { Case, CaseValues, ExecResult, Program } from "./types";

// 针对本示例的短路求值：
//   P1 = a>1 && b==0  （a>1 为假则短路，不求值 b==0）
//   P2 = a==2 || x>a   （a==2 为真则短路，不求值 x>a）
function evalDecision(
  nodeId: string,
  v: CaseValues,
  condResults: Record<string, boolean>
): boolean {
  if (nodeId === "P1") {
    const c1 = condEvaluators.a_gt_1(v);
    condResults.a_gt_1 = c1;
    if (!c1) return false;
    const c2 = condEvaluators.b_eq_0(v);
    condResults.b_eq_0 = c2;
    return c2;
  }
  if (nodeId === "P2") {
    const c1 = condEvaluators.a_eq_2(v);
    condResults.a_eq_2 = c1;
    if (c1) return true;
    const c2 = condEvaluators.x_gt_a(v);
    condResults.x_gt_a = c2;
    return c2;
  }
  return false;
}

export function execCase(program: Program, theCase: Case): ExecResult {
  const v = theCase.values;
  const path: string[] = [];
  const condResults: Record<string, boolean> = {};
  const decisionResults: Record<string, boolean> = {};

  const nodeById = new Map(program.nodes.map((n) => [n.id, n]));
  const outsByFrom = new Map<string, typeof program.edges>();
  for (const n of program.nodes) outsByFrom.set(n.id, []);
  for (const e of program.edges) outsByFrom.get(e.from)?.push(e);

  let currentId: string | undefined = program.start;
  let guard = 0;
  while (currentId && guard++ < 1000) {
    const node = nodeById.get(currentId);
    if (!node) break;
    path.push(node.id);
    if (node.kind === "end") break;

    const outs = outsByFrom.get(node.id) ?? [];
    let next: string | undefined;

    if (node.kind === "decision") {
      const result = evalDecision(node.id, v, condResults);
      decisionResults[node.id] = result;
      next = outs.find((e) => e.branch === (result ? "T" : "F"))?.to;
    } else {
      next = outs[0]?.to;
    }
    currentId = next;
  }

  return { caseId: theCase.id, path, condResults, decisionResults };
}
