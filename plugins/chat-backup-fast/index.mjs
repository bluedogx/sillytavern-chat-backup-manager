/**
 * SillyTavern 聊天备份管理器 - 可选极速服务端插件 (Server Plugin)
 *
 * 作用：
 * 为前端「聊天备份管理器（酒馆助手脚本）」提供 ⚡ 极速插件模式：
 * 1. 列表扫描仅读取文件 stat + 首尾 32KB 切片，数 GB 的备份目录也能在 10~30ms 内秒开（告别原生接口全量逐行扫描数秒卡顿）。
 * 2. 预览大体积 .jsonl（如 20MB~100MB）支持服务端按需取首尾楼层或关键词检索，无需将整份巨型文件下载到浏览器。
 * 3. 复制备份到当前角色直接在服务端执行磁盘级 fs.copyFile，零上传下载开销，毫秒级完成且自动防重名。
 *
 * 安装方法（可选，不装本插件时酒馆助手脚本也会自动回退为「原生接口模式」正常工作）：
 * 1. 在 SillyTavern 根目录的 config.yaml 中确保开启：enableServerPlugins: true
 * 2. 将整个 chat-backup-fast 文件夹复制到 SillyTavern/plugins/chat-backup-fast/
 * 3. 重启 SillyTavern 服务端，打开聊天记录 -> 备份，即可看到绿色的「⚡ 极速插件模式」标识。
 */

import fs, { promises as fsp } from 'node:fs';
import path from 'node:path';

export const info = {
    id: 'chat-backup-fast',
    name: 'Chat Backup Fast Helper',
    description: 'High-speed tail-reading, previewing, batch copying, and deletion for SillyTavern chat backups.',
};

const CHAT_BACKUPS_PREFIX = 'chat_';
const HEAD_BYTES = 8 * 1024;
const TAIL_BYTES = 48 * 1024;
const FULL_READ_LIMIT = 16 * 1024 * 1024;
const HIDDEN_BLOCK_RE = /<(think|thinking|reasoning|updatevariable|status[\w-]*)\b[^>]*>[\s\S]*?<\/\1>/gi;

/**
 * 生成列表预览摘要：去掉思维链/变量更新等隐藏块与标签，只保留正文开头
 */
function makeSnippet(mes) {
    const raw = String(mes || '');
    const stripped = raw
        .replace(HIDDEN_BLOCK_RE, ' ')
        .replace(/<\/?[a-z][\w:-]*(?:\s[^<>]{0,200})?\/?>/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const text = stripped || raw.replace(/\s+/g, ' ').trim();
    return text.length > 360 ? `${text.slice(0, 360)}…` : text;
}

function sanitizeFileName(name) {
    return String(name || '')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/^\.+/, '_')
        .trim();
}

function isSafeSubPath(parentDir, targetPath) {
    const rel = path.relative(parentDir, targetPath);
    return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    const val = bytes / Math.pow(1024, i);
    return `${val >= 100 ? val.toFixed(0) : val.toFixed(2)} ${units[i]}`;
}

function tryParseJson(line) {
    if (!line) return null;
    const trimmed = line.trim();
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
    try {
        return JSON.parse(trimmed);
    } catch {
        return null;
    }
}

function extractJsonStringField(text, fieldName) {
    const re = new RegExp(`"${fieldName}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`);
    const m = text.match(re);
    if (!m) return '';
    try {
        return JSON.parse(`"${m[1]}"`);
    } catch {
        return m[1];
    }
}

/**
 * 极速读取单个备份文件的元信息与最后一条消息预览（只读首部 8KB + 尾部 48KB）
 */
async function getFastBackupInfo(filePath, fileName) {
    let stats;
    try {
        stats = await fsp.stat(filePath);
    } catch (err) {
        if (err && err.code === 'ENOENT') return null;
        throw err;
    }

    const baseInfo = {
        file_id: path.parse(fileName).name,
        file_name: fileName,
        file_size: formatBytes(stats.size),
        size_bytes: stats.size,
        last_mes: stats.mtimeMs,
        mes: '',
        last_speaker: '',
        header_char_name: '',
        header_user_name: '',
    };

    if (stats.size === 0) {
        baseInfo.mes = '[空备份文件]';
        return baseInfo;
    }

    let fh;
    try {
        fh = await fsp.open(filePath, 'r');

        // 1. 读取头部提取第一行 header 信息（即使 chat_metadata 超过 8KB 也能通过前缀字段精准提取）
        const headLen = Math.min(stats.size, HEAD_BYTES);
        const headBuf = Buffer.allocUnsafe(headLen);
        const { bytesRead: headRead } = await fh.read(headBuf, 0, headLen, 0);
        const headText = headBuf.subarray(0, headRead).toString('utf8');
        const firstNewline = headText.indexOf('\n');
        const firstLine = firstNewline >= 0 ? headText.slice(0, firstNewline) : headText;
        const headerObj = tryParseJson(firstLine);
        if (headerObj) {
            baseInfo.header_char_name = String(headerObj.character_name || headerObj.name || '');
            baseInfo.header_user_name = String(headerObj.user_name || '');
        } else {
            const headSample = firstLine.slice(0, 2048);
            baseInfo.header_char_name = extractJsonStringField(headSample, 'character_name') || extractJsonStringField(headSample, 'name');
            baseInfo.header_user_name = extractJsonStringField(headSample, 'user_name');
        }

        // 2. 读取尾部提取最后一条有效消息
        const tailLen = Math.min(stats.size, TAIL_BYTES);
        const tailOffset = Math.max(0, stats.size - tailLen);
        let tailText;
        if (tailOffset === 0 && tailLen === headLen) {
            tailText = headText;
        } else {
            const tailBuf = Buffer.allocUnsafe(tailLen);
            const { bytesRead: tailRead } = await fh.read(tailBuf, 0, tailLen, tailOffset);
            tailText = tailBuf.subarray(0, tailRead).toString('utf8');
        }

        const lines = tailText.split(/\r?\n/);
        // 若从文件中间截断，第一行可能是不完整的 UTF-8 / JSON，跳过第一行（除非从 0 开始）
        const minIdx = tailOffset > 0 ? 1 : 0;
        for (let i = lines.length - 1; i >= minIdx; i--) {
            const obj = tryParseJson(lines[i]);
            if (obj && typeof obj.mes === 'string') {
                baseInfo.last_speaker = String(obj.name || '');
                baseInfo.mes = makeSnippet(obj.mes);
                if (obj.send_date && !Number.isNaN(Date.parse(obj.send_date))) {
                    // 保留文件 mtimeMs 作为主排序依据，附带最后消息时间
                    baseInfo.last_send_date = obj.send_date;
                }
                break;
            }
        }

        // 最后一楼超过尾部切片（常见于带大量 swipes 的长楼层）：文件不大时整份读取解析最后一楼
        if (!baseInfo.mes && tailOffset > 0 && stats.size <= FULL_READ_LIMIT) {
            const fullBuf = Buffer.allocUnsafe(stats.size);
            const { bytesRead } = await fh.read(fullBuf, 0, stats.size, 0);
            const fullLines = fullBuf.subarray(0, bytesRead).toString('utf8').split(/\r?\n/);
            for (let i = fullLines.length - 1; i >= 1; i--) {
                const obj = tryParseJson(fullLines[i]);
                if (obj && typeof obj.mes === 'string') {
                    baseInfo.last_speaker = String(obj.name || '');
                    baseInfo.mes = makeSnippet(obj.mes);
                    break;
                }
            }
        }
    } catch (err) {
        console.warn('[chat-backup-fast] Failed reading slice for', fileName, err);
    } finally {
        if (fh) await fh.close().catch(() => {});
    }

    return baseInfo;
}

export async function init(router) {
    // 探针接口：供前端自动检测是否处于「⚡ 极速插件模式」
    router.get('/ping', (_req, res) => {
        res.json({ ok: true, mode: 'fast-plugin', version: '1.0.0' });
    });

    // 极速列出所有聊天备份
    router.post('/list', async (req, res) => {
        try {
            const backupsDir = req.user?.directories?.backups;
            if (!backupsDir || !fs.existsSync(backupsDir)) {
                return res.json({ ok: true, items: [] });
            }

            const dirents = await fsp.readdir(backupsDir, { withFileTypes: true });
            const files = dirents
                .filter(d => d.isFile() && d.name.startsWith(CHAT_BACKUPS_PREFIX) && d.name.toLowerCase().endsWith('.jsonl'))
                .map(d => d.name);

            // 控制并发度（16 并发读取切片），兼顾 NVMe 与机械硬盘
            const items = [];
            const concurrency = 16;
            for (let i = 0; i < files.length; i += concurrency) {
                const chunk = files.slice(i, i + concurrency);
                const chunkRes = await Promise.all(
                    chunk.map(name => getFastBackupInfo(path.join(backupsDir, name), name)),
                );
                for (const infoItem of chunkRes) {
                    if (infoItem) items.push(infoItem);
                }
            }

            items.sort((a, b) => (b.last_mes || 0) - (a.last_mes || 0));
            return res.json({ ok: true, items });
        } catch (error) {
            console.error('[chat-backup-fast] /list error:', error);
            return res.status(500).json({ ok: false, error: String(error?.message || error) });
        }
    });

    // 按需预览备份（支持最新 N 楼 / 最早 N 楼 / 关键词搜索，避免把 30MB+ 文件传给前端）
    router.post('/preview', async (req, res) => {
        try {
            const backupsDir = req.user?.directories?.backups;
            const safeName = sanitizeFileName(req.body?.name);
            if (!backupsDir || !safeName.startsWith(CHAT_BACKUPS_PREFIX) || !safeName.endsWith('.jsonl')) {
                return res.status(400).json({ ok: false, error: 'Invalid backup filename' });
            }

            const filePath = path.join(backupsDir, safeName);
            if (!isSafeSubPath(backupsDir, filePath) || !fs.existsSync(filePath)) {
                return res.status(404).json({ ok: false, error: 'Backup not found' });
            }

            const mode = req.body?.mode || 'tail'; // 'tail' | 'head' | 'search'
            const limit = Math.min(200, Math.max(10, Number(req.body?.limit) || 50));
            const query = String(req.body?.query || '').trim().toLowerCase();

            const raw = await fsp.readFile(filePath, 'utf8');
            const rawLines = raw.split(/\r?\n/).filter(Boolean);

            let header = null;
            const messages = [];
            for (let i = 0; i < rawLines.length; i++) {
                const parsed = tryParseJson(rawLines[i]);
                if (!parsed) continue;
                if (i === 0 && (parsed.chat_metadata !== undefined || parsed.user_name !== undefined) && parsed.mes === undefined) {
                    header = parsed;
                    continue;
                }
                if (typeof parsed.mes === 'string') {
                    messages.push({
                        floor: messages.length,
                        name: parsed.name || (parsed.is_user ? 'User' : 'Character'),
                        is_user: Boolean(parsed.is_user),
                        is_system: Boolean(parsed.is_system),
                        send_date: parsed.send_date || '',
                        mes: parsed.mes,
                    });
                }
            }

            const totalMessages = messages.length;
            let sliced;
            if (query) {
                sliced = messages.filter(
                    m => m.mes.toLowerCase().includes(query) || String(m.name).toLowerCase().includes(query) || `#${m.floor}` === query,
                ).slice(-limit);
            } else if (mode === 'head') {
                sliced = messages.slice(0, limit);
            } else {
                sliced = messages.slice(Math.max(0, totalMessages - limit));
            }

            return res.json({
                ok: true,
                file_name: safeName,
                total_messages: totalMessages,
                header,
                messages: sliced,
            });
        } catch (error) {
            console.error('[chat-backup-fast] /preview error:', error);
            return res.status(500).json({ ok: false, error: String(error?.message || error) });
        }
    });

    // 服务端直接磁盘复制备份到当前角色或群聊（无需下载再上传）
    router.post('/copy', async (req, res) => {
        try {
            const backupsDir = req.user?.directories?.backups;
            const chatsDir = req.user?.directories?.chats;
            const groupChatsDir = req.user?.directories?.groupChats;

            const names = Array.isArray(req.body?.names) ? req.body.names : (req.body?.name ? [req.body.name] : []);
            const isGroup = Boolean(req.body?.is_group);
            const avatarDirName = String(req.body?.avatar_url || '').replace(/\.png$/i, '');
            const labelPrefix = sanitizeFileName(req.body?.character_name || avatarDirName || 'Chat') || 'Chat';

            if (!backupsDir || names.length === 0) {
                return res.status(400).json({ ok: false, error: 'Missing backup names' });
            }

            let targetDir;
            if (isGroup) {
                targetDir = groupChatsDir;
            } else {
                if (!avatarDirName) {
                    return res.status(400).json({ ok: false, error: 'Missing character avatar_url' });
                }
                targetDir = path.join(chatsDir, sanitizeFileName(avatarDirName));
                if (!isSafeSubPath(chatsDir, targetDir)) {
                    return res.status(400).json({ ok: false, error: 'Invalid target character directory' });
                }
            }

            await fsp.mkdir(targetDir, { recursive: true });

            const copiedFiles = [];
            for (const rawName of names) {
                const safeSrcName = sanitizeFileName(rawName);
                if (!safeSrcName.startsWith(CHAT_BACKUPS_PREFIX) || !safeSrcName.endsWith('.jsonl')) {
                    continue;
                }
                const srcPath = path.join(backupsDir, safeSrcName);
                if (!isSafeSubPath(backupsDir, srcPath) || !fs.existsSync(srcPath)) {
                    continue;
                }

                // 提取时间戳标签用于生成清晰可读的聊天记录文件名
                const tsMatch = safeSrcName.match(/_(\d{8}-\d{6}(?:-\d+)?)\.jsonl$/i);
                let timeLabel;
                if (tsMatch) {
                    const rawTs = tsMatch[1];
                    timeLabel = `${rawTs.slice(0, 4)}-${rawTs.slice(4, 6)}-${rawTs.slice(6, 8)} ${rawTs.slice(9, 11)}h${rawTs.slice(11, 13)}m${rawTs.slice(13, 15)}s`;
                } else {
                    const now = new Date();
                    timeLabel = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
                }

                const baseStem = sanitizeFileName(`${labelPrefix} - 备份 ${timeLabel}`);
                let candidateStem = baseStem;
                let suffix = 2;
                while (fs.existsSync(path.join(targetDir, `${candidateStem}.jsonl`))) {
                    candidateStem = `${baseStem} (${suffix})`;
                    suffix++;
                }

                const destPath = path.join(targetDir, `${candidateStem}.jsonl`);
                await fsp.copyFile(srcPath, destPath);
                copiedFiles.push(candidateStem);
            }

            return res.json({ ok: true, copied: copiedFiles });
        } catch (error) {
            console.error('[chat-backup-fast] /copy error:', error);
            return res.status(500).json({ ok: false, error: String(error?.message || error) });
        }
    });

    // 下载单个原始 .jsonl 备份文件（兼容 1.14.x 等无原生 /api/backups/chat/download 的旧版酒馆）
    router.post('/download', (req, res) => {
        try {
            const backupsDir = req.user?.directories?.backups;
            const safeName = sanitizeFileName(req.body?.name);
            if (!backupsDir || !safeName.startsWith(CHAT_BACKUPS_PREFIX) || !safeName.endsWith('.jsonl')) {
                return res.status(400).json({ ok: false, error: 'Invalid backup filename' });
            }
            const filePath = path.join(backupsDir, safeName);
            if (!isSafeSubPath(backupsDir, filePath) || !fs.existsSync(filePath)) {
                return res.status(404).json({ ok: false, error: 'Backup not found' });
            }
            return res.download(filePath, safeName);
        } catch (error) {
            console.error('[chat-backup-fast] /download error:', error);
            return res.status(500).json({ ok: false, error: String(error?.message || error) });
        }
    });

    // 批量删除备份文件
    router.post('/delete', async (req, res) => {
        try {
            const backupsDir = req.user?.directories?.backups;
            const names = Array.isArray(req.body?.names) ? req.body.names : (req.body?.name ? [req.body.name] : []);
            if (!backupsDir || names.length === 0) {
                return res.status(400).json({ ok: false, error: 'Missing backup names' });
            }

            const deleted = [];
            for (const rawName of names) {
                const safeName = sanitizeFileName(rawName);
                if (!safeName.startsWith(CHAT_BACKUPS_PREFIX) || !safeName.endsWith('.jsonl')) {
                    continue;
                }
                const targetPath = path.join(backupsDir, safeName);
                if (!isSafeSubPath(backupsDir, targetPath)) {
                    continue;
                }
                if (fs.existsSync(targetPath)) {
                    await fsp.unlink(targetPath);
                    deleted.push(safeName);
                }
            }

            return res.json({ ok: true, deleted });
        } catch (error) {
            console.error('[chat-backup-fast] /delete error:', error);
            return res.status(500).json({ ok: false, error: String(error?.message || error) });
        }
    });
}
