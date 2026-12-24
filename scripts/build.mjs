import { build } from "esbuild";
import fs from "fs";

const W7 = process.argv.includes("win7"); // Windows 7/8 build: Electron 22 = Node 16, Chromium 108
const what = process.argv[2] || "all";
const tests = fs.existsSync("test") ? fs.readdirSync("test").filter(f => f.endsWith(".test.ts")).map(f => "test/" + f) : [];
if (what === "all" || what === "test") {
  fs.rmSync("dist-test", { recursive: true, force: true });
  await build({ entryPoints: tests, outdir: "dist-test", bundle: true, platform: "node", format: "cjs", target: "node22",
    external: ["exceljs", "electron"], logLevel: "warning" });
}
if (what === "all" || what === "app") {
  fs.rmSync("dist", { recursive: true, force: true });
  await build({ entryPoints: ["src/main/main.ts"], outfile: "dist/main/main.js", bundle: true, platform: "node", format: "cjs",
    target: W7 ? "node16" : "node20", external: ["electron"], logLevel: "warning" });
  await build({ entryPoints: ["src/main/worker.ts"], outfile: "dist/main/worker.js", bundle: true, platform: "node", format: "cjs",
    target: W7 ? "node16" : "node20", logLevel: "warning" });
  await build({ entryPoints: ["src/main/preload.ts"], outfile: "dist/main/preload.js", bundle: true, platform: "node", format: "cjs",
    target: W7 ? "node16" : "node20", external: ["electron"], logLevel: "warning" });
  fs.mkdirSync("dist/renderer", { recursive: true });
  for (const f of ["ed.html", "ed.css", "ed.js", "ed2.js", "ed3.js"]) fs.copyFileSync("src/renderer/" + f, "dist/renderer/" + f);
  fs.copyFileSync("src/renderer/icon.png", "dist/renderer/icon.png");
}
