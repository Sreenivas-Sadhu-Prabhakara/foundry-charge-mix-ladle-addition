/* Screens. All arithmetic is in mix.js; everything typed is put on the page as text, never as HTML. */
(function () {
  "use strict";
  var KEY = "omsme-foundry-mix", M = window.Mix, panel = document.getElementById("panel"), msg = document.getElementById("store-msg");
  var st, tab = "materials", blocked = false, draft = null, gradeDraft = null, reading = {}, metalKg = "";

  /* ---- storage ---- */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { say("This browser does not allow saving. Nothing you enter will be kept."); }
    st = M.emptyState();
    if (raw === null) return;
    try { st = M.cleanState(JSON.parse(raw)); blocked = false; }
    catch (e) {
      blocked = true; // keep the unreadable data; do not save over it
      say("The data saved in this browser could not be read, so nothing is being saved now. Restore a backup under Saved recipes to replace it.");
    }
  }
  function say(t) { msg.textContent = t; }
  function save() {
    if (blocked) return false;
    try { localStorage.setItem(KEY, JSON.stringify(st)); return true; }
    catch (e) { say("Not saved: the browser refused to store the data. Download a backup now."); return false; }
  }
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY && e.key !== null) return;
    load(); draft = gradeDraft = null; say("The data was changed in another window, so this screen was reloaded."); render();
  });
  function newId() { return (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).replace(/[^a-z0-9]/g, ""); }

  /* ---- small DOM helpers ---- */
  function h(tag, props) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (k in el && k !== "list") el[k] = v;
      else if (v !== null && v !== false) el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) put(el, arguments[i]);
    return el;
  }
  function put(el, kid) {
    if (Array.isArray(kid)) kid.forEach(function (k) { put(el, k); });
    else if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  }
  function btn(text, cls, fn) { return h("button", { type: "button", className: "btn " + cls, onclick: fn }, text); }
  var uid = 0;
  function text(value, set, o) {
    return h("input", Object.assign({ type: "text", inputMode: "decimal", autocomplete: "off", maxLength: 60, value: value || "", oninput: function (e) { set(e.target.value); } }, o));
  }
  function field(label, hint, input) {
    input.id = input.id || "f" + (++uid);
    return h("div", { className: "field" }, h("label", { htmlFor: input.id }, label, hint ? h("span", { className: "hint" }, " " + hint) : null), input);
  }
  function select(value, options, set) {
    return h("select", { onchange: function (e) { set(e.target.value); } }, options.map(function (o) { return h("option", { value: o[0], selected: o[0] === value }, o[1]); }));
  }
  function table(label, head, rows) {
    return h("div", { className: "tw", tabIndex: 0, role: "region", "aria-label": label }, h("table", { className: "breakdown" },
      h("thead", {}, h("tr", {}, head.map(function (t) { return h("th", { scope: "col", className: t[0] === "#" ? "num" : "" }, t.replace("#", "")); }))), h("tbody", {}, rows)));
  }
  function td(x, cls) { return h("td", { className: cls || "" }, x); }
  function errorList(errs) { return h("div", { className: "errors", role: "alert" }, h("strong", {}, "Not calculated. Fix this first:"), h("ul", {}, errs.map(function (e) { return h("li", {}, e); }))); }
  function card() { var s = h("section", { className: "card" }); put(s, [].slice.call(arguments)); return s; }

  /* ---- words and numbers ---- */
  function elements() { return M.BASE.concat(st.extras); }
  function sym(cur) { return (cur || st.currency) === "PHP" ? "₱" : "₹"; }
  function group(s, cur) { // "1234567.50" -> 12,34,567.50 (India) or 1,234,567.50
    var p = s.split("."), i = p[0];
    i = (cur || st.currency) === "INR" && i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ",") + "," + i.slice(-3) : i.replace(/\B(?=(\d{3})+$)/g, ",");
    return i + (p[1] ? "." + p[1] : "");
  }
  function money(minor, cur) { return sym(cur) + group(M.fix(M.q(minor, 100), 2), cur); }
  function kg(v) { return M.trim(v); }
  /* Three decimals, or more when rounding would show an out-of-range value as equal to its limit. */
  function pct(v, limits) {
    var p = 3;
    while (p < 6 && (limits || []).some(function (l) { return M.cmp(v, l) !== 0 && M.fix(v, p) === M.fix(l, p); })) p++;
    return M.fix(v, p);
  }
  function when(d) { return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  function names(list) { return list.map(function (c) { return c.e; }).join(", "); }

  /* ---- 1 materials ---- */
  function blankMaterial() { return { id: newId(), name: "", place: "furnace", price: "", yield: "", an: {}, rec: {} }; }
  function materials() {
    var rows = st.materials.map(function (m) {
      var missing = elements().filter(function (e) { return M.blank(m.an[e]); });
      return h("tr", {}, td([m.name, h("span", { className: "sm" }, m.place === "ladle" ? "Ladle addition" : "Furnace charge")]),
        td(M.blank(m.price) ? "blank" : sym() + m.price, M.blank(m.price) ? "num blank" : "num"), td(M.blank(m.yield) ? "blank" : m.yield + "%", M.blank(m.yield) ? "num blank" : "num"),
        td([elements().filter(function (e) { return !M.blank(m.an[e]); }).map(function (e) { return e + " " + m.an[e]; }).join(" · "), missing.length ? h("span", { className: "sm" }, "Not entered: " + missing.join(", ")) : null]),
        td(h("div", { className: "btnrow tight" },
          h("button", { type: "button", className: "btn ghost small", "aria-label": "Edit " + m.name, onclick: function () { draft = JSON.parse(JSON.stringify(m)); render(); focusForm(); } }, "Edit"),
          h("button", { type: "button", className: "btn ghost small danger", "aria-label": "Delete " + m.name, onclick: function () {
            if (!confirm("Delete " + m.name + "? Saved recipes keep their own copy.")) return;
            st.materials = st.materials.filter(function (x) { return x !== m; }); if (draft && draft.id === m.id) draft = null; save(); render();
          } }, "Delete"))));
    });
    return [card(h("h2", {}, "Materials"),
      h("div", { className: "field" }, h("span", { className: "fine" }, "Currency (changes the sign only; prices are not converted)"),
        h("div", { className: "seg", role: "group", "aria-label": "Currency" }, [["INR", "₹ INR"], ["PHP", "₱ PHP"]].map(function (c) {
          return h("button", { type: "button", "aria-pressed": String(st.currency === c[0]), onclick: function () { st.currency = c[0]; save(); render(); } }, c[1]);
        }))),
      rows.length ? table("Materials", ["Material", "#Price per kg", "#Metal yield", "Analysis, %", ""], rows) : h("p", {}, "No materials yet. Add everything you can charge (pig iron, returns, steel scrap, alloys) and everything you add in the ladle."),
      ), materialForm()];
  }
  function focusForm() { var i = document.getElementById("m-name") || document.getElementById("g-name"); if (i) i.focus(); }
  function badNumbers(list) { return list.filter(function (x) { return !M.blank(x[1]) && (!M.num(x[1]) || (x[2] && M.cmp(M.num(x[1]), M.q(100)) > 0)); }).map(function (x) { return x[0] + ": “" + x[1] + "” is not a plain number" + (x[2] ? " from 0 to 100." : " (use a dot, no commas)."); }); }
  function materialForm() {
    if (!draft) draft = blankMaterial();
    var d = draft, isNew = !st.materials.some(function (m) { return m.id === d.id; }), errs = h("div", {}), ladle = d.place === "ladle";
    function per(what, obj) {
      return h("div", { className: "els" }, elements().map(function (e) { return field(e, "%", text(obj[e], function (v) { obj[e] = v; }, { ariaLabel: what + " of " + e + ", %" })); }));
    }
    return card(h("h2", {}, isNew ? "Add a material" : "Edit " + d.name),
      h("div", { className: "row2" }, field("Name", "", text(d.name, function (v) { d.name = v; }, { id: "m-name", inputMode: "text", placeholder: "Steel scrap, supplier A" })),
        field("Where it is added", "", select(d.place, [["furnace", "Furnace charge"], ["ladle", "Ladle addition"]], function (v) { d.place = v; render(); }))),
      h("div", { className: "row2" }, field("Price per kg, " + sym(), "delivered; the tonne price ÷ 1000", text(d.price, function (v) { d.price = v; })),
        field("Metal yield, %", "kg of liquid metal from 100 kg", text(d.yield, function (v) { d.yield = v; }))),
      h("h3", {}, "Analysis, % by weight"),
      h("p", { className: "fine" }, "From the supplier's certificate or your own test. Leave blank what you do not know. Type 0 only if it was tested or is known to be nil."),
      per("Analysis", d.an),
      ladle ? [h("h3", {}, "Ladle recovery, %"), h("p", { className: "fine" }, "How much of each element dissolves, from your own trials. Needed for every element with an analysis above 0. For the same alloy used in the furnace, add a second material."), per("Ladle recovery", d.rec)] : null,
      errs, h("div", { className: "btnrow" }, btn(isNew ? "Add material" : "Save changes", "primary", function () {
        d.name = d.name.trim();
        var bad = badNumbers([["Price", d.price], ["Metal yield", d.yield, 1]].concat(elements().map(function (e) { return ["Analysis of " + e, d.an[e], 1]; }), ladle ? elements().map(function (e) { return ["Ladle recovery of " + e, d.rec[e], 1]; }) : []));
        if (!d.name) bad.unshift("Enter a name.");
        if (st.materials.some(function (m) { return m.id !== d.id && m.name.toLowerCase() === d.name.toLowerCase(); })) bad.unshift("There is already a material with this name.");
        if (bad.length) { errs.replaceChildren(errorList(bad)); errs.querySelector("strong").textContent = "Not saved:"; return; }
        if (isNew) st.materials.push(d); else st.materials = st.materials.map(function (m) { return m.id === d.id ? d : m; });
        draft = null; save(); render(); focusForm();
      }), isNew ? null : btn("Cancel", "ghost", function () { draft = null; render(); })));
  }

  /* ---- 2 grades and furnace ---- */
  function grades() {
    if (!gradeDraft) gradeDraft = { id: newId(), name: "", rows: {} };
    var d = gradeDraft, isNew = !st.grades.some(function (g) { return g.id === d.id; }), errs = h("div", {}), extra = "";
    var list = st.grades.map(function (g) {
      return h("tr", {}, td(g.name), td(Object.keys(g.rows).filter(function (e) { return !M.blank(g.rows[e].max); }).map(function (e) { var r = g.rows[e]; return e + " " + (M.blank(r.min) ? "up to " : r.min + "–") + r.max + (M.blank(r.aim) ? "" : " (aim " + r.aim + ")"); }).join(" · ")),
        td(h("div", { className: "btnrow tight" },
          h("button", { type: "button", className: "btn ghost small", "aria-label": "Edit " + g.name, onclick: function () { gradeDraft = JSON.parse(JSON.stringify(g)); render(); focusForm(); } }, "Edit"),
          h("button", { type: "button", className: "btn ghost small danger", "aria-label": "Delete " + g.name, onclick: function () {
            if (!confirm("Delete the grade " + g.name + "? Saved recipes keep their own copy.")) return;
            st.grades = st.grades.filter(function (x) { return x !== g; }); if (d.id === g.id) gradeDraft = null; save(); render();
          } }, "Delete"))));
    });
    var gridRows = elements().map(function (e) {
      return h("tr", {}, h("th", { scope: "row" }, e), ["min", "aim", "max"].map(function (k) {
        return td(text((d.rows[e] || {})[k], function (v) { (d.rows[e] = d.rows[e] || { min: "", aim: "", max: "" })[k] = v; }, { ariaLabel: e + " " + k + ", %" }));
      }));
    });
    var used = st.grades.concat(d).reduce(function (o, g) { Object.keys(g.rows).forEach(function (e) { if (["min", "aim", "max"].some(function (k) { return !M.blank(g.rows[e][k]); })) o[e] = 1; }); return o; }, {});
    var exErr = h("div", { className: "errors", role: "alert" });
    return [card(h("h2", {}, "Grades"),
      list.length ? table("Grades", ["Grade", "Range, %", ""], list) : h("p", {}, "No grades yet."),
      h("h3", {}, isNew ? "Add a grade" : "Edit " + d.name),
      field("Grade name", "", text(d.name, function (v) { d.name = v; }, { id: "g-name", inputMode: "text" })),
      h("p", { className: "fine" }, "Take the range from your customer or the standard you work to. Leave min blank for “up to”. The aim is what the ladle correction works towards. An element left wholly blank is not checked, and every result says so."),
      table("Range for each element", ["Element", "Min %", "Aim %", "Max %"], gridRows), errs,
      h("div", { className: "btnrow" }, btn(isNew ? "Add grade" : "Save changes", "primary", function () {
        var bad = []; d.name = d.name.trim();
        if (!d.name) bad.push("Enter a grade name.");
        if (st.grades.some(function (g) { return g.id !== d.id && g.name.toLowerCase() === d.name.toLowerCase(); })) bad.push("There is already a grade with this name.");
        M.gradeRows(d, bad);
        if (bad.length) { errs.replaceChildren(errorList(bad)); errs.querySelector("strong").textContent = "Not saved:"; return; }
        if (isNew) st.grades.push(d); else st.grades = st.grades.map(function (g) { return g.id === d.id ? d : g; });
        gradeDraft = null; save(); render(); focusForm();
      }), isNew ? null : btn("Cancel", "ghost", function () { gradeDraft = null; render(); })),
      h("h3", {}, "Other elements"),
      h("p", { className: "fine" }, "For ductile iron or non-ferrous metal, add the symbols you control, such as Mg, Ni or Zn."),
      h("div", { className: "row2" }, field("Element symbol", "", text("", function (v) { extra = v.trim(); }, { inputMode: "text", maxLength: 2 })),
        h("div", { className: "btnrow end" }, btn("Add element", "ghost", function () {
          if (!M.symbol(extra)) { exErr.textContent = "Type a symbol such as Mg: a capital letter, then a small one."; return; }
          if (elements().indexOf(extra) >= 0) { exErr.textContent = extra + " is already there."; return; }
          st.extras.push(extra); save(); render();
        }), st.extras.filter(function (e) { return !used[e]; }).map(function (e) { return btn("Remove " + e, "ghost", function () { st.extras = st.extras.filter(function (x) { return x !== e; }); save(); render(); }); }))), exErr),
    card(h("h2", {}, "Furnace losses and pick-up"),
      h("p", { className: "fine" }, "From your own past heats; “How it works” shows how to find them. Recovery is the share of the charged element that is still there at tapping. Pick-up is the percentage points the melt gains; type 0 if none. Changes are kept as you type."),
      table("Furnace losses", ["Element", "Recovery %", "Pick-up, % points"], elements().map(function (e) {
        return h("tr", {}, h("th", { scope: "row" }, e), ["rec", "pick"].map(function (k) {
          return td(text((st.furnace[e] || {})[k], function (v) { (st.furnace[e] = st.furnace[e] || { rec: "", pick: "" })[k] = v; save(); }, { ariaLabel: (k === "rec" ? "Furnace recovery of " : "Pick-up of ") + e }));
        }));
      })))];
  }

  /* ---- shared by charge and ladle ---- */
  function picker(place, use, touched) {
    var list = st.materials.filter(function (m) { return m.place === place; });
    if (!list.length) return h("p", {}, "No " + (place === "ladle" ? "ladle additions" : "furnace materials") + " yet. Add them under Materials.");
    return table("Materials for this heat", ["Use", "Material", "At least, kg", "At most, kg"], list.map(function (m) {
      var u = use[m.id] = use[m.id] || { on: false, min: "", max: "" };
      return h("tr", {}, td(h("input", { type: "checkbox", checked: u.on, ariaLabel: "Use " + m.name, onchange: function (e) { u.on = e.target.checked; touched(); } }), "pick"), td(m.name),
        td(text(u.min, function (v) { u.min = v; touched(); }, { ariaLabel: m.name + ", at least, kg" })), td(text(u.max, function (v) { u.max = v; touched(); }, { ariaLabel: m.name + ", at most, kg" })));
    }));
  }
  function ticked(place, use) {
    return st.materials.filter(function (m) { return m.place === place && use[m.id] && use[m.id].on; }).map(function (m) { return { m: m, min: use[m.id].min, max: use[m.id].max }; });
  }
  function gradePick(o, touched) {
    return field("Grade", "", select(o.grade, [["", "Choose a grade"]].concat(st.grades.map(function (g) { return [g.id, g.name]; })), function (v) { o.grade = v; touched(); }));
  }
  function verdict(cls, head, lines) { return h("div", { className: "verdict " + cls }, h("strong", {}, head), lines.filter(Boolean).map(function (l) { return h("p", {}, l); })); }
  function stateCell(c) { return td(h("span", { className: "state " + (c.state === "in" ? "in" : "outr") }, c.state === "in" ? "In range" : c.state === "high" ? "OUT: too high" : "OUT: too low")); }
  function rangeText(c) { return (c.min.n === 0n ? "up to " : M.trim(c.min) + "–") + M.trim(c.max); }
  function uncheckedLine(r) { return r.unchecked.length ? "Not checked, because the grade has no range for them: " + r.unchecked.join(", ") + "." : null; }
  function lineTable(r, cur, total) {
    return table("Weights", ["Material", "#Weigh, kg", "#Share", "#Cost"], r.lines.map(function (l) {
      return h("tr", { className: l.kg.n === 0n ? "zero" : "" }, td(l.m.name), td(kg(l.kg), "num"), td(r.charged.n === 0n ? "–" : M.fix(M.div(M.mul(l.kg, M.q(100)), r.charged), 1) + "%", "num"), td(money(l.cost, cur), "num"));
    }).concat(h("tr", { className: "total" }, td(total), td(kg(r.charged), "num"), td(""), td(money(r.cost, cur), "num"))));
  }

  /* A finished result stands only for the inputs it came from: any later change wipes it. */
  function resultBox() {
    var box = h("div", { className: "resultbox", "aria-live": "polite" });
    return { el: box, clear: function () { if (box.childNodes.length) box.replaceChildren(card(h("p", { className: "stale" }, "You changed an input, so the last result was removed. Calculate again."))); },
      show: function (x) { box.replaceChildren(x); box.scrollIntoView(); } };
  }

  /* ---- 3 charge ---- */
  function chargeResult(r, src, saved) {
    var cur = src.currency, ok = r.status === "ok";
    var above = r.chem.filter(function (c) { return c.aim && c.state === "in" && M.cmp(c.val, c.aim) > 0; });
    return [verdict(ok ? "good" : "bad", ok ? "Recipe: " + money(r.cost, cur) + " for " + M.fix(r.metal, 1) + " kg of liquid metal" : "Not a usable recipe: out of range at these weights",
      [ok ? sym(cur) + group(M.fix(M.div(M.q(r.cost, 100), r.metal), 2), cur) + " per kg of liquid metal. " + (saved ? "" : "Cheapest mix for these prices, limits and margin.") : "The exact mix fits, but rounding to your " + src.step + " kg weighing step moves " + names(r.out) + " out. Use a finer step or a larger margin.",
        r.thin.length ? "Rounding to your " + src.step + " kg weighing step used up part of the safety margin for " + names(r.thin) + ". A finer step keeps it." : null,
        uncheckedLine(r), above.length ? "Predicted above aim: " + names(above) + ". That is in range, but a ladle addition cannot lower it." : null]),
      h("p", { className: "meta" }, "Grade " + src.grade.name + " · asked for " + src.tapKg + " kg · weighing step " + src.step + " kg · margin " + src.margin + "% · " + (saved ? "saved " : "calculated ") + when(saved ? new Date(src.savedAt) : new Date())),
      lineTable(r, cur, "Total charged"), h("h3", {}, "Predicted analysis at these weights"),
      table("Predicted analysis", ["Element", "Result", "#Predicted %", "#Range %", "#Aim %"], r.chem.map(function (c) {
        return h("tr", {}, h("th", { scope: "row" }, c.e), stateCell(c), td(pct(c.val, [c.min, c.max]), "num"), td(rangeText(c), "num"), td(c.aim ? M.trim(c.aim) : "–", "num"));
      })), h("p", { className: "fine" }, "A prediction from the analyses, recoveries and yields you entered. Take a spectrometer sample before tapping.")];
  }
  function charge() {
    var H = st.heat, box = resultBox();
    function touched() { save(); box.clear(); }
    function set(k) { return function (v) { H[k] = v; touched(); }; }
    function go() {
      var g = st.grades.find(function (x) { return x.id === H.grade; });
      if (!g) { box.show(card(errorList(["Choose a grade."]))); return; }
      var src = JSON.parse(JSON.stringify({ currency: st.currency, grade: M.fullGrade(g, elements()), furnace: st.furnace, tapKg: H.tapKg, step: H.step, margin: H.margin, items: ticked("furnace", H.use) }));
      var r = M.solveCharge(src);
      if (r.errors) { box.show(card(errorList(r.errors))); return; }
      if (r.status === "none") {
        box.show(card(verdict("bad", "No recipe", [r.reason, r.marginOnly ? "Lower the margin, or add a material." : r.misses.length ? "Change a range, a limit, or the materials." : null]),
          r.misses.length ? [h("h3", {}, "Nearest mix still misses"), h("ul", {}, r.misses.map(function (m) {
            return h("li", {}, m.e + ": " + pct(m.val, [m.working]) + "%, " + (m.high ? "above" : "below") + " " + (M.cmp(m.working, m.limit) ? "the " + M.trim(m.working) + "% you get with the margin (limit " + M.trim(m.limit) + "%)" : "the " + M.trim(m.limit) + "% limit"));
          }))] : null)); return;
      }
      var note = h("span", { role: "status" });
      var saveBtn = btn("Save recipe for this grade", "primary", function () {
        st.recipes.unshift(Object.assign({ id: newId(), savedAt: new Date().toISOString() }, src, { items: src.items.map(function (it, i) { return Object.assign({ kg: M.trim(r.lines[i].kg) }, it); }) }));
        if (save()) { saveBtn.disabled = true; note.textContent = "Saved under Saved recipes."; } else { st.recipes.shift(); note.textContent = "Not saved. See the message at the top."; }
      });
      box.show(card(h("h2", {}, "Furnace charge"), chargeResult(r, src),
        h("div", { className: "btnrow" }, r.status === "ok" ? saveBtn : null, btn("Print", "ghost", function () { window.print(); }), note)));
    }
    var form = card(h("h2", {}, "This heat"),
      h("div", { className: "row2" }, gradePick(H, touched), field("Liquid metal wanted, kg", "", text(H.tapKg, set("tapKg")))),
      h("div", { className: "row2" }, field("Weighing step, kg", "smallest step you weigh to", text(H.step, set("step"))), field("Safety margin, % of each range", "0 to 49", text(H.margin, set("margin")))),
      h("p", { className: "fine" }, "A margin of 10 keeps every element a tenth of its range away from the limits. 10 is only a starting value; choose your own."),
      h("h3", {}, "Materials you can charge today"),
      h("p", { className: "fine" }, "“At most” is the stock you have or the most you allow; blank means no limit. “At least” is what you want to use up. If there is metal left in the furnace, see “How it works” first."),
      picker("furnace", H.use, touched), h("div", { className: "btnrow" }, btn("Find the cheapest charge", "primary", go)));
    form.classList.add("noprint");
    return [form, box.el];
  }

  /* ---- 4 ladle ---- */
  function ladle() {
    var Ld = st.ladle, box = resultBox(), rows = h("div", { className: "els" });
    function touched() { save(); box.clear(); }
    function grade() { return st.grades.find(function (x) { return x.id === Ld.grade; }); }
    function readings() {
      var g = grade();
      rows.replaceChildren.apply(rows, g ? M.gradeRows(g, []).map(function (r) {
        return field(r.e, r.aim ? "aim " + M.trim(r.aim) : "no aim", text(reading[r.e], function (v) { reading[r.e] = v; box.clear(); }, { ariaLabel: "Reading of " + r.e + ", %" }));
      }) : [h("p", {}, "Choose a grade first.")]);
    }
    function go() {
      var g = grade();
      if (!g) { box.show(card(errorList(["Choose a grade."]))); return; }
      var r = M.solveLadle({ grade: M.fullGrade(g, elements()), items: ticked("ladle", Ld.use), metalKg: metalKg, step: Ld.step, reading: reading });
      if (r.errors) { box.show(card(errorList(r.errors))); return; }
      function off(list) { return list.map(function (c) { return c.e + " by " + pct(c.off.n < 0n ? M.sub(M.q(0), c.off) : c.off) + " points"; }).join(", "); }
      var due = r.chem.filter(function (c) { return c.byRounding; }), rest = r.chem.filter(function (c) { return !c.byRounding; }), out = r.out.length;
      var high = rest.filter(function (c) { return c.state === "high"; }), above = rest.filter(function (c) { return c.state === "in" && c.reach === "above"; }), below = rest.filter(function (c) { return c.reach === "below"; });
      box.show(card(h("h2", {}, "Ladle additions"),
        verdict(out ? "bad" : due.length || above.length || below.length ? "warnv" : "good", out ? (r.status === "out" ? "Out of range even after the additions: " : "Out of range at these rounded weights: ") + names(r.out) : r.none ? (due.length ? "Your weighing step is too coarse for this ladle" : "No addition needed" + (above.length || below.length ? " or possible" : "")) : "Add " + r.lines.filter(function (l) { return l.kg.n; }).map(function (l) { return kg(l.kg) + " kg " + l.m.name; }).join(", "),
          [due.length ? "The exact additions would bring " + names(due) + " to where it should be, but rounding to your " + Ld.step + " kg weighing step does not. Use a finer step." : null,
            r.status === "out" ? "Additions with the ticked materials and limits do not bring this metal into range. Settle that before you spend alloy on it." : null,
            high.length ? "Too high: " + names(high) + ". An addition cannot take an element out. Correct it in the furnace with low-" + high[0].e + " metal and sample again." : null,
            above.length ? "In range but above aim: " + off(above) + ". An addition cannot lower it." : null,
            below.length ? "Short of aim: " + off(below) + ". No ticked material can raise it further within its “at most” limit without upsetting another element more." : null, uncheckedLine(r)]),
        h("p", { className: "meta" }, "Grade " + g.name + " · " + metalKg + " kg in the ladle, " + M.fix(r.metal, 1) + " kg after additions · weighing step " + Ld.step + " kg · calculated " + when(new Date())),
        lineTable(r, st.currency, "Total added"), h("h3", {}, "Analysis before and after"),
        table("Analysis before and after", ["Element", "Result", "#Reading %", "#After %", "#Aim %", "#Range %"], r.chem.map(function (c) {
          return h("tr", {}, h("th", { scope: "row" }, c.e), stateCell(c), td(M.trim(c.read), "num"), td(pct(c.val, [c.min, c.max]), "num"), td(c.aim ? M.trim(c.aim) : "–", "num"), td(rangeText(c), "num"));
        })), h("p", { className: "fine" }, "“After” is a prediction at the rounded weights, using your ladle recoveries. Take a second sample before you pour."),
        h("div", { className: "btnrow" }, btn("Print", "ghost", function () { window.print(); }))));
    }
    readings();
    var form = card(h("h2", {}, "Reading before tapping"),
      h("div", { className: "row2" }, gradePick(Ld, function () { touched(); readings(); }), field("Metal in the ladle, kg", "the metal you will treat, not the furnace size", text(metalKg, function (v) { metalKg = v; box.clear(); }))),
      h("h3", {}, "Spectrometer reading, %"), rows,
      h("p", { className: "fine" }, "The reading and the metal weight are not kept when you close the page, so an old reading cannot be used by mistake."),
      h("h3", {}, "Additions you can make"),
      h("p", { className: "fine" }, "“At most” is needed: cold additions take heat out of the ladle. For an inoculant or nodulariser you always add, put the same weight in both boxes and it will be counted."),
      picker("ladle", Ld.use, touched), h("div", { className: "row2" }, field("Weighing step, kg", "smallest step you weigh to", text(Ld.step, function (v) { Ld.step = v; touched(); }))),
      h("div", { className: "btnrow" }, btn("Work out the additions", "primary", go)));
    form.classList.add("noprint");
    return [form, box.el];
  }

  /* ---- saved recipes and backup ---- */
  var openId = null;
  function recipes() {
    var fileErr = h("div", { className: "errors", role: "alert" }), out = [];
    var list = st.recipes.slice().sort(function (a, b) { return a.grade.name.localeCompare(b.grade.name) || b.savedAt.localeCompare(a.savedAt); });
    out.push(card(h("h2", {}, "Saved recipes"), list.length ? table("Saved recipes", ["Grade", "Saved", "#Metal, kg", "Since then", ""], list.map(function (r) {
      var ch = M.changed(r, st);
      return h("tr", {}, td(r.grade.name), td(when(new Date(r.savedAt))), td(r.tapKg, "num"), td(ch.length ? "Changed" : "No change", ch.length ? "blank" : ""),
        td(h("div", { className: "btnrow tight" }, h("button", { type: "button", className: "btn ghost small", "aria-label": "Open " + r.grade.name + ", " + when(new Date(r.savedAt)), onclick: function () { openId = r.id; render(); document.getElementById("opened").scrollIntoView(); } }, "Open"),
          h("button", { type: "button", className: "btn ghost small danger", "aria-label": "Delete " + r.grade.name + ", " + when(new Date(r.savedAt)), onclick: function () { if (!confirm("Delete this saved recipe?")) return; st.recipes = st.recipes.filter(function (x) { return x !== r; }); save(); render(); } }, "Delete"))));
    })) : h("p", {}, "No recipes yet. Save one from Charge mix.")));
    out[0].classList.add("noprint");
    var r = st.recipes.find(function (x) { return x.id === openId; });
    if (r) {
      var v = M.reviewRecipe(r), ch = M.changed(r, st);
      out.push(h("section", { className: "card", id: "opened" }, h("h2", {}, "Saved recipe: " + r.grade.name),
        ch.length ? verdict("warnv", "Your data has changed since this was saved", ["Changed: " + ch.join("; ") + ".", "The figures below are the old ones. Solve again before you charge."]) : null,
        v.errors ? errorList(v.errors) : chargeResult(v, r, true),
        h("div", { className: "btnrow" }, btn("Solve again with today's data", ch.length ? "primary" : "ghost", function () {
          st.heat = { grade: r.grade.id, tapKg: r.tapKg, step: r.step, margin: r.margin, use: {} };
          r.items.forEach(function (it) { st.heat.use[it.m.id] = { on: true, min: it.min, max: it.max }; });
          save(); tab = "charge"; render();
        }), btn("Print", "ghost", function () { window.print(); }))));
    }
    var back = card(h("h2", {}, "Backup"), h("p", { className: "fine" }, "Everything is kept only in this browser. The backup file holds your prices and recipes, so share it with care."),
      h("div", { className: "btnrow" }, btn("Download backup", "ghost", function () {
        var a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], { type: "application/json" })), download: "foundry-backup-" + new Date().toISOString().slice(0, 10) + ".json" });
        a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      }), h("label", { className: "btn ghost filebtn" }, "Restore a backup", h("input", { type: "file", accept: ".json,application/json", onchange: function (e) {
        var f = e.target.files[0]; if (!f) return;
        f.text().then(function (t) {
          var next = M.cleanState(JSON.parse(t));
          if (!confirm("Replace everything in this browser with the backup (materials: " + next.materials.length + ", grades: " + next.grades.length + ", recipes: " + next.recipes.length + ")?")) return;
          st = next; blocked = false; draft = gradeDraft = openId = null; say(""); save(); render();
        }).catch(function (x) { fileErr.textContent = "Not restored. " + (x instanceof SyntaxError ? "This is not a backup file." : x.message); }).then(function () { e.target.value = ""; });
      } }))), fileErr);
    back.classList.add("noprint"); out.push(back);
    return out;
  }

  /* ---- tabs ---- */
  var screens = { materials: materials, grades: grades, charge: charge, ladle: ladle, recipes: recipes };
  function render() {
    document.querySelectorAll("[data-tab]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.tab === tab)); });
    document.getElementById("help").hidden = tab !== "help";
    panel.replaceChildren.apply(panel, screens[tab] ? screens[tab]() : []);
  }
  document.querySelectorAll("[data-tab]").forEach(function (b) { b.addEventListener("click", function () { tab = b.dataset.tab; render(); }); });
  load(); render();
})();
