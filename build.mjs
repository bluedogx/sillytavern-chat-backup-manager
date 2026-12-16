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
    '在「聊天记录」弹窗顶栏加入「备份」面板，用来浏览、搜索、预览、恢复和删除自动备份。',
    '',
    '- 支持按当前角色 / 全部备份查看，兼容新旧版备份命名（「含旧版备份」可切换）',
    '- 双击任意一行可直接预览楼层、搜 `#楼层号` 或下载原文件',
    '- 勾选或 Shift 连选后可批量复制到当前角色、复制并打开或删除',
    '- 新版酒馆导入即用；ST 1.14.x 或超大备份可配合仓库中的 `plugins/chat-backup-fast` 开启极速模式',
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
