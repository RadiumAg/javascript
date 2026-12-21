import type { CoverageResult } from "../engine/coverage";

export function TruthTables({ cov }: { cov: CoverageResult }) {
  return (
    <div className="truth">
      <h2>条件取值观察（条件覆盖）</h2>
      <table>
        <thead>
          <tr>
            <th>条件</th>
            <th>取 True</th>
            <th>取 False</th>
          </tr>
        </thead>
        <tbody>
          {cov.condition.items.map((c) => (
            <tr key={c.id}>
              <td style={{ textAlign: "left" }}>{c.label}</td>
              <td className={"cell " + (c.T ? "hit" : "miss")}>{c.T ? "✓" : "✗"}</td>
              <td className={"cell " + (c.F ? "hit" : "miss")}>{c.F ? "✓" : "✗"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 style={{ marginTop: 18 }}>条件组合（条件组合覆盖，按判定分组）</h2>
      <div className="truth-grid">
        {cov.combination.groups.map((g) => (
          <div key={g.nodeId}>
            <div style={{ fontSize: 12, color: "#8b98a5", marginBottom: 4 }}>
              {g.nodeId}: {g.label}
            </div>
            <table>
              <tbody>
                {g.combos.map((combo) => (
                  <tr key={combo.key}>
                    <td style={{ textAlign: "left", fontSize: 11 }}>
                      {combo.key}
                    </td>
                    <td
                      className={"cell " + (combo.hit ? "hit" : "miss")}
                      style={{ width: 44 }}
                    >
                      {combo.hit ? "✓" : "✗"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      <h2 style={{ marginTop: 18 }}>路径（路径覆盖）</h2>
      <table>
        <tbody>
          {cov.path.paths.map((p) => (
            <tr key={p.key}>
              <td style={{ textAlign: "left", fontSize: 11 }}>{p.key}</td>
              <td className={"cell " + (p.hit ? "hit" : "miss")} style={{ width: 44 }}>
                {p.hit ? "✓" : "✗"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
