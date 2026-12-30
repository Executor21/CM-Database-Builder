// The pieces that every page and window uses: texts in two languages, elements, the field with a search box, dialogs.
(function () {
  "use strict";
  const UI = window.UI = {};
  UI.lang = localStorage.getItem("lang") === "el" ? "el" : "en";
  /** the text in the chosen language; {0}, {1}... are filled in */
  const T = UI.T = (s, ...a) => { let t = UI.lang === "el" ? (window.LANG_EL[s] ?? s) : s; if (UI.lang === "el" && !(s in window.LANG_EL)) (UI.missing ??= new Set()).add(s); a.forEach((v, i) => { t = t.replaceAll("{" + i + "}", String(v)); }); return t; };
  const h = UI.h = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props ?? {})) { if (v === undefined || v === null || v === false) continue; if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "text") e.textContent = v; else if (k in e && k !== "list") e[k] = v; else e.setAttribute(k, v); }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c); return e;
  };
  UI.$ = id => document.getElementById(id);
  UI.num = n => Number(n).toLocaleString(UI.lang === "el" ? "el-GR" : "en-GB");
  /** a core call. label: what a write is about ("" for reading) */
  UI.callAs = async (label, fn, ...args) => { const r = await window.cm.call(label, fn, ...args); if (!r.ok) { if (/^CANCELLED/.test(r.error)) throw Object.assign(new Error(T("Cancelled. Nothing was changed.")), { cancelled: true }); throw new Error(r.error); } return r.result; };
  UI.call = (fn, ...args) => UI.callAs("", fn, ...args);
  /** core messages: the common ones have a Greek text */
  UI.say = t => { t = String(t ?? "").replace(/^Error: /, ""); const full = /^(.*?): (\{"club".*\})$/s.exec(t); if (full) try { const j = JSON.parse(full[2]); return T("{0} has no free place for this job ({1}): {2}. Give one of them another job or club first.", j.club, T(j.job), j.holders.join(", ")); } catch { /* as it is */ }
    if (!/^\w+\.\w/.test(t)) t = t.charAt(0).toUpperCase() + t.slice(1); if (UI.lang !== "el") return t; const greek = l => { for (const [re, by] of window.LANG_EL_PATTERNS) if (re.test(l)) return l.replace(re, by); return null; };
    return t.split("\n").map(l => { const row = /^row (\d+): (.*)$/i.exec(l), rest = row && greek(row[2]); return rest ? `Γραμμή ${row[1]}: ${rest}` : greek(l) ?? l; }).join("\n"); };
  /** a sentence as a title: every word with a capital; file names stay */
  UI.title = t => String(t).split(" ").map(w => (/^[a-z]\w*[._]\w/.test(w) ? w : w.replace(/^[("]?[a-zα-ωά-ώ]/, c => c.toUpperCase()))).join(" ");
  UI.plain = v => String(v ?? "").replace(/\s*\((?:id |#)\d+\)\s*$/, "");
  UI.idIn = v => { const m = /\((?:id |#)(\d+)\)\s*$/.exec(String(v ?? "")); return m ? Number(m[1]) : -1; };

  // ---------------------------------------------------------------- the list with a search box
  // The whole list is there from the start, with a scroll bar. Only the rows in sight are drawn and the rest comes a page at a time, so 140,000 people scroll like 200 nations.
  const ROW = 25, PAGE = 200;
  let pop = null;
  UI.closePop = () => { if (pop) { pop.box.remove(); pop = null; } };
  function openPop(anchor, kind, first, choose, cancel) {
    UI.closePop();
    const r = anchor.getBoundingClientRect(), w = Math.max(r.width, 380), q = h("input", { value: first ?? "", placeholder: T("Search…"), spellcheck: false }), space = h("div", { class: "popspace" }), list = h("div", { class: "poplist", tabIndex: -1 }, space), foot = h("div", { class: "popfoot" });
    const box = h("div", { class: "pop" }, q, list, foot); box.style.width = w + "px"; box.style.left = Math.max(6, Math.min(r.left, innerWidth - w - 8)) + "px";
    // below the field, above it when there is more room there, over it when both are too small
    const below = innerHeight - r.bottom - 9, above = r.top - 9, REST = 78, room = Math.max(below, above);
    if (room < REST + 8 * ROW) box.style.top = Math.max(6, innerHeight - REST - 12 * ROW - 6) + "px"; else if (below >= Math.min(above, REST + 12 * ROW)) box.style.top = r.bottom + 3 + "px"; else box.style.bottom = innerHeight - r.top + 3 + "px";
    list.style.maxHeight = (room < REST + 8 * ROW ? 12 : Math.min(18, Math.floor(((box.style.top ? below : above) - REST) / ROW))) * ROW + "px";
    document.body.append(box); const me = pop = { box, anchor }; let rows = [], total = 0, asked = new Set(), on = 0, seq = 0, timer = null, text = "", mouse = "";
    const page = (offset, t) => (typeof kind === "function" ? kind(t, offset) : UI.call("pickList", UI.dir(), kind, t, PAGE, offset));
    const fail = e => { foot.textContent = UI.say(e.message); };
    const draw = () => {
      const a = Math.max(0, Math.floor(list.scrollTop / ROW) - 4), b = Math.min(total, Math.ceil((list.scrollTop + list.clientHeight) / ROW) + 4), out = [];
      for (let i = a; i < b; i++) {
        const x = rows[i]; if (!x) { more(i); continue; }
        const d = h("div", { class: i === on ? "on" : "", title: x.info ? x.label + "\n" + x.info : x.label, onmousemove: e => { const at = e.clientX + "," + e.clientY; if (at === mouse) return; mouse = at; if (on !== i) { on = i; [...space.children].forEach(c => c.classList.toggle("on", c === d)); } }, onmousedown: e => { if (e.button === 0) take(x); } }, x.id >= 0 && h("em", { text: x.id }), x.label, x.info && h("i", { text: x.info }));
        d.style.top = i * ROW + "px"; out.push(d);
      }
      space.replaceChildren(...out);
    };
    // row 0 is "(None)": row i is entry i - 1 of the list
    const more = async i => {
      const p = Math.floor((i - 1) / PAGE), n = seq; if (asked.has(p)) return; asked.add(p);
      try { const res = await page(p * PAGE, text); if (n !== seq || pop !== me) return; res.rows.forEach((x, k) => { rows[p * PAGE + k + 1] = x; }); draw(); } catch (e) { if (n === seq && pop === me) fail(e); }
    };
    const mark = n => { on = Math.max(0, Math.min(total - 1, n)); const y = on * ROW; if (y < list.scrollTop) list.scrollTop = y; else if (y + ROW > list.scrollTop + list.clientHeight) list.scrollTop = y + ROW - list.clientHeight; draw(); };
    const take = x => { UI.closePop(); choose(x); };
    const load = async () => {
      const n = ++seq, t = q.value;
      try {
        const res = await page(0, t); if (n !== seq || pop !== me) return;
        text = t; asked = new Set([0]); rows = [{ value: "", label: T("(None)"), info: "", id: -1 }, ...res.rows]; total = res.total + 1;
        space.style.height = total * ROW + "px"; list.scrollTop = 0; foot.textContent = T("{0} found", UI.num(res.total)); mark(t.trim() && res.total ? 1 : 0);
      } catch (e) { if (n === seq && pop === me) fail(e); }
    };
    list.addEventListener("scroll", draw);
    box.addEventListener("mousedown", e => { if (e.target !== q) e.preventDefault(); });   // the scroll bar and the rows leave the cursor in the search box
    q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(load, 130); });
    q.addEventListener("keydown", e => {
      const step = Math.max(1, Math.floor(list.clientHeight / ROW) - 1), go = { ArrowDown: on + 1, ArrowUp: on - 1, PageDown: on + step, PageUp: on - step, ...(e.ctrlKey ? { Home: 0, End: total - 1 } : {}) }[e.key];
      if (go !== undefined) { e.preventDefault(); mark(go); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (rows[on]) take(rows[on]); } else if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); UI.closePop(); cancel?.(); } else if (e.key === "Tab") { UI.closePop(); cancel?.(); }
    });
    q.addEventListener("blur", () => setTimeout(() => { if (pop === me && !box.contains(document.activeElement)) UI.closePop(); }, 120));
    q.focus(); q.setSelectionRange(q.value.length, q.value.length); load();
  }
  /** A field that is chosen from a list with a search box: kind = a list of the database, or a function that gives { rows, total } for the typed text. o.go: a button that opens the chosen record. The value (e.g. "Name (id 12)") is in input.dataset.value. */
  UI.pick = (kind, value, o = {}) => {
    const input = h("input", { value: UI.plain(value), readOnly: true, class: "pickin", placeholder: o.placeholder ?? "", title: value ?? "" }); input.dataset.value = value ?? "";
    const set = x => { input.dataset.value = x.value; input.value = UI.plain(x.value); input.title = x.value; input.dispatchEvent(new Event("change", { bubbles: true })); input.focus(); goBtn && (goBtn.disabled = !x.value); };
    const open = first => openPop(wrap, kind, first, set, () => input.focus());
    input.addEventListener("click", () => open("")); input.addEventListener("keydown", e => { if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); e.stopPropagation(); if (input.dataset.value) set({ value: "" }); } else if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); open(""); } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); open(e.key); } });
    const goBtn = o.go ? h("button", { text: "→", title: T("Open"), disabled: !value, onclick: () => o.go(input.dataset.value) }) : null;
    const wrap = h("div", { class: "pick" }, input, h("button", { text: "▾", title: T("Choose From The List"), tabIndex: -1, onclick: () => open("") }), goBtn); wrap.input = input; return wrap;
  };
  UI.valueOf = i => (i.type === "checkbox" ? (i.checked ? "1" : "0") : i.dataset.value !== undefined ? i.dataset.value : i.value);

  // ---------------------------------------------------------------- dialogs
  const stack = [];
  UI.dialogOpen = () => stack.length > 0;
  /** o: title, text, fields, onchange(values, inputs), ok (label), run(values, d), danger, big, body (element), buttons [{label, run, left}], close (label), onclose */
  UI.dialog = o => {
    UI.closeTip?.();
    const inputs = {}, form = h("div", { class: "dlgform" }), was = document.activeElement;
    for (const f of o.fields ?? []) {
      let el;
      if (f.type === "pick") { el = UI.pick(f.kind, f.value, { placeholder: f.placeholder }); inputs[f.key] = el.input; }
      else if (f.type === "select") { el = h("select", {}, ...f.options.map(([v, l]) => h("option", { value: v, text: l }))); el.value = f.value ?? f.options[0][0]; inputs[f.key] = el; }
      else if (f.type === "check") { el = h("input", { type: "checkbox", checked: !!f.value }); inputs[f.key] = el; }
      else if (f.type === "range") { const a = h("input", { value: f.value?.[0] ?? "" }), b = h("input", { value: f.value?.[1] ?? "" }); inputs[f.key + "From"] = a; inputs[f.key + "To"] = b; el = h("div", { class: "two" }, a, T("To"), b); }
      else if (f.type === "path") { const i = h("input", { value: f.value ?? "" }); inputs[f.key] = i; el = h("div", { class: "path" }, i, h("button", { text: "…", title: T("Browse"), onclick: async () => { const v = f.folder ? await window.cm.pickFolder(T(f.label), i.value || undefined) : await window.cm.pickOpen(T(f.label), f.filters); if (v) { i.value = v; i.dispatchEvent(new Event("change", { bubbles: true })); } } })); }
      else { el = h("input", { value: f.value ?? "", placeholder: f.placeholder ?? "" }); inputs[f.key] = el; }
      const row = [h("label", { text: T(f.label) }), el]; if (f.show) row.forEach(x => (x.showIf = f.show)); form.append(...row);
    }
    const values = () => Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, UI.valueOf(i)]));
    const refresh = () => { const v = values(); for (const x of form.children) if (x.showIf) x.classList.toggle("hide", !x.showIf(v)); o.onchange?.(v, inputs); };
    form.addEventListener("change", refresh);
    const msg = h("div", { class: "dlgmsg" }), bar = h("progress", { class: "hide" }), stopBtn = h("button", { class: "hide", text: T("Cancel The Work"), onclick: () => { stopBtn.disabled = true; window.cm.cancel(); } }), okBtn = o.run ? h("button", { class: o.danger ? "danger" : "primary", text: T(o.ok ?? "OK") }) : null, closeBtn = h("button", { text: T(o.close ?? (o.run ? "Cancel" : "Close")) });
    // While it works: the bar moves and the seconds count, also when the core has nothing to report, so that nobody takes the program for stuck. Both stand above the buttons, always in view
    let step = "", since = 0; const tell = () => { const n = Math.floor((Date.now() - since) / 1000); if (d.busy && n > 2) stopBtn.classList.remove("hide"); if (!d.busy || !msg.className.includes("busy")) return; const [, k, of, t] = /^(\d+)\/(\d+) (.*)$/.exec(step) ?? []; msg.textContent = (t ? T("Step {0} of {1}: {2}…", k, of, T(t)) : T("Working…")) + (n > 1 ? "  " + `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}` : "") + (n > 9 ? "\n" + T("The program is working. Please do not close it.") : ""); };
    const d = { values, inputs, busy: false, msg, box: null,
      say(t, bad) { msg.className = "dlgmsg" + (bad ? " bad" : ""); msg.textContent = t; }, close() { if (d.busy) return; stack.splice(stack.indexOf(d), 1); back.remove(); UI.closePop(); was?.focus?.(); o.onclose?.(); },
      progress(p) { const s = /^\d+\/\d+ /.test(p.stage); if (s) step = p.stage; if (!step && p.total > 0 && p.done > 0) { bar.max = p.total; bar.value = p.done; } else bar.removeAttribute("value"); tell(); },
      async work(fn) { if (d.busy) return; d.busy = true; box.querySelectorAll("button").forEach(b => { b.wasOff = b.disabled; b.disabled = true; }); stopBtn.disabled = stopBtn.wasOff = false; msg.className = "dlgmsg busy"; step = ""; since = Date.now(); bar.removeAttribute("value"); bar.classList.remove("hide"); tell(); const clock = setInterval(tell, 500); try { const r = await fn(); if (r !== undefined && r !== null) d.say(r); else if (msg.className.includes("busy")) d.say(""); return true; } catch (e) { d.say(UI.say(e.message), true); return false; } finally { clearInterval(clock); d.busy = false; bar.classList.add("hide"); stopBtn.classList.add("hide"); box.querySelectorAll("button").forEach(b => { b.disabled = !!b.wasOff; }); } } };
    if (okBtn) okBtn.onclick = () => d.work(async () => { const r = await o.run(values(), d); if (r === true) setTimeout(() => d.close()); else if (closeBtn.textContent === T("Cancel")) closeBtn.textContent = T("Close"); return r === true ? undefined : r; });
    closeBtn.onclick = () => d.close();
    const left = (o.buttons ?? []).map(b => h("button", { text: T(b.label), onclick: () => d.work(() => b.run(values(), d)) }));
    const box = d.box = h("div", { class: "dlg" + (o.big ? " big" : ""), role: "dialog" }, h("div", { class: "dlghead", text: T(o.title) }), h("div", { class: "dlgbody" }, o.flow && UI.flow(...o.flow), o.text && h("div", { class: "dlgtext", text: o.text }), o.more && h("details", { class: "dlgmore" }, h("summary", { text: T("How It Works") }), ...o.more.split("\n").map(t => h("p", { class: "note", text: t }))), o.fields?.length ? form : null, o.body), h("div", { class: "dlgwork" }, bar, msg, stopBtn), h("div", { class: "dlgbtns" }, left.length ? h("div", { class: "left" }, ...left) : null, okBtn, closeBtn));
    const back = h("div", { class: "back" }, box); document.body.append(back); stack.push(d); refresh();
    box.addEventListener("keydown", e => { if (e.key === "Enter" && okBtn && !/BUTTON|TEXTAREA/.test(e.target.tagName) && !e.target.classList.contains("pickin")) { e.preventDefault(); if (!okBtn.disabled) okBtn.click(); } });
    (box.querySelector("input:not([type=checkbox]),select") ?? okBtn ?? closeBtn).focus(); return d;
  };
  document.addEventListener("keydown", e => { if (e.key === "Escape" && stack.length && !pop) { e.preventDefault(); stack[stack.length - 1].close(); } });
  document.addEventListener("scroll", e => { if (pop && !pop.box.contains(e.target)) UI.closePop(); }, true);
  /** a question with buttons; the answer is the index of the button (-1: closed) */
  UI.ask = (title, text, buttons, danger = -1, flow = null) => new Promise(res => {
    let done = false; const end = i => { if (!done) { done = true; res(i); } };
    const d = UI.dialog({ title, text, flow, close: buttons[buttons.length - 1], onclose: () => end(-1) });
    const place = d.box.querySelector(".dlgbtns"); buttons.slice(0, -1).reverse().forEach((b, k) => { const i = buttons.length - 2 - k; place.prepend(h("button", { text: T(b), class: i === danger ? "danger" : i === 0 && danger < 0 ? "primary" : "", onclick: () => { end(i); d.close(); } })); });
    place.querySelector("button").focus();
  });
  window.cm.onProgress(p => { const d = stack[stack.length - 1]; if (d?.busy) d.progress(p); else UI.progress?.(p); });

  /** a table: cols [{label, get, right, bad}], rows; click opens a row; marks: a Set of selected rows */
  UI.table = (cols, rows, o = {}) => {
    let sort = -1, desc = false; const body = h("tbody"), head = h("tr");
    const draw = () => {
      const l = rows.slice(); if (sort >= 0) l.sort((a, b) => { const x = cols[sort].get(a), y = cols[sort].get(b); return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * (desc ? -1 : 1); });
      body.replaceChildren(...l.map(r => { const tr = h("tr", { class: (o.click ? "click" : "") + (o.marks?.has(r) ? " sel" : ""), ondblclick: () => o.click?.(r) }, o.marks && h("td", {}, h("input", { type: "checkbox", checked: o.marks.has(r), onchange: e => { e.target.checked ? o.marks.add(r) : o.marks.delete(r); tr.classList.toggle("sel", e.target.checked); o.onmark?.(); } })), ...cols.map((c, i) => h("td", { class: (c.right ? "r" : "") + (c.bad?.(r) ? " bad" : "") }, i === 0 && o.click ? h("button", { class: "link", text: String(c.get(r) ?? ""), onclick: () => o.click(r) }) : String(c.get(r) ?? "")))); return tr; }));
    };
    if (o.marks) head.append(h("th", {}, h("input", { type: "checkbox", title: T("Select All"), onchange: e => { o.marks.clear(); if (e.target.checked) rows.forEach(r => o.marks.add(r)); draw(); o.onmark?.(); } })));
    cols.forEach((c, i) => head.append(h("th", { class: c.right ? "r" : "", text: T(c.label), onclick: () => { desc = sort === i ? !desc : !!c.right; sort = i; draw(); } }))); draw();
    return h("div", { class: "tablebox" }, h("table", {}, h("thead", {}, head), body));
  };
})();
