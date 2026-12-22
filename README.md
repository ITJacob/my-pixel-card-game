# MyPixelCardGame

简笔画风格的**单人 PVE 网页自动战斗构筑游戏**：开局 3 选 1 选英雄 → 对局纯观战 → 金币与利息结算 → 整备期买英雄 / 买技能 / 调站位 → 下一轮，直到生命归零或通关第 50 轮 Boss。

- 玩法：局内零决策输入；优先级与条件规则是技能自带维度；4 槽装配（天赋 1 + 装配 3）、上场 1–4 人（上限 4）；战场逻辑层是六边形格盘（格坐标 / 格步距离 / 格数射程），表现层 2.5D 连续插值。
- 技术：PixiJS 8 + TypeScript + Vite，纯静态，零图片资产；确定性固定 tick 模拟层与表现层严格分离。
- 风格：米黄纸底 / 扁平色块 / 粗墨描边 / 有限色板 / 几何化手绘轮廓，不是像素风，也不是字面线条画法。
- IP 占位符期：派系「派系·壹…玖」、英雄「英雄·壹…肆」。
- `D:/Projects/CardGame` 是只读参考源，不在其中做任何修改。

## 目录

```
play/                      游戏实现与站点源（唯一发布源）
├─ proto/battle-probe.cjs   格盘纸面原型（独立、无依赖、可复核）
├─ public/wiki/             设计资料库的冻结静态快照（/wiki/）
├─ package.json / vite.config.ts / tsconfig.json / package-lock.json
└─ src/                    游戏实现
docs/                      玩法 DDD 规格（总览 + 12 册 + 备选区 + assets 配图）
.github/workflows/pages.yml Pages 发布链（npm ci → npm run build，首页游戏与 /wiki/ 快照整包发布）
```

## 快速开始

`play/src/` 包含确定性模拟、战役循环、Pixi 观战与整备 UI；`npm run dev / build` 已可用。纸面原型保留在 `play/proto/` 供对照复核。

```bash
cd play
npm ci
npm test             # sim + run 自动化验证
node proto/battle-probe.cjs        # 格盘纸面原型（无需构建）
npm run dev       # http://127.0.0.1:5173/
npm run build     # tsc --noEmit + vite build → play/dist/
npm run preview   # http://127.0.0.1:4173/
```

首页 `/` 是游戏，`/wiki/` 是设计资料库快照；两者都用相对路径，适配 GitHub Pages 项目子路径。

## 部署

push main 触发 `Deploy Game Pages`：工作流在 `play/` 执行 `npm ci` 与 `npm run build`，Vite 将游戏首页和 `play/public/wiki` 快照共同写入 `play/dist` 后整包发布 `/` 与 `/wiki/`。仓库 Settings → Pages → Source 需为 `GitHub Actions`。**push 需主人明确要求**。

## 纪律

1. 战斗内零决策输入；倍速 / 暂停 / 跳过 / 投降是观战控件，不进模拟层。
2. 同主种子同整备选择逐位复现；逻辑层是六边形格盘（axial `(q,r)` / 格步数 / 格数射程），像素位置只在表现层，概率只在整备期与 Setup 期抽样。
3. 数值锚点必须写 rationale 并登记 `docs/ddd/00-上下文地图.md` §五；**没有 rationale 的数不填**。
4. 中文路径用 `git -c core.quotePath=false ...`；只 commit 指定文件，不动并行未提交改动；**只 commit，push 需主人明确要求**。
