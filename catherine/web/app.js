/* ============================================================
   叶卡捷琳娜：加冕之前 · 第三版
   翻页式叙事引擎 + 回顾 + 解锁
   依赖：../data/story.js / ../data/stats.js
   ============================================================ */

(function () {
  'use strict';

  var D = window.CTG_DATA;
  var S = window.CTG_STATS || null;
  if (!D) {
    document.body.innerHTML = '<p style="padding:40px;color:#ccc">数据未加载：请确认 data/story.js 存在。</p>';
    return;
  }

  var KEY_SAVE = 'ctg3.save.v1';
  var KEY_SEEN_NODES = 'ctg3.seen.nodes.v1';
  var KEY_SEEN_EDGES = 'ctg3.seen.edges.v1';
  var KEY_UNLOCKED = 'ctg3.unlocked.v1';
  var KEY_END_PARENT = 'ctg3.endparent.v1';

  var STAT_KEYS = Object.keys(D.stats);
  var CHAPTERS = {};
  D.chapters.forEach(function (c) { CHAPTERS[c.n] = c; });
  var CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  var state = null;
  var lastAdvance = 0;
  var replaying = false;

  // ------------------------------------------------------------ 工具

  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function chapterName(n) { return '第' + (CN[n] || n) + '章'; }

  var MEM = {};

  function storeGet(key, fb) {
    try {
      var raw = localStorage.getItem(key);
      if (raw !== null) return JSON.parse(raw);
    } catch (e) { /* 退回内存 */ }
    return (key in MEM) ? MEM[key] : fb;
  }

  function storeSet(key, val) {
    MEM[key] = val;
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* noop */ }
  }

  // ------------------------------------------------------------ 状态

  function newState() {
    var st = {};
    STAT_KEYS.forEach(function (k) { st[k] = D.stats[k].initial; });
    return {
      nodeId: D.meta.start,
      chapter: 0,
      phase: 'chapter',
      cursor: 0,
      ocursor: 0,
      endingId: null,
      stats: st,
      flags: {},
      history: [],
      visited: []
    };
  }

  function save() {
    if (state) storeSet(KEY_SAVE, state);
  }

  function loadSave() {
    var raw = storeGet(KEY_SAVE, null);
    if (!raw || !raw.nodeId || !D.nodes[raw.nodeId]) return null;
    return raw;
  }

  function clearSave() {
    delete MEM[KEY_SAVE];
    try { localStorage.removeItem(KEY_SAVE); } catch (e) { /* noop */ }
  }

  function seenNodes() { return storeGet(KEY_SEEN_NODES, []); }
  function markNode(id) {
    var a = seenNodes();
    if (a.indexOf(id) === -1) { a.push(id); storeSet(KEY_SEEN_NODES, a); }
  }
  function seenEdges() { return storeGet(KEY_SEEN_EDGES, []); }
  function markEdge(f, t) {
    var a = seenEdges();
    var k = f + '>' + t;
    if (a.indexOf(k) === -1) { a.push(k); storeSet(KEY_SEEN_EDGES, a); }
  }
  function unlockedEndings() { return storeGet(KEY_UNLOCKED, []); }
  function unlockEnding(id, parent) {
    var a = unlockedEndings();
    if (a.indexOf(id) === -1) { a.push(id); storeSet(KEY_UNLOCKED, a); }
    var p = storeGet(KEY_END_PARENT, {});
    if (parent) { p[id] = parent; storeSet(KEY_END_PARENT, p); }
  }

  // ------------------------------------------------------------ 判定

  function evalCond(cond) {
    if (!cond) return true;
    if (cond.all) return cond.all.every(evalCond);
    var v = state.stats[cond.stat] || 0;
    switch (cond.op) {
      case '<=': return v <= cond.value;
      case '>=': return v >= cond.value;
      case '<': return v < cond.value;
      case '>': return v > cond.value;
      case '==': return v === cond.value;
      default: return true;
    }
  }

  function pickEdgeIndex(choice) {
    for (var i = 0; i < choice.next.length; i++) {
      if (evalCond(choice.next[i].cond)) return i;
    }
    return choice.next.length - 1;
  }

  function getChoice(nodeId, key) {
    var node = D.nodes[nodeId];
    for (var i = 0; i < node.choices.length; i++) {
      if (node.choices[i].key === key) return node.choices[i];
    }
    return null;
  }

  function lastEntry() { return state.history[state.history.length - 1]; }

  function lastEdge() {
    var e = lastEntry();
    if (!e) return null;
    var c = getChoice(e.node, e.key);
    return c ? c.next[e.ei] : null;
  }

  // ------------------------------------------------------------ 渲染框架

  function render(html, opts) {
    opts = opts || {};
    var page = $('#page');
    page.className = 'page' + (opts.cls ? ' ' + opts.cls : '');
    page.innerHTML = html;
    void page.offsetWidth;
    page.classList.add('in');
    window.scrollTo(0, 0);

    var hint = $('#hint');
    if (hint) hint.classList.toggle('is-hidden', !!opts.noHint);
    var stage = $('#stage');
    if (stage) stage.classList.toggle('is-static', !!opts.noHint);

    updateBar();
  }

  function paragraphHTML(paras, leadFirst) {
    return paras.map(function (p, idx) {
      var lead = leadFirst && idx === 0;
      var ascii = lead && !/[\u4e00-\u9fff]/.test(String(p).charAt(0));
      return '<p class="para' + (lead ? ' lead' : '') + (ascii ? ' ascii' : '') + '">' + esc(p) + '</p>';
    }).join('');
  }

  function updateBar() {
    if (!state) return;
    var label = $('#chapter-label');
    if (label) label.textContent = chapterName(state.chapter || 1);
    var fill = $('#pbar-fill');
    if (fill) {
      var pct = state.phase === 'ending' ? 100 : Math.round(((state.chapter - 1) / D.meta.chapterCount) * 100);
      fill.style.width = pct + '%';
    }
  }

  // ------------------------------------------------------------ 翻页

  function pageChapter() {
    var c = CHAPTERS[state.chapter];
    render(
      '<div class="ch-no">' + chapterName(state.chapter) + '</div>' +
      '<h1 class="ch-title">' + esc(c.title) + '</h1>' +
      '<div class="ch-meta">' + esc(c.year) + ' · ' + esc(c.place) + '</div>' +
      '<div class="ch-rule"></div>' +
      '<div class="ch-epigraph">“' + esc(c.epigraph) + '”</div>',
      { cls: 'is-chapter' }
    );
  }

  function pageBeat() {
    var node = D.nodes[state.nodeId];
    var i = state.cursor - 1;
    if (i < 0 || i >= node.beats.length) { showChoice(); return; }
    render(paragraphHTML(node.beats[i], i === 0));
  }

  function pageChoice() {
    var node = D.nodes[state.nodeId];
    var html = '<p class="prompt">' + esc(node.prompt) + '</p><div class="choices">';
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
  }

  function pageOutcome() {
    var e = lastEdge();
    if (!e) return;
    var i = state.ocursor - 1;
    if (i < 0 || i >= e.outcome.length) { finishEdge(); return; }
    render(paragraphHTML(e.outcome[i], false));
  }

  function pageEnding() {
    var e = D.endings[state.endingId];
    if (!e) return;

    var statsHTML = STAT_KEYS.map(function (k) {
      return '<div class="ending-stat"><div class="k">' + esc(D.stats[k].name) + '</div>' +
        '<div class="v">' + state.stats[k] + '</div></div>';
    }).join('');

    var html =
      '<div class="rank rank-' + esc(e.rank) + '">' + esc(e.rank) + '</div>' +
      '<h1 class="ending-title">' + esc(e.title) + '</h1>' +
      '<div class="ending-kind">' + esc(e.kind) + '</div>' +
      e.text.map(function (p) { return '<p class="para">' + esc(p) + '</p>'; }).join('') +
      '<div class="epitaph">' + esc(e.epitaph) + '</div>' +
      '<div class="ending-stats">' + statsHTML + '</div>' +
      '<div class="ending-actions">' +
        '<button class="btn primary" id="e-recap">查看这一局的回顾</button>' +
        '<button class="btn" id="e-again">再来一局</button>' +
        '<button class="btn" id="e-home">回到首页</button>' +
      '</div>';

    render(html, { noHint: true, cls: 'ending-page' });

    $('#e-recap').addEventListener('click', function () { showScreen('recap'); renderRecap(); });
    $('#e-again').addEventListener('click', function () { startNew(); });
    $('#e-home').addEventListener('click', function () { showScreen('home'); renderHome(); });
  }

  // ------------------------------------------------------------ 推进

  function enterNode(id) {
    var node = D.nodes[id];
    state.nodeId = id;
    markNode(id);
    if (state.visited.indexOf(id) === -1) state.visited.push(id);

    if (state.chapter !== node.chapter) {
      state.chapter = node.chapter;
      state.phase = 'chapter';
      state.cursor = 0;
      pageChapter();
      save();
      return;
    }

    state.phase = 'pre';
    state.cursor = 1;
    pageBeat();
    save();
  }

  function showChoice() {
    state.phase = 'choice';
    pageChoice();
    save();
  }

  function showChapterThenFirstBeat() {
    state.phase = 'pre';
    state.cursor = 1;
    pageBeat();
    save();
  }

  function advance() {
    if (!state) return;
    var now = Date.now();
    if (!replaying && now - lastAdvance < 200) return;
    lastAdvance = now;

    if (state.phase === 'chapter') {
      showChapterThenFirstBeat();
      return;
    }

    if (state.phase === 'pre') {
      var node = D.nodes[state.nodeId];
      if (state.cursor < node.beats.length) {
        state.cursor += 1;
        pageBeat();
        save();
      } else {
        showChoice();
      }
      return;
    }

    if (state.phase === 'outcome') {
      var e = lastEdge();
      if (!e) return;
      if (state.ocursor < e.outcome.length) {
        state.ocursor += 1;
        pageOutcome();
        save();
      } else {
        finishEdge();
      }
    }
  }

  function choose(index) {
    if (!state || state.phase !== 'choice') return;
    var node = D.nodes[state.nodeId];
    var c = node.choices[index];
    if (!c) return;

    var ei = pickEdgeIndex(c);

    var deltas = [];
    Object.keys(c.effects || {}).forEach(function (k) {
      var before = state.stats[k] || 0;
      var after = clamp(before + c.effects[k], 0, 10);
      if (after !== before) {
        state.stats[k] = after;
        deltas.push({ key: k, delta: after - before });
      }
    });

    var gained = [];
    Object.keys(c.flags || {}).forEach(function (k) {
      if (c.flags[k] && !state.flags[k]) {
        state.flags[k] = true;
        gained.push(k);
      }
    });

    state.history.push({
      node: node.id, key: c.key, ei: ei,
      chapter: node.chapter, title: node.title,
      deltas: deltas, flags: gained
    });

    markEdge(node.id, c.next[ei].to);

    state.phase = 'outcome';
    state.ocursor = 1;
    pageOutcome();
    save();
  }

  function finishEdge() {
    var e = lastEdge();
    if (!e) return;
    var to = e.to;
    markEdge(lastEntry().node, to);

    if (D.endings[to]) {
      unlockEnding(to, lastEntry().node);
      state.endingId = to;
      state.phase = 'ending';
      pageEnding();
      save();
      return;
    }

    enterNode(to);
  }

  // ------------------------------------------------------------ 回顾

  function renderRecap() {
    if (!state) return;

    var statsBox = $('#recap-stats');
    if (statsBox) {
      statsBox.innerHTML = STAT_KEYS.map(function (k) {
        var v = state.stats[k];
        var danger = (k === 'suspicion' && v >= 7) ? ' is-danger' : '';
        return '<div class="stat-row' + danger + '">' +
          '<span class="stat-name">' + esc(D.stats[k].name) + '</span>' +
          '<span class="stat-bar"><i style="width:' + (v * 10) + '%"></i></span>' +
          '<span class="stat-val">' + v + '</span></div>';
      }).join('');
    }

    var flagsBox = $('#recap-flags');
    if (flagsBox) {
      var keys = Object.keys(state.flags).filter(function (k) { return state.flags[k]; });
      flagsBox.innerHTML = keys.length
        ? keys.map(function (k) {
            return '<span class="flag">' + esc(D.meta.flagLabels[k] || k) + '</span>';
          }).join('')
        : '<span class="empty-note">还没有留下任何标签。</span>';
    }

    var list = $('#recap-list');
    if (list) {
      if (!state.history.length) {
        list.innerHTML = '<p class="empty-note">还没有做出任何抉择。</p>';
      } else {
        list.innerHTML = state.history.map(function (h) {
          var c = getChoice(h.node, h.key);
          var deltaHTML = (h.deltas || []).map(function (d) {
            var name = D.stats[d.key] ? D.stats[d.key].name : d.key;
            var cls = d.delta > 0 ? 'up' : 'down';
            return '<span class="delta ' + cls + '">' + (d.delta > 0 ? '+' : '') + d.delta + ' ' + esc(name) + '</span>';
          }).join('') || '<span class="delta">无变化</span>';

          var flagHTML = (h.flags || []).map(function (f) {
            return '<span class="delta">标签：' + esc(D.meta.flagLabels[f] || f) + '</span>';
          }).join('');

          return '<article class="recap-item">' +
            '<div class="recap-head">' +
              '<span class="recap-ch">' + chapterName(h.chapter) + '</span>' +
              '<span class="recap-node">' + esc(h.title) + '</span>' +
              '<span class="recap-key">' + esc(h.key) + '</span>' +
            '</div>' +
            '<div class="recap-choice">' + esc(c ? c.text : '') + '</div>' +
            '<div class="recap-brief">' + esc(c ? c.brief : '') + '</div>' +
            '<div class="deltas">' + deltaHTML + flagHTML + '</div>' +
            '</article>';
        }).join('');
      }
    }

    var sub = $('#recap-sub');
    if (sub) {
      sub.textContent = state.phase === 'ending'
        ? '本局结束'
        : chapterName(state.chapter) + ' · ' + state.history.length + ' 个抉择';
    }
  }

  // ------------------------------------------------------------ 首页

  function renderHome() {
    var unlocked = unlockedEndings();
    var seen = seenNodes();
    var foot = $('#hero-foot');
    if (foot) {
      foot.textContent = '已解锁结局 ' + unlocked.length + ' / ' + Object.keys(D.endings).length +
        ' · 已抵达 ' + seen.length + ' 个抉择点';
    }
    var cont = $('#btn-continue');
    if (cont) {
      var sv = loadSave();
      cont.hidden = !sv || sv.phase === 'ending';
    }
  }

  // ------------------------------------------------------------ 结局图鉴

  function renderEndings() {
    var grid = $('#ending-grid');
    var empty = $('#ending-empty');
    var unlocked = unlockedEndings();
    var total = Object.keys(D.endings).length;

    $('#ending-counter').textContent = '已解锁 ' + unlocked.length + ' / ' + total;

    if (!unlocked.length) {
      grid.innerHTML = '';
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;

    grid.innerHTML = unlocked.map(function (id) {
      var e = D.endings[id];
      return '<article class="e-card">' +
        '<div class="e-head">' +
          '<span class="e-rank rank-' + esc(e.rank) + '">' + esc(e.rank) + '</span>' +
          '<h3 class="e-title">' + esc(e.title) + '</h3>' +
        '</div>' +
        '<div class="e-kind">' + esc(e.kind) + '</div>' +
        e.text.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
        '<div class="e-epitaph">' + esc(e.epitaph) + '</div>' +
        '</article>';
    }).join('');

    var more = document.getElementById('ending-more');
    if (!more) {
      more = document.createElement('p');
      more.id = 'ending-more';
      more.className = 'ending-empty';
      more.style.padding = '36px 0 0';
      grid.parentNode.appendChild(more);
    }
    if (unlocked.length < total) {
      more.hidden = false;
      more.textContent = '还有 ' + (total - unlocked.length) + ' 个结局没有解锁。换一条路试试。';
    } else {
      more.hidden = true;
    }
  }

  // ------------------------------------------------------------ 图谱

  var G = { nodes: [], width: 0, height: 0, byId: {}, rendered: false, bound: false };
  var view = { x: 0, y: 0, k: 1 };

  function renderGraph() {
    var svg = $('#graph');
    var side = $('#graph-side');
    var canvas = $('#graph-canvas');
    if (!svg) return;

    var seen = seenNodes();
    var seenSet = {};
    seen.forEach(function (id) { seenSet[id] = true; });

    var nodes = Object.keys(D.nodes)
      .filter(function (id) { return seenSet[id]; })
      .map(function (id) { return D.nodes[id]; })
      .sort(function (a, b) { return a.order - b.order; });

    if (!nodes.length) {
      svg.innerHTML = '';
      if (side) side.innerHTML = '<div class="graph-empty"><p>还没有走过任何分支。</p><p>去把第一章读完，这里就会开始长出来。</p></div>';
      return;
    }

    var unlocked = unlockedEndings();
    var parents = storeGet(KEY_END_PARENT, {});
    var idx = {};
    nodes.forEach(function (n, i) { idx[n.id] = i; });

    var ROW = 88, TOP = 56, LEFT = 70;
    var NW = 214, NH = 56, EW = 186, EH = 50;

    nodes.forEach(function (n, i) {
      n.x = LEFT;
      n.y = TOP + i * ROW;
      n.w = NW;
      n.h = NH;
    });

    var ends = unlocked.filter(function (id) { return parents[id] && idx[parents[id]] !== undefined; })
      .map(function (id) { return { e: D.endings[id], parent: parents[id], id: id }; })
      .sort(function (a, b) {
        return idx[a.parent] - idx[b.parent] || a.e.rank.localeCompare(b.e.rank);
      });

    var lastY = {};
    ends.forEach(function (item) {
      var py = TOP + idx[item.parent] * ROW + NH / 2;
      var same = ends.filter(function (x) { return x.parent === item.parent; });
      var order = same.indexOf(item);
      var off = (order - (same.length - 1) / 2) * (EH + 14);
      var y = py + off - EH / 2;
      if (lastY[item.parent] !== undefined && y < lastY[item.parent] + EH + 10) y = lastY[item.parent] + EH + 10;
      lastY[item.parent] = y;
      item.x = LEFT + NW + 76;
      item.y = y;
    });

    var maxY = TOP + (nodes.length - 1) * ROW + NH + 40;
    ends.forEach(function (it) { maxY = Math.max(maxY, it.y + EH + 40); });
    G.width = LEFT + NW + 76 + EW + 80;
    G.height = maxY;

    var html = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#4a5568"/></marker></defs><g id="viewport">';

    for (var i = 0; i < nodes.length - 1; i++) {
      var a = nodes[i], b = nodes[i + 1];
      if (seenEdges().indexOf(a.id + '>' + b.id) === -1) continue;
      var cx = a.x + a.w / 2;
      var y1 = a.y + a.h, y2 = b.y;
      var dy = Math.max(22, (y2 - y1) * 0.45);
      html += '<path class="g-edge" d="M' + cx + ',' + y1 + ' C' + cx + ',' + (y1 + dy) + ' ' + cx + ',' + (y2 - dy) + ' ' + cx + ',' + y2 + '" marker-end="url(#arrow)"/>';
    }

    ends.forEach(function (it) {
      var p = null;
      for (var k = 0; k < nodes.length; k++) if (nodes[k].id === it.parent) p = nodes[k];
      if (!p) return;
      var x1 = p.x + p.w, yy1 = p.y + p.h / 2;
      var x2 = it.x, yy2 = it.y + EH / 2;
      var dx = Math.max(40, (x2 - x1) * 0.5);
      html += '<path class="g-edge hot" d="M' + x1 + ',' + yy1 + ' C' + (x1 + dx) + ',' + yy1 + ' ' + (x2 - dx) + ',' + yy2 + ' ' + x2 + ',' + yy2 + '" marker-end="url(#arrow)"/>';
    });

    nodes.forEach(function (n) {
      html += '<g class="g-node" data-id="' + esc(n.id) + '" transform="translate(' + n.x + ',' + n.y + ')">' +
        '<rect width="' + NW + '" height="' + NH + '" rx="2"/>' +
        '<text class="n-title" x="14" y="' + Math.round(NH * 0.43) + '">' + esc(n.title) + '</text>' +
        '<text class="n-sub" x="14" y="' + Math.round(NH * 0.75) + '">' + chapterName(n.chapter) + ' · ' + esc(CHAPTERS[n.chapter].year) + '</text>' +
        '</g>';
    });

    ends.forEach(function (it) {
      var cls = 'g-node ending' + (it.e.rank === 'S' ? ' best' : '');
      html += '<g class="' + cls + '" data-end="' + esc(it.id) + '" transform="translate(' + it.x + ',' + it.y + ')">' +
        '<rect width="' + EW + '" height="' + EH + '" rx="2"/>' +
        '<text class="n-title" x="12" y="' + Math.round(EH * 0.44) + '">' + esc(it.e.rank + ' · ' + it.e.title) + '</text>' +
        '<text class="n-sub" x="12" y="' + Math.round(EH * 0.76) + '">' + esc(it.e.kind) + '</text>' +
        '</g>';
    });

    var last = nodes[nodes.length - 1];
    var nextNode = Object.keys(D.nodes).map(function (id) { return D.nodes[id]; })
      .filter(function (n) { return n.order > last.order; })
      .sort(function (a, b) { return a.order - b.order; })[0];
    if (nextNode && seenEdges().indexOf(last.id + '>' + nextNode.id) === -1) {
      var gy = last.y + ROW;
      html += '<g class="g-node ghost" transform="translate(' + LEFT + ',' + gy + ')">' +
        '<rect width="' + NW + '" height="' + NH + '" rx="2"/>' +
        '<text class="n-title" x="14" y="' + Math.round(NH * 0.43) + '">？？？</text>' +
        '<text class="n-sub" x="14" y="' + Math.round(NH * 0.75) + '">尚未走到</text>' +
        '</g>';
      var gcx = LEFT + NW / 2;
      html += '<path class="g-edge cond" d="M' + gcx + ',' + (last.y + NH) + ' L' + gcx + ',' + gy + '"/>';
    }

    html += '</g>';
    svg.innerHTML = html;

    G.nodes = nodes;
    G.byId = {};
    nodes.forEach(function (n) { G.byId[n.id] = n; });

    $$('.g-node[data-id]').forEach(function (g) {
      g.addEventListener('click', function () { showGraphNode(g.getAttribute('data-id')); });
    });
    $$('.g-node[data-end]').forEach(function (g) {
      g.addEventListener('click', function () { showGraphEnding(g.getAttribute('data-end')); });
    });

    bindPanZoom();

    var box = canvas.getBoundingClientRect();
    svg.setAttribute('width', box.width);
    svg.setAttribute('height', box.height);
    fitGraph();

    if (side) {
      side.innerHTML = '<div class="graph-empty" style="height:auto;padding:10px 0;align-items:flex-start;text-align:left">' +
        '<p>你走过的 ' + nodes.length + ' 个抉择点。</p>' +
        '<p>未走到的分支不会出现。</p></div>';
    }
  }

  function showGraphNode(id) {
    var n = D.nodes[id];
    var side = $('#graph-side');
    if (!n || !side) return;
    side.innerHTML =
      '<div class="side-kicker">' + chapterName(n.chapter) + '</div>' +
      '<h3 class="side-title">' + esc(n.title) + '</h3>' +
      '<div class="side-meta">' + esc(n.place) + '</div>' +
      '<div class="side-text">' + n.beats[0].map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>';
  }

  function showGraphEnding(id) {
    var e = D.endings[id];
    var side = $('#graph-side');
    if (!e || !side) return;
    side.innerHTML =
      '<div class="side-kicker">结局 · ' + esc(e.rank) + '</div>' +
      '<h3 class="side-title">' + esc(e.title) + '</h3>' +
      '<div class="side-meta">' + esc(e.kind) + '</div>' +
      '<div class="side-text">' + e.text.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div>' +
      '<div class="e-epitaph">' + esc(e.epitaph) + '</div>';
  }

  function bindPanZoom() {
    if (G.bound) return;
    G.bound = true;
    var svg = $('#graph');
    var canvas = $('#graph-canvas');
    var dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;

    svg.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.g-node')) return;
      dragging = true;
      sx = e.clientX; sy = e.clientY; ox = view.x; oy = view.y;
      canvas.classList.add('is-dragging');
      svg.setPointerCapture(e.pointerId);
    });

    svg.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      view.x = ox + (e.clientX - sx);
      view.y = oy + (e.clientY - sy);
      applyView();
    });

    svg.addEventListener('pointerup', function (e) {
      dragging = false;
      canvas.classList.remove('is-dragging');
      try { svg.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    });

    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = svg.getBoundingClientRect();
      var mx = e.clientX - r.left, my = e.clientY - r.top;
      var k2 = clamp(view.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 0.25, 2.4);
      view.x = mx - (mx - view.x) * (k2 / view.k);
      view.y = my - (my - view.y) * (k2 / view.k);
      view.k = k2;
      applyView();
    }, { passive: false });
  }

  function applyView() {
    var vp = $('#viewport');
    if (vp) vp.setAttribute('transform', 'translate(' + view.x + ',' + view.y + ') scale(' + view.k + ')');
  }

  function fitGraph() {
    var canvas = $('#graph-canvas');
    if (!canvas || !G.width) return;
    var r = canvas.getBoundingClientRect();
    var k = Math.min(r.width / G.width, r.height / G.height) * 0.9;
    view.k = clamp(k, 0.2, 1.4);
    view.x = (r.width - G.width * view.k) / 2;
    view.y = (r.height - G.height * view.k) / 2;
    applyView();
  }

  // ------------------------------------------------------------ 屏幕

  function showScreen(name) {
    $$('.screen').forEach(function (s) {
      s.classList.toggle('is-active', s.id === 'screen-' + name);
    });
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------ 开始 / 恢复

  function startNew() {
    clearSave();
    state = newState();
    showScreen('read');
    enterNode(D.meta.start);
  }

  function resume(saved) {
    state = saved;
    showScreen('read');
    if (state.phase === 'chapter') pageChapter();
    else if (state.phase === 'choice') pageChoice();
    else if (state.phase === 'outcome') pageOutcome();
    else if (state.phase === 'ending') pageEnding();
    else pageBeat();
  }

  // ------------------------------------------------------------ 启动

  function boot() {
    try {
      bootInner();
    } catch (err) {
      var pre = document.createElement('pre');
      pre.style.cssText = 'padding:32px;color:#e8a0a0;white-space:pre-wrap;font:13px/1.7 monospace';
      pre.textContent = '启动失败：' + (err && err.message) + '\n\n' + ((err && err.stack) || '');
      document.body.appendChild(pre);
      document.title = 'ERR ' + (err && err.message);
    }
  }

  function bootInner() {
    renderHome();

    $('#btn-start').addEventListener('click', startNew);
    $('#btn-continue').addEventListener('click', function () {
      var s = loadSave();
      if (s) resume(s); else startNew();
    });
    $('#btn-graph').addEventListener('click', function () { showScreen('graph'); renderGraph(); });
    $('#btn-endings').addEventListener('click', function () { showScreen('endings'); renderEndings(); });

    $('#btn-home').addEventListener('click', function () { save(); showScreen('home'); renderHome(); });
    $('#btn-home2').addEventListener('click', function () { showScreen('home'); renderHome(); });
    $('#btn-home3').addEventListener('click', function () { showScreen('home'); renderHome(); });
    $('#btn-home4').addEventListener('click', function () { showScreen('read'); if (state) { if (state.phase === 'ending') pageEnding(); else if (state.phase === 'choice') pageChoice(); else if (state.phase === 'outcome') pageOutcome(); else if (state.phase === 'chapter') pageChapter(); else pageBeat(); } });
    $('#btn-graph3').addEventListener('click', function () { showScreen('graph'); renderGraph(); });
    $('#btn-fit').addEventListener('click', fitGraph);
    $('#btn-recap').addEventListener('click', function () { showScreen('recap'); renderRecap(); });

    // 点击页面任意处翻页
    var stage = $('#stage');
    stage.addEventListener('click', function (e) {
      if (e.target.closest('.choice') || e.target.closest('.btn')) return;
      advance();
    });

    $('#hint').addEventListener('click', function (e) {
      e.stopPropagation();
      advance();
    });

    document.addEventListener('keydown', function (e) {
      var reading = $('#screen-read').classList.contains('is-active');
      if (!reading || !state) return;

      if (state.phase === 'choice' && /^[1-4]$/.test(e.key)) {
        var btns = $$('.choice');
        var i = parseInt(e.key, 10) - 1;
        if (btns[i]) { e.preventDefault(); btns[i].click(); }
        return;
      }

      if ([' ', 'Enter', 'ArrowDown', 'ArrowRight', 'PageDown'].indexOf(e.key) !== -1) {
        if (state.phase === 'choice' || state.phase === 'ending') return;
        e.preventDefault();
        advance();
      }
    });

    window.addEventListener('resize', function () {
      if (!$('#screen-graph').classList.contains('is-active')) return;
      var svg = $('#graph'), canvas = $('#graph-canvas');
      if (!svg || !canvas) return;
      var r = canvas.getBoundingClientRect();
      svg.setAttribute('width', r.width);
      svg.setAttribute('height', r.height);
    });

    // 深链
    var hash = (location.hash || '').replace('#', '');
    if (hash === 'graph') { showScreen('graph'); renderGraph(); }
    else if (hash === 'endings') { showScreen('endings'); renderEndings(); }
    else if (hash === 'start') {
      var sv = loadSave();
      if (sv) resume(sv); else startNew();
    } else if (hash === 'beat') {
      startNew();
      advance();
    } else if (hash.indexOf('path=') === 0) {
      var spec = hash.slice(5);
      var target = '';
      if (spec.indexOf('@') !== -1) {
        var parts = spec.split('@');
        spec = parts[0];
        target = parts[1];
      }
      var keys = spec.replace(/[^A-D]/g, '').split('');
      replaying = true;
      startNew();
      for (var ki = 0; ki < keys.length; ki++) {
        var guard = 0;
        while (state.phase !== 'choice' && state.phase !== 'ending' && guard++ < 60) advance();
        if (state.phase === 'ending') break;
        var nodeNow = D.nodes[state.nodeId];
        var ci = -1;
        nodeNow.choices.forEach(function (c, i) { if (c.key === keys[ki]) ci = i; });
        if (ci >= 0) choose(ci);
      }
      var guard2 = 0;
      while (state.phase !== 'choice' && state.phase !== 'ending' && guard2++ < 60) advance();
      replaying = false;
      if (target === 'graph') { showScreen('graph'); renderGraph(); }
      else if (target === 'endings') { showScreen('endings'); renderEndings(); }
      else if (target === 'recap') { showScreen('recap'); renderRecap(); }
      else if (state.phase === 'ending') pageEnding();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();