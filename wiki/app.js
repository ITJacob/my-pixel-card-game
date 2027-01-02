/* ==========================================================================
   玩家 Wiki v3 · 唯一脚本
   1) SEARCH_INDEX：静态全站索引（唯一数据源，不 fetch，file:// 可用）
      结构固定：{title, page, anchor, keywords}
      page 为 slug（不带 .html）；anchor 含前导 #；只列定稿条目。
   2) 移动菜单：点任一导航项后移除 <details open> 自动收起
   3) 返回顶部：滚动超过一屏显示，点击平滑回顶（尊重 reduced-motion）
   4) scroll spy：IntersectionObserver 切换 TOC 当前项 aria-current
   ========================================================================== */

const SEARCH_INDEX = [
  /* ---- index ---- */
  { title: "把胜负押在开战前", page: "index", anchor: "#main", keywords: ["首页", "自动战斗构筑游戏", "玩法速查", "玩家 Wiki v3"] },
  { title: "从这里开始", page: "index", anchor: "#start", keywords: ["入口", "玩法总览", "战斗机制", "英雄与技能"] },
  { title: "五条地基", page: "index", anchor: "#foundations", keywords: ["地基", "五条", "README"] },
  { title: "局内纯观战", page: "index", anchor: "#foundations", keywords: ["观战", "纯观战", "不能操作", "Combat"] },
  { title: "决策前移", page: "index", anchor: "#foundations", keywords: ["整备期", "准备阶段", "战前决策"] },

  /* ---- gameplay ---- */
  { title: "一轮游戏是怎么走完的", page: "gameplay", anchor: "#main", keywords: ["玩法总览", "战役循环", "怎么玩"] },
  { title: "大循环五步", page: "gameplay", anchor: "#loop", keywords: ["开局", "对局", "结算", "整备", "下一轮", "五步"] },
  { title: "开局三选一", page: "gameplay", anchor: "#loop", keywords: ["三选一", "选英雄", "生命 10"] },
  { title: "结算与利息", page: "gameplay", anchor: "#loop", keywords: ["金币", "floor", "利息", "上限 5", "胜 3", "连胜"] },
  { title: "准备阶段六决策轴", page: "gameplay", anchor: "#setup-axes", keywords: ["准备阶段", "Setup", "决策轴", "编队", "格位"] },
  { title: "编队与格位", page: "gameplay", anchor: "#setup-axes", keywords: ["开局 1 人", "上场 1..4 人", "上限 4", "站位", "六边形格", "行与列"] },
  { title: "技能装配与升级", page: "gameplay", anchor: "#setup-axes", keywords: ["装配槽", "后继", "覆盖", "升级替换"] },
  { title: "观战阶段与四控件", page: "gameplay", anchor: "#spectate", keywords: ["倍速", "暂停", "跳过", "投降", "观战控件"] },
  { title: "意图预告与战报归因", page: "gameplay", anchor: "#spectate", keywords: ["下一手", "条件理由", "胜负手", "归因"] },
  { title: "生命与终局", page: "gameplay", anchor: "#endgame", keywords: ["生命", "失败计数", "双出口", "第 50 轮", "Boss"] },

  /* ---- mechanics ---- */
  { title: "一套机制，讲清战场、出手与确定性", page: "mechanics", anchor: "#main", keywords: ["战斗机制", "自动战斗机制"] },
  { title: "战场格盘", page: "mechanics", anchor: "#hex-field", keywords: ["格盘", "hex field", "九列十二行", "9×12", "54 格"] },
  { title: "两层分离", page: "mechanics", anchor: "#hex-field", keywords: ["逻辑层", "表现层", "even-r", "offset", "col row", "axial", "cube", "插值"] },
  { title: "格距", page: "mechanics", anchor: "#hex-field", keywords: ["HexDistance", "cube 距离", "格步数", "不是欧氏距离", "abs Δq"] },
  { title: "攻击距离", page: "mechanics", anchor: "#hex-field", keywords: ["Range", "射程", "封闭档", "1 3 4", "格数"] },
  { title: "阵线", page: "mechanics", anchor: "#hex-field", keywords: ["Line", "前排", "后排", "line=0", "line=1"] },
  { title: "压线推进", page: "mechanics", anchor: "#hex-field", keywords: ["后排落点", "本方半区", "lrow", "INV-14"] },
  { title: "占位扇面", page: "mechanics", anchor: "#hex-field", keywords: ["占位", "Occupied", "一格一单位", "破平", "相邻空格"] },
  { title: "粘滞目标", page: "mechanics", anchor: "#hex-field", keywords: ["索敌", "锁定", "targetLost", "失效重选", "INV-10"] },
  { title: "出手策略", page: "mechanics", anchor: "#band-five", keywords: ["Policy", "机会量表", "策略", "75"] },
  { title: "五档职能", page: "mechanics", anchor: "#band-five", keywords: ["band", "反制", "布设", "生产", "兑现", "基础", "优先级"] },
  { title: "裁决链", page: "mechanics", anchor: "#band-five", keywords: ["slotOrder", "分支定义序", "同 sink 互斥", "稳定序", "INV-06", "INV-09"] },
  { title: "机会授予", page: "mechanics", anchor: "#band-five", keywords: ["Opportunity", "机会", "量表", "tick 执行序", "rate"] },
  { title: "条件谓词", page: "mechanics", anchor: "#band-five", keywords: ["phase_is", "meter_compare", "六时段", "in_zone", "has_status", "target_selectable", "target_not_displaced", "ally_hp_below", "twin", "条件树", "chance 恒假"] },
  { title: "随机与确定性", page: "mechanics", anchor: "#determinism", keywords: ["确定性", "随机性", "seed", "种子", "可复现", "runSeed", "roundSeed"] },
  { title: "相位时钟", page: "mechanics", anchor: "#determinism", keywords: ["相位", "昼夜", "炼狱", "150 tick", "六时段", "50 拍", "10 秒", "黎明", "晨午", "正午", "傍晚", "夜晚", "深夜"] },
  { title: "可见集与意图预告", page: "mechanics", anchor: "#visible", keywords: ["Visible", "可见集", "意图预告", "移动目标格", "战报归因", "INV-08"] },

  /* ---- heroes ---- */
  { title: "MVP 英雄名册（按派系与家族分类）", page: "heroes", anchor: "#mvp-heroes", keywords: ["MVP", "派系", "家族", "分类", "专属链"] },
  { title: "英雄名册：开局 1 人、上场 1..4 人", page: "heroes", anchor: "#main", keywords: ["英雄图鉴", "基准实测", "开局 1 人", "1..4 人", "上限 4"] },
  { title: "先说口径", page: "heroes", anchor: "#baseline", keywords: ["基准实测", "字段读法", "play/src/sim/content", "legacy.ts"] },
  { title: "英雄·壹至肆汇总数值表", page: "heroes", anchor: "#hero-cards", keywords: ["英雄一", "英雄二", "英雄三", "英雄四", "HP", "atk", "rate", "射程", "数值表", "出处"] },
  { title: "阵容思想", page: "heroes", anchor: "#team", keywords: ["换人", "对策", "替补换人", "1..4 人", "不为对策开第五槽"] },

  /* ---- enemies ---- */
  { title: "敌方图鉴：21 种独立单位", page: "enemies", anchor: "#main", keywords: ["敌方", "怪物", "小怪", "精英", "Boss", "双选", "高危", "赏金"] },
  { title: "遭遇与双选规则", page: "enemies", anchor: "#encounter-rules", keywords: ["常规", "高危", "中段 Boss", "终局 Boss", "6 敌", "赏金"] },
  { title: "敌方单位一览", page: "enemies", anchor: "#enemy-codex", keywords: ["敌方单位", "小怪", "精英", "Boss", "技能"] },
  /* ---- skills ---- */
  { title: "一张技能就是一套出手声明", page: "skills", anchor: "#main", keywords: ["技能系统", "SkillDef", "技能是什么"] },
  { title: "技能是什么", page: "skills", anchor: "#what-is-skill", keywords: ["独立资产", "行为", "缺省出手策略", "不是第五类资产"] },
  { title: "SkillDef 字段表", page: "skills", anchor: "#fields", keywords: ["字段", "displayName", "dmg", "cd", "cost", "prerequisite", "describe", "defaultPolicy"] },
  { title: "基准数值锚点", page: "skills", anchor: "#baseline-stats", keywords: ["t1", "t2", "t3", "t4", "22 19 30 18", "天赋数值"] },
  { title: "独立天赋与 4 个装配槽", page: "skills", anchor: "#slots", keywords: ["天赋槽", "独立天赋", "装配槽", "slotOrder", "槽位号", "四个装配槽"] },
  { title: "4 格共享商店与自由重练", page: "skills", anchor: "#slots", keywords: ["Upgrade", "后继", "前置", "覆盖", "重练", "共享商店", "刷新商店", "英雄招募", "不新增第五槽"] },
  { title: "链层", page: "skills", anchor: "#slots", keywords: ["Tier", "L0", "L1", "L2", "L3+", "不是稀有度层"] },
  { title: "稀有度与评分", page: "skills", anchor: "#rarity", keywords: ["稀有度", "评分", "8 维", "权重", "地板 24", "分数域"] },
  { title: "稀有度区间", page: "skills", anchor: "#rarity", keywords: ["T1", "T2", "T3", "T4", "T5", "半开区间", "lo ≤ s", "常备", "孤本"] },

  /* ---- effects ---- */
  { title: "命中之后，到底写入了什么", page: "effects", anchor: "#main", keywords: ["效果闭集", "效果类型", "写入"] },
  { title: "先定性：什么是闭集", page: "effects", anchor: "#closed-set", keywords: ["封闭枚举", "机制动词", "不抬倍率", "EffectSet"] },
  { title: "实装效果动词逐条", page: "effects", anchor: "#five-types", keywords: ["damage", "displace", "hex_zone", "mark", "mount_status", "gauge_shift", "heal", "reflect_dmg", "detonate_category", "swap", "九类"] },
  { title: "damage 伤害", page: "effects", anchor: "#damage", keywords: ["伤害", "HP", "结算期落账", "折价", "tick 边界失活"] },
  { title: "displace 位移", page: "effects", anchor: "#displace", keywords: ["位移", "推拉", "目标格坐标", "相邻六格", "格距", "下一 tick 移动阶段"] },
  { title: "hex_zone 格域", page: "effects", anchor: "#hex-zone", keywords: ["格域", "格集合", "剩余 tick", "不直接结算伤害", "in_zone"] },
  { title: "mark 标记", page: "effects", anchor: "#mark", keywords: ["标记", "状态标记", "未注册类别恒假", "has_category"] },
  { title: "gauge_shift 量表变化", page: "effects", anchor: "#gauge-shift", keywords: ["量表", "能量", "CD", "不写 HP", "受击回能"] },
  { title: "两条关键纪律", page: "effects", anchor: "#discipline", keywords: ["命中集", "target", "shape", "只收窄不扩张", "只解析一次"] },

  /* ---- statuses ---- */
  { title: "状态是「什么时候再写一次」的持有者", page: "statuses", anchor: "#main", keywords: ["状态机制", "StatusDef", "触发时点"] },
  { title: "状态与效果的区别", page: "statuses", anchor: "#boundary", keywords: ["写什么", "何时再写", "不写在技能 effects 上", "自治触发"] },
  { title: "StatusDef 字段", page: "statuses", anchor: "#fields", keywords: ["字段", "category", "duration", "maxStacks", "stackPolicy", "trigger"] },
  { title: "六个触发时点", page: "statuses", anchor: "#triggers", keywords: ["on_applied", "on_opportunity", "on_damaged", "on_tick", "on_expire", "on_kill"] },
  { title: "duration 与 stacks", page: "statuses", anchor: "#lifecycle", keywords: ["持续", "叠层", "生命周期", "tick 边界", "StatusYield", "√n"] },
  { title: "规则状态图鉴", page: "statuses", anchor: "#rule-status-codex", keywords: ["规则状态", "正面增益", "控制", "减益", "特殊标记", "护盾", "迅捷", "碎甲", "免控护膜", "强击", "导雷", "凝滞"] },
  { title: "格域图鉴", page: "statuses", anchor: "#zone-codex", keywords: ["格域图鉴", "猎场格域", "日耀格域", "灼蚀格域", "庇护格域", "阻挡地形", "敌我叠格", "阵营隔离"] },

  /* ---- glossary ---- */
  { title: "文档里的词，在这里说人话", page: "glossary", anchor: "#main", keywords: ["术语表", "通用语言", "速查", "00 §二"] },
  { title: "时间与流程", page: "glossary", anchor: "#time", keywords: ["对局", "轮", "战役", "整备阶段", "准备阶段", "生命", "情报"] },
  { title: "资产与装配", page: "glossary", anchor: "#assets", keywords: ["SkillDef", "StatusDef", "结算批", "天赋槽", "前置链", "链层"] },
  { title: "出手与效果", page: "glossary", anchor: "#action", keywords: ["机会", "效果闭集", "条件树", "sink", "档位", "槽位序", "格距"] },
  { title: "战场与信息", page: "glossary", anchor: "#field", keywords: ["格位", "阵线", "攻击距离", "占位", "粘滞目标", "可见集", "意图预告"] },
  { title: "对局 Battle", page: "glossary", anchor: "#battle", keywords: ["battle", "一次自动战斗", "Setup", "Ended"] },
  { title: "轮 Round", page: "glossary", anchor: "#round", keywords: ["round", "对局加结算加整备", "编号即层"] },
  { title: "战役 Run", page: "glossary", anchor: "#run", keywords: ["run", "一整条循环", "开局到终局"] },
  { title: "整备阶段 Prep", page: "glossary", anchor: "#prep", keywords: ["prep", "看情报", "买英雄", "买技能", "调站位", "刷新"] },
  { title: "准备阶段 Setup", page: "glossary", anchor: "#setup", keywords: ["setup", "编队", "格位", "技能装配", "冻结快照"] },
  { title: "技能定义 SkillDef", page: "glossary", anchor: "#skill-def", keywords: ["skilldef", "技能资产", "target", "shape", "effects"] },
  { title: "状态定义 StatusDef", page: "glossary", anchor: "#status-def", keywords: ["statusdef", "状态资产", "trigger", "触发时点"] },
  { title: "结算批 TargetBatch", page: "glossary", anchor: "#target-batch", keywords: ["targetbatch", "命中集", "批级口径"] },
  { title: "天赋槽", page: "glossary", anchor: "#talent-slot", keywords: ["独立天赋", "不占装配槽", "随英雄自带", "不可替换", "链根"] },
  { title: "前置链 Prereq", page: "glossary", anchor: "#prereq", keywords: ["prereq", "链族谱", "链内上一级", "刷新池"] },
  { title: "升级替换 Upgrade", page: "glossary", anchor: "#upgrade", keywords: ["upgrade", "后继", "前置移出", "四个装配槽"] },
  { title: "链层 Tier", page: "glossary", anchor: "#tier", keywords: ["tier", "L0 L1 L2 L3", "结构位置"] },
  { title: "链深 Depth", page: "glossary", anchor: "#depth", keywords: ["depth", "升级次数", "不额外占槽"] },
  { title: "出手策略 Policy", page: "glossary", anchor: "#policy", keywords: ["policy", "分支组", "值对象", "不是 AI 权重"] },
  { title: "分支 Branch", page: "glossary", anchor: "#branch", keywords: ["branch", "条件", "档位", "sink", "候选出手"] },
  { title: "机会 Opportunity", page: "glossary", anchor: "#opportunity", keywords: ["opportunity", "量表攒满", "出手资格"] },
  { title: "效果闭集 EffectSet", page: "glossary", anchor: "#effect-set", keywords: ["effectset", "封闭枚举", "不写自由表达式"] },
  { title: "条件树 Cond", page: "glossary", anchor: "#cond", keywords: ["cond", "all_of", "any_of", "not", "谓词"] },
  { title: "选择权 sink", page: "glossary", anchor: "#sink", keywords: ["sink", "占用标识", "同 sink 一次机会一条"] },
  { title: "档位 band", page: "glossary", anchor: "#band", keywords: ["band", "五档", "反制 布设 生产 兑现 基础"] },
  { title: "槽位序 slotOrder", page: "glossary", anchor: "#slot-order", keywords: ["slotorder", "破平序", "槽位号", "天赋恒最先"] },
  { title: "格距 HexDistance", page: "glossary", anchor: "#hex-distance", keywords: ["hexdistance", "cube", "最少步数", "不是欧氏距离"] },
  { title: "格位 Hex", page: "glossary", anchor: "#hex", keywords: ["hex", "offset", "col row", "even-r", "q r", "逻辑地址", "不是像素坐标"] },
  { title: "阵线 Line", page: "glossary", anchor: "#line", keywords: ["line", "前排后排", "Setup 冻结", "本方半区"] },
  { title: "攻击距离 Range", page: "glossary", anchor: "#range", keywords: ["range", "单位固有格数", "封闭档", "不是像素半径"] },
  { title: "占位 Occupied", page: "glossary", anchor: "#occupied", keywords: ["occupied", "一格一单位", "即时更新", "不是角度槽"] },
  { title: "粘滞目标", page: "glossary", anchor: "#sticky-target", keywords: ["失效重选", "锁定目标", "不是每 tick 重算"] },
  { title: "可见集 Visible", page: "glossary", anchor: "#visible-set", keywords: ["visible", "快照上界", "不含隐藏状态", "不含插值"] },
  { title: "意图预告", page: "glossary", anchor: "#intent", keywords: ["下一机会", "条件理由", "移动目标格", "不是特效预播放"] },
  { title: "战报归因", page: "glossary", anchor: "#battle-report", keywords: ["事件流", "哪条条件决定胜负", "不是伤害统计表"] },
  { title: "折价伤害", page: "glossary", anchor: "#discounted-damage", keywords: ["折价", "群伤", "ring", "line", "期望总伤"] },
  { title: "夜相位", page: "glossary", anchor: "#night-phase", keywords: ["夜相位", "昼夜", "150 tick", "phase_is"] },
  { title: "独立敌对池 Enemies", page: "glossary", anchor: "#enemy-system", keywords: ["独立敌对池", "小怪", "精英", "Boss", "21 种", "6 敌"] },
  { title: "六时段时序", page: "glossary", anchor: "#time-of-day", keywords: ["六时段", "黎明", "晨午", "正午", "傍晚", "夜晚", "深夜", "50 拍", "10 秒"] },
  { title: "时间步 tick", page: "glossary", anchor: "#tick", keywords: ["tick", "一拍", "200ms", "最小时间步"] },
  { title: "不变量摘要", page: "glossary", anchor: "#invariants", keywords: ["INV-01", "INV-14", "不变量", "门槛"] }
];

(function () {
  'use strict';

  var PAGE_LABEL = {
    index: '首页', gameplay: '玩法总览', mechanics: '战斗机制', heroes: '英雄', enemies: '敌方',
    skills: '技能', effects: '效果', statuses: '状态', glossary: '术语表'
  };
  var PAGE_GROUP = {
    index: '入口',
    gameplay: '读懂设计', mechanics: '读懂设计', skills: '读懂设计', heroes: '读懂设计', enemies: '读懂设计',
    effects: '随时查', statuses: '随时查', glossary: '随时查'
  };

  /* ---------- 实体索引：从 entities.js 动态并入（88 技能 / 16 英雄 / 21 敌方 / 29 状态 / 5 格域 + 派系/家族） ---------- */
  var ALL_INDEX = SEARCH_INDEX.slice();
  var E = window.WIKI_ENTITIES;
  if (E) {
    (E.skills || []).forEach(function (s) {
      ALL_INDEX.push({ title: s.name, page: 'skills', anchor: '#skill-' + s.id, keywords: [s.faction, s.family, s.policy, s.playerDesc || ''].concat(s.effects || []) });
    });
    (E.mvpHeroes || []).forEach(function (h) {
      ALL_INDEX.push({ title: h.name, page: 'heroes', anchor: '#mvp-hero-' + h.id, keywords: [h.faction, h.familyId || '', h.familyName || '', h.line, h.summary, h.talent.name] });
    });
    (E.enemies || []).forEach(function (e) {
      var skillNames = (e.skills || []).map(function (sk) { return sk.name; });
      ALL_INDEX.push({ title: e.name, page: 'enemies', anchor: '#enemy-' + e.id, keywords: [e.tierLabel, e.lineLabel, e.roleLabel || ''].concat(skillNames) });
    });
    (E.statuses || []).forEach(function (s) {
      ALL_INDEX.push({ title: s.name, page: 'statuses', anchor: '#status-codex', keywords: [s.category, s.producedBy, s.trigger, s.triggerLabel || ''] });
    });
    (E.ruleStatuses || []).forEach(function (s) {
      ALL_INDEX.push({ title: s.name, page: 'statuses', anchor: '#rule-status-' + s.id, keywords: [s.groupLabel, s.dispelText, s.summary].concat(s.producedBy || []) });
    });
    (E.zones || []).forEach(function (z) {
      ALL_INDEX.push({ title: z.name, page: 'statuses', anchor: '#zone-' + z.kind, keywords: [z.statusLabel, z.boardLabel, z.summary].concat(z.producedBy || []) });
    });
    (E.factions || []).forEach(function (f) {
      ALL_INDEX.push({ title: f.name, page: 'heroes', anchor: '#faction-codex', keywords: [f.thesis] });
    });
    (E.families || []).forEach(function (f) {
      ALL_INDEX.push({ title: f.name, page: 'heroes', anchor: '#family-codex', keywords: [f.thesis] });
    });
  }

  /* ---------- 搜索 ---------- */
  var input = document.getElementById('site-search');
  var results = document.getElementById('search-results');
  var activeIndex = -1;
  var hits = [];

  function hideResults() {
    if (!results) return;
    results.hidden = true;
    results.textContent = '';
    if (input) input.setAttribute('aria-expanded', 'false');
    activeIndex = -1;
    hits = [];
  }

  function appendHighlight(node, text, query) {
    var lower = text.toLowerCase();
    var needle = query.toLowerCase();
    var from = 0;
    var at;
    if (!needle) { node.textContent = text; return; }
    while ((at = lower.indexOf(needle, from)) !== -1) {
      if (at > from) node.appendChild(document.createTextNode(text.slice(from, at)));
      var mark = document.createElement('mark');
      mark.textContent = text.slice(at, at + needle.length);
      node.appendChild(mark);
      from = at + needle.length;
    }
    if (from < text.length) node.appendChild(document.createTextNode(text.slice(from)));
  }

  function setActive(next) {
    var items = results ? results.querySelectorAll('.search-result') : [];
    if (!items.length) return;
    activeIndex = (next + items.length) % items.length;
    for (var i = 0; i < items.length; i++) {
      items[i].setAttribute('aria-selected', i === activeIndex ? 'true' : 'false');
    }
    items[activeIndex].scrollIntoView({ block: 'nearest' });
  }

  function runSearch() {
    if (!input || !results) return;
    var query = input.value.trim();
    if (query.length < 2) { hideResults(); return; }

    var lower = query.toLowerCase();
    hits = ALL_INDEX.filter(function (item) {
      if (item.title.toLowerCase().indexOf(lower) !== -1) return true;
      return item.keywords.some(function (k) { return String(k || "").toLowerCase().indexOf(lower) !== -1; });
    });

    results.textContent = '';
    if (!hits.length) {
      var empty = document.createElement('li');
      empty.className = 'search-empty';
      empty.setAttribute('role', 'option');
      var tip = document.createElement('span');
      tip.textContent = '未找到，试试术语表 · ';
      var link = document.createElement('a');
      link.href = 'glossary.html';
      link.textContent = '打开术语表';
      empty.appendChild(tip);
      empty.appendChild(link);
      results.appendChild(empty);
    } else {
      hits.forEach(function (item, i) {
        var li = document.createElement('li');
        li.className = 'search-result';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        li.tabIndex = -1;
        var title = document.createElement('div');
        title.className = 'result-title';
        appendHighlight(title, item.title, query);
        var meta = document.createElement('div');
        meta.className = 'result-meta';
        meta.textContent = (PAGE_GROUP[item.page] ? PAGE_GROUP[item.page] + ' · ' : '')
          + (PAGE_LABEL[item.page] || item.page) + ' · ' + item.anchor;
        li.appendChild(title);
        li.appendChild(meta);
        li.addEventListener('click', function () {
          location.href = item.page + '.html' + item.anchor;
        });
        results.appendChild(li);
      });
    }
    results.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    activeIndex = -1;
  }

  if (input && results) {
    input.addEventListener('input', runSearch);
    input.addEventListener('keydown', function (event) {
      if (results.hidden || !hits.length) return;
      if (event.key === 'ArrowDown') { event.preventDefault(); setActive(activeIndex + 1); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(activeIndex - 1); }
      else if (event.key === 'Enter' && activeIndex >= 0) {
        event.preventDefault();
        location.href = hits[activeIndex].page + '.html' + hits[activeIndex].anchor;
      } else if (event.key === 'Escape') { hideResults(); }
    });
    document.addEventListener('click', function (event) {
      if (!event.target.closest('.search')) hideResults();
    });
  }

  /* ---------- 移动菜单：点选后自动收起 ---------- */
  var navMenu = document.querySelector('.nav-menu');
  document.querySelectorAll('.nav-menu-panel a').forEach(function (link) {
    link.addEventListener('click', function () {
      if (navMenu) navMenu.removeAttribute('open');
    });
  });

  /* ---------- 页内目录：桌面展开、非桌面折叠，点选后收起 ---------- */
  var tocQuery = window.matchMedia('(min-width:1024px)');
  function syncToc() {
    document.querySelectorAll('.toc').forEach(function (toc) { toc.open = tocQuery.matches; });
  }
  syncToc();
  if (tocQuery.addEventListener) tocQuery.addEventListener('change', syncToc);
  else if (tocQuery.addListener) tocQuery.addListener(syncToc);
  document.querySelectorAll('.toc').forEach(function (toc) {
    toc.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () { if (!tocQuery.matches) toc.open = false; });
    });
  });

  /* ---------- scroll spy ---------- */
  var tocLinks = document.querySelectorAll('.toc a[href^="#"]');
  var linkById = {};
  tocLinks.forEach(function (link) { linkById[link.getAttribute('href').slice(1)] = link; });
  var watched = Object.keys(linkById)
    .map(function (id) { return document.getElementById(id); })
    .filter(Boolean);
  if ('IntersectionObserver' in window && watched.length) {
    var visible = {};
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) visible[entry.target.id] = true;
        else delete visible[entry.target.id];
      });
      for (var i = 0; i < watched.length; i++) {
        if (visible[watched[i].id]) {
          tocLinks.forEach(function (link) { link.removeAttribute('aria-current'); });
          linkById[watched[i].id].setAttribute('aria-current', 'location');
          break;
        }
      }
    }, { rootMargin: '-88px 0px -65% 0px', threshold: 0 });
    watched.forEach(function (section) { observer.observe(section); });
  }

  /* ---------- 返回顶部 ---------- */
  var toTop = document.querySelector('.to-top');
  if (toTop) {
    var reduceMotion = window.matchMedia('(prefers-reduced-motion:reduce)');
    function toggleTop() { toTop.classList.toggle('is-visible', window.scrollY > window.innerHeight); }
    window.addEventListener('scroll', toggleTop, { passive: true });
    toggleTop();
    toTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    });
  }
})();
