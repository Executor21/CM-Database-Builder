# CM Database Builder

Builds Championship Manager 01/02 databases (CM0102 3.9.68 and CM 01/02 Bosman Edition) with new nations, clubs, players and staff (all the pages of the official Editor), renames nations, clubs, competitions, awards, colours and continents with a new exe, and checks the game's limits before anything is saved.

Open source, © 2026 Executor21. The code that reads and writes the Data files comes from CM Database Tool; renaming the names the exe looks up uses the "Database names" code of CM Start Year.

Build: `npm ci`, `npm run build`, `npm start`; `npm run dist` (x64), `dist32`, `dist:win7`. Tests: `npm test` (the build tests need CM_CLEAN_DATA = a clean 3.9.68 Data folder, the exe test CM_ORIGINAL_EXE = the original cm0102.exe).
