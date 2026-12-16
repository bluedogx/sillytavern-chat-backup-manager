import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcPath = path.join(__dirname, 'src', 'chat-backup-manager.js');
const outPath = path.join(__dirname, '聊天备份管理器_酒馆助手导入脚本.json');

const scriptContent = fs.readFileSync(srcPath, 'utf8');

if (scriptContent.toLowerCase().includes('</script>')) {
  throw new Error('Script content must not contain literal "</script>" tag inside JS-Slash-Runner module wrapper.');
}

const scriptJson = {
  type: 'script',
  enabled: true,
  name: '聊天备份管理器',
  id: crypto.randomUUID(),
  content: scriptContent,
  info: [
    '### 📦 聊天备份管理器 (Chat Backup Manager Pro)',
    '',
    '在酒馆原生 **「聊天记录」** 弹窗顶部注入增强版 **「备份」** 管理面板，自动适配酒馆浅色/深色主题：',
    '- **当前角色 / 全部备份** 双视图切换、按日期分组吸顶与正文摘要清洗（自动过滤 `<think>` 等隐藏块）',
    '- **三代备份命名全兼容**：新版 SHA-256 短哈希、中文/原名直存，以及可自由开关的 **「含旧版备份」**',
    '- **实时筛选与批量操作**：支持整行点击勾选、Shift 区间连选、底部悬浮批量操作条（**复制到当前角色**、**复制并打开**、**批量删除**）',
    '- **大文件安全预览**：双击行即可预览，支持 30MB+ `.jsonl` 按最近/最早楼层与 `#楼层号` 检索、折叠思考过程与原文件下载',
    '- **双引擎自适应**：新版酒馆开箱即用（标准模式）；安装配套 `plugins/chat-backup-fast` 并开启 `enableServerPlugins: true` 后自动激活 **极速模式**（同步兼容 SillyTavern `1.14.x`）。',
  ].join('\n'),
  button: {
    enabled: true,
    buttons: [
      {
        name: '打开备份管理',
        visible: true,
      },
    ],
  },
  data: {},
  export_with: {
    data: true,
    button: true,
  },
};

fs.writeFileSync(outPath, JSON.stringify(scriptJson, null, 2), 'utf8');
console.log(`Successfully built: ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(2)} KB)`);
