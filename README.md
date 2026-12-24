# CM Database Builder

Builds and edits databases for Championship Manager 01/02 (3.9.68) and CM 01/02 Bosman Edition, on Windows. Every limit of the game that would stop it is checked before anything is saved.

- **Edit** people, clubs, nations, stadiums, cities, continents, awards, competitions, referees, colours, names, config files and weather. Fields that point to something else are chosen from a list with a search box; every record shows its id. A player opens from the squad of his club.
- **Find** by name or id, with filters (nation, club, division, position, age, ability, contract) and conditions on any field.
- **Many at once**: select people to change, delete or export; copy and paste attributes; fill a club, a division or a whole nation with players and staff.
- **Excel / CSV**: ready import files with explanations, all wrong rows listed together, export of any list.
- **Rename safely** nations, clubs, competitions and awards. The names are collected and one game exe is made at the end, from the original cm0102.exe.
- **Swap League / Nation**: a nation takes the place of another one in the leagues that the game plays, two nations change places, or two divisions change their clubs. The clubs, competitions, awards and the exe change together.
- **Undo, Redo and Restore Backup**: every change makes a backup first.
- English and Greek.

## Swap Nation

14 places can be given: Australia, Belgium, Croatia, Denmark, Finland, Greece, Holland, Northern Ireland, Norway, Poland, Russia, South Korea, Sweden and Turkey. The program says why the others cannot. The calendar, the number of clubs and the rules stay those of the old league, and both nations must be on the same continent.

## Build

`npm ci`, `npm run build`, `npm start`; `npm run dist` (x64), `dist32`, `dist:win7`. Tests: `npm test` (some need `CM_CLEAN_DATA` = a clean 3.9.68 Data folder and `CM_ORIGINAL_EXE` = the original cm0102.exe).

The database and exe code is the shared library cm0102-core (`src/cm0102-core`).

## Credits

- Places of the nations in the exe: Saturn, Footballer, hodgy and Alan_v2 (champman0102 forum).
- Guides on leagues and nations: Bhaalspawn, Dermotron, Nick+Co, Xeno. The ideas of a nation and league swapper: Flex 2 and the JL Collection by John Locke (no code used).
- What the league code reads: CM0102 Rust by Lucas Pacheco and contributors (MIT) and the function map by maxevans60 (CC BY 4.0).

Open source (MIT). © 2026 Executor21
