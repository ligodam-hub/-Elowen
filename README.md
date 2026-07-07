# Elowen

Elowen 是一个桌面浏览器优先的 3D 自然奇幻肉鸽射击小游戏，使用 `Three.js + TypeScript + Vite` 从 0 搭建。

你将扮演森林守护者，在单张森林遗迹竞技场中生存、升级、构筑技能并最终击败 Boss“腐心古树”。

## Features

- 俯视角 3D 竞技场战斗
- `WASD` 移动，鼠标瞄准，自动射击，`Space` 冲刺
- 波次刷怪、精英敌人、Boss 终局
- 三选一升级系统
- 掉落系统：经验种子、治疗果、磁吸花粉、临时护盾
- 程序化 3D 几何、Canvas 贴图、SVG UI 图标、轻量粒子特效
- 本地设置：音量、画质、鼠标灵敏度
- 纯静态构建，无后端

## Controls

- `WASD`: 移动
- `Mouse`: 瞄准
- `Space`: 冲刺
- `Esc`: 暂停 / 继续

如果鼠标暂时不在游戏画布内，角色会自动优先锁定最近敌人，避免首局上手时完全失去输出。

## Run

```bash
npm install
npm run dev
```

打开本地地址：

```text
http://127.0.0.1:4173/
```

生产构建：

```bash
npm run build
npm run preview
```

## Gameplay Loop

1. 开始界面进入遗迹
2. 在单地图中生存并清怪
3. 击杀敌人获取经验与掉落
4. 升级时三选一强化构筑
5. 在后期波次迎战 Boss“腐心古树”
6. 胜利或死亡后立即再战

## Tech Notes

- 渲染：`Three.js`
- 构建：`Vite`
- 语言：`TypeScript`
- UI：原生 DOM + CSS 覆层
- 音效：Web Audio 程序化合成

代码按 3 层组织：

- `src/engine`: 输入、音频、固定步长主循环
- `src/game`: 配置、实体、战斗逻辑、波次、升级、掉落
- `src/ui`: HUD、菜单、升级和结算界面

## Art Pipeline

项目使用了混合美术方案：

- `src/assets/generated/elowen-title-splash.png`
  - 作为开始界面主视觉背景
- `public/art/concept-lineup.png`
  - 角色与敌人概念参考
- `public/art/icon-reference.png`
  - 武器 / 升级 / 掉落图标参考
- `public/art/ui-ornament-reference.png`
  - UI 装饰风格参考

游戏内 3D 主体没有依赖外部模型，而是用程序化几何、统一材质和粒子特效保证可运行与风格统一。

## Current Scope

本次交付不包含：

- 联机 / 多人
- 长期存档
- 移动端触控操作层
- 重型后处理
- 高模角色生产管线

## Browser Verification

本地已验证：

- `npm run typecheck`
- `npm run build`
- 浏览器打开开始界面
- 点击开始进入实机战斗
- HUD、自动射击、刷怪、击杀、掉落、暂停/结算界面可显示

说明：in-app Browser 在后台标签页会对 `requestAnimationFrame` 做节流，因此长时间的“升级弹窗到达时刻”验收会比前台真实游玩更慢；实际可玩版本以本地前台游玩为准。
