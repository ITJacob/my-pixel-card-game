'use strict';

const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '../..');
const PLAY_ROOT = path.join(ROOT, 'play');

function loadRuntimeSources() {
  const ts = require(path.join(PLAY_ROOT, 'node_modules/typescript'));
  const oldTsLoader = require.extensions['.ts'];
  const oldResolve = Module._resolveFilename;

  require.extensions['.ts'] = (mod, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    const output = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: filename,
    }).outputText;
    mod._compile(output, filename);
  };
  Module._resolveFilename = function resolveWithTs(request, ...args) {
    try {
      return oldResolve.call(this, request, ...args);
    } catch (error) {
      if (typeof request === 'string' && request.endsWith('.js')) {
        return oldResolve.call(this, `${request.slice(0, -3)}.ts`, ...args);
      }
      throw error;
    }
  };

  try {
    const content = require(path.join(PLAY_ROOT, 'src/sim/content/index.ts'));
    const mvpRaw = require(path.join(PLAY_ROOT, 'src/sim/content/mvp.ts'));
    const labels = require(path.join(PLAY_ROOT, 'src/view/labels.ts'));
    const codexMeta = require(path.join(PLAY_ROOT, 'src/view/codex-meta.ts'));
    const heroTaxonomyMod = require(path.join(PLAY_ROOT, 'src/view/hero-taxonomy.ts'));
    const resonances = require(path.join(PLAY_ROOT, 'src/sim/resonances.ts'));
    const policy = require(path.join(PLAY_ROOT, 'src/sim/policy.ts'));
    const describe = require(path.join(PLAY_ROOT, 'src/sim/describe.ts'));
    const statuses = require(path.join(PLAY_ROOT, 'src/sim/statuses.ts'));
    const targeting = require(path.join(PLAY_ROOT, 'src/sim/targeting.ts'));
    const runCatalog = require(path.join(PLAY_ROOT, 'src/run/catalog.ts'));
    const runConfig = require(path.join(PLAY_ROOT, 'src/run/config.ts'));
    return { content, mvpRaw, labels, codexMeta, heroTaxonomyMod, resonances, policy, describe, statuses, targeting, runCatalog, runConfig };
  } finally {
    if (oldTsLoader) require.extensions['.ts'] = oldTsLoader;
    else delete require.extensions['.ts'];
    Module._resolveFilename = oldResolve;
  }
}

const EFFECT_CN = {
  damage: '伤害', displace: '位移', hex_zone: '格域', mark: '标记', mount_status: '状态挂载',
  gauge_shift: '量表', heal: '治疗', shield: '护盾', reflect_dmg: '反震', detonate_category: '类别引爆',
  spread_status: '传染', amplify_stacks: '催化', self_damage: '自损', cadence_shift: '节拍', leap: '跃迁',
  cleanse: '净化', strip: '驱散', summon: '召唤', detonate_summon: '引爆召唤物', settle_bank: '贴现清算', switch_stance: '切换姿态',
  steal_buff: '窃取增益', transfer_debuff: '转嫁负面', steal_gauge: '窃取量表', steal_atk: '窃取攻击', advance_clock: '催钟',
};

const STACK_POLICY_CN = {
  refresh: '刷新持续并叠层',
  independent: '独立叠层、满额续期',
};

const TRIGGER_LABEL = {
  on_applied: '挂载时',
  on_opportunity: '出手机会',
  on_damaged: '受击时',
  on_tick: '周期计时',
  on_expire: '到期时',
  on_kill: '击杀时',
  on_death: '阵亡时',
  on_skill_cast: '施法时',
  on_sustain: '回血/套盾时',
  on_ally_attack: '队友攻击时',
  on_ally_damaged: '队友受击时',
};

const POLICY_NAMES = {
  always: '常击', night_shadow: '深夜兑现', peril: '危急反制', twin: '双相裁决',
};

const POLICY_FAMILY = {
  peril: '危急反制签名', night_shadow: '深夜兑现签名', in_zone: '格域联动签名', has_mark: '标记兑现签名',
  distance_band: '距离带签名', on_kill: '击杀窗口签名', facing_is: '共线空间签名', surrounded: '合围空间签名',
  enemy_charging: '蓄力反制签名', has_status: '状态持有签名', meter_compare: '量表阈值签名',
  hp_percent: '血量阈值签名', phase_is: '相位条件签名', always: '常击签名',
};

const HERO_SUMMARY = {
  h04A: '前排跃迁刺客链（刺客归位）：天赋影步切入无视射程直跳最远敌人身旁并锁定；L2 匿影脱身进入 6 拍潜行（敌方单体索敌跳过自身并作废锁定自身的吟唱，仍受范围伤害）并自拉条 20；L3 卸刃断势施加 6 拍缴械（禁止普攻）并抽能 -2；L4 孤影绝杀在潜行或目标缴械时破隐背刺（孤立 +16、缴械 +10）并解除自身潜行。',
  h04B: '前排魅惑控制链（启用备选区 T3-02「魅惑」）：射程 2，天赋迷心低语挂 4 拍魅惑并自回能 +1；L2 镜影脱身在目标已魅惑或自身血量低于 75% 时进入 4 拍潜行、获 20 盾并自拉条 +15；L3 煽风点火对已魅惑目标打出 32 伤并挂魅惑 4 拍、易伤 6 拍、主动给敌方拉条 +18 逼其更快误伤队友；L4 欢愉狂宴公开吟唱 1 拍环爆至多 3 敌（魅惑 +12），群体挂魅惑 4 拍与碎甲 6 拍。',
  h05A: '后排四响穿盾狙击链（启用备选区 §八 #9 节拍收割）：射程 4，天赋测距校准挂 6 拍易伤并额外推进节拍 +1；L2 后撤卡距击退近敌 1 格并自拉条 +18、回能 +1；L3 第四响·穿甲在满 3 层节拍或目标被围困时打出 34 点无视护盾伤害（易伤 +12）并挂 6 拍重伤；L4 终幕点杀公开吟唱 1 拍轰出 46 点无视护盾伤害（孤立 +12），若击杀敌人立即重置本技能冷却、返还 3 点能量、自拉条 +35 并回填节拍至 2 层。',
  h05B: '中距猎场围困链（4 独立档位，去除易伤）：天赋圈定猎场 2 费铺格域；L2 合围绞索 2 费拉拽 1 格并围困定身；L3 猎场贯刺在目标被围困或共轴时 7 格直线均摊 72 伤并退条 -12；L4 终幕围杀（b:0，吟唱 2 拍）在围困或射程内 ≥2 敌时环爆 84（围困 +24）、群体围困并回能 +1。',
  h14A: '远程养命单链（昼夜双形态）：st_dawn 独立计时不重置救命倒计时；天赋与 L2 降至 2 费适配紧凑能量，L2 护药温汤治疗 18 并套盾 24 护过成熟窗，L3 月华药矢打 28 并挂 6 拍虚弱压制敌方输出、自拉条 10 与回能 +1，L4 满月反哺白天压制反哺最低血队友、黑夜给至多 3 名队友套群盾推条并供能（炼狱环境内仍照常昼夜切换）。',
  h14B: '远程薄葬急救链（以血养命·友方锁血）：天赋放血熬药自扣 14 血换对敌 14 伤、最低血队友 16 盾与自身量表 +10/能量 +1；L2 净血回春先净化 1 个负面（额外回 10 血）再回 22 血并挂 5 拍坚壁；L3 血月借命打 22 + 已损生命 25% 并给最低血队友回 18 血与 6 拍强击；L4 薄葬续命瞬发净化并挂 7 拍锁血不死（最低锁 1 血）、量表 +25 与能量 +2。',
  h15A: '前排护盾嘲讽与沃土庇护坦（正式接收「庇护格域」，补齐派系·柒友方滋养）：天赋 2 费扎根套 18 盾；L2 根墙引火 2 费震伤 2 格至多 3 敌、嘲讽 8 拍并套 22 盾；L3 沃土生根在场上无己方庇护格域时震伤周围 1 格（39 均摊，嘲讽 +10）并在自身脚下铺设持续 12 拍的庇护格域（每 4 拍回血 10，重伤减半）；L4 磐石盾撞在护盾至少 20 点时轰出 20 + 护盾 100% 重击并眩晕 4 拍。',
  h21A: '中距欲望毒燃传染链（接入敌方施法计价）：天赋与 L2 降至 2 费；L2 腐水漫溢叠层并传染周围 1 格至多 2 敌；L3 贪欲发酵仅在目标带污水且近 6 拍施放过技能或天赋时打 18 伤、令污水翻倍（封顶 5 层）并抽能 -1、自回能 +1；L4 仓爆清算在至少 3 层污水时环形引爆（12 + 每层 14）。',
  h22A: '前排双形态狼首吸血战士（启用备选区 §八 #10 自治变身态，11/11 自治状态全现役回归）：常态 3 格链枷控距；天赋解枷化狼变身 18 拍（射程 1 格、攻 +7、受直伤固定减 3，到期归契 10 拍并回能 +2）并自拉条 +12；L2 血爪与链枷兽态环扫回血 / 人态重伤拉拽；L3 撕喉与缚锁兽态重伤追伤挂碎甲 / 人态围困自套盾；L4 满月狂嚎变身态扇面重伤眩晕 4 拍并自回血 22。',
  h22B: '前排援护卖血反照链（独占自保锁血不死）：天赋与 L2 降至 2 费；L2 代偿援护仅在近 4 拍有其他队友受直伤时叠层并替最低血队友分担 50% 直伤；L3 放血记账自扣 24 血叠满反甲并重击推条；L4 本息反照半血以下开启 6 拍锁血不死并按已损生命 25% 反照清算。',
  h13A: '后排三签命轮与宿命重启命运操控者（光之匙/命运之轮重塑）：天赋拨动命轮按节拍循环吉签（护盾/迅捷/拉条）→厄签（穿盾/易伤/迟缓/推条）→启签（重击/回能/归吉）；L2 积攒好运（专属被动，开局能+1/条+15，受击获盾/拉条/快转命轮）；L3 盛极必衰剥离敌方增益或护盾反噬虚弱退条；L4 命运重启 1 拍吟唱，残血触发绝境重启（净化/回血/厚盾/减冷/拉条），健康满轮触发宿命清算（穿盾重击/眩晕/抽能/推条）。',
  h13B: '前排借运护持与厄运转嫁斗士（补齐派系·陆首位前排与 17:17 前后排平衡）：天赋借运顺手窃取目标 40% 量表（10–24 点）并自回能 +1；L2 吉凶护持在队友或自身损血时为最低血其他友方挂 7 拍「援护」（分担 50% 直伤）并自获 24 点爆裂护盾（被击破震伤周围 1 格至多 3 敌 16 点并推条 -12）；L3 转厄承运转嫁自身至多 2 个负面状态（无负面改挂 6 拍碎甲）并自套 6 拍免控护膜；L4 命运天平公开吟唱 1 拍轰出 30 + 自身已损失生命 30% 穿盾重击，窃取 1 项护盾或正面增益并自回 22 血、清空节拍重启循环。',
  h08A: '后排提线秘偶召唤师（愚者/秘偶归位）：天赋秘偶提线维持至多 2 具前排近战「提线秘偶」（持续 26 拍，本体阵亡同步消散，不触发敌方击杀刷新）；L2 灵线共鸣为全部秘偶挂「迅捷」并套 22 盾、自身回能 +1；L3 傀儡齐演按存活秘偶数追伤并挂「碎甲」；L4 替身爆幕在满 2 具时公开吟唱 2 拍引爆最早秘偶周围 1 格 36 伤挂重伤并回能 +2。',
  h18A: '中距能量打火机与扇面重炮链：天赋充能中继在能量低于 8 时 0 费自充 +3 并喂最低血队友 +12 条与 +2 能；L2 冻流滞拍双目标 8 拍迟缓（行动条增速减半）并自充 +3；L3 逆流抽薪抽敌 3 能反哺自身与队友并对迟缓目标追伤 +10；L4 全能超载耗尽全部能量轰出目标及身后 2 格扇面重炮（每实耗 1 能 +3 伤）。',
  h07A: '前排 2 格净化驱散斗士链（去假保底，专注反增益/反护盾/反蓄力）：天赋律纹探针挂 8 拍虚弱并自回 1 能；L2 越权清洗仅在有队友带负面时净化至多 2 个负面（每项回血 16）并套 24 盾推条 15；L3 逆向拆解仅在目标带护盾或增益时剥离至多 2 项（基伤 28、每拆 +12 并窃 18 盾）；L4 法条覆写在敌方蓄力或带至少 2 项增益时环形群拆 1 项（基伤 78）并施加 5 拍沉默。',
  h07B: '前排 2 格连坐传导链（启用备选区 T2-01 敌方传导「连坐」）：天赋植入连坐以 2 格链弹连起至多 2 敌挂 10 拍连坐并自回能 +1；L2 链路扩编将连坐向周围 2 格内至多 2 敌传染并自获 22 盾与量表 +12；L3 单点重罚对已连坐目标打出 42 伤（同步向其他连坐敌传导 15 点衍生伤）并挂易伤退条 -12；L4 全网连诛公开吟唱 1 拍环爆至多 3 敌挂连坐 10 拍与虚弱 6 拍。',
  h11A: '后排窥秘隐者（启用首张专属被动与日耀格域）：天赋星象布阵铺设 14 拍「日耀格域」并挂 6 拍碎甲；L2 隐秘注视（专属被动，开局能量 +1，每次施放技能或天赋后自拉条 14、回能 +1 并缩短其余冷却 1 拍）；L3 知识税单在日耀圈/敌方带增益或近 6 拍施法时打出穿盾伤害（碎甲 +10）、挂虚弱并抽能 -2；L4 星穹终解公开吟唱 2 拍轰出穿盾环爆 96（碎甲 +14）、沉默 5 拍并退条 -15。',
  h11B: '后排对称放逐隐者（启用备选区 T2-09 开局放逐与「放逐」相位控制）：天赋秘境税契不抢铺日耀格域、抽能 -1 推条 -10 并自拉条 +12/回能 +1；L2 开局放逐（专属被动，开局能量 +1，第 1 拍边界放逐棋盘中心对称位最近敌方英雄 10 拍）；L3 落单清算借日耀格域/敌方放逐或能量 ≥ 5 触发，重击孤立敌（+16）并挂 3 拍凝滞；L4 禁域放逐公开吟唱 1 拍无视射程轰击最远敌 32 点穿盾伤并放逐 8 拍、缩短自身其余冷却 2 拍。',
  h03A: '前排昼夜双形态守夜判官（全池标志性 5 费 4 拍公开长吟唱终钟）：天赋晨昏叩钟白天自套免控护膜、黑夜冻停行动条；L2 定更护幕给血量最低至多 2 友套免控护膜与强击（造伤 +25%）；L3 停摆敲击白天打 24 伤套 20 盾并退条 -15，黑夜打 32 伤抽能 -2 并退条 -20；L4 子夜终钟耗 5 能量、公开吟唱 4 拍敲响周围 1 格内至多 3 敌重伤（白天 105 / 黑夜 138）并群体凝滞 5–6 拍。',
  h03B: '后排单向催钟师（启用备选区 T3-04 新效果动词 advance_clock，全技能「催钟→炼狱」双形态）：天赋拨针催更非炼狱快进时钟 +50 拍并回能，炼狱升级为 22 点穿盾伤并拉条 +15；L2 入夜借钟快进 +75 拍自套盾拉条，炼狱获 26 盾与稀缺 6 拍迅捷；L3 炼狱共鸣快进 +50 拍抽能退条，炼狱打出 36 点穿盾伤（叠炼狱 ×1.25 实打 45）并挂碎甲；L4 末钟叩狱吟唱 1 拍环爆快进 +150 拍并群体凝滞，炼狱升级为穿盾重击 32/人（实打 40）与 4 拍凝滞退条。',
  h10A: '前排当铺窃命盗贼（偷窃/错误途径归位，第 3b 批重塑）：天赋顺手牵势窃取敌方护盾或正面增益并偷 1 点能量；L2 惯窃本能（专属被动，开局能 +1、增速 +1，普攻命中窃取 3 点攻击、偷 1 能量与 10 点量表）；L3 厄运转嫁把自身至多 2 个负面状态甩给敌人（无负面改挂易伤）并套 20 盾；L4 窃时漏洞穿盾 36 伤、窃 2 项增益或盾、窃 5 点攻击、偷 60% 量表（20–45）、延迟敌方冷却 +4 并自获迅捷与能量 +2。',
  h16A: '前排 2 格链式风暴斗士（暴君/雷暴归位）：天赋雷弧试探 2 格链弹 2 敌挂 6 拍迟缓；L2 风暴共振仅在邻格有队友时给身旁至多 3 名友方附魔「导雷」并减冷 3 拍；L3 高压击穿在目标有护盾或迟缓时链弹 3 敌（57 均摊，迟缓 +8）并挂 6 拍碎甲；L4 雷暴清算公开吟唱 2 拍，在敌方扎堆或自身带导雷时链弹至多 4 敌（60 均摊、每跳 +7）并全员退条 -12。',
  h12A: '前排工事重装（纯化阻挡地形墙与 2 拍直线贯杀）：天赋立壁封线打 14 伤并在目标身后空位筑起持续 12 拍的阻挡地形墙（敌我不分阻挡走位与位移，撞墙触发壁咚）；L2 固壁御阵仅在场上存在己方阻挡地形时为自身与最危队友挂「坚壁」（非反伤直伤 -25%）并拉条 +15、回能 +1；L3 压壁重撞击退 2 格将敌人推撞石墙触发重壁咚 +16 与 4 拍眩晕；L4 断壁贯杀仅在有墙且自身带坚壁时公开吟唱 2 拍沿 7 格同轴直线穿墙贯通 98 伤（眩晕 +14）并群体击退壁咚。',
  h12B: '前排磁塔图腾控场链（启用备选区 T3-03 第 6 类格域「磁塔图腾」）：天赋架设磁塔在目标身旁空位落塔（阻挡通行与位移、撞塔壁咚，每 4 拍将 2 格内敌人拉近 1 格并造成 12 点脉冲持续伤）；L2 磁极偏折击退 1 格壁咚晕 3 拍并自套 24 盾拉条 +12；L3 电磁过载给自身挂 8 拍稀缺「导雷」并缴械目标 4 拍；L4 磁暴坍缩公开吟唱 1 拍环爆拉拢眩晕 3 拍并退条 -15。',
  h06A: '前排 2 格律令禁制仲裁官（领养违约罚单）：天赋禁法通告挂 8 拍违约罚单（敌方施放技能或天赋即受 20 点无视护盾反噬并退条 -15）并自回能 +1；L2 缴械令状封锁敌方普攻 6 拍并退条 -12；L3 禁声法槌对带罚单/缴械或蓄力目标施加 6 拍沉默并抽能 -2；L4 终审裁决公开吟唱 2 拍轰出 46 点无视护盾重击（带罚单再 +14）并眩晕 4 拍。',
  h06B: '后排 3 格反续航查封法官（启用备选区 §八 #3 与 on_sustain 自治状态「查封令」）：天赋签发查封令挂 10 拍查封令（每次获有效治疗或护盾受 18 点无视护盾反噬并能量 -1，每拍限 1 次）并自回能 +1；L2 冻结资产挂 8 拍重伤并退条 -14；L3 强拆清算剥离至多 2 项护盾或增益（查封 +10，每拆 +10）并抽能 -1；L4 全额罚没公开吟唱 1 拍环爆 84 均摊穿盾伤（查封 +14）、续挂查封令并重伤。',
  h19A: '后排长手催眠控场（观众席心理操控归位）：天赋心理催眠隔空零伤害将最远敌人判入 8 拍沉睡（打断吟唱，受直伤立刻惊醒并追加 +12 伤）并回能 +1；L2 潜意识织网仅在敌方有沉睡单位时为自身挂强击（+25%）、回能 +2 并缩短其余技能冷却 2 拍；L3 失声暗示在前排未眠未默时打 24 伤挂 6 拍沉默并抽能 -2；L4 梦魇惊醒仅在目标处于沉睡或沉默时无视射程越过前排轰出 32 穿盾重击（对沉睡再 +12）并眩晕 4 拍。',
  h01A: '前排爆裂护盾反炸承伤手（专注脆盾与震晕爆破）：天赋渡灯脆盾在自身无盾时打 14 伤并自套 18 点爆裂脆盾（被伤害击破时反震周围 1 格至多 3 敌 14 伤并推条 -10）；L2 渡口护持在队友近 4 拍受直伤时给最危队友套 24 点爆裂盾并拉条 +15、回能 +1；L3 催渡逼战仅在自身有盾时打 24 伤挂 6 拍嘲讽逼敌破盾并附 6 拍碎甲；L4 黄昏渡劫给血量比例最低至多 2 名友方套 36 点震晕爆裂厚盾（破盾反震 22 伤、眩晕 3 拍并退条 -12）与拉条 +20。',
  h01B: '后排 3 格双姿态剑誓输出（启用备选区 §八 #7，4 套归档机制全部收官）：天赋守誓·入静切入静谧姿态（受直伤 -25%）、自套 22 盾并净化 1 负面；L2 破誓·燃狂挂易伤并切入狂怒姿态（造伤/承伤 +35%，离静奖能 +2、量表 +20）；L3 黄昏双刃狂怒直线穿透均摊 66 伤拉条 / 静谧虚弱并护低血队友 22 盾；L4 暮光终裁公开吟唱 1 拍轰出 42 点无视护盾伤害（外加已损生命 20%），随后收刀切回静谧姿态并自套 24 盾。',
  h09A: '后排蓄伤延时清算师（专注期票借期与长吟唱贴现）：天赋签发期票打 12 伤并贴 14 拍期票（全队直伤共同记账封顶 160，到期按 40% 无视护盾清算，被净化则作废）；L2 过桥借款仅耗 1 能量，在目标带期票时自扣 14 血（保底留 1）立刻自拉条 +45、回能 +3 并缩短其余技能冷却 2 拍；L3 重笔入账轰出 30 点直伤灌满账单并挂 6 拍迟缓；L4 到期贴现在蓄伤达到 20 点时公开吟唱 2 拍，提前按 30 + 70% 无视护盾清算并推条 -15。',
  h09B: '前排空间折跃与锚点引爆者（启用备选区 §八 #8）：天赋界标锚定挂 10 拍「空间锚」并击退壁咚撞晕；L2 折跃换位与敌方交换位置、自套 22 盾并拉条 +15；L3 锚点扩散追伤并把「空间锚」传染给周围 1 格至多 2 敌兼退条 -12；L4 星门坍缩环爆 60 均摊、引爆圈内所有「空间锚」（14+14/层）并拉拽聚拢。',
  h17A: '后排烈阳灼域与圣歌协战公证官（太阳途径归位，领养圣歌协战）：天赋炽阳开庭在目标脚下铺设持续 12 拍的「灼蚀格域」（每 4 拍造成 10 点持续伤害，不惊醒沉睡）；L2 日耀圣歌在灼蚀圈生效或敌方近 6 拍施法时给血量比例最低至多 2 名队友挂 10 拍「圣歌协战」（队友攻击时追击 14 点，每拍限 1 次）、套 16 点护盾并自回能 +2；L3 烈日留影对灼蚀圈内敌人打 24 伤并施加围困与重伤；L4 正午焚决耗 5 能量、公开吟唱 3 拍轰出周围 1 格至多 3 敌均摊 102 点重伤（对重伤再 +16）并续铺灼蚀圈。',
  h02A: '后排死亡账房与遗嘱尸爆师（纯化为阵亡遗赠与催命尸爆主轴）：天赋立嘱记账平时给最危队友套 14 盾并立 12 拍「遗嘱契约」（不可净化，非召唤物英雄阵亡时全队存活队友获 24 盾、量表 +15 与能量 +2），减员后伤害升至 22 点；L2 生前典押仅在有队友带遗嘱时给最危队友套 24 盾、拉条 +18、挂 8 拍强击（+25%）并自回能 +1；L3 残息催命在目标血量低于 55% 时轰出 28 点穿盾伤并挂 10 拍「催命账单」；L4 终末总账仅在近 10 拍场上有英雄阵亡或己方以少打多时公开吟唱 2 拍轰出 54 点穿盾重击，挂催命账单并自套 22 盾。',
  h20A: '前排灵魂牧场守护核心（纯化为魂链平摊、群体续命与牧犬反击）：天赋系铃连魂为血量比例最低的至多 3 名队友系上 12 拍「涓流连线」（可驱散，所受直接伤害按存活连线人数均分守恒）并套 14 点盾；L2 牧铃续命仅在有连线时给血量比例最低至多 3 名队友回复 14 点生命、续挂 10 拍连线并自回能 +1；L3 牧犬护栏仅在近 4 拍有其他队友受直伤时打 22 伤、挂 5 拍嘲讽并开启 8 拍「牧羊反击」（其他队友受敌方直伤时反击攻击者 15 点并退条 -10，每拍限 1 次，晕/眠停发）；L4 群魂共鸣在己方存活连线至少 2 人时给全队至多 4 人套 24 盾、续连线，并轰出 18 + 每名连线队友 +10 的共鸣重击。',
};

const FORBIDDEN_TERMS = [
  '批级', '成员覆盖', '定义序', '六邻域', '1 环', '读到',
  'phase_is', 'meter_compare', 'on_kill', 'dead_count',
  'peril', 'night_shadow', 'in_zone', 'distance_band',
  'ddd/', 'ledger ', 'vigil ', '间隔', '影辉',
];

function stripMd(s) {
  return s.replace(/`/g, '').trim();
}

function parseDoc08() {
  const lines = fs.readFileSync(path.join(ROOT, 'docs/ddd/08-派系与家族风味.md'), 'utf8').split(/\r?\n/);
  const factions = [];
  const families = [];
  let mode = 0;
  for (const line of lines) {
    if (line.startsWith('## 二、')) { mode = 2; continue; }
    if (line.startsWith('## 三、')) { mode = 3; continue; }
    if (line.startsWith('## 四、')) { mode = 0; continue; }
    if (!line.startsWith('|')) continue;
    const cols = line.split('|').slice(1, -1).map(stripMd);
    if (mode === 2 && cols[0].startsWith('派系·') && cols.length >= 6) {
      factions.push({ name: cols[0].replace(/（.*）/, '').trim(), thesis: cols[1], signal: cols[2], cost: cols[3], branch: cols[4], lose: cols[5] });
    } else if (mode === 3 && cols[0].startsWith('家族·') && cols.length >= 6) {
      families.push({ name: cols[0].replace(/（.*）/, '').trim(), thesis: cols[1], slot: cols[2], action: cols[3], choice: cols[4], lose: cols[5] });
    }
  }
  return { factions, families };
}

function signed(value) {
  const n = value ?? 0;
  return `${n >= 0 ? '+' : ''}${n}`;
}

function createBuilderHelpers(src) {
  const { content, labels, policy, describe, targeting } = src;

  function compactEffect(effect, skill, batch) {
    const scopeNote = effect.onSelf ? '（作用于自身）'
      : effect.onAttacker ? '（作用于攻击者）'
        : effect.onLowestAlly ? '（作用于血量最低的友方）'
          : effect.onOwnSummons ? '（作用于自身全部存活召唤物）'
            : effect.onLowestOtherAlly ? '（作用于血量最低的其他队友）'
            : effect.onSymmetricEnemy ? '（作用于棋盘对称位最近的敌方英雄）'
            : effect.target || effect.shape ? `（改作用于${labels.sideLabel(effect.target?.side)}目标）` : '';
    switch (effect.type) {
      case 'damage': {
        const raw = effect.dmg ?? skill.dmg ?? 0;
        const per = raw <= 0 ? 0 : Math.max(1, Math.round(raw / targeting.maxHits(batch)));
        const extras = [
          effect.bonusIfIsolated ? `目标周围 1 格内无其他友军时再 +${effect.bonusIfIsolated}` : '',
          effect.bonusIfCategory ? `目标带${labels.categoryLabel(effect.bonusIfCategory)}时再 +${effect.bonusDmg ?? 0}` : '',
          effect.perSelfStack ? `自身每层${labels.categoryLabel(effect.perSelfStack.category)} +${effect.perSelfStack.bonus}` : '',
          effect.perSelfShieldPct ? `外加自身当前护盾 ${effect.perSelfShieldPct}%` : '',
          effect.perMissingHpPct ? `外加自身已损失生命 ${effect.perMissingHpPct}%` : '',
          effect.perSpentEnergyDmg ? `每消耗 1 点能量再 +${effect.perSpentEnergyDmg}` : '',
          effect.perSelfSummonDmg ? `自身每有 1 台存活召唤物额外 +${effect.perSelfSummonDmg}` : '',
          effect.perHopBonus ? `每多弹跳 1 次再 +${effect.perHopBonus}` : '',
        ].filter(Boolean);
        const dmgNoun = effect.pierceShield ? '无视护盾伤害' : '伤害';
        return { text: `每名命中目标受到 ${per} 点${dmgNoun}${extras.length ? `（${extras.join('；')}）` : ''}${scopeNote}`, step: `${effect.pierceShield ? '穿盾 ' : '伤害 '}${per}/人` };
      }
      case 'displace':
        if (effect.dir === 'swap') return { text: `与目标交换位置${scopeNote}`, step: '换位' };
        return {
          text: `${effect.dir === 'pull' ? '拉拽' : '击退'} ${effect.n ?? 1} 格${effect.wallSlam ? `（壁咚 +${effect.wallSlam.dmg} 伤${effect.wallSlam.stunTicks ? `与 ${effect.wallSlam.stunTicks} 拍眩晕` : ''}）` : ''}${scopeNote}`,
          step: `${effect.dir === 'pull' ? '拉' : '推'} ${effect.n ?? 1} 格${effect.wallSlam ? '·壁咚' : ''}`,
        };
      case 'mark': {
        const ruleNote = effect.category === 'snare'
          ? '（持有期间不能自主移动）'
          : effect.category === 'stun'
            ? '（不能移动也不能出手）'
            : effect.category === 'silence'
              ? '（打断吟唱，不能施放技能与天赋，仍可移动与普攻）'
              : effect.category === 'untargetable'
                ? '（敌方单体索敌跳过自身并转火其他队友，仍受范围伤害）'
                : effect.category === 'disarm'
                  ? '（禁止普攻，仍可移动与施放技能）'
                  : effect.category === 'slow'
                    ? '（每拍行动条增速减半，不封移动与出手）'
                    : effect.category === 'conduit'
                      ? '（命中弹射 10 点导电伤害，无其他敌追击 6 点）'
                      : effect.category === 'immune'
                        ? '（抵挡下 1 次敌方控制或减益）'
                        : effect.category === 'haste'
                          ? '（每拍行动条增速 +50%）'
                          : effect.category === 'brittle'
                            ? '（受直接伤害额外 +4）'
                            : effect.category === 'guard'
                              ? '（受到的非反伤直伤降低 25%）'
                              : effect.category === 'sleep'
                                ? '（打断吟唱，禁移禁攻，受直接伤害惊醒并额外 +12 伤害）'
                                : effect.category === 'fatal_link'
                                  ? '（受直接伤害时向其他连坐队友各传导 35% 衍生伤害）'
                        : effect.category === 'morph_rest'
                          ? '（不可驱散，期间无法再次变身）'
                        : effect.category === 'empower'
                          ? '（非反伤造伤 +25%）'
                          : effect.category === 'freeze_gauge'
                            ? '（行动条停表）'
                      : effect.category === 'weaken'
                      ? '（造成的非反伤伤害降低 25%）'
                      : effect.category === 'taunt'
              ? '（打断吟唱，强制锁目标且只用普攻）'
              : effect.category === 'charm'
                ? '（打断吟唱，强制普攻最近友方；孤立时反噬 50% 攻击）'
              : effect.category === 'exile'
                ? '（不可净化/驱散，脱离战场禁移禁攻停表、不可选中且免疫伤害）'
              : effect.category === 'wound'
                ? '（持有期间治疗量减半）'
                : effect.category === 'cover'
                  ? '（所受直接伤害的 50% 转由守护者代为承受）'
                  : effect.category === 'undying'
                    ? '（生命最低锁在 1 点、不会阵亡）'
                    : '';
        return { text: `施加「${labels.categoryLabel(effect.category)}」标记（${effect.ticks ?? 1} 拍）${ruleNote}${scopeNote}`, step: `${labels.categoryLabel(effect.category)} ${effect.ticks ?? 1}拍` };
      }
      case 'mount_status':
        return { text: `附加「${labels.statusName(effect.statusId)}」${scopeNote}`, step: labels.statusName(effect.statusId) };
      case 'hex_zone': {
        const zName = effect.zoneKind === 'beacon' ? '日耀格域' : effect.zoneKind === 'hazard' ? '灼蚀格域' : effect.zoneKind === 'sanctuary' ? '庇护格域' : effect.zoneKind === 'wall' ? '阻挡地形' : effect.zoneKind === 'totem' ? '磁塔图腾' : '猎场格域';
        if (effect.placement === 'behind_target') {
          return { text: `在目标身后空位筑起持续 ${effect.ticks ?? 1} 拍的${zName}（阻挡移动与位移，撞墙触发壁咚）`, step: `筑${zName} ${effect.ticks ?? 1}拍` };
        }
        if (effect.placement === 'near_target' || effect.zoneKind === 'totem') {
          return { text: `在目标身旁空位架设持续 ${effect.ticks ?? 1} 拍的${zName}（阻挡通行，每 ${effect.interval ?? 4} 拍拉拽并造成 ${effect.tickDmg ?? 0} 点持续伤害）`, step: `架${zName} ${effect.ticks ?? 1}拍` };
        }
        return { text: `写入持续 ${effect.ticks ?? 1} 拍的${zName}${scopeNote}`, step: `${zName} ${effect.ticks ?? 1}拍` };
      }
      case 'gauge_shift': {
        const parts = [];
        if ((effect.gauge ?? 0) !== 0 || (!effect.energy && !effect.cd)) parts.push(`量表 ${signed(effect.gauge)}`);
        if (effect.energy) parts.push(`能量 ${signed(effect.energy)}`);
        if (effect.cd) parts.push(`冷却 ${signed(effect.cd)}`);
        return { text: `${parts.join('，')}${scopeNote}`, step: parts[0] };
      }
      case 'cadence_shift': {
        const amt = effect.amount ?? 0;
        return { text: `节拍 ${signed(amt)}${scopeNote}`, step: `节拍 ${signed(amt)}` };
      }
      case 'leap':
        return { text: `跃迁至最远或目标敌人身旁并切换锁定${scopeNote}`, step: '跃迁切入' };
      case 'heal':
        return { text: `回复生命 ${effect.amount ?? 0}${scopeNote}`, step: `治疗 ${effect.amount ?? 0}` };
      case 'self_damage':
        return { text: `自身扣除 ${effect.amount ?? 0} 点生命（保底留 1 点）`, step: `自损 ${effect.amount ?? 0}` };
      case 'shield':
        return { text: `提供护盾 ${effect.amount ?? 0}（持续 ${effect.ticks ?? 8} 拍）${scopeNote}`, step: `护盾 ${effect.amount ?? 0}` };
      case 'reflect_dmg':
        return { text: `反震 ${effect.amount ?? effect.dmg ?? 0} 点伤害${scopeNote}`, step: `反震 ${effect.amount ?? effect.dmg ?? 0}` };
      case 'detonate_category':
        return {
          text: `引爆「${labels.categoryLabel(effect.category)}」层数（基础 ${effect.baseDmg ?? 0} + 每层 ${effect.perStackDmg ?? 0} 点伤害）${scopeNote}`,
          step: `引爆 ${effect.baseDmg ?? 0}`,
        };
      case 'summon':
        return { text: `召唤 1 具「提线秘偶」（至多同时 ${effect.maxActive ?? 2} 具，持续 ${effect.duration ?? 26} 拍）`, step: '召唤秘偶' };
      case 'detonate_summon':
        return {
          text: `引爆最早的 1 台己方召唤物，对其周围 ${effect.radius ?? 1} 格内至多 ${effect.limit ?? 3} 名敌人造成 ${effect.dmg ?? 0} 点伤害${effect.markCategory ? `并施加「${labels.categoryLabel(effect.markCategory)}」${effect.markTicks ?? 6} 拍` : ''}`,
          step: `过载爆破 ${effect.dmg ?? 0}`,
        };
      case 'spread_status': {
        const cats = (effect.categories?.length ? effect.categories : (effect.category ? [effect.category] : []))
          .map((c) => `「${labels.categoryLabel(c)}」`).join('');
        return {
          text: `将目标身上的${cats}传染给周围 ${effect.radius ?? 1} 格内至多 ${effect.limit ?? 2} 名其他敌人（各叠加 1 层）`,
          step: `传染 ${effect.limit ?? 2}敌`,
        };
      }
      case 'amplify_stacks': {
        const mult = effect.multiplier ?? 2;
        return {
          text: `令目标「${labels.categoryLabel(effect.category)}」层数${mult === 2 ? '翻倍' : `乘以 ${mult}`}并刷新持续时间${scopeNote}`,
          step: `催化 ×${mult}`,
        };
      }
      case 'cleanse':
        return {
          text: `净化目标至多 ${effect.count ?? 1} 个负面状态${effect.healPerCleanse ? `（每净化 1 个额外回复 ${effect.healPerCleanse} 点生命）` : ''}${scopeNote}`,
          step: `净化 ${effect.count ?? 1}项`,
        };
      case 'strip': {
        const raw = effect.baseDmg ?? 0;
        const per = raw <= 0 ? 0 : Math.max(1, Math.round(raw / Math.max(1, targeting.maxHits(batch))));
        const extras = [
          effect.bonusIfCategory ? `目标带${labels.categoryLabel(effect.bonusIfCategory)}时再 +${effect.bonusDmg ?? 0}` : '',
          effect.perStripDmg ? `每剥离 1 项再 +${effect.perStripDmg}` : '',
          effect.selfShieldPerStrip ? `每剥离 1 项自身获 ${effect.selfShieldPerStrip} 盾` : '',
        ].filter(Boolean);
        return {
          text: `剥离${effect.stripShield ? '护盾与' : ''}正面增益共至多 ${effect.count ?? 1} 项${per > 0 ? `并造成 ${per} 点伤害` : ''}${extras.length ? `（${extras.join('；')}）` : ''}${scopeNote}`,
          step: `驱散 ${effect.count ?? 1}项`,
        };
      }
      case 'settle_bank':
        return {
          text: `提前清算「期票记账」，造成 ${effect.baseDmg ?? 0} 点无视护盾伤害（若带期票再追加已蓄伤害 ${effect.bankPct ?? 60}% 并清空期票）${scopeNote}`,
          step: `贴现 ${effect.baseDmg ?? 0}`,
        };
      case 'switch_stance': {
        const stanceLabel = effect.stance === 'fury' ? '狂怒姿态' : '静谧姿态';
        return { text: `切换至「${stanceLabel}」${scopeNote}`, step: `切·${effect.stance === 'fury' ? '狂怒' : '静谧'}` };
      }
      case 'steal_buff':
        return { text: `窃取${effect.stealShield ? '护盾或' : ''}正面增益至多 ${effect.count ?? 1} 项${scopeNote}`, step: `窃增益 ${effect.count ?? 1}` };
      case 'transfer_debuff':
        return {
          text: `转嫁自身至多 ${effect.count ?? 1} 个负面状态${effect.fallbackCategory ? `（无负面时改挂${labels.categoryLabel(effect.fallbackCategory)}）` : ''}${scopeNote}`,
          step: `转负面 ${effect.count ?? 1}`,
        };
      case 'steal_gauge':
        return {
          text: effect.pct !== undefined ? `窃取 ${effect.pct}% 量表（${effect.minAmount ?? 0}–${effect.maxAmount ?? 75} 点）${scopeNote}` : `窃取 ${effect.amount ?? 0} 点量表${scopeNote}`,
          step: effect.pct !== undefined ? `窃条 ${effect.pct}%` : `窃条 ${effect.amount ?? 0}`,
        };
      case 'steal_atk':
        return {
          text: `窃取 ${effect.amount ?? 0} 点攻击（${effect.ticks ?? 14} 拍）${scopeNote}`,
          step: `窃攻 ${effect.amount ?? 0}`,
        };
      case 'advance_clock':
        return {
          text: `将昼夜时钟单向快进 ${effect.amount ?? 50} 拍`,
          step: `催钟 +${effect.amount ?? 50}`,
        };
      default:
        return { text: '执行封闭效果', step: '效果' };
    }
  }

  function buildSkillCopy(skill) {
    const batch = targeting.resolveBatch(skill);
    const allEffects = [...skill.effects, ...(skill.branches ?? []).flatMap((b) => b.effects ?? [])];
    const sourceEffects = skill.effects.length ? skill.effects : allEffects;
    const rendered = sourceEffects.map((effect) => compactEffect(effect, skill, batch));
    const playerDesc = describe.describeSkill(skill);
    if (skill.passive) {
      const steps = [];
      const stats = skill.passive.stats;
      if (stats?.maxHpBonus) steps.push(`生命 +${stats.maxHpBonus}`);
      if (stats?.startShield?.amount) steps.push(`开局护盾 ${stats.startShield.amount}`);
      if (stats?.startEnergy) steps.push(`开局能量 +${stats.startEnergy}`);
      if (stats?.startGauge) steps.push(`开局量表 +${stats.startGauge}`);
      if (stats?.rateBonus) steps.push(`增速 +${stats.rateBonus}`);
      for (const item of rendered) steps.push(item.step);
      if (!steps.length) steps.push('常驻被动');
      return {
        playerDesc,
        effectSteps: steps,
        perHitDamage: 0,
        damageLabel: '被动',
      };
    }
    const firstDamage = allEffects.find((effect) => effect.type === 'damage');
    const firstStrip = allEffects.find((effect) => effect.type === 'strip' && (effect.baseDmg ?? 0) > 0);
    const detonate = allEffects.find((effect) => effect.type === 'detonate_category');
    const firstShield = allEffects.find((effect) => effect.type === 'shield');
    const rawDamage = firstDamage ? (firstDamage.dmg ?? skill.dmg ?? 0) : (firstStrip ? firstStrip.baseDmg : null);
    const perHitDamage = rawDamage === null || rawDamage <= 0
      ? 0
      : Math.max(1, Math.round(rawDamage / Math.max(1, targeting.maxHits(batch))));
    const perDetonate = detonate ? (detonate.baseDmg ?? 0) + (detonate.perStackDmg ?? 0) : 0;
    return {
      playerDesc,
      effectSteps: rendered.map((item) => item.step),
      perHitDamage,
      damageLabel: rawDamage !== null
        ? `${perHitDamage} 点/目标`
        : (detonate ? `${perDetonate} 点（引爆/层）` : (firstShield ? `护盾 ${firstShield.amount ?? 0}` : '功能型')),
    };
  }

  return { compactEffect, buildSkillCopy };
}

function skillFactionFamily(skill, chainLevel, mvpOwnerBySkillId) {
  const owner = mvpOwnerBySkillId.get(skill.id);
  if (owner) return { faction: owner.faction, family: `${owner.name.split('·')[0]}专属链` };
  if (skill.faction) return { faction: skill.faction, family: skill.passive ? '派系被动' : '派系共用技能' };
  if (skill.passive) return { faction: '通用被动', family: '通用被动技能' };
  const m = skill.id.match(/^sk_f(\d{2})_/);
  if (m) {
    const numerals = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
    const faction = `派系·${numerals[Number(m[1]) - 1] ?? m[1]}`;
    return { faction, family: POLICY_FAMILY[skill.defaultPolicy] || '机制位签名' };
  }
  if (skill.prerequisite && /^t[1-4]$/.test(skill.prerequisite)) return { faction: '旧天赋链样例', family: '天赋后继链' };
  if (chainLevel === 'L3' || chainLevel === 'L4') return { faction: '通用后继链', family: '通用进阶链' };
  return { faction: '通用基础', family: '通用基础链' };
}

function buildEntitiesPayload() {
  const src = loadRuntimeSources();
  const { content, mvpRaw, labels, codexMeta, heroTaxonomyMod, resonances, policy, describe, statuses: statusRuntime, runCatalog, runConfig } = src;
  const { buildSkillCopy, compactEffect } = createBuilderHelpers(src);
  const { factions: rawFactions, families } = parseDoc08();
  const factions = rawFactions.map((f) => {
    const resDef = resonances.factionResonanceById(f.name);
    return {
      ...f,
      resonance2: resDef ? resDef.tiers[0].summary : '',
      resonance3: resDef ? resDef.tiers[1].summary : '',
    };
  });

  const mvpChainIds = new Set(Object.values(content.MVP_HEROES).flatMap((hero) => (hero.chain ?? []).map((skill) => skill.id)));
  const mvpOwnerBySkillId = new Map();
  for (const hero of Object.values(content.MVP_HEROES)) {
    for (const skill of hero.chain ?? []) mvpOwnerBySkillId.set(skill.id, hero);
  }

  const skills = runCatalog.PLAYABLE_CATALOG.map((entry) => {
    const s = entry.skill;
    const copy = buildSkillCopy(s);
    const band = s.band !== undefined ? s.band : policy.policyBand(s.defaultPolicy);
    const owner = mvpOwnerBySkillId.get(s.id);
    const ownerTax = owner ? heroTaxonomyMod.heroTaxonomy(owner.id, owner.faction) : null;
    const scope = owner ? 'exclusive' : (s.faction ? 'faction' : 'generic');
    const { faction, family } = skillFactionFamily(s, entry.chainLevel, mvpOwnerBySkillId);
    const price = entry.rarity ? runConfig.PRICES[entry.rarity] : runConfig.UNRATED_CHAIN_PRICES[entry.chainLevel];
    return {
      id: s.id,
      name: s.name ?? s.displayName ?? '未命名技能',
      faction,
      family,
      scope,
      ownerHeroId: owner ? owner.id : null,
      ownerHeroName: owner ? owner.name : null,
      familyId: ownerTax ? ownerTax.familyId : null,
      familyName: ownerTax ? ownerTax.familyName : null,
      chainLevel: entry.chainLevel,
      chainTag: `链层 ${entry.chainLevel}`,
      effects: s.effects.map((effect) => EFFECT_CN[effect.type] || '效果'),
      effectSteps: copy.effectSteps,
      band: describe.assertBand(band),
      bandTag: s.passive ? '被动' : `${describe.BAND_NAMES[band]}档`,
      playerDesc: copy.playerDesc,
      policy: s.defaultPolicy ?? '技能条件',
      policyLabel: s.defaultPolicy ? (POLICY_NAMES[s.defaultPolicy] || labels.reasonLabel(s.defaultPolicy)) : '技能自带条件',
      prereq: s.prerequisite || null,
      prereqName: s.prerequisite ? (content.SKILL_BY_ID.get(s.prerequisite)?.name ?? content.SKILL_BY_ID.get(s.prerequisite)?.displayName ?? '前置技能') : null,
      describe: s.describe || describe.describeSkill(s),
      rarity: entry.rarity,
      rarityLabel: entry.rarity || '未定档',
      inShop: true,
      price,
      priceLabel: entry.rarity ? `${entry.rarity} · ${price} 金` : `${entry.chainLevel} · ${price} 金`,
      isMvpChain: mvpChainIds.has(s.id),
      pending: entry.rarity === null,
      dmg: s.dmg ?? s.effects.find((effect) => effect.type === 'damage')?.dmg ?? 0,
      perHitDamage: copy.perHitDamage,
      damageLabel: copy.damageLabel,
      cd: s.cd,
      cost: s.cost,
      castTime: s.castTime ?? 0,
    };
  });

  const producerPool = [
    ...Object.values(content.MVP_HEROES).map((hero) => hero.talent),
    ...runCatalog.PLAYABLE_CATALOG.map((entry) => entry.skill),
    ...(content.ENEMY_SKILL_LIST || []),
  ];
  const mvpStatusIds = new Set(Object.keys(mvpRaw.MVP_STATUS_DATA));

  function producersOf(statusDef) {
    const names = [];
    for (const skill of producerPool) {
      let produces = false;
      for (const effect of skill.effects || []) {
        if (effect.type === 'mount_status' && effect.statusId === statusDef.id) produces = true;
        if (effect.type === 'mark' && statusRuntime.statusDefForMarkCategory(effect.category)?.id === statusDef.id) produces = true;
      }
      const label = skill.name ?? skill.displayName ?? '技能';
      if (produces && !names.includes(label)) names.push(label);
    }
    return names;
  }

  const statuses = content.STATUS_LIST.map((st) => {
    const mvp = mvpStatusIds.has(st.id);
    const effectText = labels.statusFullText(st);
    const producers = producersOf(st);
    const stackLabel = labels.stackPolicyLabel(st.stackPolicy);
    return {
      id: st.id,
      name: labels.statusName(st.id),
      category: labels.categoryLabel(st.category),
      categoryKey: st.category,
      duration: st.duration,
      maxStacks: st.maxStacks,
      interval: st.interval ?? null,
      stackPolicy: st.stackPolicy,
      stackPolicyLabel: stackLabel,
      trigger: st.trigger,
      triggerLabel: labels.triggerLabel(st.trigger, st.interval),
      effectText,
      producedBy: producers.length ? producers.join('、') : '当前无直接产出',
      producedByIds: [],
      mvpImplemented: mvp,
      hasTriggerEffects: st.effects.length > 0,
      mvpNote: effectText,
      pending: !mvp,
      stackPolicyText: STACK_POLICY_CN[st.stackPolicy] || stackLabel,
    };
  });

  const mvpHeroes = heroTaxonomyMod.sortHeroesByTaxonomy(Object.values(content.MVP_HEROES)).map((hero) => {
    const tax = heroTaxonomyMod.heroTaxonomy(hero.id, hero.faction);
    return {
      id: hero.id,
      name: hero.name,
      faction: tax.faction,
      factionIndex: tax.factionIndex,
      factionThesis: tax.factionThesis,
      familyCode: tax.familyCode,
      familyId: tax.familyId,
      familyName: tax.familyName,
      line: hero.line === 0 ? '前排' : '后排',
      hp: hero.hp,
      atk: hero.atk,
      rate: hero.rate,
      range: hero.range,
      summary: HERO_SUMMARY[hero.id] || '',
      talent: {
        name: hero.talent.name,
        bandTag: `${describe.BAND_NAMES[hero.talent.band]}档`,
        desc: buildSkillCopy(hero.talent).playerDesc,
        cd: hero.talent.cd,
        cost: hero.talent.cost,
        castTime: hero.talent.castTime ?? 0,
      },
      chain: (hero.chain ?? []).map((sk) => ({
        level: sk.chainLevel,
        name: sk.name,
        bandTag: `${describe.BAND_NAMES[sk.band]}档`,
        desc: buildSkillCopy(sk).playerDesc,
        cd: sk.cd,
        cost: sk.cost,
        castTime: sk.castTime ?? 0,
      })),
    };
  });

  const baselineSkills = [
    ...Object.values(content.BASE_TALENTS),
    ...Object.values(content.BASE_SHOP_SKILLS),
  ].map((skill) => ({
    id: skill.id,
    name: skill.name ?? skill.displayName,
    bandTag: `${describe.BAND_NAMES[policy.policyBand(skill.defaultPolicy)]}档`,
    playerDesc: buildSkillCopy(skill).playerDesc,
    dmg: skill.dmg ?? 0,
    cd: skill.cd,
    cost: skill.cost,
  }));

  const enemies = (content.ENEMY_UNIT_LIST || []).map((unit) => {
    const tierLabel = unit.id.startsWith('eb_final_') ? '终局 Boss'
      : unit.id.startsWith('eb_mid_') ? '中段 Boss'
        : unit.tier === 'elite' ? '精英' : '小怪';
    const allUnitSkills = [unit.talent, ...(unit.extraSkills || []), ...(unit.passive ? [unit.passive] : [])];
    return {
      id: unit.id,
      name: unit.name || unit.id,
      faction: unit.faction || '敌方',
      tier: unit.tier,
      tierLabel,
      role: unit.role || '',
      line: unit.line === 0 ? '前排' : '后排',
      hp: unit.hp,
      atk: unit.atk,
      rate: unit.rate,
      range: unit.range,
      summary: unit.summary || '',
      skills: allUnitSkills.map((sk, idx) => ({
        id: sk.id,
        name: sk.name || sk.id,
        isTalent: idx === 0,
        bandTag: labels.bandLabel(sk),
        cd: sk.cd,
        cost: sk.cost,
        castTime: sk.castTime || 0,
        desc: describe.describeSkill(sk),
      })),
    };
  });

  const ruleStatuses = (codexMeta.RULE_STATUS_CODEX_LIST || []).map((entry) => ({
    id: entry.id,
    category: entry.category,
    name: entry.name,
    group: entry.group,
    groupLabel: entry.groupLabel,
    stackText: entry.stackText,
    durationText: entry.durationText,
    dispelText: entry.dispelText,
    summary: entry.summary,
    detail: entry.detail,
    producedBy: entry.producedBy,
    readBy: entry.readBy,
  }));

  const zones = (codexMeta.ZONE_CODEX_LIST || []).map((entry) => ({
    kind: entry.kind,
    name: entry.name,
    implemented: entry.implemented,
    statusLabel: entry.statusLabel,
    boardLabel: entry.boardLabel,
    signalMatchText: entry.signalMatchText,
    summary: entry.summary,
    detail: entry.detail,
    producedBy: entry.producedBy,
    readBy: entry.readBy,
  }));

  const shopSkillCount = skills.filter((skill) => skill.inShop).length;
  const payload = {
    meta: {
      updatedAt: '2026-12-26',
      skillCount: skills.length,
      shopSkillCount,
      shopPoolCount: shopSkillCount,
      isolatedSkillCount: skills.filter((skill) => !skill.inShop).length,
      mvpChainSkillCount: skills.filter((skill) => skill.isMvpChain).length,
      unratedChainPrices: runConfig.UNRATED_CHAIN_PRICES,
      unratedChainWeights: runConfig.UNRATED_CHAIN_WEIGHTS,
      mvpHeroCount: mvpHeroes.length,
      enemyCount: enemies.length,
      statusCount: statuses.length,
      mvpStatusCount: statuses.filter((status) => status.mvpImplemented).length,
      legacyStatusCount: statuses.filter((status) => !status.mvpImplemented).length,
      ruleStatusCount: ruleStatuses.length,
      totalStatusCodexCount: statuses.length + ruleStatuses.length,
      zoneCount: zones.length,
      implementedZoneCount: zones.filter((zone) => zone.implemented).length,
      factionCount: factions.length,
      familyCount: families.length,
      source: 'play/src/sim/content',
    },
    mvpHeroes,
    enemies,
    skills,
    baselineSkills,
    statuses,
    ruleStatuses,
    zones,
    factions,
    families,
    heroFactions: heroTaxonomyMod.HERO_FACTIONS,
    heroFamilies: heroTaxonomyMod.HERO_FAMILIES,
    factionResonances: resonances.FACTION_RESONANCES,
  };

  runSelfChecks(payload, content);
  return payload;
}

function runSelfChecks(payload, content) {
  const assert = (cond, msg) => { if (!cond) throw new Error(`WIKI ENTITIES SELF-CHECK FAIL: ${msg}`); };
  assert(payload.skills.length === 130, `skills=${payload.skills.length} (expected 130)`);
  assert(payload.meta.shopSkillCount === 130 && payload.meta.isolatedSkillCount === 0, 'wiki skills must be 130 in shop + 0 outside shop');
  assert(payload.skills.every((s) => s.inShop), 'all wiki skills must be in shop');
  assert(payload.mvpHeroes.length === 34, 'mvpHeroes must be 34');
  for (const h of payload.mvpHeroes) {
    assert(h.familyCode && h.familyId && h.familyName && Number.isInteger(h.factionIndex), `missing taxonomy on hero ${h.id}`);
  }
  assert(payload.enemies.length === 31, `enemies=${payload.enemies.length} (expected 31)`);
  for (const enemy of payload.enemies) {
    assert(enemy.name && enemy.summary && enemy.skills.length >= 1, `invalid enemy ${enemy.id}`);
    for (const sk of enemy.skills) {
      for (const bad of FORBIDDEN_TERMS) {
        assert(!sk.desc.includes(bad), `forbidden term "${bad}" in enemy skill ${sk.id}`);
      }
      assert(!sk.desc.includes(sk.id), `raw enemy skill id leaked in ${sk.id}`);
    }
  }
  assert(payload.statuses.length === 12, 'statuses must be 12 active autonomous StatusDefs');
  assert(payload.statuses.filter((s) => s.mvpImplemented).length === 12, '12 active MVP statuses expected');
  assert(payload.ruleStatuses.length === 30, `ruleStatuses=${payload.ruleStatuses.length} (expected 30)`);
  assert(payload.zones.length === 6, `zones=${payload.zones.length} (expected 6)`);
  assert(payload.zones.filter((z) => z.implemented).length === 6, '6 implemented zones expected');
  for (const rs of payload.ruleStatuses) {
    assert(rs.name && rs.summary && rs.detail && rs.groupLabel, `invalid ruleStatus ${rs.id}`);
    for (const bad of FORBIDDEN_TERMS) {
      assert(!rs.summary.includes(bad) && !rs.detail.includes(bad), `forbidden term "${bad}" in ruleStatus ${rs.id}`);
    }
  }
  for (const z of payload.zones) {
    assert(z.name && z.summary && z.detail && z.boardLabel, `invalid zone ${z.kind}`);
    for (const bad of FORBIDDEN_TERMS) {
      assert(!z.summary.includes(bad) && !z.detail.includes(bad), `forbidden term "${bad}" in zone ${z.kind}`);
    }
  }
  assert(payload.factions.length === 9 && payload.families.length === 22, '9 factions and 22 families expected');

  const statusById = new Map(payload.statuses.map((s) => [s.id, s]));
  assert(statusById.has('st_breach'), 'st_breach missing');
  assert(statusById.get('st_morph')?.producedBy.includes('解枷化狼'), 'st_morph must be actively produced by 解枷化狼');
  assert(statusById.get('st_seal_order')?.producedBy.includes('签发查封令'), 'st_seal_order must be actively produced by 签发查封令');
  for (const def of content.STATUS_LIST) {
    const row = statusById.get(def.id);
    assert(row && row.duration === def.duration && row.maxStacks === def.maxStacks
      && row.stackPolicy === def.stackPolicy && row.trigger === def.trigger, `status mismatch ${def.id}`);
  }

  const skillById = new Map(payload.skills.map((s) => [s.id, s]));
  for (const archivedId of ['sk_f08_pasture', 'sk_f01_ledger', 'sk_f04_pawn', 'sk_l2_t1_vanguard']) {
    assert(!skillById.has(archivedId), `archived/non-shop skill ${archivedId} must be excluded from Wiki`);
  }
  for (const id of ['sk_l1_charge', 'sk_l4_13B']) {
    const s = skillById.get(id);
    assert(s && s.band === 0 && s.bandTag.includes('反制'), `${id} bandTag must be 反制`);
  }
  const probe = skillById.get('sk_l1_probe');
  assert(probe && probe.band === 1 && probe.bandTag.includes('布设') && probe.chainTag === '链层 L1' && probe.playerDesc.includes('碎甲'), 'sk_l1_probe must be setup band brittle marker');
  const charge = skillById.get('sk_l1_charge');
  assert(charge && charge.inShop && charge.band === 0 && charge.bandTag.includes('反制') && charge.chainLevel === 'L2' && charge.chainTag === '链层 L2' && charge.price === 3 && charge.playerDesc.includes('眩晕') && charge.playerDesc.includes('量表 -20'), 'sk_l1_charge must be standalone L2 counter interrupt');
  const execute = skillById.get('sk_l1_execute');
  assert(execute && execute.inShop && execute.band === 3 && execute.chainTag === '链层 L1' && execute.price === 2 && execute.playerDesc.includes('22 点伤害') && execute.playerDesc.includes('重伤'), 'sk_l1_execute must be L1 wound finisher');
  const lineSkill = skillById.get('sk_l1_line');
  assert(lineSkill && lineSkill.inShop && lineSkill.band === 3 && lineSkill.chainTag === '链层 L1' && lineSkill.price === 2 && lineSkill.playerDesc.includes('14 点伤害') && lineSkill.playerDesc.includes('7 格直线上所有敌人') && lineSkill.playerDesc.includes('壁咚'), 'sk_l1_line must be L1 full-line pierce with wallSlam');
  const reapSkill = skillById.get('sk_l1_reap');
  assert(reapSkill && reapSkill.inShop && reapSkill.band === 2 && reapSkill.chainTag === '链层 L1' && reapSkill.price === 2 && reapSkill.playerDesc.includes('近 8 拍内击杀过敌人') && reapSkill.playerDesc.includes('回复 16 点生命') && reapSkill.playerDesc.includes('量表 +25'), 'sk_l1_reap must be L1 on_kill snowball');
  const siegeSkill = skillById.get('sk_l1_siege');
  assert(siegeSkill && siegeSkill.inShop && siegeSkill.faction === '派系·贰' && siegeSkill.band === 3 && siegeSkill.chainLevel === 'L2' && siegeSkill.price === 3 && siegeSkill.playerDesc.includes('16 点伤害') && siegeSkill.playerDesc.includes('围困') && siegeSkill.playerDesc.includes('量表 -15'), 'sk_l1_siege must be faction 2 L2 cluster snare suppressor');
  const surgeSkill = skillById.get('sk_l1_surge');
  assert(surgeSkill && surgeSkill.inShop && surgeSkill.band === 2 && surgeSkill.chainLevel === 'L2' && surgeSkill.chainTag === '链层 L2' && surgeSkill.price === 3 && surgeSkill.playerDesc.includes('16 点伤害') && surgeSkill.playerDesc.includes('7 格直线上所有敌人') && surgeSkill.playerDesc.includes('量表 -15') && surgeSkill.playerDesc.includes('量表 +18'), 'sk_l1_surge must be standalone L2 full-line tempo steal');
  const phaseSkill = skillById.get('sk_l1_phase');
  assert(phaseSkill && phaseSkill.inShop && phaseSkill.faction === '派系·壹' && phaseSkill.band === 1 && phaseSkill.bandTag.includes('布设') && phaseSkill.chainLevel === 'L2' && phaseSkill.price === 3 && phaseSkill.playerDesc.includes('12 点伤害') && phaseSkill.playerDesc.includes('日耀格域') && phaseSkill.playerDesc.includes('20 点护盾') && phaseSkill.playerDesc.includes('免控护膜'), 'sk_l1_phase must be faction 1 L2 day break-shield + beacon zone setup');
  const nightfallSkill = skillById.get('sk_l1_nightfall');
  assert(nightfallSkill && nightfallSkill.inShop && nightfallSkill.faction === '派系·壹' && nightfallSkill.band === 3 && nightfallSkill.chainLevel === 'L3' && nightfallSkill.price === 5 && nightfallSkill.playerDesc.includes('24 点伤害') && nightfallSkill.playerDesc.includes('迟缓') && nightfallSkill.playerDesc.includes('吟唱 1 拍') && !nightfallSkill.playerDesc.includes('影辉'), 'sk_l1_nightfall must be faction 1 L3 night ring slow nuke');
  const pArmor = skillById.get('sk_p_armor');
  assert(pArmor && pArmor.inShop && pArmor.bandTag === '被动' && pArmor.playerDesc.includes('最大生命 +45'), 'sk_p_armor must be generic passive');
  for (const num of ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖']) {
    const fName = `派系·${num}`;
    const count = payload.skills.filter((s) => s.inShop && !s.isMvpChain && s.faction === fName).length;
    assert(count === 2, `${fName} must have 2 shared faction skills in shop, got ${count}`);
  }

  const h05aL2 = skillById.get('sk_l2_05A');
  const h05aL3 = skillById.get('sk_l3_05A');
  const h05aL4 = skillById.get('sk_l4_05A');
  assert(h05aL2 && h05aL2.inShop && h05aL2.price === 3 && h05aL2.chainLevel === 'L2' && h05aL2.playerDesc.includes('击退 1 格') && h05aL2.playerDesc.includes('量表 +18'), 'sk_l2_05A push + gauge +18 in shop at 3 expected');
  assert(h05aL3 && h05aL3.inShop && h05aL3.price === 5 && h05aL3.chainLevel === 'L3' && h05aL3.playerDesc.includes('无视护盾') && h05aL3.playerDesc.includes('重伤') && h05aL3.playerDesc.includes('清空节拍'), 'sk_l3_05A pierceShield + wound + resetCadence in shop at 5 expected');
  assert(h05aL4 && h05aL4.inShop && h05aL4.price === 8 && h05aL4.chainLevel === 'L4' && h05aL4.playerDesc.includes('吟唱 1 拍') && h05aL4.playerDesc.includes('无视护盾') && h05aL4.playerDesc.includes('重置本技能冷却'), 'sk_l4_05A castTime 1 + onKillReset in shop at 8 expected');
  const h05bL2 = skillById.get('sk_l2_05B');
  const h05bL3 = skillById.get('sk_l3_05B');
  const h05bL4 = skillById.get('sk_l4_05B');
  assert(h05bL2 && h05bL2.inShop && h05bL2.price === 3 && h05bL2.playerDesc.includes('不能自主移动') && h05bL2.playerDesc.includes('拉拽'), 'sk_l2_05B pull + snare note missing');
  assert(h05bL3 && h05bL3.inShop && h05bL3.price === 5 && h05bL3.playerDesc.includes('24 点伤害') && h05bL3.playerDesc.includes('7 格直线上所有敌人'), 'sk_l3_05B per-target damage 24 full-line expected');
  assert(h05bL4 && h05bL4.inShop && h05bL4.price === 8 && h05bL4.playerDesc.includes('围困') && h05bL4.playerDesc.includes('吟唱 2 拍'), 'sk_l4_05B ring snare castTime 2 expected');
  const h14aL2 = skillById.get('sk_l2_14A');
  const h14aL3 = skillById.get('sk_l3_14A');
  const h14aL4 = skillById.get('sk_l4_14A');
  assert(h14aL2 && h14aL2.inShop && h14aL2.price === 3 && h14aL2.chainLevel === 'L2' && h14aL2.playerDesc.includes('回复 18 点生命') && h14aL2.playerDesc.includes('护盾'), 'sk_l2_14A heal 18 + shield 24 in shop at 3 expected');
  assert(h14aL3 && h14aL3.inShop && h14aL3.price === 5 && h14aL3.chainLevel === 'L3' && h14aL3.playerDesc.includes('28 点伤害') && h14aL3.playerDesc.includes('虚弱') && h14aL3.playerDesc.includes('能量 +1'), 'sk_l3_14A 28 dmg + weaken + energy in shop at 5 expected');
  assert(h14aL4 && h14aL4.inShop && h14aL4.price === 8 && h14aL4.chainLevel === 'L4' && h14aL4.playerDesc.includes('护盾') && h14aL4.playerDesc.includes('黑夜') && h14aL4.playerDesc.includes('白天'), 'sk_l4_14A dual-phase branches in shop at 8 expected');
  const h15aL2 = skillById.get('sk_l2_15A');
  const h15aL3 = skillById.get('sk_l3_15A');
  const h15aL4 = skillById.get('sk_l4_15A');
  assert(h15aL2 && h15aL2.inShop && h15aL2.price === 3 && h15aL2.chainLevel === 'L2' && h15aL2.playerDesc.includes('嘲讽') && h15aL2.playerDesc.includes('护盾'), 'sk_l2_15A taunt + shield in shop at 3 expected');
  assert(h15aL3 && h15aL3.inShop && h15aL3.price === 5 && h15aL3.chainLevel === 'L3' && h15aL3.playerDesc.includes('庇护格域') && h15aL3.playerDesc.includes('每 4 拍') && h15aL3.playerDesc.includes('嘲讽'), 'sk_l3_15A sanctuary zone + taunt bonus in shop at 5 expected');
  assert(h15aL4 && h15aL4.inShop && h15aL4.price === 8 && h15aL4.chainLevel === 'L4' && h15aL4.playerDesc.includes('护盾') && h15aL4.playerDesc.includes('眩晕'), 'sk_l4_15A shield slam + stun in shop at 8 expected');
  const h21aL2 = skillById.get('sk_l2_21A');
  const h21aL3 = skillById.get('sk_l3_21A');
  const h21aL4 = skillById.get('sk_l4_21A');
  assert(h21aL2 && h21aL2.inShop && h21aL2.price === 3 && h21aL2.chainLevel === 'L2' && h21aL2.playerDesc.includes('传染') && h21aL2.playerDesc.includes('重伤'), 'sk_l2_21A spread + wound in shop at 3 expected');
  assert(h21aL3 && h21aL3.inShop && h21aL3.price === 5 && h21aL3.chainLevel === 'L3' && h21aL3.playerDesc.includes('翻倍'), 'sk_l3_21A amplify in shop at 5 expected');
  assert(h21aL4 && h21aL4.inShop && h21aL4.price === 8 && h21aL4.chainLevel === 'L4' && h21aL4.playerDesc.includes('引爆'), 'sk_l4_21A detonate in shop at 8 expected');
  const h22aL2 = skillById.get('sk_l2_22A');
  const h22aL3 = skillById.get('sk_l3_22A');
  const h22aL4 = skillById.get('sk_l4_22A');
  assert(h22aL2 && h22aL2.inShop && h22aL2.price === 3 && h22aL2.chainLevel === 'L2' && h22aL2.playerDesc.includes('巨兽变身') && h22aL2.playerDesc.includes('重伤') && h22aL2.playerDesc.includes('拉拽'), 'sk_l2_22A morph claw/flail in shop at 3 expected');
  assert(h22aL3 && h22aL3.inShop && h22aL3.price === 5 && h22aL3.chainLevel === 'L3' && h22aL3.playerDesc.includes('碎甲') && h22aL3.playerDesc.includes('围困') && h22aL3.playerDesc.includes('护盾'), 'sk_l3_22A morph bite/bind in shop at 5 expected');
  assert(h22aL4 && h22aL4.inShop && h22aL4.price === 8 && h22aL4.chainLevel === 'L4' && h22aL4.playerDesc.includes('扇面') && h22aL4.playerDesc.includes('眩晕'), 'sk_l4_22A morph cone stun in shop at 8 expected');
  const h22bL2 = skillById.get('sk_l2_22B');
  const h22bL3 = skillById.get('sk_l3_22B');
  const h22bL4 = skillById.get('sk_l4_22B');
  assert(h22bL2 && h22bL2.inShop && h22bL2.price === 3 && h22bL2.chainLevel === 'L2' && h22bL2.playerDesc.includes('援护'), 'sk_l2_22B cover in shop at 3 expected');
  assert(h22bL3 && h22bL3.inShop && h22bL3.price === 5 && h22bL3.chainLevel === 'L3' && h22bL3.playerDesc.includes('扣除 24 点生命'), 'sk_l3_22B self_damage in shop at 5 expected');
  assert(h22bL4 && h22bL4.inShop && h22bL4.price === 8 && h22bL4.chainLevel === 'L4' && h22bL4.playerDesc.includes('锁血不死'), 'sk_l4_22B undying in shop at 8 expected');
  const h13aL2 = skillById.get('sk_l2_13A');
  const h13aL3 = skillById.get('sk_l3_13A');
  const h13aL4 = skillById.get('sk_l4_13A');
  assert(h13aL2 && h13aL2.inShop && h13aL2.price === 3 && h13aL2.chainLevel === 'L2' && h13aL2.bandTag === '被动' && h13aL2.playerDesc.includes('开局能量 +1') && h13aL2.playerDesc.includes('节拍 +1'), 'sk_l2_13A passive startEnergy + cadence in shop at 3 expected');
  assert(h13aL3 && h13aL3.inShop && h13aL3.price === 5 && h13aL3.chainLevel === 'L3' && h13aL3.playerDesc.includes('剥离') && h13aL3.playerDesc.includes('虚弱') && h13aL3.playerDesc.includes('量表 -20'), 'sk_l3_13A strip weaken gauge -20 in shop at 5 expected');
  assert(h13aL4 && h13aL4.inShop && h13aL4.price === 8 && h13aL4.chainLevel === 'L4' && h13aL4.playerDesc.includes('净化') && h13aL4.playerDesc.includes('34 点生命') && h13aL4.playerDesc.includes('无视护盾') && h13aL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_13A fate reboot & verdict castTime 1 in shop at 8 expected');
  const h13bL2 = skillById.get('sk_l2_13B');
  const h13bL3 = skillById.get('sk_l3_13B');
  const h13bL4 = skillById.get('sk_l4_13B');
  assert(h13bL2 && h13bL2.inShop && h13bL2.price === 3 && h13bL2.chainLevel === 'L2' && h13bL2.playerDesc.includes('援护') && h13bL2.playerDesc.includes('被伤害击破时'), 'sk_l2_13B cover + break shield in shop at 3 expected');
  assert(h13bL3 && h13bL3.inShop && h13bL3.price === 5 && h13bL3.chainLevel === 'L3' && h13bL3.playerDesc.includes('转嫁') && h13bL3.playerDesc.includes('碎甲') && h13bL3.playerDesc.includes('免控护膜'), 'sk_l3_13B transfer_debuff + brittle + immune in shop at 5 expected');
  assert(h13bL4 && h13bL4.inShop && h13bL4.price === 8 && h13bL4.chainLevel === 'L4' && h13bL4.playerDesc.includes('无视护盾') && h13bL4.playerDesc.includes('已损失生命') && h13bL4.playerDesc.includes('窃取') && h13bL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_13B castTime 1 pierceShield missing-hp steal_buff in shop at 8 expected');
  const h08aL2 = skillById.get('sk_l2_08A');
  const h08aL3 = skillById.get('sk_l3_08A');
  const h08aL4 = skillById.get('sk_l4_08A');
  assert(h08aL2 && h08aL2.inShop && h08aL2.price === 3 && h08aL2.chainLevel === 'L2' && h08aL2.playerDesc.includes('迅捷') && h08aL2.playerDesc.includes('护盾'), 'sk_l2_08A haste + shield in shop at 3 expected');
  assert(h08aL3 && h08aL3.inShop && h08aL3.price === 5 && h08aL3.chainLevel === 'L3' && h08aL3.playerDesc.includes('碎甲') && h08aL3.playerDesc.includes('存活召唤物'), 'sk_l3_08A brittle + summon scaling in shop at 5 expected');
  assert(h08aL4 && h08aL4.inShop && h08aL4.price === 8 && h08aL4.chainLevel === 'L4' && h08aL4.playerDesc.includes('引爆') && h08aL4.playerDesc.includes('重伤') && h08aL4.playerDesc.includes('吟唱 2 拍'), 'sk_l4_08A detonate summon wound castTime 2 in shop at 8 expected');
  const h18aL2 = skillById.get('sk_l2_18A');
  const h18aL3 = skillById.get('sk_l3_18A');
  const h18aL4 = skillById.get('sk_l4_18A');
  assert(h18aL2 && h18aL2.inShop && h18aL2.price === 3 && h18aL2.chainLevel === 'L2' && h18aL2.playerDesc.includes('迟缓') && h18aL2.playerDesc.includes('能量 +3'), 'sk_l2_18A slow + energy in shop at 3 expected');
  assert(h18aL3 && h18aL3.inShop && h18aL3.price === 5 && h18aL3.chainLevel === 'L3' && h18aL3.playerDesc.includes('迟缓') && h18aL3.playerDesc.includes('能量 -3'), 'sk_l3_18A energy siphon in shop at 5 expected');
  assert(h18aL4 && h18aL4.inShop && h18aL4.price === 8 && h18aL4.chainLevel === 'L4' && h18aL4.playerDesc.includes('扇面') && h18aL4.playerDesc.includes('耗尽自身全部能量'), 'sk_l4_18A cone overload in shop at 8 expected');
  const h07bL2 = skillById.get('sk_l2_07B');
  const h07bL3 = skillById.get('sk_l3_07B');
  const h07bL4 = skillById.get('sk_l4_07B');
  assert(h07bL2 && h07bL2.inShop && h07bL2.price === 3 && h07bL2.chainLevel === 'L2' && h07bL2.playerDesc.includes('连坐') && h07bL2.playerDesc.includes('传染') && h07bL2.playerDesc.includes('护盾'), 'sk_l2_07B spread fatal_link + shield in shop at 3 expected');
  assert(h07bL3 && h07bL3.inShop && h07bL3.price === 5 && h07bL3.chainLevel === 'L3' && h07bL3.playerDesc.includes('连坐') && h07bL3.playerDesc.includes('易伤'), 'sk_l3_07B fatal_link bonus + vulnerable in shop at 5 expected');
  assert(h07bL4 && h07bL4.inShop && h07bL4.price === 8 && h07bL4.chainLevel === 'L4' && h07bL4.playerDesc.includes('连坐') && h07bL4.playerDesc.includes('虚弱') && h07bL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_07B castTime 1 ring fatal_link + weaken in shop at 8 expected');
  const h07aL2 = skillById.get('sk_l2_07A');
  const h07aL3 = skillById.get('sk_l3_07A');
  const h07aL4 = skillById.get('sk_l4_07A');
  assert(h07aL2 && h07aL2.inShop && h07aL2.price === 3 && h07aL2.chainLevel === 'L2' && h07aL2.playerDesc.includes('净化') && h07aL2.playerDesc.includes('护盾'), 'sk_l2_07A cleanse + shield in shop at 3 expected');
  assert(h07aL3 && h07aL3.inShop && h07aL3.price === 5 && h07aL3.chainLevel === 'L3' && h07aL3.playerDesc.includes('剥离') && h07aL3.playerDesc.includes('28 点伤害'), 'sk_l3_07A strip + steal shield in shop at 5 expected');
  assert(h07aL4 && h07aL4.inShop && h07aL4.price === 8 && h07aL4.chainLevel === 'L4' && h07aL4.playerDesc.includes('剥离') && h07aL4.playerDesc.includes('沉默'), 'sk_l4_07A ring strip + silence in shop at 8 expected');
  const h11bL2 = skillById.get('sk_l2_11B');
  const h11bL3 = skillById.get('sk_l3_11B');
  const h11bL4 = skillById.get('sk_l4_11B');
  assert(h11bL2 && h11bL2.inShop && h11bL2.price === 3 && h11bL2.chainLevel === 'L2' && h11bL2.bandTag === '被动' && h11bL2.playerDesc.includes('开局能量 +1') && h11bL2.playerDesc.includes('放逐'), 'sk_l2_11B passive startEnergy + exile in shop at 3 expected');
  assert(h11bL3 && h11bL3.inShop && h11bL3.price === 5 && h11bL3.chainLevel === 'L3' && h11bL3.playerDesc.includes('凝滞') && h11bL3.playerDesc.includes('无其他友军'), 'sk_l3_11B isolated + freeze_gauge in shop at 5 expected');
  assert(h11bL4 && h11bL4.inShop && h11bL4.price === 8 && h11bL4.chainLevel === 'L4' && h11bL4.playerDesc.includes('无视护盾') && h11bL4.playerDesc.includes('放逐') && h11bL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_11B castTime 1 pierceShield exile in shop at 8 expected');
  const h11aL2 = skillById.get('sk_l2_11A');
  const h11aL3 = skillById.get('sk_l3_11A');
  const h11aL4 = skillById.get('sk_l4_11A');
  assert(h11aL2 && h11aL2.inShop && h11aL2.price === 3 && h11aL2.chainLevel === 'L2' && h11aL2.bandTag === '被动' && h11aL2.playerDesc.includes('开局能量 +1') && h11aL2.playerDesc.includes('冷却 -1'), 'sk_l2_11A passive startEnergy + cd reduction in shop at 3 expected');
  assert(h11aL3 && h11aL3.inShop && h11aL3.price === 5 && h11aL3.chainLevel === 'L3' && h11aL3.playerDesc.includes('无视护盾') && h11aL3.playerDesc.includes('虚弱'), 'sk_l3_11A pierceShield weaken in shop at 5 expected');
  assert(h11aL4 && h11aL4.inShop && h11aL4.price === 8 && h11aL4.chainLevel === 'L4' && h11aL4.playerDesc.includes('沉默') && h11aL4.playerDesc.includes('吟唱 2 拍'), 'sk_l4_11A ring pierceShield silence castTime 2 in shop at 8 expected');
  const h03bL2 = skillById.get('sk_l2_03B');
  const h03bL3 = skillById.get('sk_l3_03B');
  const h03bL4 = skillById.get('sk_l4_03B');
  assert(h03bL2 && h03bL2.inShop && h03bL2.price === 3 && h03bL2.chainLevel === 'L2' && h03bL2.playerDesc.includes('时钟单向快进') && h03bL2.playerDesc.includes('迅捷'), 'sk_l2_03B advance_clock + haste in shop at 3 expected');
  assert(h03bL3 && h03bL3.inShop && h03bL3.price === 5 && h03bL3.chainLevel === 'L3' && h03bL3.playerDesc.includes('无视护盾') && h03bL3.playerDesc.includes('碎甲'), 'sk_l3_03B hell pierceShield + brittle in shop at 5 expected');
  assert(h03bL4 && h03bL4.inShop && h03bL4.price === 8 && h03bL4.chainLevel === 'L4' && h03bL4.playerDesc.includes('时钟单向快进 150 拍') && h03bL4.playerDesc.includes('凝滞') && h03bL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_03B castTime 1 advance_clock 150 + freeze_gauge in shop at 8 expected');
  const h03aL2 = skillById.get('sk_l2_03A');
  const h03aL3 = skillById.get('sk_l3_03A');
  const h03aL4 = skillById.get('sk_l4_03A');
  assert(h03aL2 && h03aL2.inShop && h03aL2.price === 3 && h03aL2.chainLevel === 'L2' && h03aL2.playerDesc.includes('免控护膜') && h03aL2.playerDesc.includes('强击'), 'sk_l2_03A immune + empower in shop at 3 expected');
  assert(h03aL3 && h03aL3.inShop && h03aL3.price === 5 && h03aL3.chainLevel === 'L3' && h03aL3.playerDesc.includes('护盾') && h03aL3.playerDesc.includes('能量 -2'), 'sk_l3_03A dual-phase shield/energy drain in shop at 5 expected');
  assert(h03aL4 && h03aL4.inShop && h03aL4.price === 8 && h03aL4.chainLevel === 'L4' && h03aL4.playerDesc.includes('吟唱 4 拍') && h03aL4.playerDesc.includes('凝滞'), 'sk_l4_03A castTime 4 ring freeze_gauge in shop at 8 expected');
  const h10aL2 = skillById.get('sk_l2_10A');
  const h10aL3 = skillById.get('sk_l3_10A');
  const h10aL4 = skillById.get('sk_l4_10A');
  assert(h10aL2 && h10aL2.inShop && h10aL2.price === 3 && h10aL2.chainLevel === 'L2' && h10aL2.bandTag === '被动' && h10aL2.playerDesc.includes('开局能量 +1') && h10aL2.playerDesc.includes('窃取 3 点攻击') && h10aL2.playerDesc.includes('窃取 10 点量表'), 'sk_l2_10A passive steal atk/energy/gauge in shop at 3 expected');
  assert(h10aL3 && h10aL3.inShop && h10aL3.price === 5 && h10aL3.chainLevel === 'L3' && h10aL3.playerDesc.includes('转嫁') && h10aL3.playerDesc.includes('易伤') && h10aL3.playerDesc.includes('护盾'), 'sk_l3_10A transfer_debuff + vulnerable fallback + shield in shop at 5 expected');
  assert(h10aL4 && h10aL4.inShop && h10aL4.price === 8 && h10aL4.chainLevel === 'L4' && h10aL4.playerDesc.includes('无视护盾') && h10aL4.playerDesc.includes('窃取') && h10aL4.playerDesc.includes('迅捷') && h10aL4.playerDesc.includes('冷却 +4'), 'sk_l4_10A steal buff/atk/gauge + cd +4 + haste in shop at 8 expected');
  const h16aL2 = skillById.get('sk_l2_16A');
  const h16aL3 = skillById.get('sk_l3_16A');
  const h16aL4 = skillById.get('sk_l4_16A');
  assert(h16aL2 && h16aL2.inShop && h16aL2.price === 3 && h16aL2.chainLevel === 'L2' && h16aL2.playerDesc.includes('导雷') && h16aL2.playerDesc.includes('冷却 -3'), 'sk_l2_16A conduit + cd reduction in shop at 3 expected');
  assert(h16aL3 && h16aL3.inShop && h16aL3.price === 5 && h16aL3.chainLevel === 'L3' && h16aL3.playerDesc.includes('链式弹射') && h16aL3.playerDesc.includes('碎甲'), 'sk_l3_16A chain brittle in shop at 5 expected');
  assert(h16aL4 && h16aL4.inShop && h16aL4.price === 8 && h16aL4.chainLevel === 'L4' && h16aL4.playerDesc.includes('链式弹射') && h16aL4.playerDesc.includes('每多弹跳 1 次再 +7') && h16aL4.playerDesc.includes('吟唱 2 拍'), 'sk_l4_16A escalating chain castTime 2 in shop at 8 expected');
  const h12bL2 = skillById.get('sk_l2_12B');
  const h12bL3 = skillById.get('sk_l3_12B');
  const h12bL4 = skillById.get('sk_l4_12B');
  assert(h12bL2 && h12bL2.inShop && h12bL2.price === 3 && h12bL2.chainLevel === 'L2' && h12bL2.playerDesc.includes('击退 1 格') && h12bL2.playerDesc.includes('壁咚') && h12bL2.playerDesc.includes('护盾'), 'sk_l2_12B push wallSlam + shield in shop at 3 expected');
  assert(h12bL3 && h12bL3.inShop && h12bL3.price === 5 && h12bL3.chainLevel === 'L3' && h12bL3.playerDesc.includes('导雷') && h12bL3.playerDesc.includes('缴械'), 'sk_l3_12B conduit + disarm in shop at 5 expected');
  assert(h12bL4 && h12bL4.inShop && h12bL4.price === 8 && h12bL4.chainLevel === 'L4' && h12bL4.playerDesc.includes('拉拽') && h12bL4.playerDesc.includes('眩晕') && h12bL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_12B castTime 1 ring pull + stun in shop at 8 expected');
  const h12aL2 = skillById.get('sk_l2_12A');
  const h12aL3 = skillById.get('sk_l3_12A');
  const h12aL4 = skillById.get('sk_l4_12A');
  assert(h12aL2 && h12aL2.inShop && h12aL2.price === 3 && h12aL2.chainLevel === 'L2' && h12aL2.playerDesc.includes('坚壁') && h12aL2.playerDesc.includes('阻挡地形'), 'sk_l2_12A guard + wall check in shop at 3 expected');
  assert(h12aL3 && h12aL3.inShop && h12aL3.price === 5 && h12aL3.chainLevel === 'L3' && h12aL3.playerDesc.includes('击退 2 格') && h12aL3.playerDesc.includes('眩晕'), 'sk_l3_12A push 2 wall slam stun in shop at 5 expected');
  assert(h12aL4 && h12aL4.inShop && h12aL4.price === 8 && h12aL4.chainLevel === 'L4' && h12aL4.playerDesc.includes('7 格直线上所有敌人') && h12aL4.playerDesc.includes('眩晕') && h12aL4.playerDesc.includes('吟唱 2 拍'), 'sk_l4_12A full-line wall slam castTime 2 in shop at 8 expected');
  const h14bL2 = skillById.get('sk_l2_14B');
  const h14bL3 = skillById.get('sk_l3_14B');
  const h14bL4 = skillById.get('sk_l4_14B');
  assert(h14bL2 && h14bL2.inShop && h14bL2.price === 3 && h14bL2.chainLevel === 'L2' && h14bL2.playerDesc.includes('净化') && h14bL2.playerDesc.includes('坚壁'), 'sk_l2_14B cleanse + guard in shop at 3 expected');
  assert(h14bL3 && h14bL3.inShop && h14bL3.price === 5 && h14bL3.chainLevel === 'L3' && h14bL3.playerDesc.includes('已损失生命') && h14bL3.playerDesc.includes('强击'), 'sk_l3_14B missing-hp dmg + empower in shop at 5 expected');
  assert(h14bL4 && h14bL4.inShop && h14bL4.price === 8 && h14bL4.chainLevel === 'L4' && h14bL4.playerDesc.includes('锁血不死') && h14bL4.playerDesc.includes('能量 +2'), 'sk_l4_14B undying + energy +2 in shop at 8 expected');
  const h04bL2 = skillById.get('sk_l2_04B');
  const h04bL3 = skillById.get('sk_l3_04B');
  const h04bL4 = skillById.get('sk_l4_04B');
  assert(h04bL2 && h04bL2.inShop && h04bL2.price === 3 && h04bL2.chainLevel === 'L2' && h04bL2.playerDesc.includes('潜行') && h04bL2.playerDesc.includes('护盾'), 'sk_l2_04B untargetable + shield in shop at 3 expected');
  assert(h04bL3 && h04bL3.inShop && h04bL3.price === 5 && h04bL3.chainLevel === 'L3' && h04bL3.playerDesc.includes('魅惑') && h04bL3.playerDesc.includes('易伤') && h04bL3.playerDesc.includes('量表 +18'), 'sk_l3_04B charm + vulnerable + enemy gauge +18 in shop at 5 expected');
  assert(h04bL4 && h04bL4.inShop && h04bL4.price === 8 && h04bL4.chainLevel === 'L4' && h04bL4.playerDesc.includes('魅惑') && h04bL4.playerDesc.includes('碎甲') && h04bL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_04B castTime 1 ring charm + brittle in shop at 8 expected');
  const h06bL2 = skillById.get('sk_l2_06B');
  const h06bL3 = skillById.get('sk_l3_06B');
  const h06bL4 = skillById.get('sk_l4_06B');
  assert(h06bL2 && h06bL2.inShop && h06bL2.price === 3 && h06bL2.chainLevel === 'L2' && h06bL2.playerDesc.includes('重伤') && h06bL2.playerDesc.includes('量表 -14'), 'sk_l2_06B wound + gauge -14 in shop at 3 expected');
  assert(h06bL3 && h06bL3.inShop && h06bL3.price === 5 && h06bL3.chainLevel === 'L3' && h06bL3.playerDesc.includes('剥离') && h06bL3.playerDesc.includes('查封令'), 'sk_l3_06B strip + seal_order bonus in shop at 5 expected');
  assert(h06bL4 && h06bL4.inShop && h06bL4.price === 8 && h06bL4.chainLevel === 'L4' && h06bL4.playerDesc.includes('无视护盾') && h06bL4.playerDesc.includes('查封令') && h06bL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_06B castTime 1 ring pierceShield seal_order in shop at 8 expected');
  const h06aL2 = skillById.get('sk_l2_06A');
  const h06aL3 = skillById.get('sk_l3_06A');
  const h06aL4 = skillById.get('sk_l4_06A');
  assert(h06aL2 && h06aL2.inShop && h06aL2.price === 3 && h06aL2.chainLevel === 'L2' && h06aL2.playerDesc.includes('缴械') && h06aL2.playerDesc.includes('量表 -12'), 'sk_l2_06A disarm + gauge -12 in shop at 3 expected');
  assert(h06aL3 && h06aL3.inShop && h06aL3.price === 5 && h06aL3.chainLevel === 'L3' && h06aL3.playerDesc.includes('沉默') && h06aL3.playerDesc.includes('能量 -2'), 'sk_l3_06A silence + energy drain in shop at 5 expected');
  assert(h06aL4 && h06aL4.inShop && h06aL4.price === 8 && h06aL4.chainLevel === 'L4' && h06aL4.playerDesc.includes('无视护盾') && h06aL4.playerDesc.includes('吟唱 2 拍') && h06aL4.playerDesc.includes('眩晕'), 'sk_l4_06A pierceShield castTime 2 verdict in shop at 8 expected');
  const h19aL2 = skillById.get('sk_l2_19A');
  const h19aL3 = skillById.get('sk_l3_19A');
  const h19aL4 = skillById.get('sk_l4_19A');
  assert(h19aL2 && h19aL2.inShop && h19aL2.price === 3 && h19aL2.chainLevel === 'L2' && h19aL2.playerDesc.includes('强击') && h19aL2.playerDesc.includes('能量 +2') && h19aL2.playerDesc.includes('冷却 -2'), 'sk_l2_19A empower + energy +2 + cd -2 in shop at 3 expected');
  assert(h19aL3 && h19aL3.inShop && h19aL3.price === 5 && h19aL3.chainLevel === 'L3' && h19aL3.playerDesc.includes('沉默') && h19aL3.playerDesc.includes('能量 -2'), 'sk_l3_19A silence + energy drain in shop at 5 expected');
  assert(h19aL4 && h19aL4.inShop && h19aL4.price === 8 && h19aL4.chainLevel === 'L4' && h19aL4.playerDesc.includes('无视护盾') && h19aL4.playerDesc.includes('沉睡'), 'sk_l4_19A pierceShield wake nuke in shop at 8 expected');
  const h17aL2 = skillById.get('sk_l2_17A');
  const h17aL3 = skillById.get('sk_l3_17A');
  const h17aL4 = skillById.get('sk_l4_17A');
  assert(h17aL2 && h17aL2.inShop && h17aL2.price === 3 && h17aL2.chainLevel === 'L2' && h17aL2.playerDesc.includes('圣歌协战') && h17aL2.playerDesc.includes('护盾') && h17aL2.playerDesc.includes('能量 +2'), 'sk_l2_17A assist_oath + shield + energy in shop at 3 expected');
  assert(h17aL3 && h17aL3.inShop && h17aL3.price === 5 && h17aL3.chainLevel === 'L3' && h17aL3.playerDesc.includes('围困') && h17aL3.playerDesc.includes('重伤'), 'sk_l3_17A snare + wound in shop at 5 expected');
  assert(h17aL4 && h17aL4.inShop && h17aL4.price === 8 && h17aL4.chainLevel === 'L4' && h17aL4.playerDesc.includes('灼蚀格域') && h17aL4.playerDesc.includes('吟唱 3 拍'), 'sk_l4_17A hazard ring castTime 3 in shop at 8 expected');
  const h01aL2 = skillById.get('sk_l2_01A');
  const h01aL3 = skillById.get('sk_l3_01A');
  const h01aL4 = skillById.get('sk_l4_01A');
  assert(h01aL2 && h01aL2.inShop && h01aL2.price === 3 && h01aL2.chainLevel === 'L2' && h01aL2.playerDesc.includes('被伤害击破时') && h01aL2.playerDesc.includes('护盾'), 'sk_l2_01A break shield in shop at 3 expected');
  assert(h01aL3 && h01aL3.inShop && h01aL3.price === 5 && h01aL3.chainLevel === 'L3' && h01aL3.playerDesc.includes('嘲讽') && h01aL3.playerDesc.includes('碎甲'), 'sk_l3_01A taunt + brittle in shop at 5 expected');
  assert(h01aL4 && h01aL4.inShop && h01aL4.price === 8 && h01aL4.chainLevel === 'L4' && h01aL4.playerDesc.includes('至多 2 名') && h01aL4.playerDesc.includes('护盾') && h01aL4.playerDesc.includes('眩晕'), 'sk_l4_01A 2-ally stun break shield in shop at 8 expected');
  const h01bL2 = skillById.get('sk_l2_01B');
  const h01bL3 = skillById.get('sk_l3_01B');
  const h01bL4 = skillById.get('sk_l4_01B');
  assert(h01bL2 && h01bL2.inShop && h01bL2.price === 3 && h01bL2.chainLevel === 'L2' && h01bL2.playerDesc.includes('狂怒姿态') && h01bL2.playerDesc.includes('易伤'), 'sk_l2_01B fury + vulnerable in shop at 3 expected');
  assert(h01bL3 && h01bL3.inShop && h01bL3.price === 5 && h01bL3.chainLevel === 'L3' && h01bL3.playerDesc.includes('直线') && h01bL3.playerDesc.includes('虚弱'), 'sk_l3_01B fury line / calm weaken in shop at 5 expected');
  assert(h01bL4 && h01bL4.inShop && h01bL4.price === 8 && h01bL4.chainLevel === 'L4' && h01bL4.playerDesc.includes('无视护盾') && h01bL4.playerDesc.includes('静谧姿态') && h01bL4.playerDesc.includes('吟唱 1 拍'), 'sk_l4_01B castTime 1 pierceShield return calm in shop at 8 expected');
  const h09bL2 = skillById.get('sk_l2_09B');
  const h09bL3 = skillById.get('sk_l3_09B');
  const h09bL4 = skillById.get('sk_l4_09B');
  assert(h09bL2 && h09bL2.inShop && h09bL2.price === 3 && h09bL2.chainLevel === 'L2' && h09bL2.playerDesc.includes('交换位置') && h09bL2.playerDesc.includes('护盾'), 'sk_l2_09B swap + shield in shop at 3 expected');
  assert(h09bL3 && h09bL3.inShop && h09bL3.price === 5 && h09bL3.chainLevel === 'L3' && h09bL3.playerDesc.includes('空间锚') && h09bL3.playerDesc.includes('传染'), 'sk_l3_09B spread waybill in shop at 5 expected');
  assert(h09bL4 && h09bL4.inShop && h09bL4.price === 8 && h09bL4.chainLevel === 'L4' && h09bL4.playerDesc.includes('引爆') && h09bL4.playerDesc.includes('空间锚') && h09bL4.playerDesc.includes('拉拽'), 'sk_l4_09B ring detonate waybill + pull in shop at 8 expected');
  const h09aL2 = skillById.get('sk_l2_09A');
  const h09aL3 = skillById.get('sk_l3_09A');
  const h09aL4 = skillById.get('sk_l4_09A');
  assert(h09aL2 && h09aL2.inShop && h09aL2.price === 3 && h09aL2.chainLevel === 'L2' && h09aL2.playerDesc.includes('生命') && h09aL2.playerDesc.includes('冷却 -2'), 'sk_l2_09A self_damage + cd -2 in shop at 3 expected');
  assert(h09aL3 && h09aL3.inShop && h09aL3.price === 5 && h09aL3.chainLevel === 'L3' && h09aL3.playerDesc.includes('期票记账') && h09aL3.playerDesc.includes('迟缓'), 'sk_l3_09A bank dmg + slow in shop at 5 expected');
  assert(h09aL4 && h09aL4.inShop && h09aL4.price === 8 && h09aL4.chainLevel === 'L4' && h09aL4.playerDesc.includes('提前清算') && h09aL4.playerDesc.includes('70%') && h09aL4.playerDesc.includes('吟唱 2 拍'), 'sk_l4_09A settle bank early 70% castTime 2 in shop at 8 expected');

  for (const s of payload.skills) {
    assert(s.playerDesc && s.playerDesc.length <= 280, `playerDesc length ${s.id}: ${s.playerDesc.length}`);
    assert(s.bandTag && s.effectSteps.length >= 1, `missing bandTag/effectSteps ${s.id}`);
    for (const bad of FORBIDDEN_TERMS) {
      assert(!s.playerDesc.includes(bad), `forbidden term "${bad}" in ${s.id}`);
    }
    assert(!s.playerDesc.includes(s.id), `raw skill id leaked in playerDesc ${s.id}`);
    if (s.isMvpChain) {
      const expectedPrice = s.chainLevel === 'L1' ? 2 : s.chainLevel === 'L2' ? 3 : s.chainLevel === 'L3' ? 5 : 8;
      assert(s.inShop && s.price === expectedPrice, `MVP chain must be in shop at chain-level price ${s.id}`);
    }
  }

  const serialized = JSON.stringify(payload);
  assert(!serialized.includes('间隔'), '停用词「间隔」不得出现在生成数据中');
}

function renderEntitiesJs(payload) {
  return `// 自动生成，勿手改。源：npm run build:wiki（数据直接读取 play/src/sim/content/ 与 labels.ts）\n`
    + `window.WIKI_ENTITIES = ${JSON.stringify(payload)};\n`;
}

module.exports = { buildEntitiesPayload, renderEntitiesJs, FORBIDDEN_TERMS, loadRuntimeSources };

if (require.main === module) {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  if (outIndex >= 0 && args[outIndex + 1]) {
    const outFile = path.resolve(args[outIndex + 1]);
    const payload = buildEntitiesPayload();
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, renderEntitiesJs(payload), 'utf8');
    console.log(`WIKI ENTITIES WRITTEN: ${outFile}`);
  } else {
    const { buildWiki } = require('./build-wiki.cjs');
    const result = buildWiki();
    console.log(`WIKI PACKAGE REPLACED: ${result.outDir}`);
  }
}
