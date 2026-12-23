import { importFile } from "../src/core/api";
(async () => {
  const r = await importFile("/tmp/dbg/a", "players", "/tmp/dbg/new.csv", { allowCreate: true, matchByName: false, deriveFromValue: false }, true);
  console.log(r.applied, r.errors, r.newIds);
})();
