import type { Program } from "../engine/types";

const pos: Record<string, [number, number]> = {
  S: [120, 30],
  P1: [120, 110],
  A: [60, 190],
  B: [190, 190],
  P2: [120, 270],
  C: [60, 350],
  E: [190, 350],
};
const W = 104;
const H = 34;

export function Cfg({
  program,
  currentPath,
  walkedEdges,
}: {
  program: Program;
  currentPath: string[];
  walkedEdges: Set<string>;
}) {
  const hitNode = (id: string) => currentPath.includes(id);

  return (
    <svg className="cfg" width={300} height={400} viewBox="0 0 300 400">
      <defs>
        <marker
          id="arrow"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L7,3 L0,6 Z" fill="#6b7885" />
        </marker>
        <marker
          id="arrowHit"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L7,3 L0,6 Z" fill="#3b82f6" />
        </marker>
      </defs>

      {program.edges.map((e, i) => {
        const a = pos[e.from];
        const b = pos[e.to];
        const key = `${e.from}>${e.to}`;
        const hit = walkedEdges.has(key);
        const x1 = a[0];
        const y1 = a[1] + H / 2;
        const x2 = b[0];
        const y2 = b[1] - H / 2;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        return (
          <g key={i}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              className={"edge" + (hit ? " hit" : "")}
              markerEnd={hit ? "url(#arrowHit)" : "url(#arrow)"}
            />
            {e.branch && (
              <text x={mx + 4} y={my} className="edge-label">
                {e.branch}
              </text>
            )}
          </g>
        );
      })}

      {program.nodes.map((n) => {
        const [x, y] = pos[n.id];
        const hit = hitNode(n.id);
        return (
          <g key={n.id}>
            <rect
              x={x - W / 2}
              y={y - H / 2}
              width={W}
              height={H}
              rx={n.kind === "decision" ? 4 : 8}
              className={"node-rect" + (hit ? " hit" : "")}
            />
            <text x={x} y={y + 4} textAnchor="middle" className="node-text">
              {n.kind === "decision" ? n.label : `${n.id}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
