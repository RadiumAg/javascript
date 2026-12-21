import type { Case, ExecResult } from "../engine/types";
import { presets, valuesToText, type PresetKey } from "../presets";

export function CaseTable({
  cases,
  vars,
  execs,
  selected,
  onSelect,
  onAdd,
  onDelete,
  onChange,
  onLoadPreset,
}: {
  cases: Case[];
  vars: string[];
  execs: ExecResult[];
  selected: number;
  onSelect: (i: number) => void;
  onAdd: () => void;
  onDelete: (i: number) => void;
  onChange: (i: number, key: string, val: number) => void;
  onLoadPreset: (key: PresetKey) => void;
}) {
  return (
    <div>
      <table className="cases">
        <thead>
          <tr>
            <th>#</th>
            {vars.map((v) => (
              <th key={v}>{v}</th>
            ))}
            <th>P1</th>
            <th>P2</th>
            <th>路径</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {cases.map((c, i) => {
            const ex = execs[i];
            return (
              <tr
                key={c.id}
                className={i === selected ? "sel" : ""}
                onClick={() => onSelect(i)}
                style={{ cursor: "pointer" }}
              >
                <td>{i + 1}</td>
                {vars.map((v) => (
                  <td key={v}>
                    <input
                      className="num"
                      type="number"
                      value={c.values[v]}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onChange(i, v, Number(e.target.value))
                      }
                    />
                  </td>
                ))}
                <td>{ex?.decisionResults.P1 ? "T" : "F"}</td>
                <td>{ex?.decisionResults.P2 ? "T" : "F"}</td>
                <td style={{ fontSize: 11, color: "#8b98a5" }}>
                  {ex?.path.join("→")}
                </td>
                <td>
                  <button
                    className="del"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(i);
                    }}
                  >
                    删
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ marginTop: 10 }}>
        <button onClick={onAdd}>+ 添加用例</button>
        <span style={{ fontSize: 11, color: "#8b98a5", marginLeft: 8 }}>
          点击某行 → 左侧代码/CFG 高亮该用例的执行
        </span>
      </div>
      <div className="presets">
        {presets.map((p) => (
          <button key={p.key} onClick={() => onLoadPreset(p.key)} title={p.note}>
            {p.name}
          </button>
        ))}
      </div>
      <div className="preset-note">
        当前用例：{cases.map((c) => valuesToText(c.values, vars)).join("  |  ")}
      </div>
    </div>
  );
}
