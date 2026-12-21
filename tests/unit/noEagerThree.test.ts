import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const SRC = path.resolve(__dirname, "../../src");
const HEAVY = /from\s+["'](three|@react-three\/[^"']+|framer-motion)["']|import\(\s*["']@react-three/;
const STATIC_3D = /^\s*import[^;]*from\s+["'](three|@react-three\/[^"']+)["']/m;

function resolveLocal(spec: string): string | null {
  if (!spec.startsWith("@/")) return null;
  const base = path.join(SRC, spec.slice(2));
  for (const c of [base + ".tsx", base + ".ts", path.join(base, "index.tsx"), path.join(base, "index.ts")]) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

// Static (eager) import graph; dynamic import() is intentionally not followed.
function eagerGraph(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const code = fs.readFileSync(entry, "utf8");
  for (const m of code.matchAll(/^\s*import[^;]*?from\s+["']([^"']+)["']/gm)) {
    const f = resolveLocal(m[1]);
    if (f) eagerGraph(f, seen);
  }
  return seen;
}

describe("3D libs are not eagerly bundled", () => {
  for (const page of ["app/page.tsx", "app/inbox/page.tsx"]) {
    it(`${page} has no static three / @react-three import in its eager graph`, () => {
      for (const f of eagerGraph(path.join(SRC, page))) {
        expect(STATIC_3D.test(fs.readFileSync(f, "utf8")), path.relative(SRC, f)).toBe(false);
      }
    });
  }
  it("inbox does not statically import framer-motion", () => {
    expect(HEAVY.test(fs.readFileSync(path.join(SRC, "app/inbox/page.tsx"), "utf8"))).toBe(false);
  });
  it("Hero3DScene is only loaded via next/dynamic ssr:false", () => {
    const a = fs.readFileSync(path.join(SRC, "app/analytics/page.tsx"), "utf8");
    expect(a).toMatch(/dynamic\(\(\) => import\("@\/components\/Hero3DScene"\)/);
    expect(a).toMatch(/ssr:\s*false/);
    expect(a).not.toMatch(/^import[^;]*Hero3DScene/m);
  });
});
