import { CMError } from "./binary";

// The text of the game files is Windows-1252, one byte per character (CM 01/02 Bosman Edition schema.json
// "text_encoding", and every name of the 53 databases tested: 0x8A Š, 0x9A š, 0x8E Ž, 0x9E ž, 0x92 ’ ...).
// Up to 3.0.13 the tool read 17 bytes as Czech letters (0xBC Č, 0xB3 Ř, 0xA0 č, 0x8A ʥ ...); no database uses them that
// way (0xB3 is "Pawe³", 0xA0 a no-break space), so names showed wrong letters. The five bytes Windows-1252 leaves
// undefined (0x81, 0x8D, 0x8F, 0x90, 0x9D) stay themselves, so every byte reads to one character and back to itself.
const W1252_HIGH = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
];
/** [game byte, unicode code point] for the bytes 0x80-0x9F, where Windows-1252 differs from Latin-1 */
export const W1252_MAP: [number, number][] = W1252_HIGH.map((u, i) => [0x80 + i, u] as [number, number]).filter(([b, u]) => b !== u);
const BYTE_TO_UNI = new Map<number, number>(W1252_MAP);
const UNI_TO_BYTE = new Map<number, number>(W1252_MAP.map(([b, u]) => [u, b]));

/** true when the game can display this code point */
export function canEncodeCp(cp: number): boolean { return UNI_TO_BYTE.has(cp) || (cp <= 0xff && !BYTE_TO_UNI.has(cp)); }

export function decodeText(buf: Buffer, off: number, n: number): string {
  let out = "";
  for (let i = off; i < off + n && i < buf.length; i++) {
    const b = buf[i];
    if (b === 0) break;
    out += String.fromCharCode(BYTE_TO_UNI.get(b) ?? b);
  }
  return out;
}

/** Encodes to exactly n bytes, zero padded. The text must be shorter than n. */
export function encodeText(s: string, n: number): Buffer {
  const out = Buffer.alloc(n);
  const chars = Array.from(s);
  if (chars.length >= n) throw new CMError(`text too long (max ${n - 1} characters): "${s}"`);
  let k = 0;
  for (const ch of chars) {
    const cp = ch.codePointAt(0)!;
    if (!canEncodeCp(cp)) throw new CMError(`text "${s}" contains characters the game cannot display ("${ch}")`);
    const b = UNI_TO_BYTE.get(cp) ?? cp;
    out[k++] = b;
  }
  return out;
}
