"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const M = require("../assets/mix.js");

const f = (x, p = 3) => M.fix(x, p);
const mat = (id, name, price, y, an, rec) => ({ id, name, place: rec ? "ladle" : "furnace", price, yield: y, an, rec: rec || {} });
const it = (m, min = "", max = "") => ({ m, min, max });
const by = (r, e) => r.chem.find((c) => c.e === e);
const line = (r, name) => f(r.lines.find((l) => l.m.name === name).kg, 1);

/* The made-up worked example printed on the page. */
const grade = { id: "g1", name: "Example grade", rows: {
  C: { min: "3.2", aim: "3.35", max: "3.5" }, Si: { min: "1.8", aim: "2.0", max: "2.2" }, Mn: { min: "0.5", aim: "0.65", max: "0.8" },
  S: { min: "", aim: "", max: "0.1" }, P: { min: "", aim: "", max: "0.12" } } };
const furnace = { C: { rec: "95", pick: "0" }, Si: { rec: "92", pick: "0" }, Mn: { rec: "88", pick: "0" }, S: { rec: "100", pick: "0" }, P: { rec: "100", pick: "0" } };
const pig = mat("a", "Pig iron", "46", "97", { C: "4.2", Si: "1.8", Mn: "0.6", S: "0.03", P: "0.09" });
const ret = mat("b", "Own returns", "33", "96", { C: "3.35", Si: "2.0", Mn: "0.65", S: "0.08", P: "0.1" });
const steel = mat("c", "Steel scrap", "36.50", "97", { C: "0.2", Si: "0.2", Mn: "0.6", S: "0.03", P: "0.03" });
const fesi = mat("d", "FeSi", "118", "93", { C: "0.1", Si: "75", Mn: "0", S: "0", P: "0" });
const femn = mat("e", "FeMn", "96", "90", { C: "7", Si: "1", Mn: "75", S: "0", P: "0.2" });
const carb = mat("f", "Recarburiser", "62", "94", { C: "98", Si: "0", Mn: "0", S: "0.05", P: "0" });
const heat = (o) => Object.assign({ grade, furnace, tapKg: "1000", step: "1", margin: "10",
  items: [it(pig), it(ret, "", "400"), it(steel), it(fesi), it(femn), it(carb)] }, o);
const two = (o) => Object.assign({ tapKg: "1000", step: "0.001", margin: "0", furnace: { C: { rec: "95", pick: "0" } },
  grade: { id: "g", name: "t", rows: { C: { min: "3.2", aim: "", max: "3.5" } } },
  items: [it(mat("a", "Pig", "46", "98", { C: "4.2" })), it(mat("b", "Steel", "36", "98", { C: "0.2" }))] }, o);

test("two materials match the sum done by hand, losses included", () => {
  // 0.98(p+s)=1000 and 0.95(4.2p+0.2s)=3200 -> p=791.085, s=229.323. Pig is dearer, so C sits on its minimum.
  const r = M.solveCharge(two());
  assert.equal(f(r.lines[0].kg), "791.085"); assert.equal(f(r.lines[1].kg), "229.323");
  assert.equal(r.cost, 3638991n + 825563n); // 791.085 x 46 = 36389.91, 229.323 x 36 = 8255.628 -> 8255.63
});

test("melt loss and pick-up change the recipe; neither is assumed", () => {
  const noLoss = M.solveCharge(two({ furnace: { C: { rec: "100", pick: "0" } } })), pick = M.solveCharge(two({ furnace: { C: { rec: "95", pick: "0.2" } } }));
  assert.equal(f(noLoss.lines[0].kg), "748.980"); // 4p = 3200 - 0.2 x 1020.408 = 2995.918
  assert.equal(f(pick.lines[0].kg), "738.453");   // the charge has to bring 3.0% only
  for (const bad of [{ rec: "", pick: "0" }, { rec: "95", pick: "" }]) assert.match(M.solveCharge(two({ furnace: { C: bad } })).errors.join(), /blank/);
});

test("a blank analysis blocks the answer: it is not read as zero", () => {
  const r = M.solveCharge(two({ items: [it(mat("a", "Pig", "46", "98", { C: "4.2" })), it(mat("b", "Steel", "36", "98", { C: "" }))] }));
  assert.equal(r.lines, undefined); assert.match(r.errors.join(), /Steel: C analysis is blank.*not zero/);
  assert.match(M.solveCharge(two({ items: [it(mat("a", "Pig", "", "98", { C: "4.2" }))] })).errors.join(), /price per kg is blank/);
});

test("no recipe when the range cannot be met, and the element is named", () => {
  const g = structuredClone(grade); g.rows.P.max = "0.02";
  const r = M.solveCharge(heat({ grade: g }));
  assert.equal(r.status, "none"); assert.equal(r.lines, undefined);
  assert.deepEqual(r.misses.map((m) => m.e), ["P"]); assert.ok(r.misses[0].high);
  assert.match(M.solveCharge(two({ items: [it(two().items[0].m, "", "500")] })).reason, /Not enough material.*490\.0 kg/);
  assert.match(M.solveCharge(two({ items: [it(two().items[0].m, "1100")] })).reason, /already give 1078\.0 kg/);
});

test("when only the margin is in the way, it says so", () => {
  const m = [it(mat("a", "Bar", "40", "98", { C: "3.4" }))]; // 3.4 x .95 / .98 = 3.296
  assert.equal(M.solveCharge(two({ items: m })).status, "ok");
  const r = M.solveCharge(two({ items: m, margin: "40" }));
  assert.equal(r.status, "none"); assert.equal(r.marginOnly, true);
});

test("weights rounded to the scale are checked again: a recipe on the limit is not called good", () => {
  const r = M.solveCharge(two({ step: "50" })); // 800 + 250: 3239.5 kg-% over 1029 kg = 3.148% C, under the 3.2 minimum
  assert.equal(r.status, "rounding"); assert.equal(r.out[0].state, "low"); assert.equal(f(r.out[0].val), "3.148");
});

test("rounding that eats into the safety margin is reported", () => {
  assert.deepEqual(M.solveCharge(heat()).thin.map((c) => c.e), ["Si"]); // 14.4 kg FeSi weighed as 14: 1.813%, working minimum 1.84%
  assert.deepEqual(M.solveCharge(heat({ step: "0.001", margin: "10.5" })).status, "ok");
});

test("the example heat is the cheapest: the same model solved a second way, by trying every corner in floats", () => {
  const h = heat({ step: "0.001" }), r = M.solveCharge(h), n = h.items.length, rows = [], num = Number;
  rows.push({ a: h.items.map((x) => num(x.m.yield) / 100), lo: 1000, hi: 1000 });
  for (const e in grade.rows) {
    const g = grade.rows[e], lo = num(g.min || 0), hi = num(g.max), m = (hi - lo) * 0.1;
    rows.push({ a: h.items.map((x) => num(x.m.an[e]) / 100 * num(furnace[e].rec) / 100), lo: lo ? (lo + m) * 10 : -1, hi: (hi - m) * 10 });
  }
  h.items.forEach((x, i) => rows.push({ a: h.items.map((_, j) => +(i === j)), lo: 0, hi: x.max ? num(x.max) : 1e6 }));
  const planes = []; rows.slice(1).forEach((q) => { planes.push([q.a, q.lo]); planes.push([q.a, q.hi]); });
  const gauss = (A) => { for (let c = 0; c < n; c++) { let p = c; for (let i = c; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i; if (Math.abs(A[p][c]) < 1e-11) return null; [A[c], A[p]] = [A[p], A[c]];
    for (let i = 0; i < n; i++) if (i !== c) { const k = A[i][c] / A[c][c]; for (let j = c; j <= n; j++) A[i][j] -= k * A[c][j]; } } return A.map((q, i) => q[n] / q[i]); };
  let best = Infinity;
  (function pick(from, chosen) {
    if (chosen.length === n - 1) {
      const x = gauss([[...rows[0].a, 1000], ...chosen.map((q) => [...q[0], q[1]])]);
      if (x && rows.every((q) => { const v = q.a.reduce((s, a, i) => s + a * x[i], 0); return v >= q.lo - 1e-7 && v <= q.hi + 1e-7; })) best = Math.min(best, h.items.reduce((s, it, i) => s + num(it.m.price) * x[i], 0));
      return;
    }
    for (let i = from; i < planes.length; i++) pick(i + 1, [...chosen, planes[i]]);
  })(0, []);
  assert.ok(Math.abs(best - Number(r.cost) / 100) < 0.5, best + " against " + Number(r.cost) / 100);
});

test("the example heat: in range as weighed, inside every limit, and costed line by line", () => {
  const r = M.solveCharge(heat());
  assert.equal(r.status, "ok");
  assert.ok(M.cmp(r.lines[1].kg, M.q(400)) <= 0);
  assert.equal(r.lines.reduce((s, l) => s + l.cost, 0n), r.cost);
  for (const c of r.chem) {
    let kg = 0, metal = 0; // the same balance again, in ordinary floats
    r.lines.forEach((l) => { kg += +f(l.kg, 6) * +l.m.an[c.e] * +furnace[c.e].rec / 1e4; metal += +f(l.kg, 6) * +l.m.yield / 100; });
    assert.ok(Math.abs(kg / metal * 100 - +f(c.val, 6)) < 1e-5, c.e);
  }
});

test("the solver finds the true minimum: compared with trying every corner", () => {
  let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  let feasible = 0, infeasible = 0;
  for (let t = 0; t < 250; t++) {
    const n = 3, rows = [], c = [0, 0, 0].map(() => 1 + rnd(20));
    rows.push({ a: [1, 1, 1], op: "=", b: 10 });
    for (let i = 0; i < 3; i++) rows.push({ a: [0, 0, 0].map(() => rnd(9)), op: rnd(2) ? "<=" : ">=", b: rnd(60) });
    const all = rows.concat([0, 1, 2].map((i) => ({ a: [0, 1, 2].map((j) => +(i === j)), op: ">=", b: 0 })));
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    let best = Infinity;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) for (let k = j + 1; k < all.length; k++) {
      const S = [all[i], all[j], all[k]], d = det(S.map((r) => r.a)); if (!d) continue;
      const x = [0, 1, 2].map((v) => det(S.map((r) => r.a.map((q, z) => z === v ? r.b : q))) / d);
      if (all.every((r) => { const v = r.a.reduce((s, q, z) => s + q * x[z], 0); return r.op === "=" ? Math.abs(v - r.b) < 1e-9 : r.op === "<=" ? v <= r.b + 1e-9 : v >= r.b - 1e-9; }))
        best = Math.min(best, c.reduce((s, q, z) => s + q * x[z], 0));
    }
    const got = M.lexmin(rows.map((r) => ({ a: r.a.map((v) => M.q(v)), op: r.op, b: M.q(r.b) })), [c.map((v) => M.q(v))]);
    if (best === Infinity) { infeasible++; assert.equal(got, null, "case " + t); continue; }
    feasible++;
    assert.ok(Math.abs(got.x.reduce((s, v, z) => s + c[z] * Number(v.n) / Number(v.d), 0) - best) < 1e-7, "case " + t);
  }
  assert.ok(feasible > 40 && infeasible > 40, feasible + "/" + infeasible);
});

/* ---- ladle ---- */
const L = (m, rec) => ({ ...m, place: "ladle", rec });
const lSi = L({ ...fesi, yield: "92" }, { C: "100", Si: "90", Mn: "", S: "", P: "" });
const lMn = L({ ...femn, yield: "87" }, { C: "90", Si: "90", Mn: "85", S: "", P: "100" });
const lC = L({ ...carb, yield: "80" }, { C: "80", S: "100" });
const ladle = (o) => Object.assign({ grade, metalKg: "500", step: "0.001", reading: { C: "3.35", Si: "1.8", Mn: "0.65", S: "0.07", P: "0.08" },
  items: [it(lSi, "", "20"), it(lMn, "", "20"), it(lC, "", "20")] }, o);
const siOnly = { id: "g", name: "t", rows: { Si: { min: "1.8", aim: "2.0", max: "2.2" } } };

test("one FeSi addition matches the sum done by hand, dilution by the addition included", () => {
  // x(0.75 x 0.9 - 0.02 x 0.92) = 500 x 0.002 -> 1 / 0.6566 = 1.523 kg (1.481 if the added metal is ignored)
  const r = M.solveLadle(ladle({ grade: siOnly, items: [it(lSi, "", "20")] }));
  assert.equal(f(r.lines[0].kg), "1.523"); assert.equal(by(r, "Si").reach, "aim"); assert.equal(f(by(r, "Si").val), "2.000");
});

test("the carbon in ferromanganese is counted, not left to push C off aim", () => {
  const r = M.solveLadle(ladle({ reading: { C: "3.2", Si: "1.9", Mn: "0.45", S: "0.07", P: "0.08" } }));
  for (const e of ["C", "Si", "Mn"]) { assert.equal(by(r, e).reach, "aim"); assert.equal(f(by(r, e).val), f(by(r, e).aim)); }
  const alone = 500 * (0.0335 - 0.032) / (0.98 * 0.8 - 0.0335 * 0.80); // recarburiser if FeMn carried no carbon
  assert.ok(+f(r.lines[2].kg) < alone, f(r.lines[2].kg) + " < " + alone);
});

test("an element that is too high is reported, never called corrected", () => {
  const r = M.solveLadle(ladle({ reading: { C: "3.45", Si: "2.0", Mn: "0.65", S: "0.13", P: "0.08" } }));
  assert.equal(r.status, "out"); assert.deepEqual(r.out.map((c) => c.e), ["S"]);
  assert.equal(by(r, "C").state, "in"); assert.equal(by(r, "C").reach, "above");
});

test("alloy is not poured in to dilute an element that is too high", () => {
  const r = M.solveLadle(ladle({ reading: { C: "3.35", Si: "2.0", Mn: "0.65", S: "0.13", P: "0.08" } }));
  assert.equal(r.none, true); assert.equal(r.status, "out");
  const s = M.solveLadle(ladle({ reading: { C: "3.45", Si: "1.9", Mn: "0.65", S: "0.13", P: "0.08" } }));
  assert.equal(f(by(s, "Si").val), "2.000"); assert.equal(f(s.lines[2].kg), "0.000"); // silicon still corrected, no carbon added
});

test("an element no ticked material can raise is reported as short of aim", () => {
  const r = M.solveLadle(ladle({ items: [it(lSi, "", "20")], reading: { C: "3.35", Si: "1.8", Mn: "0.55", S: "0.07", P: "0.08" } }));
  assert.equal(by(r, "Mn").reach, "below"); assert.equal(r.status, "ok");
  assert.equal(by(M.solveLadle(ladle({ grade: siOnly, items: [it(lSi, "", "1")] })), "Si").reach, "below"); // the cap stops it
});

test("no other set of additions gets closer to aim: compared with a fine grid", () => {
  let seed = 11; const rnd = (a, b) => (a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647)).toFixed(2), n = Number, mats = [lSi, lMn, lC];
  for (let t = 0; t < 12; t++) {
    const reading = { C: rnd(3.1, 3.55), Si: rnd(1.7, 2.3), Mn: rnd(0.4, 0.85), S: "0.07", P: "0.08" }, r = M.solveLadle(ladle({ reading, items: mats.map((m) => it(m, "", "4")) }));
    const score = (x) => { // [distance out of range, distance from aim], held to the reading where it is already too high
      const metal = 500 + mats.reduce((s, m, i) => s + x[i] * n(m.yield) / 100, 0); let out = 0, off = 0;
      for (const e of ["C", "Si", "Mn"]) {
        const g = grade.rows[e], w = n(g.max) - n(g.min), rd = n(reading[e]), v = (5 * rd + mats.reduce((s, m, i) => s + x[i] * n(m.an[e]) / 100 * n(m.rec[e] || 0) / 100, 0)) / metal * 100;
        out += (Math.max(0, v - Math.max(n(g.max), rd)) + Math.max(0, n(g.min) - v)) / w * metal; off += (Math.max(0, v - Math.max(n(g.aim), rd)) + Math.max(0, n(g.aim) - v)) / w * metal;
      }
      return [out, off];
    };
    const got = score(r.lines.map((l) => n(f(l.kg, 6))));
    for (let a = 0; a <= 4; a += 0.2) for (let b = 0; b <= 4; b += 0.2) for (let c = 0; c <= 4; c += 0.2) {
      const s = score([a, b, c]);
      assert.ok(s[0] > got[0] - 0.5 && (s[0] > got[0] + 1e-9 || s[1] > got[1] - 0.5), JSON.stringify({ reading, a, b, c, s, got }));
    }
  }
});

test("an inoculant that is always added is part of the silicon sum", () => {
  const inoc = { ...lSi, id: "z", name: "Inoculant" };
  const r = M.solveLadle(ladle({ grade: siOnly, items: [it(lSi, "", "20"), it(inoc, "1", "1")] }));
  assert.equal(f(r.lines[1].kg), "1.000"); assert.equal(f(r.lines[0].kg), "0.523");
});

test("a missing reading, weight, cap or ladle recovery blocks the answer", () => {
  const bad = (o) => M.solveLadle(ladle(o)).errors.join();
  assert.match(bad({ reading: { ...ladle().reading, S: "" } }), /Reading for S is blank/);
  assert.match(bad({ metalKg: "" }), /Metal in the ladle is blank/);
  assert.match(bad({ items: [it(lSi)] }), /at most is blank/);
  assert.match(bad({ items: [it(L(fesi, {}), "", "9")] }), /ladle recovery of Si is blank/);
});

/* ---- input, saving ---- */
test("numbers are read strictly and rounded half up", () => {
  for (const s of ["3,4", "1e3", "-1", "", " ", "1.2.3", "٣", "3.4%"]) assert.equal(M.num(s), null, s);
  assert.equal(M.fix(M.num("0.125"), 2), "0.13"); assert.equal(M.fix(M.sub(M.q(0), M.num("0.125")), 2), "-0.13"); assert.equal(M.fix(M.num("38.5"), 0), "39");
});

test("a yield that cannot be true for the analysis is refused", () => {
  assert.match(M.solveCharge(heat({ items: [it(pig), it({ ...carb, yield: "97" })] })).errors.join(), /Recarburiser: a metal yield of 97%/);
  assert.match(M.solveCharge(heat({ items: [it({ ...pig, an: { ...pig.an, C: "98" } })] })).errors.join(), /more than 100%/);
});

test("an element left out of the grade is listed as not checked", () => {
  assert.deepEqual(M.solveCharge(heat()).unchecked, ["Cu", "Cr"]);
});

test("a saved recipe is worked out again from its own snapshot and says what changed since", () => {
  const h = heat(), r = M.solveCharge(h);
  const rec = { id: "r1", savedAt: "2026-12-22T10:00:00.000Z", currency: "INR", ...h, items: h.items.map((x, i) => ({ ...x, kg: M.trim(r.lines[i].kg) })) };
  const st = { ...M.emptyState(), materials: h.items.map((x) => x.m), grades: [grade], furnace, recipes: [rec] };
  const back = M.cleanState(JSON.parse(JSON.stringify(st)));
  assert.equal(M.reviewRecipe(back.recipes[0]).cost, r.cost); assert.deepEqual(M.changed(back.recipes[0], back), []);
  back.materials[0].price = "46.00"; assert.deepEqual(M.changed(back.recipes[0], back), []);
  back.materials[0].price = "51"; back.materials[2].an.S = "0.09"; back.furnace.C.rec = "90"; back.grades[0].rows.C.max = "3.4";
  assert.deepEqual(M.changed(back.recipes[0], back), ["grade range for C", "furnace figures for C", "Pig iron: price", "Steel scrap: S"]);
  assert.equal(M.reviewRecipe(back.recipes[0]).cost, r.cost); // the record itself did not move
});

test("a damaged backup is refused whole", () => {
  for (const x of [null, [], {}, { ...M.emptyState(), v: 2 }, { ...M.emptyState(), materials: [{ name: "x" }] }, { ...M.emptyState(), grades: [{ id: "g", name: "g", rows: { C: { min: 3 } } }] }])
    assert.throws(() => M.cleanState(x), /Not a foundry/);
  assert.deepEqual(M.cleanState(M.emptyState()), M.emptyState());
});

test("fifteen materials solve quickly", () => {
  const items = []; for (let i = 0; i < 15; i++) { const b = [pig, ret, steel, fesi, femn, carb][i % 6]; items.push(it({ ...b, id: "m" + i, name: b.name + i, price: String(+b.price + i / 7).slice(0, 6), an: { ...b.an, C: M.trim(M.mul(M.num(b.an.C), M.q(100 - i, 100))) } }, "", "300")); }
  const t = Date.now(), r = M.solveCharge(heat({ items }));
  assert.equal(r.status, "ok"); assert.ok(Date.now() - t < 2000, Date.now() - t + " ms");
});

/* ---- found in review ---- */
test("an addition that rounds away to nothing is blamed on the weighing step, not reported as no addition needed", () => {
  // 100 kg at 1.85% Si, aim 2.00: 100 x 0.0015 / 0.6566 = 0.228 kg, which a 1 kg step rounds to 0
  const small = { metalKg: "100", items: [it(lSi, "", "5")], reading: { C: "3.35", Si: "1.85", Mn: "0.65", S: "0.07", P: "0.08" } };
  const r = M.solveLadle(ladle({ ...small, step: "1" }));
  assert.equal(f(r.lines[0].kg), "0.000"); assert.equal(by(r, "Si").reach, "below"); assert.equal(by(r, "Si").byRounding, true);
  assert.equal(by(r, "C").reach, "aim"); assert.equal(by(r, "Mn").reach, "aim"); // C and Mn read exactly at aim
  const low = M.solveLadle(ladle({ ...small, step: "1", reading: { ...small.reading, Si: "1.78" } }));
  assert.equal(low.status, "rounding"); assert.equal(by(low, "Si").byRounding, true);
  const fine = M.solveLadle(ladle({ ...small, step: "0.001" }));
  assert.equal(f(fine.lines[0].kg), "0.228"); assert.equal(by(fine, "Si").reach, "aim"); assert.equal(by(fine, "Si").byRounding, false);
  assert.equal(by(M.solveLadle(ladle({ ...small, step: "0.001", items: [it(lSi, "", "0.1")] })), "Si").byRounding, false); // here the cap stops it
});

test("at aim means within a twentieth of the range, so dilution by the additions is not called short of aim", () => {
  const at = (C) => by(M.solveLadle(ladle({ items: [it(lSi, "", "20")], reading: { ...ladle().reading, Si: "2.0", C } })), "C").reach; // C is 3.2 to 3.5: 0.015
  assert.deepEqual(["3.334", "3.335", "3.35", "3.365", "3.366"].map(at), ["below", "aim", "aim", "aim", "above"]);
});

test("an added element with no range, such as Mg, is listed as not checked", () => {
  const g = M.fullGrade(grade, M.BASE.concat("Mg"));
  assert.deepEqual(M.solveCharge(heat({ grade: g })).unchecked, ["Cu", "Cr", "Mg"]);
  assert.deepEqual(M.solveLadle(ladle({ grade: g })).unchecked, ["Cu", "Cr", "Mg"]);
  assert.equal(grade.rows.Mg, undefined); assert.equal(g.rows.C, grade.rows.C);
});

test("an at-most below one weighing step is refused, not quietly read as none", () => {
  assert.match(M.solveLadle(ladle({ step: "1", items: [it(lSi, "", "0.5")] })).errors.join(), /less than one weighing step/);
  assert.match(M.solveCharge(heat({ items: [it(pig), it(fesi, "", "0.5")] })).errors.join(), /less than one weighing step/);
  assert.equal(M.solveLadle(ladle({ step: "1", items: [it(lSi, "", "0")] })).errors, undefined);
});

test("metal left in the furnace, entered as How it works says, comes out at its own reading", () => {
  // 3.35 / 0.95 = 3.526 C, 2.0 / 0.92 = 2.174 Si. Entered as read, C would be predicted at 3.35 x 0.95 = 3.18
  const g = { id: "g", name: "t", rows: { C: { min: "", aim: "", max: "5" }, Si: { min: "", aim: "", max: "5" } } };
  const left = (y) => M.solveCharge({ grade: g, furnace, tapKg: "400", step: "0.1", margin: "0", items: [it(mat("h", "Left in furnace", "0", y, { C: "3.526", Si: "2.174" }))] });
  assert.match(left("100").errors.join(), /and 99\.64%/);
  const r = left("99.64");
  assert.ok(Math.abs(+f(by(r, "C").val) - 3.35) < 0.02 && Math.abs(+f(by(r, "Si").val) - 2) < 0.02, f(by(r, "C").val) + " " + f(by(r, "Si").val));
});
