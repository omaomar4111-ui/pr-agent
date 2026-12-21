import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN = ["globalStore", "AgentStore"];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

describe("repo hygiene", () => {
  it("has no in-memory demo store under src/", () => {
    const hits = walk("src").filter((f) => FORBIDDEN.some((w) => readFileSync(f, "utf8").includes(w)));
    expect(hits).toEqual([]);
  });
});
