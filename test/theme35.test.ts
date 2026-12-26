// 3.5: Dark Theme. Every colour name of the light theme has a dark value, texts can be read, no colour is written past the names.
import { test } from "node:test";
import assert from "node:assert";
import * as fs from "fs";

const css = fs.readFileSync("src/renderer/app.css", "utf8");
const names = (sel: string) => Object.fromEntries([...css.slice(css.indexOf(sel) + sel.length).split("}")[0].matchAll(/--(\w+):(#[0-9a-f]+)/g)].map(m => [m[1], m[2]]));
const light = names(":root{"), dark = names("html[data-theme=dark]{");
const lum = (c: string) => { const x = c.length === 4 ? [...c.slice(1)].map(d => d + d) : c.slice(1).match(/../g)!; const [r, g, b] = x.map(v => { const n = parseInt(v, 16) / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("3.5: each colour has a value in both themes", () => {
  assert.deepEqual(Object.keys(dark).sort(), Object.keys(light).sort());
  for (const m of css.matchAll(/var\(--(\w+)\)/g)) assert.ok(m[1] === "r" || dark[m[1]], "no colour called " + m[1]);
});

test("3.5: texts can be read in the dark", () => {
  const pairs = [["ink", "bg"], ["ink", "card"], ["ink", "field"], ["ink", "btn"], ["ink", "pale"], ["ink", "hover"], ["ink", "badfield"], ["ink", "chgfield"], ["ink", "markbg"], ["dim", "bg"], ["dim", "card"], ["dim", "pale"], ["dim", "rowhover"], ["dim", "btn"],
    ["text2", "th"], ["text2", "tipsbg"], ["text2", "num"], ["link", "bg"], ["link", "card"], ["heading", "card"], ["heading", "bg"], ["bad", "bg"], ["bad", "warnbg"], ["bad", "stopbg"], ["good", "card"], ["good", "bg"], ["good", "goodbg"], ["warn", "warnbg"], ["warn", "warntag"], ["warn", "markbg"], ["infoink", "infobg"], ["infoink", "qbg"]];
  for (const [t, b] of pairs) assert.ok(contrast(dark[t], dark[b]) >= 4.5, `${t} on ${b}: ${contrast(dark[t], dark[b]).toFixed(1)}`);
  for (const b of ["blue", "badfill", "tip"]) assert.ok(contrast("#ffffff", dark[b]) >= 4.5, "white on " + b);
});
