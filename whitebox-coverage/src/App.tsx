import { useState } from "react";
import { computeCoverage } from "./engine/coverage";
import { program } from "./engine/program";
import type { Case } from "./engine/types";
import { presets, type PresetKey } from "./presets";
import { Program } from "./components/Program";
import { Cfg } from "./components/Cfg";
import { CaseTable } from "./components/CaseTable";
import { CoverageCards } from "./components/CoverageCards";
import { TruthTables } from "./components/TruthTables";

function cloneCases(cs: Case[]): Case[] {
  return cs.map((c) => ({ id: c.id, values: { ...c.values } }));
}

export default function App() {
  const initial = presets.find((p) => p.key === "combo")!;
  const [cases, setCases] = useState<Case[]>(cloneCases(initial.cases));
  const [selected, setSelected] = useState(0);

  const { execs, cov } = computeCoverage(program, cases);
  const curExec = execs[Math.min(selected, execs.length - 1)];
  const curPath = curExec?.path ?? [];

  const walkedEdges = new Set<string>();
  for (let i = 0; i < curPath.length - 1; i++) {
    walkedEdges.add(`${curPath[i]}>${curPath[i + 1]}`);
  }

  const addCase = () => {
    setCases((prev) => [
      ...prev,
      { id: `t${prev.length + 1}-${Date.now()}`, values: { a: 1, b: 0, x: 1 } },
    ]);
    setSelected(cases.length);
  };

  const deleteCase = (i: number) => {
    if (cases.length <= 1) return;
    setCases((prev) => prev.filter((_, idx) => idx !== i));
    setSelected((s) => Math.max(0, Math.min(s, cases.length - 2)));
  };

  const change = (i: number, key: string, val: number) => {
    setCases((prev) =>
      prev.map((c, idx) =>
        idx === i ? { ...c, values: { ...c.values, [key]: val } } : c
      )
    );
  };

  const loadPreset = (key: PresetKey) => {
    const p = presets.find((x) => x.key === key)!;
    setCases(cloneCases(p.cases));
    setSelected(0);
  };

  return (
    <div className="app">
      <h1>白盒覆盖可视化</h1>
      <div className="sub">
        判定 1 = a&gt;1 &amp;&amp; b==0，判定 2 = a==2 || x&gt;a。编辑用例、点预设，
        同时观察 语句 / 判定 / 条件 / 条件组合 / 路径 五种覆盖。
      </div>

      <div className="grid">
        <div className="panel">
          <h2>伪代码 &amp; 控制流图（高亮 = 选中用例的执行）</h2>
          <Program program={program} currentPath={curPath} />
          <div className="cfg-wrap">
            <Cfg
              program={program}
              currentPath={curPath}
              walkedEdges={walkedEdges}
            />
          </div>
        </div>

        <div className="panel">
          <h2>测试用例</h2>
          <CaseTable
            cases={cases}
            vars={program.vars}
            execs={execs}
            selected={selected}
            onSelect={setSelected}
            onAdd={addCase}
            onDelete={deleteCase}
            onChange={change}
            onLoadPreset={loadPreset}
          />
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <h2>覆盖进度（对当前全部用例集）</h2>
        <CoverageCards cov={cov} />
        <TruthTables cov={cov} />
      </div>

      <div className="foot">
        提示：条件/条件组合按“各条件独立真值”计算（软考/教材口径，不受 &amp;&amp;/||
        短路影响）；语句/判定/路径按实际执行计算。本示例图无环，路径可穷举。
      </div>
    </div>
  );
}
