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
  UI.callAs = async (label, fn, ...args) => { const r = await window.cm.call(label, fn, ...args); if (!r.ok) throw new Error(r.error); return r.result; };
  UI.call = (fn, ...args) => UI.callAs("", fn, ...args);
  /** core messages: the common ones have a Greek text */
  UI.say = t => { t = String(t ?? "").replace(/^Error: /, ""); const full = /^(.*?): (\{"club".*\})$/s.exec(t); if (full) try { const j = JSON.parse(full[2]); return T("{0} has no free place for this job ({1}): {2}. Give one of them another job or club first.", j.club, T(j.job), j.holders.join(", ")); } catch { /* as it is */ }
    if (!/^\w+\.\w/.test(t)) t = t.charAt(0).toUpperCase() + t.slice(1); if (UI.lang !== "el") return t; return t.split("\n").map(l => { for (const [re, by] of window.LANG_EL_PATTERNS) if (re.test(l)) return l.replace(re, by); return l; }).join("\n"); };
  /** a sentence as a title: every word with a capital; file names stay */
  UI.title = t => String(t).split(" ").map(w => (/^[a-z]\w*[._]\w/.test(w) ? w : w.replace(/^[("]?[a-zα-ωά-ώ]/, c => c.toUpperCase()))).join(" ");
  UI.plain = v => String(v ?? "").replace(/\s*\((?:id |#)\d+\)\s*$/, "");
  UI.idIn = v => { const m = /\((?:id |#)(\d+)\)\s*$/.exec(String(v ?? "")); return m ? Number(m[1]) : -1; };

  // ---------------------------------------------------------------- the list with a search box
  let pop = null;
  UI.closePop = () => { if (pop) { pop.box.remove(); pop = null; } };
  function openPop(anchor, kind, first, choose, cancel) {
    UI.closePop();
    const r = anchor.getBoundingClientRect(), w = Math.max(r.width, 380), q = h("input", { value: first ?? "", placeholder: T("Search…"), spellcheck: false }), list = h("div", { class: "poplist" }), foot = h("div", { class: "popfoot" });
    const box = h("div", { class: "pop" }, q, list, foot); box.style.width = w + "px"; box.style.left = Math.min(r.left, innerWidth - w - 8) + "px";
    if (r.bottom + 370 < innerHeight) box.style.top = r.bottom + 3 + "px"; else if (r.top > 370) box.style.bottom = innerHeight - r.top + 3 + "px"; else box.style.top = Math.max(6, innerHeight - 376) + "px";
    document.body.append(box); const me = pop = { box, anchor }; let rows = [], on = 0, seq = 0, timer = null;
    const mark = n => { on = Math.max(0, Math.min(rows.length - 1, n)); [...list.children].forEach((d, i) => d.classList.toggle("on", i === on)); list.children[on]?.scrollIntoView({ block: "nearest" }); };
    const take = x => { UI.closePop(); choose(x); };
    const load = async () => {
      const n = ++seq;
      try {
        const res = typeof kind === "function" ? kind(q.value) : await UI.call("pickList", UI.dir(), kind, q.value, 80); if (n !== seq || pop !== me) return;
        rows = [{ value: "", label: T("(None)"), info: "", id: -1 }, ...res.rows]; list.replaceChildren(...rows.map((x, i) => h("div", { onmousemove: () => { if (on !== i) mark(i); }, onmousedown: e => { e.preventDefault(); take(x); } }, x.id >= 0 && h("em", { text: x.id }), x.label, x.info && h("i", { text: x.info }))));
        foot.textContent = res.total > res.rows.length ? T("{0} of {1}: type more letters to find the rest", UI.num(res.rows.length), UI.num(res.total)) : T("{0} found", UI.num(res.total)); mark(q.value.trim() && res.rows.length ? 1 : 0);
      } catch (e) { foot.textContent = UI.say(e.message); }
    };
    q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(load, 130); });
    q.addEventListener("keydown", e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { mark(on + (e.key === "ArrowDown" ? 1 : -1)); e.preventDefault(); } else if (e.key === "PageDown" || e.key === "PageUp") { mark(on + (e.key === "PageDown" ? 10 : -10)); e.preventDefault(); }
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
    const msg = h("div", { class: "dlgmsg" }), bar = h("progress", { class: "hide" }), okBtn = o.run ? h("button", { class: o.danger ? "danger" : "primary", text: T(o.ok ?? "OK") }) : null, closeBtn = h("button", { text: T(o.close ?? (o.run ? "Cancel" : "Close")) });
    const d = { values, inputs, busy: false, msg, box: null,
      say(t, bad) { msg.className = "dlgmsg" + (bad ? " bad" : ""); msg.textContent = t; }, close() { if (d.busy) return; stack.splice(stack.indexOf(d), 1); back.remove(); UI.closePop(); was?.focus?.(); o.onclose?.(); },
      progress(p) { bar.classList.remove("hide"); if (p.total > 0) { bar.max = p.total; bar.value = p.done; } else bar.removeAttribute("value"); },
      async work(fn) { if (d.busy) return; d.busy = true; box.querySelectorAll("button").forEach(b => { b.wasOff = b.disabled; b.disabled = true; }); msg.className = "dlgmsg busy"; msg.textContent = T("Working…"); try { const r = await fn(); if (r !== undefined && r !== null) d.say(r); else if (msg.className.includes("busy")) d.say(""); return true; } catch (e) { d.say(UI.say(e.message), true); return false; } finally { d.busy = false; bar.classList.add("hide"); box.querySelectorAll("button").forEach(b => { b.disabled = !!b.wasOff; }); } } };
    if (okBtn) okBtn.onclick = () => d.work(async () => { const r = await o.run(values(), d); if (r === true) setTimeout(() => d.close()); else if (closeBtn.textContent === T("Cancel")) closeBtn.textContent = T("Close"); return r === true ? undefined : r; });
    closeBtn.onclick = () => d.close();
    const left = (o.buttons ?? []).map(b => h("button", { text: T(b.label), onclick: () => d.work(() => b.run(values(), d)) }));
    const box = d.box = h("div", { class: "dlg" + (o.big ? " big" : ""), role: "dialog" }, h("div", { class: "dlghead", text: T(o.title) }), h("div", { class: "dlgbody" }, o.text && h("div", { class: "dlgtext", text: o.text }), o.fields?.length ? form : null, o.body, bar, msg), h("div", { class: "dlgbtns" }, left.length ? h("div", { class: "left" }, ...left) : null, okBtn, closeBtn));
    const back = h("div", { class: "back" }, box); document.body.append(back); stack.push(d); refresh();
    box.addEventListener("keydown", e => { if (e.key === "Enter" && okBtn && !/BUTTON|TEXTAREA/.test(e.target.tagName) && !e.target.classList.contains("pickin")) { e.preventDefault(); if (!okBtn.disabled) okBtn.click(); } });
    (box.querySelector("input:not([type=checkbox]),select") ?? okBtn ?? closeBtn).focus(); return d;
  };
  document.addEventListener("keydown", e => { if (e.key === "Escape" && stack.length && !pop) { e.preventDefault(); stack[stack.length - 1].close(); } });
  document.addEventListener("scroll", e => { if (pop && !pop.box.contains(e.target)) UI.closePop(); }, true);
  /** a question with buttons; the answer is the index of the button (-1: closed) */
  UI.ask = (title, text, buttons, danger = -1) => new Promise(res => {
    let done = false; const end = i => { if (!done) { done = true; res(i); } };
    const d = UI.dialog({ title, text, close: buttons[buttons.length - 1], onclose: () => end(-1) });
    const place = d.box.querySelector(".dlgbtns"); buttons.slice(0, -1).reverse().forEach((b, k) => { const i = buttons.length - 2 - k; place.prepend(h("button", { text: T(b), class: i === danger ? "danger" : i === 0 && danger < 0 ? "primary" : "", onclick: () => { end(i); d.close(); } })); });
    place.querySelector("button").focus();
  });
  window.cm.onProgress(p => { const d = stack[stack.length - 1]; if (d?.busy) d.progress(p); });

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
