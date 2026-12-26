// Every place outside staff.dat that holds the number of a stadium, a city or a club. When a row is taken out of a table, the numbers after it move, and
// every place here has to follow. The list is the one of schema/schema.json (a test compares them), so that no place is forgotten.
export type LinkTarget = "stadium" | "city" | "club";
export interface LinkPlace { file: string; size: number; at: number[] }
const p = (file: string, size: number, ...at: number[]): LinkPlace => ({ file, size, at });
export const LINKS: Record<LinkTarget, LinkPlace[]> = {
  stadium: [p("club.dat", 581, 105, 110), p("nat_club.dat", 581, 105, 110), p("nation.dat", 290, 128), p("stadium.dat", 78, 72)],
  city: [p("nation.dat", 290, 122), p("stadium.dat", 78, 56), p("officials.dat", 43, 26)],
  club: [p("club.dat", 581, 179, 183, 187), p("nat_club.dat", 581, 179, 183, 187), p("staff_history.dat", 17, 10), p("club_comp_history.dat", 26, 10, 14, 18, 22), p("nation_comp_history.dat", 26, 10, 14, 18, 22)],
};
/** Gives every link to `target` in one file its new number, in place. Returns how many changed. */
export function moveLinks(b: Buffer, place: LinkPlace, move: (id: number) => number): number {
  let n = 0;
  for (let i = 0; i + place.size <= b.length; i += place.size) for (const o of place.at) { const v = b.readInt32LE(i + o), w = move(v); if (w !== v) { b.writeInt32LE(w, i + o); n++; } }
  return n;
}
