# Elowen Model Replacement Map

## 已接入 GLB

| 资产位 | 游戏内用途 | 当前模型文件 |
| --- | --- | --- |
| 玩家角色 | 主角本体 | `public/models/player/forest-guardian.glb` |
| 敌人 `sporeling` | 近战孢子体 | `public/models/enemies/sporeling.glb` |
| 敌人 `vinebeast` | 冲锋藤兽 | `public/models/enemies/vinebeast.glb` |
| 敌人 `treespirit` | 远程树精 | `public/models/enemies/treespirit.glb` |
| 敌人 `elderhulk` | 精英腐化巨木 | `public/models/enemies/elderhulk.glb` |
| 敌人 `corruptheart` | Boss 腐心古树 | `public/models/enemies/corruptheart.glb` |
| 场景 `altarShrine` | 中央祭坛 / Boss 出现点 | `public/models/environment/altar-shrine.glb` |
| 场景 `standingStone` | 竞技场边缘立石 | `public/models/environment/standing-stone.glb` |
| 场景 `ruinsPillar` | 障碍物遗迹柱组 | `public/models/environment/ruins-pillar.glb` |
| 场景 `rootArch` | 根须拱门 / 大型植被点缀 | `public/models/environment/root-arch.glb` |
| 掉落 `xp` | 经验种子 | `public/models/pickups/xp-seed.glb` |
| 掉落 `heal` | 治疗果 | `public/models/pickups/heal-fruit.glb` |
| 掉落 `magnet` | 磁吸花粉 | `public/models/pickups/magnet-pollen.glb` |
| 掉落 `shield` | 临时护盾 | `public/models/pickups/temp-shield.glb` |

## 仍保留程序化实现

| 资产位 | 原因 |
| --- | --- |
| 投射物 `thorn` / `spore` / `root` / `enemyBolt` / `bossSeed` | 数量高、生命周期短，用几何体和发光材质更轻量 |
| 技能体 `守护灵环` | 环绕数量多，程序化球体更稳定 |
| 地面与 arena ring | 需要平铺、重复和可控碰撞，Canvas 贴图更合适 |
| 小型植被填充 | 当前高模植被只有根须拱门一种，保留程序化草叶避免重复感过强 |
| UI 图标 | 继续走 DOM + SVG，清晰度和适配更好 |

## 后续可继续替换

| 推荐下一批 | 说明 |
| --- | --- |
| 玩家独立武器 | 现在的玩家模型是角色和武器一体式，换武器和动画都会受限 |
| 远程技能体 | 如果要更强的视觉风格，可以单独补 `孢子追踪` 和 `根须爆裂` 的高模特效体 |
| 更多植被变体 | 增加蘑菇簇、发光草、矮灌木，可减少场景重复感 |
