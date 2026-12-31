// The page Check And Fix: every problem of the open database with its ways out, one of them recommended. All of them are done in one go, and one Undo takes it back.
(function () {
  "use strict";
  const UI = window.UI, APP = window.APP, NX = window.NX, { T, h, $, call, callAs, num, say } = UI, st = APP.st, cm = window.cm, store = APP.store;
  const LEVEL = { stop: "Stops The Game", warn: "Warning", tip: "Suggestion" }, btn = (label, run, o = {}) => h("button", { text: T(label), onclick: run, ...o }), box = (title, ...n) => h("div", { class: "box" }, h("h3", { text: T(title) }), ...n);
  /** one problem with its ways. picks: the way that is chosen for each; same: called after a choice; pool: chooses the pool file */
  NX.finding = (c, picks, same, pool) => {
    const EL = UI.lang === "el" ? window.CHECKS_EL : null, more = h("div", { class: "cinfo hide" }, h("p", { text: EL?.info[c.id] ?? T(c.info) }), h("p", { text: c.examples.join("\n") }));
    const ways = h("div", { class: "ways" }, ...c.options.map(o => { const can = o.id !== "pool" || !!store.get("poolFile", ""); return h("label", { class: "way" + (o.id === c.recommended ? " rec" : "") }, h("input", { type: "radio", name: "way_" + c.id, checked: o.id === picks[c.id], disabled: !can, onchange: () => { picks[c.id] = o.id; same(); } }), h("b", { text: T(o.label) }), o.id === c.recommended ? h("span", { class: "tag ok", text: T("Recommended") }) : null, h("small", { text: (o.id === "fix" && EL?.fix[c.id]) || T(o.text) }),
      o.id === "hand" ? h("button", { class: "link", text: T("Edit Database"), onclick: async () => { await NX.go("db"); APP.goTab(c.tab); } }) : null, !can ? h("button", { class: "link", text: T("Choose Pool File…"), onclick: pool }) : null); }));
    return h("div", { class: "check" }, h("span"), h("button", { class: "link checkt", text: `${UI.title(EL?.title[c.id] ?? c.title)} (${num(c.count)})`, onclick: () => more.classList.toggle("hide") }), h("span", { class: "tag " + c.level, text: T(LEVEL[c.level]) }), ways, more);
  };

  let seq = 0, game = store.get("fixGame", "");
  async function page(after) {
    const my = ++seq, prog = h("div"), out = h("div"), body = h("div"); $("nxpage").replaceChildren(h("div", { class: "nxin" }, h("h2", { text: T("Check And Fix") }), h("p", { class: "note", text: T("What stops the game, what can go wrong in it, and what to do about it.") }), prog, out, body));
    if (!st.dir) return void NX.go("home");
    const bad = e => out.replaceChildren(NX.result(e.cancelled ? T("Cancelled. Nothing was changed.") : T("This did not work"), !!e.cancelled, e.cancelled ? null : h("p", { class: "note pre", text: say(e.message) })));
    const args = () => ({ pool: store.get("poolFile", "") || undefined, game: game || undefined }); let p;
    try { p = await NX.track(prog, T("Check The Database"), null, () => call("nxProblems", st.dir, args())); } catch (e) { return bad(e); } if (my !== seq || NX.page !== "fix") return;
    const picks = Object.fromEntries(p.problems.map(c => [c.id, c.recommended])), stops = p.problems.filter(c => c.level === "stop"), hand = stops.filter(c => c.recommended === "hand").length;
    const solve = async () => { const all = p.problems.every(c => picks[c.id] === c.recommended); out.replaceChildren(); let r; try { r = await NX.track(prog, T("Fix Problems"), null, () => callAs("", "nxSolve", st.dir, { picks, all, ...args() })); } catch (e) { bad(e); await APP.state(); return; } NX.busy = true; try { await APP.state(); await APP.reload(st.id ?? undefined).catch(() => {}); } finally { NX.busy = false; } await page(r); };
    const doIt = btn("Do All Recommended", solve, { class: "primary big" }), back = btn("Choose The Recommended Again", () => page());
    const same = () => { const is = p.problems.every(c => picks[c.id] === c.recommended); doIt.textContent = T(is ? "Do All Recommended" : "Do What Is Chosen"); doIt.classList.toggle("hide", !Object.values(picks).some(w => w !== "leave" && w !== "hand")); back.classList.toggle("hide", is); }; same();
    const pool = async () => { const f = await cm.pickOpen(T("Pool File"), [{ name: "CM Players And Staff Pool", extensions: ["cmpool"] }]); if (!f) return; try { await call("poolInfo", f); await call("poolClose"); store.set("poolFile", f); await page(); } catch (e) { bad(e); } };
    const pickGame = async () => { const d = await cm.pickFolder(T("Game Folder"), game || undefined); if (!d) return; try { const g = await call("nxGameCheck", d); if (g.why) throw new Error(g.why); game = g.data; store.set("fixGame", game); await page(); } catch (e) { bad(e); } };
    if (after) out.replaceChildren(NX.result(T("Done. Edit, Undo takes all of it back in one go."), true, h("ul", {}, ...after.notes.slice(0, 30).map(n => h("li", { text: say(n) })))));
    body.replaceChildren(...[h("div", { class: "advice" }, h("b", { text: T("What Is Recommended") }), h("p", { text: !p.problems.length ? T("Everything is in order.") : p.auto ? T("{0} of {1} findings are repaired in one go with the ways that are marked. Nothing is lost: Edit, Undo takes it all back.", num(p.auto), num(p.problems.length)) + (hand ? " " + T("{0} need you: open Edit Database.", num(hand)) : "") : hand ? T("{0} need you: open Edit Database.", num(hand)) : T("What is left does no harm.") }), h("div", { class: "btns" }, doIt, back, btn("Check Again", () => page()))),
      p.needsGame ? h("div", { class: "advice" }, h("b", { text: T("The Folder Of Your Game Helps") }), h("p", { text: T("Some of what stops the game can be completed from the original database of CM 01/02. Choose the folder of the game: it is only read.") }), h("div", { class: "btns" }, btn("Choose Folder…", pickGame))) : null,
      box("Check", h("p", { class: "note" + (stops.length ? " badlist" : " good"), text: stops.length ? T("{0} problems stop the game.", num(stops.length)) : "✓ " + T("Nothing stops the game.") }), h("div", { class: "checks", style: "margin-top:8px" }, ...p.problems.map(c => NX.finding(c, picks, same, pool))))].filter(Boolean));
  }
  NX.pages.fix = () => { if (!NX.busy) page().catch(APP.fail); };
})();
