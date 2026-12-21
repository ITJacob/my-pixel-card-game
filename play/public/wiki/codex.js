'use strict';
// 图鉴渲染器：读取 entities.js（window.WIKI_ENTITIES），按页渲染四层技能卡 / MVP 英雄 / 状态（桌面表+移动卡）/ 派系 / 家族。
// 零依赖、零 fetch：数据同目录内嵌，file:// 双击可用。
(function () {
  'use strict';
  var DATA = window.WIKI_ENTITIES;
  if (!DATA) return;

  var BATCH = 40;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function pendingBadge(label) {
    var s = el('span', 'pending');
    var p = el('span', 'pending-pip');
    p.setAttribute('aria-hidden', 'true');
    p.textContent = '◆';
    s.appendChild(p);
    s.appendChild(document.createTextNode(label || '待量'));
    return s;
  }

  function cite(src) {
    return el('cite', 'source', src);
  }

  // ---- 单张技能卡（四层视觉分级：L1 效果链+数值 / L2 转译人话 / L3 弱化 chip+前置 / L4 折叠原文与字段）----
  function skillCard(s) {
    var art = el('article', 'codex-card');
    art.id = 'skill-' + s.id;

    // 标题行
    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', s.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip', s.faction));
    meta.appendChild(el('span', 'codex-chip', s.family));
    head.appendChild(meta);
    art.appendChild(head);

    // L2：档位注解 + 玩家可读主描述（零英文谓词/枚举；派系级 signal 已归位派系卡）
    var desc = el('p', 'codex-card__desc');
    if (s.bandTag) desc.appendChild(el('span', 'codex-card__band', s.bandTag));
    desc.appendChild(document.createTextNode(s.playerDesc || s.describe));
    art.appendChild(desc);

    // L1：效果动词链（主视觉，仅首节点强调 accent）
    if (s.effectSteps && s.effectSteps.length) {
      var chain = el('div', 'codex-card__chain');
      chain.setAttribute('aria-label', '效果流程');
      s.effectSteps.forEach(function (step, i) {
        if (i > 0) chain.appendChild(el('span', 'codex-arrow', '→'));
        chain.appendChild(el('span', i === 0 ? 'codex-step codex-step--main' : 'codex-step', step));
      });
      art.appendChild(chain);
    }

    // L1：关键数值（手机端 2×2 网格；全站保留 tick，统一叫「冷却」）
    var nums = el('div', 'codex-card__nums');
    var pairs = [['伤害', String(s.dmg)], ['冷却', s.cd + ' tick'], ['能量', String(s.cost)], ['吟唱', s.castTime + ' tick']];
    pairs.forEach(function (p) {
      var cell = el('span', 'codex-num');
      cell.appendChild(el('span', 'codex-num__k', p[0] + ' '));
      cell.appendChild(el('strong', 'codex-num__v', p[1]));
      nums.appendChild(cell);
    });
    art.appendChild(nums);

    // L3：弱化辅助信息（仅首个效果 chip 用 accent）
    var fx = el('div', 'codex-card__fx');
    fx.appendChild(el('span', 'codex-card__fx-label', '效果'));
    (s.effects.length ? s.effects : ['—']).forEach(function (e, idx) {
      fx.appendChild(el('span', idx === 0 ? 'codex-chip codex-chip--accent' : 'codex-chip', e));
    });
    if (s.prereq) fx.appendChild(el('span', 'codex-chip', '前置：' + s.prereq));
    if (s.pending) fx.appendChild(pendingBadge('待量'));
    art.appendChild(fx);

    // L4：默认折叠的原文与字段溯源
    var raw = el('details', 'codex-card__raw');
    raw.appendChild(el('summary', null, '原文与字段'));
    var body = el('div', 'codex-card__raw-body');
    body.appendChild(el('div', null, s.describe));
    var rmeta = el('div', 'codex-card__raw-meta');
    rmeta.appendChild(el('span', null, 'policy：' + s.policy + ' · id：' + s.id));
    rmeta.appendChild(cite('skill-defs.cjs'));
    body.appendChild(rmeta);
    raw.appendChild(body);
    art.appendChild(raw);

    return art;
  }

  // ---- 首版去壳 MVP 英雄卡（6 名）----
  function mvpHeroCard(h) {
    var art = el('article', 'codex-card');
    art.id = 'mvp-hero-' + h.id;

    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', h.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip codex-chip--accent', h.faction));
    meta.appendChild(el('span', 'codex-chip', h.line));
    head.appendChild(meta);
    art.appendChild(head);

    var stats = el('div', 'mvp-stats');
    [['HP', h.hp], ['普攻', h.atk], ['速率', h.rate], ['射程', h.range + ' 格']].forEach(function (pair) {
      var cell = el('div', 'mvp-stat');
      cell.appendChild(el('span', 'mvp-stat__k', pair[0]));
      cell.appendChild(el('strong', 'mvp-stat__v', String(pair[1])));
      stats.appendChild(cell);
    });
    art.appendChild(stats);

    art.appendChild(el('p', 'codex-card__desc', h.summary));

    var list = el('ul', 'mvp-chain-list');
    // L0 天赋
    var rootLi = el('li', 'is-root');
    rootLi.appendChild(el('span', 'mvp-chain-lv', 'L0'));
    rootLi.appendChild(el('strong', null, h.talent.name));
    rootLi.appendChild(el('span', 'mvp-chain-meta', h.talent.bandTag + ' · 冷却 ' + h.talent.cd + ' / 能量 ' + h.talent.cost));
    rootLi.appendChild(el('div', null, h.talent.desc));
    list.appendChild(rootLi);

    // L2 → L4 派系基因链
    (h.chain || []).forEach(function (step) {
      var li = el('li');
      li.appendChild(el('span', 'mvp-chain-lv', step.level));
      li.appendChild(el('strong', null, step.name));
      li.appendChild(el('span', 'mvp-chain-meta', step.bandTag + ' · 冷却 ' + step.cd + ' / 能量 ' + step.cost));
      li.appendChild(el('div', null, step.desc));
      list.appendChild(li);
    });
    art.appendChild(list);

    return art;
  }

  // ---- 状态桌面行 ----
  function statusRow(s) {
    var tr = el('tr');
    var th = el('th');
    th.setAttribute('scope', 'row');
    th.textContent = s.name;
    tr.appendChild(th);
    [s.category, s.duration + ' tick', s.maxStacks, s.stackPolicy, (s.triggerLabel || s.trigger), s.producedBy].forEach(function (v) {
      tr.appendChild(el('td', null, String(v)));
    });
    var td = el('td');
    if (s.mvpImplemented) {
      td.appendChild(el('span', 'codex-chip codex-chip--accent', 'MVP 已实装'));
    } else {
      td.appendChild(pendingBadge('待量'));
    }
    tr.appendChild(td);
    return tr;
  }

  // ---- 状态手机端卡片 ----
  function statusCard(s) {
    var art = el('article', 'codex-card codex-card--flat');
    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', s.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip', s.category));
    if (s.mvpImplemented) meta.appendChild(el('span', 'codex-chip codex-chip--accent', 'MVP 已实装'));
    else meta.appendChild(pendingBadge('待量'));
    head.appendChild(meta);
    art.appendChild(head);

    var kv = el('p', 'codex-card__kv');
    kv.textContent = '持续 ' + s.duration + ' tick · 上限 ' + s.maxStacks + ' 层（' + s.stackPolicy + '）· 触发：' + (s.triggerLabel || s.trigger);
    art.appendChild(kv);

    var by = el('p', 'codex-card__signal');
    by.textContent = '产出技能：' + s.producedBy;
    art.appendChild(by);

    if (s.mvpImplemented && s.mvpNote) {
      var note = el('p', 'codex-card__desc');
      note.textContent = s.mvpNote;
      art.appendChild(note);
    }
    return art;
  }

  // ---- 派系卡 ----
  function factionCard(f) {
    var art = el('article', 'codex-card codex-card--flat');
    art.appendChild(el('h3', 'codex-card__title', f.name));
    var rows = [['命题', f.thesis], ['共同信号', f.signal], ['共享代价', f.cost], ['家族分叉', f.branch], ['输面', f.lose]];
    rows.forEach(function (r) {
      var p = el('p', 'codex-card__kv');
      p.appendChild(el('strong', null, r[0] + '：'));
      p.appendChild(document.createTextNode(r[1]));
      art.appendChild(p);
    });
    art.appendChild(cite('ddd/08 §二'));
    return art;
  }

  // ---- 家族卡 ----
  function familyCard(f) {
    var art = el('article', 'codex-card codex-card--flat');
    art.appendChild(el('h3', 'codex-card__title', f.name));
    art.appendChild(el('p', 'codex-card__signal', f.thesis));
    var rows = [['主机制位', f.slot], ['命中动作', f.action], ['战前抉择', f.choice], ['输面', f.lose]];
    rows.forEach(function (r) {
      var p = el('p', 'codex-card__kv');
      p.appendChild(el('strong', null, r[0] + '：'));
      p.appendChild(document.createTextNode(r[1]));
      art.appendChild(p);
    });
    art.appendChild(cite('ddd/08 §三'));
    return art;
  }

  // ---- 技能图鉴（筛选 + 分批） ----
  function initSkills() {
    var host = document.getElementById('codex-skills');
    if (!host || !DATA.skills) return;
    var controls = document.getElementById('codex-skills-controls');
    var status = document.getElementById('codex-skills-status');
    var more = document.getElementById('codex-skills-more');
    var list = el('div', 'codex-grid');
    list.id = 'codex-skills-list';
    host.appendChild(list);

    var factions = ['全部'];
    DATA.skills.forEach(function (s) { if (factions.indexOf(s.faction) === -1) factions.push(s.faction); });
    var select = el('label', 'codex-filter');
    select.appendChild(el('span', null, '按派系筛选 '));
    var sel = el('select');
    sel.id = 'codex-skills-select';
    factions.forEach(function (f) {
      var o = el('option', null, f);
      o.value = f;
      sel.appendChild(o);
    });
    select.appendChild(sel);
    if (controls) controls.appendChild(select);

    var searchWrap = el('label', 'codex-filter');
    searchWrap.appendChild(el('span', null, '卡名/描述 '));
    var search = el('input');
    search.type = 'search';
    search.id = 'codex-skills-search';
    search.placeholder = '如：账页、位移、夜相位';
    search.setAttribute('aria-label', '在 ' + DATA.skills.length + ' 张技能卡中筛选');
    searchWrap.appendChild(search);
    if (controls) controls.appendChild(searchWrap);

    var shown = 0;
    var filtered = DATA.skills.slice();

    function render(reset) {
      if (reset) { list.textContent = ''; shown = 0; }
      var slice = filtered.slice(shown, shown + BATCH);
      slice.forEach(function (s) { list.appendChild(skillCard(s)); });
      shown += slice.length;
      if (status) status.textContent = '显示 ' + shown + ' / ' + filtered.length + ' 张';
      if (more) more.hidden = shown >= filtered.length;
    }

    function apply() {
      var faction = sel.value;
      var q = (search.value || '').trim().toLowerCase();
      filtered = DATA.skills.filter(function (s) {
        if (faction !== '全部' && s.faction !== faction) return false;
        if (!q) return true;
        var hay = (s.name + ' ' + (s.playerDesc || '') + ' ' + s.describe + ' ' + s.effects.join(' ')).toLowerCase();
        return hay.indexOf(q) !== -1;
      });
      render(true);
    }

    sel.addEventListener('change', apply);
    search.addEventListener('input', apply);
    if (more) more.addEventListener('click', function () { render(false); });
    render(true);

    // 深链：搜索结果跳到 #skill-<id> 时，渲染到该卡出现并定位
    var hash = (location.hash || '').replace(/^#skill-/, '');
    if (hash && hash !== location.hash) {
      var idx = filtered.findIndex(function (s) { return s.id === hash; });
      if (idx >= 0) {
        while (shown <= idx) render(false);
        var target = document.getElementById('skill-' + hash);
        if (target) setTimeout(function () { target.scrollIntoView({ block: 'start' }); }, 0);
      }
    }
  }

  // ---- MVP 英雄图鉴 ----
  function initMvpHeroes() {
    var host = document.getElementById('codex-mvp-heroes');
    if (!host || !DATA.mvpHeroes) return;
    var grid = el('div', 'mvp-hero-grid');
    DATA.mvpHeroes.forEach(function (h) { grid.appendChild(mvpHeroCard(h)); });
    host.appendChild(grid);
  }

  // ---- 状态图鉴（桌面表 + 手机端卡片）----
  function initStatuses() {
    var tbody = document.getElementById('codex-statuses-body');
    var cards = document.getElementById('codex-statuses-cards');
    if (!DATA.statuses) return;
    if (tbody) DATA.statuses.forEach(function (s) { tbody.appendChild(statusRow(s)); });
    if (cards) DATA.statuses.forEach(function (s) { cards.appendChild(statusCard(s)); });
    var status = document.getElementById('codex-statuses-status');
    var mvpCnt = DATA.statuses.filter(function (s) { return s.mvpImplemented; }).length;
    if (status) status.textContent = '共 ' + DATA.statuses.length + ' 个状态条目（其中 ' + mvpCnt + ' 个已在 MVP 原型实装真实触发）';
  }

  // ---- 派系 / 家族图鉴 ----
  function initLore() {
    var fh = document.getElementById('codex-factions');
    if (fh && DATA.factions) DATA.factions.forEach(function (f) { fh.appendChild(factionCard(f)); });
    var mh = document.getElementById('codex-families');
    if (mh && DATA.families) DATA.families.forEach(function (f) { mh.appendChild(familyCard(f)); });
  }

  initSkills();
  initMvpHeroes();
  initStatuses();
  initLore();
})();
