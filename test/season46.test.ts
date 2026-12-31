// 4.6: the season that a database is really of. CM_DATA: Data of CM 01-02 with cm0102.exe beside it. CM_OLD_DATABASES: the folder "Databases/Old Patches" of Databases.7z, the others lie beside it
import test from "node:test"; import assert from "node:assert/strict"; import * as fs from "fs"; import * as os from "os"; import * as path from "path";
import * as api from "../src/core/api"; import { worldCupShift } from "../src/core/draft"; import { Database } from "../src/cm0102-core/db/database"; import * as S from "../src/cm0102-core/db/schema";
const DATA = process.env.CM_DATA ?? "", DB = process.env.CM_OLD_DATABASES ? path.dirname(process.env.CM_OLD_DATABASES) : "", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nxs-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
/** what the name of the folder says: spring = the season that began the year before */
const REAL: { [folder: string]: number } = { "Nick's 2020-2026/November 2020 Data Update": 2020, "Nick's 2020-2026/April 2021 Data Update": 2020, "Nick's 2020-2026/October 2021 Data Update": 2021, "Nick's 2020-2026/April 2022 Data Update": 2021, "Nick's 2020-2026/October 2022 Data Update": 2022, "Nick's 2020-2026/April 2023 Data Update": 2022, "Nick's 2020-2026/October 2023 Data Update": 2023, "Nick's 2020-2026/April 2024 Data Update": 2023, "Nick's 2020-2026/October 2024 Data Update": 2024, "Nick's 2020-2026/December 2025 Data Update": 2025, "Nick's 2020-2026/May 2026 Data Update": 2025, "Nick's 2020-2026/October 2026 Data Update": 2026,
  "Tapani 2000-2016/September 2008 Data Update (2008T)": 2008, "Tapani 2000-2016/September 2012 Data Update (2012T)": 2012, "Tapani 2000-2016/October 2016 Data Update (2016T)": 2016, "Tapani 2000-2016/October 2004 Data Update (2004T)": 0 };
["April 2016", "October 2016", "April 2017", "October 2017", "March 2018", "October 2018", "March 2019", "October 2019", "March 2020"].forEach((m, i) => { REAL[`Saturn 2016-2020/Saturn Patch (v${i + 1}) with patched ${m} database/Data`] = [2015, 2016, 2016, 2017, 2017, 2018, 2018, 2019, 2019][i]; });
test("the season of the 25 updates; the one of October 2004 cannot be told, and that is said", { skip: !DB }, () => {
  for (const [f, y] of Object.entries(REAL)) { const s = api.nxSeasonOf(path.join(DB, f)); assert.equal(s.real, y, f); assert.equal(s.unknown, !y, f); }
});
test("nothing is recommended for the original database and for old seasons", { skip: !DATA || !DB }, () => {
  assert.deepEqual([api.nxSeasonOf(DATA).real, api.nxSeasonOf(DATA).unknown], [0, false]);
  for (const f of fs.readdirSync(process.env.CM_OLD_DATABASES!)) { const d = path.join(process.env.CM_OLD_DATABASES!, f, "Data"); if (fs.existsSync(d)) assert.equal(api.nxSourceCheck(d, DATA).season?.real ?? 0, 0, f); }
});
const look = (d: string) => { const db = new Database(d), n: { [k: string]: number } = {}; let born = 0, end = 0, k = 0; for (let s = 0; s < db.nStaff; s++) { const o = s * db.L.size, y = db.sbuf.readInt16LE(o + S.S_DOB + 2), e = db.sbuf.readInt16LE(o + S.S_EXPIRY + 2); if (y > 1900) { born += y; k++; } if (e > 1950) end = Math.max(end, e); }
  for (const f of ["club_comp_history.dat", "staff_history.dat", "nation_comp_history.dat"]) { const b = fs.readFileSync(path.join(d, f)), size = f[0] === "s" ? 17 : 26; let m = 0; for (let o = 0; o + size <= b.length; o += size) m = Math.max(m, b.readInt16LE(o + 8)); n[f] = m; } return { born: Math.round(born / k * 100) / 100, end, ...n } as any; };
for (const [f, y] of [["Saturn 2016-2020/Saturn Patch (v8) with patched October 2019 database/Data", 2019], ["Tapani 2000-2016/September 2012 Data Update (2012T)", 2012]] as [string, number][])
  test(`${y}: the dates go to the real season, back to 2001, and the user can stay in 2001`, { skip: !DATA || !DB }, () => {
    const d = api.nxDraftNew(path.join(tmp, String(y)), { game: path.dirname(DATA), source: path.join(DB, f) }).dir, a = look(d); assert.equal(api.nxYearInfo(d).year, 2001); assert.equal(api.nxSeason(d).real, y);
    api.nxSeasonStay(d, true); assert.equal(api.nxSeason(d).stay, true); api.nxSeasonStay(d, false);
    api.nxSetYear(d, { year: y, move: true }); const b = look(d); assert.equal(api.nxYearInfo(d).year, y); assert.equal(api.nxSeason(d).real, y); assert.equal(api.nxSeasonOf(d).real, 0, "the dates are the real ones now");
    assert.ok(Math.abs(b.born - a.born - (y - 2001)) < 0.02); assert.equal(b["staff_history.dat"], a["staff_history.dat"] + y - 2001); assert.ok(b.end <= y + 22, String(b.end)); assert.equal(worldCupShift(d, 0), 0, "World Cups in their real years");
    api.nxSetYear(d, { year: 2001, move: true }); const c = look(d); assert.equal(c.born, a.born); for (const k of ["club_comp_history.dat", "staff_history.dat", "nation_comp_history.dat"]) assert.equal(c[k], a[k], k); assert.equal(api.nxYearInfo(d).year, 2001);
  });
