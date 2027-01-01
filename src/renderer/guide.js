// The page "What Do You Want To Do?", the tips above each tab and the explanations of fields: what helps somebody who sees the program for the first time.
(function () {
  "use strict";
  const UI = window.UI, APP = window.APP, { T, h, $ } = UI, st = APP.st, store = APP.store, acts = APP.acts;
  const el = () => $("home"), run = k => acts[k]?.();

  // ---------------------------------------------------------------- the steps of a change of the game world
  const FLOW = { look: ["Choose", "See What Changes", "Make Game Exe", "Start A New Game"], direct: ["Choose", "Make Game Exe", "Start A New Game"] };
  /** the row of steps at the top of a window; at = the step that is open now */
  UI.flow = (kind, at) => h("ol", { class: "flow" }, ...FLOW[kind].map((t, i) => h("li", { class: i < at ? "done" : i === at ? "now" : "" }, h("b", { text: i < at ? "✓" : String(i + 1) }), h("span", { text: T(t) }))));

  // ---------------------------------------------------------------- what can be done
  // tab: opens that tab with a guide of its own (guide), else the window of a menu item (act). exe: the game needs a new exe after it. find: more words for the search box, in both languages
  const TASKS = [
    ["The Whole Game", [
      { name: "Create A Game", line: "Step by step: year, leagues, players, exe, patches", page: "make", find: "wizard new exe νέο παιχνίδι βήματα οδηγός" },
      { name: "Check And Fix", line: "Every problem with its ways out, one of them recommended", page: "fix", find: "validate repair error errors recommended έλεγχος λάθη διόρθωση επιδιόρθωση προτεινόμενα" },
      { name: "Excel", line: "Import and export players, staff, teams, nations and more", page: "excel", find: "export import csv xlsx referees cities εξαγωγή εισαγωγή διαιτητές πόλεις" },
    ]],
    ["People And Clubs", [
      { name: "Change A Player Or Coach", line: "Attributes, ability, positions, club, contract, name.", tab: "staff", guide: "person", find: "edit attributes transfer staff manager παίκτης χαρακτηριστικά μεταγραφή προπονητής" },
      { name: "Change A Club", line: "Name, division, stadium, money, colours, squad.", tab: "clubs", guide: "club", find: "edit rename team kit cash reputation ομάδα όνομα χρώματα λεφτά φήμη" },
      { name: "Change Many People At Once", line: "One change for a whole club, nation or list.", tab: "staff", guide: "many", find: "bulk mass select μαζική πολλοί" },
      { name: "Add A Club, Nation Or Person", line: "Something new that the database does not have.", act: "addNew", find: "new create stadium city νέα προσθήκη γήπεδο πόλη" },
      { name: "Fill Clubs With People", line: "Players and staff for clubs that have too few.", act: "fill", find: "generate empty squad δημιουργία κενές γέμισμα" },
      { name: "Import From Excel Or CSV", line: "Your own players, staff, clubs or nations from a file.", act: "import", find: "csv xlsx file load αρχείο φόρτωση" },
      { name: "Rename A Nation", line: "The new name goes everywhere, in the game too.", act: "renameNation", exe: true, find: "name όνομα χώρας" },
      { name: "See Every League", line: "How many clubs each one has, needs, and what is missing.", act: "leagues", find: "division table clubs need πρωτάθλημα κατηγορία λίγκα" },
    ]],
    ["Leagues And Cups Of The Game", [
      { name: "Swap League Or Nation", line: "A nation without a league takes the place of one that has it.", act: "swap", exe: true, find: "playable add league exchange παίξιμη ανταλλαγή λίγκα" },
      { name: "League Sizes", line: "The numbers of clubs of each division: of any season from 1965-66, or your own.", act: "leagueSizes", exe: true, find: "teams number 22 μέγεθος αριθμός ομάδων" },
      { name: "Promotion And Relegation", line: "How many clubs go up and down, in 20 nations.", act: "promotion", exe: true, find: "play-off playoff rules άνοδος υποβιβασμός μπαράζ" },
      { name: "Points For A Win", line: "Two or three points, for each league.", act: "points", exe: true, find: "2 3 two three points win βαθμοί πόντοι νίκη δύο τρεις" },
      { name: "Cups", line: "Rounds, replays, prize money and draw of 51 cups.", act: "cups", exe: true, find: "european cup winners cup champions uefa κυπελλούχων πρωταθλητριών money knockout κύπελλο έπαθλα χρήματα κλήρωση" },
    ]],
    ["Older Times", [
      { name: "Time Machine", line: "The whole database goes back to one of 36 seasons from 1965-66 to 2000-01, with the leagues, clubs, winners and people of that time.", act: "timeMachine", exe: true, find: "retro 1965 1966 1967 1968 1969 1970 1971 1972 1973 1974 1975 1976 1977 1978 1979 1980 1981 1982 1983 1984 1985 1986 1987 1988 1989 1990 1991 1992 1993 1994 1995 1996 1997 1998 1999 2000 czechoslovakia east germany hungary soviet τσεχοσλοβακία ανατολική γερμανία ουγγαρία πρωταθλήματα year real players squads πραγματικοί παίκτες ρόστερ παλιά σεζόν χρονιά" },
      { name: "CM Players And Staff Pool", line: "Every player and coach of all times in one list: search, add, correct.", act: "pool", find: "all players history career retired legends encyclopedia παίκτες προσωπικό καριέρα παλιοί βάση όλοι προπονητές" },
      { name: "Old Nations", line: "Soviet Union, West Germany, Yugoslavia and others.", act: "oldNations", exe: true, find: "ussr czechoslovakia east zaire σοβιετική γερμανία γιουγκοσλαβία τσεχοσλοβακία" },
      { name: "Clubs Without A Nation", line: "Old clubs that are only in lists of winners play again.", act: "oldClubs", find: "defunct dead παλιές ομάδες" },
      { name: "Import History", line: "Winners and awards of past seasons: hundreds up to 2001 that are ready, or from a file.", act: "importHistory", find: "winners honours titles excel τίτλοι νικητές βραβεία" },
      { name: "Move Dates", line: "Births, contracts and seasons, some years back or forward.", act: "moveDates", find: "age year birth ηλικία ημερομηνία γέννηση" },
    ]],
  ];
  const key = t => APP.norm([T(t.name), t.name, T(t.line), t.line, t.find].join(" "));
  async function start(t) {
    if (t.page) return t.page === "make" ? window.NX.make() : window.NX.go(t.page);
    if (t.act) return run(t.act);
    if (t.tab === "staff" && t.guide === "many") st.staffKind = "players";
    if (await APP.goTab(t.tab)) { APP.guide = t.guide; APP.tips(); }
  }

  // ---------------------------------------------------------------- the page
  let query = "";
  /** the five steps from a database to the game, with what is done and what is next */
  function steps() {
    const s = st.state ?? {}, game = s.game, changed = !!s.undo, exe = s.exe || "", l = [];
    const step = (title, text, done, ...buttons) => l.push({ title, text, done, buttons: buttons.filter(Boolean) });
    const b = (label, k, o = {}) => h("button", { text: T(label), onclick: () => run(k), ...o });
    if (!st.dir) {
      step("Open A Database", T("It is the folder with the name Data inside the folder of your game."), false, b("Open Database…", "open", { class: "primary" }), b("New Database…", "new"));
      step("Make Changes", T("This page shows everything that you can do, with a search box. Every change makes a backup first, and Undo brings it back."));
      step("Validate Database", T("It finds what would stop the game, and fixes most of it."));
      step("Make Game Exe", T("Only for changes of names, leagues and cups. The program tells you when it is needed."));
      step("Play", T("Start a new game in Championship Manager 01/02."));
      return l;
    }
    step("Database Is Open", game === "ready" ? T("It belongs to a game. To keep that game as it is, make a copy of it and work there.") : game === "name" ? T("The game reads only a folder with the name Data. This one has another name.") : game === "bosman" ? T("It belongs to CM 01/02 Bosman Edition.") : T("There is no game next to it. To play, copy its files into the Data folder of a game."), true, game === "ready" && b("Copy The Game…", "copyGame"), b("Open Another…", "open"));
    step("Make Changes", changed ? T("Last change: {0}", APP.what(s.undo)) : T("Choose below what you want to do. Every change makes a backup first, and Undo brings it back."), changed, changed && b("Undo", "undo"), changed && b("Restore Backup…", "restore"));
    step("Validate Database", T("It finds what would stop the game, and fixes most of it. Do it when your changes are ready."), false, b("Check And Fix…", "check"));
    step("Make Game Exe", s.pending ? (s.names ? T("Needed: changes wait for it ({0}). Do it once, when all your changes are ready.", UI.num(s.names)) : T("Needed: the exe is older than your changes.")) : exe ? T("Done: {0} has all your changes.", exe) : T("Not needed now: this database plays with the exe that the game has."), !s.pending, s.pending && b("Make Game Exe…", "newExe", { class: "primary" }));
    step("Play", s.pending ? T("After the exe is made.") : T("Start {0} and choose a new game. Saved games do not take changes of the database.", exe || T("the game")), false, !s.pending && game !== "none" && b("How To Play…", "play"));
    return l;
  }
  function draw() {
    const box = el(), l = steps(), next = l.findIndex(x => !x.done), rec = store.get("recent", []);
    const strip = h("ol", { class: "steps" }, ...l.map((x, i) => h("li", { class: x.done ? "done" : i === next ? "now" : "" }, h("div", { class: "stephead" }, h("b", { text: x.done ? "✓" : String(i + 1) }), h("span", { text: T(x.title) })), h("p", { text: x.text }), x.buttons.length ? h("div", { class: "btns" }, ...x.buttons) : null)));
    if (!st.dir) {
      box.replaceChildren(h("div", { class: "homein" }, h("div", { class: "hello" }, h("img", { src: "icon.png", alt: "" }), h("div", {}, h("h2", { text: "CM Database Builder" }), h("p", { text: T("Changes the database of Championship Manager 01/02: players, clubs, nations, leagues and cups. You can also drop a folder here.") }))), strip,
        h("section", {}, h("h3", { text: T("Without A Database") }), h("div", { class: "tasks" }, h("button", { class: "task", onclick: () => run("pool") }, h("b", { text: T("CM Players And Staff Pool") }), h("span", { class: "nocap", text: T("Every player and coach of all times in one list: search, add, correct.") })))),
        rec.length ? h("div", { class: "recent" }, h("h3", { text: T("Recent Databases") }), ...rec.map(r => h("button", { text: r, title: r, onclick: () => APP.openDb(r).catch(APP.fail) }))) : null)); return;
    }
    const q = h("input", { value: query, placeholder: T("Search: Player, Cup, League, Year…"), spellcheck: false }), cards = h("div");
    const show = () => {
      const words = APP.norm(q.value).split(/\s+/).filter(Boolean), groups = TASKS.map(([g, ts]) => [g, ts.filter(t => { const k = key(t); return words.every(w => k.includes(w)); })]).filter(([, ts]) => ts.length);
      cards.replaceChildren(...groups.map(([g, ts]) => h("section", {}, h("h3", { text: T(g) }), h("div", { class: "tasks" }, ...ts.map(t => h("button", { class: "task", onclick: () => start(t).catch(APP.fail) }, h("b", { text: T(t.name) }), h("span", { class: "nocap", text: T(t.line) }), t.exe && h("em", { text: T("Needs Game Exe") })))))), ...(groups.length ? [] : [h("p", { class: "note", text: T("Nothing matches. Everything is in the menus too.") })]));
    };
    q.addEventListener("input", () => { query = q.value; show(); }); q.addEventListener("keydown", e => { if (e.key === "Enter") cards.querySelector(".task")?.click(); }); show();
    const again = h("input", { type: "checkbox", checked: store.get("homeFirst", true), onchange: e => store.set("homeFirst", e.target.checked) });
    box.replaceChildren(h("div", { class: "homein" }, strip, h("div", { class: "ask" }, h("h2", { text: T("What Do You Want To Do?") }), q), cards, h("label", { class: "again" }, again, T("Show This Page When A Database Opens"))));
  }
  /** shows or leaves the page */
  APP.home = (on = true) => { st.home = on; document.body.classList.toggle("athome", on); if (on) { query = ""; draw(); el().scrollTop = 0; } else APP.draw(); APP.bar(); };   // the list has no height while it is hidden: its rows are drawn now
  APP.homeState = () => { if (st.home) { const y = el().scrollTop; draw(); el().scrollTop = y; } };
  acts.home = async () => { if (await APP.leave()) APP.home(); };

  // ---------------------------------------------------------------- tips: how each tab is used
  const SAVE = "Change what you want and press Save. Undo (Ctrl+Z) brings the old values back.";
  const GUIDES = {
    person: ["Change A Player Or Coach", ["Find the person on the left: write the name, or press Filter for a club, nation or position. Managers and coaches are in the list at the top.", "Open a page: Person, Ability And Positions, Attributes.", SAVE]],
    club: ["Change A Club", ["Find the club on the left: write its name, or press Filter for a nation or division.", "Open a page: Details, Stadium, Colours, Squad. A click on a player in Squad opens him.", SAVE + " A club that changes division must swap places with another one, because leagues have a fixed number of clubs."]],
    many: ["Change Many People At Once", ["Press Filter and choose, for example, a club or a nation.", "Press Select All, or choose some with Ctrl+Click and Shift+Click.", "Press Edit… below the list, choose the fields and what happens to them."]],
    nation: ["Nations", ["Choose a nation on the left.", SAVE, "A new name needs Make Game Exe at the end. The yellow button at the bottom reminds you."]],
    stadia: ["Stadiums", ["Choose a stadium on the left.", SAVE, "Which stadium a club has is chosen on the page Stadium of the club."]],
    cities: ["Cities", ["Choose a city on the left.", SAVE]],
    cont: ["Continents", ["Choose a continent on the left.", SAVE]],
    stcmp: ["Awards", ["Choose an award on the left to change its name or its winners.", SAVE, "A new name needs Make Game Exe at the end."]],
    clcmp: ["Club Competitions", ["Choose a league or cup on the left to change its name or its winners.", SAVE, "The rules are not here: open Home and choose Cups, League Sizes or Promotion And Relegation."]],
    intcmp: ["International Competitions", ["Choose a competition of national teams on the left to change its name or its winners.", SAVE]],
    refs: ["Referees", ["Choose a referee on the left.", SAVE]],
    colour: ["Colours", ["These are the colours that clubs and nations can wear. A change here changes everybody who has this colour.", SAVE]],
    first: ["First Names", ["The game takes names from here for the new players it makes.", SAVE, "To change the name of one person, open that person on the tab Staff."]],
    cfg: ["Config", ["Text files that the game reads at its start. Change them only when you know what a line does.", SAVE]],
    weath: ["Weather", ["The weather of each region, season by season. Each city has one of these regions.", SAVE]],
  };
  Object.assign(GUIDES, { staff: GUIDES.person, clubs: GUIDES.club, second: ["Second Names", GUIDES.first[1]], cmn: ["Common Names", GUIDES.first[1]] });
  APP.tips = () => {
    const box = $("tips"), asked = APP.guide, g = GUIDES[asked ?? st.tab], on = !!st.dir && !!g && (!!asked || store.get("tips", true)); box.classList.toggle("hide", !on); if (!on) return;
    box.replaceChildren(h("div", { class: "tiphead" }, h("b", { text: T(g[0]) }), h("button", { class: "link", text: T("Hide"), title: T("Help > Show Tips brings them back"), onclick: () => { APP.guide = undefined; store.set("tips", false); APP.tips(); APP.state(); } })), h("ol", {}, ...g[1].map(t => h("li", { text: t.startsWith(SAVE) && t !== SAVE ? T(SAVE) + " " + T(t.slice(SAVE.length + 1)) : T(t) }))));
  };
  acts.tips = () => { store.set("tips", !store.get("tips", true)); APP.guide = undefined; if (st.home) APP.msg(T(store.get("tips", true) ? "Each tab shows its tips." : "The tips are hidden.")); APP.tips(); APP.state(); };

  // ---------------------------------------------------------------- what a field means: the "?" next to its name
  const HELP = {
    "Common Name": "The name that the game shows instead of first and second name. Empty for most people.",
    "Year Of Birth": "Only for people without a full date of birth.",
    "Second Nation": "A second nationality. Leave it empty when there is none.",
    "Squad Number": "0: the game gives a number.",
    "Current Ability": "How good he is today, up to 200. The best in the world are near 200.",
    "Potential Ability": "How good he can become, up to 200. It is not lower than the current ability. −1 and −2 give a random potential in every new game.",
    "Home Reputation": "How well known he is in his own country, up to 200.",
    "Current Reputation": "How well known he is where he works now, up to 200.",
    "World Reputation": "How well known he is in the whole world, up to 200.",
    "Dirtiness": "A high number is bad: more fouls and cards.",
    "Injury Proneness": "A high number is bad: more injuries.",
    "Last Division": "The division in which the club played last season.",
    "Last Position": "The place of the club at the end of last season.",
    "Reputation (0-20)": "How big the club is. People want to go to clubs with a great reputation.",
    "Can Grow To": "The most seats that the stadium can have after works. 0: it does not grow.",
    "Three Letter Name": "The short form in tables, for example ENG.",
    "Group Membership (0-2)": "2: a member of the European Union, 1: not a member, 0: not set.",
    "Weather Region": "The climate of the city. The regions are on the tab Weather.",
    "Weight (0-127)": "How often the game gives this name to new players. A greater number: more often.",
  };
  let tip = null; const closeTip = () => { tip?.remove(); tip = null; };
  /** the "?" of a field, or nothing when its name says it all */
  UI.help = label => {
    if (!HELP[label]) return null; const b = h("span", { class: "q nocap", text: "?", tabIndex: 0, role: "button", "aria-label": T(HELP[label]) });
    const show = () => { closeTip(); tip = h("div", { class: "helptip", text: T(HELP[label]) }); document.body.append(tip); const r = b.getBoundingClientRect(), t = tip.getBoundingClientRect(); tip.style.left = Math.max(6, Math.min(r.left - 10, innerWidth - t.width - 8)) + "px"; tip.style.top = (r.bottom + t.height + 12 > innerHeight ? r.top - t.height - 6 : r.bottom + 6) + "px"; };
    b.addEventListener("mouseenter", show); b.addEventListener("focus", show); b.addEventListener("mouseleave", closeTip); b.addEventListener("blur", closeTip); b.addEventListener("click", e => { e.preventDefault(); show(); }); return b;
  };
  document.addEventListener("scroll", closeTip, true); document.addEventListener("keydown", closeTip, true); UI.closeTip = closeTip;
  /** every English text of this file, for the test of the Greek ones */
  UI.guideTexts = () => [...Object.values(FLOW).flat(), ...TASKS.flatMap(([g, ts]) => [g, ...ts.flatMap(t => [t.name, t.line])]), ...Object.values(GUIDES).flatMap(([t, l]) => [t, ...l.map(x => (x.startsWith(SAVE) && x !== SAVE ? x.slice(SAVE.length + 1) : x))]), ...Object.values(HELP)];
})();
