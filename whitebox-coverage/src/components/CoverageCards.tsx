import type { ReactNode } from "react";
import type { CoverageResult } from "../engine/coverage";

function Card({
  title,
  en,
  data,
  children,
}: {
  title: string;
  en: string;
  data: { pct: number };
  children?: ReactNode;
}) {
  const full = data.pct >= 100;
  return (
    <div className="cov-card">
      <h3>{title}</h3>
      <div className="en">{en}</div>
      <div className={"pct " + (full ? "full" : "part")}>{data.pct}%</div>
      <div className="bar">
        <i className={full ? "full" : ""} style={{ width: `${data.pct}%` }} />
      </div>
      {children}
    </div>
  );
}

const meta: Array<{
  key: keyof CoverageResult;
  title: string;
  en: string;
}> = [
  { key: "stmt", title: "语句覆盖", en: "Statement" },
  { key: "decision", title: "判定覆盖", en: "Decision / Branch" },
  { key: "condition", title: "条件覆盖", en: "Condition" },
  { key: "combination", title: "条件组合覆盖", en: "Multiple / Condition-Combination" },
  { key: "path", title: "路径覆盖", en: "Path" },
];

export function CoverageCards({ cov }: { cov: CoverageResult }) {
  return (
    <div className="cards">
      {meta.map((m) => {
        const d = cov[m.key] as { pct: number; covered: number; total: number };
        return (
          <Card key={m.key} title={m.title} en={m.en} data={d}>
            <div style={{ fontSize: 11, color: "#8b98a5", marginTop: 6 }}>
              {d.covered}/{d.total} 项已满足
            </div>
          </Card>
        );
      })}
    </div>
  );
}
