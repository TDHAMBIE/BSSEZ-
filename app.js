/* BSSEZ Programme Dashboard. Plain script, no build step.
   Course data lives in data.js. Progress is saved per person through the db capability when the
   page runs inside Claude, and on this device when it does not. */
(function () {
  'use strict';

  var D = window.BSSEZ;
  if (!D) { return; }

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  var ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ENT[c]; }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function deepMerge(a, b) {
    var out = isObj(a) ? clone(a) : {};
    if (!isObj(b)) { return out; }
    Object.keys(b).forEach(function (k) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') { return; }
      out[k] = isObj(b[k]) ? deepMerge(out[k], b[k]) : b[k];
    });
    return out;
  }
  function stable(o) {
    if (Array.isArray(o)) { return '[' + o.map(stable).join(',') + ']'; }
    if (isObj(o)) { return '{' + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(o[k]); }).join(',') + '}'; }
    return JSON.stringify(o);
  }
  function same(a, b) { return stable(a) === stable(b); }
  function oneKey(k, v) { var r = {}; r[k] = v; return r; }
  function plural(n, one, many) { return n === 1 ? one : many; }

  /* ---------- course model ---------- */
  var COURSES = [], BY = Object.create(null);
  D.plan.forEach(function (r) {
    var c = BY[r.code];
    if (!c) { c = BY[r.code] = { code: r.code, name: r.name, cat: r.cat, part: r.part, sems: [] }; COURSES.push(c); }
    c.sems.push(r.sem);
  });
  var TOTAL = COURSES.length;
  var CERTS = D.certs, CERTS_FOR = {};
  CERTS.forEach(function (c) { if (c.course) { (CERTS_FOR[c.course] = CERTS_FOR[c.course] || []).push(c); } });

  var TABS = ['overview', 'courses', 'study', 'aiml', 'assessments', 'results', 'certifications'];
  var TAB_META = {   // [title, optional line under it] shown at the top of each section
    overview: ['Overview', ''],
    courses: ['Courses', ''],
    study: ['Study', ''],
    aiml: ['AI/ML', ''],
    assessments: ['Assessments', ''],
    results: ['Results', 'Your final result symbol for each course, and how they add up.'],
    certifications: ['Certifications', '']
  };
  var CS = [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Completed']];
  var KS = [['todo', 'Not started'], ['study', 'Studying'], ['booked', 'Exam booked'], ['earned', 'Earned']];
  var KS_COURSE = [['todo', 'Not started'], ['study', 'Studying'], ['earned', 'Completed']];   // a course has no exam to book
  function ksFor(c) { return c.kind === 'Course' ? KS_COURSE : KS; }
  var AS = [['todo', 'Not started'], ['doing', 'In progress'], ['submitted', 'Submitted'], ['marked', 'Marked']];
  var AF = [['all', 'All'], AS[1], AS[2], AS[3], AS[0]];   // assessment list filter: All, then each status
  var ATYPES = ['Assignment', 'Quiz / Test', 'Discussion', 'Presentation', 'Exam', 'Mock Examination', 'Project'];
  var DET_MAX = 1000;     // longest Details / coverage text that is saved
  var DET_CLAMP = 240;    // longer details show three lines with a Show more button
  /* Final result symbols, best first: [symbol, short name, full name, colour]. */
  var SYMS = [['1', 'First Division', 'First Division', 'var(--sym-c1)'], ['2.1', 'Upper Second', 'Upper Second Division', 'var(--sym-c21)'], ['2.2', 'Lower Second', 'Lower Second Division', 'var(--sym-c22)'], ['3', 'Pass', 'Pass', 'var(--sym-c3)'], ['F', 'Fail', 'Fail', 'var(--sym-cf)']];
  var REM_MAX = 40;       // longest remark that is saved
  /* Saved items from the earlier list keep working: 'Test' now reads as 'Quiz / Test'; any other old type shows as saved. */
  function typeLabel(t) { return t === 'Test' ? 'Quiz / Test' : (t || ''); }
  var CATCLASS = { 'Core IT': 'core-it', 'Core SE': 'core-se', 'General Education': 'gen-ed', 'Capstone & Practice': 'capstone' };
  /* Study and practice: a suggested topic list for each module (in data.js) plus topics the person adds. */
  var STUDY = D.study || {};
  var TS = { s: [['todo', 'Not started'], ['doing', 'Studying'], ['done', 'Completed']], p: [['todo', 'Not started'], ['doing', 'Practising'], ['done', 'Completed']] };
  var TOPIC_MAX = 90;     // longest topic a person can add
  var MINE_MAX = 30;      // most topics a person can add to one module
  /* AI/ML track: stages, months and items from the career plan (in data.js). It is saved the same way as Study. */
  var AIML = D.aiml || { parts: [], mods: [], pace: { week: 5, year: 200, month: 20 }, note: '' };
  var TA = { s: TS.s, b: [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Completed']] };
  var MLSTEPS = {}, MLORDER = [];     // step id -> { step, part, card }, and the ids in page order
  (AIML.parts || []).forEach(function (p) {
    (p.cards || []).forEach(function (c) {
      (c.steps || []).forEach(function (s) { MLSTEPS[s.id] = { step: s, part: p, card: c }; MLORDER.push(s.id); });
    });
  });

  function rowsOf(p, s) {
    return D.plan.filter(function (r) { return r.part === p && r.sem === s; }).map(function (r) { return BY[r.code]; });
  }
  function label(list, k) {
    for (var i = 0; i < list.length; i++) { if (list[i][0] === k) { return list[i][1]; } }
    return list[0][1];
  }

  /* ---------- state ---------- */
  var KEY = 'bssez.dashboard.v1';
  var S = { courses: {}, certs: {}, study: {} };   // saved progress: only entries the person has touched
  var A = {};                           // assessments by id
  var UI = {
    tab: 'overview',
    f: { part: 'all', status: 'all', cat: 'all', q: '' },
    cf: { start: 'all', status: 'all', grp: 'all', level: 'all' },
    af: { show: 'all' },
    sf: { part: 'all', status: 'all', q: '' },
    sopen: [],      // modules whose topics are showing on the Study tab
    sadd: {},       // text typed into each module's "Add your own topic" box, kept across updates
    mf: { status: 'all', q: '' },
    mopen: [],      // steps whose items are showing on the AI/ML tab
    madd: {},       // text typed into each step's "Add your own" box, kept across updates
    form: { course: '', type: 'Assignment', title: '', open: '', due: '', weight: '', det: '' },
    editId: '',
    open: [],
    adet: [],
    aopen: [],      // modules whose assessments are showing on the Assessments tab
    del: '',
    rform: { course: '', sym: '', rem: '' },
    rEdit: '',
    rdel: '',
    fopen: { a: false, r: false }   // the two Add forms stay closed until the toggle is clicked
  };

  function cget(code) { return S.courses[code] || {}; }
  function cst(code) { return cget(code).s || 'todo'; }
  function kget(id) { return S.certs[id] || {}; }
  function kst(id) { return kget(id).s || 'todo'; }

  /* Study and practice. Saved in S.study: t = status by topic id (not started is simply absent), hide = suggested topics the
     person removed (1) or brought back (0), mine = topics the person added. Everything is read defensively. */
  function sGet() { return isObj(S.study) ? S.study : {}; }
  function tState(id) {
    var t = sGet().t, v = isObj(t) ? t[id] : '';
    return v === 'doing' || v === 'done' ? v : 'todo';
  }
  function tHidden(id) { var h = sGet().hide; return isObj(h) && (h[id] === 1 || h[id] === true); }
  function sBase(code) { return STUDY[code] && Array.isArray(STUDY[code].i) ? STUDY[code].i : []; }
  function mineOf(code) {
    var m = sGet().mine, out = [];
    if (!isObj(m)) { return out; }
    Object.keys(m).forEach(function (id) {
      var x = m[id];
      if (!isObj(x) || x.c !== code || x.x || typeof x.t !== 'string' || !x.t.trim() || (x.k !== 's' && x.k !== 'p')) { return; }
      out.push({ id: id, k: x.k, t: x.t.trim().slice(0, TOPIC_MAX), mine: true, n: typeof x.n === 'number' ? x.n : 0 });
    });
    out.sort(function (a, b) { return a.n - b.n || (a.id < b.id ? -1 : 1); });
    return out;
  }
  /* The topics shown for a module: the suggested ones that were not removed, then the person's own. */
  function topicsOf(code) {
    var list = sBase(code).filter(function (x) { return !tHidden(x.id); }).map(function (x) { return { id: x.id, k: x.k, t: x.t, mine: false }; });
    return list.concat(mineOf(code));
  }
  function sCount(code) {
    var list = topicsOf(code), d = 0, g = 0;
    list.forEach(function (x) { var s = tState(x.id); if (s === 'done') { d++; } else if (s === 'doing') { g++; } });
    return { t: list.length, d: d, g: g };
  }
  function sModState(n) { return n.t && n.d === n.t ? 'done' : (n.d || n.g) ? 'doing' : 'todo'; }
  function barP(state) { return ' data-p="' + state + '"'; }   // colours a progress bar: red, orange or green
  function sMod(code) { return sModState(sCount(code)); }
  function sTotals() {
    var o = { t: 0, d: 0, g: 0, mDone: 0, mDoing: 0, per: {} };
    [1, 2, 3, 4].forEach(function (p) { o.per[p] = { t: 0, d: 0 }; });
    COURSES.forEach(function (c) {
      var n = sCount(c.code), m = sModState(n);
      o.t += n.t; o.d += n.d; o.g += n.g; o.per[c.part].t += n.t; o.per[c.part].d += n.d;
      if (m === 'done') { o.mDone++; } else if (m === 'doing') { o.mDoing++; }
    });
    return o;
  }
  /* A percentage that never reads 0% once something is completed. */
  function spct(d, t) { return t ? 100 * d / t : 0; }
  function spctText(d, t) { var p = spct(d, t); return d && p < 1 ? '&lt;1%' : Math.round(p) + '%'; }
  function sbarW(d, t) { var p = spct(d, t); return d ? Math.max(p, 2) : 0; }
  function sfAll() { return { part: 'all', status: 'all', q: '' }; }
  function sDraft(code) {
    if (!isObj(UI.sadd[code])) { UI.sadd[code] = { t: '', k: 's' }; }
    return UI.sadd[code];
  }

  /* AI/ML track. Saved in S.aiml, which only exists once something is changed, in the same shape as S.study: t = status by item id,
     hide = suggested items the person removed (1) or brought back (0), mine = items the person added. Read defensively. */
  function mGet() { return isObj(S.aiml) ? S.aiml : {}; }
  function mState(id) {
    var t = mGet().t, v = isObj(t) ? t[id] : '';
    return v === 'doing' || v === 'done' ? v : 'todo';
  }
  function mHidden(id) { var h = mGet().hide; return isObj(h) && (h[id] === 1 || h[id] === true); }
  function mBase(code) { var x = MLSTEPS[code]; return x && Array.isArray(x.step.i) ? x.step.i : []; }
  function mMine(code) {
    var m = mGet().mine, out = [];
    if (!isObj(m)) { return out; }
    Object.keys(m).forEach(function (id) {
      var x = m[id];
      if (!isObj(x) || x.c !== code || x.x || typeof x.t !== 'string' || !x.t.trim() || (x.k !== 's' && x.k !== 'b')) { return; }
      out.push({ id: id, k: x.k, t: x.t.trim().slice(0, TOPIC_MAX), mine: true, n: typeof x.n === 'number' ? x.n : 0 });
    });
    out.sort(function (a, b) { return a.n - b.n || (a.id < b.id ? -1 : 1); });
    return out;
  }
  /* The items shown for a step: the suggested ones that were not removed, then the person's own. */
  function mItems(code) {
    var list = mBase(code).filter(function (x) { return !mHidden(x.id); }).map(function (x) { return { id: x.id, k: x.k, t: x.t, mine: false }; });
    return list.concat(mMine(code));
  }
  function mCount(code) {
    var list = mItems(code), d = 0, g = 0;
    list.forEach(function (x) { var s = mState(x.id); if (s === 'done') { d++; } else if (s === 'doing') { g++; } });
    return { t: list.length, d: d, g: g };
  }
  function mStep(code) { return sModState(mCount(code)); }
  /* Totals over the steps that have items. mTotal / mDone count the working months of 2027 (exam months have nothing to tick). */
  function mTotals() {
    var o = { t: 0, d: 0, g: 0, mDone: 0, mTotal: 0, per: {} };
    (AIML.parts || []).forEach(function (p) { o.per[p.id] = { t: 0, d: 0 }; });
    MLORDER.forEach(function (id) {
      var x = MLSTEPS[id], s = x.step;
      if (s.rest) { return; }
      var n = mCount(id), m = sModState(n);
      o.t += n.t; o.d += n.d; o.g += n.g; o.per[x.part.id].t += n.t; o.per[x.part.id].d += n.d;
      if (s.ym) { o.mTotal++; if (m === 'done') { o.mDone++; } }
    });
    return o;
  }
  function mfAll() { return { status: 'all', q: '' }; }
  function mDraft(code) {
    if (!isObj(UI.madd[code])) { UI.madd[code] = { t: '', k: 's' }; }
    return UI.madd[code];
  }
  function nowYM() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }

  function stats() {
    var done = 0, doing = 0, per = {};
    [1, 2, 3, 4].forEach(function (p) { per[p] = { d: 0, t: 0 }; });
    COURSES.forEach(function (c) {
      var s = cst(c.code);
      per[c.part].t++;
      if (s === 'done') { done++; per[c.part].d++; } else if (s === 'doing') { doing++; }
    });
    return { done: done, doing: doing, pct: Math.round(100 * done / TOTAL), per: per };
  }
  function aList() { return Object.keys(A).map(function (id) { var o = clone(A[id]); o.id = id; return o; }); }
  function aSort(a, b) {
    var x = a.due || '9999-99-99', y = b.due || '9999-99-99';
    return x < y ? -1 : x > y ? 1 : (a.ts || 0) - (b.ts || 0);
  }
  function aOpen(a) { return a.status !== 'marked'; }
  function aStat(a) { for (var i = 0; i < AS.length; i++) { if (AS[i][0] === a.status) { return a.status; } } return 'todo'; }
  function afShow() { for (var i = 0; i < AF.length; i++) { if (AF[i][0] === UI.af.show) { return UI.af.show; } } return 'all'; }
  /* The one-week reminder: still to hand in (not Submitted, not Marked), already open, due within 7 days or late. */
  var REMIND_DAYS = 7;
  function aPending(a) { return a.status !== 'submitted' && a.status !== 'marked'; }
  function aOpened(a) { var n = a.open ? daysFrom(a.open) : null; return n == null || n <= 0; }
  function aRemind(a) {
    if (!aPending(a) || !a.due || !aOpened(a)) { return false; }
    var n = daysFrom(a.due);
    return n != null && n <= REMIND_DAYS;
  }

  /* ---------- dates ---------- */
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parseDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function daysFrom(s) {
    var d = parseDate(s);
    if (!d) { return null; }
    var t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((d - t) / 86400000);
  }
  function fmtShort(s) {
    var d = parseDate(s);
    if (!d) { return ''; }
    var y = d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '';
    return d.getDate() + ' ' + MON[d.getMonth()] + y;
  }
  function dueText(n) {
    if (n == null) { return 'No date'; }
    if (n < 0) { return Math.abs(n) + (Math.abs(n) === 1 ? ' day overdue' : ' days overdue'); }
    if (n === 0) { return 'Due today'; }
    if (n === 1) { return 'Due tomorrow'; }
    return 'In ' + n + ' days';
  }
  function dueClass(a) {
    if (!aPending(a)) { return 'ok'; }
    return aRemind(a) ? (daysFrom(a.due) < 0 ? 'bad' : 'warn') : '';
  }

  /* ---------- final results ---------- */
  /* A final result is two fields on the course's saved entry: sym (the symbol) and rem (the remark). Empty sym means no result. */
  function symRow(y) { for (var i = 0; i < SYMS.length; i++) { if (SYMS[i][0] === y) { return SYMS[i]; } } return null; }
  function rGet(code) {
    var x = cget(code), y = x.sym == null ? '' : String(x.sym);
    return symRow(y) ? { sym: y, rem: x.rem == null ? '' : String(x.rem) } : null;
  }
  function rList() {
    var out = [];
    COURSES.forEach(function (c) { var r = rGet(c.code); if (r) { out.push({ c: c, sym: r.sym, rem: r.rem }); } });
    /* Part, then semester, then course code: the order the ZOU results page lists a semester's courses in. */
    return out.sort(function (a, b) { return a.c.part - b.c.part || a.c.sems[0] - b.c.sems[0] || (a.c.code < b.c.code ? -1 : a.c.code > b.c.code ? 1 : 0); });
  }
  function rStats() {
    var list = rList(), by = {}, passed = 0, used = [];
    SYMS.forEach(function (x) { by[x[0]] = 0; });
    list.forEach(function (r) { by[r.sym]++; if (r.sym !== 'F') { passed++; } });
    SYMS.forEach(function (x) { if (by[x[0]]) { used.push(x); } });
    return { n: list.length, passed: passed, failed: list.length - passed, by: by, used: used, best: used[0] || null, worst: used[used.length - 1] || null };
  }
  function rSentence(st) {
    if (!st.n) { return 'No final results yet.'; }
    if (st.used.length === 1) { return (st.n === 1 ? 'Your result is ' : 'All ' + st.n + ' results are ') + 'Symbol ' + st.best[0] + ' (' + st.best[2] + ').'; }
    return st.n + ' results, from Symbol ' + st.best[0] + ' (' + st.best[2] + ') down to Symbol ' + st.worst[0] + ' (' + st.worst[2] + ').';
  }
  /* One bar split by symbol, with a legend that carries the counts. */
  function rBar(st) {
    return '<div class="sbar" aria-hidden="true">' + st.used.map(function (x) { return '<i style="flex:' + st.by[x[0]] + ' 1 0;background:' + x[3] + '"></i>'; }).join('') + '</div>' +
      '<ul class="rleg">' + st.used.map(function (x) {
        return '<li><i style="background:' + x[3] + '"></i><b>' + esc(x[0]) + '</b>&nbsp;' + esc(x[1]) + ' <span class="num">· ' + st.by[x[0]] + ' ' + plural(st.by[x[0]], 'course', 'courses') + '</span></li>';
      }).join('') + '</ul>';
  }
  function symClass(y) { return 'sym-' + (y === 'F' ? 'f' : y.replace('.', '-')); }

  /* ---------- saving ---------- */
  var Store = { mode: 'loading', ready: false, docExists: false, held: false, patch: null, inflight: null, apending: {}, pend: {}, pendV: {}, unsubs: [],
    q: Promise.resolve(), aq: Promise.resolve(), t: null, stateRef: null, aRef: null, retry: 0, aRetry: 0, recovered: false };
  var loadTimer = null, timers = {};

  function later(key, fn, ms) { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms); }
  // The copy on this device is used only when the page cannot reach the account,
  // so one browser never mixes two people's progress.
  function saveLocal() {
    if (Store.mode !== 'local') { return; }
    try { localStorage.setItem(KEY, JSON.stringify({ S: S, A: A })); } catch (e) { /* storage may be unavailable */ }
  }
  function readLocal() {
    var out = { S: { courses: {}, certs: {}, study: {} }, A: {} };
    try {
      var x = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (x && isObj(x.S)) {
        out.S = { courses: isObj(x.S.courses) ? x.S.courses : {}, certs: isObj(x.S.certs) ? x.S.certs : {}, study: isObj(x.S.study) ? x.S.study : {} };
        if (isObj(x.S.aiml)) { out.S.aiml = x.S.aiml; }
        if (isObj(x.A)) { out.A = x.A; }
      }
    } catch (e) { /* ignore */ }
    return out;
  }
  function waiting() { return Store.mode === 'loading' || (Store.mode === 'cloud' && !Store.ready); }
  function setSync(k) {
    var el = $('#sync');
    if (!el) { return; }
    var m = {
      loading: ['Connecting…', ''],
      saving: ['Saving…', ''],
      saved: ['Saved to your account', 'ok'],
      local: ['Saved on this device only', 'warn'],
      error: ['Could not save. Will retry on your next change.', 'bad']
    }[k];
    el.textContent = m[0];
    el.setAttribute('data-state', m[1]);
  }
  function note(t) { var n = $('#note'); if (n) { n.textContent = t; n.hidden = false; } }
  function hideNote() { var n = $('#note'); if (n) { n.hidden = true; } }
  function goLocal(msg) {
    clearTimeout(loadTimer);
    // An account that already holds this person's progress stays the record. One that holds nothing (a view-only
    // viewer, whose writes are refused) is no better a record than this device, so the device copy comes back in.
    var reached = Store.mode === 'cloud' && Store.ready && Store.held;
    Store.mode = 'local';
    Store.unsubs.forEach(function (u) { try { u(); } catch (e) { /* already closed */ } });
    Store.unsubs = [];
    if (!reached) {
      // never reached an account with progress in it: bring in what this device saved earlier, with this visit's edits on top
      var saved = readLocal();
      S = deepMerge(saved.S, S);
      A = Object.assign({}, saved.A, A);
      Object.keys(Store.apending).forEach(function (id) { if (Store.apending[id] === 'del') { delete A[id]; } });
    }
    Store.patch = null; Store.apending = {}; Store.pend = {};
    saveLocal();
    setSync('local');
    hideNote();
    if (msg) { note(msg); }
    renderSoon();
  }

  function editState(patch, delay) {
    S = deepMerge(S, patch);
    Store.patch = deepMerge(Store.patch || {}, patch);
    saveLocal();
    schedule(delay || 0);
  }
  function schedule(delay) {
    if (Store.mode === 'local') { setSync('local'); return; }
    if (waiting()) { setSync('loading'); return; }
    setSync('saving');
    clearTimeout(Store.t);
    Store.t = setTimeout(flush, delay);
  }
  function flush() {
    clearTimeout(Store.t);
    Store.t = null;
    Store.q = Store.q.then(writeState).catch(function () { /* handled in writeState */ });
  }
  function writeState() {
    if (Store.mode !== 'cloud' || !Store.ready || !Store.patch) { return Promise.resolve(); }
    var patch = Store.patch;
    Store.patch = null;
    Store.inflight = patch;
    var op = Store.docExists ? Store.stateRef.update(patch) : Store.stateRef.set(S);
    return op.then(function () {
      Store.docExists = true; Store.held = true; Store.inflight = null; Store.retry = 0; Store.recovered = false;
      if (!Store.patch) { setSync('saved'); }
    }, function (e) {
      Store.inflight = null;
      Store.patch = deepMerge(patch, Store.patch || {});
      failState(e);
    });
  }
  function failState(e) {
    var code = e && e.code;
    if (code === 'unavailable' && Store.retry < 2) {
      Store.retry++;
      setSync('saving');
      setTimeout(flush, 400 + Math.random() * 800);
      return;
    }
    if (code === 'invalid_argument') {
      if (Store.docExists && !Store.recovered) { Store.recovered = true; Store.docExists = false; flush(); return; }
      goLocal('This account cannot save here, so your changes stay on this device.');
      return;
    }
    setSync('error');
  }

  // Assessments are one document each. `pend` marks an item whose latest change has not been handed to the
  // store yet, so a snapshot arriving in that gap cannot undo it on screen.
  function touchA(id) { Store.pendV[id] = (Store.pendV[id] || 0) + 1; Store.pend[id] = true; }
  function aSet(id, obj, delay) {
    A[id] = obj;
    saveLocal();
    if (Store.mode === 'local') { setSync('local'); return; }
    touchA(id);
    if (waiting()) { Store.apending[id] = 'set'; setSync('loading'); return; }
    setSync('saving');
    later('a:' + id, function () { enqueueA('set', id); }, delay || 0);
  }
  function aDel(id) {
    delete A[id];
    saveLocal();
    clearTimeout(timers['a:' + id]);
    if (Store.mode === 'local') { setSync('local'); return; }
    touchA(id);
    if (waiting()) { Store.apending[id] = 'del'; setSync('loading'); return; }
    setSync('saving');
    enqueueA('del', id);
  }
  function enqueueA(op, id) {
    var v = Store.pendV[id];
    Store.aq = Store.aq.then(function () {
      if (Store.mode !== 'cloud') { return undefined; }
      if (Store.pendV[id] === v) { delete Store.pend[id]; }
      var ref = Store.aRef.doc(id);
      if (op === 'del') { return ref.delete(); }
      return A[id] ? ref.set(clone(A[id])) : undefined;
    }).then(function () {
      Store.aRetry = 0;
      if (!Store.patch && Store.mode === 'cloud') { setSync('saved'); }
    }, function (e) { failA(e, op, id); });
  }
  function failA(e, op, id) {
    var code = e && e.code;
    if (code === 'unavailable' && Store.aRetry < 2) {
      Store.aRetry++;
      setTimeout(function () { enqueueA(op, id); }, 400 + Math.random() * 800);
      return;
    }
    if (code === 'invalid_argument') { goLocal('This account cannot save here, so your changes stay on this device.'); return; }
    setSync('error');
  }
  function flushAssessPending() {
    var p = Store.apending;
    Store.apending = {};
    Object.keys(p).forEach(function (id) { enqueueA(p[id], id); });
  }

  function onState(snap) {
    if (Store.mode !== 'cloud') { return; }
    var fc = !!(snap.metadata && snap.metadata.fromCache);
    var exists = !!snap.exists;
    if (!exists && fc) { return; }
    var base = exists ? (snap.data() || {}) : {};
    var next = { courses: isObj(base.courses) ? clone(base.courses) : {}, certs: isObj(base.certs) ? clone(base.certs) : {}, study: isObj(base.study) ? clone(base.study) : {} };
    if (isObj(base.aiml)) { next.aiml = clone(base.aiml); }
    if (Store.inflight) { next = deepMerge(next, Store.inflight); }
    if (Store.patch) { next = deepMerge(next, Store.patch); }
    var first = false;
    if (!fc) {
      first = !Store.ready;
      Store.ready = true;
      Store.docExists = exists;
      Store.held = exists;   // the account holds progress for this person
      clearTimeout(loadTimer);
      hideNote();
      if (first) { setSync('saved'); }
    }
    if (!same(next, S)) { S = next; saveLocal(); renderSoon(); }
    if (!fc && Store.patch) { setSync('saving'); flush(); }
    if (first) { flushAssessPending(); }
  }
  function onAssess(snap) {
    if (Store.mode !== 'cloud') { return; }
    var fc = !!(snap.metadata && snap.metadata.fromCache);
    if (fc && snap.empty) { return; }
    var next = {};
    snap.docs.forEach(function (d) { next[d.id] = clone(d.data()); });
    Object.keys(Store.pend).forEach(function (id) { if (A[id]) { next[id] = A[id]; } else { delete next[id]; } });
    if (!same(next, A)) { A = next; renderSoon(); }
  }
  function onErr() {
    if (Store.mode !== 'cloud') { return; }
    if (!Store.ready) { goLocal(); } else { setSync('error'); }
  }

  async function connect() {
    if (!(window.claude && typeof window.claude.use === 'function')) { goLocal(); return; }
    setSync('loading');
    loadTimer = setTimeout(function () {
      if (waiting()) { note('Your saved progress is taking a while to load. Changes you make now will be saved once it connects, so keep this page open.'); }
    }, 10000);
    var db = null, user = null, uid = null;
    try { db = await window.claude.use('db'); } catch (e) { db = null; }
    try { user = await window.claude.use('user'); } catch (e) { user = null; }
    try { uid = user ? await user.id() : null; } catch (e) { uid = null; }
    if (!db || !uid) { goLocal(); return; }
    // A view-only or comment-only person can open this page but cannot save to it: use this device from the start.
    // When the platform says nothing (null) or the call fails, carry on and let a refused write decide.
    var mayWrite = null;
    try { mayWrite = typeof user.can === 'function' ? await user.can('data.write') : null; } catch (e) { mayWrite = null; }
    if (mayWrite === false) { goLocal(); return; }
    try {
      Store.mode = 'cloud';
      Store.stateRef = db.collection('data/users/' + uid).doc('state');
      Store.aRef = Store.stateRef.collection('assessments');
      Store.unsubs.push(Store.stateRef.onSnapshot(onState, onErr));
      Store.unsubs.push(Store.aRef.onSnapshot(onAssess, onErr));
    } catch (e) { goLocal(); }
  }

  /* ---------- html builders ---------- */
  function segHtml(list, cur, act, id, aria, ctx) {
    var h = '<div class="seg" role="group" aria-label="' + esc(aria) + '">';
    list.forEach(function (it) {
      h += '<button type="button" data-act="' + act + '" data-id="' + esc(id) + '" data-v="' + it[0] + '" data-s="' + it[0] +
        '" data-fk="' + act + '|' + esc(id) + '|' + (ctx || '') + '|' + it[0] + '" aria-pressed="' + (cur === it[0]) + '">' + it[1] + '</button>';
    });
    return h + '</div>';
  }
  /* tone (optional): todo, doing or done, which colours the number red, orange or green */
  function statCard(big, text, extra, tone) {
    return '<article class="card"><div class="big' + (tone ? ' t-' + tone : '') + '">' + big + '</div><p>' + text + '</p>' + (extra || '') + '</article>';
  }
  /* An Overview card that opens the list it summarises. attrs holds the filters to apply there. */
  function linkCard(big, text, tab, attrs, tone) {
    return '<a class="card linkcard" href="#' + tab + '" data-act="copen" data-tab="' + tab + '"' + attrs + '><div class="big' + (tone ? ' t-' + tone : '') + '">' + big + '</div><p>' + text + '&nbsp;· <span class="go">view</span></p></a>';
  }

  /* A module with a MyVista address in data.js gets a heading that opens that page. */
  function modHead(code, name) {
    var u = (D.vista || {})[code], t = '<span class="code">' + esc(code) + '</span><span class="cname">' + esc(name) + '</span>';
    return u ? '<a class="mlink" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" data-fk="vista|' + esc(code) + '">' + t + '<span class="sr"> (opens MyVista in a new tab)</span></a>' : t;
  }
  /* A link cannot sit inside a button, so a linked row keeps the link beside a button that covers the rest of the row. */
  function discHtml(code, name, attrs, main, prog) {
    var chev = '<span class="chev" aria-hidden="true"></span>', body = '<span class="smain">' + modHead(code, name) + main + '</span>' + prog;
    return (D.vista || {})[code] ? '<div class="sdisc slk">' + body + '<button type="button" class="sdx"' + attrs + ' aria-label="Show or hide ' + esc(code + ' ' + name) + '">' + chev + '</button></div>' :
      '<button type="button" class="sdisc"' + attrs + '>' + body + chev + '</button>';
  }
  function rowHtml(c, sem) {
    var s = cst(c.code), isOpen = UI.open.indexOf(c.code) > -1;
    var h = '<div class="crow" data-code="' + esc(c.code) + '"><div class="cmain">' + modHead(c.code, c.name) +
      '<span class="pill ' + (CATCLASS[c.cat] || '') + '">' + esc(c.cat) + '</span>' + (c.sems.length > 1 ? '<span class="tag">Year-long</span>' : '') + '</div>';
    h += '<div class="cctl">' + segHtml(CS, s, 'cstatus', c.code, 'Status for ' + c.code, 's' + sem);
    h += '<button type="button" class="btn small ghost" data-act="toggle" data-id="' + esc(c.code) + '" data-fk="toggle|' + esc(c.code) + '|' + sem +
      '" aria-expanded="' + isOpen + '" aria-controls="d-' + esc(c.code) + '-' + sem + '">Details</button></div>';
    return h + detailHtml(c, sem, isOpen) + '</div>';
  }
  function detailHtml(c, sem, isOpen) {
    var t = D.tools[c.code], certs = CERTS_FOR[c.code] || [], x = cget(c.code);
    var h = '<div class="detail" id="d-' + esc(c.code) + '-' + sem + '"' + (isOpen ? '' : ' hidden') + '><div><h4>Tools</h4><p>' + (t ? esc(t.t) : 'Not listed') + ' ' +
      (t && t.used ? '<span class="tag info">Used</span>' : '<span class="tag">Suggested</span>') + '</p><h4>Certifications</h4>';
    h += certs.length ? '<ul>' + certs.map(function (k) {
      return '<li><button type="button" class="link" data-act="goto" data-tab="certifications" data-cert="' + esc(k.id) + '">' + esc(k.short) + '</button> <span class="muted">' + label(ksFor(k), kst(k.id)) + '</span></li>';
    }).join('') + '</ul>' : '<p class="muted">None linked.</p>';
    h += '</div><div><label class="field">Mark (%)<input type="number" id="m-' + esc(c.code) + '-' + sem + '" min="0" max="100" step="1" inputmode="decimal" data-bind="cmark" data-id="' + esc(c.code) + '" value="' + esc(x.m == null ? '' : x.m) + '"></label>' +
      '<label class="field" style="margin-top:12px">Notes<textarea rows="3" maxlength="500" id="n-' + esc(c.code) + '-' + sem + '" data-bind="cnote" data-id="' + esc(c.code) + '" placeholder="Exam date, lecturer, reminders">' + esc(x.n || '') + '</textarea></label></div></div>';
    return h;
  }

  /* Details / coverage. Long text is clamped to three lines until the person asks for the rest. */
  function detHtml(a) {
    if (!a.det) { return ''; }
    var long = a.det.length > DET_CLAMP, open = UI.adet.indexOf(a.id) > -1;
    return '<span class="adet' + (long && !open ? ' clamp' : '') + '" id="ad-' + esc(a.id) + '"><b>Details:</b> ' + esc(a.det) + '</span>' +
      (long ? '<button type="button" class="link adet-more" data-act="adet" data-id="' + esc(a.id) + '" data-fk="adet|' + esc(a.id) + '" aria-expanded="' + open + '" aria-controls="ad-' + esc(a.id) + '">' + (open ? 'Show less' : 'Show more') + '</button>' : '');
  }
  function aRow(a) {
    var n = a.due ? daysFrom(a.due) : null;
    var h = '<li class="arow" data-id="' + esc(a.id) + '"><div class="due ' + dueClass(a) + '"><b>' + (a.due ? esc(fmtShort(a.due)) : 'No date') + '</b><small>' + (a.status === 'marked' ? 'Marked' : a.status === 'submitted' ? 'Submitted' : esc(dueText(n))) + '</small></div>';
    h += '<div class="amain"><strong>' + esc(a.title || typeLabel(a.type)) + '</strong>' +
      detHtml(a) +
      '<div class="ameta"><span class="pill type">' + esc(typeLabel(a.type)) + '</span>' +
      (a.weight !== '' && a.weight != null ? '<span class="num muted">' + esc(a.weight) + '% of course mark</span>' : '') +
      (a.open ? '<span class="num muted">' + (daysFrom(a.open) > 0 ? 'Opens ' : 'Opened ') + esc(fmtShort(a.open)) + '</span>' : '') + '</div></div>';
    h += '<div class="actl"><select id="as-' + esc(a.id) + '" data-s="' + aStat(a) + '" data-bind="astatus" data-id="' + esc(a.id) + '" data-fk="astatus|' + esc(a.id) + '" aria-label="Status of ' + esc(a.title || typeLabel(a.type)) + '">' +
      AS.map(function (s) { return '<option value="' + s[0] + '"' + (a.status === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>';
    h += '<label class="mk">Mark %<input type="number" id="am-' + esc(a.id) + '" min="0" max="100" step="1" inputmode="decimal" data-bind="amark" data-id="' + esc(a.id) + '" value="' + esc(a.mark == null ? '' : a.mark) + '"></label>';
    if (UI.del === a.id) {
      h += '<span class="confirm">Delete this?<button type="button" class="btn small danger" data-act="adelyes" data-id="' + esc(a.id) + '" data-fk="adelyes|' + esc(a.id) + '">Yes</button><button type="button" class="btn small ghost" data-act="adelno" data-fk="adelno|' + esc(a.id) + '">No</button></span>';
    } else {
      h += '<button type="button" class="btn small ghost" data-act="aedit" data-id="' + esc(a.id) + '" data-fk="aedit|' + esc(a.id) + '">Edit</button><button type="button" class="btn small ghost" data-act="adel" data-id="' + esc(a.id) + '" data-fk="adel|' + esc(a.id) + '">Delete</button>';
    }
    return h + '</div></li>';
  }
  function ghostRow() {
    return '<li class="arow ghost" aria-label="Example, not saved"><div class="due"><b>Example</b><small>not saved</small></div><div class="amain"><strong>Assignment 1</strong><span class="muted">BSIT131 · Computer Programming</span><span class="adet"><b>Details:</b> Chapters 1 to 3</span>' +
      '<div class="ameta"><span class="pill type">Assignment</span><span class="num muted">10% of course mark</span></div></div><div class="actl"><span class="muted">Add your first assessment above.</span></div></li>';
  }

  function certCard(c) {
    var s = kst(c.id), x = kget(c.id), course = c.course ? BY[c.course] : null, isCourse = c.kind === 'Course';
    return '<article class="card kcard" id="k-' + esc(c.id) + '"><header><div><h3>' + esc(c.name) + '</h3><p class="muted provider">' + esc(c.provider) + ' · ' + esc(c.level) + ' · ' + (isCourse ? 'Course' : 'Exam') + '</p></div>' +
      '<span class="tag ' + (c.start === 'Yes' ? 'info' : '') + '">' + (c.start === 'Yes' ? 'Start now' : esc(c.start)) + '</span></header>' +
      '<dl class="facts"><div><dt>Linked course</dt><dd>' + (course ? esc(course.code) + ' · ' + esc(course.name) : 'Any course') + '</dd></div><div><dt>Cost</dt><dd>' + esc(c.cost) + '</dd></div><div><dt>Prerequisite</dt><dd>' + esc(c.prereq) + '</dd></div></dl>' +
      '<p class="knote">' + esc(c.note) + '</p>' +
      (c.url ? '<p class="klink"><a href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">Official page<span class="sr"> for ' + esc(c.short) + ' (opens in a new tab)</span></a></p>' : '') +
      segHtml(ksFor(c), s, 'kstatus', c.id, 'Status for ' + c.short) +
      '<label class="field">' + (isCourse ? 'Target finish date' : 'Target exam date') + '<input type="date" id="kd-' + esc(c.id) + '" data-bind="kdate" data-id="' + esc(c.id) + '" value="' + esc(x.d || '') + '"></label></article>';
  }

  /* ---------- homepage ---------- */
  var COL = { todo: 'var(--st-todo)', doing: 'var(--st-doing)', done: 'var(--st-done)' };   // legend swatches; the chart marks take the same tokens from the stylesheet
  var CATS = ['General Education', 'Core IT', 'Core SE', 'Capstone & Practice'];
  var LEVELS = [];                       // certification levels, easiest first (the data lists the preferred order)
  CERTS.forEach(function (c) { if (LEVELS.indexOf(c.level) < 0) { LEVELS.push(c.level); } });
  (function () {
    var pref = D.levels || [];
    function rank(lv) { var i = pref.indexOf(lv); return i < 0 ? 999 : i; }
    LEVELS.sort(function (a, b) { return rank(a) - rank(b); });
  })();
  var GRPS = (D.groups || []).slice();   // providers shown as filter buttons
  CERTS.forEach(function (c) { if (c.grp && GRPS.indexOf(c.grp) < 0) { GRPS.push(c.grp); } });
  function usd(n) { return '$' + n.toLocaleString('en-US'); }
  function niceMax(v, step) { return Math.max(step, Math.ceil(v / step) * step); }

  function statusCounts(st) { return [['todo', TOTAL - st.done - st.doing], ['doing', st.doing], ['done', st.done]]; }
  function ringPath(cx, cy, r0, r1, a0, a1) {   // angles in radians, 0 at 12 o'clock, clockwise
    var big = a1 - a0 > Math.PI ? 1 : 0;
    function pt(r, a) { return (cx + r * Math.sin(a)).toFixed(2) + ' ' + (cy - r * Math.cos(a)).toFixed(2); }
    return 'M' + pt(r1, a0) + 'A' + r1 + ' ' + r1 + ' 0 ' + big + ' 1 ' + pt(r1, a1) + 'L' + pt(r0, a1) + 'A' + r0 + ' ' + r0 + ' 0 ' + big + ' 0 ' + pt(r0, a0) + 'Z';
  }

  /* Hover text for the chart marks, keyed by data-tk and rebuilt on every draw. */
  var TIPS = {};
  function tipFor(key, title, detail, note) {
    TIPS[key] = { t: title, d: detail, n: note || '', h: key.charAt(0) === 'l' ? 'Click to view these certifications' : 'Click to view these courses' };
    return key;
  }

  function chartStatus(w) {
    var st = stats(), vals = statusCounts(st);
    var d = Math.round(Math.max(170, Math.min(236, w * 0.55))), c = d / 2, r1 = c - 2, r0 = r1 * 0.62;
    var summary = vals.map(function (v) { return v[1] + ' ' + label(CS, v[0]).toLowerCase(); }).join(', ');
    vals.forEach(function (v) {
      tipFor('s:' + v[0], label(CS, v[0]), v[1] + ' ' + plural(v[1], 'course', 'courses') + ' · ' + Math.round(100 * v[1] / TOTAL) + '%');
    });
    var svg = '<svg width="' + d + '" height="' + d + '" viewBox="0 0 ' + d + ' ' + d + '" role="img" aria-label="Course status: ' + esc(summary) + '">';
    var a = 0;
    vals.forEach(function (v) {
      if (!v[1]) { return; }
      var span = v[1] / TOTAL * 2 * Math.PI;
      var at = ' class="slice s-' + v[0] + '" data-act="cslice" data-v="' + v[0] + '" data-tk="s:' + v[0] + '"';
      if (v[1] === TOTAL) {
        svg += '<circle' + at + ' cx="' + c + '" cy="' + c + '" r="' + ((r0 + r1) / 2) + '" fill="none" stroke-width="' + (r1 - r0) + '"></circle>';
      } else {
        svg += '<path' + at + ' d="' + ringPath(c, c, r0, r1, a, a + span) + '" stroke-width="1.5"></path>';
      }
      a += span;
    });
    return svg + '</svg>';
  }

  function chartCategory(w) {
    var rows = CATS.map(function (k) {
      var list = COURSES.filter(function (c) { return c.cat === k; });
      return {
        k: k, n: list.length,
        done: list.filter(function (c) { return cst(c.code) === 'done'; }).length,
        doing: list.filter(function (c) { return cst(c.code) === 'doing'; }).length
      };
    });
    var counts = rows.map(function (r) { return r.n; });
    var max = niceMax(Math.max.apply(null, counts), 5);
    var labelW = Math.min(124, Math.round(w * 0.38)), padR = 12, barH = 36, gap = 14, top = 2;
    var plotW = Math.max(40, w - labelW - padR), bottom = top + CATS.length * (barH + gap) - gap + 6, H = bottom + 26;
    var summary = CATS.map(function (k, i) { return k + ' ' + counts[i]; }).join(', ');
    var svg = '<svg width="' + w + '" height="' + H + '" viewBox="0 0 ' + w + ' ' + H + '" role="group" aria-label="Courses by category: ' + esc(summary) + '">';
    rows.forEach(function (r, i) {
      var y = top + i * (barH + gap), bw = Math.round(plotW * r.n / max);
      var count = r.n + ' ' + plural(r.n, 'course', 'courses');
      var key = tipFor('c:' + r.k, r.k, count, r.done + ' completed · ' + r.doing + ' in progress');
      svg += '<g class="cbar" role="button" tabindex="0" data-act="copen" data-tab="courses" data-cat="' + esc(r.k) + '" data-tk="' + esc(key) + '" data-fk="ccat|' + esc(r.k) + '" aria-label="' + esc(r.k + ': ' + count + '. Show these courses') + '">' +
        '<rect class="hit" x="0" y="' + (y - gap / 2) + '" width="' + w + '" height="' + (barH + gap) + '" fill="transparent"/>' +
        '<text x="' + (labelW - 10) + '" y="' + (y + barH / 2 + 4) + '" text-anchor="end">' + esc(r.k) + '</text>' +
        '<rect class="bar-r" x="' + labelW + '" y="' + y + '" width="' + bw + '" height="' + barH + '" rx="2"/></g>';
    });
    svg += '<line x1="' + labelW + '" y1="' + top + '" x2="' + labelW + '" y2="' + bottom + '" class="axis"/><line x1="' + labelW + '" y1="' + bottom + '" x2="' + (labelW + plotW) + '" y2="' + bottom + '" class="axis"/>';
    for (var t = 0; t <= max; t += 5) {
      var x = labelW + plotW * t / max;
      svg += '<line x1="' + x + '" y1="' + bottom + '" x2="' + x + '" y2="' + (bottom + 4) + '" class="axis"/><text x="' + x + '" y="' + (bottom + 19) + '" text-anchor="middle">' + t + '</text>';
    }
    return svg + '</svg>';
  }

  function levelTotals() {
    return LEVELS.map(function (lv) {
      var list = CERTS.filter(function (c) { return c.level === lv; });
      var names = list.map(function (c) { return c.short || c.name; });
      return { lv: lv, n: list.length, usd: list.reduce(function (sum, c) { return sum + c.usd; }, 0), names: names.length > 6 ? names.slice(0, 6).join(', ') + ', and ' + (names.length - 6) + ' more' : names.join(', ') };
    });
  }
  function chartCost(w) {
    var totals = levelTotals(), top$ = Math.max.apply(null, totals.map(function (t) { return t.usd; })), step = top$ > 600 ? 200 : 100, max = niceMax(top$, step);
    var left = 46, right = 6, top = 10, bottom = 74, H = 250;
    var plotW = Math.max(60, w - left - right), plotH = H - top - bottom, slot = plotW / totals.length, bw = Math.min(56, Math.round(slot * 0.72));
    var svg = '<svg width="' + w + '" height="' + H + '" viewBox="0 0 ' + w + ' ' + H + '" role="group" aria-label="Certification cost by level">';
    for (var v = 0; v <= max; v += step) {
      var gy = top + plotH - plotH * v / max;
      svg += '<line x1="' + left + '" y1="' + gy + '" x2="' + (left + plotW) + '" y2="' + gy + '" class="grid"/><text x="' + (left - 8) + '" y="' + (gy + 4) + '" text-anchor="end">' + usd(v) + '</text>';
    }
    totals.forEach(function (t, i) {
      var cx = left + slot * i + slot / 2, bh = Math.max(2, Math.round(plotH * t.usd / max)), by = top + plotH;
      var count = t.n + ' ' + plural(t.n, 'certification or course', 'certifications and courses');
      var tip = t.lv + ': ' + usd(t.usd) + ' across ' + count;
      var key = tipFor('l:' + t.lv, t.lv, usd(t.usd) + ' across ' + count, t.names);
      svg += '<g class="cbar" role="button" tabindex="0" data-act="clevel" data-v="' + esc(t.lv) + '" data-tk="' + esc(key) + '" data-fk="clevel|' + esc(t.lv) + '" aria-label="' + esc(tip + '. Show these certifications') + '">' +
        '<rect class="hit" x="' + Math.round(left + slot * i) + '" y="' + top + '" width="' + Math.round(slot) + '" height="' + (H - top - 4) + '" fill="transparent"/>' +
        '<rect class="bar-r" x="' + Math.round(cx - bw / 2) + '" y="' + (by - bh) + '" width="' + bw + '" height="' + bh + '" rx="2"/>' +
        '<text transform="rotate(-35 ' + cx + ' ' + (by + 14) + ')" x="' + cx + '" y="' + (by + 14) + '" text-anchor="end">' + esc(t.lv) + '</text></g>';
    });
    svg += '<line x1="' + left + '" y1="' + (top + plotH) + '" x2="' + (left + plotW) + '" y2="' + (top + plotH) + '" class="axis-soft"/>';
    return svg + '</svg>';
  }

  var CHARTS = { status: chartStatus, category: chartCategory, cost: chartCost };
  function drawCharts() {
    TIPS = {}; hideTip();
    var ae = document.activeElement, fk = ae && ae.closest && ae.closest('#view-overview .chart') ? ae.getAttribute('data-fk') : null;
    $$('#view-overview .chart').forEach(function (el) {
      var w = Math.floor(el.clientWidth);
      if (!w) { return; }
      el.innerHTML = CHARTS[el.getAttribute('data-chart')](w);
    });
    if (fk) {
      var el2 = $('#view-overview .chart [data-fk="' + fk.replace(/"/g, '\\"') + '"]');
      if (el2) { el2.focus({ preventScroll: true }); }
    }
  }

  function renderOverview() {
    var st = stats(), vals = statusCounts(st);
    var start = CERTS.filter(function (c) { return c.start === 'Yes'; });
    var cost = start.reduce(function (sum, c) { return sum + c.usd; }, 0);
    var h = '<div class="stats5"><a class="card card-main linkcard" href="#courses" data-act="copen" data-tab="courses"><div class="big">' + st.pct + '%</div><p>programme complete · ' + st.done + ' of ' + TOTAL + ' courses&nbsp;· <span class="go">view</span></p>' +
      '<div class="bar light"' + barP(sModState({ t: TOTAL, d: st.done, g: st.doing })) + ' role="progressbar" aria-label="Programme complete" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + st.pct + '"><i style="width:' + st.pct + '%"></i></div></a>';
    h += linkCard(st.doing, plural(st.doing, 'course', 'courses') + ' in progress', 'courses', ' data-status="doing"', 'doing');
    h += linkCard(vals[0][1], 'not started', 'courses', ' data-status="todo"', 'todo');
    h += linkCard(start.length, 'of ' + CERTS.length + ' certifications and courses you can start now', 'certifications', ' data-start="Yes"');
    h += linkCard(usd(cost), 'approx. cost of start-now certifications', 'certifications', ' data-start="Yes"') + '</div>';

    h += '<div class="charts"><section class="card chart-card"><h2>Course status</h2><p class="hint">Click a slice to see those courses</p><div class="chart donut" data-chart="status"></div><div class="legend">' +
      vals.map(function (v) {
        return '<button type="button" class="lg" data-act="cslice" data-v="' + v[0] + '" data-tk="s:' + v[0] + '" data-fk="cslice|' + v[0] + '" aria-label="' + esc(label(CS, v[0]) + ', ' + v[1] + ' ' + plural(v[1], 'course', 'courses') + '. Show these courses') + '"><i style="background:' + COL[v[0]] + '"></i>' + label(CS, v[0]) + '</button>';
      }).join('') + '</div></section>';
    h += '<section class="card chart-card"><h2>Courses by category</h2><p class="hint">Click a bar to see those courses</p><div class="chart" data-chart="category"></div></section>';
    h += '<section class="card chart-card"><h2>Certification cost by level</h2><p class="hint">Click a bar to see those certifications</p><div class="chart" data-chart="cost"></div></section></div>';

    h += '<h2 class="section-title">Progress by Part</h2><div class="parts4">';
    [1, 2, 3, 4].forEach(function (p) {
      var x = st.per[p], pc = x.t ? Math.round(100 * x.d / x.t) : 0;
      h += '<a class="card pcard linkcard" href="#courses" data-act="copen" data-tab="courses" data-part="' + p + '"><div class="phead"><h3>Part ' + p + '</h3><span class="go">view</span></div><p class="muted">' + esc(D.partsShort[p]) + '</p>' +
        '<div class="bar"' + barP(sModState({ t: x.t, d: x.d, g: COURSES.some(function (c) { return c.part === p && cst(c.code) === 'doing'; }) })) + ' role="progressbar" aria-label="Part ' + p + ' complete" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pc + '"><i style="width:' + pc + '%"></i></div>' +
        '<div class="pfoot"><span class="num">' + x.d + ' of ' + x.t + ' done</span><span class="num">' + pc + '%</span></div></a>';
    });
    $('#view-overview').innerHTML = h + '</div>' + studySection() + aimlSection() + resultsSection();
    drawCharts();
  }

  function passes(c) {
    if (UI.f.status !== 'all' && cst(c.code) !== UI.f.status) { return false; }
    if (UI.f.cat && UI.f.cat !== 'all' && c.cat !== UI.f.cat) { return false; }
    var q = UI.f.q.trim().toLowerCase();
    return !q || c.code.toLowerCase().indexOf(q) > -1 || c.name.toLowerCase().indexOf(q) > -1;
  }
  function renderCourses() {
    $$('#courseTools [data-act="fpart"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.f.part)); });
    $$('#courseTools [data-act="fstatus"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.f.status)); });
    $$('#courseTools [data-act="fcat"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === (UI.f.cat || 'all'))); });
    var st = stats(), h = '', shown = 0;
    [1, 2, 3, 4].forEach(function (p) {
      if (UI.f.part !== 'all' && UI.f.part !== String(p)) { return; }
      var sems = '';
      [1, 2].forEach(function (s) {
        var rows = rowsOf(p, s).filter(passes);
        if (!rows.length) { return; }
        shown += rows.length;
        sems += '<section class="card sem"><div class="semhead"><h3>Semester ' + s + '</h3><span class="muted">' + rows.length + ' ' + plural(rows.length, 'course', 'courses') + '</span></div>' +
          rows.map(function (c) { return rowHtml(c, s); }).join('') + '</section>';
      });
      if (!sems) { return; }
      var x = st.per[p];
      h += '<div class="part"><div class="parthead"><h2><span class="partno">Part ' + p + '</span> ' + esc(D.parts[p]) + '</h2><span class="num muted">' + x.d + ' of ' + x.t + ' completed</span></div><div class="sems">' + sems + '</div></div>';
    });
    if (!shown) { h = '<div class="card empty"><p>No courses match these filters.</p><button type="button" class="btn" data-act="fclear">Clear filters</button></div>'; }
    $('#courseList').innerHTML = h;
  }

  /* ---------- study and practice ---------- */
  function sMatch(c) {
    var f = UI.sf;
    if (f.part !== 'all' && f.part !== String(c.part)) { return false; }
    if (f.status !== 'all' && sMod(c.code) !== f.status) { return false; }
    var q = String(f.q || '').trim().toLowerCase();
    if (!q) { return true; }
    if (c.code.toLowerCase().indexOf(q) > -1 || c.name.toLowerCase().indexOf(q) > -1) { return true; }
    return topicsOf(c.code).some(function (x) { return x.t.toLowerCase().indexOf(q) > -1; });
  }
  function tRow(x, code) {
    var s = tState(x.id), tx = esc(x.t), what = x.k === 'p' ? 'practice task' : 'topic';
    return '<li class="trow" data-id="' + esc(x.id) + '" data-s="' + s + '"><span class="ttext"><span class="tdot" aria-hidden="true"></span><span class="tt">' + tx + (x.mine ? ' <span class="tag">Added by you</span>' : '') + '</span></span>' +
      segHtml(TS[x.k], s, 'tstatus', x.id, 'Status of ' + what + ': ' + x.t, '') +
      '<button type="button" class="tdel" data-act="tdel" data-id="' + esc(x.id) + '" data-code="' + esc(code) + '" data-fk="tdel|' + esc(x.id) + '" aria-label="Remove ' + what + ': ' + tx + '" title="Remove">&times;</button></li>';
  }
  function sGroup(all, code, kind, title, none) {
    var rows = all.filter(function (x) { return x.k === kind; });
    var n = rows.filter(function (x) { return tState(x.id) === 'done'; }).length;
    return '<h4>' + title + ' <span class="num muted">' + n + ' of ' + rows.length + ' completed</span></h4>' +
      (rows.length ? '<ul class="tlist">' + rows.map(function (x) { return tRow(x, code); }).join('') + '</ul>' : '<p class="muted">' + none + '</p>');
  }
  function sDetail(c) {
    var code = c.code, d = STUDY[code] || { o: '' }, tl = D.tools[code], all = topicsOf(code), draft = sDraft(code), ec = esc(code);
    var removed = sBase(code).filter(function (x) { return tHidden(x.id); }).length;
    return '<div class="sdetail" id="sd-' + ec + '"><div><h4>Course outline</h4><p>' + esc(d.o) + '</p>' +
      (tl ? '<p class="stools"><b>Tools for practice:</b> ' + esc(tl.t) + '</p>' : '') + '</div>' +
      '<div>' + sGroup(all, code, 's', 'Topics to study', 'No study topics left.') + sGroup(all, code, 'p', 'Practice tasks', 'No practice tasks left.') +
      '<form class="sadd" data-code="' + ec + '" autocomplete="off"><label class="sr" for="sa-' + ec + '">Add your own topic to ' + ec + '</label>' +
      '<input id="sa-' + ec + '" type="text" maxlength="' + TOPIC_MAX + '" data-bind="stext" data-id="' + ec + '" data-fk="sinput|' + ec + '" placeholder="Add your own topic or task" value="' + esc(draft.t) + '">' +
      '<select data-bind="skind" data-id="' + ec + '" data-fk="skind|' + ec + '" aria-label="Type of item to add"><option value="s"' + (draft.k === 'p' ? '' : ' selected') + '>Study topic</option><option value="p"' + (draft.k === 'p' ? ' selected' : '') + '>Practice task</option></select>' +
      '<button type="submit" class="btn" data-fk="sadd|' + ec + '">Add</button><span class="muted smsg" id="sm-' + ec + '" role="status"></span></form>' +
      (removed ? '<p class="srestore"><button type="button" class="link" data-act="trestore" data-id="' + ec + '" data-fk="trestore|' + ec + '">Restore ' + removed + ' removed ' + plural(removed, 'topic', 'topics') + '</button></p>' : '') +
      '</div></div>';
  }
  function sRow(c) {
    var n = sCount(c.code), isOpen = UI.sopen.indexOf(c.code) > -1, pc = sbarW(n.d, n.t), ec = esc(c.code);
    return '<div class="srow" data-code="' + ec + '">' + discHtml(c.code, c.name, ' data-act="stoggle" data-id="' + ec + '" data-fk="stoggle|' + ec + '" aria-expanded="' + isOpen + '" aria-controls="sd-' + ec + '"',
      '<span class="pill ' + (CATCLASS[c.cat] || '') + '">' + esc(c.cat) + '</span>' + (c.sems.length > 1 ? '<span class="tag">Year-long</span>' : ''),
      '<span class="sprog"><span class="bar"' + barP(sModState(n)) + ' aria-hidden="true"><i style="width:' + pc + '%"></i></span><span class="num">' + (n.t ? n.d + ' of ' + n.t + ' completed' : 'No topics') + '</span></span>') +
      (isOpen ? sDetail(c) : '<div class="sdetail" id="sd-' + ec + '" hidden></div>') + '</div>';
  }
  function renderStudy() {
    var ae = document.activeElement, fk = ae && ae.getAttribute ? ae.getAttribute('data-fk') : null;
    var t = sTotals();
    $('#studySummary').innerHTML = '<div class="stats">' + statCard(t.d + '<small>of ' + t.t + '</small>', 'topics completed', '', 'done') +
      statCard(t.g, plural(t.g, 'topic', 'topics') + ' in progress', '', 'doing') +
      statCard(t.mDone + '<small>of ' + TOTAL + '</small>', 'modules finished', '', 'done') +
      statCard(t.mDoing, plural(t.mDoing, 'module', 'modules') + ' in progress', '', 'doing') + '</div>';
    $$('#studyTools [data-act="sfpart"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.sf.part)); });
    $$('#studyTools [data-act="sfstatus"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.sf.status)); });
    var h = '', shown = 0;
    [1, 2, 3, 4].forEach(function (p) {
      if (UI.sf.part !== 'all' && UI.sf.part !== String(p)) { return; }
      var sems = '';
      [1, 2].forEach(function (s) {
        var rows = rowsOf(p, s).filter(function (c) { return c.sems[0] === s; }).filter(sMatch);   // a year-long module is listed once, in the semester it starts
        if (!rows.length) { return; }
        shown += rows.length;
        sems += '<section class="card sem"><div class="semhead"><h3>Semester ' + s + '</h3><span class="muted">' + rows.length + ' ' + plural(rows.length, 'module', 'modules') + '</span></div>' + rows.map(sRow).join('') + '</section>';
      });
      if (!sems) { return; }
      var x = t.per[p];
      h += '<div class="part"><div class="parthead"><h2><span class="partno">Part ' + p + '</span> ' + esc(D.parts[p]) + '</h2><span class="num muted">' + x.d + ' of ' + x.t + ' topics completed</span></div><div class="sems stack">' + sems + '</div></div>';
    });
    $('#studyList').innerHTML = shown ? '<p class="kcount muted" role="status">Showing ' + shown + ' of ' + TOTAL + ' modules</p>' + h :
      '<div class="card empty"><p>No modules match these filters.</p><button type="button" class="btn" data-act="sfclear">Clear filters</button></div>';
    if (fk) {
      var el = $('[data-fk="' + fk.replace(/"/g, '\\"') + '"]', $('#view-study'));
      if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); }
    }
  }
  function sMsg(code, t) {
    var el = document.getElementById('sm-' + code);
    if (!el) { return; }
    el.textContent = t;
    later('smsg', function () { var e2 = document.getElementById('sm-' + code); if (e2) { e2.textContent = ''; } }, 3500);
  }
  function addTopic(code) {
    if (!BY[code]) { return; }
    var d = sDraft(code), text = String(d.t || '').replace(/\s+/g, ' ').trim().slice(0, TOPIC_MAX);
    if (!text) { sMsg(code, 'Type a topic first.'); var inp = document.getElementById('sa-' + code); if (inp) { inp.focus(); } return; }
    if (mineOf(code).length >= MINE_MAX) { sMsg(code, 'You can add up to ' + MINE_MAX + ' of your own topics to a module. Remove one first.'); return; }
    var id = code + '-u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    editState({ study: { mine: oneKey(id, { c: code, k: d.k === 'p' ? 'p' : 's', t: text, n: Date.now() }) } });
    d.t = '';
    render();
    sMsg(code, 'Added.');
  }
  /* Your own topics are deleted for good (their text is cleared). Suggested ones are only hidden, so they can be restored. */
  function removeTopic(id, code) {
    var m = sGet().mine;
    if (isObj(m) && isObj(m[id])) { editState({ study: { mine: oneKey(id, { c: code, x: 1, t: '' }) } }); }
    else { editState({ study: { hide: oneKey(id, 1) } }); }
  }
  function restoreTopics(code) {
    var patch = {};
    sBase(code).forEach(function (x) { if (tHidden(x.id)) { patch[x.id] = 0; } });
    if (Object.keys(patch).length) { editState({ study: { hide: patch } }); }
  }

  /* Overview: a summary of the Study tab, shown above the final results. */
  function studySection() {
    var t = sTotals(), side;
    if (t.d || t.g) {
      side = '<p class="rsent">' + t.d + ' of ' + t.t + ' topics completed (' + spctText(t.d, t.t) + ').</p>' +
        '<p class="ssub">' + (t.g ? t.g + ' ' + plural(t.g, 'topic', 'topics') + ' in progress. ' : '') + t.mDone + ' of ' + TOTAL + ' modules finished' + (t.mDoing ? ', ' + t.mDoing + ' in progress' : '') + '.</p>';
    } else {
      side = '<p class="rsent">No topics ticked off yet. Open a module in the Study tab and mark topics as you learn and practise them.</p>';
    }
    side += '<div class="bar"' + barP(sModState(t)) + ' role="progressbar" aria-label="Study topics completed" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(spct(t.d, t.t)) + '"><i style="width:' + sbarW(t.d, t.t) + '%"></i></div>';
    return '<h2 class="section-title">Study progress</h2><a class="card linkcard ssum" href="#study" data-act="copen" data-tab="study"><div><div class="big">' + t.d + '<small>of ' + t.t + '</small></div><p>study topics completed&nbsp;· <span class="go">view</span></p></div><div>' + side + '</div></a>';
  }

  /* ---------- AI/ML track ---------- */
  function mlMatch(s) {
    var f = UI.mf, q = String(f.q || '').trim().toLowerCase();
    if (s.rest) { return f.status === 'all' && (!q || (s.code + ' ' + s.name).toLowerCase().indexOf(q) > -1); }   // an exam month has nothing to tick
    if (f.status !== 'all' && mStep(s.id) !== f.status) { return false; }
    if (!q) { return true; }
    if ((s.code + ' ' + s.name).toLowerCase().indexOf(q) > -1) { return true; }
    return mItems(s.id).some(function (x) { return x.t.toLowerCase().indexOf(q) > -1; });
  }
  function mRow(x, code) {
    var s = mState(x.id), tx = esc(x.t), what = x.k === 'b' ? 'task' : 'topic';
    return '<li class="trow" data-id="' + esc(x.id) + '" data-s="' + s + '"><span class="ttext"><span class="tdot" aria-hidden="true"></span><span class="tt">' + tx + (x.mine ? ' <span class="tag">Added by you</span>' : '') + '</span></span>' +
      segHtml(TA[x.k], s, 'mlstatus', x.id, 'Status of ' + what + ': ' + x.t, '') +
      '<button type="button" class="tdel" data-act="mldel" data-id="' + esc(x.id) + '" data-code="' + esc(code) + '" data-fk="mldel|' + esc(x.id) + '" aria-label="Remove ' + what + ': ' + tx + '" title="Remove">&times;</button></li>';
  }
  function mGroup(all, code, kind, title, none) {
    var rows = all.filter(function (x) { return x.k === kind; });
    var n = rows.filter(function (x) { return mState(x.id) === 'done'; }).length;
    return '<h4>' + esc(title) + ' <span class="num muted">' + n + ' of ' + rows.length + ' completed</span></h4>' +
      (rows.length ? '<ul class="tlist">' + rows.map(function (x) { return mRow(x, code); }).join('') + '</ul>' : '<p class="muted">' + none + '</p>');
  }
  function mDetail(s) {
    var code = s.id, all = mItems(code), draft = mDraft(code), ec = esc(code), has = { s: false, b: false };
    mBase(code).concat(mMine(code)).forEach(function (x) { has[x.k] = true; });   // a group shows if the step ships with items of that kind, or the person added some
    var removed = mBase(code).filter(function (x) { return mHidden(x.id); }).length;
    var left = '<div>' + (s.h ? '<h4>' + esc(s.h) + '</h4>' : '') + '<p>' + esc(s.o) + '</p>';
    (s.sup || []).forEach(function (m) {
      if (BY[m]) { left += '<p class="stools"><b>Supports:</b> <button type="button" class="link" data-act="mlmod" data-id="' + esc(m) + '" data-fk="mlmod|' + ec + '|' + esc(m) + '">' + esc(m) + '</button> ' + esc(BY[m].name) + '</p>'; }
    });
    return '<div class="sdetail" id="ml-d-' + ec + '">' + left + '</div><div>' +
      (has.s ? mGroup(all, code, 's', s.gs || 'Learn', 'Nothing left to learn here.') : '') + (has.b ? mGroup(all, code, 'b', s.gb || 'To do', 'Nothing left to do here.') : '') +
      '<form class="sadd" data-track="ml" data-code="' + ec + '" autocomplete="off"><label class="sr" for="ml-a-' + ec + '">Add your own item to ' + esc(s.name) + '</label>' +
      '<input id="ml-a-' + ec + '" type="text" maxlength="' + TOPIC_MAX + '" data-bind="mltext" data-id="' + ec + '" data-fk="mlinput|' + ec + '" placeholder="Add your own topic or task" value="' + esc(draft.t) + '">' +
      '<select data-bind="mlkind" data-id="' + ec + '" data-fk="mlkind|' + ec + '" aria-label="Type of item to add"><option value="s"' + (draft.k === 'b' ? '' : ' selected') + '>Topic to learn</option><option value="b"' + (draft.k === 'b' ? ' selected' : '') + '>Task or project</option></select>' +
      '<button type="submit" class="btn" data-fk="mladd|' + ec + '">Add</button><span class="muted smsg" id="ml-m-' + ec + '" role="status"></span></form>' +
      (removed ? '<p class="srestore"><button type="button" class="link" data-act="mlrestore" data-id="' + ec + '" data-fk="mlrestore|' + ec + '">Restore ' + removed + ' removed ' + plural(removed, 'item', 'items') + '</button></p>' : '') +
      '</div></div>';
  }
  function mlStepRow(s) {
    var ec = esc(s.id), code = esc(s.code);
    if (s.rest) {
      return '<div class="srow srest" data-step="' + ec + '"><span class="smain"><span class="code">' + code + '</span><span class="cname">' + esc(s.name) + '</span><span class="tag">Exam month</span></span><span class="muted">' + esc(s.o) + '</span></div>';
    }
    var n = mCount(s.id), isOpen = UI.mopen.indexOf(s.id) > -1, pc = sbarW(n.d, n.t);
    return '<div class="srow" data-step="' + ec + '"><button type="button" class="sdisc" data-act="mltoggle" data-id="' + ec + '" data-fk="mltoggle|' + ec + '" aria-expanded="' + isOpen + '" aria-controls="ml-d-' + ec + '">' +
      '<span class="smain"><span class="code">' + code + '</span><span class="cname">' + esc(s.name) + '</span>' + (s.ym && s.ym === nowYM() ? '<span class="tag info">This month</span>' : '') + '</span>' +
      '<span class="sprog"><span class="bar"' + barP(sModState(n)) + ' aria-hidden="true"><i style="width:' + pc + '%"></i></span><span class="num">' + (n.t ? n.d + ' of ' + n.t + ' completed' : 'No items') + '</span></span><span class="chev" aria-hidden="true"></span></button>' +
      (isOpen ? mDetail(s) : '<div class="sdetail" id="ml-d-' + ec + '" hidden></div>') + '</div>';
  }
  /* The four ZOU modules the plan says support this track; each opens in the Study tab. */
  function mlMods() {
    var mods = (AIML.mods || []).filter(function (m) { return BY[m.code]; });
    if (!mods.length) { return ''; }
    return '<div class="part"><div class="parthead"><h2><span class="partno">ZOU</span> Modules that support this track</h2></div><section class="card sem"><ul class="mlmods">' + mods.map(function (m) {
      return '<li><button type="button" class="link mcode" data-act="mlmod" data-id="' + esc(m.code) + '" data-fk="mlmod|zou|' + esc(m.code) + '">' + esc(m.code) + '</button><span class="mname">' + esc(BY[m.code].name) + '</span><span class="muted mwhy">' + esc(m.why) + '</span></li>';
    }).join('') + '</ul></section></div>';
  }
  /* The weekly study slots from the plan. Shown above the stages, and only while no filter or search is on. */
  function mlWeek() {
    var w = AIML.week;
    if (!isObj(w) || !Array.isArray(w.slots) || !w.slots.length) { return ''; }
    var hrs = w.slots.reduce(function (n, s) { return n + (+s.hours || 0); }, 0);
    return '<div class="parthead"><h2>Weekly time</h2><span class="num muted">' + hrs + ' ' + plural(hrs, 'hour', 'hours') + ' a week</span></div>' +
      (w.tz ? '<p class="muted pnote">' + esc(w.tz) + '</p>' : '') +
      '<section class="card sem"><ul class="wk">' + w.slots.map(function (s) {
        return '<li class="wrow"><span class="wday">' + esc(s.day) + '</span><span class="wtime">' + esc(s.time) + '</span><span class="wmeta"><span class="whrs">' + (+s.hours || 0) + ' ' + plural(+s.hours || 0, 'hour', 'hours') + '</span><span class="tag">' + esc(s.what) + '</span><span class="muted wstart">Starts ' + esc(s.start) + '</span></span></li>';
      }).join('') + '</ul>' + (w.note ? '<p class="muted wnote">' + esc(w.note) + '</p>' : '') + '</section>';
  }
  function renderAiml() {
    var ae = document.activeElement, fk = ae && ae.getAttribute ? ae.getAttribute('data-fk') : null;
    var t = mTotals(), pace = AIML.pace || { week: 5, year: 200 };
    $('#mlSummary').innerHTML = '<div class="stats">' + statCard(t.d + '<small>of ' + t.t + '</small>', 'items completed', '', 'done') +
      statCard(t.g, plural(t.g, 'item', 'items') + ' in progress', '', 'doing') +
      statCard(t.mDone + '<small>of ' + t.mTotal + '</small>', 'months finished in 2027', '', 'done') +
      statCard(pace.week + '<small>hours a week</small>', 'about ' + pace.year + ' hours across 2027') + '</div>';
    $$('#mlTools [data-act="mlfstatus"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.mf.status)); });
    var h = '', shown = 0;
    (AIML.parts || []).forEach(function (p) {
      var cards = '';
      p.cards.forEach(function (c) {
        var rows = c.steps.filter(mlMatch);
        if (!rows.length) { return; }
        shown += rows.length;
        cards += '<section class="card sem"><div class="semhead"><h3>' + esc(c.title) + '</h3><span class="muted">' + rows.length + ' ' + plural(rows.length, c.unit, c.unit + 's') + '</span></div>' + rows.map(mlStepRow).join('') + '</section>';
      });
      if (!cards) { return; }
      var x = t.per[p.id];
      h += '<div class="part"><div class="parthead"><h2>' + (p.kicker ? '<span class="partno">' + esc(p.kicker) + '</span> ' : '') + esc(p.title) + '</h2><span class="num muted">' + x.d + ' of ' + x.t + ' items completed</span></div>' +
        (p.blurb ? '<p class="muted pnote">' + esc(p.blurb) + '</p>' : '') + '<div class="sems stack">' + cards + '</div></div>';
    });
    var plain = UI.mf.status === 'all' && !String(UI.mf.q || '').trim();
    var wk = $('#mlWeek'), wkHtml = plain ? mlWeek() : '';
    if (wk) { wk.innerHTML = wkHtml; wk.hidden = !wkHtml; }
    $('#mlList').innerHTML = shown ? '<p class="kcount muted" role="status">Showing ' + shown + ' of ' + MLORDER.length + ' steps</p>' + h + (plain ? mlMods() : '') :
      '<div class="card empty"><p>No steps match these filters.</p><button type="button" class="btn" data-act="mlfclear">Clear filters</button></div>';
    if (fk) {
      var el = $('[data-fk="' + fk.replace(/"/g, '\\"') + '"]', $('#view-aiml'));
      if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); }
    }
  }
  function mMsg(code, t) {
    var el = document.getElementById('ml-m-' + code);
    if (!el) { return; }
    el.textContent = t;
    later('mlmsg', function () { var e2 = document.getElementById('ml-m-' + code); if (e2) { e2.textContent = ''; } }, 3500);
  }
  function addMl(code) {
    if (!MLSTEPS[code] || MLSTEPS[code].step.rest) { return; }
    var d = mDraft(code), text = String(d.t || '').replace(/\s+/g, ' ').trim().slice(0, TOPIC_MAX);
    if (!text) { mMsg(code, 'Type a topic first.'); var inp = document.getElementById('ml-a-' + code); if (inp) { inp.focus(); } return; }
    if (mMine(code).length >= MINE_MAX) { mMsg(code, 'You can add up to ' + MINE_MAX + ' of your own items to a step. Remove one first.'); return; }
    var id = code + '-u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    editState({ aiml: { mine: oneKey(id, { c: code, k: d.k === 'b' ? 'b' : 's', t: text, n: Date.now() }) } });
    d.t = '';
    render();
    mMsg(code, 'Added.');
  }
  /* Your own items are deleted for good (their text is cleared). Suggested ones are only hidden, so they can be restored. */
  function removeMl(id, code) {
    var m = mGet().mine;
    if (isObj(m) && isObj(m[id])) { editState({ aiml: { mine: oneKey(id, { c: code, x: 1, t: '' }) } }); }
    else { editState({ aiml: { hide: oneKey(id, 1) } }); }
  }
  function restoreMl(code) {
    var patch = {};
    mBase(code).forEach(function (x) { if (mHidden(x.id)) { patch[x.id] = 0; } });
    if (Object.keys(patch).length) { editState({ aiml: { hide: patch } }); }
  }

  /* Overview: a summary of the AI/ML tab, shown below the Study progress. */
  function aimlSection() {
    var t = mTotals(), side, pace = AIML.pace || { week: 5 };
    if (t.d || t.g) {
      side = '<p class="rsent">' + t.d + ' of ' + t.t + ' items completed (' + spctText(t.d, t.t) + ').</p>' +
        '<p class="ssub">' + (t.g ? t.g + ' ' + plural(t.g, 'item', 'items') + ' in progress. ' : '') + t.mDone + ' of ' + t.mTotal + ' months finished in 2027.</p>';
    } else {
      side = '<p class="rsent">Nothing ticked off yet. Open the AI/ML tab to see the 2027 plan, paced at ' + pace.week + ' hours a week.</p>';
    }
    side += '<div class="bar"' + barP(sModState(t)) + ' role="progressbar" aria-label="AI/ML items completed" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(spct(t.d, t.t)) + '"><i style="width:' + sbarW(t.d, t.t) + '%"></i></div>';
    return '<h2 class="section-title">AI/ML progress</h2><a class="card linkcard asum" href="#aiml" data-act="copen" data-tab="aiml"><div><div class="big">' + t.d + '<small>of ' + t.t + '</small></div><p>AI/ML items completed&nbsp;· <span class="go">view</span></p></div><div>' + side + '</div></a>';
  }

  function renderASummary() {
    var all = aList(), openL = all.filter(aOpen);
    var week = all.filter(function (a) { return aRemind(a) && daysFrom(a.due) >= 0; }).length;
    var overdue = all.filter(function (a) { return aRemind(a) && daysFrom(a.due) < 0; }).length;
    var marks = all.filter(function (a) { return a.status === 'marked' && a.mark !== '' && a.mark != null; }).map(function (a) { return Number(a.mark); });
    var avg = marks.length ? Math.round(marks.reduce(function (x, y) { return x + y; }, 0) / marks.length) : null;
    $('#aSummary').innerHTML = '<div class="stats">' + statCard(openL.length, plural(openL.length, 'assessment', 'assessments') + ' open') +
      statCard(week, 'due in the next 7 days', overdue ? '<p class="sub-line" style="color:var(--bad)">' + overdue + ' overdue</p>' : '') +
      statCard(all.length - openL.length, 'marked', '', 'done') +
      statCard(avg == null ? '-' : avg + '%', 'average of marked items') + '</div>';
    renderReminders();
  }

  /* One-week reminder strip: shown above every tab except Assessments (which lists them in full) and gone once the work is Submitted or Marked. */
  function renderReminders() {
    var box = $('#reminders');
    if (!box) { return; }
    var list = aList().filter(aRemind).sort(aSort);
    if (!list.length || UI.tab === 'assessments') { box.hidden = true; box.innerHTML = ''; return; }
    var late = list.some(function (a) { return daysFrom(a.due) < 0; });
    var h = '<div class="remind-head"><svg class="bell" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.5 16v1.5h15V16L18 12.6V9a6 6 0 0 0-6-6zm-2 16a2 2 0 0 0 4 0z" fill="currentColor"/></svg>' +
      '<strong>' + list.length + ' ' + plural(list.length, 'submission', 'submissions') + (late ? ' due within a week or overdue' : ' due within a week') + '</strong>' +
      '<button type="button" class="link" data-act="goto" data-tab="assessments" data-fk="rview">View assessments</button></div><ul class="remind-list">';
    list.slice(0, 4).forEach(function (a) {
      var n = daysFrom(a.due), name = a.title || typeLabel(a.type);
      h += '<li><span class="rwhat"><b>' + esc(name) + '</b> <span class="muted">' + esc(a.course) + '</span></span>' +
        '<span class="rwhen ' + (n < 0 ? 'bad' : 'warn') + '">' + esc(fmtShort(a.due)) + ' · ' + esc(dueText(n)) + '</span>' +
        '<button type="button" class="btn small ghost" data-act="asubmit" data-id="' + esc(a.id) + '" data-fk="asubmit|' + esc(a.id) + '" aria-label="Mark submitted: ' + esc(name) + '">Mark submitted</button></li>';
    });
    h += '</ul>';
    if (list.length > 4) { h += '<p class="remind-more muted">and ' + (list.length - 4) + ' more in <button type="button" class="link" data-act="goto" data-tab="assessments" data-fk="rmore">Assessments</button></p>'; }
    box.className = 'remind' + (late ? ' late' : '');
    box.innerHTML = h;
    box.hidden = false;
  }
  /* The list is grouped by module, in programme order. Each module is a drop-down that shows its own assessments. */
  function aGroupInfo(code) {
    var list = aList().filter(function (a) { return a.course === code; }).sort(aSort), cur = afShow();
    var done = list.filter(function (a) { return !aPending(a); }).length;
    var next = list.filter(function (a) { return aPending(a) && a.due; })[0], n = next ? daysFrom(next.due) : null;
    var match = list.filter(function (a) { return aStat(a) === cur; }).length;
    return {
      pc: sbarW(done, list.length),
      state: sModState({ t: list.length, d: done, g: list.filter(function (a) { return aStat(a) === 'doing'; }).length }),
      text: cur === 'all' ? done + ' of ' + list.length + ' handed in' : match + ' of ' + list.length + ' ' + label(AS, cur).toLowerCase(),
      due: next ? (n < 0 ? dueText(n) : 'Next due ' + fmtShort(next.due)) : '',
      cls: next && aRemind(next) ? (n < 0 ? ' bad' : ' warn') : ''
    };
  }
  function aGroup(code, rows) {
    var c = BY[code], g = aGroupInfo(code), ec = esc(code), isOpen = UI.aopen.indexOf(code) > -1;
    return '<li class="srow agroup" data-code="' + ec + '">' + discHtml(code, c ? c.name : code ? '' : 'No module chosen', ' data-act="agtoggle" data-id="' + ec + '" data-fk="agtoggle|' + ec + '" aria-expanded="' + isOpen + '" aria-controls="ag-' + ec + '"',
      '<span class="agdue num' + g.cls + '">' + esc(g.due) + '</span>',
      '<span class="sprog"><span class="bar"' + barP(g.state) + ' aria-hidden="true"><i style="width:' + g.pc + '%"></i></span><span class="num agnum">' + esc(g.text) + '</span></span>') +
      '<ul class="agbody" id="ag-' + ec + '"' + (isOpen ? '' : ' hidden') + '>' + (isOpen ? rows.map(aRow).join('') : '') + '</ul></li>';
  }
  function aGroups(rows) {
    var by = {}, codes = [];
    rows.forEach(function (a) {
      var k = '$' + (a.course || '');
      if (!by[k]) { by[k] = []; codes.push(a.course || ''); }
      by[k].push(a);
    });
    var pos = function (code) { for (var i = 0; i < COURSES.length; i++) { if (COURSES[i].code === code) { return i; } } return COURSES.length; };
    codes.sort(function (x, y) { return pos(x) - pos(y) || (x < y ? -1 : 1); });
    return codes.map(function (code) { return aGroup(code, by['$' + code]); }).join('');
  }
  /* Typing a mark must not rebuild the list, so only the text on that module's row is refreshed. */
  function aGroupRefresh(el, code) {
    var row = el.closest('.agroup'), g = aGroupInfo(code);
    if (!row) { return; }
    $('.agnum', row).textContent = g.text;
    $('.agdue', row).textContent = g.due;
    $('.agdue', row).className = 'agdue num' + g.cls;
    $('.sprog .bar i', row).style.width = g.pc + '%';
    $('.sprog .bar', row).setAttribute('data-p', g.state);
  }
  function aShowGroup(code) { if (UI.aopen.indexOf(code) < 0) { UI.aopen.push(code); } }
  function renderAssess() {
    renderASummary();
    var all = aList().sort(aSort), cur = afShow();
    var shown = all.filter(function (a) { return cur === 'all' || aStat(a) === cur; });
    var head = '<div class="ahead"><h2 style="margin:0">Your assessments</h2><div class="seg" role="group" aria-label="Show">' +
      AF.map(function (x) {
        return '<button type="button" data-act="afshow" data-v="' + x[0] + '" data-fk="afshow|' + x[0] + '" aria-pressed="' + (cur === x[0]) + '">' + x[1] + '</button>';
      }).join('') + '</div></div>';
    var curLabel = AF.filter(function (x) { return x[0] === cur; })[0][1];
    var body = shown.length ? aGroups(shown) : !all.length ? ghostRow() : '<li class="arow"><p class="muted" style="margin:0">No assessments with the status ' + esc(curLabel) + '. Try another filter.</p></li>';
    $('#assessList').innerHTML = '<section class="card alist">' + head + '<ul>' + body + '</ul></section>';
  }

  function cfMatch(c) {
    var f = UI.cf;
    return (f.start === 'all' || (f.start === 'later' ? c.start !== 'Yes' : c.start === f.start)) && (f.status === 'all' || kst(c.id) === f.status) &&
      (f.grp === 'all' || c.grp === f.grp) && (f.level === 'all' || c.level === f.level);
  }
  function cfAll() { return { start: 'all', status: 'all', grp: 'all', level: 'all' }; }
  function renderCerts() {
    var n = { todo: 0, study: 0, booked: 0, earned: 0 };
    CERTS.forEach(function (c) { n[kst(c.id)]++; });
    $('#certSummary').innerHTML = '<div class="stats">' + statCard(n.earned + '<small>of ' + CERTS.length + '</small>', 'earned or completed', '', 'done') +
      statCard(n.study, 'being studied', '', 'doing') + statCard(n.booked, plural(n.booked, 'exam', 'exams') + ' booked', '', 'doing') + statCard(n.todo, 'not started', '', 'todo') + '</div>';
    $$('#certTools [data-act="cfstart"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.cf.start)); });
    $$('#certTools [data-act="cfstatus"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.cf.status)); });
    $$('#certTools [data-act="cfgrp"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.cf.grp)); });
    $$('#certTools [data-act="cflevel"]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === UI.cf.level)); });
    var list = CERTS.filter(cfMatch);
    $('#certList').innerHTML = list.length ? '<p class="kcount muted" role="status">Showing ' + list.length + ' of ' + CERTS.length + '</p><div class="kgrid">' + list.map(certCard).join('') + '</div>' :
      '<div class="card empty"><p>No certifications match these filters.</p><button type="button" class="btn" data-act="cfclear">Clear filters</button></div>';
  }

  /* Final results: the Overview section and the Results tab. */
  function resultsSection() {
    var st = rStats();
    var side = st.n ? '<p class="rsent">' + esc(rSentence(st)) + '</p>' + rBar(st) : '<p class="rsent">No final results yet. Add them in the Results tab as they come in.</p>';
    return '<h2 class="section-title">Final results</h2><a class="card linkcard rsum" href="#results" data-act="copen" data-tab="results"><div><div class="big">' + st.n + '</div><p>of ' + TOTAL + ' courses have a final result' +
      (st.n ? ' · ' + st.passed + ' passed' : '') + '&nbsp;· <span class="go">view</span></p></div><div>' + side + '</div></a>';
  }
  function renderRSummary(st) {
    $('#rSummary').innerHTML = '<div class="stats">' + statCard(st.n + '<small>of ' + TOTAL + '</small>', 'final results added') +
      statCard(st.passed, plural(st.passed, 'course', 'courses') + ' passed', st.failed ? '<p class="sub-line" style="color:var(--bad)">' + st.failed + ' not passed</p>' : '') +
      statCard(st.best ? esc(st.best[0]) : '-', st.best ? 'best symbol · ' + esc(st.best[1]) : 'best symbol') + '</div>' +
      '<section class="card rall"><h2>Overall results</h2><p class="rsent">' + esc(st.n ? rSentence(st) : 'No final results yet. Add the first one below.') + '</p>' + (st.n ? rBar(st) : '') + '</section>';
  }
  function rRow(r) {
    var c = r.c, x = symRow(r.sym), when = c.sems.length > 1 ? 'Year-long' : 'Semester ' + c.sems[0], nm = esc(c.name);
    var h = '<li class="arow rrow" data-code="' + esc(c.code) + '"><div class="due sym ' + symClass(r.sym) + '"><b>' + esc(r.sym) + '</b><small>' + esc(x[1]) + '</small></div>' +
      '<div class="amain"><strong>' + nm + '</strong><span class="muted">' + esc(c.code) + ' · Part ' + c.part + ' · ' + esc(when) + '</span>' +
      (r.rem ? '<span class="adet"><b>Remark:</b> ' + esc(r.rem) + '</span>' : '') + '</div><div class="actl">';
    if (UI.rdel === c.code) {
      h += '<span class="confirm">Delete this result?<button type="button" class="btn small danger" data-act="rdelyes" data-id="' + esc(c.code) + '" data-fk="rdelyes|' + esc(c.code) + '">Yes</button><button type="button" class="btn small ghost" data-act="rdelno" data-id="' + esc(c.code) + '" data-fk="rdelno|' + esc(c.code) + '">No</button></span>';
    } else {
      h += '<button type="button" class="btn small ghost" data-act="redit" data-id="' + esc(c.code) + '" data-fk="redit|' + esc(c.code) + '" aria-label="Edit the result for ' + nm + '">Edit</button>' +
        '<button type="button" class="btn small ghost" data-act="rdel" data-id="' + esc(c.code) + '" data-fk="rdel|' + esc(c.code) + '" aria-label="Delete the result for ' + nm + '">Delete</button>';
    }
    return h + '</div></li>';
  }
  function ghostRRow() {
    return '<li class="arow ghost" aria-label="Example, not saved"><div class="due sym sym-1"><b>1</b><small>Example</small></div><div class="amain"><strong>Fundamentals of Information Technology</strong><span class="muted">BSIT101 · Part 1 · Semester 1</span></div>' +
      '<div class="actl"><span class="muted">Add your first result below.</span></div></li>';
  }
  /* The Course list only offers courses without a result, plus the one being edited. It is rebuilt only when that list changes. */
  var rSig = '';
  function syncRCourses() {
    var edit = UI.rEdit, h = '<option value="">Choose a course</option>';
    [1, 2, 3, 4].forEach(function (p) {
      var opts = COURSES.filter(function (c) { return c.part === p && (c.code === edit || !rGet(c.code)); });
      if (opts.length) {
        h += '<optgroup label="Part ' + p + '">' + opts.map(function (c) { return '<option value="' + esc(c.code) + '">' + esc(c.code) + ' · ' + esc(c.name) + '</option>'; }).join('') + '</optgroup>';
      }
    });
    var sel = $('#r-course'), want = edit || UI.rform.course || '';
    if (h !== rSig) { rSig = h; sel.innerHTML = h; }
    sel.value = want;
    if (sel.value !== want) { UI.rform.course = ''; sel.value = ''; }
    sel.disabled = !!edit;
  }
  function fillRForm() {
    var f = UI.rform;
    syncRCourses();
    $('#r-sym').value = f.sym || '';
    $('#r-rem').value = f.rem || '';
    $('#r-submit').textContent = UI.rEdit ? 'Save changes' : 'Add result';
    $('#r-cancel').hidden = !UI.rEdit;
    $('#rform-title').textContent = UI.rEdit ? 'Edit result' : 'Add a result';
    applyForm('r');
  }
  function renderResults() {
    var st = rStats(), list = rList();
    if (UI.rdel && !rGet(UI.rdel)) { UI.rdel = ''; }   // the result was removed elsewhere while its Delete question was open
    renderRSummary(st);
    syncRCourses();
    $('#resultList').innerHTML = '<section class="card alist"><div class="ahead"><h2 style="margin:0">Your final results</h2><div class="rtools"><span class="num muted">' + st.n + ' of ' + TOTAL + ' courses</span><button type="button" class="btn small" data-act="radd" data-fk="radd">Add a result</button></div></div><ul>' +
      (list.length ? list.map(rRow).join('') : ghostRRow()) + '</ul></section>';
  }

  function render() {
    var ae = document.activeElement, fk = ae && ae.getAttribute ? ae.getAttribute('data-fk') : null;
    renderOverview(); renderCourses(); renderStudy(); renderAiml(); renderAssess(); renderResults(); renderCerts(); updateBadges();
    if (fk) {
      var sel = '[data-fk="' + fk.replace(/"/g, '\\"') + '"]';
      var el = $(sel, $('#view-' + UI.tab)) || $(sel, $('#reminders'));
      if (el) { el.focus({ preventScroll: true }); }
    }
  }
  var rq = false, deferred = false;
  function typing() {
    var a = document.activeElement;
    return !!(a && a.matches && a.matches('[data-bind="cmark"],[data-bind="cnote"],[data-bind="amark"],[data-bind="kdate"],[data-bind="stext"],[data-bind="mltext"]'));
  }
  function renderSoon() {
    if (rq) { return; }
    rq = true;
    requestAnimationFrame(function () {
      rq = false;
      if (typing()) { deferred = true; return; }
      render();
    });
  }
  document.addEventListener('focusout', function () {
    if (deferred) { deferred = false; setTimeout(function () { if (!typing()) { render(); } }, 300); }
  });

  /* ---------- shell: sidebar, phone drawer, theme ---------- */
  var LS = {   // storage can be blocked or empty, so every use is guarded
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  };
  var ROOT = document.documentElement, BODY = document.body;
  var wideMQ = window.matchMedia ? window.matchMedia('(min-width: 900px)') : null;
  var darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function wide() { return !!(wideMQ && wideMQ.matches); }

  /* Theme: follows the viewer or the device until the person picks Light or Dark, then keeps their choice on this device. */
  var themeChoice = (function () { var t = LS.get('bssez.theme'); return t === 'light' || t === 'dark' ? t : null; })();
  function effectiveTheme() {
    var a = ROOT.getAttribute('data-theme');
    if (a === 'dark' || a === 'light') { return a; }
    return darkMQ && darkMQ.matches ? 'dark' : 'light';
  }
  function syncTheme() {
    var cur = effectiveTheme();
    $$('.themesw button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === cur)); });
    var f = $('#themeFlip');
    if (f) {
      f.setAttribute('aria-label', cur === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      /* the two icons are SVG, which has no hidden property, so the attribute is set directly */
      var moon = $('.i-moon', f), sun = $('.i-sun', f);
      if (cur === 'dark') { moon.setAttribute('hidden', ''); sun.removeAttribute('hidden'); } else { sun.setAttribute('hidden', ''); moon.removeAttribute('hidden'); }
    }
  }
  function setTheme(t) {
    if (t !== 'light' && t !== 'dark') { return; }
    themeChoice = t;
    LS.set('bssez.theme', t);
    ROOT.setAttribute('data-theme', t);
    syncTheme();
  }
  if (window.MutationObserver) {   // if the viewer sets its own theme later, a theme the person picked still wins
    new MutationObserver(function () {
      if (themeChoice && ROOT.getAttribute('data-theme') !== themeChoice) { ROOT.setAttribute('data-theme', themeChoice); }
      syncTheme();
    }).observe(ROOT, { attributes: true, attributeFilter: ['data-theme'] });
  }
  if (darkMQ && darkMQ.addEventListener) { darkMQ.addEventListener('change', syncTheme); }

  /* Sidebar: full or collapsed to icons on wide screens (remembered on this device); a drawer on phones and small tablets. */
  var NAV = LS.get('bssez.nav') === 'rail' ? 'rail' : 'open';
  function setNav(mode, save) {
    NAV = mode === 'rail' ? 'rail' : 'open';
    $('#shell').setAttribute('data-nav', NAV);
    var b = $('#navCollapse');
    if (b) { b.setAttribute('aria-label', NAV === 'rail' ? 'Expand menu' : 'Collapse menu'); }
    $$('#tablist .tab').forEach(function (t) {
      if (NAV === 'rail') { t.setAttribute('title', $('.lbl', t).textContent); } else { t.removeAttribute('title'); }
    });
    $$('.themesw button').forEach(function (x) {
      if (NAV === 'rail') { x.setAttribute('title', $('span', x).textContent); } else { x.removeAttribute('title'); }
    });
    if (save) { LS.set('bssez.nav', NAV); }
  }
  function drawerOpen() { return BODY.getAttribute('data-drawer') === 'open'; }
  function setInert(on) {   // while the drawer is open the page behind it cannot be reached by keyboard or screen reader
    ['.topbar', '#content'].forEach(function (sel) {
      var el = $(sel);
      if (el) { if (on) { el.setAttribute('inert', ''); } else { el.removeAttribute('inert'); } }
    });
  }
  function openMenu() {
    if (wide() || drawerOpen()) { return; }
    BODY.setAttribute('data-drawer', 'open');
    $('#menuBtn').setAttribute('aria-expanded', 'true');
    setInert(true);
    var cur = $('#tablist .tab[aria-selected="true"]') || $('#tablist .tab');
    if (cur) { cur.focus({ preventScroll: true }); }
  }
  /* where: 'button' returns focus to the menu button, 'title' moves it to the page heading, null leaves it alone */
  function closeMenu(where) {
    if (!drawerOpen()) { return; }
    BODY.removeAttribute('data-drawer');
    $('#menuBtn').setAttribute('aria-expanded', 'false');
    setInert(false);
    var f = where === 'title' ? $('#pageTitle') : where === 'button' ? $('#menuBtn') : null;
    if (f) { f.focus({ preventScroll: true }); }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && drawerOpen()) { closeMenu('button'); e.preventDefault(); }
  });
  if (wideMQ && wideMQ.addEventListener) { wideMQ.addEventListener('change', function () { if (wide()) { closeMenu(null); } }); }
  function initShell() {
    setNav(NAV, false);
    if (themeChoice && ROOT.getAttribute('data-theme') !== themeChoice) { ROOT.setAttribute('data-theme', themeChoice); }
    syncTheme();
  }
  /* A red number on Assessments: submissions due within a week or overdue (the same list as the reminder strip). */
  function updateBadges() {
    var b = $('#badge-assessments');
    if (!b) { return; }
    var n = aList().filter(aRemind).length;
    b.hidden = !n;
    b.innerHTML = n ? n + '<span class="sr"> due within a week or overdue</span>' : '';
  }

  /* ---------- routing ---------- */
  function hashTab() {
    var h = (location.hash || '').slice(1);
    return TABS.indexOf(h) > -1 ? h : 'overview';
  }
  function route(initial) {
    var tab = hashTab();
    var changed = tab !== UI.tab;
    UI.tab = tab;
    TABS.forEach(function (t) {
      var on = t === tab, b = $('#tab-' + t);
      $('#view-' + t).hidden = !on;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    var meta = TAB_META[tab];
    $('#pageTitle').textContent = meta[0];
    $('#pageSub').textContent = meta[1]; $('#pageSub').hidden = !meta[1];
    if (changed) { closeMenu(null); }
    render();
    if (changed && !initial && window.scrollY > 0) { window.scrollTo(0, 0); }
  }
  function go(tab) {
    if ((location.hash || '').slice(1) !== tab) { location.hash = tab; }
    if (hashTab() !== UI.tab) { route(); } else { render(); }
  }
  /* Open a tab from a click on the Overview: the clicked card or bar is gone, so keyboard focus lands on the new tab (or on its heading when the menu is a closed drawer). */
  function openTab(tab) {
    go(tab);
    var b = $('#tab-' + tab);
    if (b && wide()) { b.focus({ preventScroll: true }); }
    else if ($('#pageTitle')) { $('#pageTitle').focus({ preventScroll: true }); }   // on a phone the menu is closed, so focus lands on the new heading
  }

  /* ---------- assessment form ---------- */
  function buildLevels() {
    $('#levelSeg').innerHTML = ['all'].concat(LEVELS).map(function (lv) {
      return '<button type="button" data-act="cflevel" data-v="' + esc(lv) + '" aria-pressed="false">' + (lv === 'all' ? 'All' : esc(lv)) + '</button>';
    }).join('');
  }
  function buildGroups() {
    $('#grpSeg').innerHTML = ['all'].concat(GRPS).map(function (g) {
      return '<button type="button" data-act="cfgrp" data-v="' + esc(g) + '" aria-pressed="false">' + (g === 'all' ? 'All' : esc(g)) + '</button>';
    }).join('');
  }
  function buildCats() {
    $('#catSeg').innerHTML = ['all'].concat(CATS).map(function (k) {
      return '<button type="button" data-act="fcat" data-v="' + esc(k) + '" aria-pressed="false">' + (k === 'all' ? 'All' : esc(k)) + '</button>';
    }).join('');
  }
  function buildSelects() {
    var h = '<option value="">Choose a course</option>';
    [1, 2, 3, 4].forEach(function (p) {
      h += '<optgroup label="Part ' + p + '">' + COURSES.filter(function (c) { return c.part === p; }).map(function (c) {
        return '<option value="' + esc(c.code) + '">' + esc(c.code) + ' · ' + esc(c.name) + '</option>';
      }).join('') + '</optgroup>';
    });
    $('#f-course').innerHTML = h;
    typeOptions('');
    $('#r-sym').innerHTML = '<option value="">Choose a symbol</option>' + SYMS.map(function (x) { return '<option value="' + esc(x[0]) + '">' + esc(x[0]) + ' · ' + esc(x[2]) + '</option>'; }).join('');
  }
  /* The Type list, plus one extra entry when an item saved with an older type is being edited. */
  function typeOptions(extra) {
    var list = extra && ATYPES.indexOf(extra) < 0 ? ATYPES.concat([extra]) : ATYPES;
    $('#f-type').innerHTML = list.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
  }
  /* The Add forms are collapsed behind a dropdown button. w is 'a' (assessment) or 'r' (result). */
  function applyForm(w) {
    var open = !!UI.fopen[w];
    $('#' + w + 'form-body').hidden = !open;
    $('#' + w + 'form-toggle').setAttribute('aria-expanded', String(open));
  }
  function setForm(w, open) { UI.fopen[w] = !!open; applyForm(w); }
  function toToggle(w) { $('#' + w + 'form-toggle').focus({ preventScroll: true }); }
  function fillForm() {
    var f = UI.form;
    $('#f-course').value = f.course || '';
    f.type = typeLabel(f.type) || 'Assignment';
    typeOptions(f.type);
    $('#f-type').value = f.type;
    $('#f-title').value = f.title || '';
    $('#f-open').value = f.open || '';
    $('#f-due').value = f.due || '';
    $('#f-weight').value = f.weight == null ? '' : f.weight;
    $('#f-det').value = f.det || '';
    $('#f-submit').textContent = UI.editId ? 'Save changes' : 'Add assessment';
    $('#f-cancel').hidden = !UI.editId;
    $('#aform-title').textContent = UI.editId ? 'Edit assessment' : 'Add an assessment';
    applyForm('a');
  }
  function formMsg(t) {
    var gone = function () { $('#f-msg').textContent = ''; $('#f-note').textContent = ''; };
    gone();
    $(UI.fopen.a ? '#f-msg' : '#f-note').textContent = t;
    later('formmsg', gone, 3500);
  }
  function clearForm() {
    UI.form.title = ''; UI.form.open = ''; UI.form.due = ''; UI.form.weight = ''; UI.form.det = '';
    if (ATYPES.indexOf(UI.form.type) < 0) { UI.form.type = 'Assignment'; }
  }
  function newId() { return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function markVal(v) {
    v = String(v).trim();
    if (v === '') { return ''; }
    var n = Number(v);
    return isNaN(n) ? undefined : Math.max(0, Math.min(100, n));
  }
  function aField(id, fields, delay) {
    if (!A[id]) { return; }
    aSet(id, Object.assign({}, A[id], fields), delay);
  }

  $('#aform').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = UI.form;
    if (!f.course) { formMsg('Choose a course first.'); $('#f-course').focus(); return; }
    var wt = f.weight === '' || f.weight == null ? '' : Number(f.weight);
    wt = wt === '' || isNaN(wt) ? '' : Math.max(0, Math.min(100, wt));
    if (f.open && f.due && f.open > f.due) { formMsg('The opened date cannot be after the due date.'); $('#f-open').focus(); return; }
    var fields = { course: f.course, type: f.type || 'Assignment', title: String(f.title || '').trim(), open: f.open || '', due: f.due || '', weight: wt, det: String(f.det || '').trim().slice(0, DET_MAX) };
    var wasEdit = !!(UI.editId && A[UI.editId]);
    if (wasEdit) {
      aSet(UI.editId, Object.assign({}, A[UI.editId], fields), 0);
    } else {
      aSet(newId(), Object.assign({ mark: '', status: 'todo', ts: Date.now() }, fields), 0);
    }
    aShowGroup(f.course);   // so the entry just saved is in view
    UI.editId = ''; clearForm();
    if (wasEdit) { setForm('a', false); toToggle('a'); }   // an edit is finished, so the form folds away; adding stays open for the next one
    fillForm();
    formMsg(wasEdit ? 'Changes saved.' : 'Assessment added.');
    render();
  });

  function rMsg(t) {
    var gone = function () { $('#r-msg').textContent = ''; $('#r-note').textContent = ''; };
    gone();
    $(UI.fopen.r ? '#r-msg' : '#r-note').textContent = t;
    later('rmsg', gone, 3500);
  }
  function clearRForm() { UI.rEdit = ''; UI.rform = { course: '', sym: '', rem: '' }; }
  $('#rform').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = UI.rform, code = UI.rEdit || f.course, wasEdit = !!UI.rEdit;
    if (!code || !BY[code]) { rMsg('Choose a course first.'); $('#r-course').focus(); return; }
    if (!symRow(f.sym)) { rMsg('Choose a symbol first.'); $('#r-sym').focus(); return; }
    editState({ courses: oneKey(code, { sym: f.sym, rem: String(f.rem || '').trim().slice(0, REM_MAX) }) });
    clearRForm();
    if (wasEdit) { setForm('r', false); toToggle('r'); }
    fillRForm();
    rMsg(wasEdit ? 'Changes saved.' : 'Result added.');
    render();
  });

  /* "Add your own topic" boxes are rebuilt with each module, so one listener on the document handles them all. */
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.matches || !f.matches('form.sadd')) { return; }
    e.preventDefault();
    if (f.getAttribute('data-track') === 'ml') { addMl(f.getAttribute('data-code')); } else { addTopic(f.getAttribute('data-code')); }
  });

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t) { return; }
    var act = t.getAttribute('data-act'), id = t.getAttribute('data-id'), v = t.getAttribute('data-v');
    if (t.tagName === 'A') { e.preventDefault(); }
    if (act === 'tab') {
      var wasOpen = drawerOpen();
      go(t.getAttribute('data-tab'));
      if (wasOpen) {   // route() may already have closed the drawer, so the heading is focused here either way
        closeMenu(null);
        if ($('#pageTitle')) { $('#pageTitle').focus({ preventScroll: true }); }
      }
    }
    else if (act === 'menu-open') { openMenu(); }
    else if (act === 'menu-close') { closeMenu('button'); }
    else if (act === 'nav-collapse') { setNav(NAV === 'rail' ? 'open' : 'rail', true); }
    else if (act === 'theme') { setTheme(v); }
    else if (act === 'theme-flip') { setTheme(effectiveTheme() === 'dark' ? 'light' : 'dark'); }
    else if (act === 'goto') {
      if (t.getAttribute('data-status')) { UI.f = { part: 'all', status: t.getAttribute('data-status'), cat: 'all', q: '' }; $('#q').value = ''; }
      var cert = t.getAttribute('data-cert');
      if (cert) { UI.cf = cfAll(); }
      if (t.getAttribute('data-tab') === 'assessments') {   // from the reminder strip: open the modules it is about
        UI.af.show = 'all';
        aList().filter(aRemind).forEach(function (a) { aShowGroup(a.course || ''); });
        renderAssess();
      }
      go(t.getAttribute('data-tab'));
      if (cert) {
        var k = document.getElementById('k-' + cert);
        if (k) { k.scrollIntoView({ block: 'center' }); }
      }
    }
    else if (act === 'stoggle') {
      var si = UI.sopen.indexOf(id);
      if (si > -1) { UI.sopen.splice(si, 1); } else { UI.sopen.push(id); }
      renderStudy();
    }
    else if (act === 'sfpart') { UI.sf.part = v; renderStudy(); }
    else if (act === 'sfstatus') { UI.sf.status = v; renderStudy(); }
    else if (act === 'sfclear') { UI.sf = sfAll(); $('#sq').value = ''; renderStudy(); }
    else if (act === 'tstatus') {
      if (v === 'todo' || v === 'doing' || v === 'done') { editState({ study: { t: oneKey(id, v) } }); render(); }
    }
    else if (act === 'tdel') {
      var tcode = t.getAttribute('data-code'), tids = topicsOf(tcode).map(function (x) { return x.id; }), ti = tids.indexOf(id);
      var tnext = tids[ti + 1] || tids[ti - 1] || '';
      removeTopic(id, tcode);
      render();
      var tfocus = (tnext ? $('[data-fk="tdel|' + tnext + '"]', $('#view-study')) : null) || $('[data-fk="stoggle|' + tcode + '"]', $('#view-study'));
      if (tfocus) { tfocus.focus({ preventScroll: true }); }
    }
    else if (act === 'trestore') {
      restoreTopics(id);
      render();
      var tback = $('[data-fk="stoggle|' + id + '"]', $('#view-study'));
      if (tback) { tback.focus({ preventScroll: true }); }
    }
    else if (act === 'mltoggle') {
      var mi = UI.mopen.indexOf(id);
      if (mi > -1) { UI.mopen.splice(mi, 1); } else { UI.mopen.push(id); }
      renderAiml();
    }
    else if (act === 'mlfstatus') { UI.mf.status = v; renderAiml(); }
    else if (act === 'mlfclear') { UI.mf = mfAll(); $('#mlq').value = ''; renderAiml(); }
    else if (act === 'mlstatus') {
      if (v === 'todo' || v === 'doing' || v === 'done') { editState({ aiml: { t: oneKey(id, v) } }); render(); }
    }
    else if (act === 'mldel') {
      var mcode = t.getAttribute('data-code'), mids = mItems(mcode).map(function (x) { return x.id; }), mj = mids.indexOf(id);
      var mnext = mids[mj + 1] || mids[mj - 1] || '';
      removeMl(id, mcode);
      render();
      var mfocus = (mnext ? $('[data-fk="mldel|' + mnext + '"]', $('#view-aiml')) : null) || $('[data-fk="mltoggle|' + mcode + '"]', $('#view-aiml'));
      if (mfocus) { mfocus.focus({ preventScroll: true }); }
    }
    else if (act === 'mlrestore') {
      restoreMl(id);
      render();
      var mback = $('[data-fk="mltoggle|' + id + '"]', $('#view-aiml'));
      if (mback) { mback.focus({ preventScroll: true }); }
    }
    else if (act === 'mlmod') {
      if (BY[id]) {
        UI.sf = { part: 'all', status: 'all', q: id };
        if (UI.sopen.indexOf(id) < 0) { UI.sopen.push(id); }
        $('#sq').value = id;
        openTab('study');
      }
    }
    else if (act === 'cstatus') { editState({ courses: oneKey(id, { s: v }) }); render(); }
    else if (act === 'kstatus') { editState({ certs: oneKey(id, { s: v }) }); render(); }
    else if (act === 'adet') {
      var ai = UI.adet.indexOf(id), aOpenNow;
      if (ai > -1) { UI.adet.splice(ai, 1); } else { UI.adet.push(id); }
      aOpenNow = UI.adet.indexOf(id) > -1;
      var tx = document.getElementById('ad-' + id);
      if (tx) { tx.classList.toggle('clamp', !aOpenNow); }
      t.setAttribute('aria-expanded', String(aOpenNow));
      t.textContent = aOpenNow ? 'Show less' : 'Show more';
    }
    else if (act === 'toggle') {
      var i = UI.open.indexOf(id);
      if (i > -1) { UI.open.splice(i, 1); } else { UI.open.push(id); }
      $$('.crow[data-code="' + id + '"]').forEach(function (row) {
        var open = UI.open.indexOf(id) > -1, d = $('.detail', row), b = $('[data-act="toggle"]', row);
        if (d) { d.hidden = !open; }
        if (b) { b.setAttribute('aria-expanded', String(open)); }
      });
    }
    else if (act === 'fpart') { UI.f.part = v; renderCourses(); }
    else if (act === 'fstatus') { UI.f.status = v; renderCourses(); }
    else if (act === 'fcat') { UI.f.cat = v; renderCourses(); }
    else if (act === 'fclear') { UI.f = { part: 'all', status: 'all', cat: 'all', q: '' }; $('#q').value = ''; renderCourses(); }
    else if (act === 'cfstart') { UI.cf.start = v; renderCerts(); }
    else if (act === 'cfstatus') { UI.cf.status = v; renderCerts(); }
    else if (act === 'cfgrp') { UI.cf.grp = v; renderCerts(); }
    else if (act === 'cflevel') { UI.cf.level = v; renderCerts(); }
    else if (act === 'cfclear') { UI.cf = cfAll(); renderCerts(); }
    else if (act === 'cslice') { UI.f = { part: 'all', status: v, cat: 'all', q: '' }; $('#q').value = ''; openTab('courses'); }
    else if (act === 'clevel') { UI.cf = cfAll(); UI.cf.level = v; openTab('certifications'); }
    else if (act === 'copen') {
      var tab = t.getAttribute('data-tab'), g = function (k) { return t.getAttribute('data-' + k) || 'all'; };
      if (tab === 'courses') { UI.f = { part: g('part'), status: g('status'), cat: g('cat'), q: '' }; $('#q').value = ''; }
      else if (tab === 'certifications') { UI.cf = { start: g('start'), status: g('status'), grp: g('grp'), level: g('level') }; }
      else if (tab === 'study') { UI.sf = sfAll(); $('#sq').value = ''; }
      else if (tab === 'aiml') { UI.mf = mfAll(); $('#mlq').value = ''; }
      openTab(tab);
    }
    else if (act === 'redit') {
      var rr = rGet(id);
      if (!rr) { return; }
      UI.rEdit = id; UI.rform = { course: id, sym: rr.sym, rem: rr.rem };
      UI.fopen.r = true;
      fillRForm();
      $('#rform').scrollIntoView({ block: 'center' });
      $('#r-sym').focus();
    }
    else if (act === 'radd') { clearRForm(); UI.fopen.r = true; fillRForm(); $('#rform').scrollIntoView({ block: 'center' }); $('#r-course').focus({ preventScroll: true }); }
    else if (act === 'rcancel') { clearRForm(); UI.fopen.r = false; fillRForm(); toToggle('r'); }
    else if (act === 'rdel') {
      UI.rdel = id; render();
      var rno = $('[data-fk="rdelno|' + id + '"]');
      if (rno) { rno.focus({ preventScroll: true }); }
    }
    else if (act === 'rdelno') {
      UI.rdel = ''; render();
      var rback = $('[data-fk="rdel|' + id + '"]');
      if (rback) { rback.focus({ preventScroll: true }); }
    }
    else if (act === 'rdelyes') {
      UI.rdel = '';
      if (UI.rEdit === id) { clearRForm(); UI.fopen.r = false; }
      editState({ courses: oneKey(id, { sym: '', rem: '' }) });
      fillRForm(); render();
      var rbox = $('#resultList .alist');
      if (rbox) { rbox.tabIndex = -1; rbox.focus({ preventScroll: true }); }
    }
    else if (act === 'ftoggle') { var fw = t.getAttribute('data-f'); if (fw === 'a' || fw === 'r') { setForm(fw, !UI.fopen[fw]); } }
    else if (act === 'agtoggle') {
      var gi = UI.aopen.indexOf(id);
      if (gi > -1) { UI.aopen.splice(gi, 1); } else { UI.aopen.push(id); }
      renderAssess();
      var gb = $('#assessList [data-fk="agtoggle|' + id.replace(/"/g, '\\"') + '"]');
      if (gb) { gb.focus({ preventScroll: true }); }
    }
    else if (act === 'afshow') { UI.af.show = v; render(); }
    else if (act === 'aedit') {
      var a = A[id];
      if (!a) { return; }
      UI.form = { course: a.course, type: typeLabel(a.type), title: a.title || '', open: a.open || '', due: a.due || '', weight: a.weight === '' || a.weight == null ? '' : String(a.weight), det: a.det || '' };
      UI.editId = id;
      UI.fopen.a = true;
      fillForm();
      $('#aform').scrollIntoView({ block: 'center' });
      $('#f-title').focus();
    }
    else if (act === 'acancel') { UI.editId = ''; clearForm(); UI.fopen.a = false; fillForm(); toToggle('a'); }
    else if (act === 'asubmit') {
      aField(id, { status: 'submitted' }, 0); render();
      var nextBtn = $('#reminders [data-act="asubmit"]');
      (nextBtn || $('#tab-' + UI.tab)).focus({ preventScroll: true });
    }
    else if (act === 'adel') {
      UI.del = id; render();
      var no = $('[data-fk="adelno|' + id + '"]');
      if (no) { no.focus({ preventScroll: true }); }
    }
    else if (act === 'adelno') {
      UI.del = ''; render();
      var back = $('[data-fk="adel|' + id + '"]');
      if (back) { back.focus({ preventScroll: true }); }
    }
    else if (act === 'adelyes') {
      UI.del = ''; aDel(id); render();
      var box = $('#assessList .alist');
      if (box) { box.tabIndex = -1; box.focus({ preventScroll: true }); }
    }
  });

  /* ---------- hover: highlight and tooltip on the Overview ---------- */
  var tipEl = $('#tip'), tipOn = null;
  function hideTip() {
    tipOn = null;
    if (tipEl) { tipEl.hidden = true; }
    $$('#view-overview .hl').forEach(function (el) { el.classList.remove('hl'); });
    $$('#view-overview .has-hl').forEach(function (el) { el.classList.remove('has-hl'); });
  }
  function showTip(el) {
    if (el === tipOn) { return; }
    hideTip();
    var key = el.getAttribute('data-tk'), d = TIPS[key], card = el.closest('.chart-card');
    tipOn = el;
    if (card) {
      card.classList.add('has-hl');
      $$('[data-tk]', card).forEach(function (m) { if (m.getAttribute('data-tk') === key) { m.classList.add('hl'); } });
    }
    if (!d || !tipEl) { return; }
    tipEl.textContent = '';
    [['b', d.t, ''], ['span', d.d, ''], ['span', d.n, 'tip-n'], ['span', d.h, 'tip-h']].forEach(function (r) {
      if (!r[1]) { return; }
      var n = document.createElement(r[0]);
      if (r[2]) { n.className = r[2]; }
      n.textContent = r[1];
      tipEl.appendChild(n);
    });
    tipEl.hidden = false;
  }
  function placeTip(x, y, above) {
    if (!tipEl || tipEl.hidden) { return; }
    var w = tipEl.offsetWidth, h = tipEl.offsetHeight, vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    var left = above ? x - w / 2 : x + 14, top = above ? y - h - 10 : y + 18;
    if (left + w + 8 > vw) { left = above ? vw - w - 8 : x - w - 14; }
    if (top + h + 8 > vh) { top = y - h - (above ? 10 : 14); }
    tipEl.style.left = Math.max(8, Math.round(left)) + 'px';
    tipEl.style.top = Math.max(8, Math.round(top)) + 'px';
  }
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch') { return; }
    var el = e.target.closest ? e.target.closest('#view-overview [data-tk]') : null;
    if (!el) { return; }
    showTip(el);
    placeTip(e.clientX, e.clientY, false);
  });
  document.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'touch' && tipOn) { placeTip(e.clientX, e.clientY, false); }
  });
  document.addEventListener('pointerout', function (e) {
    var el = e.target.closest ? e.target.closest('[data-tk]') : null;
    if (!el) { return; }
    var to = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-tk]') : null;
    if (to !== el) { hideTip(); }
  });
  document.addEventListener('focusin', function (e) {
    var el = e.target.closest ? e.target.closest('#view-overview [data-tk]') : null, keyboard = true;
    if (!el) { return; }
    try { keyboard = el.matches(':focus-visible'); } catch (err) { /* older browsers: treat as keyboard */ }
    if (!keyboard) { return; }
    showTip(el);
    var r = el.getBoundingClientRect();
    placeTip(r.left + r.width / 2, r.top, true);
  });
  document.addEventListener('focusout', function (e) {
    if (e.target.closest && e.target.closest('[data-tk]')) { hideTip(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { hideTip(); } });
  window.addEventListener('scroll', hideTip, { passive: true });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') { return; }
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('role') === 'button' && t.hasAttribute('data-act')) {
      e.preventDefault();
      t.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  });
  if (window.ResizeObserver) {
    var lastW = 0, home = $('#view-overview');
    new ResizeObserver(function () {
      if (home.hidden) { return; }
      var w = Math.floor(home.clientWidth);
      if (w !== lastW) { lastW = w; drawCharts(); }
    }).observe(home);
  }

  document.addEventListener('input', function (e) {
    var el = e.target, b = el.getAttribute ? el.getAttribute('data-bind') : null;
    if (!b) { return; }
    var id = el.getAttribute('data-id');
    if (b === 'cmark' || b === 'cnote') {
      $$('[data-bind="' + b + '"][data-id="' + id + '"]').forEach(function (o) { if (o !== el) { o.value = el.value; } });
    }
    if (b === 'q') { UI.f.q = el.value; renderCourses(); }
    else if (b === 'sq') { UI.sf.q = el.value; renderStudy(); }
    else if (b === 'stext') { sDraft(id).t = el.value; }
    else if (b === 'mlq') { UI.mf.q = el.value; renderAiml(); }
    else if (b === 'mltext') { mDraft(id).t = el.value; }
    else if (b === 'cmark') { var m = markVal(el.value); if (m !== undefined) { editState({ courses: oneKey(id, { m: m }) }, 700); } }
    else if (b === 'cnote') { editState({ courses: oneKey(id, { n: el.value }) }, 700); }
    else if (b === 'amark') { var am = markVal(el.value); if (am !== undefined) { aField(id, { mark: am }, 700); renderASummary(); } }
    else if (b.indexOf('f-') === 0) { UI.form[b.slice(2)] = el.value; }
    else if (b.indexOf('r-') === 0) { UI.rform[b.slice(2)] = el.value; }
  });
  document.addEventListener('change', function (e) {
    var el = e.target, b = el.getAttribute ? el.getAttribute('data-bind') : null;
    if (!b) { return; }
    var id = el.getAttribute('data-id');
    if (b === 'astatus') { aField(id, { status: el.value }, 0); render(); }
    else if (b === 'amark') {
      if (el.value !== '' && A[id] && A[id].status !== 'marked') {
        aField(id, { status: 'marked' }, 0);
        var sel = el.closest('.arow') ? $('select', el.closest('.arow')) : null;
        if (sel) { sel.value = 'marked'; sel.setAttribute('data-s', 'marked'); }
        aGroupRefresh(el, A[id].course || '');
      }
      renderASummary();
    }
    else if (b === 'kdate') { editState({ certs: oneKey(id, { d: el.value }) }); }
    else if (b === 'skind') { sDraft(id).k = el.value === 'p' ? 'p' : 's'; }
    else if (b === 'mlkind') { mDraft(id).k = el.value === 'b' ? 'b' : 's'; }
    else if (b.indexOf('f-') === 0) { UI.form[b.slice(2)] = el.value; }
    else if (b.indexOf('r-') === 0) { UI.rform[b.slice(2)] = el.value; }
  });
  $('#tablist').addEventListener('keydown', function (e) {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].indexOf(e.key) < 0) { return; }
    var tabs = $$('.tab'), i = tabs.indexOf(document.activeElement);
    if (i < 0) { return; }
    var fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    var n = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (fwd ? 1 : -1) + tabs.length) % tabs.length;
    tabs[n].focus();
    if (!drawerOpen()) { go(tabs[n].getAttribute('data-tab')); }   // in the phone menu the arrows only move focus; Enter or Space then opens the section
    e.preventDefault();
  });
  window.addEventListener('hashchange', function () { if (hashTab() !== UI.tab) { route(); } });

  /* The Markdown export copies the page's DOM, so hand it every row of the open list with the viewer's own choices. */
  window.addEventListener('claude:export', function (e) {
    try {
      var d = e.detail;
      if (!d || typeof d.setRows !== 'function') { return; }
      if (UI.tab === 'courses') {
        d.setRows('#courseList', COURSES.map(function (c) {
          var x = cget(c.code), t = D.tools[c.code];
          return { Code: c.code, Course: c.name, Part: String(c.part), Category: c.cat, Status: label(CS, cst(c.code)), 'Mark %': x.m == null ? '' : String(x.m), Tools: t ? t.t : '', Notes: x.n || '' };
        }));
      } else if (UI.tab === 'assessments') {
        d.setRows('#assessList', aList().sort(aSort).map(function (a) {
          return { Opened: a.open ? fmtShort(a.open) : '', Due: a.due ? fmtShort(a.due) : '', Course: a.course, Type: typeLabel(a.type), Title: a.title || '', Details: a.det || '', 'Weight %': a.weight == null ? '' : String(a.weight), Status: label(AS, a.status), 'Mark %': a.mark == null ? '' : String(a.mark) };
        }));
      } else if (UI.tab === 'results') {
        d.setRows('#resultList', rList().map(function (r) {
          return { Code: r.c.code, Course: r.c.name, Part: String(r.c.part), Symbol: r.sym, Meaning: symRow(r.sym)[2], Remark: r.rem };
        }));
      } else if (UI.tab === 'study') {
        var srows = [];
        COURSES.filter(sMatch).forEach(function (c) {
          topicsOf(c.code).forEach(function (x) {
            srows.push({ Code: c.code, Module: c.name, Part: String(c.part), Type: x.k === 'p' ? 'Practice' : 'Study', Topic: x.t, Status: label(TS[x.k], tState(x.id)) });
          });
        });
        d.setRows('#studyList', srows);
      } else if (UI.tab === 'aiml') {
        var mrows = [];
        MLORDER.forEach(function (id) {
          var x = MLSTEPS[id], s = x.step;
          if (s.rest || !mlMatch(s)) { return; }
          mItems(id).forEach(function (it) {
            mrows.push({ Stage: (x.part.kicker ? x.part.kicker + ' ' : '') + x.part.title, Step: s.code + ' ' + s.name, Type: it.k === 'b' ? (s.gb || 'To do') : (s.gs || 'Learn'), Item: it.t, Status: label(TA[it.k], mState(it.id)) });
          });
        });
        d.setRows('#mlList', mrows);
      } else if (UI.tab === 'certifications') {
        d.setRows('#certList', CERTS.map(function (c) {
          return { Certification: c.name, Provider: c.provider, Type: c.kind === 'Course' ? 'Course' : 'Exam', Level: c.level, Course: c.course || 'Any', Cost: c.cost, Start: c.start === 'Yes' ? 'Start now' : c.start, Status: label(ksFor(c), kst(c.id)), Link: c.url || '', 'Target date': kget(c.id).d || '' };
        }));
      }
    } catch (err) { /* export is optional */ }
  });

  /* ---------- start ---------- */
  var hot = window.claude && window.claude.hot;
  if (hot && typeof hot.snapshot === 'function') {
    hot.snapshot(function () { return { f: UI.f, cf: UI.cf, af: UI.af, sf: UI.sf, mf: UI.mf, form: UI.form, rform: UI.rform, fopen: UI.fopen, open: UI.open, adet: UI.adet, aopen: UI.aopen, sopen: UI.sopen, sadd: UI.sadd, mopen: UI.mopen, madd: UI.madd }; });
  }
  function start(d) {
    if (isObj(d)) {
      ['f', 'cf', 'af', 'sf', 'mf', 'form', 'rform', 'fopen'].forEach(function (k) { if (isObj(d[k])) { UI[k] = Object.assign({}, UI[k], d[k]); } });
      UI.fopen = { a: UI.fopen.a === true, r: UI.fopen.r === true };
      if (Array.isArray(d.open)) { UI.open = d.open.filter(function (c) { return BY[c]; }); }
      if (Array.isArray(d.sopen)) { UI.sopen = d.sopen.filter(function (c, i, a) { return BY[c] && a.indexOf(c) === i; }); }
      if (isObj(d.sadd)) {
        Object.keys(d.sadd).forEach(function (c) {
          var x = d.sadd[c];
          if (BY[c] && isObj(x)) { UI.sadd[c] = { t: typeof x.t === 'string' ? x.t.slice(0, TOPIC_MAX) : '', k: x.k === 'p' ? 'p' : 's' }; }
        });
      }
      if (Array.isArray(d.mopen)) { UI.mopen = d.mopen.filter(function (c, i, a) { return MLSTEPS[c] && !MLSTEPS[c].step.rest && a.indexOf(c) === i; }); }
      if (isObj(d.madd)) {
        Object.keys(d.madd).forEach(function (c) {
          var x = d.madd[c];
          if (MLSTEPS[c] && isObj(x)) { UI.madd[c] = { t: typeof x.t === 'string' ? x.t.slice(0, TOPIC_MAX) : '', k: x.k === 'b' ? 'b' : 's' }; }
        });
      }
      if (Array.isArray(d.aopen)) { UI.aopen = d.aopen.filter(function (x) { return typeof x === 'string'; }).slice(0, 100); }
      if (Array.isArray(d.adet)) { UI.adet = d.adet.filter(function (x) { return typeof x === 'string'; }).slice(0, 200); }
    }
    if (['all', '1', '2', '3', '4'].indexOf(UI.sf.part) < 0) { UI.sf.part = 'all'; }
    if (['all', 'todo', 'doing', 'done'].indexOf(UI.sf.status) < 0) { UI.sf.status = 'all'; }
    UI.sf.q = typeof UI.sf.q === 'string' ? UI.sf.q.slice(0, 80) : '';
    if (['all', 'todo', 'doing', 'done'].indexOf(UI.mf.status) < 0) { UI.mf.status = 'all'; }
    UI.mf.q = typeof UI.mf.q === 'string' ? UI.mf.q.slice(0, 80) : '';
    if (UI.cf.start === 'After PCEP') { UI.cf.start = 'later'; }
    if (['all', 'Yes', 'later'].indexOf(UI.cf.start) < 0) { UI.cf.start = 'all'; }
    if (UI.cf.grp !== 'all' && GRPS.indexOf(UI.cf.grp) < 0) { UI.cf.grp = 'all'; }
    if (UI.cf.level !== 'all' && LEVELS.indexOf(UI.cf.level) < 0) { UI.cf.level = 'all'; }
    buildSelects();
    buildLevels();
    buildGroups();
    buildCats();
    fillForm();
    fillRForm();
    $('#q').value = UI.f.q || '';
    $('#sq').value = UI.sf.q || '';
    $('#mlq').value = UI.mf.q || '';
    setSync('loading');
    initShell();
    route(true);
    connect();
  }
  if (hot && typeof hot.ready === 'function') { hot.ready(start); } else { start((hot && hot.data) || {}); }
})();
