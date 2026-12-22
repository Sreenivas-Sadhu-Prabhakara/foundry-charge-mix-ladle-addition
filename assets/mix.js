/* Charge-mix and ladle-addition arithmetic. Pure functions, no DOM, exact fractions (BigInt) throughout.
   Every weight is in kg, every analysis in % by weight, every price in currency per kg. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Mix = factory();
})(this, function () {
  "use strict";
  var BASE = ["C", "Si", "Mn", "S", "P", "Cu", "Cr"];

  /* ---- exact fractions ---- */
  function gcd(a, b) { if (a < 0n) a = -a; while (b) { var t = a % b; a = b; b = t; } return a; }
  function q(n, d) {
    n = BigInt(n); d = d === undefined ? 1n : BigInt(d);
    if (d < 0n) { n = -n; d = -d; }
    var g = gcd(n, d);
    return { n: n / g, d: d / g };
  }
  var ZERO = q(0), HUNDRED = q(100);
  function add(a, b) { return q(a.n * b.d + b.n * a.d, a.d * b.d); }
  function sub(a, b) { return q(a.n * b.d - b.n * a.d, a.d * b.d); }
  function mul(a, b) { return q(a.n * b.n, a.d * b.d); }
  function div(a, b) { return q(a.n * b.d, a.d * b.n); }
  function cmp(a, b) { var x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0; }
  function floor(a) { var f = a.n / a.d; return a.n < 0n && f * a.d !== a.n ? f - 1n : f; }
  function ceil(a) { return -floor(q(-a.n, a.d)); }
  /* Half away from zero, on the magnitude: 0.125 -> 0.13, -0.125 -> -0.13. */
  function round(a) { var m = a.n < 0n ? -a.n : a.n, r = (2n * m + a.d) / (2n * a.d); return a.n < 0n ? -r : r; }
  function fix(a, places) {
    var s = round(mul(a, q(10n ** BigInt(places)))), neg = s < 0n, t = (neg ? -s : s).toString().padStart(places + 1, "0");
    return (neg ? "-" : "") + (places ? t.slice(0, -places) + "." + t.slice(-places) : t);
  }
  /* A plain decimal as typed, or null. No commas, signs or exponents: "3,4" and "1e3" are refused, not guessed at. */
  function num(s) {
    s = String(s === undefined || s === null ? "" : s).trim();
    if (!/^(\d{1,9}(\.\d{0,6})?|\.\d{1,6})$/.test(s)) return null;
    var p = s.split("."), f = p[1] || "";
    return q(BigInt((p[0] || "0") + f), 10n ** BigInt(f.length));
  }
  function blank(s) { return String(s === undefined || s === null ? "" : s).trim() === ""; }
  /* Read one field; every problem is pushed to errs in words the user can act on. */
  function read(s, what, errs, o) {
    o = o || {};
    if (blank(s)) { if (!o.optional) errs.push(what + " is blank." + (o.why ? " " + o.why : "")); return null; }
    var v = num(s);
    if (!v) { errs.push(what + ": “" + String(s).trim() + "” is not a plain number (use a dot, no commas, up to 6 decimals)."); return null; }
    if (o.positive && v.n === 0n) { errs.push(what + " must be more than 0."); return null; }
    if (o.max && cmp(v, o.max) > 0) { errs.push(what + " cannot be more than " + trim(o.max) + "."); return null; }
    return v;
  }
  function trim(v) { return fix(v, 6).replace(/\.?0+$/, ""); }

  /* ---- lexicographic simplex, integer tableau (Bland's rule, so it cannot cycle) ----
     rows: {a:[q], op:"<="|">="|"=", b:q}, x >= 0. objs: arrays of q, minimised in order: a later one may only
     choose among the optima of all earlier ones. Returns {x:[q]} or null when no x satisfies the rows. */
  function lexmin(rows, objs) {
    var n = objs[0].length, m = rows.length, slacks = 0, arts = 0;
    var std = rows.map(function (r) {
      var den = r.a.reduce(function (d, v) { return d * v.d / gcd(d, v.d); }, r.b.d);
      var a = r.a.map(function (v) { return v.n * (den / v.d); }), b = r.b.n * (den / r.b.d), op = r.op;
      if (b < 0n) { a = a.map(function (v) { return -v; }); b = -b; op = op === "<=" ? ">=" : op === ">=" ? "<=" : "="; }
      var s = { a: a, b: b, sl: op === "=" ? null : slacks, sign: op === "<=" ? 1n : -1n, art: op === "<=" ? null : arts };
      if (op !== "=") slacks++;
      if (op !== "<=") arts++;
      return s;
    });
    var cols = n + slacks + arts, T = [], basis = [];
    std.forEach(function (s) {
      var row = new Array(cols + 1).fill(0n);
      s.a.forEach(function (v, j) { row[j] = v; });
      if (s.sl !== null) row[n + s.sl] = s.sign;
      if (s.art !== null) row[n + slacks + s.art] = 1n;
      row[cols] = s.b;
      basis.push(s.art !== null ? n + slacks + s.art : n + s.sl);
      T.push(row);
    });
    var first = new Array(cols + 1).fill(0n);
    for (var j = 0; j < arts; j++) first[n + slacks + j] = 1n;
    std.forEach(function (s, i) { if (s.art !== null) for (var k = 0; k <= cols; k++) first[k] -= T[i][k]; });
    T.push(first);
    objs.forEach(function (c) {
      var den = c.reduce(function (d, v) { return d * v.d / gcd(d, v.d); }, 1n), row = new Array(cols + 1).fill(0n);
      c.forEach(function (v, k) { row[k] = v.n * (den / v.d); });
      T.push(row);
    });
    var D = 1n, shut = new Array(cols).fill(false);
    function pivot(r, k) {
      var p = T[r][k];
      for (var i = 0; i < T.length; i++) {
        if (i === r) continue;
        var f = T[i][k];
        for (var c = 0; c <= cols; c++) T[i][c] = (T[i][c] * p - f * T[r][c]) / D;
      }
      D = p; basis[r] = k;
    }
    for (var o = m; o < T.length; o++) {
      for (;;) {
        var k = -1;
        for (var c = 0; c < cols; c++) if (!shut[c] && T[o][c] < 0n) { k = c; break; }
        if (k < 0) break;
        var r = -1;
        for (var i = 0; i < m; i++) {
          if (T[i][k] <= 0n) continue;
          var x = r < 0 ? -1n : T[i][cols] * T[r][k] - T[r][cols] * T[i][k];
          if (x < 0n || (x === 0n && basis[i] < basis[r])) r = i;
        }
        if (r < 0) throw new Error("unbounded");
        pivot(r, k);
      }
      if (o === m && T[m][cols] !== 0n) return null;
      for (var z = 0; z < cols; z++) if (T[o][z] > 0n) shut[z] = true;
    }
    var out = new Array(n).fill(ZERO);
    basis.forEach(function (b, i) { if (b < n) out[b] = q(T[i][cols], D); });
    return { x: out };
  }

  /* ---- reading what the user typed ---- */
  /* A grade row is one element: wholly blank = not controlled (reported as such), otherwise max is needed. */
  function gradeRows(grade, errs) {
    var out = [];
    Object.keys(grade.rows).forEach(function (e) {
      var r = grade.rows[e];
      if (blank(r.min) && blank(r.aim) && blank(r.max)) return;
      var k = errs.length;
      var min = read(r.min, e + " min", errs, { optional: true, max: HUNDRED }) || ZERO;
      var max = read(r.max, e + " max", errs, { positive: true, max: HUNDRED });
      var aim = read(r.aim, e + " aim", errs, { optional: true, max: HUNDRED });
      if (errs.length > k) return;
      if (cmp(min, max) >= 0) { errs.push(e + ": min must be below max."); return; }
      if (aim && (cmp(aim, min) < 0 || cmp(aim, max) > 0)) { errs.push(e + ": the aim must lie between min and max."); return; }
      out.push({ e: e, min: min, aim: aim, max: max, width: sub(max, min) });
    });
    if (!out.length && !errs.length) errs.push("Enter a range for at least one element.");
    out.unchecked = BASE.concat(Object.keys(grade.rows)).filter(function (e, i, all) { return all.indexOf(e) === i && !out.some(function (r) { return r.e === e; }); });
    return out;
  }
  /* The grade with a row for every element on the sheet, so an added one (Mg, Pb) with no range is reported as not checked. */
  function fullGrade(grade, elements) {
    var rows = {};
    elements.forEach(function (e) { rows[e] = { min: "", aim: "", max: "" }; });
    return Object.assign({}, grade, { rows: Object.assign(rows, grade.rows) });
  }

  function furnaceRows(furnace, rows, errs) {
    var out = {};
    rows.forEach(function (r) {
      var f = furnace[r.e] || {};
      out[r.e] = {
        rec: read(f.rec, "Furnace recovery of " + r.e, errs, { positive: true, max: HUNDRED, why: "Enter it under Grades & furnace." }),
        pick: read(f.pick, "Furnace pick-up of " + r.e, errs, { max: HUNDRED, why: "Type 0 if your melt gains none." })
      };
    });
    return out;
  }

  /* One material against the controlled elements. c[e] = kg of the element that reaches the metal per kg weighed out.
     y = kg of metal per kg weighed out. */
  function readItem(it, rows, furnace, step, errs) {
    var m = it.m, who = m.name, k = errs.length, c = {}, an = ZERO, kept = ZERO;
    var price = read(m.price, who + ": price per kg", errs), y = read(m.yield, who + ": metal yield", errs, { positive: true, max: HUNDRED });
    rows.forEach(function (r) {
      var a = read(m.an[r.e], who + ": " + r.e + " analysis", errs, { max: HUNDRED, why: "A blank is not zero: enter the tested or certified figure." });
      var rec = furnace ? furnace[r.e].rec
        : a && a.n === 0n ? ZERO
        : read((m.rec || {})[r.e], who + ": ladle recovery of " + r.e, errs, { positive: true, max: HUNDRED });
      if (!a || !rec) return;
      c[r.e] = div(mul(a, rec), HUNDRED);
      an = add(an, a); kept = add(kept, c[r.e]);
      c[r.e] = div(c[r.e], HUNDRED);
    });
    var min = read(it.min, who + ": at least", errs, { optional: true }) || ZERO;
    var max = read(it.max, who + ": at most", errs, { optional: !!furnace, why: "Set the most you are willing to add to one ladle." });
    if (errs.length > k || (furnace && rows.some(function (r) { return !furnace[r.e].rec; }))) return null;
    if (cmp(an, HUNDRED) > 0) { errs.push(who + ": the analysis adds up to more than 100%."); return null; }
    var top = add(kept, sub(HUNDRED, an));
    if (cmp(y, kept) < 0 || cmp(y, top) > 0) {
      errs.push(who + ": a metal yield of " + trim(y) + "% does not fit its analysis and recoveries. It has to be between " +
        fix(q(ceil(mul(kept, HUNDRED)), 100n), 2) + "% (only the listed elements reach the metal) and " + fix(q(floor(mul(top, HUNDRED)), 100n), 2) + "% (all the rest does too).");
      return null;
    }
    if (max && cmp(min, max) > 0) { errs.push(who + ": “at least” is more than “at most”."); return null; }
    /* Limits are snapped inwards to the scale step first, so rounding a weight can never break one. */
    var lo = ceil(div(min, step)), hi = max ? floor(div(max, step)) : null;
    if (max && max.n !== 0n && hi === 0n) { errs.push(who + ": “at most” is less than one weighing step, so none could be weighed out. Use a finer step."); return null; }
    if (hi !== null && lo > hi) { errs.push(who + ": no multiple of the weighing step lies between “at least” and “at most”."); return null; }
    return { m: m, price: price, y: div(y, HUNDRED), c: c, lo: mul(q(lo), step), hi: hi === null ? null : mul(q(hi), step) };
  }

  function costMinor(kg, price) { return round(mul(mul(kg, price), HUNDRED)); }

  /* Chemistry of the metal: base kg at a known reading (0 for a fresh charge), plus the weighed materials. */
  function chemistry(items, kgs, rows, base, reading, pick) {
    var metal = base;
    items.forEach(function (it, i) { metal = add(metal, mul(it.y, kgs[i])); });
    var chem = rows.map(function (r) {
      var kg = reading ? div(mul(base, reading[r.e]), HUNDRED) : ZERO;
      items.forEach(function (it, i) { kg = add(kg, mul(it.c[r.e], kgs[i])); });
      var v = metal.n === 0n ? ZERO : add(div(mul(kg, HUNDRED), metal), pick ? pick[r.e].pick : ZERO);
      return { e: r.e, min: r.min, aim: r.aim, max: r.max, val: v, state: cmp(v, r.max) > 0 ? "high" : cmp(v, r.min) < 0 ? "low" : "in" };
    });
    return { metal: metal, chem: chem };
  }

  function finish(items, kgs, rows, base, reading, pick) {
    var r = chemistry(items, kgs, rows, base, reading, pick), charged = ZERO, cost = 0n;
    r.lines = items.map(function (it, i) {
      var c = costMinor(kgs[i], it.price);
      charged = add(charged, kgs[i]); cost += c;
      return { m: it.m, kg: kgs[i], cost: c };
    });
    r.charged = charged; r.cost = cost;
    r.out = r.chem.filter(function (c) { return c.state !== "in"; });
    r.unchecked = rows.unchecked;
    return r;
  }
  function toStep(x, step) { return mul(q(round(div(x, step))), step); }
  function unit(n, at, v) { var a = new Array(n).fill(ZERO); a[at] = v; return a; }

  /* ---- furnace charge: cheapest mix inside every range ----
     input {grade, furnace, items:[{m,min,max}], tapKg, step, margin}
     -> {errors:[...]} | {status:"none", reason, misses} | {status:"ok"|"rounding", lines, chem, ...} */
  function readCharge(inp) {
    var errs = [], rows = gradeRows(inp.grade, errs), fur = furnaceRows(inp.furnace, rows, errs);
    var W = read(inp.tapKg, "Liquid metal wanted", errs, { positive: true });
    var step = read(inp.step, "Weighing step", errs, { positive: true });
    var margin = read(inp.margin, "Safety margin", errs, { max: q(49) });
    if (!inp.items.length) errs.push("Tick at least one charge material.");
    var items = inp.items.map(function (it) { return readItem(it, rows, fur, step || q(1), errs); });
    if (margin) rows.forEach(function (r) { // the working range the solver aims inside
      var m = div(mul(margin, r.width), HUNDRED);
      r.wMax = sub(r.max, m); r.wMin = r.min.n === 0n ? ZERO : add(r.min, m);
    });
    return { errs: errs, rows: rows, fur: fur, W: W, step: step, margin: margin, items: items };
  }
  function solveCharge(inp) {
    var g = readCharge(inp);
    if (g.errs.length) return { errors: g.errs };
    var items = g.items, rows = g.rows, W = g.W, n = items.length, N = n + 2 * rows.length;
    var least = ZERO, most = ZERO;
    items.forEach(function (it) {
      least = add(least, mul(it.y, it.lo));
      most = most && it.hi ? add(most, mul(it.y, it.hi)) : null;
    });
    if (most && cmp(most, W) < 0) return { status: "none", misses: [], reason: "Not enough material. The “at most” limits give only " + fix(most, 1) + " kg of metal; you asked for " + trim(W) + " kg." };
    if (cmp(least, W) > 0) return { status: "none", misses: [], reason: "The “at least” limits already give " + fix(least, 1) + " kg of metal; you asked for " + trim(W) + " kg." };

    /* x = lo + x'. Element balance in kg over W kg tapped; each limit has a slack that costs, so we can say what misses. */
    var A = [], viol = new Array(N).fill(ZERO), cost = new Array(N).fill(ZERO);
    function row(f, op, b) {
      var a = new Array(N).fill(ZERO);
      items.forEach(function (it, i) { a[i] = f(it); b = sub(b, mul(a[i], it.lo)); });
      var r = { a: a, op: op, b: b }; A.push(r); return r;
    }
    row(function (it) { return it.y; }, "=", W);
    items.forEach(function (it, i) { if (it.hi) A.push({ a: unit(N, i, q(1)), op: "<=", b: sub(it.hi, it.lo) }); cost[i] = it.price; });
    rows.forEach(function (r, k) {
      var pick = g.fur[r.e].pick, over = n + 2 * k, under = over + 1;
      var f = function (it) { return it.c[r.e]; }, kg = function (lim) { return div(mul(sub(lim, pick), W), HUNDRED); };
      row(f, "<=", kg(r.wMax)).a[over] = q(-1);
      row(f, ">=", kg(r.wMin)).a[under] = q(1);
      viol[over] = viol[under] = div(q(1), r.width);
    });
    var sol = lexmin(A, [viol, cost]);
    var kgs = items.map(function (it, i) { return add(it.lo, sol.x[i]); });
    var missed = rows.filter(function (r, k) { return sol.x[n + 2 * k].n !== 0n || sol.x[n + 2 * k + 1].n !== 0n; });
    if (missed.length) {
      var near = chemistry(items, kgs, rows, ZERO, null, g.fur).chem;
      var misses = missed.map(function (r) {
        var v = near.find(function (c) { return c.e === r.e; }).val, high = cmp(v, r.wMax) > 0;
        return { e: r.e, val: v, high: high, limit: high ? r.max : r.min, working: high ? r.wMax : r.wMin };
      });
      var marginOnly = near.every(function (c) { return c.state === "in"; });
      return { status: "none", misses: misses, marginOnly: marginOnly,
        reason: marginOnly ? "A mix fits the ranges themselves, but none fits with your safety margin." : "No mix of the ticked materials, within their limits, meets every range." };
    }
    var out = finish(items, kgs.map(function (x) { return toStep(x, g.step); }), rows, ZERO, null, g.fur);
    return judge(out, g);
  }
  /* thin = still in range, but rounding to the scale has eaten into the safety margin */
  function judge(out, g) {
    out.status = out.out.length ? "rounding" : "ok";
    out.asked = g.W;
    out.thin = out.chem.filter(function (c, k) { return c.state === "in" && (cmp(c.val, g.rows[k].wMax) > 0 || cmp(c.val, g.rows[k].wMin) < 0); });
    return out;
  }

  /* ---- ladle: bring a reading to aim ----
     input {grade, items:[{m,min,max}], metalKg, step, reading:{e:"%"}}
     In order: least out of range, then least distance from the aims, then least cost. So it always answers,
     and the answer says which elements it could not bring to aim.
     An element already above its aim or max is held to its reading, so diluting it earns nothing: otherwise the
     solver would pour in alloy up to every other limit to take 0.001 off the sulphur. */
  function solveLadle(inp) {
    var errs = [], rows = gradeRows(inp.grade, errs), n = inp.items.length, reading = {};
    var M = read(inp.metalKg, "Metal in the ladle", errs, { positive: true }), step = read(inp.step, "Weighing step", errs, { positive: true }), sum = ZERO;
    rows.forEach(function (r) {
      reading[r.e] = read(inp.reading[r.e], "Reading for " + r.e, errs, { max: HUNDRED });
      if (reading[r.e]) sum = add(sum, reading[r.e]);
    });
    if (cmp(sum, HUNDRED) > 0) errs.push("The readings add up to more than 100%.");
    if (rows.length && !rows.some(function (r) { return r.aim; })) errs.push("This grade has no aim for any element. Enter the aims under Grades & furnace.");
    if (!n) errs.push("Tick at least one ladle material.");
    var items = inp.items.map(function (it) { return readItem(it, rows, null, step || q(1), errs); });
    if (errs.length) return { errors: errs };

    var N = n + 4 * rows.length, A = [], viol = new Array(N).fill(ZERO), dev = viol.slice(), cost = viol.slice();
    function lim(r, limit, op) { /* element kg against limit% of all the metal, additions included */
      var a = new Array(N).fill(ZERO), b = div(mul(M, sub(limit, reading[r.e])), HUNDRED);
      items.forEach(function (it, i) { a[i] = sub(it.c[r.e], div(mul(limit, it.y), HUNDRED)); b = sub(b, mul(a[i], it.lo)); });
      var row = { a: a, op: op, b: b }; A.push(row); return a;
    }
    items.forEach(function (it, i) { A.push({ a: unit(N, i, q(1)), op: "<=", b: sub(it.hi, it.lo) }); cost[i] = it.price; });
    function atLeastRead(limit, r) { return cmp(reading[r.e], limit) > 0 ? reading[r.e] : limit; }
    rows.forEach(function (r, k) {
      var at = n + 4 * k, w = div(q(1), r.width);
      lim(r, atLeastRead(r.max, r), "<=")[at] = q(-1);
      lim(r, r.min, ">=")[at + 1] = q(1);
      viol[at] = viol[at + 1] = w;
      if (!r.aim) return;
      lim(r, atLeastRead(r.aim, r), "<=")[at + 2] = q(-1);
      lim(r, r.aim, ">=")[at + 3] = q(1);
      dev[at + 2] = dev[at + 3] = w;
    });
    var sol = lexmin(A, [viol, dev, cost]);
    var kgs = items.map(function (it, i) { return add(it.lo, sol.x[i]); }), exact = chemistry(items, kgs, rows, M, reading, null).chem;
    var out = finish(items, kgs.map(function (x) { return toStep(x, step); }), rows, M, reading, null);
    /* Judged at the rounded weights, which are what gets weighed out. Within a twentieth of the range counts as at aim.
       byRounding: the exact weights would have done it, so the weighing step is to blame, not the materials. */
    out.chem.forEach(function (c, k) {
      function side(v) {
        var d = sub(v, c.aim), tol = div(rows[k].width, q(20));
        return cmp(d, tol) > 0 ? "above" : cmp(d, sub(ZERO, tol)) < 0 ? "below" : "aim";
      }
      c.read = reading[c.e];
      c.reach = c.aim ? side(c.val) : "noaim";
      c.off = c.aim ? sub(c.val, c.aim) : ZERO;
      c.byRounding = c.state !== "in" ? exact[k].state === "in" : c.reach !== "noaim" && c.reach !== "aim" && side(exact[k].val) === "aim";
    });
    out.status = !out.out.length ? "ok" : out.out.every(function (c) { return c.byRounding; }) ? "rounding" : "out";
    out.none = out.lines.every(function (l) { return l.kg.n === 0n; });
    out.base = M;
    return out;
  }

  /* ---- saved recipes: a snapshot of everything the answer depended on; the answer is worked out again from it ---- */
  function reviewRecipe(r) {
    var g = readCharge(r);
    if (g.errs.length) return { errors: g.errs };
    var errs = [], kgs = r.items.map(function (it) { return read(it.kg, it.m.name + ": weight", errs); });
    if (errs.length) return { errors: errs };
    return judge(finish(g.items, kgs, g.rows, ZERO, null, g.fur), g);
  }
  function same(a, b) { var x = num(a), y = num(b); return x && y ? cmp(x, y) === 0 : String(a || "").trim() === String(b || "").trim(); }
  function changed(r, st) {
    var out = [], grade = st.grades.find(function (g) { return g.id === r.grade.id; });
    var used = Object.keys(r.grade.rows).filter(function (e) { return !blank(r.grade.rows[e].max); });
    if (!grade) out.push("the grade was deleted");
    else Object.keys(Object.assign({}, r.grade.rows, grade.rows)).forEach(function (e) {
      var a = r.grade.rows[e] || {}, b = grade.rows[e] || {};
      if (!["min", "aim", "max"].every(function (k) { return same(a[k], b[k]); })) out.push("grade range for " + e);
    });
    used.forEach(function (e) {
      var a = r.furnace[e] || {}, b = st.furnace[e] || {};
      if (!same(a.rec, b.rec) || !same(a.pick, b.pick)) out.push("furnace figures for " + e);
    });
    r.items.forEach(function (it) {
      var m = st.materials.find(function (x) { return x.id === it.m.id; }), what = [];
      if (!m) { out.push(it.m.name + " was deleted"); return; }
      if (!same(m.price, it.m.price)) what.push("price");
      if (!same(m.yield, it.m.yield)) what.push("yield");
      used.forEach(function (e) { if (!same(m.an[e], it.m.an[e])) what.push(e); });
      if (what.length) out.push(it.m.name + ": " + what.join(", "));
    });
    if (r.currency !== st.currency) out.push("currency");
    return out;
  }

  /* ---- stored data and backup files: take only the known shape, or refuse the lot ---- */
  function emptyState() {
    return { v: 1, currency: "INR", extras: [], materials: [], grades: [], furnace: {},
      heat: { grade: "", tapKg: "", step: "1", margin: "10", use: {} }, ladle: { grade: "", step: "0.1", use: {} }, recipes: [] };
  }
  function symbol(e) { return /^[A-Z][a-z]?$/.test(e); }
  function cleanState(raw) {
    function bad(w) { throw new Error("Not a foundry charge-mix backup: " + w + "."); }
    function obj(o, w) { if (!o || typeof o !== "object" || Array.isArray(o)) bad(w); return o; }
    function arr(a, w) { if (!Array.isArray(a) || a.length > 2000) bad(w); return a; }
    function str(s, w) { if (s === undefined) return ""; if (typeof s !== "string" || s.length > 120) bad(w); return s; }
    function id(s, w) { if (!/^[a-z0-9]{1,40}$/.test(str(s, w))) bad(w); return s; }
    function perEl(o, w, f) { var out = {}; Object.keys(obj(o, w)).forEach(function (e) { if (!symbol(e)) bad(w); out[e] = f(o[e]); }); return out; }
    function mat(m) {
      obj(m, "a material"); if (m.place !== "furnace" && m.place !== "ladle") bad("a material has no place of use"); if (!str(m.name, "a name")) bad("a material has no name");
      var f = function (s) { return str(s, "an analysis"); };
      return { id: id(m.id, "a material id"), name: m.name, place: m.place, price: str(m.price, "a price"), yield: str(m.yield, "a yield"), an: perEl(m.an, "an analysis", f), rec: perEl(m.rec || {}, "a recovery", f) };
    }
    function trio(ks) { return function (o) { obj(o, "a row"); var r = {}; ks.forEach(function (k) { r[k] = str(o[k], "a row"); }); return r; }; }
    function grade(g) { obj(g, "a grade"); if (!str(g.name, "a name")) bad("a grade has no name"); return { id: id(g.id, "a grade id"), name: g.name, rows: perEl(g.rows, "a grade", trio(["min", "aim", "max"])) }; }
    function use(o) { var out = {}; Object.keys(obj(o, "limits")).forEach(function (k) { var u = obj(o[k], "limits"); out[id(k, "limits")] = { on: u.on === true, min: str(u.min, "a limit"), max: str(u.max, "a limit") }; }); return out; }
    function cur(c) { if (c !== "INR" && c !== "PHP") bad("unknown currency"); return c; }
    obj(raw, "it is not an object"); if (raw.v !== 1) bad("unknown version");
    var fur = function (f) { return perEl(f, "furnace figures", trio(["rec", "pick"])); }, h = obj(raw.heat, "the heat"), l = obj(raw.ladle, "the ladle");
    var st = { v: 1, currency: cur(raw.currency), extras: arr(raw.extras, "elements").map(function (e) { if (typeof e !== "string" || !symbol(e)) bad("an element"); return e; }),
      materials: arr(raw.materials, "materials").map(mat), grades: arr(raw.grades, "grades").map(grade), furnace: fur(raw.furnace),
      heat: { grade: str(h.grade, "the heat"), tapKg: str(h.tapKg, "the heat"), step: str(h.step, "the heat"), margin: str(h.margin, "the heat"), use: use(h.use) },
      ladle: { grade: str(l.grade, "the ladle"), step: str(l.step, "the ladle"), use: use(l.use) },
      recipes: arr(raw.recipes, "recipes").map(function (r) {
        obj(r, "a recipe"); if (isNaN(Date.parse(r.savedAt))) bad("a recipe has no date");
        return { id: id(r.id, "a recipe id"), savedAt: str(r.savedAt, "a date"), currency: cur(r.currency), grade: grade(r.grade), furnace: fur(r.furnace), tapKg: str(r.tapKg, "a recipe"), step: str(r.step, "a recipe"), margin: str(r.margin, "a recipe"),
          items: arr(r.items, "a recipe").map(function (it) { obj(it, "a recipe line"); return { m: mat(it.m), min: str(it.min, "a limit"), max: str(it.max, "a limit"), kg: str(it.kg, "a weight") }; }) };
      }) };
    [st.materials, st.grades, st.recipes].forEach(function (l) { if (new Set(l.map(function (x) { return x.id; })).size !== l.length) bad("the same id twice"); });
    return st;
  }

  return { BASE: BASE, q: q, add: add, sub: sub, mul: mul, div: div, cmp: cmp, fix: fix, num: num, blank: blank, trim: trim, lexmin: lexmin,
    gradeRows: gradeRows, fullGrade: fullGrade, solveCharge: solveCharge, solveLadle: solveLadle, reviewRecipe: reviewRecipe, changed: changed,
    emptyState: emptyState, cleanState: cleanState, symbol: symbol };
});
