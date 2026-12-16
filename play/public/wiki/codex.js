'use strict';
// 图鉴渲染器：读取 entities.js（window.WIKI_ENTITIES），按页渲染技能/状态/派系/家族卡。
// 零依赖、零 fetch：数据同目录内嵌，file:// 双击可用。304 卡分批渲染（每批 40）避免一次性巨量 DOM。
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

  function pendingBadge() {
    var s = el('span', 'pending');
    var p = el('span', 'pending-pip');
    p.setAttribute('aria-hidden', 'true');
    p.textContent = '◆';
    s.appendChild(p);
    s.appendChild(document.createTextNode('待量'));
    return s;
  }

  function cite(src) {
    var c = el('cite', 'source');
    c.textContent = src;
    return c;
  }

  // ---- 单张技能卡 ----
  function skillCard(s) {
    var art = el('article', 'codex-card');
    art.id = 'skill-' + s.id;

    var head = el('div', 'codex-card__head');
    var name = el('h3', 'codex-card__title');
    name.textContent = s.name;
    head.appendChild(name);
    var meta = el('div', 'codex-card__meta');
    meta.appendChild(el('span', 'codex-chip', s.faction));
    meta.appendChild(el('span', 'codex-chip', s.family));
    head.appendChild(meta);
    art.appendChild(head);

    if (s.signal) {
      var sig = el('p', 'codex-card__signal');
      sig.appendChild(el('strong', null, '共同信号：'));
      sig.appendChild(document.createTextNode(s.signal));
      art.appendChild(sig);
    }

    var desc = el('p', 'codex-card__desc');
    desc.textContent = s.describe;
    art.appendChild(desc);

    var fx = el('div', 'codex-card__fx');
    fx.appendChild(el('span', 'codex-card__fx-label', '效果'));
    (s.effects.length ? s.effects : ['—']).forEach(function (e) {
      fx.appendChild(el('span', 'codex-chip codex-chip--accent', e));
    });
    if (s.prereq) fx.appendChild(el('span', 'codex-chip', '前置：' + s.prereq));
    art.appendChild(fx);

    var nums = el('div', 'codex-card__nums');
    var pairs = [['伤害', s.dmg], ['冷却', s.cd + ' tick'], ['能量', s.cost], ['吟唱', s.castTime + ' tick']];
    pairs.forEach(function (p) {
      var cell = el('span', 'codex-num');
      cell.appendChild(el('span', 'codex-num__k', p[0] + ' '));
      cell.appendChild(el('strong', 'codex-num__v', String(p[1])));
      nums.appendChild(cell);
    });
    nums.appendChild(pendingBadge());
    art.appendChild(nums);

    var foot = el('div', 'codex-card__foot');
    foot.appendChild(el('span', null, '缺省策略：' + s.policy));
    foot.appendChild(cite('skill-defs.cjs'));
    art.appendChild(foot);
    return art;
  }

  // ---- 单张状态行 ----
  function statusRow(s) {
    var tr = el('tr');
    var th = el('th');
    th.setAttribute('scope', 'row');
    th.textContent = s.name;
    tr.appendChild(th);
    [s.category, s.duration + ' tick', s.maxStacks, s.stackPolicy, s.trigger, s.producedBy].forEach(function (v) {
      tr.appendChild(el('td', null, String(v)));
    });
    var td = el('td');
    td.appendChild(pendingBadge());
    tr.appendChild(td);
    return tr;
  }

  // ---- 派系卡 ----
  function factionCard(f) {
    var art = el('article', 'codex-card codex-card--flat');
    var name = el('h3', 'codex-card__title');
    name.textContent = f.name;
    art.appendChild(name);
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
    var name = el('h3', 'codex-card__title');
    name.textContent = f.name;
    art.appendChild(name);
    var sub = el('p', 'codex-card__signal');
    sub.textContent = f.thesis;
    art.appendChild(sub);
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
    var selectLabel = el('span', null, '按派系筛选 ');
    select.appendChild(selectLabel);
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
    search.setAttribute('aria-label', '在 304 张技能卡中筛选');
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
        return (s.name + ' ' + s.describe + ' ' + s.effects.join(' ')).toLowerCase().indexOf(q) !== -1;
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

  // ---- 状态图鉴 ----
  function initStatuses() {
    var tbody = document.getElementById('codex-statuses-body');
    if (!tbody || !DATA.statuses) return;
    DATA.statuses.forEach(function (s) { tbody.appendChild(statusRow(s)); });
    var status = document.getElementById('codex-statuses-status');
    if (status) status.textContent = '共 ' + DATA.statuses.length + ' 个状态条目';
  }

  // ---- 派系 / 家族图鉴 ----
  function initLore() {
    var fh = document.getElementById('codex-factions');
    if (fh && DATA.factions) DATA.factions.forEach(function (f) { fh.appendChild(factionCard(f)); });
    var mh = document.getElementById('codex-families');
    if (mh && DATA.families) DATA.families.forEach(function (f) { mh.appendChild(familyCard(f)); });
  }

  initSkills();
  initStatuses();
  initLore();
})();
