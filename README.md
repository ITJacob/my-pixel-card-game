# MyPixelCardGame

简笔画风格的**网页自动战斗构筑游戏**：准备阶段排格位与出手链，对局纯观战，战报归因后再来一局。

- 玩法：局内零决策输入；优先级与条件规则是技能自带维度；战场逻辑层是六边形格盘（格坐标 / 格步距离 / 格数射程），表现层 2.5D 连续插值。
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
docs/                      玩法 DDD 规格（总览 + 7 册 + assets 配图）
.github/workflows/pages.yml Pages 发布链：npm ci → npm run build → play/dist
```

## 快速开始

`play/src/` 目前为空，`npm run dev / build` 会失败；纸面验收四条全过，实现待重建。线上 Pages 是上一次部署的产物。

```bash
cd play
npm ci
node proto/battle-probe.cjs        # 格盘纸面原型（无需构建）
# 重建 src/ 与 index.html 后：
npm run dev       # http://127.0.0.1:5173/
npm run build     # tsc --noEmit + vite build → play/dist/
npm run preview   # http://127.0.0.1:4173/
```

首页 `/` 是游戏，`/wiki/` 是设计资料库快照；两者都用相对路径，适配 GitHub Pages 项目子路径。

## 部署

push main 触发 `Deploy Game Pages`：构建 `play/dist/` 并整包上传。仓库 Settings → Pages → Source 需为 `GitHub Actions`。**push 需主人明确要求**。

## 纪律

1. 战斗内零决策输入；倍速 / 暂停 / 跳过 / 投降是观战控件，不进模拟层。
2. 同种子同编队逐位复现；逻辑层是六边形格盘（axial `(q,r)` / 格步数 / 格数射程），像素位置只在表现层，概率只在 Setup 期抽样。
3. 数值锚点必须写 rationale 并登记 `docs/ddd/00-上下文地图.md` §五；**没有 rationale 的数不填**。
4. 中文路径用 `git -c core.quotePath=false ...`；只 commit 指定文件，不动并行未提交改动；**只 commit，push 需主人明确要求**。
