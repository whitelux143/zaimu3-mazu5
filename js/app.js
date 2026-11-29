/* 財務3級 まず5問 ― 画面と学習ロジック
 * 問題データは data/questions.js、分野と暗記ポイントは data/points.js にあります。
 * 学習履歴はこの端末のブラウザ（localStorage）に保存します。サーバーには送りません。
 */
(function () {
  "use strict";

  var Q = window.QUESTIONS || [];
  var CATS = window.CATEGORIES || [];
  var POINTS = window.POINTS || {};
  var BY_ID = {};
  Q.forEach(function (q) { BY_ID[q.id] = q; });

  var KEY = "zaimu3-mazu5-v1";
  var SET = 5;                         // 練習1回の問題数
  var MOCK_NEED = { "財務諸表": 30, "財務分析": 20 };
  var MOCK_MS = 120 * 60 * 1000;       // 120分
  var PASS = 60;                       // 合格点
  var NUM = ["(1)", "(2)", "(3)", "(4)", "(5)"];

  /* ---------- 保存 ---------- */
  var storageOk = true;
  function blank() { return { v: 1, stats: {}, review: {}, session: null, mock: null, history: [] }; }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      var s = JSON.parse(raw);
      var b = blank();
      for (var k in b) if (!(k in s)) s[k] = b[k];
      // データから消えた問題を履歴から外す
      ["stats", "review"].forEach(function (k) { for (var id in s[k]) if (!BY_ID[id]) delete s[k][id]; });
      return s;
    } catch (e) { storageOk = false; return blank(); }
  }
  var S = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; }
    catch (e) { storageOk = false; }
  }

  /* ---------- 小道具 ---------- */
  var app = document.getElementById("app");
  function h(html) { app.innerHTML = html; window.scrollTo(0, 0); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function catName(id) { var c = CATS.filter(function (x) { return x.id === id; })[0]; return c ? c.name : ""; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function wrapTables(html) { return html.replace(/<table/g, '<div class="tblwrap"><table').replace(/<\/table>/g, "</table></div>"); }
  function on(sel, fn) { var els = app.querySelectorAll(sel); for (var i = 0; i < els.length; i++) els[i].addEventListener("click", fn); }
  function seen(id) { return !!S.stats[id]; }
  function reviewIds() { return Q.filter(function (q) { return S.review[q.id]; }).map(function (q) { return q.id; }); }
  function priority(q) { return q.freq * 10 + (q.level === "基本" ? 5 : 0); }
  function byPriority(a, b) { return priority(BY_ID[b]) - priority(BY_ID[a]) || Q.indexOf(BY_ID[a]) - Q.indexOf(BY_ID[b]); }

  function record(id, ok) {
    var st = S.stats[id] || { n: 0, ok: 0 };
    st.n++; if (ok) st.ok++;
    st.last = ok ? "ok" : "ng"; st.at = Date.now();
    S.stats[id] = st;
  }

  /* ---------- 出題の選び方 ---------- */
  function pickMazu5() {
    var ids = [];
    var first = Object.keys(S.stats).length === 0;
    if (first) {
      // 初回：3回とも出た基本問題から、財務諸表3問・財務分析2問
      var f = Q.filter(function (q) { return q.sec === "財務諸表"; }).map(function (q) { return q.id; }).sort(byPriority);
      var a = Q.filter(function (q) { return q.sec === "財務分析"; }).map(function (q) { return q.id; }).sort(byPriority);
      return f.slice(0, 3).concat(a.slice(0, 2));
    }
    // 2回目以降：復習対象（間違い優先）を最大2問＋未出題をよく出る順
    var ng = reviewIds().filter(function (id) { return S.review[id] === "ng"; });
    var fl = reviewIds().filter(function (id) { return S.review[id] === "flag"; });
    shuffle(ng).concat(shuffle(fl)).slice(0, 2).forEach(function (id) { ids.push(id); });
    var unseen = Q.filter(function (q) { return !seen(q.id) && ids.indexOf(q.id) < 0; }).map(function (q) { return q.id; }).sort(byPriority);
    // 財務諸表と財務分析が偏らないよう交互に取る
    var uf = unseen.filter(function (id) { return id[0] === "F"; }), ua = unseen.filter(function (id) { return id[0] === "A"; });
    while (ids.length < SET && (uf.length || ua.length)) {
      var nF = ids.filter(function (id) { return id[0] === "F"; }).length;
      var nA = ids.length - nF;
      var takeF = uf.length && (!ua.length || nF * 2 <= nA * 3);
      ids.push(takeF ? uf.shift() : ua.shift());
    }
    if (ids.length < SET) {
      // 全問を一度解いたら、最後に解いたのが古いもの・正答率が低いものから
      var rest = Q.filter(function (q) { return ids.indexOf(q.id) < 0; }).sort(function (x, y) {
        var sx = S.stats[x.id] || {}, sy = S.stats[y.id] || {};
        var rx = sx.n ? sx.ok / sx.n : 0, ry = sy.n ? sy.ok / sy.n : 0;
        return rx - ry || (sx.at || 0) - (sy.at || 0);
      });
      rest.slice(0, SET - ids.length).forEach(function (q) { ids.push(q.id); });
    }
    return ids;
  }
  function pickCategory(cat) {
    var all = Q.filter(function (q) { return q.cat === cat; });
    var un = all.filter(function (q) { return !seen(q.id); });
    var done = all.filter(function (q) { return seen(q.id); }).sort(function (x, y) {
      var sx = S.stats[x.id], sy = S.stats[y.id];
      return (sx.ok / sx.n) - (sy.ok / sy.n) || sx.at - sy.at;
    });
    return shuffle(un).concat(done).slice(0, SET).map(function (q) { return q.id; });
  }

  /* ---------- 練習セッション ---------- */
  function startSession(mode, title, ids, note) {
    if (!ids.length) return home();
    S.session = { mode: mode, title: title, ids: ids, i: 0, pick: null, done: {}, note: note || "" };
    save();
    go("quiz");
  }

  function qBlock(q) {
    return '<div><span class="tag">' + esc(q.sec) + "・" + esc(catName(q.cat)) + "</span>" +
      '<span class="tag">' + esc(q.kind) + "</span>" +
      (q.freq >= 2 ? '<span class="tag freq">3回中' + q.freq + "回出題の論点</span>" : "") + "</div>" +
      '<div class="qtext">' + wrapTables(q.q) + "</div>";
  }

  function feedback(q, picked) {
    var ok = picked === q.answer;
    var html = '<div class="verdict ' + (ok ? "ok" : "ng") + '">' + (ok ? "○ 正解" : "× 不正解") +
      "</div>" + '<div class="fb">' +
      '<span class="lbl">正解は ' + NUM[q.answer - 1] + "</span><div>" + esc(q.exp) + "</div>";
    if (q.calc) {
      html += '<span class="lbl">計算</span><ul class="calc">' +
        '<li data-k="使う式">' + esc(q.calc[0]) + "</li>" +
        '<li data-k="数字を入れる">' + esc(q.calc[1]) + "</li>" +
        '<li data-k="答え">' + esc(q.calc[2]) + "</li></ul>";
    }
    html += '<span class="lbl">これだけ覚える</span><div class="memo">' + esc(q.point) + "</div>";
    if (q.trap) html += '<span class="lbl">引っかけ注意</span><div class="trap">' + esc(q.trap) + "</div>";
    html += "</div>";
    return html;
  }

  function choiceList(q, picked, reveal) {
    var out = '<div class="choices" role="list">';
    q.choices.forEach(function (c, i) {
      var n = i + 1, cls = "choice", mk = "";
      if (reveal) {
        if (n === q.answer) { cls += " ok"; mk = "○ 正解"; }
        else if (n === picked) { cls += " ng"; mk = "× あなたの答え"; }
      } else if (n === picked) cls += " sel";
      out += '<button type="button" class="' + cls + '" data-n="' + n + '"' + (reveal ? " disabled" : "") + '><span class="no">' + NUM[i] + "</span><span>" + esc(c) + '</span><span class="mk">' + mk + "</span></button>";
    });
    return out + "</div>";
  }

  function quiz() {
    var se = S.session;
    if (!se) return home();
    if (se.i >= se.ids.length) return sessionResult();
    var q = BY_ID[se.ids[se.i]];
    if (!q) { se.ids.splice(se.i, 1); save(); return quiz(); }
    var answered = se.done[q.id] !== undefined;
    var picked = answered ? se.done[q.id] : se.pick;
    var total = se.ids.length, cur = se.i + 1;
    var html = '<div class="sub">' + esc(se.title) + "</div>" +
      (se.note && se.i === 0 && !answered ? '<div class="notice">' + esc(se.note) + "</div>" : "") +
      '<div class="progress"><span class="count">' + cur + " / " + total + '問</span><div class="pbar"><i style="width:' + Math.round(((answered ? cur : cur - 1) / total) * 100) + '%"></i></div></div>' +
      '<div class="card">' + qBlock(q) + choiceList(q, picked, answered) + "</div>";
    if (!answered) {
      html += '<button type="button" class="btn primary" id="btnCheck"' + (picked ? "" : " disabled") + ">答え合わせ</button>" +
        '<p class="sub">選択肢を押してから「答え合わせ」を押します。</p>';
    } else {
      var ok = se.done[q.id] === q.answer;
      html += feedback(q, se.done[q.id]);
      if (ok) {
        html += '<label class="check"><input type="checkbox" id="chkFlag"' + (S.review[q.id] === "flag" ? " checked" : "") + "> 自信がなかったので「あとで復習」に入れる</label>";
      } else {
        html += '<p class="sub">この問題は「間違いを解き直す」に自動で入りました。</p>';
      }
      html += '<button type="button" class="btn primary" id="btnNext">' + (cur < total ? "次の問題へ" : "結果を見る") + "</button>";
    }
    html += '<button type="button" class="linkbtn" id="btnQuit">中断してホームへ（続きから再開できます）</button>';
    h(html);

    if (!answered) {
      on(".choice", function () { var y = window.scrollY; se.pick = Number(this.getAttribute("data-n")); save(); quiz(); window.scrollTo(0, y); });
      on("#btnCheck", function () {
        if (!se.pick) return;
        var ok = se.pick === q.answer;
        se.done[q.id] = se.pick; se.pick = null;
        record(q.id, ok);
        if (!ok) S.review[q.id] = "ng";
        else if (se.mode === "review") delete S.review[q.id];   // 解き直しで正解→通常の復習待ちから外す
        else if (S.review[q.id] === "ng") delete S.review[q.id];
        save(); quiz();
        var v = app.querySelector(".verdict"); if (v) v.scrollIntoView({ block: "start" });
      });
    } else {
      var chk = document.getElementById("chkFlag");
      if (chk) chk.addEventListener("change", function () {
        if (this.checked) S.review[q.id] = "flag"; else if (S.review[q.id] === "flag") delete S.review[q.id];
        save();
      });
      on("#btnNext", function () { se.i++; save(); quiz(); });
    }
    on("#btnQuit", function () { go("home"); });
  }

  function sessionResult() {
    var se = S.session;
    var ids = se.ids, ok = 0, rows = "";
    ids.forEach(function (id) {
      var q = BY_ID[id]; if (!q) return;
      var good = se.done[id] === q.answer; if (good) ok++;
      rows += "<li><span class=\"" + (good ? "okc" : "ngc") + "\">" + (good ? "○" : "×") + "</span> " + esc(q.topic) +
        ' <span class="sub">（' + esc(catName(q.cat)) + "）</span></li>";
    });
    var mode = se.mode, cat = se.cat;
    S.session = null; save();
    var nReview = reviewIds().length;
    h("<h1>結果</h1>" +
      '<div class="card"><div class="big">' + ok + " / " + ids.length + '<span style="font-size:20px">問 正解</span></div><ul class="list">' + rows + "</ul></div>" +
      '<button type="button" class="btn primary" id="again">もう一度「まず5問」</button>' +
      '<button type="button" class="btn" id="rv"><span class="t">間違いを解き直す</span><span class="s">復習待ち ' + nReview + "問</span></button>" +
      '<button type="button" class="btn" id="cats"><span class="t">分野別に解く</span></button>' +
      '<button type="button" class="btn center" id="hm">ホームへ</button>');
    on("#again", function () { startSession("mazu5", "まず5問", pickMazu5()); });
    on("#rv", function () { go("review"); });
    on("#cats", function () { go("cats"); });
    on("#hm", function () { go("home"); });
  }

  /* ---------- ホーム ---------- */
  function totals() {
    var n = 0, ok = 0, kinds = 0;
    for (var id in S.stats) { n += S.stats[id].n; ok += S.stats[id].ok; kinds++; }
    return { n: n, ok: ok, kinds: kinds };
  }
  function home() {
    var t = totals(), first = t.kinds === 0;
    var se = S.session, mk = S.mock && !S.mock.submitted ? S.mock : null;
    var nReview = reviewIds().length;
    var html = "";
    if (!storageOk) html += '<div class="notice">このブラウザでは学習記録を保存できません（プライベートモードなど）。解くことはできますが、閉じると記録は消えます。</div>';
    if (se) {
      var doneN = Object.keys(se.done).length;
      html += '<div class="notice">「' + esc(se.title) + "」の途中です（" + doneN + " / " + se.ids.length + '問）。<button type="button" class="linkbtn" id="resume">続きから再開する</button></div>';
    }
    html += '<button type="button" class="btn primary hero" id="mazu5">まず5問<span class="s">' +
      (first ? "よく出る基本から始めます" : "まだ解いていない問題と復習をまぜて出題") + "</span></button>";
    html += '<button type="button" class="btn" id="cats"><span class="t">分野別に解く</span><span class="s">10分野から選んで5問ずつ</span></button>';
    html += '<button type="button" class="btn" id="rv"><span class="t">間違いを解き直す</span><span class="s">復習待ち ' + nReview + "問</span></button>";
    html += '<button type="button" class="btn" id="pts"><span class="t">これだけ覚える</span><span class="s">分野ごとの必須ポイント</span></button>';
    html += '<button type="button" class="btn" id="mock"><span class="t">本番形式 50問</span><span class="s">' +
      (mk ? "途中から再開できます（" + Object.keys(mk.answers).length + " / " + mk.ids.length + "問 解答済み）" : "120分・財務諸表30問＋財務分析20問") + "</span></button>";
    html += '<div class="card"><div class="stat"><span>解いた問題</span><b>' + t.kinds + " / " + Q.length + '問</b></div>' +
      '<div class="stat"><span>正答率（のべ）</span><b>' + (t.n ? Math.round((t.ok / t.n) * 100) + "%（" + t.ok + " / " + t.n + "）" : "―") + "</b></div>";
    if (S.history.length) {
      var last = S.history[S.history.length - 1];
      html += '<div class="stat"><span>前回の本番形式</span><b>' + last.score + "点 / 100</b></div>";
    }
    html += '</div><p class="sub">試験は五択50問（財務諸表30問・財務分析20問）。1問2点で、30問正解（60点）が合格の目安です。</p>';
    h(html);
    on("#resume", function () { go("quiz"); });
    on("#mazu5", function () {
      confirmReplace(function () { startSession("mazu5", "まず5問", pickMazu5()); });
    });
    on("#cats", function () { go("cats"); });
    on("#rv", function () { go("review"); });
    on("#pts", function () { go("points"); });
    on("#mock", function () { go("mock"); });
  }
  function confirmReplace(fn) {
    if (!S.session) return fn();
    ask("途中の練習があります。新しく始めると途中の分は破棄されます（解いた分の記録は残ります）。始めますか？", fn);
  }
  // ブラウザの確認ダイアログを使わない、画面内の確認ボックス
  function ask(msg, onYes, yesLabel) {
    var old = document.getElementById("dlg"); if (old) old.remove();
    var d = document.createElement("div");
    d.id = "dlg"; d.className = "dlg"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true");
    d.innerHTML = '<div class="dlg-box"><p>' + esc(msg).replace(/\n/g, "<br>") + '</p><div class="row"><button type="button" class="btn" id="dlgNo">やめる</button><button type="button" class="btn primary" id="dlgYes">' + esc(yesLabel || "はい") + "</button></div></div>";
    document.body.appendChild(d);
    document.getElementById("dlgNo").addEventListener("click", function () { d.remove(); });
    document.getElementById("dlgYes").addEventListener("click", function () { d.remove(); onYes(); });
    document.getElementById("dlgYes").focus();
  }

  /* ---------- 分野別 ---------- */
  function cats() {
    var html = "<h1>分野別に解く</h1>";
    ["財務諸表", "財務分析"].forEach(function (sec) {
      html += "<h2>" + sec + "</h2>";
      CATS.filter(function (c) { return c.sec === sec; }).forEach(function (c) {
        var qs = Q.filter(function (q) { return q.cat === c.id; });
        var n = 0, ok = 0;
        qs.forEach(function (q) { var s = S.stats[q.id]; if (s) { n += s.n; ok += s.ok; } });
        var cnt = qs.length >= SET ? SET + "問ずつ出題" : "収録" + qs.length + "問のため" + qs.length + "問を出題";
        html += '<button type="button" class="btn" data-cat="' + c.id + '"' + (qs.length ? "" : " disabled") + '><span class="t">' + c.id + ". " + esc(c.name) +
          '</span><span class="s">正解 ' + ok + " ／ 解いた " + n + "　・　" + cnt + (qs.length >= SET ? "（収録" + qs.length + "問）" : "") + "</span></button>";
      });
    });
    html += '<p class="sub">「正解／解いた」は、その分野で答えた回数の合計です。</p>';
    h(html);
    on("[data-cat]", function () {
      var c = Number(this.getAttribute("data-cat"));
      var qs = Q.filter(function (q) { return q.cat === c; });
      var note = qs.length < SET ? "この分野は収録" + qs.length + "問のため、" + qs.length + "問を出題します。" : "";
      confirmReplace(function () { startSession("cat", "分野別：" + catName(c), pickCategory(c), note); });
    });
  }

  /* ---------- 解き直し ---------- */
  function review() {
    var ids = reviewIds();
    var ng = ids.filter(function (id) { return S.review[id] === "ng"; });
    var fl = ids.filter(function (id) { return S.review[id] === "flag"; });
    var html = "<h1>間違いを解き直す</h1>";
    if (!ids.length) {
      html += '<div class="card"><p>いま復習待ちの問題はありません。</p><p class="sub">間違えた問題は自動でここに入ります。正解しても自信がなかった問題は、答え合わせの画面で「あとで復習」に入れられます。</p></div>' +
        '<button type="button" class="btn primary" id="mazu5">まず5問を解く</button>' +
        '<button type="button" class="btn" id="cats"><span class="t">分野別に解く</span></button>';
      h(html);
      on("#mazu5", function () { startSession("mazu5", "まず5問", pickMazu5()); });
      on("#cats", function () { go("cats"); });
      return;
    }
    html += '<div class="card"><div class="stat"><span>間違えた問題</span><b>' + ng.length + '問</b></div><div class="stat"><span>あとで復習</span><b>' + fl.length + "問</b></div></div>";
    html += '<button type="button" class="btn primary" id="go">解き直す（' + Math.min(SET, ids.length) + "問）</button>";
    html += '<p class="sub">解き直して正解すると、復習待ちから外れます。</p><h2>復習待ちの一覧</h2><ul class="list card">';
    ng.concat(fl).forEach(function (id) {
      var q = BY_ID[id];
      html += "<li>" + (S.review[id] === "ng" ? '<span class="ngc">× 間違い</span>' : '<span class="tag freq">あとで復習</span>') + " " + esc(q.topic) + ' <span class="sub">（' + esc(catName(q.cat)) + "）</span></li>";
    });
    html += "</ul>";
    h(html);
    on("#go", function () {
      confirmReplace(function () { startSession("review", "間違いを解き直す", shuffle(ng).concat(shuffle(fl)).slice(0, SET)); });
    });
  }

  /* ---------- これだけ覚える ---------- */
  function points(catSel) {
    var html = "<h1>これだけ覚える</h1><p class=\"sub\">各分野の必須ポイント。覚えたら、すぐ下のボタンで関連問題を解いて確かめましょう。</p>";
    CATS.forEach(function (c) {
      var list = POINTS[c.id] || [];
      html += '<details class="rv"' + (catSel === c.id ? " open" : "") + ' id="cat' + c.id + '"><summary><b>' + c.id + ". " + esc(c.name) + '</b> <span class="sub">' + list.length + "項目</span></summary><dl>";
      var qs = [];
      list.forEach(function (p) {
        html += '<div class="pt"><dt>' + esc(p.term) + '</dt><dd><span class="k">ひとことでいうと</span>' + esc(p.plain) + '</dd><dd><span class="k">式・見分け方</span>' + esc(p.rule) + "</dd></div>";
        p.qs.forEach(function (id) { if (qs.indexOf(id) < 0 && BY_ID[id]) qs.push(id); });
      });
      html += '</dl><button type="button" class="btn primary" data-pq="' + c.id + '">この分野の関連問題を解く（' + Math.min(qs.length, SET) + "問）</button></details>";
    });
    h(html);
    on("[data-pq]", function () {
      var c = Number(this.getAttribute("data-pq"));
      var qs = [];
      (POINTS[c] || []).forEach(function (p) { p.qs.forEach(function (id) { if (qs.indexOf(id) < 0 && BY_ID[id]) qs.push(id); }); });
      confirmReplace(function () { startSession("points", "これだけ覚える：" + catName(c), qs.slice(0, SET)); });
    });
  }

  /* ---------- 本番形式 50問 ---------- */
  function mockAvailable() {
    var r = {};
    for (var sec in MOCK_NEED) r[sec] = Q.filter(function (q) { return q.sec === sec; }).length;
    return r;
  }
  function mockStart() {
    var av = mockAvailable(), mk = S.mock && !S.mock.submitted ? S.mock : null;
    var html = "<h1>本番形式 50問</h1>";
    var short = 0, rows = "";
    for (var sec in MOCK_NEED) {
      var lack = Math.max(0, MOCK_NEED[sec] - av[sec]); short += lack;
      rows += "<li class=\"stat\"><span>" + sec + "</span><b>" + Math.min(av[sec], MOCK_NEED[sec]) + " / " + MOCK_NEED[sec] + "問" + (lack ? '　<span class="ngc">不足' + lack + "問</span>" : "") + "</b></li>";
    }
    html += '<div class="card"><ul class="list">' + rows + "</ul></div>";
    html += '<div class="card"><p>五択50問・120分。途中で飛ばす・戻る・見直しの印を付けることができます。正解と解説は提出後に表示します。</p><p class="sub">得点は1問2点（100点満点）。60点（30問正解）が合格の目安です。合否は合計点で判定します。タイマーはこの画面を開いている間だけ進み、閉じても続きから再開できます。</p></div>';
    if (short) {
      html += '<div class="notice">検算済みの問題が' + short + "問足りないため、いまは50問模試を始められません。問題を追加すると使えるようになります。ほかの練習機能はそのまま使えます。</div>";
      html += '<button type="button" class="btn center" id="hm">ホームへ</button>';
      h(html); on("#hm", function () { go("home"); }); return;
    }
    if (mk) {
      html += '<button type="button" class="btn primary" id="resume">続きから再開（残り ' + fmt(MOCK_MS - mk.elapsed) + "）</button>";
      html += '<button type="button" class="linkbtn" id="restart">最初からやり直す（途中の解答は破棄）</button>';
    } else {
      html += '<button type="button" class="btn primary" id="start">開始する</button>';
    }
    if (S.history.length) {
      html += "<h2>これまでの結果</h2><ul class=\"list card\">";
      S.history.slice(-5).reverse().forEach(function (r) {
        html += '<li class="stat"><span>' + new Date(r.at).toLocaleDateString("ja-JP") + "</span><b>" + r.score + "点" + (r.score >= PASS ? '　<span class="okc">60点以上</span>' : "") + "</b></li>";
      });
      html += "</ul>";
    }
    h(html);
    on("#start", newMock);
    on("#resume", function () { go("mockq"); });
    on("#restart", function () { ask("途中の解答を破棄して、最初からやり直しますか？", newMock, "やり直す"); });
  }
  function newMock() {
    var ids = [];
    for (var sec in MOCK_NEED) {
      var pool = shuffle(Q.filter(function (q) { return q.sec === sec; }).map(function (q) { return q.id; }));
      ids = ids.concat(pool.slice(0, MOCK_NEED[sec]));   // 1回の模試の中で重複なし
    }
    S.mock = { ids: ids, answers: {}, marks: {}, i: 0, elapsed: 0, submitted: false, startedAt: Date.now() };
    save(); go("mockq");
  }
  function fmt(ms) {
    ms = Math.max(0, ms);
    var s = Math.floor(ms / 1000), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    return (hh ? hh + ":" : "") + (hh && mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss;
  }
  var timerId = null, tickAt = 0;
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
  function startTimer() {
    stopTimer(); tickAt = Date.now();
    timerId = setInterval(function () {
      var mk = S.mock; if (!mk || mk.submitted) return stopTimer();
      var now = Date.now(); mk.elapsed += now - tickAt; tickAt = now; save();
      var el = document.getElementById("timer");
      if (el) { el.textContent = "残り " + fmt(MOCK_MS - mk.elapsed); if (MOCK_MS - mk.elapsed < 10 * 60 * 1000) el.className = "timer low"; }
      if (mk.elapsed >= MOCK_MS) { stopTimer(); submitMock(true); }
    }, 1000);
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (timerId && S.mock) { S.mock.elapsed += Date.now() - tickAt; save(); } stopTimer(); }
    else if (currentView === "mockq" && S.mock && !S.mock.submitted) startTimer();
  });

  function mockQ(showGrid) {
    var mk = S.mock;
    if (!mk || mk.submitted) return go("mock");
    var q = BY_ID[mk.ids[mk.i]];
    var answeredN = Object.keys(mk.answers).length;
    var html = '<div class="mockbar"><span class="count"><b>問' + (mk.i + 1) + "</b> / " + mk.ids.length + '</span><span class="timer' + (MOCK_MS - mk.elapsed < 600000 ? " low" : "") + '" id="timer">残り ' + fmt(MOCK_MS - mk.elapsed) + "</span></div>" +
      '<div class="progress"><div class="pbar"><i style="width:' + Math.round((answeredN / mk.ids.length) * 100) + '%"></i></div><span class="sub">解答 ' + answeredN + "問</span></div>";
    if (showGrid) {
      html += '<div class="card"><b>問題一覧</b><div class="legend">青＝解答済み　★＝見直しの印　枠＝いまの問題</div><div class="grid">';
      mk.ids.forEach(function (id, i) {
        var cls = (mk.answers[id] ? "ans " : "") + (mk.marks[id] ? "mkd " : "") + (i === mk.i ? "cur" : "");
        html += '<button type="button" class="' + cls + '" data-j="' + i + '">' + (i + 1) + "</button>";
      });
      html += '</div><button type="button" class="btn center" id="closeGrid">問題に戻る</button></div>';
    } else {
      html += '<div class="card">' + (mk.i === 0 ? '<div class="sub">問1〜30：財務諸表</div>' : mk.i === 30 ? '<div class="sub">問31〜50：財務分析</div>' : "") +
        '<div class="qtext">' + wrapTables(q.q) + "</div>" + choiceList(q, mk.answers[q.id], false) + "</div>" +
        '<div class="navrow"><button type="button" class="btn" id="prev"' + (mk.i === 0 ? " disabled" : "") + '>◀ 前へ</button><button type="button" class="btn" id="next"' + (mk.i === mk.ids.length - 1 ? " disabled" : "") + ">次へ ▶</button></div>" +
        '<div class="navrow"><button type="button" class="btn markbtn' + (mk.marks[q.id] ? " on" : "") + '" id="mark">' + (mk.marks[q.id] ? "★ 見直し印あり" : "☆ 見直しの印") + '</button><button type="button" class="btn" id="grid">一覧から選ぶ</button></div>' +
        '<p class="sub">答えを取り消すときは、選んだ選択肢をもう一度押します。</p>';
    }
    html += '<button type="button" class="btn primary" id="submit">提出して採点する</button>' +
      '<button type="button" class="linkbtn" id="pause">中断してホームへ（続きから再開できます）</button>';
    h(html);
    on(".choice", function () {
      var n = Number(this.getAttribute("data-n"));
      var y = window.scrollY;
      if (mk.answers[q.id] === n) delete mk.answers[q.id]; else mk.answers[q.id] = n;
      save(); mockQ(false); window.scrollTo(0, y);
    });
    on("#prev", function () { mk.i--; save(); mockQ(false); });
    on("#next", function () { mk.i++; save(); mockQ(false); });
    on("#mark", function () { var y = window.scrollY; if (mk.marks[q.id]) delete mk.marks[q.id]; else mk.marks[q.id] = 1; save(); mockQ(false); window.scrollTo(0, y); });
    on("#grid", function () { mockQ(true); });
    on("#closeGrid", function () { mockQ(false); });
    on("[data-j]", function () { mk.i = Number(this.getAttribute("data-j")); save(); mockQ(false); });
    on("#pause", function () { go("home"); });
    on("#submit", function () {
      var left = mk.ids.length - Object.keys(mk.answers).length, marks = Object.keys(mk.marks).length;
      var msg = "提出して採点しますか？" + (left ? "\n未解答が" + left + "問あります。" : "") + (marks ? "\n見直しの印が" + marks + "問あります。" : "");
      ask(msg, function () { submitMock(false); }, "提出する");
    });
    if (!timerId) startTimer();
  }

  function scoreOf(n) { return n * 2; }
  function submitMock(timeUp) {
    stopTimer();
    var mk = S.mock; if (!mk || mk.submitted) return;
    var ok = 0, wrong = [], bySec = {}, byCat = {};
    mk.ids.forEach(function (id) {
      var q = BY_ID[id], good = mk.answers[id] === q.answer;
      if (good) ok++; else wrong.push(id);
      bySec[q.sec] = bySec[q.sec] || [0, 0]; bySec[q.sec][1]++; if (good) bySec[q.sec][0]++;
      byCat[q.cat] = byCat[q.cat] || [0, 0]; byCat[q.cat][1]++; if (good) byCat[q.cat][0]++;
      record(id, good);
      if (!good) S.review[id] = "ng"; else if (S.review[id] === "ng") delete S.review[id];
    });
    mk.submitted = true; mk.timeUp = !!timeUp;
    mk.result = { ok: ok, score: scoreOf(ok), wrong: wrong, bySec: bySec, byCat: byCat };
    S.history.push({ at: Date.now(), score: scoreOf(ok), ok: ok });
    if (S.history.length > 30) S.history = S.history.slice(-30);
    save(); go("mockr");
  }

  function mockResult() {
    var mk = S.mock;
    if (!mk || !mk.submitted) return go("mock");
    var r = mk.result, need = Math.max(0, 30 - r.ok);
    var html = "<h1>本番形式の結果</h1>" + (mk.timeUp ? '<div class="notice">120分になったため自動で提出しました。</div>' : "") +
      '<div class="card"><div class="big">' + r.score + '<span style="font-size:20px"> 点 / 100</span></div>' +
      "<p>" + r.ok + " / " + mk.ids.length + "問 正解</p>" +
      (r.score >= PASS ? '<p class="okc">○ 合格の目安（60点）に届いています。</p>' : '<p class="ngc">60点まであと ' + need + "問（" + need * 2 + "点）</p>") + "</div>";
    html += '<div class="card"><b>大分野別</b><ul class="list">';
    for (var sec in MOCK_NEED) { var b = r.bySec[sec] || [0, 0]; html += '<li class="stat"><span>' + sec + "</span><b>" + b[0] + " / " + b[1] + "問</b></li>"; }
    html += '</ul><p class="sub">学習の目安：財務諸表18問・財務分析12問。合否は合計点で判定します。</p><b>分野別の正解数</b><ul class="list">';
    CATS.forEach(function (c) { var b = r.byCat[c.id]; if (b) html += '<li class="stat"><span>' + c.id + ". " + esc(c.name) + "</span><b>" + b[0] + " / " + b[1] + "</b></li>"; });
    html += "</ul></div>";
    if (r.wrong.length) html += '<button type="button" class="btn primary" id="redo">今回間違えた問題を解き直す（' + r.wrong.length + "問）</button>";
    html += '<button type="button" class="btn" id="again"><span class="t">もう一度 本番形式</span></button><button type="button" class="btn center" id="hm">ホームへ</button>';
    html += "<h2>解答と解説</h2>";
    mk.ids.forEach(function (id, i) {
      var q = BY_ID[id], a = mk.answers[id], good = a === q.answer;
      html += '<details class="rv"><summary><span class="' + (good ? "ans-ok" : "ans-ng") + '">' + (good ? "○" : "×") + "</span> 問" + (i + 1) + "　" + esc(q.topic) +
        ' <span class="sub">あなた ' + (a ? NUM[a - 1] : "未解答") + "／正解 " + NUM[q.answer - 1] + (mk.marks[id] ? "　★" : "") + "</span></summary>" +
        '<div class="qtext">' + wrapTables(q.q) + "</div>" + choiceList(q, a, true) + feedback(q, a) + "</details>";
    });
    h(html);
    on("#redo", function () {
      var w = r.wrong.slice();
      confirmReplace(function () {
        S.session = { mode: "review", title: "本番形式で間違えた問題（" + w.length + "問）", ids: w, i: 0, pick: null, done: {}, note: "" };
        save(); go("quiz");
      });
    });
    on("#again", function () { S.mock = null; save(); go("mock"); });
    on("#hm", function () { go("home"); });
  }

  /* ---------- ヘルプ ---------- */
  function help() {
    h("<h1>ヘルプ</h1>" +
      '<div class="card"><h2>使い方</h2><ul>' +
      "<li><b>まず5問</b>：初回はよく出る基本問題から。2回目以降は、まだ解いていない問題と復習対象をまぜて出します。</li>" +
      "<li><b>分野別に解く</b>：10分野から選んで5問ずつ。問題が5問未満の分野は、出せる数を表示します。</li>" +
      "<li><b>間違いを解き直す</b>：間違えた問題が自動で入ります。正解しても自信がない問題は「あとで復習」に入れられます。解き直して正解すると外れます。</li>" +
      "<li><b>これだけ覚える</b>：分野ごとの必須ポイント。そのまま関連問題を解けます。</li>" +
      "<li><b>本番形式 50問</b>：120分。飛ばす・戻る・見直しの印が使えます。正解と解説は提出後に出ます。</li></ul></div>" +
      '<div class="card"><h2>学習記録について</h2><p>記録はこの端末のこのブラウザの中だけに保存されます。同じ端末・同じブラウザなら、閉じても続きから再開できます。</p>' +
      "<p>別のスマホでも同じURLで学習できますが、<b>記録は端末どうしで自動同期しません</b>。ブラウザの履歴やサイトデータを消すと、記録も消えます。</p></div>" +
      '<div class="card"><h2>問題について</h2><p>収録問題は、第157回・第158回・第160回の出題論点を分析して新しく作ったオリジナル問題です（' + Q.length + "問）。過去問そのものではありません。</p>" +
      '<p class="sub">会計基準等は2024年12月末時点の内容をもとにしています。受験する回の公式テキスト・試験要項もあわせて確認してください。</p></div>' +
      '<button type="button" class="btn" id="reset"><span class="t">学習記録をすべて消す</span><span class="s">この端末の記録を初期状態に戻します</span></button>' +
      '<button type="button" class="btn center" id="hm">ホームへ</button>');
    on("#reset", function () {
      ask("この端末の学習記録・復習対象・途中の模試をすべて消します。よろしいですか？", function () { stopTimer(); S = blank(); save(); go("home"); }, "消す");
    });
    on("#hm", function () { go("home"); });
  }

  /* ---------- 画面切り替え（ブラウザの戻るボタンに対応） ---------- */
  var currentView = "";
  var VIEWS = { home: home, quiz: quiz, cats: cats, review: review, points: function () { points(); }, mock: mockStart, mockq: function () { mockQ(false); }, mockr: mockResult, help: help };
  function go(v) {
    if (location.hash === "#" + v) render(); else location.hash = v;
  }
  function render() {
    var v = (location.hash || "#home").slice(1);
    if (!VIEWS[v]) v = "home";
    if (v !== "mockq") stopTimer();
    currentView = v;
    var dl = document.getElementById("dlg"); if (dl) dl.remove();
    VIEWS[v]();
  }
  window.addEventListener("hashchange", render);
  document.getElementById("btnHome").addEventListener("click", function () { go("home"); });
  document.getElementById("btnHelp").addEventListener("click", function () { go("help"); });
  render();
})();
