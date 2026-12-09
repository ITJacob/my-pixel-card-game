# MyPixelCardGame（里程碑 v3）

简笔画风格的**网页自动战斗构筑游戏**第一版可玩原型 + 配套规格文档。

- 底层玩法：取消玩家选靶与行为选择，对局内纯观战；优先级 / 条件规则成为每张技能自带的「出手策略」；战场改为开放式，英雄是场景中的精灵。
- 技术栈：PixiJS 8 + TypeScript + Vite，纯静态，零图片资产；确定性固定 tick 模拟层与表现层严格分离。
- 风格：简笔画（米黄纸底 / 扁平色块 / 粗墨描边 / 有限色板 / 几何化手绘轮廓），不是像素风，也不是字面线条画法。
- IP 仍为占位符（派系·壹…玖 / 英雄·壹…肆），命名专项后续再定。
- `D:/Projects/CardGame`（旧里程碑）仍是**只读参考源**，不要在其中做任何修改。

## 目录

```
play/                      游戏实现与站点源（唯一发布源）
├─ src/data.ts             定义态：常量、色板、英雄、策略、角度槽
├─ src/sim.ts              确定性模拟层（不依赖 Pixi）
├─ src/art.ts              简笔画角色、五类程序化特效、2.5D
├─ src/main.ts             三阶段状态机、观战 HUD、战报归因
├─ public/wiki/            旧设计资料库的冻结静态快照（/wiki/，待重构）
└─ package-lock.json
docs/                      v3 规格文档（10 份，见 docs/README.md）
.github/workflows/pages.yml  Pages 发布链：npm ci → npm run build → play/dist
archive/v2-20261209/       v2 全库归档（docs 186 文件 + site 3 文件，逐字节未改）
```

## 快速开始

```bash
cd play
npm ci
npm run dev       # http://127.0.0.1:5173/
npm run build     # tsc --noEmit + vite build → play/dist/
npm run preview   # http://127.0.0.1:4173/
```

首页 `/` 是游戏，`/wiki/` 是旧设计资料库（冻结快照）；两者都用相对路径，适配 GitHub Pages 项目子路径。

## 部署

push main 触发 `Deploy Game Pages`：构建 `play/dist/` 并整包上传。仓库 Settings → Pages → Source 需为 `GitHub Actions`。**push 需主人明确要求**。

## 纪律

1. 战斗内零决策输入；倍速 / 暂停 / 跳过 / 投降是观战控件，不进模拟层。
2. 同种子同编队逐位复现；逻辑层只用整数定点坐标，概率只在 Setup 期抽样。
3. 数值锚点一律标 `[PLACEHOLDER]` 并登记 `docs/09-归档与未决.md`，无 rationale 不填。
4. 归档目录只读；`_site/` 仍是本地历史产物，不入库、不参与发布。
5. 中文路径用 `git -c core.quotePath=false ...`；只 commit，push 需主人明确要求。
