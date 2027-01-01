import { build } from "esbuild";
import fs from "fs";

const W7 = process.argv.includes("win7"); // Windows 7/8 build: Electron 22 = Node 16, Chromium 108
const what = process.argv[2] || "all";
const node = { bundle: true, platform: "node", format: "cjs", logLevel: "warning" };
if (what === "all" || what === "test") {
  const tests = fs.existsSync("test") ? fs.readdirSync("test").filter(f => f.endsWith(".test.ts")).map(f => "test/" + f) : [];
  fs.rmSync("dist-test", { recursive: true, force: true });
  await build({ ...node, entryPoints: tests, outdir: "dist-test", target: "node22", external: ["exceljs", "electron"] });
  // the pages of the tools run from src in the tests, and Patches needs this one as JavaScript (not in git)
  await build({ ...node, entryPoints: ["src/cm0102-core/db/sizes.ts"], outfile: "src/cm0102-core/db/sizes.js", target: "node22" });
}
if (what === "all" || what === "app") {
  fs.rmSync("dist", { recursive: true, force: true });
  const target = W7 ? "node16" : "node20";
  await Promise.all([
    build({ ...node, entryPoints: ["src/main/main.ts"], outfile: "dist/main/main.js", target, external: ["electron"] }),
    build({ ...node, entryPoints: ["src/main/worker.ts"], outfile: "dist/main/worker.js", target }),
    build({ ...node, entryPoints: ["src/main/preload.ts"], outfile: "dist/main/preload.js", target, external: ["electron"] }),
  ]);
  const copy = (from, to) => fs.cpSync(from, to, { recursive: true });
  copy("src/renderer", "dist/renderer");
  // the code for the exe runs as it is
  copy("src/cm0102-core/exe", "dist/cm0102-core/exe"); copy("src/exe", "dist/exe");
  // the reading of an exe takes the numbers of clubs out of it with the code that writes them
  await build({ ...node, entryPoints: ["src/cm0102-core/db/sizes.ts"], outfile: "dist/cm0102-core/db/sizes.js", target });
}
