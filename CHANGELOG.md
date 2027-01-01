# Changelog

## 4.7
The leagues of any season or with your own numbers of clubs, and the European and South American cups of the time.

**League Sizes: the real sizes of any season, or your own.** For each nation you choose as in the game, a season, or your own numbers. Until now six nations had those of the early 1980s.
- **Every season from 1965-66 to 2000-01**, for 15 nations, with the real numbers of clubs. One list at the top gives the same season to all nations at once. Where a season has no numbers that the game can play, the nation keeps those of the game and says why.
- **My Own Numbers in 17 nations:** England with the Conference, Italy, Germany, Spain, France, Holland, Belgium, Portugal, Greece, Turkey, Russia, Croatia, Scotland, Northern Ireland, Sweden, Denmark and Japan. Odd numbers are fine: one club rests in every round.
- The cups of a nation follow the new numbers. When its cups need a fixed number of clubs together, another division follows by itself. In Denmark, Northern Ireland, Scotland, Japan and Croatia the window says how many times the clubs meet.
- The best clubs go up and the weakest go down, no more than needed. You see the clubs before anything is written, and Undo brings them back.

**European cups of the time, in games that start before the summer of 1999.** The Time Machine puts them in by itself; you can leave them out, and the window Cups turns them on and off.
- **The Cup Winners' Cup is played** until 1998-99, as in reality: two legs, one final in May, and its winner plays the Super Cup. The first season has the clubs that really played in it, where the game has them.
- **The Champions Cup of games that start up to 1996-97** has the champions and the holder only, and **the UEFA Cup** up to 64 clubs behind them. More places come in 1997 and 1999, as in reality. English clubs play in Europe, although they were banned from 1985-86 to 1989-90.
- All rounds of these cups are knockout. In reality the Champions Cup had groups from 1991-92; the notes of these seasons say so.

**South American cups of the time, in games that start up to 1999.** They are played when a league of South America is chosen in the game.
- **The Supercopa** from 1988 to 1997, with all the clubs that have won the Copa Libertadores, and **the Copa CONMEBOL** from 1992 to 1999, with 16 clubs.
- **The Copa Mercosur and the Copa Merconorte** begin in 1998. Before, every old season had them from its first year.

**Competitions between countries have the names of the time.** The Time Machine writes the names of the season, and the game changes them itself on 1 July of the right year: Inter-Cities Fairs Cup and UEFA Cup (1971), European Champions Cup and UEFA Champions League (1992), King Fahd Cup and Confederations Cup (1997), and six more.

**Time Machine: more leagues have their real size.** Sweden, Denmark, Turkey, and the second divisions of Holland and Belgium kept the size of 2001 in many seasons and were filled up. The Dutch Cup fits the leagues of every season.
- In 1997-98 and 1999-2000 the Copa America and the Confederations Cup of the first summer do not stand twice in the history.

**The step Patches of Create A Game knows every change of this program:** own numbers of clubs, the cups of the time, points for a win that were changed after a season, and the seasons 1970-71, 1977-78 and 1980-81 to the last byte. So no patch writes over them.
- As with every change of the leagues and cups: make a new game exe and start a new game. A game that you saved before does not go on with the new exe.
- Built on cm0102-core 3.9.

## 4.6
The Time Machine has every season from 1965-66 to 2000-01, and a database of a later season starts in its real year.
- **Time Machine: 13 new seasons, 1965-66 to 1969-70, 1971-72 to 1976-77, 1978-79 and 1979-80** (36 in all). The first two divisions of England, Italy, Spain, France, West Germany, Holland, Belgium, Portugal, Scotland, Greece, the Soviet Union, Yugoslavia, Czechoslovakia, East Germany and Hungary have the clubs that really played in them, with the names and the sizes of the time and two points for a win.
- The European cups of the first season have their real clubs, the World Cups and European Championships their real hosts, from England 1966 on.
- Real players, managers and staff of these seasons come from **CM Players And Staff Pool 2.0**. That is the new name of the pool. Your own changes to the old one are taken over by themselves.
- **The real season of a database is recommended as its start year.** The updates of Nick, Saturn and Tapani hold the players of 2008 to 2026 with births moved back to 2001. Create A Game finds the season from these births and has a button for it, marked Recommended: "Start In 2018/19" for Saturn v7. Staying in 2001/02 is a button too. When the season cannot be found, the program says so and does not guess.
- **The dates go to the real season together:** ages, contracts and winners.
- **Loans and future transfers stay after 2001.** With a later start year the check took thousands of good lines of `player_setup.cfg` for wrong and removed them.
- **Start in 2005, 2009, 2013, 2017, 2021 or 2025: the first World Cup has its 32 real nations,** with the real holder and host. Before, the game stopped at `world_cup..cpp 1438`, had some nations twice, or took the rest from the start of the alphabet.
- **Import History knows hundreds of winners by itself:** seasons of competitions up to 2001 and top scorers that the original database lacks. No file is needed. An Excel or CSV file of your own works as before.
- **Better ability for real players whom no database knows:** a young man gets his potential from his later career, and games and goals move the ability a little. Players with an ability from a database stay as they are.
- **People of the pool with one known name** are shown with it alone. The game showed "Davlakos, ?". Check And Fix finds such people in databases that you made before and repairs them. Start a new game after it: a saved game keeps its names.
- **Time Machine:** a second click while the database was still being read opened a second window, which looked like a return to the first step after Make The Change. Now only one window opens.
- **October 2026 with France, started in 2026:** the French League Cup stopped the game (`fra_lge_cup..cpp 73`). It finds its clubs now at every start year.
- **Seasons before 1970:** the last holder of the FA Trophy is a club of the fifth level. The database took Manchester United, who were then in the FA Cup twice.
- Built on cm0102-core 3.7.

## 4.5
Every season from 1980-81 to 2000-01 in the Time Machine, and two or three points for a win in any league.
- **Time Machine: 19 new seasons.** With 1970-71 and 1977-78 there are 23, and every one from 1980-81 to 2000-01 is there. Each has its leagues with the real clubs, the names of that time, the winners up to that year, the clubs of the European cups and the real people from the Players And Staff Pool.
- **The exe follows the season:** the sizes of the leagues, the points for a win, promotion and relegation, the hosts of the World Cups and the European Championships, and the start year.
- **What is an estimate is written in the notes of the season:** the second leagues of Czechoslovakia, a few years of the Portuguese and Belgian Second Division, and the divisions below the second one. In 1987-88 England had 21 and 23 clubs in its two first divisions; the game has 22 and 22.
- **Time Machine on the left** of the window, with a page of its own and small buttons for the seasons.
- **The start year of the season** stands beside it, marked Recommended, and goes in together with it.
- **Points For A Win:** two or three points for each of 69 leagues, in any database. Menu Game World, and step 2 of Create A Game.
- **Excel, More Options:** import and export have every kind of data of the page: players and staff together, teams, nations, competitions, referees, cities, stadiums, winners, awards and careers. The window opens with what you chose. Export has also the separator of a CSV file, the basic data of all people, and staff who are players too. Import has also the files of other games.
- **Create A Game with the older and the community databases:** all 38 that we have (CM 65-66 to CM 00-01, Tapani's, Saturn's, Nick's 2020 to 2026) were taken to a new game, and what stopped was repaired.
  - CM 77-78 stopped at the check, because its American league has more clubs than the game takes.
  - CM 65-66, 70-71, 77-78 and 84-85: West Germany, the Soviet Union and Yugoslavia play in the leagues with their own names. Before, a new game stopped.
  - CM 65-66, 70-71 and 94-95: the American league gets made-up players, because the game needs them for the All-Stars.
  - Saturn v1 to v9: the Netherlands stay one nation, called Holland, and the winners go to the dates of the people.
  - Saturn v4 to v9: the Confederations Cup is played by national teams. The game took a group of clubs for it, or stopped.
  - October 2023 and April 2024: the start year is 2001, it was read as 2000.
  - Older seasons: winners later than the season are taken out, and made-up young players are 16 to 20 years old in the season of the game.
- **Create A Game starts from the beginning** every time that you press it. The draft that you were working on is kept, first in the list Go On With A Draft, and opens at the step where you left it.
- **Databases that start in 1993:** Greece, Turkey, Finland, Poland and seven more nations are on the screen of the leagues again. The exe hid them.
- **Older seasons of the Time Machine:** the French cups, the League Cup and a host of the European Championship follow the season, and the Welsh Premier Cup never has a club twice.
- **The mark Suggestion** in Check And Fix stays in its line.
- Built on cm0102-core 3.4.

## 4.4
From your game to a new one in five steps, and a way out for every problem.
- **Create A Game:** game and year, leagues, players and data, check and exe, patches. It works on a draft, so your own game is only read. You can stop after any step and go on another day. **Do All Steps As Recommended** does the steps by itself and stops before the new game is made. **Dry Run** does everything in a temporary folder and shows the report.
- **Check And Fix:** every problem shows its ways out, and one is marked Recommended: repair, complete from CM 01/02, fill from the pool, make up players, leave it, or change it yourself. **Do All Recommended** does all of them in one go, and one Undo takes them back. It works for a draft and for any open database.
- **The databases of CM3 98/99, CM 99/00 and CM 00/01 as a whole** become games of CM 01/02: the leagues that the older game did not have are made, and the start year goes in by itself.
- **Clubs without players** are filled from the Players And Staff Pool with the real people of the season. Nobody who is in the database moves.
- **Excel page:** players and staff, teams, nations, competitions, referees, cities, stadiums, winners, awards and careers, out and in. The players, staff and clubs of CM3 98/99, CM 99/00 and CM 00/01 come in too.
- **Start year in the draft,** with or without the dates of the database.
- **Patches go into the new exe** as the last step, and stay when the exe is made again. The program says which ones it could not carry over.
- **Progress:** one bar for the step and one for everything, the time that is left, and Cancel. A cancelled change leaves the database as it was.
- **A list of pages on the left** of the window. What cannot be done with your database is not shown.
- Licences of the parts by others are in NOTICE.md. Our own code stays MIT.
- Built on cm0102-core 3.2.

## 4.3
Import From Excel / CSV put people in the wrong clubs when the file came from another database. This is corrected.
- **Players and staff:** the numbers in the file (club_id, nation1_id, staff_id) are those of the database it came from. Now a number is used only when it fits the name beside it, else the name is used, and the window says so before anything is written.
- A club that is not in your database is listed as an error, with its row. The program does not put the person in a club with a similar name.
- **Change Them Only (By staff_id)** with a file of another database would have turned people into somebody else. The program now stops and tells you which choice to use.
- **Preferred players of managers** are left out when their numbers are not those of your database.
- **Clubs That Are There (Change):** clubs that go up and down between two divisions change places together. The import stops when a division would end with too few clubs for the game, or the English Conference with more than 22.
- Several clubs with the same name: the program asks for the club_id and does not take the first one.
- A job that needs player or staff data is refused when the person does not have it.
- New people no longer inherit old links that pointed past the last person (CM 70-71 has 450).
- Built on cm0102-core 3.0.

## 4.2
The check of the database finds seven more things that can close the game. The causes were explained by the CM0102 Rust project (version 2.2).
- **English Conference with more than 22 clubs:** the FA Cup has 22 places for them, writes over other clubs and stops at a round.
- **Republic of Ireland:** the Leinster Senior Cup needs exactly 12 clubs of the first two divisions from Leinster. With 13 the game closes without a message when you choose Ireland. The October 2021 update has 13.
- **Nation reputation that is a multiple of 256,** such as 6400: the game closes without a message.
- **More than 60 nations in Europe:** the game has no room for them.
- **Senior national side with fewer than 15 players** in a nation with more than 500 people: the game makes up no players for it.
- **Common names of 32 letters or more:** "Edit Nickname" in the game damages the memory with them.
- **Names with [ or {:** a hint only, the original database has three.
- Each finding says what to change. Nothing is changed by itself.
- **You see that the program is working:** while the Time Machine reads the players from the pool, and in every other window that needs time, a moving bar, the step and the time that has passed now stand above the buttons. Before, the bar was at the end of the text, where nobody saw it.
- **Fixed, Promotion And Relegation and Cups after the Time Machine:** you could choose other rules for Scotland or East Germany, and then Make Game Exe stopped with "the exe does not hold the expected bytes". The leagues and cups that the season gave its own rules now say so and cannot change. Rules that you chose before the Time Machine and do not fit the season go out by themselves, with a note.
- Built on cm0102-core 2.9.

## 4.1
- **New season in the Time Machine, 1970-71:** the database goes back to the summer of 1970, with the same 15 nations as the other seasons. Clubs, last tables, winners, European cups, names and dates are those of that summer.
- **Sizes of the time:** England 22, 22, 24 and 24 clubs with 20 of the best non-league clubs, Greece 18 and 20, Italy 16 and 20, West Germany 18 and 18, the Soviet Union 18 and 22, Yugoslavia 18 and two groups of 18, Czechoslovakia 16 and 16, East Germany 14 and two divisions of 16, Hungary 16 and 18, Spain 16 and 20, France 20 and 20, Holland 18 and 16, Belgium 16 and 16, Portugal 14 and 18, Scotland 18 and 20 with 16 clubs of the Highland League and 10 other non-league clubs. Two points for a win in all of them, and two up and two down between the first two divisions of England and West Germany.
- **EPA Larnaca in the Greek league:** the champions of Cyprus really played in Greece that season.
- **Real players of 1970-71** from the Players And Staff Pool 1.2 or from your old databases. With the pool every club of the first divisions has 11 real players or more, only in Greece it is 8 of 18 clubs, and the second divisions outside England, Italy and Yugoslavia have few. Players with made-up names fill the rest.
- **Tournaments:** World Cups of 1974 in West Germany, 1978 in Argentina, 1982 in Spain and 1986 in Mexico, European Championships of 1972 in Belgium, 1976 in Yugoslavia, 1980 in Italy and 1984 in France. The third European cup has its name of then, Inter-Cities Fairs Cup.
- **Three choices of ours:** the Soviet first division had 17 clubs in 1970, so Karpaty Lvov, who came up that year, make 18. The Scottish Second Division had 19 clubs, so Ferranti Thistle make 20. The strongest clubs of the parallel second divisions fill one or two national ones, as in the other seasons.
- Fixed: the champions of Hungary from 1969 on were missing in the history of the other three seasons.

## 4.0
- **The important leagues of the time in the Time Machine:** nine more nations are playable in 1977-78, 1980-81 and 1984-85, so there are 15 with England, Greece, Italy, West Germany, the Soviet Union and Yugoslavia. New are Czechoslovakia, East Germany, Hungary, Spain, France, Holland, Belgium, Portugal and Scotland.
- **The clubs of that time:** each first and second division has its clubs of the season, with the names they had. Clubs that the database did not have are added. Where the second level was played in parallel groups (Czechoslovakia, East Germany, Hungary, Portugal), one or two national divisions stand for it.
- **Sizes of the time:** Czechoslovakia 16 and 16 clubs, East Germany 14 and two divisions of 16, Hungary 18 (16 in 1984-85) and 20, Spain 18 and 20, France 20 and 20, Holland 18 and 18, Belgium 18 and 18, Portugal 16 and 18, Scotland 10, 14 and 14 with ten clubs of the Highland League where the Third Division was. Two points for a win in all of them.
- **The places in the exe:** Czechoslovakia takes that of Northern Ireland, East Germany that of Denmark and Hungary that of Turkey. The leagues of these three cannot be played in these seasons.
- The real players from your old databases also find clubs that those databases call by another name, for example Dukla Praha as "ASVS Dukla Praha".
- The Players And Staff Pool also fills clubs whose nation it does not know, for example Meadowbank Thistle, when only one club has that name.

## 3.9
- **New, Players And Staff Pool (Game World > Players And Staff Pool):** every player and coach of all databases once, with his whole career, also those who retired long ago. It is a separate file of its own ("Players And Staff Pool"), so the program stays small. Search by name, season, club, nation, role and position.
- **Add and correct:** by hand or many at once from Excel or CSV, players and staff. Who is there already is completed, not added again. People who may be the same man are shown side by side and you decide; joining and separating go back with Undo. Your changes are in a file of their own and stay when a newer pool comes.
- **The Time Machine takes its people from the pool:** players, managers and staff of the season go to their clubs, each with the job that he had then. The old databases still work as before.
- **Seasons that no source knows:** who was at one club before and at another after is active in between, marked as an estimate that you can correct.
- **Ability and potential:** the potential is the same whichever season you start in. The ability is that of the season, with a new age curve measured on people who are in two databases. The real players from old databases use it too.
- The first page has the pool also when no database is open.

## 3.8
- **New season in the Time Machine, 1984-85:** choose 1977-78, 1980-81 or 1984-85. England with 22, 22, 24 and 24 clubs and 22 in the Alliance Premier League, Greece with 16 and 20, Italy with 16 and 20, West Germany with 18 and 20, the Soviet Union with 18 and 22, Yugoslavia with 18 and two second leagues of 18. The third level comes too: two groups of the Oberliga in West Germany and, for the first time, both groups of Serie C1 in Italy, with 18 clubs each. Clubs, last tables, winners, European cups, names and dates are those of the summer of 1984.
- **Real players of 1984-85** from the old databases that you have. With CM 84-85 among them, all clubs of these divisions have 11 real players or more: the five of England, the first two of Italy, West Germany and the Soviet Union, Serie C1, all three of Yugoslavia and the first of Greece. In the second division of Greece 13 of 20, in the two groups of the Oberliga 31 of 36.
- **The exe of 1984-85:** three points for a win in England (since 1981) and two in the other five nations. World Cup of 1986 in Mexico, European Championship of 1988 in West Germany, World Cup of 1990 in Italy and the ones after them.
- Clubs that got the players of another club, or none, because of a similar name (Dinamo Vinkovci, Veroia, VfR Mannheim) have their own now.
- The Olympic Games and the Asian Cup of the first year are not in the history already: the game plays them itself. This goes for 1980-81 too.

## 3.7
- **New season in the Time Machine, 1977-78:** choose 1977-78 or 1980-81. England with 22, 22, 24 and 24 clubs, Greece with 18 and 20, Italy with 16 and 20, West Germany with 18 and 18, the Soviet Union with 16 and 20, Yugoslavia with 18 and two groups of 18. Clubs, last tables, winners, European cups, names and dates are those of the summer of 1977.
- **Real players of 1977-78** from the old databases that you have. With CM 77-78 among them: all clubs of the first divisions of England, Italy, West Germany and the Soviet Union have 11 real players or more, 16 of 18 in Greece and 17 of 18 in Yugoslavia. In the second divisions 19 of 22 in England, 19 of 20 in Italy, 18 of 18 in West Germany, 20 of 20 in the Soviet Union, but only 7 of 20 in Greece.
- Players without a date of birth in the old database come too. Their age is a guess, and the preview says how many they are.
- **World Cup of 1978 in Argentina** with the 16 real teams of the finals and the 16 that came next in the qualifiers, because the game plays it with 32.
- **For seasons before 1980:** the game itself reads no fixtures before 1980, so no league match would be played. The new exe of the Time Machine corrects this, and the World Cup qualifiers of Europe and South America start at the right time.
- England had no national league under the Fourth Division in 1977. Its place has 20 of the best clubs of the Southern League and the Northern Premier League, as English Non-League Premier Division. This choice is ours.
- League Sizes says when a division has the size that the Time Machine gave it.

## 3.6
- **New, real players in the Time Machine:** show the folder with the old databases that you have (CM 77-78, CM 84-85 and others), and the season 1980-81 gets its real players in the clubs where they played. The careers in the databases say who was where, also in seasons between two databases.
- With all 13 old databases: 22 of 22 clubs of England's first division, 15 of 16 of Serie A, 17 of 18 of the Bundesliga and 16 of 18 of the Soviet Top League have 11 or more players by their careers. Clubs with few known players also get those who were there in the last database before the season, marked as an estimate.
- Everybody has the ability of his age in that season, his career up to then and his caps. The players of 2001 leave these clubs, and all other players of the database get made-up names.
- The preview has a table for every division: how many players of each club are known, estimated and made up.
- Nothing of the old databases is in this program: it reads yours. Two seasons of the same year, damaged ones and newer ones are left out by themselves.

## 3.5
- **New, Dark Theme (View > Dark Theme):** dark colours for every page and window. The light theme stays the default, and your choice is kept for the next start.

## 3.4
The program is easier to use. Every function is still there.
- **New, Home (F1):** the page "What Do You Want To Do?". Every job is a card with one line of explanation, and a search box finds it. A mark shows which ones need a new game exe. At the top stand the five steps from the database to the game: open, change, validate, make the exe when it is needed, play. You see what is done, what is next, and the button for it. The page opens with each database; a tick at its end switches that off.
- **New, tips:** each tab says in three short lines how it is used. Hide them with one click, and Help > Show Tips brings them back.
- **New, "?" next to difficult fields:** what the number means and which values are good.
- **New, Copy The Game (File, Home):** copies the whole game to a new folder and opens the database of the copy, so that your game stays as it is. Saved games, backups and game.cfg stay out.
- **New, How To Play:** after Make Game Exe you see which exe to start and that a new game is needed, with a button that shows the exe in its folder.
- The windows of the big changes show their steps (Choose, See What Changes, Make Game Exe, Start A New Game). Their texts are short, and the rest is under How It Works.
- After such a change you choose Make Game Exe or More Changes First. One exe at the end has them all.
- **Menus:** Tools was too long. Swap League Or Nation, League Sizes, Promotion And Relegation, Cups, Time Machine, Old Nations, Clubs Without A Nation and Move Dates are in the new menu Game World.
- **Tabs:** the ones that are needed often stand in the bar. Referees, Colours, Continents, the three lists of names, Weather and Config are under More, with a line about each.
- Add A Club, Nation Or Person on Home opens the right window at once.

## 3.3
- **Swap League Or Nation and Time Machine, corrected:** when new clubs were made, the national teams got new numbers but their rivals, the favourite and disliked clubs of people and the club history kept the old ones. A national team could end up with a club of another nation as its rival. The database of the game itself has no such links, databases of other years have many (October 2026: 1,274, CM 70-71: 276). **A database that was swapped with an older version keeps the wrong ones:** make it again from the original.
- **Add Nation, corrected:** the rivals of the under-21 teams follow too.
- **Add Club, corrected:** in the one known database with a leftover row at the end of its club table (October 2003) the new clubs got numbers one place off.
- **Delete, safer:** a club is also refused when its league, or a cup such as the Emperor's Cup, would have fewer clubs than the game needs. Lines with the club leave player_setup.cfg, and euro.cfg is in the same backup. You see every kind of link that was lost.
- One map of the links for every insert, delete and check, shared with CM Database Tool (cm0102-core 2.7).

## 3.2
- **New, Promotion And Relegation (Tools):** how many clubs go up and down, in 20 nations. For each nation you choose among sets of numbers that were played for several seasons with the code of the game, because in the game these numbers depend on each other.
  - Other numbers: Scotland, Spain, Germany, France (from the second season), Italy, Portugal, Greece, Turkey, Holland, Belgium, Croatia, Denmark, Russia, Japan, Brazil, Norway and Sweden.
  - Without play-offs: England (3 up and 3 down, 3 and 4, 4, and on wish nobody out of the League), Norway, Sweden, Republic of Ireland and Northern Ireland.
  - Not offered, because it does not play right: England with play-offs and other numbers, new play-offs, play-offs with other rules.
- **New, Cups (Tools):** the cups of 25 nations, 51 in all.
  - For each round: one game with extra time and penalties, penalties at once, a replay, or two games with or without the away goals rule. A round shows only what fits before the next one.
  - Prize money of each round, for the winner and the loser.
  - Draw with the strong clubs apart or open, and who plays at home.
  - Another number of clubs in eight cups: Germany (128), Denmark, Portugal, France, Scotland, Turkey, Finland and Belgium.
  - 16 small cups can be left out: super cups, charity shields and minor cups.
  - Not offered: new cups, the cups of Europe, a national cup or FA Trophy left out (their last winner plays elsewhere every year).
- **League Sizes: Germany**, with the 20 clubs of the Second Division of 1981-82. The German Cup takes the right number of clubs of the lower divisions by itself.
- Both windows change only the game exe, never the database files. Undo brings the change back, and Make Game Exe puts everything in. Start a new game with it: a game that was saved with another exe can stop at the end of its season ("league 5596"). They work together with League Sizes, Swap Nation, Old Nations and the Time Machine, whose promotion of 1980-81 can now change for England and Italy.
- The button at the bottom says "Changes Wait For The Game Exe", because not only names wait there.
- Shared library cm0102-core 2.6.

## 3.1
- **New, Time Machine (Tools):** takes the whole database back to an earlier season in one change. The first one is **1980-81**, with England, Greece, Italy, West Germany, the Soviet Union and Yugoslavia. Everything is shown first, and Undo brings it back in one step. It is best on the original database, before other changes.
  - The nations of that time (Old Nations) and Upper Volta, Burma, Western Samoa and North Yemen.
  - The clubs of the season in their divisions, with the names of that time: 18 divisions of the six nations. 14 clubs that are not in the database are made, with their city and stadium. Kastoria, Maidstone United and Pristina play again.
  - The sizes of League Sizes, the old names of the leagues (English Second Division, Greek Alpha Ethniki, Soviet Top League) and of the awards.
  - Winners up to the summer of 1980, filled in and corrected from our own collection. The cups begin with the right holders: West Ham United, Kastoria, Dagenham.
  - The European cups begin with the clubs that really played in them in 1980-81.
  - Births, contracts and careers move 21 years back. The players stay those of the database, until you import your own. Clubs of these leagues with fewer than 18 players get new ones with made-up names; you can switch this off.
  - Make Game Exe puts in the start year 1980, two points for a win in the six nations and in the qualifiers of World Cup and European Championship, the promotion of that time (England 3 up and 3 down without play-offs, 4 from the Fourth Division and nobody out of the League, Italy 3 down from Serie A and 4 from Serie B) and the hosts of 1982, 1984, 1986 and 1988. CM Start Year is not needed.
  - Not as in 1980: the second division of West Germany (it had two groups; the game has one of 18 clubs, so the others play in its two regional divisions), and the rules of the European cups, which stay those of 2001.
- Validate Database, Change Many People, the list of people and Fill Clubs count ages from the start year of the database.
- Validate Database checks every link of the database files, as CM Database Tool 7.0 does, with a fix where one is safe.
- **Fixed, Fill Clubs:** a club whose manager, assistant or coach is also a player could stop the change with "no free place".
- **Fixed, Import History:** a competition whose winners in the database begin after the last ones of the file was left out (Russian league and Soviet winners, FA Trophy). A competition between nations that is younger than the start year keeps one holder, because the game asks for it ("fifa_confed 881").
- Shared library cm0102-core 2.5.

## 3.0
- **New, League Sizes (Tools):** the leagues of a nation can have the numbers of clubs of 1980-81. Tick a nation, see which clubs go up and down, and make the change. Undo brings it back, and without the tick the nation gets the sizes of the game again.
  - England: Premier 22 (20 in the game), First 22 (24), Conference 20 (22).
  - Greece: A 18 (14), B 20 (14).
  - Italy: Serie A 16 (18). Its first season is drawn by the game and has not the real fixtures of 2001-02, which are made for 18 clubs.
  - Russia: Premier 18 (16), First 24 (18). For the Soviet Union of Old Nations.
  - Croatia: First 18 (16). For Yugoslavia of Old Nations.
  - The dates of the rounds are new where a league has more rounds, and the national cups take the right number of clubs.
  - The change of the exe waits with the others and goes in with Make Game Exe. The exe gets no new section: every change stands in the place of the old code of the same league.
- Swap Nation, Old Nations, Validate Database and the list of leagues know the new sizes. The order does not matter.
- **Fixed, Delete City:** the referees now follow. In 2.9 and older, the city of every referee whose city stood after the deleted one became the next city of the list (up to 2,833 referees of 3.9.68). Referees of the deleted city have no city.
- **Fixed, Delete Club:** the clubs in third place in the history of the competitions now follow. 3.9.68 has none, but newer databases do (about 6,560 in October 2026 Data Update).
- **Fixed, Delete Stadium:** the second stadium of the clubs now follows (217 clubs in October 2026 Data Update, 21 in 70-71).
- **Fixed, Setup File and deleting people:** lines of player_setup.cfg that did not change stay exactly as they were, with the number at the end of 30 injuries, and so do the comments. A file with other kinds of lines (PRESET_TACTICS, ARSE, DRUGS, RETIREMENT and others) no longer stops with "unknown line type".
- If you deleted a city, a club or a stadium with an older version, take the backup of that change from the time before it, or check the places above.
- Shared library cm0102-core 2.3.

## 2.9
- **New, Old Nations (Tools):** Soviet Union, West Germany, East Germany, Czechoslovakia, Yugoslavia and Zaire come back with one click each, or all together. Everything is shown first, and Undo brings it all back in one step.
  - Russia becomes the Soviet Union, Germany West Germany, the Czech Republic Czechoslovakia and DR Congo Zaire. The titles of the national teams go by year: the World Cup of 1974 belongs to West Germany, the European Championship of 1996 to Germany.
  - If you want, the clubs, players, staff, cities and competitions of the nations of today come along: Ukraine, Georgia and twelve more to the Soviet Union, Slovakia to Czechoslovakia, Croatia, Slovenia, Serbia and the others to Yugoslavia. The best clubs of all of them play in the first division.
  - East Germany is made from the German clubs of its cities.
  - Competitions and awards can get old names (Soviet Top League, German Oberliga, Czechoslovak Cup).
  - Nations without a league can get one: Czechoslovakia takes the place of South Korea, Yugoslavia of Croatia and East Germany of Finland.
  - The European cups fill up although fewer nations have clubs: the new game exe gives the others more places. Without this the new game stopped with "comp_stats..cpp 1664".
  - Databases whose leagues have other names than the game's (Saturn, CM 84-85) need Adapt To CM0102 in CM Database Tool first; a message says so.
- **New, Clubs Without A Nation (Tools):** old clubs that the database keeps only for its lists of winners (Kastoria, Belfast Celtic, Drumcondra; 1,579 in 3.9.68). The program suggests their nation from their titles, stadium or players, and gives it to those you tick. They get no division.
- **Clubs, new filter:** Only Clubs Without A Nation.
- Shared library cm0102-core 2.2.

## 2.8
- **New, Import History (Tools):** winners, second and third places of competitions and awards from an Excel or CSV file. Empty places are filled in, missing seasons are added and wrong winners can be corrected. Everything is shown first, with the last holder of each competition before and after, and Undo brings it back.
  - The newest winners stay as they are, because the Super Cups and the European cups take their clubs from them. With the year in which the game starts (for example 1980) everything after the last season before it goes.
  - Write the season as 1981-82. The database stores it as 1981 for some leagues (Greece) and 1982 for others (England): the program finds how each competition counts and follows it.
  - People who are not in the database go in as names only.
  - Old clubs without a nation that become the last holders (Kastoria for 1980) get their nation back. Without it the game stops when it takes them into a cup.
  - Make Import File gives a ready file with the columns, examples, a guide in English or Greek and all names of the database.
- **New, Move Dates (Tools):** moves the years of competitions, awards, dates of birth, contracts and career histories forward or back: for the whole database, a nation, the people of a club, or one competition or award. With a preview and Undo. Day and month stay, and empty dates stay empty.
- **A change that fails goes back by itself:** when the check after a write finds something wrong, the database returns to what it was before the change. Until now a message asked you to restore the backup.
- Swap Nation uses the shared library now. It works as before.
- Shared library cm0102-core 2.1.

## 2.7
- **Fix, Names Of New Players In The Game:** a new name (new person, rename, import) no longer takes the names of its nation away. The game keeps only the last group of names of each nation, so after one new Polish name the new Polish players got foreign names. The people of the database keep their names, as before. Fault found by [maxevans60, CM 01/02 Bosman Edition](https://github.com/maxevans60/cm0102-bosman-edition).
- **New Check With A Fix In Validate Database:** nations whose new players would get foreign names. Run it once on every database you made or changed with an earlier version. Games already started do not change.
- **First, Second And Common Names:** a new name, or another nation for a name, is kept without a nation when it would take the place of the nation's other names; a message says so.
- The people of a new nation that come in one import give their names to its new players.
- Shared library cm0102-core 1.7.

## 2.6
- **Every list opens whole**: nations, clubs, people, competitions, stadiums, cities and national teams show all their records with a scroll bar, in every field, filter and window. Until now a list showed the first 80 and asked for more letters. The search box is still there for those who want it.
- The lists are taller, and Page Up, Page Down, Ctrl+Home and Ctrl+End move in them.
- Import lists every wrong row of a file, without a limit of 25 or 400 lines on the screen.

## 2.5
- **Swap Nation: seven more places**: France, Germany, Italy, Japan, Portugal, Scotland and Spain. Each club gets the place, the last division and the last position that the cups of the league ask for, as in the original database.
- **Two nations change places by themselves**: choose Holland and Greece and each one plays in the league system of the other. No tick is needed any more.
- **Swap after swap**: a nation that gave its place can take the place of another one, and a nation can come back to its own. One game exe at the end has everything.
- **The lists show only what can be swapped**: the second list follows the first choice, for nations and for divisions, and says where each nation plays now.
- **Nations of other continents** can be swapped too. European cups take only clubs of European nations, and the cups of Asia and Oceania take the winners from the place that Japan, South Korea or Australia has now.
- Fixes: Make Game Exe works after a swap with Belgium. An award name of France (French Second Division Team of the Week) no longer changes four bytes of game code that look like its address. The special transfer rules of the Turkish and the Spanish league move with the place. Competitions that nobody plays after a swap are no longer reported as leagues with too few clubs.
- Shared library cm0102-core 1.6.

## 2.4
The first public release.
- **New window**: the pages of every record in tidy cards, a fast list with the id of every record, back and forward, unsaved changes are asked about, recent databases, drag and drop of a folder or a file. English and Greek.
- **Pick lists**: every field that needed an id is chosen from a list with a search box, with a button that opens the chosen record. Players open from the squad of their club.
- **Filters** on every list and conditions on any field.
- **Many people at once**: delete, change values, copy and paste attributes, export to Excel or CSV.
- **Fill Clubs With People** for a club, a division or a whole nation, by the reputation of each club. A Leagues window shows how many clubs, players and staff every division has and needs.
- **Undo, Redo and Restore Backup** for every change, and a restore when a change was interrupted.
- **One game exe at the end**: renames of nations, clubs, competitions, awards, colours and continents are collected, and Make Game Exe writes them all at once from the original cm0102.exe.
- **Swap League / Nation**: a nation takes the place of another one (14 places), two playable nations change places, or two divisions of a nation change their clubs. Everything is shown before it is written; the names of the new competitions can be changed there.
- **Import**: ready Excel files with the right columns and lists, and all wrong rows listed together.
- Fixes: the preferences inside the person record of the original database follow every delete and new record; renaming a competition whose name is also the second spelling of another one ("Belgian Third Division A") no longer changes both.
- cm0102-core 1.4.

## 2.3
- **cm0102-core 1.3** (shared library). Adapt To CM0102 and Re-slot count the clubs from index.dat (the 1-3 extra rows after the clubs of October 2003, October 2004 (2004T), Summer 2004 and September 2005 are not clubs: they are left out of the result and the report says so; the 67 other databases give the same result as before). The text (Windows-1252) and the dates of the database code now use the shared code of the library. Checked on the 71 databases: load, round trip, every export, Check, Fix and Adapt give the same results as 2.2.

## 2.2
- **cm0102-core 1.2** (shared library). Fix: the number of clubs is taken from index.dat, not from the length of club.dat. October 2003, October 2004 (2004T), Summer 2004 and September 2005 have 1-3 extra rows after the clubs, which moved the national teams of those four databases by 1-3 places; nothing changes for the other 66 databases (checked on all 70). Database fields have the names and signs of this tool in the library now (no change for you). All tests pass unchanged.

## 2.1
- **The database code is now the shared library cm0102-core 1.0** (`src/cm0102-core/db`, a copy made by the library's `scripts/vendor.mjs`; no longer edited here). The Builder keeps only its own files (`src/core/build*.ts`, `exekeys`, `preflight`, `loadapi`) and sets its two rules in the library switches (a blank database keeps the latest season of every history; 16 KB of room above the new names in the exe).
- Because the Builder now takes the newer shared files, Check has the 13 load checks of the Database Tool 6.1 and Adapt To CM0102 is the Database Tool's (Re-slot, the database's own exe names). Nothing else changed; the 141 tests of 2.0 pass unchanged.

## 2.0
- Edit > Delete Item (Ctrl+Delete) for a person, a club, a stadium and a city. Every number after the deleted item moves down by one, in every place that uses it (people, national teams, history, rivals, favourites, euro.cfg line of a club). A delete that would leave something pointing at nothing is refused with the reason (club with people, club that won a competition, key club of the game, last club of a nation listed in euro.cfg, stadium or city still in use). Nations, competitions, continents, colours and names cannot be deleted: the message says why. A backup is made first.
- Search > Advanced Search and Filter: up to three lines (field, ==, !=, >=, <=, value) on the Staff tab (players or non-players) and the Clubs tab. Search > Cancel / Reset Filter shows everything again.
- Club page 5 Board: Add (job + person) and Del for chairman, directors, manager, assistant and reserve manager.
- Staff page 2 Contr: National Contract (national team and its job).
- Nation page 2 Stats: the three languages of the nation.
- Cfg tab: player_setup.cfg is a form (injuries, loans, retirements from the national team, misconduct), a line per row with Add Line and Del.
- Load checks: all 16 of the DB Tool 6.1 (loadchecks.ts, shared) in Validate, and Tools > Fix Load Problems for the safe fixes. Five of them run before every save and stop a change that would add a problem the game stops on: key cups without a winner, national teams out of order, coaches without one of the five coach places.
- Not done: the "season update day" of a nation (no such field found in the nation record), Cont regional strength, competition colours, the arrow and magnifier buttons.

## 1.9
- Staff now has the nine pages of the official Editor: 1 Pers (+ year of birth), 2 Contr, 3 Traits, 4 Prefs, 5 Coach (staff abilities and attributes), 6 Types (preferred formation and player models), 7 Pos (ability, reputations, positions, sides, squad number), 8 Player, 9 Hist. Handyman, +1 and -1 buttons on the attribute pages.
- Clubs: Details has last division, last position, reserve division, cash, professional status, training, PLC; Stadium has attendance, minimum and maximum; pages 6 Staff and 7 Squad.
- Nation: four pages (Details with region and capital, Stats, Coefficients, Preferences with rival nations).
- Menus like the official Editor: Edit > New Item, Search (Find, Find Again, Re-sort List, Reset Filter), View (Next / Previous Edit and Ctrl+Alt+key for every tab), Tools > Validate Database.
- Not done yet: Delete Item, Advanced Search / Filter dialogs, Staff Configuration forms, nation languages, club Board editing.

## 1.8
- New Database from an old database (70-71 ...) no longer stops with "internal check failed: derived data of the new database is inconsistent {nations:1}": the club and staff counters in nation.dat that the old database had wrong are recomputed (the result says how many).
- File > Save Database As: choose a folder (new or empty); the whole database is copied there (and the new exe, if there is one, next to it) and you go on editing in the new folder.
- Staff pages work: Pers (names, birth date, nations), Contr (club, job, joined, contract end, wage, value, caps), Traits (personality), Prefs (favourite and disliked clubs and people), Pos (position ratings), Player (ratings and attributes; for non-players their own), Hist (career history).
- Nation: continent (pick) and federation. Cont: page 2 lists the nations of the continent.
- ClCmp: page 3 lists the clubs of the competition, how many there are and how many the game needs.

## 1.7
- New stadiums (Stadia tab), new cities (Cities tab) and new club competitions (ClCmp tab): the "+ New" line at the top of the list. A new competition is a copy of another one (you can name which); the ids of the national competitions move up by one everywhere they are used (the same way Adapt does it). A new competition has no clubs: give it clubs through their Division on the Clubs tab.
- Club tabs of the official Editor: 2 Stadium (pick the club's stadium), 3 Prefs (favourite and disliked staff, rival clubs), 4 Colours (the six kit colours with a sample), 5 Board (chairman, directors, manager, assistant: shown; people join the board through the Contr page of Staff), 6 Roster.

## 1.6
- All the pages of the official Editor are in now: Stadia, Cities, Cont, StCmp, ClCmp, IntCmp, Refs, Colour, 1st, 2nd, Cmn, Cfg and Weath (stadiums, cities, continents, awards, club and international competitions with their histories, referees, colours, the three name tables, every .cfg file of the database folder, and the weather regions).
- Renaming works on the lists: change the name in the form of a nation, club, competition, award, colour or continent and press Save. The names that cm0102.exe looks up (the game stops without them) are renamed too: you give the new exe a name once, and it is made from the original cm0102.exe and put next to the Data folder. It is made again after every rename (a second rename of the same thing, or going back to the old name, is handled). A club that is renamed is also changed in euro.cfg. The original exe is never changed. Tools > New Game Exe makes it again or changes its name.
- Typing on the list jumps to the first name that starts with the letters (type "e" then "t" then "r" and the list goes to the first name that starts with "etr"). Works in every list, also in the long ones (140,000 people, 13,000 clubs, the name tables), and the Up and Down keys move through the list.
- After a save the list stays on the same record.
- A nation or club whose short name was the same as the long name gets the new short name too.

## 1.5
- Rename Nation: euro.cfg is checked before anything is changed. A read-only mark is cleared, a locked file is tried again, and when it still cannot be written the rename stops with a clear message and changes nothing (before: "EPERM: operation not permitted").

## 1.4
- Rename Nation also changes the header in euro.cfg (a copy of the old file is kept). The game finds each nation of euro.cfg by its English name and, when it cannot, hangs silently at "Initialising game data"; this was the crash after renaming a nation that is listed there (Greece, Finland and the other European nations).
- The short names of the nation and of its two national teams follow the rename.
- The names in the exe are written well away from the end of the new exe section.

## 1.3
- New Database with "erase history" no longer leaves the competition history empty: the latest season of every competition is kept. The game reads the last winner of some competitions (the European Champions League for the Intercontinental Cup, Asian and African cups) and stops with world_club_cup..cpp 209 when there is none. Databases made with 1.0 to 1.2 and the erase option need to be created again.

## 1.2
- The lists (Staff, Clubs) show every record: they load 300 more when you scroll down, and have a search box. Staff has a Players / Non-players switch.
- Import of people: new "merge" mode (the default). People that are in the database already (same name and date of birth; a staff_id is trusted only when it is the same person) are updated, only the others are added. A full export imported into the database it came from changes nothing and adds nobody twice. Before, "add as new" put everybody in a second time and the club squads overflowed ("no free place").
- The import dialog explains this when it stops, and the confusing "looks like the same person twice" text is gone.

## 1.1
- Import from xlsx/csv fixed: a DB Tool export of the whole game (139,769 players) now imports in full. The game's real values are accepted: player home, current and world reputation 0 (and -1), squad numbers up to 99, non-player ability -1. Before, every such row stopped the import.
- The import asks first what the file holds (add as new people, or change existing people by staff_id), checks the whole file, and shows a clear result in the dialog (rows, problems, fixes, duplicates left out, backup) instead of raw text.
- Tested: the 139,769 players of the clean 3.9.68 database, exported to xlsx, imported into a new blank database (check 17 s, import 4 s, re-read from disk verified, no problems).

## 1.0
- First version. Built on the CM Database Tool code (reading and writing the Data files) with a window like the official CM 01/02 Editor.
- Create a new database from a template Data folder, or open one.
- Add nations (with a senior and an under-21 team) and clubs. Rename a nation (the exe is changed to look for the new name).
- Generate players and staff at random, or import new clubs, nations and people from xlsx/csv.
- Check Database: the game limits (league sizes, nations per continent, squads, ages, places per club).
- Not in this version: deleting clubs and nations, editing players and staff in the form (use CM Database Tool), Greek language.
