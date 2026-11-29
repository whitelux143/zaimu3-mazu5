// 問題データの点検スクリプト（アプリの動作には不要）
// 使い方：node tools/verify.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ctx = { window: {} };
vm.createContext(ctx);
for (const f of ["data/questions.js", "data/points.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), ctx);
}
const Q = ctx.window.QUESTIONS, P = ctx.window.POINTS, C = ctx.window.CATEGORIES;
let errors = 0;
const ng = (m) => { errors++; console.log("NG: " + m); };

// 1) 構造の点検
const ids = new Set();
for (const q of Q) {
  if (ids.has(q.id)) ng(`ID重複 ${q.id}`);
  ids.add(q.id);
  if (!Array.isArray(q.choices) || q.choices.length !== 5) ng(`${q.id} 選択肢が5つでない`);
  if (new Set(q.choices).size !== 5) ng(`${q.id} 同じ選択肢がある`);
  if (!(q.answer >= 1 && q.answer <= 5)) ng(`${q.id} 正解番号が範囲外`);
  for (const k of ["sec", "cat", "topic", "level", "kind", "q", "exp", "point"]) if (!q[k] && q[k] !== 0) ng(`${q.id} ${k} が空`);
  if (q.kind === "計算" && (!q.calc || q.calc.length !== 3)) ng(`${q.id} 計算問題なのに3行の計算がない`);
  if (!/<b>(正しいもの|誤っているもの|該当しないもの|影響を与えないもの|短くなる)<\/b>/.test(q.q)) ng(`${q.id} 問い方の強調がない`);
  const cat = C.find((c) => c.id === q.cat);
  if (!cat || cat.sec !== q.sec) ng(`${q.id} 分野と大分野が合わない`);
  if (q.sec === "財務諸表" && !q.id.startsWith("F")) ng(`${q.id} IDの頭文字`);
  if (q.sec === "財務分析" && !q.id.startsWith("A")) ng(`${q.id} IDの頭文字`);
}
for (const [cat, list] of Object.entries(P)) {
  if (list.length < 3 || list.length > 5) ng(`分野${cat} の暗記ポイントが3〜5個でない`);
  for (const p of list) for (const id of p.qs) if (!ids.has(id)) ng(`分野${cat} の関連問題 ${id} が存在しない`);
}
const fs30 = Q.filter((q) => q.sec === "財務諸表").length, fa20 = Q.filter((q) => q.sec === "財務分析").length;
console.log(`収録：${Q.length}問（財務諸表${fs30}・財務分析${fa20}）`);
for (const c of C) console.log(`  分野${c.id} ${c.name}：${Q.filter((q) => q.cat === c.id).length}問`);

// 2) 計算問題の再計算（問題文の数字から独立に計算し、正解の選択肢と一致するか）
const num = (s) => {
  const t = String(s).replace(/,/g, "");
  const m = t.match(/△?-?[\d.]+/);
  if (!m) return NaN;
  const v = parseFloat(m[0].replace("△", "-"));
  return /差損/.test(t) ? -v : v; // 為替差損はマイナスとして扱う
};
const r1 = (x) => Math.round(x * 10) / 10;
const pick = (id) => { const q = Q.find((x) => x.id === id); return q.choices[q.answer - 1]; };
const expect = {
  F02: () => 3000 + 1200 + 2000 + 800,
  F07: () => 100 * 250 + 50 * 230,
  F08: () => ((200 * 100 + 300 * 120 + 500 * 130) / (200 + 300 + 500)) * 400,
  F10: () => 560 + 1000 + 2000 + 700,
  F11: () => (6000 + 4000) * 0.02 - 120,
  F13: () => (36000 / 30) * 3 / 12,
  F14: () => (2000 - 800) * 0.25,
  F15: () => 40 + 60 + 25 + 30,
  F17: () => 900 - Math.max(520, 580),
  F19: () => 9700 + (10000 - 9700) / 5,
  F20: () => 5000 + 900 - 300 - 200,
  F21: () => 8000 + 1000 - 400 + 700 - 150,
  F24: () => -(1000 * (145 - 140)), // 負債が円安で増える＝差損
  F25: () => 10000 - 6500 - 2000 + 80 - 200,
  F26: () => 2100 - (1500 + 500) * 0.8,
  F27: () => 800 * 0.25,
  F29: () => -(500 * 0.3),
  F30: () => 10000 * ((300e6 / 10000) / (1000e6 / 20000)),
  A01: () => r1(120 / ((900 + 1100) / 2) * 100),
  A08: () => r1((900 + 30 + 20) / 100),
  A09: () => r1((200 + 400) / (3600 / 12)),
  A11: () => 1000 * (2.5 + 1.5 - 2.0),
  A12: () => 45 + 30 - 40,
  A13: () => 1200 / ((5000 - 3000) / 5000),
  A14: () => r1((8000 - 6000) / 8000 * 100),
  A16: () => 60000 / 20,
  A17: () => 800 + 300 - 200 + 100 + 50 - 250,
  A18: () => 50 + 300 + 200 + 100,
  A19: () => 80 + 50 - 60 + 70 - 40
};
const pairs = {
  A04: () => [r1(200 / 5000 * 100), r1(5000 / 4000 * 100) / 100, r1(200 / 4000 * 100)],
  A05: () => [r1(1550 / 1000 * 100), r1((300 + 200 + 400 + 100) / 1000 * 100)],
  A06: () => [r1(2000 / 8000 * 100), r1(6000 / 2000 * 100)],
  A20: () => [r1(150 / 500 * 100), r1((150 + 100) / 500 * 100)]
};
let checked = 0;
for (const [id, f] of Object.entries(expect)) {
  const want = f(), got = num(pick(id));
  checked++;
  if (Math.abs(want - got) > 1e-9) ng(`${id} 再計算${want} ≠ 正解の選択肢「${pick(id)}」`);
  // 同じ値の選択肢が他にないこと（正解が一つ）
  const q = Q.find((x) => x.id === id);
  const same = q.choices.filter((c) => Math.abs(num(c) - want) < 1e-9).length;
  if (same !== 1) ng(`${id} 再計算値と同じ数値の選択肢が${same}個ある`);
}
for (const [id, f] of Object.entries(pairs)) {
  const want = f(); checked++;
  const q = Q.find((x) => x.id === id);
  const hits = q.choices.map((c, i) => {
    const ns = (c.match(/[\d.]+/g) || []).map(Number);
    return ns.length === want.length && ns.every((v, k) => Math.abs(v - want[k]) < 1e-9) ? i + 1 : 0;
  }).filter(Boolean);
  if (hits.length !== 1 || hits[0] !== q.answer) ng(`${id} 組合せの再計算 ${want.join("/")} と正解(${q.answer})が一致しない hits=${hits}`);
}
// 計算問題で検算表に入っていないものがないか
for (const q of Q) if (q.kind === "計算" && !expect[q.id] && !pairs[q.id]) ng(`${q.id} 検算が未登録`);
console.log(`再計算した計算問題：${checked}問`);

// 3) 合否ラインの境目（1問2点、60点で合格）
const score = (n) => n * 2;
if (score(29) !== 58 || score(30) !== 60) ng("得点計算");
console.log(`境目：29問=${score(29)}点（不合格）、30問=${score(30)}点（合格ライン）`);
console.log(errors ? `\n${errors}件の問題があります` : "\nすべてOK");
process.exit(errors ? 1 : 0);
