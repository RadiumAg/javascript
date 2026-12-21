import { describe, expect, it } from "vitest";
import { program } from "../src/engine/program";
import { allPaths, computeCoverage } from "../src/engine/coverage";
import type { Case } from "../src/engine/types";

const mk = (id: string, a: number, b: number, x: number): Case => ({
  id,
  values: { a, b, x },
});

const two: Case[] = [mk("a", 2, 0, 4), mk("b", 1, 1, 0)];
const combo4: Case[] = [
  mk("a", 2, 0, 4),
  mk("b", 2, 1, 1),
  mk("c", 1, 0, 2),
  mk("d", 1, 1, 0),
];
const path4: Case[] = [
  mk("a", 2, 0, 4),
  mk("b", 3, 0, 1),
  mk("c", 1, 0, 2),
  mk("d", 1, 1, 0),
];

describe("graph", () => {
  it("has exactly 4 simple paths", () => {
    expect(allPaths(program).length).toBe(4);
  });
});

describe("two-case preset", () => {
  const { cov } = computeCoverage(program, two);
  it("stmt/decision/condition = 100%", () => {
    expect(cov.stmt.pct).toBe(100);
    expect(cov.decision.pct).toBe(100);
    expect(cov.condition.pct).toBe(100);
  });
  it("combination/path = 50%", () => {
    expect(cov.combination.pct).toBe(50);
    expect(cov.path.pct).toBe(50);
  });
});

describe("combo4 preset", () => {
  const { cov } = computeCoverage(program, combo4);
  it("combination = 100%", () => {
    expect(cov.combination.pct).toBe(100);
  });
  it("path < 100%", () => {
    expect(cov.path.pct).toBeLessThan(100);
  });
});

describe("path4 preset", () => {
  const { cov } = computeCoverage(program, path4);
  it("path = 100%", () => {
    expect(cov.path.pct).toBe(100);
  });
  it("combination < 100%", () => {
    expect(cov.combination.pct).toBeLessThan(100);
  });
});
