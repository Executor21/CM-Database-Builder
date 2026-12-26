# CM Database Builder

Builds and edits databases for Championship Manager 01/02 (3.9.68) and CM 01/02 Bosman Edition, on Windows. Every limit of the game that would stop it is checked before anything is saved.

- **Edit** people, clubs, nations, stadiums, cities, continents, awards, competitions, referees, colours, names, config files and weather. Fields that point to something else are chosen from a list with a search box; every record shows its id. A player opens from the squad of his club.
- **Find** by name or id, with filters (nation, club, division, position, age, ability, contract) and conditions on any field.
- **Many at once**: select people to change, delete or export; copy and paste attributes; fill a club, a division or a whole nation with players and staff.
- **Excel / CSV**: ready import files with explanations, all wrong rows listed together, export of any list.
- **Import History**: winners, second and third places and awards from Excel or CSV, up to the year in which the game starts. The last holders stay right.
- **Move Dates**: the years of competitions, awards, births, contracts and careers, for the whole database, a nation, a club or one competition.
- **Rename safely** nations, clubs, competitions and awards. The names are collected and one game exe is made at the end, from the original cm0102.exe.
- **Swap League / Nation**: a nation takes the place of another one in the leagues that the game plays, two nations change places, or two divisions change their clubs. The clubs, competitions, awards and the exe change together.
- **Old Nations**: Soviet Union, West Germany, East Germany, Czechoslovakia, Yugoslavia and Zaire with one click, with their clubs, people, titles, competitions and league.
- **League Sizes**: England, Greece, Italy, Russia (Soviet Union) and Croatia (Yugoslavia) with the numbers of clubs of 1980-81, with the clubs moved, the dates, the cups and the exe.
- **Time Machine**: the whole database goes back to season 1980-81: nations, clubs with their old names in their divisions, leagues, awards, winners, European cups, dates and the exe with its start year, for England, Greece, Italy, West Germany, the Soviet Union and Yugoslavia.
- **Clubs Without A Nation**: old clubs that stand only in the lists of winners get their nation back and play again.
- **Undo, Redo and Restore Backup**: every change makes a backup first.
- English and Greek.

## Swap Nation

21 nations can give their place: Australia, Belgium, Croatia, Denmark, Finland, France, Germany, Greece, Holland, Italy, Japan, Northern Ireland, Norway, Poland, Portugal, Russia, Scotland, South Korea, Spain, Sweden and Turkey. The program says why the others cannot.

- Choose two nations. When both have a league they change places; when one has none, it takes the place of the other. The lists have only what can really be swapped.
- A nation that gave its place can take another one with the next swap, as many times as you like. One game exe at the end has everything.
- The calendar, the number of clubs and the rules stay those of the old league.
- European cups take only clubs of European nations, also when a nation of another continent plays in a European league system. The cups of Asia and Oceania take the winners from the place that Japan, South Korea or Australia has now.

## League Sizes

| Nation | Sizes of 1980-81 | In the game |
|---|---|---|
| England | Premier 22, First 22, Conference 20 | 20, 24, 22 |
| Greece | A 18, B 20 | 14, 14 |
| Italy | Serie A 16 | 18 |
| Russia | Premier 18, First 24 | 16, 18 |
| Croatia | First 18 | 16 |

Each size was checked for the seasons 1950 to 2060 (number of rounds, no two rounds on one day, no write past a memory block) and played for several seasons with the code of the game. Other sizes are not offered.

## Time Machine

Tools > Time Machine, on the original database. Choose the season, look at what changes, make the change, then Make Game Exe and a new game with that exe. The data of a season stand in one file (`src/core/seasons/1980.json`), so that other seasons can follow without new code.

It was played with the code of the game (not on Windows): England alone for four seasons, with the World Cup of 1982, and all six nations together, with the right clubs, promotion and relegation in every league.

## Build

`npm ci`, `npm run build`, `npm start`; `npm run dist` (x64), `dist32`, `dist:win7`. Tests: `npm test` (some need `CM_CLEAN_DATA` = a clean 3.9.68 Data folder and `CM_ORIGINAL_EXE` = the original cm0102.exe).

The database and exe code is the shared library cm0102-core (`src/cm0102-core`).

## Credits

- Places of the nations in the exe: Saturn, Footballer, hodgy and Alan_v2 (champman0102 forum).
- Guides on leagues and nations: Bhaalspawn, Dermotron, Nick+Co, Xeno. The ideas of a nation and league swapper: Flex 2 and the JL Collection by John Locke (no code used).
- League sizes: Cam F, bruebous and Saturn (champman0102 forum) showed that they can be changed. Causes of faults in the cups: maxevans60 (CM 01/02 Bosman Edition). The code, the tables and the dates are our own.
- Clubs, tables and winners of 1980: English Wikipedia and its contributors (CC BY-SA 4.0). National teams: martj42/international_results (CC0).
- What the league code reads: CM0102 Rust by Lucas Pacheco and contributors (MIT) and the function map by maxevans60 (CC BY 4.0).

Open source (MIT). © 2026 Executor21
