# ⛏️ 泰拉工坊 — tModLoader 可视化模组制作引擎

像 MCreator 一样制作泰拉瑞亚 tModLoader 模组：**填数值、画 Boss 路径、传图片音频、配合成表，一键导出可在游戏内直接编译的完整模组工程。全程无需写代码。**

> 目标版本：**tModLoader 1.4.4 稳定版**（v2026.06+，对应泰拉瑞亚 1.4.4.9）
> 所有生成代码均按 1.4.4 官方 API 逐项核实（hjson 本地化 / `Recipe.CreateRecipe().Register()` / `SoundStyle` / `ItemDropRule.BossBag` 等），与网上大量 1.3 时代旧教程不同。

## 🚀 快速开始

1. **双击 `index.html`** 在浏览器打开（纯离线应用，无需安装任何环境；推荐 Chrome / Edge）。
2. 左侧「模组设置」填写内部名（英文字母开头）与显示名。
3. 添加内容：武器 / Boss / 敌怪 / 物品 / 饰品。
4. 点左下角 **「🚀 一键导入 tModLoader」**：
   - 首次使用会弹出文件夹选择框，选择 `文档\My Games\Terraria\tModLoader\ModSources` 并允许写入（只选这一次）；
   - 之后每次点击都会直接把模组源码写入该文件夹，零手动解压。
5. 启动 tModLoader → 创意工坊 → **开发模组 → 构建+重载**，完成！

> 旧版浏览器（Firefox/Safari）没有一键导入，可点「📦 导出模组 (ZIP)」，把 ZIP 里的 `你的模组名` 文件夹手动解压到上面的 ModSources 目录，效果相同。
> 编译前置：电脑需安装 [.NET 8.0 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)。

## ✨ 功能总览

### ⚔️ 武器
- 近战 / 远程 / 魔法 / 召唤 四系预设（自动配置 `useStyle`、`noMelee`、`DamageType`、弹药、魔力等）
- 伤害 / 额外暴击 / 击退 / 使用时间 / 价值（铂金→铜）/ 稀有度（带颜色预览）
- 原版弹幕搜索选择（5000+ 物品、1000+ 弹幕全量中文名搜索）
- 原版音效或自定义音频（wav/ogg/mp3，可试听）
- 内嵌合成配方编辑器

### 👑 Boss（核心特色：画图规划路径）
- **路径画布**：点击加点、拖拽移动、右键删除、手绘自动简化（RDP 算法）
- 环形循环 / 往返两种模式，**实时模拟飞行预览**
- 路径语义 = 相对玩家位置的偏移（符合泰拉 Boss 追踪行为），画布 16px = 1 游戏格
- 平滑巡航 / 冲刺突进两种移动风格；二阶段（血量阈值切换路径并提速）
- 自定义 Boss 音乐（放入 `Assets/Music/` 自动注册）或原版曲目
- 自动生成：Boss 召唤物（正确处理单人/联机召唤）、专家宝藏袋与掉落表、Boss 头像、击败存档记录（DownedBossSystem）、图鉴条目

### 💍 饰品
- 装备到饰品栏（`Item.accessory` + `UpdateAccessory`）
- 16 类属性加成：防御 / 最大生命 / 最大魔力 / 移速 / 跳跃 / 生命·魔力再生 / 随从位 / 挖矿 / 水下呼吸 / 免疫摔落 / 节省弹药 / 四系职业伤害·暴击·攻速 / 免疫异常状态（可多选叠加）
- 图片、稀有度价值、合成配方一应俱全；可被其他内容作为配料引用

### 👹 敌怪
- 6 种成熟 AI 预设（克隆原版：僵尸/恶魔之眼/蝙蝠/史莱姆/金鱼/兔子）
- 掉落表、生成条件（时段 × 15 种环境 × 权重）、图鉴风味文字、击杀计数旗帜

### ⚗️ 物品与合成
- 材料 / 消耗品（回血回魔、附加 Buff）
- 多条合成配方：原版任意物品或本模组内容作配料，26 种合成站台，水/岩浆/蜂蜜/微光附近条件

### 🖼️ 图片合规体系
- 模组图标自动缩放为规定的 80×80 与 30×30
- NPC/Boss 竖条精灵表自动校验「高度 ÷ 帧数」整除，一键裁切修复
- 所有图片带尺寸指引、游戏内比例预览、逐帧动画预览
- 未上传图片导出时自动生成占位图并附清单提示

### 💾 其他
- **🚀 一键导入 tModLoader**：Chrome/Edge 下把生成的模组源码直接写入 ModSources 文件夹（首次选择一次，之后零对话框；Firefox/Safari 自动回退为 ZIP 下载）
- IndexedDB 自动保存（刷新不丢）；项目可导出/导入 `.json`（含图片音频）
- 导出 ZIP 同时生成中文《安装说明.txt》

## 📁 工程结构

> 📚 **详细文档在 [docs/](docs/) 目录**：[项目总览](docs/项目总览.md) · [更新日志（历次版本明细）](docs/更新日志.md) · [参考资料（已核实的 1.4.4 API 事实）](docs/参考资料.md) · [交接说明（新会话接手必读）](docs/交接说明.md)

```
index.html              主界面
css/style.css           泰拉风格深色主题
js/
  vendor/jszip.min.js   内置离线打包库
  core/                 状态管理(IDB) / UI组件 / 资源管线
  editors/              模组/武器/Boss/敌怪/物品/配方编辑器 + 路径画布
  codegen/              1.4.4 代码生成引擎 + ZIP 导出 + 一键导入 tModLoader
  data/vanilla.js       原版 ID 数据集（自动生成，勿手改）
.datagen/               数据管线（抓取/解析/测试脚本，可整目录删除，不影响使用）
```

## 🔧 数据集再生成（可选）

`vanilla.js` 由 `.datagen/` 下的脚本生成（常量来自 docs.tmodloader.net 1.4.4 stable doxygen，中文名来自 terraria.wiki.gg/zh cargo API）：

```bash
python .datagen/fetch_zh.py   # 抓中文名（需网络）
node  .datagen/build_vanilla.js
node  .datagen/test_codegen.js  # 代码生成冒烟测试
```

## ⚠️ 已知边界（v1）

- 召唤武器生成的是「打出召唤弹幕」的基础版；正统随从（minion AI + buff）需进阶手写。
- 敌怪旗帜为收藏物品（击杀 50 只掉落），不做可摆放的旗帜 tile。
- 生成工程不含 .csproj——tModLoader 会在构建时自动生成。
- tModLoader 未来 1.4.5 版本 API 可能有变动，届时需更新模板（模板全部集中在 `js/codegen/modgen.js`）。

## 📚 参考资源

- [tModLoader Wiki](https://github.com/tModLoader/tModLoader/wiki/) · [API 文档 (stable=1.4.4)](https://docs.tmodloader.net/docs/stable/annotated.html)
- [ExampleMod 源码](https://github.com/tModLoader/tModLoader/tree/1.4.4/ExampleMod) —— 生成代码风格的对标对象
