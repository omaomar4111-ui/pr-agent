import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const FORBIDDEN = ["globalStore", "AgentStore"];
const hits = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) {
      const text = readFileSync(p, "utf8");
      for (const w of FORBIDDEN) if (text.includes(w)) hits.push(`${p}: ${w}`);
    }
  }
}
walk("src");
if (hits.length) {
  console.error("Repo hygiene check failed:\n" + hits.join("\n"));
  process.exit(1);
}
console.log("Repo hygiene check passed");
