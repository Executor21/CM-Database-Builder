# CM Database Builder

Builds and edits databases for Championship Manager 01/02 (3.9.68) and CM 01/02 Bosman Edition, on Windows. Every limit of the game that would stop it is checked before anything is saved.

- **Home**: "What Do You Want To Do?" shows every job as a card with one line of explanation and a search box, and the five steps from the database to the game, with what is done and what is next. Each tab has its tips, difficult fields have a "?", and the windows show their steps.
- **Create A Game**: five steps from your game to a new one (game and year, leagues, players and data, check and exe, patches) on a draft, with a recommendation in each step, a dry run and a build that is read back before it takes its name.
- **Check And Fix**: every problem of a database with its ways out, one of them recommended. One button does them all, one Undo takes them back.
- **Older games as a whole**: the databases of CM3 98/99, CM 99/00 and CM 00/01 become games of CM 01/02.
- **Copy The Game**: the whole game in a new folder, to change and play without touching the first one.
- **Edit** people, clubs, nations, stadiums, cities, continents, awards, competitions, referees, colours, names, config files and weather. Fields that point to something else are chosen from a list with a search box; every record shows its id. A player opens from the squad of his club.
- **Find** by name or id, with filters (nation, club, division, position, age, ability, contract) and conditions on any field.
- **Many at once**: select people to change, delete or export; copy and paste attributes; fill a club, a division or a whole nation with players and staff.
- **Excel / CSV**: ready import files with explanations, all wrong rows listed together, export of any list. The page Excel and its More Options take every kind of data: people, clubs, nations, competitions, referees, cities, stadiums, winners, awards and careers.
- **Import History**: hundreds of winners and top scorers that come with the program, or winners, second and third places and awards from Excel or CSV, up to the year in which the game starts. The last holders stay right.
- **Move Dates**: the years of competitions, awards, births, contracts and careers, for the whole database, a nation, a club or one competition.
- **Rename safely** nations, clubs, competitions and awards. The names are collected and one game exe is made at the end, from the original cm0102.exe.
- **Swap League / Nation**: a nation takes the place of another one in the leagues that the game plays, two nations change places, or two divisions change their clubs. The clubs, competitions, awards and the exe change together.
- **Old Nations**: Soviet Union, West Germany, East Germany, Czechoslovakia, Yugoslavia and Zaire with one click, with their clubs, people, titles, competitions and league.
- **League Sizes**: the real numbers of clubs of any season from 1965-66 to 2000-01 in 15 nations, or your own numbers in 17, with the clubs moved, the dates, the cups and the exe.
- **Promotion And Relegation**: other numbers of clubs up and down in 20 nations, or no play-offs.
- **Points For A Win**: two or three points, for each of 69 leagues of any database.
- **Cups**: how each round of 51 cups is played, prize money, draw, number of clubs, small cups left out.
- **Cups of the time**: the Cup Winners' Cup until 1998-99 with the old Champions Cup and UEFA Cup, the Supercopa, the Copa CONMEBOL, Mercosur and Merconorte from 1998, in games that start before the summer of 1999 (South America: up to 1999). The names of the international competitions change with the years.
- **CM Players And Staff Pool**: every player and coach of all databases once, with his whole career, in one separate file. Search, add, correct, import from Excel; the Time Machine takes the people of a season from it
- **Time Machine**: the whole database goes back to one of 36 seasons, every one from 1965-66 to 2000-01: nations, clubs with their old names in their divisions, leagues, awards, winners, European cups, dates and the exe with its start year. The program shows which nations have their clubs of the season: up to 1992-93 also those that are gone, such as West Germany, the Soviet Union, Yugoslavia and Czechoslovakia.
- **Clubs Without A Nation**: old clubs that stand only in the lists of winners get their nation back and play again.
- **Undo, Redo and Restore Backup**: every change makes a backup first.
- English and Greek, light and dark theme (View menu).

## Swap Nation

21 nations can give their place: Australia, Belgium, Croatia, Denmark, Finland, France, Germany, Greece, Holland, Italy, Japan, Northern Ireland, Norway, Poland, Portugal, Russia, Scotland, South Korea, Spain, Sweden and Turkey. The program says why the others cannot.

- Choose two nations. When both have a league they change places; when one has none, it takes the place of the other. The lists have only what can really be swapped.
- A nation that gave its place can take another one with the next swap, as many times as you like. One game exe at the end has everything.
- The calendar, the number of clubs and the rules stay those of the old league.
- European cups take only clubs of European nations, also when a nation of another continent plays in a European league system. The cups of Asia and Oceania take the winners from the place that Japan, South Korea or Australia has now.

## League Sizes

For each nation: as in the game, a season, or My Own Numbers. Impossible numbers cannot be reached.

| Nation | Own numbers of clubs |
|---|---|
| England | four divisions of 20 to 24, 92 together; Conference 20 to 24 |
| Italy | Serie A 14 to 20 |
| Germany | 16 to 20, 14 to 24 |
| Spain | 10 to 22, 18 to 22 |
| France | 18 to 20, 18 to 22 |
| Holland | 14 to 20, 14 to 22 |
| Belgium | 14 to 20, 14 to 20 |
| Portugal | 10 to 24, 10 to 24 |
| Greece | 10 to 24, 10 to 24, at most 44 together |
| Turkey | 14 to 20, 16 to 20 |
| Russia | 14 to 20, 16 to 24, at least 34 together |
| Croatia | 12 to 18, two groups of 14 to 18, at least 48 together |
| Scotland | First to Third 8 to 14, 30 to 38 together |
| Northern Ireland | 8 to 16, 8 to 16, 20 to 32 together |
| Sweden | 10 to 18 |
| Denmark | 8 to 16, 12 to 18, 12 to 18 |
| Japan | J2 12 to 22 |

The numbers were checked for the seasons 1950 to 2060 (number of rounds, days between them, no write past a memory block), and low, high and odd numbers of every nation were played for two seasons with the code of the game.

## Promotion And Relegation, Cups

The rules of leagues and cups are in the game exe, not in the database. Both windows write them there with Make Game Exe, and no database file changes. Start a new game with the new exe. A game that was saved with another exe goes on only with that one: the save holds the old numbers, and the game stops at the end of the season when they do not fit (Italy, "league 5596").

- Promotion: sets of numbers per nation, each played for three seasons with a look at which clubs moved and from which places. Single numbers cannot be set, because divisions, play-offs and cups count with each other.
- Cups: every round is checked for the seasons 1950 to 2060, so that there is time for a replay or a second game before the next round. Prize money is changed for all rounds of a cup or none: the game pays shares of a fund otherwise. "≈" marks the average of such shares.
- CM Patch Manager has three patches that change the same places: relegation of Japan's second, Northern Ireland's first and Scotland's third division (also inside Tapani's patch). Use one or the other.

## Time Machine

Game World > Time Machine, on the original database. Choose the season, look at what changes, make the change, then Make Game Exe and a new game with that exe. The data of a season stand in one file (`src/core/seasons/<year>.json`), so that other seasons can follow. What is an estimate stands in the notes of the season, and the program shows them before the change. A season can bring its own division sizes (`extraSizes`): 1977-78 has 20 clubs in the Soviet First League and 18 in both groups of the Yugoslav Second League. 1984-85 has 22 in England's first and second division, 16 and 20 in Greece, 18 and 22 in the Soviet Union and 18 in both second leagues of Yugoslavia, and it is the first with the third level of Italy (Serie C1, two groups of 18).

Nine nations came with 4.0 (`era` and `places` of the season file). Czechoslovakia takes the place of Northern Ireland in the exe, East Germany that of Denmark, Hungary that of Turkey, because the game has 27 places for leagues and these fit best. The other six play in their own. All have the sizes, rounds, places and two points for a win of that time, and their clubs of that season with the names they had. The two (or five) parallel groups of the old second leagues become one or two national divisions, because the game cannot play them side by side: the strongest clubs of the last season fill them. Scotland has 10, 14 and 14 clubs with the Scottish Cup and League Cup made for them, no Challenge Cup, and ten clubs of the Highland League where the Third Division was: nobody goes up from there or down to it. Poland stays as in 2001: its league is built on fixed groups.

All seasons were played with the code of the game. The nine nations of 4.0 were played in all three seasons for a full season and the start of the next. 1984-85: England alone for five seasons, with the World Cup of 1986 and the European Championship of 1988, England with its Alliance Premier League for two, the Soviet Union and Yugoslavia for two and a half, and all six nations together for two. 1980-81: England alone for four seasons, with the World Cup of 1982, and all six nations together. 1977-78: England alone for five seasons, with the World Cups of 1978 and 1982 and the European Championship of 1980, England with its Non-League division for two, the Soviet Union and Yugoslavia for two and a half, and all six nations together for two. Every league had the right clubs, promotion and relegation.

1970-71 came with 4.1. It is the first season whose leagues are smaller than the game's own in Belgium, Holland, Portugal, Spain and Hungary, and larger in Scotland (18, 20, 16 and 10 clubs), so their sizes, rounds, cups and places are all in its `era`. The first qualifiers are those of 1972 for the World Cup of 1974.

For 1977-78 three things of the game had to change, and the season file has them: the game reads no fixtures of a season before 1980, it fills a World Cup without qualifiers with the first nations of the alphabet, and the qualifiers of Europe and South America wait for 2004.

Real players (`src/core/realplayers.ts`): the user shows a folder with old databases for CM 01/02. Clubs are matched by the careers that two databases share (same person, season, games and goals), then by name. The squad of a season comes from the database of that season, from the careers, or, as an estimate, from the last database before. People whose year of birth was only moved (many in CM 89-90) are left out. No data of these databases is in the program.

The code of the cups of the time is our own C and assembler (`tools/cwc`, `tools/southam`, `tools/cupnames`, `tools/emptyrows`; each `build.py` makes the data file in `src/core`). It goes into the added part of the game exe; no database file holds it.

## CM Players And Staff Pool

Game World > CM Players And Staff Pool. The pool is one file (`.cmpool`), a separate download, never inside the exe. The page reads it only while it is open and draws only the rows on the screen. The user's changes go to `<pool> - My Changes.json` next to it, so a newer pool keeps them (`src/core/pool.ts`).

- One person is one entry: the same name and date of birth is the same man, the same name alone is asked. Two people can be joined and separated again, and one can be made two. Undo and Redo go through all changes.
- The job stands in every line of a career, so the same man is a player in 1975 and a manager in 1990.
- A season that no source knows, between two that are known, is an estimate: the same club when it is the same before and after, else the earlier club for the first half and the later one after it (`src/core/poolseason.ts`). More than 8 seasons without a club are no estimate: such careers are listed as maybe two people.
- Potential is one number for the whole life, that of the database nearest to his best years and never below his best ability. The ability of a season comes from the databases around it, moved by age with a curve that was measured on people who are in two databases (`src/core/poolplayers.ts`, `shape` in `src/core/realplayers.ts`).

## Build

`npm ci`, `npm run build`, `npm start`; `npm run dist` (x64), `dist32`, `dist:win7`. Tests: `npm test` (some need `CM_CLEAN_DATA` = a clean 3.9.68 Data folder and `CM_ORIGINAL_EXE` = the original cm0102.exe, `CM_POOL` = the pool file).

The database and exe code is the shared library cm0102-core (`src/cm0102-core`).

## Credits

- Places of the nations in the exe: Saturn, Footballer, hodgy and Alan_v2 (champman0102 forum).
- Guides on leagues and nations: Bhaalspawn, Dermotron, Nick+Co, Xeno. The ideas of a nation and league swapper: Flex 2 and the JL Collection by John Locke (no code used).
- League sizes: Cam F, bruebous and Saturn (champman0102 forum) showed that they can be changed. Causes of faults in the cups: maxevans60 (CM 01/02 Bosman Edition). The code, the tables and the dates are our own.
- Promotion, relegation and cups: the function map and the source of CM 01/02 Bosman Edition by maxevans60 showed what the league and cup code reads. The loop, the tables and the numbers are our own.
- Old databases that the Time Machine can read: Cam F, bruebous, guidocimm, Simon Treanor (CM 89-90) and the other makers of the champman0102 forum. The squads are their work.
- The pool: the databases of CM 98-99, 99-00, 00-01 and 01-02 by Sports Interactive; the old seasons by the makers named above and davdav; the updates of the CM 01/02 Update Team, Saturn, Sawczuk Update, maxevans60 and others. The makers of CM 91-92 to 00-01 are not known: many hands, their names were lost in time. Who finds his work here can tell us: his name comes in, or his data go out.
- Careers in the pool: English Wikipedia and its contributors (CC BY-SA 4.0), Wikidata (CC0) and RSSSF (rsssf.org), its authors are named in the file of the pool. The pool is not under the MIT licence of this program: its sources and terms are in the file "Sources And Terms" next to it.
- Clubs, tables and winners of 1970, 1977, 1980 and 1984: Wikipedia (English, German, Czech, Slovak, Dutch and Portuguese) and its contributors (CC BY-SA 4.0). Second leagues of Yugoslavia 1970-71, 1977-78 and 1984-85, Greece, Soviet Union 1970 and 1984, East Germany and European cups 1970-71: RSSSF (rsssf.org), Rec.Sport.Soccer Statistics Foundation. National teams: martj42/international_results (CC0).
- Seasons 1965-66 to 1979-80 (without 1970-71 and 1977-78): league tables, European cups and winners from RSSSF (rsssf.org) and Wikipedia and its contributors (CC BY-SA 4.0). Capacities and gates of clubs that the game does not have are estimates.
- Winners up to 2001 and top scorers of Import History: Wikipedia and its contributors (CC BY-SA 4.0) and RSSSF.
- Seasons 1981-82 to 1983-84, 1985-86 to 2000-01: league tables, winners and European cups from Wikipedia and its contributors (CC BY-SA 4.0) and RSSSF (rsssf.org); divisions below them from the old season databases of the champman0102 community and the databases of Championship Manager 3 (Sports Interactive).
- What the league code reads: CM0102 Rust by Lucas Pacheco and contributors (MIT) and the function map by maxevans60 (CC BY 4.0).

Open source (MIT). © 2026 Executor21

Parts of others keep their own licence: see [NOTICE.md](NOTICE.md).
