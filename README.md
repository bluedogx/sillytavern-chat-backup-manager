# SillyTavern Chat Backup Manager Pro（酒馆聊天备份管理器）

适用于 [酒馆助手 (JS-Slash-Runner / TavernHelper)](https://github.com/n0vi028/JS-Slash-Runner) 的即导即用脚本，在 SillyTavern 原生 **「聊天记录」** 弹窗中嵌入功能完备、自动适配浅色/深色主题的自动备份管理面板。

---

## ✨ 核心特性

- **无痕融入原生「聊天记录」弹窗**：在顶部栏接管 `备份 ^` 按钮；停用或卸载脚本时自动清理 DOM，瞬间恢复原生界面。
- **浅色 / 深色主题自动适配**：自动读取酒馆 `--SmartThemeBodyColor` 与 `--SmartThemeQuoteColor` 主题变量，浅色毛玻璃与深色主题下皆具备清晰可读的卡片层次。
- **当前角色 / 全部备份 双视图 + 按日期分组**：
  - 列表按「今天 / 昨天 / 日期」吸顶分组，展示精确时间、相对时间、文件大小与清洗后的正文预览（自动剥离 `<think>`、`<UpdateVariable>` 等隐藏标签）。
  - 完整兼容 SillyTavern 三代自动备份命名规则：
    1. **新版 SHA-256 8 位短哈希备份**（内置纯 JS 同步 SHA-256，非 HTTPS 局域网 / Termux 同样可用）
    2. **中文 / 原名直存备份**（如 `chat_角色名_20261216-061043.jsonl`）
    3. **旧版无哈希下划线折叠备份**（如 `chat_____20261216-061043.jsonl`），支持通过 **「含旧版备份」** 开关一键显示/隐藏；配合服务端极速插件还能通过首行 `character_name` 精准拆分同长度中文角色的冲突备份（例如多位两字中文角色共用的 `chat___*.jsonl`）。
- **轻量交互 + 底部悬浮批量操作条**：
  - 按日期、文件名或对话正文实时筛选。
  - 行内操作图标（预览 / 复制 / 删除）悬停浮现，**双击任意行直接打开预览**。
  - 支持点整行勾选、`Shift` 区间连选、三态全选框；勾选后底部平滑浮出批量操作条，支持 **复制到当前角色**（自动按备份时间戳命名防覆盖）、**复制并打开**、**批量永久删除**（含二次确认）。
- **大文件安全预览器**：针对 20MB~100MB+ 超长 `.jsonl` 备份采用行偏移索引与切片渲染，支持切换「最近 / 最早」、按关键词或 `#楼层号` 检索、自动折叠 `<think>` 思考过程、以及直接下载原 `.jsonl` 文件。
- **双引擎自适应**：
  - **标准模式（零配置，适用于内置 `/api/backups` 的新版酒馆）**：仅导入 `.json` 脚本即可使用全部功能，无需改动后端。
  - **极速模式（推荐，且完美支持 SillyTavern `1.14.x` 等尚未内置 `/api/backups` 的旧版酒馆）**：配合配套服务端插件 `plugins/chat-backup-fast`，采用首尾 48KB 切片扫描与服务端磁盘直拷，数百份备份（数百 MB ~ 数 GB）毫秒级秒开。

---

## 🚀 安装与使用

### 第一步：导入酒馆助手脚本（必选）

1. 下载本仓库根目录下的 [聊天备份管理器_酒馆助手导入脚本.json](./聊天备份管理器_酒馆助手导入脚本.json)。
2. 打开 SillyTavern -> **酒馆助手 (TavernHelper / JS-Slash-Runner)** -> **脚本** -> **全局脚本库** -> 点击 **「导入」**。
3. **打开脚本右侧的启用开关**（酒馆助手导入外部脚本默认关闭）。
4. 打开任意角色或群聊的 **「聊天记录」**，点击顶部栏的 **「备份」** 按钮即可展开面板（也可通过脚本快捷按钮 `打开备份管理` 一键呼出）。

---

### 第二步：启用「极速模式」服务端插件（可选；SillyTavern `1.14.x` 必装）

如果你正在使用尚未内置 `/api/backups` 接口的 SillyTavern `1.14.x`，或者备份目录体积较大（数十份 20MB+ `.jsonl`），推荐安装配套的零依赖服务端插件：

1. 打开 SillyTavern 根目录下的 `config.yaml`（Docker 部署为挂载目录中的 `config/config.yaml`），开启服务端插件：
   ```yaml
   enableServerPlugins: true
   ```
2. 将本仓库中的 `plugins/chat-backup-fast` 文件夹复制到 SillyTavern 的 `plugins/` 目录，最终结构为：
   ```text
   SillyTavern/plugins/chat-backup-fast/index.mjs
   ```
3. 重启 SillyTavern 服务端（确认日志出现 `Initializing plugin from .../chat-backup-fast/index.mjs`）。刷新酒馆页面后，备份面板右上角将自动亮起绿点 **`● 极速模式`**。

---

## 🛠️ 项目结构与二次构建

```text
.
├── 聊天备份管理器_酒馆助手导入脚本.json   # 酒馆助手直接导入文件（由 build.mjs 自动打包生成）
├── src/
│   └── chat-backup-manager.js            # 前端脚本源码
├── plugins/
│   └── chat-backup-fast/
│       └── index.mjs                     # 可选零依赖 SillyTavern 服务端极速插件
├── build.mjs                             # 打包脚本（Node.js >= 18）
├── LICENSE
└── README.md
```

修改 `src/chat-backup-manager.js` 后，运行以下命令即可重新打包：

```bash
node build.mjs
```

## 📄 License

[MIT](./LICENSE)
