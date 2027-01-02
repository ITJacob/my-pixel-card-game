'use strict';
// 图鉴渲染器：读取 entities.js（window.WIKI_ENTITIES），按页渲染技能卡 / MVP 英雄 / 敌方图鉴 / 状态 / 派系 / 家族。
// 零依赖、零 fetch、零原生 <select>：数据同目录内嵌，file:// 双击可用。
(function () {
  'use strict';
  var DATA = window.WIKI_ENTITIES;
  if (!DATA) return;

  var BATCH = 40;
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var ICON_PATHS = {
    hp: '<path d="M7 12.2C7 12.2 1.8 8.9 1.8 5.2A2.8 2.8 0 0 1 7 3.8a2.8 2.8 0 0 1 5.2 1.4c0 3.7-5.2 7-5.2 7z"/>',
    atk: '<path d="M3 11L11 3M8.5 3H11v2.5M4.5 9.5L2.5 11.5M11 11L3 3M5.5 3H3v2.5"/>',
    rate: '<path d="M8.4 1.5L3 8h4l-1.4 4.5L11 6H7z"/>',
    range: '<circle cx="7" cy="7" r="4.5" fill="none"/><circle cx="7" cy="7" r="1.4"/><path d="M7 1v2M7 11v2M1 7h2M11 7h2"/>',
    front: '<path d="M7 1.6L2.2 3.4v3.4c0 3 2.1 4.9 4.8 5.7 2.7-.8 4.8-2.7 4.8-5.7V3.4z"/>',
    back: '<path d="M2.5 11.5L11 3M11 3H7.5M11 3v3.5M4.2 3.5A7 7 0 0 1 10.5 9.8" fill="none"/>',
    cd: '<circle cx="7" cy="7" r="5" fill="none"/><path d="M7 4.2V7l2.2 1.5" fill="none"/>',
    cost: '<path d="M7 1.5L11.5 7 7 12.5 2.5 7z"/>',
    cast: '<path d="M3.5 2h7M3.5 12h7M4.5 2c0 2.6 2.5 3.6 2.5 5s-2.5 2.4-2.5 5M9.5 2c0 2.6-2.5 3.6-2.5 5s2.5 2.4 2.5 5" fill="none"/>',
    gold: '<circle cx="7" cy="7" r="5"/><path d="M7 4.3v5.4M5.4 6.1h3.2M5.4 7.9h3.2" fill="none"/>',
    dmg: '<path d="M7 1.4l1.5 4 4.1 1.6-4.1 1.6-1.5 4-1.5-4L1.4 7l4.1-1.6z"/>',
  };
  var FILLED = { hp: 1, rate: 1, gold: 1, cost: 1, front: 1, dmg: 1 };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function iconStat(kind, val, title) {
    var wrap = el('span', 'wiki-istat wiki-istat--' + kind);
    wrap.title = title + ' ' + val;
    wrap.setAttribute('aria-label', title + ' ' + val);
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 14 14');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', FILLED[kind] ? 'currentColor' : 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.4');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.innerHTML = ICON_PATHS[kind] || '';
    wrap.appendChild(svg);
    wrap.appendChild(el('span', null, String(val)));
    return wrap;
  }

  function unitStatsBar(h) {
    var bar = el('div', 'wiki-istat-row');
    bar.appendChild(iconStat('hp', h.hp, '生命'));
    bar.appendChild(iconStat('atk', h.atk, '攻击'));
    bar.appendChild(iconStat('rate', h.rate, '速率'));
    bar.appendChild(iconStat('range', h.range, '射程'));
    bar.appendChild(iconStat(h.line === '前排' ? 'front' : 'back', h.line === '前排' ? '前' : '后', '站位'));
    return bar;
  }

  function skillMetaBar(cd, cost, castTime) {
    var bar = el('div', 'wiki-istat-row');
    bar.appendChild(iconStat('cd', cd, '冷却'));
    bar.appendChild(iconStat('cost', cost, '能耗'));
    if (castTime > 0) bar.appendChild(iconStat('cast', castTime, '吟唱'));
    return bar;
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

  function pillButton(text, active, onClick) {
    var btn = el('button', 'wiki-pill' + (active ? ' is-active' : ''), text);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(active));
    btn.addEventListener('click', onClick);
    return btn;
  }

  function skillCard(s) {
    var art = el('article', 'codex-card');
    art.id = 'skill-' + s.id;

    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', s.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip', s.chainTag || s.chainLevel));
    meta.appendChild(iconStat('gold', s.price, '标价'));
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

    var nums = el('div', 'wiki-istat-row codex-card__nums');
    if (s.damageLabel && s.damageLabel !== '功能型') nums.appendChild(iconStat('dmg', s.damageLabel, '伤害'));
    nums.appendChild(iconStat('cd', s.cd, '冷却'));
    nums.appendChild(iconStat('cost', s.cost, '能耗'));
    if (s.castTime > 0) nums.appendChild(iconStat('cast', s.castTime, '吟唱'));
    art.appendChild(nums);

    var fx = el('div', 'codex-card__fx');
    fx.appendChild(el('span', 'codex-chip', s.ownerHeroName ? s.ownerHeroName : s.faction));
    if (s.prereqName) fx.appendChild(el('span', 'codex-chip', '前置：' + s.prereqName));
    art.appendChild(fx);
    return art;
  }

  function mvpHeroCard(h) {
    var art = el('article', 'codex-card');
    art.id = 'mvp-hero-' + h.id;

    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', h.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip codex-chip--accent', h.faction));
    if (h.familyId || h.familyName) {
      meta.appendChild(el('span', 'codex-chip codex-chip--family', (h.familyId ? h.familyId + ' · ' : '') + (h.familyName || '')));
    }
    head.appendChild(meta);
    art.appendChild(head);

    art.appendChild(unitStatsBar(h));
    art.appendChild(el('p', 'codex-card__desc', h.summary));

    var list = el('ul', 'mvp-chain-list');
    var rootLi = el('li', 'is-root');
    rootLi.appendChild(el('span', 'mvp-chain-lv', 'L0'));
    rootLi.appendChild(el('strong', null, h.talent.name));
    rootLi.appendChild(skillMetaBar(h.talent.cd, h.talent.cost, h.talent.castTime || 0));
    rootLi.appendChild(el('div', null, h.talent.desc));
    list.appendChild(rootLi);

    (h.chain || []).forEach(function (step) {
      var li = el('li');
      li.appendChild(el('span', 'mvp-chain-lv', step.level));
      li.appendChild(el('strong', null, step.name));
      li.appendChild(skillMetaBar(step.cd, step.cost, step.castTime || 0));
      li.appendChild(el('div', null, step.desc));
      list.appendChild(li);
    });
    art.appendChild(list);
    return art;
  }

  function enemyCard(u) {
    var art = el('article', 'codex-card codex-enemy-card codex-enemy-card--' + u.tier);
    art.id = 'enemy-' + u.id;

    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', u.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip codex-chip--tier-' + u.tier, u.tierLabel));
    meta.appendChild(el('span', 'codex-chip', u.role));
    head.appendChild(meta);
    art.appendChild(head);

    art.appendChild(unitStatsBar(u));
    art.appendChild(el('p', 'codex-card__desc', u.summary));

    var list = el('ul', 'mvp-chain-list');
    (u.skills || []).forEach(function (sk) {
      var li = el('li', sk.isTalent ? 'is-root' : '');
      li.appendChild(el('span', 'mvp-chain-lv', sk.isTalent ? '天' : '技'));
      li.appendChild(el('strong', null, sk.name));
      li.appendChild(skillMetaBar(sk.cd, sk.cost, sk.castTime || 0));
      li.appendChild(el('div', null, sk.desc));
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
    [s.category, s.duration + ' 拍', String(s.maxStacks), s.stackPolicyLabel || s.stackPolicy, s.triggerLabel || s.trigger, s.producedBy]
      .forEach(function (v) { tr.appendChild(el('td', null, String(v))); });
    var td = el('td');
    if (s.mvpImplemented) td.appendChild(el('span', 'codex-chip codex-chip--accent', '已接入'));
    else td.appendChild(pendingBadge('类别载体'));
    tr.appendChild(td);
    tr.appendChild(el('td', 'status-effect-cell', s.effectText));
    return tr;
  }

  function statusCard(s) {
    var art = el('article', 'codex-card codex-card--flat');
    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', s.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip', s.category));
    meta.appendChild(el('span', s.mvpImplemented ? 'codex-chip codex-chip--accent' : 'codex-chip', s.mvpImplemented ? '已接入' : '类别载体'));
    head.appendChild(meta);
    art.appendChild(head);
    art.appendChild(el('p', 'codex-card__kv', s.effectText));
    art.appendChild(el('p', 'codex-card__signal', '来源：' + s.producedBy));
    return art;
  }

  function factionCard(f) {
    var art = el('article', 'codex-card codex-card--flat');
    art.appendChild(el('h3', 'codex-card__title', f.name));
    var rows = [['命题', f.thesis], ['信号', f.signal], ['代价', f.cost], ['分叉', f.branch], ['输面', f.lose]];
    if (f.resonance2) rows.push(['2人共鸣', f.resonance2]);
    if (f.resonance3) rows.push(['3人共鸣', f.resonance3]);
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
    [['机制位', f.slot], ['动作', f.action], ['抉择', f.choice], ['输面', f.lose]].forEach(function (r) {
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

    var exclCount = DATA.skills.filter(function (s) { return s.scope === 'exclusive' || s.isMvpChain; }).length;
    var factionCount = DATA.skills.filter(function (s) { return s.scope === 'faction'; }).length;
    var genericCount = DATA.skills.filter(function (s) { return s.scope === 'generic'; }).length;
    var scope = 'all';
    var level = '';
    var q = '';

    var scopeRow = el('div', 'wiki-pill-row');
    scopeRow.setAttribute('role', 'group');
    scopeRow.setAttribute('aria-label', '技能归属筛选');
    var scopeItems = [
      ['all', '全部 ' + DATA.skills.length],
      ['exclusive', '英雄专属 ' + exclCount],
      ['faction', '派系共用 ' + factionCount],
      ['generic', '通用 ' + genericCount],
    ];
    var levelRow = el('div', 'wiki-pill-row');
    levelRow.setAttribute('role', 'group');
    levelRow.setAttribute('aria-label', '技能层级筛选');
    var levelItems = [['', '全部层级'], ['L1', 'L1'], ['L2', 'L2'], ['L3', 'L3'], ['L4', 'L4']];
    function syncPills() {
      scopeRow.textContent = '';
      scopeItems.forEach(function (pair) {
        scopeRow.appendChild(pillButton(pair[1], scope === pair[0], function () {
          scope = pair[0];
          syncPills();
          apply();
        }));
      });
      levelRow.textContent = '';
      levelItems.forEach(function (pair) {
        levelRow.appendChild(pillButton(pair[1], level === pair[0], function () {
          level = pair[0];
          syncPills();
          apply();
        }));
      });
    }
    syncPills();

    var search = el('input');
    search.type = 'search';
    search.id = 'codex-skills-search';
    search.className = 'wiki-search-input';
    search.placeholder = '搜卡名 / 英雄 / 派系 / 效果';
    search.setAttribute('aria-label', '筛选技能');
    if (controls) controls.append(scopeRow, levelRow, search);

    var shown = 0;
    var filtered = DATA.skills.slice();

    function render(reset) {
      if (reset) { list.textContent = ''; shown = 0; }
      var slice = filtered.slice(shown, shown + BATCH);
      slice.forEach(function (s) { list.appendChild(skillCard(s)); });
      shown += slice.length;
      if (status) status.textContent = shown + ' / ' + filtered.length + ' 张在售技能';
      if (more) more.hidden = shown >= filtered.length;
    }

    function apply() {
      var needle = q.trim().toLowerCase();
      filtered = DATA.skills.filter(function (s) {
        var skScope = s.scope || (s.isMvpChain ? 'exclusive' : 'generic');
        if (scope !== 'all' && skScope !== scope) return false;
        if (level && s.chainLevel !== level) return false;
        if (!needle) return true;
        return [s.name, s.faction, s.ownerHeroName || '', s.familyId || '', s.familyName || '', s.playerDesc || '', (s.effects || []).join(' ')].join(' ').toLowerCase().indexOf(needle) !== -1;
      });
      render(true);
    }

    search.addEventListener('input', function () { q = search.value || ''; apply(); });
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

  function initEnemies() {
    var host = document.getElementById('codex-enemies');
    if (!host || !DATA.enemies) return;
    var controls = document.getElementById('codex-enemies-controls');
    var status = document.getElementById('codex-enemies-status');
    var list = el('div', 'mvp-hero-grid');
    host.appendChild(list);

    var tier = '';
    var q = '';
    var tierRow = el('div', 'wiki-pill-row');
    tierRow.setAttribute('role', 'group');
    tierRow.setAttribute('aria-label', '敌方阶级筛选');
    var tierItems = [
      ['', '全部 ' + DATA.enemies.length],
      ['minion', '小怪 ' + DATA.enemies.filter(function (e) { return e.tier === 'minion'; }).length],
      ['elite', '精英 ' + DATA.enemies.filter(function (e) { return e.tier === 'elite'; }).length],
      ['boss', 'Boss ' + DATA.enemies.filter(function (e) { return e.tier === 'boss'; }).length],
    ];
    function syncPills() {
      tierRow.textContent = '';
      tierItems.forEach(function (pair) {
        tierRow.appendChild(pillButton(pair[1], tier === pair[0], function () {
          tier = pair[0];
          syncPills();
          apply();
        }));
      });
    }
    syncPills();

    var search = el('input');
    search.type = 'search';
    search.className = 'wiki-search-input';
    search.placeholder = '搜敌名 / 定位 / 技能';
    search.setAttribute('aria-label', '筛选敌方');
    if (controls) controls.append(tierRow, search);

    function apply() {
      var needle = q.trim().toLowerCase();
      var rows = DATA.enemies.filter(function (u) {
        if (tier && u.tier !== tier) return false;
        if (!needle) return true;
        var skillText = (u.skills || []).map(function (sk) { return sk.name + ' ' + sk.desc; }).join(' ');
        return (u.name + ' ' + u.tierLabel + ' ' + u.role + ' ' + u.summary + ' ' + skillText).toLowerCase().indexOf(needle) !== -1;
      });
      list.textContent = '';
      rows.forEach(function (u) { list.appendChild(enemyCard(u)); });
      if (status) status.textContent = '共 ' + rows.length + ' 种';
    }

    search.addEventListener('input', function () { q = search.value || ''; apply(); });
    apply();
  }

  function initMvpHeroes() {
    var host = document.getElementById('codex-mvp-heroes');
    if (!host || !DATA.mvpHeroes) return;
    var controls = document.getElementById('codex-mvp-heroes-controls');
    var status = document.getElementById('codex-mvp-heroes-status');

    var heroFactions = DATA.heroFactions || [];
    var heroFamilies = DATA.heroFamilies || [];
    var factionThesisById = {};
    heroFactions.forEach(function (f) { factionThesisById[f.id] = f.thesis; });

    var groupBy = 'faction';
    var selectedFaction = '';
    var selectedFamily = '';
    var q = '';

    var modeRow = el('div', 'wiki-pill-row');
    modeRow.setAttribute('role', 'group');
    modeRow.setAttribute('aria-label', '英雄分组方式');
    var modeItems = [['faction', '按派系分组'], ['family', '按家族分组'], ['flat', '平铺列表']];

    var factionRow = el('div', 'wiki-pill-row wiki-pill-row--scroll');
    factionRow.setAttribute('role', 'group');
    factionRow.setAttribute('aria-label', '按派系筛选');

    var familyRow = el('div', 'wiki-pill-row wiki-pill-row--scroll');
    familyRow.setAttribute('role', 'group');
    familyRow.setAttribute('aria-label', '按家族筛选');

    var search = el('input');
    search.type = 'search';
    search.id = 'codex-mvp-heroes-search';
    search.className = 'wiki-search-input';
    search.placeholder = '搜英雄 / 派系 / 家族 / 技能';
    search.setAttribute('aria-label', '筛选英雄');

    var factionCounts = {};
    DATA.mvpHeroes.forEach(function (h) {
      factionCounts[h.faction] = (factionCounts[h.faction] || 0) + 1;
    });

    function visibleFamilies() {
      if (!selectedFaction) return heroFamilies;
      return heroFamilies.filter(function (fam) { return fam.faction === selectedFaction; });
    }

    function syncControls() {
      modeRow.textContent = '';
      modeItems.forEach(function (pair) {
        modeRow.appendChild(pillButton(pair[1], groupBy === pair[0], function () {
          groupBy = pair[0];
          syncControls();
          apply();
        }));
      });

      factionRow.textContent = '';
      factionRow.appendChild(pillButton('全部 ' + DATA.mvpHeroes.length, selectedFaction === '', function () {
        selectedFaction = '';
        selectedFamily = '';
        syncControls();
        apply();
      }));
      heroFactions.forEach(function (f) {
        var cnt = factionCounts[f.id] || 0;
        var btn = pillButton(f.id + ' ' + cnt, selectedFaction === f.id, function () {
          selectedFaction = f.id;
          if (selectedFamily && !visibleFamilies().some(function (fam) { return fam.code === selectedFamily; })) {
            selectedFamily = '';
          }
          syncControls();
          apply();
        });
        btn.title = f.id + ' · ' + f.thesis;
        factionRow.appendChild(btn);
      });

      var famCounts = {};
      DATA.mvpHeroes.forEach(function (h) {
        if (selectedFaction && h.faction !== selectedFaction) return;
        famCounts[h.familyCode] = (famCounts[h.familyCode] || 0) + 1;
      });
      familyRow.textContent = '';
      familyRow.appendChild(pillButton('全部家族', selectedFamily === '', function () {
        selectedFamily = '';
        syncControls();
        apply();
      }));
      visibleFamilies().forEach(function (fam) {
        var cnt = famCounts[fam.code] || 0;
        var btn = pillButton(fam.name + ' ' + cnt, selectedFamily === fam.code, function () {
          selectedFamily = fam.code;
          syncControls();
          apply();
        });
        btn.title = fam.label + '（' + fam.faction + '）';
        familyRow.appendChild(btn);
      });
    }

    if (controls) controls.append(modeRow, factionRow, familyRow, search);
    syncControls();

    function apply() {
      var needle = q.trim().toLowerCase();
      var rows = DATA.mvpHeroes.filter(function (h) {
        if (selectedFaction && h.faction !== selectedFaction) return false;
        if (selectedFamily && h.familyCode !== selectedFamily) return false;
        if (!needle) return true;
        var skillsText = [h.talent.name, h.talent.desc].concat((h.chain || []).map(function (sk) { return sk.name + ' ' + sk.desc; })).join(' ');
        return [h.name, h.id, h.faction, h.factionThesis || '', h.familyId || '', h.familyName || '', h.summary || '', skillsText].join(' ').toLowerCase().indexOf(needle) !== -1;
      });

      host.textContent = '';
      var factionSet = {};
      var familySet = {};
      rows.forEach(function (h) {
        factionSet[h.faction] = true;
        familySet[h.familyCode || h.familyName] = true;
      });
      if (status) {
        status.textContent = '共 ' + rows.length + ' 名英雄 · ' + Object.keys(factionSet).length + ' 个派系 · ' + Object.keys(familySet).length + ' 个家族';
      }

      if (!rows.length) {
        host.appendChild(el('p', 'codex-status', '没有匹配的英雄，换个关键词或分类试试。'));
        return;
      }

      if (groupBy === 'flat') {
        var grid = el('div', 'mvp-hero-grid');
        rows.forEach(function (h) { grid.appendChild(mvpHeroCard(h)); });
        host.appendChild(grid);
        return;
      }

      if (groupBy === 'family') {
        var byFam = [];
        var famIndex = {};
        rows.forEach(function (h) {
          var key = h.familyCode || h.familyName || '99';
          if (famIndex[key] == null) {
            famIndex[key] = byFam.length;
            byFam.push({ key: key, title: (h.familyId ? h.familyId + ' · ' : '') + (h.familyName || '未归类'), faction: h.faction, heroes: [] });
          }
          byFam[famIndex[key]].heroes.push(h);
        });
        byFam.forEach(function (grp) {
          var sec = el('section', 'codex-group');
          var head = el('div', 'codex-group__head');
          head.appendChild(el('h3', null, grp.title));
          var meta = el('div', 'codex-group__meta');
          meta.appendChild(el('span', 'codex-chip codex-chip--accent', grp.faction));
          meta.appendChild(el('span', 'codex-chip', grp.heroes.length + ' 名'));
          head.appendChild(meta);
          sec.appendChild(head);
          var grid = el('div', 'mvp-hero-grid');
          grp.heroes.forEach(function (h) { grid.appendChild(mvpHeroCard(h)); });
          sec.appendChild(grid);
          host.appendChild(sec);
        });
        return;
      }

      var byFaction = [];
      var facIndex = {};
      rows.forEach(function (h) {
        var key = h.faction;
        if (facIndex[key] == null) {
          facIndex[key] = byFaction.length;
          byFaction.push({ faction: key, thesis: h.factionThesis || factionThesisById[key] || '', count: 0, families: [], famIndex: {} });
        }
        var fg = byFaction[facIndex[key]];
        fg.count += 1;
        var fkey = h.familyCode || h.familyName || '99';
        if (fg.famIndex[fkey] == null) {
          fg.famIndex[fkey] = fg.families.length;
          fg.families.push({ key: fkey, title: (h.familyId ? h.familyId + ' · ' : '') + (h.familyName || '未归类'), heroes: [] });
        }
        fg.families[fg.famIndex[fkey]].heroes.push(h);
      });
      byFaction.forEach(function (fg) {
        var sec = el('section', 'codex-group');
        var head = el('div', 'codex-group__head');
        head.appendChild(el('h3', null, fg.faction + (fg.thesis ? ' · ' + fg.thesis : '')));
        var meta = el('div', 'codex-group__meta');
        meta.appendChild(el('span', 'codex-chip', fg.families.length + ' 家族 · ' + fg.count + ' 名'));
        head.appendChild(meta);
        sec.appendChild(head);
        fg.families.forEach(function (fam) {
          var sub = el('div', 'codex-subgroup');
          sub.appendChild(el('h4', 'codex-subgroup__head', fam.title + '（' + fam.heroes.length + '）'));
          var grid = el('div', 'mvp-hero-grid');
          fam.heroes.forEach(function (h) { grid.appendChild(mvpHeroCard(h)); });
          sub.appendChild(grid);
          sec.appendChild(sub);
        });
        host.appendChild(sec);
      });
    }

    search.addEventListener('input', function () { q = search.value || ''; apply(); });
    apply();

    var hash = (location.hash || '').replace(/^#mvp-hero-/, '');
    if (hash && hash !== location.hash) {
      var target = document.getElementById('mvp-hero-' + hash);
      if (target) setTimeout(function () { target.scrollIntoView({ block: 'start' }); }, 0);
    }
  }

  function ruleStatusCard(s) {
    var art = el('article', 'codex-card codex-card--flat codex-rule-status-card');
    art.id = 'rule-status-' + s.id;
    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', s.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip codex-chip--' + s.group, s.groupLabel));
    meta.appendChild(el('span', 'codex-chip', s.dispelText));
    head.appendChild(meta);
    art.appendChild(head);
    art.appendChild(el('p', 'codex-card__signal', s.durationText + ' · ' + s.stackText));
    art.appendChild(el('p', 'codex-card__kv', s.detail));
    var srcText = (s.producedBy && s.producedBy.length) ? s.producedBy.join('、') : '当前技能池暂无直接产出';
    art.appendChild(el('p', 'codex-card__signal', '来源：' + srcText));
    if (s.readBy && s.readBy.length) {
      art.appendChild(el('p', 'codex-card__signal', '联动：' + s.readBy.join('、')));
    }
    return art;
  }

  function zoneCard(z) {
    var art = el('article', 'codex-card codex-card--flat codex-zone-card' + (z.implemented ? '' : ' codex-card--reserved'));
    art.id = 'zone-' + z.kind;
    var head = el('div', 'codex-card__head');
    head.appendChild(el('h3', 'codex-card__title', z.name));
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip ' + (z.implemented ? 'codex-chip--zone-live' : 'codex-chip--zone-reserved'), z.statusLabel));
    meta.appendChild(el('span', 'codex-chip', '标注「' + z.boardLabel + '」'));
    head.appendChild(meta);
    art.appendChild(head);
    art.appendChild(el('p', 'codex-card__signal', z.signalMatchText));
    art.appendChild(el('p', 'codex-card__kv', z.detail));
    var srcText = (z.producedBy && z.producedBy.length) ? z.producedBy.join('、') : '当前技能池暂未投放';
    art.appendChild(el('p', 'codex-card__signal', '铺设：' + srcText));
    if (z.readBy && z.readBy.length) {
      art.appendChild(el('p', 'codex-card__signal', '联动：' + z.readBy.join('、')));
    }
    return art;
  }

  function initStatuses() {
    var tbody = document.getElementById('codex-statuses-body');
    var cards = document.getElementById('codex-statuses-cards');
    if (!DATA.statuses) return;
    if (tbody) DATA.statuses.forEach(function (s) { tbody.appendChild(statusRow(s)); });
    if (cards) DATA.statuses.forEach(function (s) { cards.appendChild(statusCard(s)); });
    var status = document.getElementById('codex-statuses-status');
    var mvpCnt = DATA.statuses.filter(function (s) { return s.mvpImplemented; }).length;
    if (status) status.textContent = '共 ' + DATA.statuses.length + ' 个定义（MVP 已接入 ' + mvpCnt + ' 个）';
  }

  function initRuleStatuses() {
    var host = document.getElementById('codex-rule-statuses-cards');
    if (!host || !DATA.ruleStatuses) return;
    var controls = document.getElementById('codex-rule-statuses-controls');
    var status = document.getElementById('codex-rule-statuses-status');
    var group = '';
    var q = '';
    var pillRow = el('div', 'wiki-pill-row');
    pillRow.setAttribute('role', 'group');
    pillRow.setAttribute('aria-label', '规则状态分类筛选');
    var items = [
      ['', '全部 ' + DATA.ruleStatuses.length],
      ['buff', '正面增益 ' + DATA.ruleStatuses.filter(function (s) { return s.group === 'buff'; }).length],
      ['control', '控制 ' + DATA.ruleStatuses.filter(function (s) { return s.group === 'control'; }).length],
      ['debuff', '减益 ' + DATA.ruleStatuses.filter(function (s) { return s.group === 'debuff'; }).length],
      ['special', '特殊标记 ' + DATA.ruleStatuses.filter(function (s) { return s.group === 'special'; }).length],
    ];
    function syncPills() {
      pillRow.textContent = '';
      items.forEach(function (pair) {
        pillRow.appendChild(pillButton(pair[1], group === pair[0], function () {
          group = pair[0];
          syncPills();
          apply();
        }));
      });
    }
    syncPills();

    var search = el('input');
    search.type = 'search';
    search.className = 'wiki-search-input';
    search.placeholder = '搜状态名 / 规则 / 来源技能';
    search.setAttribute('aria-label', '筛选规则状态');
    if (controls) controls.append(pillRow, search);

    function apply() {
      var needle = q.trim().toLowerCase();
      var rows = DATA.ruleStatuses.filter(function (s) {
        if (group && s.group !== group) return false;
        if (!needle) return true;
        var text = [s.name, s.groupLabel, s.dispelText, s.summary, s.detail, (s.producedBy || []).join(' '), (s.readBy || []).join(' ')].join(' ');
        return text.toLowerCase().indexOf(needle) !== -1;
      });
      host.textContent = '';
      rows.forEach(function (s) { host.appendChild(ruleStatusCard(s)); });
      if (status) status.textContent = '共 ' + rows.length + ' 项';
    }

    search.addEventListener('input', function () { q = search.value || ''; apply(); });
    apply();
  }

  function initZones() {
    var host = document.getElementById('codex-zones-cards');
    if (!host || !DATA.zones) return;
    DATA.zones.forEach(function (z) { host.appendChild(zoneCard(z)); });
    var status = document.getElementById('codex-zones-status');
    var liveCnt = DATA.zones.filter(function (z) { return z.implemented; }).length;
    if (status) status.textContent = '共 ' + DATA.zones.length + ' 类格域（已实装 ' + liveCnt + ' 类，引擎预留 ' + (DATA.zones.length - liveCnt) + ' 类）';
  }

  function initLore() {
    var fh = document.getElementById('codex-factions');
    if (fh && DATA.factions) DATA.factions.forEach(function (f) { fh.appendChild(factionCard(f)); });
    var mh = document.getElementById('codex-families');
    if (mh && DATA.families) DATA.families.forEach(function (f) { mh.appendChild(familyCard(f)); });
  }

  initSkills();
  initEnemies();
  initMvpHeroes();
  initStatuses();
  initRuleStatuses();
  initZones();
  initLore();
})();
