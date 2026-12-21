import type { Program as ProgramType } from "../engine/types";

interface Line {
  nodeId: string;
  text: string;
  indent: number;
}

const lines: Line[] = [
  { nodeId: "P1", text: "if (a > 1 && b == 0) {", indent: 0 },
  { nodeId: "A", text: "语句块 A;", indent: 1 },
  { nodeId: "P1b", text: "} else {", indent: 0 },
  { nodeId: "B", text: "语句块 B;", indent: 1 },
  { nodeId: "", text: "}", indent: 0 },
  { nodeId: "P2", text: "if (a == 2 || x > a) {", indent: 0 },
  { nodeId: "C", text: "语句块 C;", indent: 1 },
  { nodeId: "", text: "}", indent: 0 },
];

export function Program({
  program,
  currentPath,
}: {
  program: ProgramType;
  currentPath: string[];
}) {
  const on = (id: string) => id !== "" && currentPath.includes(id);
  void program;
  return (
    <div className="code">
      {lines.map((l, i) => (
        <div
          key={i}
          className={"code-line" + (on(l.nodeId) ? " on" : "")}
        >
          <span style={{ paddingLeft: l.indent * 16 }}>{l.text}</span>
        </div>
      ))}
    </div>
  );
}
