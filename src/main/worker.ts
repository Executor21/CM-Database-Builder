import { parentPort, workerData } from "worker_threads";
import * as fs from "fs";
import * as api from "../core/api";

async function run(fn: string, args: unknown[], label: string): Promise<void> {
  try {
    const f = (api as any)[fn];
    if (typeof f !== "function") throw new Error("unknown function " + fn);
    // Cancel: the work stops at its next report. A write that is not finished goes back to how the database was (logged, or the function itself); while files are being written nothing stops it
    const stop = (workerData as any).stop ? new Int32Array((workerData as any).stop) : null;
    api.setProgressSink(p => { parentPort!.postMessage({ progress: p }); if (stop && p.stage !== "save" && Atomics.load(stop, 0) === 1) { Atomics.store(stop, 0, 2); api.setProgressSink(q => parentPort!.postMessage({ progress: q })); throw new Error("CANCELLED"); } });
    // the worker writes its trace lines to the log itself: they reach the file even when the window's process is busy
    const logPath: string = (workerData as any).logPath || "";
    api.setTraceSink(m => {
      if (!logPath) return;
      const d = new Date(), z = (n: number, w = 2) => String(n).padStart(w, "0");
      try { fs.appendFileSync(logPath, `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}.${z(d.getMilliseconds(), 3)}   [worker] ${m}\r\n`); } catch { /* ignore */ }
    });
    const dir = typeof args[0] === "string" ? args[0] : "";
    if (!/^pool/.test(fn)) api.useNames(dir);   // the checks know the renamed records by the names that the original exe looks for
    const writes = fn in api.WRITERS && !(/^(import(File|People|World)|nxBring)$/.test(fn) && args[4] !== true);
    const result = writes ? await api.logged(dir, fn, label, args, () => f(...args)) : await f(...args);
    parentPort!.postMessage({ ok: true, result });
  } catch (e: any) {
    parentPort!.postMessage({ ok: false, error: String(e?.message ?? e), kind: e?.name ?? "Error" });
  }
}

// one request after the other; a worker that is not kept is ended by the window's process after its answer
let queue: Promise<void> = Promise.resolve();
parentPort!.on("message", (m: any) => { if (m && m.fn) queue = queue.then(() => run(m.fn, m.args, m.label ?? "")); });
