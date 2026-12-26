'use strict';
// 图鉴渲染器：读取 entities.js（window.WIKI_ENTITIES），按页渲染技能卡 / MVP 英雄 / 状态（桌面表+移动卡）/ 派系 / 家族。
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
    s.appendChild(document.createTextNode(label || '待接'));
    return s;
  }

  function cite(src) {
    return el('cite', 'source', src);
  }

  function skillCard(s) {
    var art = el('article', 'codex-card');
    art.id = 'skill-' + s.id;

    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', s.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip', s.faction));
    meta.appendChild(el('span', 'codex-chip', s.chainTag || s.chainLevel));
    meta.appendChild(el('span', s.inShop ? 'codex-chip codex-chip--accent' : 'codex-chip', s.inShop ? s.priceLabel : '商店外'));
    head.appendChild(meta);
    art.appendChild(head);

    var desc = el('p', 'codex-card__desc');
    if (s.bandTag) desc.appendChild(el('span', 'codex-card__band', s.bandTag));
    desc.appendChild(document.createTextNode(s.playerDesc || s.describe));
    art.appendChild(desc);

    if (s.effectSteps && s.effectSteps.length) {
      var chain = el('div', 'codex-card__chain');
      chain.setAttribute('aria-label', '效果流程');
      s.effectSteps.forEach(function (step, i) {
        if (i > 0) chain.appendChild(el('span', 'codex-arrow', '→'));
        chain.appendChild(el('span', i === 0 ? 'codex-step codex-step--main' : 'codex-step', step));
      });
      art.appendChild(chain);
    }

    var nums = el('div', 'codex-card__nums');
    var pairs = [['伤害/目标', s.damageLabel || '功能型'], ['冷却', s.cd + ' tick'], ['能量', String(s.cost)], ['吟唱', (s.castTime || 0) + ' tick']];
    pairs.forEach(function (p) {
      var cell = el('span', 'codex-num');
      cell.appendChild(el('span', 'codex-num__k', p[0] + ' '));
      cell.appendChild(el('strong', 'codex-num__v', p[1]));
      nums.appendChild(cell);
    });
    art.appendChild(nums);

    var fx = el('div', 'codex-card__fx');
    fx.appendChild(el('span', 'codex-card__fx-label', '效果'));
    (s.effects.length ? s.effects : ['—']).forEach(function (e, idx) {
      fx.appendChild(el('span', idx === 0 ? 'codex-chip codex-chip--accent' : 'codex-chip', e));
    });
    if (s.prereq) fx.appendChild(el('span', 'codex-chip', '链内上一级：' + (s.prereqName || '指定技能')));
    fx.appendChild(el('span', 'codex-chip', s.rarityLabel || '未定档'));
    art.appendChild(fx);

    var raw = el('details', 'codex-card__raw');
    raw.appendChild(el('summary', null, '动态说明与字段'));
    var body = el('div', 'codex-card__raw-body');
    body.appendChild(el('div', null, s.describe));
    var rmeta = el('div', 'codex-card__raw-meta');
    rmeta.appendChild(el('span', null, '缺省策略：' + s.policyLabel + ' · 链层：' + s.chainLevel + ' · 标价：' + s.priceLabel));
    rmeta.appendChild(cite('play/src/sim/content · labels.ts'));
    body.appendChild(rmeta);
    raw.appendChild(body);
    art.appendChild(raw);

    return art;
  }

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
    var rootLi = el('li', 'is-root');
    rootLi.appendChild(el('span', 'mvp-chain-lv', 'L0'));
    rootLi.appendChild(el('strong', null, h.talent.name));
    rootLi.appendChild(el('span', 'mvp-chain-meta', h.talent.bandTag + ' · 冷却 ' + h.talent.cd + ' / 能量 ' + h.talent.cost));
    rootLi.appendChild(el('div', null, h.talent.desc));
    list.appendChild(rootLi);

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

  function statusRow(s) {
    var tr = el('tr');
    var th = el('th');
    th.setAttribute('scope', 'row');
    th.textContent = s.name;
    tr.appendChild(th);
    [
      s.category,
      s.duration + ' tick',
      String(s.maxStacks),
      s.stackPolicyLabel || s.stackPolicy,
      s.triggerLabel || s.trigger,
      s.producedBy,
    ].forEach(function (v) {
      tr.appendChild(el('td', null, String(v)));
    });
    var td = el('td');
    if (s.mvpImplemented) {
      td.appendChild(el('span', 'codex-chip codex-chip--accent', 'MVP 已接入'));
    } else {
      td.appendChild(pendingBadge('类别载体'));
    }
    tr.appendChild(td);
    tr.appendChild(el('td', 'status-effect-cell', s.mvpImplemented ? s.mvpNote : (s.effectText + '。' + s.mvpNote)));
    return tr;
  }

  function statusCard(s) {
    var art = el('article', 'codex-card codex-card--flat');
    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', s.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip', s.category));
    if (s.mvpImplemented) meta.appendChild(el('span', 'codex-chip codex-chip--accent', 'MVP 已接入'));
    else meta.appendChild(el('span', 'codex-chip', '类别载体'));
    head.appendChild(meta);
    art.appendChild(head);

    var kv = el('p', 'codex-card__kv');
    kv.textContent = '持续 ' + s.duration + ' tick · 上限 ' + s.maxStacks + ' 层（' + (s.stackPolicyLabel || s.stackPolicy) + '）· 触发：' + (s.triggerLabel || s.trigger)
      + (s.interval ? ' · 周期 ' + s.interval + ' 拍' : '');
    art.appendChild(kv);

    art.appendChild(el('p', 'codex-card__kv', '触发效果：' + s.effectText));
    art.appendChild(el('p', 'codex-card__signal', '产出 / 挂载来源：' + s.producedBy));
    art.appendChild(el('p', 'codex-card__desc', s.mvpNote));
    return art;
  }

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
    art.appendChild(cite('docs/ddd/08 §二'));
    return art;
  }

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
    art.appendChild(cite('docs/ddd/08 §三'));
    return art;
  }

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

    var shopFilterLabel = el('label', 'codex-filter');
    shopFilterLabel.appendChild(el('span', null, '上架范围 '));
    var shopSel = el('select');
    shopSel.id = 'codex-skills-shop-filter';
    var shopCount = DATA.skills.filter(function (s) { return s.inShop; }).length;
    var isolatedCount = DATA.skills.length - shopCount;
    var mvpChainCount = DATA.skills.filter(function (s) { return s.isMvpChain; }).length;
    [['all', '全部 ' + DATA.skills.length + ' 张'], ['shop', '仅商店池（' + shopCount + ' 张）'], ['isolated', '仅商店外（' + isolatedCount + ' 张）'], ['mvp', '仅 MVP 链卡（' + mvpChainCount + ' 张）']].forEach(function (pair) {
      var o = el('option', null, pair[1]);
      o.value = pair[0];
      shopSel.appendChild(o);
    });
    shopFilterLabel.appendChild(shopSel);
    if (controls) controls.appendChild(shopFilterLabel);

    var searchWrap = el('label', 'codex-filter');
    searchWrap.appendChild(el('span', null, '卡名/描述 '));
    var search = el('input');
    search.type = 'search';
    search.id = 'codex-skills-search';
    search.placeholder = '如：挂账、位移、夜相位';
    search.setAttribute('aria-label', '在 ' + DATA.skills.length + ' 张技能资产中筛选');
    searchWrap.appendChild(search);
    if (controls) controls.appendChild(searchWrap);

    var shown = 0;
    var filtered = DATA.skills.slice();

    function render(reset) {
      if (reset) { list.textContent = ''; shown = 0; }
      var slice = filtered.slice(shown, shown + BATCH);
      slice.forEach(function (s) { list.appendChild(skillCard(s)); });
      shown += slice.length;
      if (status) status.textContent = '显示 ' + shown + ' / ' + filtered.length + ' 张（商店池 ' + shopCount + ' 张，其余为图鉴保留资产）';
      if (more) more.hidden = shown >= filtered.length;
    }

    function apply() {
      var faction = sel.value;
      var scope = shopSel.value;
      var q = (search.value || '').trim().toLowerCase();
      filtered = DATA.skills.filter(function (s) {
        if (faction !== '全部' && s.faction !== faction) return false;
        if (scope === 'shop' && !s.inShop) return false;
        if (scope === 'isolated' && s.inShop) return false;
        if (scope === 'mvp' && !s.isMvpChain) return false;
        if (!q) return true;
        var hay = (s.name + ' ' + (s.playerDesc || '') + ' ' + s.describe + ' ' + s.effects.join(' ')).toLowerCase();
        return hay.indexOf(q) !== -1;
      });
      render(true);
    }

    sel.addEventListener('change', apply);
    shopSel.addEventListener('change', apply);
    search.addEventListener('input', apply);
    if (more) more.addEventListener('click', function () { render(false); });
    render(true);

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

  function initMvpHeroes() {
    var host = document.getElementById('codex-mvp-heroes');
    if (!host || !DATA.mvpHeroes) return;
    var grid = el('div', 'mvp-hero-grid');
    DATA.mvpHeroes.forEach(function (h) { grid.appendChild(mvpHeroCard(h)); });
    host.appendChild(grid);
  }

  function initStatuses() {
    var tbody = document.getElementById('codex-statuses-body');
    var cards = document.getElementById('codex-statuses-cards');
    if (!DATA.statuses) return;
    if (tbody) DATA.statuses.forEach(function (s) { tbody.appendChild(statusRow(s)); });
    if (cards) DATA.statuses.forEach(function (s) { cards.appendChild(statusCard(s)); });
    var status = document.getElementById('codex-statuses-status');
    var mvpCnt = DATA.statuses.filter(function (s) { return s.mvpImplemented; }).length;
    var fxCnt = DATA.statuses.filter(function (s) { return s.hasTriggerEffects; }).length;
    if (status) status.textContent = '共 ' + DATA.statuses.length + ' 个状态定义（其中 ' + mvpCnt + ' 个为 MVP 已接入状态，含非空触发效果的全池合计 ' + fxCnt + ' 个）';
  }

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
