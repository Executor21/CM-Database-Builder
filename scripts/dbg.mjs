import { build } from "esbuild";
await build({ entryPoints: ["scripts/dbg_entry.ts"], outfile: "/tmp/dbg/run.cjs", bundle: true, platform: "node", format: "cjs", external: ["exceljs"], logLevel: "warning" });
