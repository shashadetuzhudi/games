/* 叙事引擎。不依赖 DOM 之外的库。 */
/* ==================== 引擎 ==================== */
(function () {
  'use strict';

  var DATA = window.LSM_DATA || {};
  if (!DATA.nodes) { console.error('LSM_DATA 未加载'); return; }

  var SAVE_KEY = 'lsm.v1.save';
  var UNLOCK_KEY = 'lsm.v1.unlocked';

  var STAT_KEYS = Object.keys(DATA.stats);
  var CHAPTERS = {};
  DATA.chapters.forEach(function (c) { CHAPTERS[c.n] = c; });

  var NODE_LIST = Object.keys(DATA.nodes).sort(function (a, b) {
    return DATA.nodes[a].order - DATA.nodes[b].order;
  });
  var TOTAL = NODE_LIST.length;

  var CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  var state = null;

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------- 存档 ---------------- */

  function storeGet(k, fb) {
    try {
      var raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : fb;
    } catch (e) { return fb; }
  }
  function storeSet(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
  }

  function save() { if (state) storeSet(SAVE_KEY, state); }
  function loadSave() { return storeGet(SAVE_KEY, null); }
  function clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  }

  function unlocked() { return storeGet(UNLOCK_KEY, []); }
  function unlock(id) {
    var a = unlocked();
    if (a.indexOf(id) < 0) { a.push(id); storeSet(UNLOCK_KEY, a); }
    renderHome();
  }

  /* ---------------- 状态 ---------------- */

  function newState() {
    var st = { stats: {}, flags: {}, history: [], chapter: 0, nodeId: null,
               cursor: 0, ocursor: 0, phase: 'beat', showChapter: false,
               deltas: [], last: null, endingId: null, v: 1 };
    STAT_KEYS.forEach(function (k) { st.stats[k] = DATA.stats[k].initial; });
    return st;
  }

  /* ---------------- 条件 ---------------- */

  function condOK(cond) {
    if (!cond) return true;
    if (cond.all) return cond.all.every(condOK);
    var v = state.stats[cond.stat] || 0;
    switch (cond.op) {
      case '>=': return v >= cond.value;
      case '<=': return v <= cond.value;
      case '>': return v > cond.value;
      case '<': return v < cond.value;
      case '==': return v === cond.value;
      default: return true;
    }
  }

  /* 决策层级属于节点，不属于单个选项。
     节点上写了 tier 就用它；老数据若只标在选项上，取第一条作兜底。 */
  function nodeTier(node) {
    if (node.tier === 'fate' || node.tier === 'pivot') return node.tier;
    for (var i = 0; i < node.choices.length; i++) {
      var t = node.choices[i].tier;
      if (t === 'fate' || t === 'pivot') return t;
    }
    return '';
  }

  function edgeOf(entry) {
    var node = DATA.nodes[entry.node];
    var choice = null;
    for (var i = 0; i < node.choices.length; i++) {
      if (node.choices[i].key === entry.key) { choice = node.choices[i]; break; }
    }
    return choice ? choice.next[entry.ei] : null;
  }

  /* ---------------- 渲染骨架 ---------------- */

  function showScreen(name) {
    $$('.screen').forEach(function (s) { s.classList.remove('is-active'); });
    var el = document.getElementById('screen-' + name);
    if (el) el.classList.add('is-active');
    window.scrollTo(0, 0);
  }

  function render(html, opts) {
    opts = opts || {};
    var page = $('#page');
    page.className = 'page' + (opts.cls ? ' ' + opts.cls : '');
    page.innerHTML = html;
    void page.offsetWidth;
    page.classList.add('in');
    window.scrollTo(0, 0);
    $('#hint').classList.toggle('hidden', !!opts.noHint);
    $('#stage').classList.toggle('static', !!opts.noHint);
    renderStatBar();
    updateProgress();
  }

  function updateProgress() {
    if (!state) return;
    var node = DATA.nodes[state.nodeId];
    if (!node) return;
    var pct = state.phase === 'ending' ? 100 : Math.round(((node.order - 1) / TOTAL) * 100);
    $('#pbar-fill').style.width = pct + '%';
    var c = CHAPTERS[node.chapter];
    $('#chapter-label').textContent = '第' + (CN[c.n] || c.n) + '章 · ' + c.title;
  }

  function renderStatBar() {
    if (!state) return;
    var bar = $('#statbar');
    bar.innerHTML = STAT_KEYS.map(function (k) {
      var s = DATA.stats[k];
      var v = state.stats[k];
      var danger = (k === 'rift' && v >= 6) ? ' danger' : '';
      return '<div class="stat' + danger + '" data-k="' + k + '">' +
        '<div class="stat-top"><span class="stat-name">' + esc(s.name) + '</span>' +
        '<span class="stat-val">' + v + '</span></div>' +
        '<div class="stat-bar"><i style="width:' + (v * 10) + '%"></i></div></div>';
    }).join('');
  }

  /* ---------------- 页 ---------------- */

  function parasHTML(list, lead) {
    return list.map(function (p, i) {
      var cls = 'para' + (lead && i === 0 ? ' lead' : '');
      return '<p class="' + cls + '">' + esc(p) + '</p>';
    }).join('');
  }

  function renderChapterPage() {
    var node = DATA.nodes[state.nodeId];
    var c = CHAPTERS[node.chapter];
    render(
      '<div class="chapter">' +
        '<div class="ch-num-ghost">' + (CN[c.n] || c.n) + '</div>' +
        '<div class="ch-no">第' + (CN[c.n] || c.n) + '章</div>' +
        '<h1 class="ch-title">' + esc(c.title) + '</h1>' +
        '<div class="ch-meta">' + esc(c.year) + ' · ' + esc(c.place) + '</div>' +
        '<div class="ch-rule"></div>' +
        '<div class="ch-epigraph">「' + esc(c.epigraph) + '」</div>' +
      '</div>',
      { cls: 'is-chapter' }
    );
  }

  function renderBeat() {
    var node = DATA.nodes[state.nodeId];
    render(parasHTML(node.beats[state.cursor], state.cursor === 0));
  }

  function renderChoice() {
    var node = DATA.nodes[state.nodeId];
    var t = nodeTier(node);
    var tag = t === 'fate' ? '命途' : (t === 'pivot' ? '抉择' : '');
    var html = (tag ? '<div class="tier tier-' + t + '">' + tag + '</div>' : '') +
      '<p class="prompt">' + esc(node.prompt) + '</p><div class="choices">';
    node.choices.forEach(function (c, i) {
      html += '<button class="choice" data-i="' + i + '">' +
        '<span class="choice-key">' + esc(c.key) + '</span>' +
        '<span>' + esc(c.text) + '</span></button>';
    });
    html += '</div>';
    render(html, { noHint: true, cls: 'is-choice' });

    $$('.choice').forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        choose(parseInt(btn.getAttribute('data-i'), 10));
      });
    });
    state.phase = 'choice';
    save();
  }

  function renderOutcome() {
    var entry = state.last;
    var edge = edgeOf(entry);
    var list = edge.outcome;
    var last = state.ocursor >= list.length - 1;

    var html = '';
    if (state.ocursor === 0 && state.deltas.length) {
      html += '<div class="deltas">' + state.deltas.map(function (d) {
        var nm = DATA.stats[d.key] ? DATA.stats[d.key].name : d.key;
        return '<span class="delta ' + (d.d > 0 ? 'up' : 'down') + '">' +
          nm + (d.d > 0 ? ' +' : ' ') + d.d + '</span>';
      }).join('') + '</div>';
    }
    html += parasHTML(list[state.ocursor], false);
    if (last && edge.brief) {
      html += '<div class="brief">' + esc(edge.brief) + '</div>';
    }
    render(html, { noHint: !last });
    state.phase = 'outcome';
    save();
  }

  /* ---------------- 推进 ---------------- */

  function enterNode(id) {
    if (id === 'END') { finish('END'); return; }
    if (DATA.endings[id]) { finish(id); return; }
    var node = DATA.nodes[id];
    if (!node) { finish('E11'); return; }

    state.nodeId = id;
    state.cursor = 0;
    state.ocursor = 0;
    state.phase = 'beat';
    if (node.chapter !== state.chapter) {
      state.chapter = node.chapter;
      state.showChapter = true;
    } else {
      state.showChapter = false;
    }
    showScreen('read');
    if (state.showChapter) renderChapterPage(); else renderBeat();
    save();
  }

  function advance() {
    if (!state || state.phase === 'ending') return;
    if (state.showChapter) {
      state.showChapter = false;
      renderBeat();
      return;
    }
    if (state.phase === 'choice') return;

    if (state.phase === 'outcome') {
      var edge = edgeOf(state.last);
      state.ocursor++;
      if (state.ocursor < edge.outcome.length) { renderOutcome(); return; }
      var to = edge.to;
      state.last = null;
      state.ocursor = 0;
      enterNode(to);
      return;
    }

    var node = DATA.nodes[state.nodeId];
    state.cursor++;
    if (state.cursor < node.beats.length) {
      renderBeat();
    } else {
      renderChoice();
    }
  }

  function choose(i) {
    if (!state || state.phase !== 'choice') return;
    var node = DATA.nodes[state.nodeId];
    var c = node.choices[i];
    if (!c) return;

    var ei = 0;
    for (var j = 0; j < c.next.length; j++) {
      if (condOK(c.next[j].cond)) { ei = j; break; }
      ei = j;
    }

    var deltas = [];
    Object.keys(c.effects || {}).forEach(function (k) {
      var before = state.stats[k] || 0;
      var after = clamp(before + c.effects[k], 0, 10);
      if (after !== before) deltas.push({ key: k, d: after - before });
      state.stats[k] = after;
    });
    Object.keys(c.flags || {}).forEach(function (k) {
      if (c.flags[k]) state.flags[k] = true;
    });

    state.last = { node: node.id, key: c.key, ei: ei };
    state.ocursor = 0;
    state.deltas = deltas;
    state.history.push({ node: node.id, key: c.key, ei: ei, deltas: deltas.slice() });

    renderOutcome();
  }

  /* ---------------- 结局 ---------------- */

  function resolveEnding() {
    var s = state.stats, f = state.flags;
    if (s.heart <= 3) return 'E03';
    if (s.heart >= 7 && f.jian) return 'E01';
    return 'E02';
  }

  function finish(id) {
    if (id === 'END') id = resolveEnding();
    var e = DATA.endings[id];
    if (!e) e = DATA.endings.E02;

    state.endingId = id;
    state.phase = 'ending';
    clearSave();
    unlock(id);

    var statsHTML = STAT_KEYS.map(function (k) {
      var s = DATA.stats[k], v = state.stats[k];
      var danger = (k === 'rift' && v >= 6) ? ' danger' : '';
      return '<div class="fs' + danger + '">' +
        '<div class="fs-top"><span class="fs-name">' + esc(s.name) + '</span>' +
        '<span class="fs-val">' + v + '</span></div>' +
        '<div class="fs-bar"><i style="width:' + (v * 10) + '%"></i></div></div>';
    }).join('');

    var flagKeys = Object.keys(state.flags).filter(function (k) { return state.flags[k]; });
    var flagsHTML = flagKeys.length
      ? '<div class="d-flags" style="margin-top:22px">' + flagKeys.map(function (k) {
          return '<span class="d-flag">' + esc(DATA.meta.flagLabels[k] || k) + '</span>';
        }).join('') + '</div>'
      : '';

    var pivots = state.history.filter(function (h) {
      return nodeTier(DATA.nodes[h.node]) !== '';
    }).map(function (h) {
      var node = DATA.nodes[h.node];
      var c = node.choices.filter(function (x) { return x.key === h.key; })[0];
      return '<div class="pivot"><b>' + esc(node.title) + '</b>　' + esc(c.text) +
        '<span>' + esc(edgeOf(h).brief || '') + '</span></div>';
    }).join('');

    var html =
      '<div class="end-rank rank-' + esc(e.rank) + '">' + esc(e.rank) + '</div>' +
      '<div class="end-kind">' + esc(e.kind) + '</div>' +
      '<h1 class="end-title">' + esc(e.title) + '</h1>' +
      '<div class="end-rule"></div>' +
      '<div class="end-text">' + parasHTML(e.text, false) + '</div>' +
      '<div class="end-epitaph">「' + esc(e.epitaph) + '」</div>' +
      '<div class="end-panel">' +
        '<h3>这一局，你留下了什么</h3>' +
        '<div class="final-stats">' + statsHTML + '</div>' +
        flagsHTML +
        (pivots ? '<div class="pivots"><h3 style="margin:26px 0 12px">转折</h3>' + pivots + '</div>' : '') +
      '</div>' +
      '<div class="end-actions">' +
        '<button class="btn primary" id="btn-again">再走一局</button>' +
        '<button class="btn" id="btn-gal">结局图鉴</button>' +
      '</div>';

    $('#end-wrap').innerHTML = html;
    showScreen('end');
    $('#btn-again').addEventListener('click', startNew);
    $('#btn-gal').addEventListener('click', function () { showScreen('gallery'); renderGallery(); });
  }

  /* ---------------- 首页 / 图鉴 ---------------- */

  function renderHome() {
    var un = unlocked();
    var total = Object.keys(DATA.endings).length;
    $('#hero-foot').textContent = un.length
      ? '已解锁 ' + un.length + ' / ' + total + ' 种结局'
      : '历史推演 · 主干依史，分支虚构';
    var sv = loadSave();
    $('#btn-continue').hidden = !sv;
  }

  function renderGallery() {
    var un = unlocked();
    var ids = Object.keys(DATA.endings);
    $('#gal-counter').textContent = '结局图鉴 ' + un.length + ' / ' + ids.length;
    $('#gal-sub').textContent = un.length >= ids.length
      ? '全部结局已解锁。'
      : '已解锁 ' + un.length + ' 种。每种结局都对应一条真实可达的路。';

    $('#gal-grid').innerHTML = ids.map(function (id) {
      var e = DATA.endings[id];
      var got = un.indexOf(id) >= 0;
      if (!got) {
        return '<div class="card locked">' +
          '<div class="card-rank">?</div>' +
          '<div class="card-body"><div class="card-title">未解锁</div>' +
          '<div class="card-desc">' + esc(e.hint || '还没有走到这里。') + '</div></div></div>';
      }
      return '<div class="card rank-' + esc(e.rank) + '">' +
        '<div class="card-rank">' + esc(e.rank) + '</div>' +
        '<div class="card-body"><div class="card-title">' + esc(e.title) + '</div>' +
        '<div class="card-desc">' + esc(e.epitaph) + '</div></div></div>';
    }).join('');
  }

  /* ---------------- 抽屉 ---------------- */

  function renderDrawer() {
    if (!state) return;
    var html = STAT_KEYS.map(function (k) {
      var s = DATA.stats[k], v = state.stats[k];
      var danger = (k === 'rift' && v >= 6) ? ' danger' : '';
      return '<div class="d-stat' + danger + '">' +
        '<div class="stat-top"><span class="stat-name">' + esc(s.name) + '</span>' +
        '<span class="stat-val">' + v + ' / 10</span></div>' +
        '<div class="stat-bar"><i style="width:' + (v * 10) + '%"></i></div>' +
        '<div style="font-size:11.5px;color:var(--muted);margin-top:6px;line-height:1.7">' +
          esc(s.desc) + '</div></div>';
    }).join('');

    var fk = Object.keys(state.flags).filter(function (k) { return state.flags[k]; });
    html += fk.length
      ? '<div class="d-flags">' + fk.map(function (k) {
          return '<span class="d-flag">' + esc(DATA.meta.flagLabels[k] || k) + '</span>';
        }).join('') + '</div>'
      : '<div class="d-empty" style="margin-top:14px">还没有留下任何印记。</div>';

    $('#drawer-body').innerHTML = html;
  }

  function toggleDrawer(force, raw) {
    var d = $('#drawer'), m = $('#drawer-mask');
    var open = typeof force === 'boolean' ? force : !d.classList.contains('open');
    d.classList.toggle('open', open);
    m.classList.toggle('open', open);
    if (open && !raw) {
      if (state) renderDrawer();
      else $('#drawer-body').innerHTML = '<div class="d-empty">先开始一局。</div>';
    }
  }

  function showRules() {
    $('#drawer-body').innerHTML =
      '<h2 style="margin-bottom:18px">规则</h2>' +
      '<div style="font-family:var(--serif);font-size:13.5px;line-height:2.1;color:var(--ink2)">' +
      '<p style="margin:0 0 14px">六章，十六个抉择，十二种结局。</p>' +
      '<p style="margin:0 0 14px">六项属性决定你能走多远：<b style="color:var(--gold2);font-weight:400">威望、军功、人心、谋略、父宠、嫌隙</b>。条在顶上，每次选择后即时变化。</p>' +
      '<p style="margin:0 0 14px">「嫌隙」是危险值——越高，离刀兵越近。</p>' +
      '<p style="margin:0 0 14px">标<b style="color:var(--red2);font-weight:400">「命途」</b>的抉择会把故事引向不同的结局；标<b style="color:var(--gold2);font-weight:400">「抉择」</b>的改变局势。</p>' +
      '<p style="margin:0 0 14px">有些结局在第三章就结束了。走错一步，就没有玄武门。</p>' +
      '<p style="margin:0;color:var(--muted);font-size:12px">历史推演，不是历史教科书。主干依史，分支虚构。</p>' +
      '</div>';
    toggleDrawer(true, true);
  }

  /* ---------------- 启动 ---------------- */

  function startNew() {
    state = newState();
    enterNode(DATA.meta.start);
  }

  function resume(sv) {
    state = sv;
    if (!state.stats) state = newState();
    if (!state.nodeId) { startNew(); return; }
    showScreen('read');
    if (state.phase === 'ending' && state.endingId) { finish(state.endingId); return; }
    if (state.showChapter) renderChapterPage();
    else if (state.phase === 'choice') renderChoice();
    else if (state.phase === 'outcome' && state.last) renderOutcome();
    else renderBeat();
  }

  function boot() {
    $('#btn-start').addEventListener('click', function () {
      clearSave();
      startNew();
    });
    $('#btn-continue').addEventListener('click', function () {
      var sv = loadSave();
      if (sv) resume(sv);
      else startNew();
    });
    $('#btn-gallery').addEventListener('click', function () { showScreen('gallery'); renderGallery(); });
    $('#btn-rules').addEventListener('click', showRules);

    $('#btn-home').addEventListener('click', function () { save(); showScreen('home'); renderHome(); });
    $('#btn-home2').addEventListener('click', function () { showScreen('home'); renderHome(); });
    $('#btn-home3').addEventListener('click', function () { showScreen('home'); renderHome(); });
    $('#btn-gallery2').addEventListener('click', function () { showScreen('gallery'); renderGallery(); });
    $('#btn-gallery-back').addEventListener('click', function () { showScreen('home'); renderHome(); });

    $('#btn-drawer').addEventListener('click', function () { toggleDrawer(); });
    $('#drawer-mask').addEventListener('click', function () { toggleDrawer(false); });

    var stage = $('#stage');

    /* 触摸：滚动时不误翻页，一次触摸只推进一次 */
    var touch = { x: 0, y: 0, t: 0, moved: false, active: false };
    var suppressClickUntil = 0;

    stage.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { touch.active = false; return; }
      var p = e.touches[0];
      touch.x = p.clientX; touch.y = p.clientY;
      touch.t = Date.now(); touch.moved = false; touch.active = true;
    }, { passive: true });

    stage.addEventListener('touchmove', function (e) {
      if (!touch.active || e.touches.length !== 1) return;
      var p = e.touches[0];
      if (Math.abs(p.clientX - touch.x) > 8 || Math.abs(p.clientY - touch.y) > 8) touch.moved = true;
    }, { passive: true });

    stage.addEventListener('touchend', function (e) {
      if (!touch.active) return;
      touch.active = false;
      if (touch.moved) return;
      if (Date.now() - touch.t > 700) return;
      if (e.target.closest && e.target.closest('.choice')) return;
      if (!state || state.phase === 'choice' || state.phase === 'ending') return;
      suppressClickUntil = Date.now() + 450;
      advance();
    });

    stage.addEventListener('click', function (e) {
      if (Date.now() < suppressClickUntil) return;
      if (e.target.closest('.choice')) return;
      if (!state || state.phase === 'choice' || state.phase === 'ending') return;
      advance();
    });
    $('#hint').addEventListener('click', function (e) { e.stopPropagation(); advance(); });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if ($('#drawer').classList.contains('open')) { toggleDrawer(false); return; }
        if ($('#screen-read').classList.contains('is-active')) { save(); showScreen('home'); renderHome(); }
        return;
      }
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
        if ($('#screen-read').classList.contains('is-active')) {
          e.preventDefault();
          if (state && state.phase !== 'choice') advance();
        }
        return;
      }
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= 4 && state && state.phase === 'choice') {
        choose(n - 1);
      }
    });

    renderHome();

    var hash = (location.hash || '').replace('#', '');
    var sv = loadSave();
    if (hash === 'gallery') { showScreen('gallery'); renderGallery(); }
    else if (sv) { renderHome(); }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* 调试入口：仅在 URL 带 ?dev=1 时挂出，正常游玩不触发 */
  try {
    if (typeof location !== 'undefined' && /[?&]dev=1/.test(location.search || '')) {
      window.__LSM = {
        start: startNew,
        choose: choose,
        advance: advance,
        snap: function () { return state; },
        unlocked: unlocked,
        renderGallery: renderGallery,
        DATA: DATA
      };
    }
  } catch (e) {}
})();
