/**
 * 聊天备份管理器 (Chat Backup Manager Pro) - 酒馆助手 (JS-Slash-Runner) 脚本源码
 *
 * 功能特性：
 * - 完美嵌入酒馆原生「聊天记录」弹窗顶部栏（替换简陋的原生备份列表，停用脚本时自动无痕恢复）
 * - 支持「当前角色 / 全部备份」双标签页切换与实时数量统计
 * - 完整兼容 SillyTavern 三代备份命名规则：
 *   1. 新版 SHA-256 短哈希命名 (chat____a1b2c3d4_20261216-061043.jsonl)
 *   2. 中文/原名直存命名 (chat_角色名_20261216-061043.jsonl)
 *   3. 旧版无哈希下划线折叠命名 (chat_____20261216-061043.jsonl)，可通过「含旧版备份」开关自由切换
 * - 支持按时间、文件名、消息内容实时筛选
 * - 支持全选当前列表、Shift 连选、批量复制到当前角色、一键复制并打开、批量删除
 * - 内置大文件安全预览器（支持 30MB+ 巨型 .jsonl 按最新/最早楼层与关键词检索，不卡死浏览器）
 * - 双引擎自动切换：零配置直连酒馆「原生接口模式」，若安装配套 plugins/chat-backup-fast 自动激活「⚡ 极速插件模式」
 */

(function initChatBackupManagerPro() {
  const parentWin = window.parent || window;
  const parentDoc = parentWin.document;

  const STYLE_ID = 'st-backup-pro-style';
  const BTN_ID = 'st-backup-pro-btn';
  const PANEL_ID = 'st-backup-pro-panel';
  const MODAL_ROOT_ID = 'st-backup-pro-modal-root';
  const STORAGE_KEY_LEGACY = 'st_backup_pro_include_legacy_v1';
  const FAST_PLUGIN_BASE = '/api/plugins/chat-backup-fast';

  // ==================== 1. 纯 JS 同步 SHA-256（兼容非 HTTPS 局域网/Termux 环境） ====================
  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  const sha256Cache = new Map();

  function sha256Hex8(input) {
    const str = String(input ?? '');
    if (sha256Cache.has(str)) return sha256Cache.get(str);

    const bytes = new TextEncoder().encode(str);
    const bitLen = bytes.length * 8;
    const totalLen = (((bytes.length + 9 + 63) >> 6) << 6);
    const buf = new Uint8Array(totalLen);
    buf.set(bytes);
    buf[bytes.length] = 0x80;

    const view = new DataView(buf.buffer);
    view.setUint32(totalLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(totalLen - 4, bitLen >>> 0, false);

    let h0 = 0x6a09e667;
    let h1 = 0xbb67ae85;
    let h2 = 0x3c6ef372;
    let h3 = 0xa54ff53a;
    let h4 = 0x510e527f;
    let h5 = 0x9b05688c;
    let h6 = 0x1f83d9ab;
    let h7 = 0x5be0cd19;

    const w = new Uint32Array(64);
    for (let offset = 0; offset < totalLen; offset += 64) {
      for (let i = 0; i < 16; i++) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (let i = 16; i < 64; i++) {
        const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      h0 = (h0 + a) >>> 0;
      h1 = (h1 + b) >>> 0;
      h2 = (h2 + c) >>> 0;
      h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0;
      h5 = (h5 + f) >>> 0;
      h6 = (h6 + g) >>> 0;
      h7 = (h7 + h) >>> 0;
    }

    const hex8 = h0.toString(16).padStart(8, '0');
    sha256Cache.set(str, hex8);
    return hex8;
  }

  // ==================== 2. 工具函数与上下文桥接 ====================
  function getCtx() {
    return parentWin.SillyTavern?.getContext?.() || null;
  }

  function getHeaders(omitContentType = false) {
    const ctx = getCtx();
    const raw = ctx?.getRequestHeaders ? { ...ctx.getRequestHeaders() } : { 'Content-Type': 'application/json' };
    if (omitContentType) {
      delete raw['Content-Type'];
      delete raw['content-type'];
    }
    return raw;
  }

  function pFetch(url, options = {}) {
    return parentWin.fetch(url, options);
  }

  function toast(type, msg, title = '') {
    const t = parentWin.toastr || window.toastr;
    if (t && typeof t[type] === 'function') {
      t[type](msg, title);
    } else {
      console.log(`[聊天备份管理器][${type}]`, title, msg);
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDateTime(msOrDate) {
    const d = msOrDate instanceof Date ? msOrDate : new Date(msOrDate);
    if (Number.isNaN(d.getTime())) return '未知时间';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  }

  /**
   * 解析备份文件名：
   * 例如 chat_角色名_20261216-061043.jsonl 或 chat____7a83bf10_20261216-061043.jsonl
   */
  function parseBackupFileName(fileName) {
    const base = String(fileName || '');
    const withoutExt = base.replace(/\.jsonl$/i, '');
    const withoutPrefix = withoutExt.startsWith('chat_') ? withoutExt.slice(5) : withoutExt;

    // 匹配标准时间戳 _YYYYMMDD-HHMMSS(-ms)
    const m1 = withoutPrefix.match(/^(.*)_(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-\d+)?$/);
    if (m1) {
      const [, keyPart, yyyy, mm, dd, hh, mi, ss] = m1;
      const displayTime = `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
      const sortTs = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss)).getTime();
      return {
        backupKey: keyPart,
        displayTime,
        timeTag: `${yyyy}${mm}${dd}-${hh}${mi}${ss}`,
        parsedTs: Number.isNaN(sortTs) ? 0 : sortTs,
      };
    }

    // 匹配人性化时间戳 _2026-12-16@06h10m43s
    const m2 = withoutPrefix.match(/^(.*)_(\d{4})-(\d{1,2})-(\d{1,2})[@_](\d{1,2})h(\d{1,2})m(\d{1,2})s/i);
    if (m2) {
      const [, keyPart, yyyy, mm, dd, hh, mi, ss] = m2;
      const displayTime = `${yyyy}-${pad2(mm)}-${pad2(dd)} ${pad2(hh)}:${pad2(mi)}:${pad2(ss)}`;
      const sortTs = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss)).getTime();
      return {
        backupKey: keyPart,
        displayTime,
        timeTag: `${yyyy}${pad2(mm)}${pad2(dd)}-${pad2(hh)}${pad2(mi)}${pad2(ss)}`,
        parsedTs: Number.isNaN(sortTs) ? 0 : sortTs,
      };
    }

    // 匹配毫秒级纯数字时间戳
    const m3 = withoutPrefix.match(/^(.*)_(\d{10,14})$/);
    if (m3) {
      const [, keyPart, numStr] = m3;
      const ts = numStr.length <= 10 ? Number(numStr) * 1000 : Number(numStr);
      return {
        backupKey: keyPart,
        displayTime: formatDateTime(ts),
        timeTag: numStr,
        parsedTs: ts,
      };
    }

    return {
      backupKey: withoutPrefix,
      displayTime: '',
      timeTag: '',
      parsedTs: 0,
    };
  }

  /**
   * 获取当前激活角色或群聊的匹配规则集合
   */
  function getCurrentTargetDescriptor() {
    const ctx = getCtx();
    if (!ctx) {
      return { valid: false, isGroup: false, label: '当前角色', rawKeys: [], avatarUrl: '', charName: '' };
    }

    if (ctx.groupId) {
      const gid = String(ctx.groupId);
      const groupObj = Array.isArray(ctx.groups) ? ctx.groups.find(g => String(g.id) === gid) : null;
      const gName = groupObj?.name ? String(groupObj.name) : gid;
      const rawKeys = Array.from(new Set([gid, gName].filter(Boolean)));
      return {
        valid: true,
        isGroup: true,
        groupId: gid,
        label: '当前群聊',
        rawKeys,
        avatarUrl: '',
        charName: gName,
      };
    }

    const chid = ctx.characterId;
    const charObj = chid !== undefined && chid !== null ? ctx.characters?.[chid] : null;
    if (!charObj) {
      return { valid: false, isGroup: false, label: '当前角色', rawKeys: [], avatarUrl: '', charName: '' };
    }

    const avatarUrl = String(charObj.avatar || '');
    const avatarStem = avatarUrl.replace(/\.png$/i, '');
    const charName = String(charObj.name || ctx.name2 || avatarStem || '');
    const rawKeys = Array.from(new Set([avatarStem, charName].filter(Boolean)));

    return {
      valid: true,
      isGroup: false,
      characterId: chid,
      label: '当前角色',
      rawKeys,
      avatarUrl,
      charName: charName || avatarStem,
    };
  }

  /**
   * 为候选角色名构建三种备份前缀指纹：
   * - strictKeys: 精确无歧义匹配（新版带8位哈希、纯ASCII角色名、中文直存角色名）
   * - legacyNoHashKeys: 旧版无哈希下划线折叠前缀（例如 "示例角色A" -> "____a"，纯四字中文 -> "____"）
   */
  function buildTargetMatchers(descriptor) {
    const strictKeys = new Set();
    const legacyNoHashKeys = new Set();
    const nameSetLower = new Set();

    for (const rawKey of descriptor.rawKeys) {
      nameSetLower.add(rawKey.trim().toLowerCase());
      const cjkSanitized = rawKey.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
      const asciiSanitized = cjkSanitized.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      const hasNonAscii = /[^\x20-\x7E]/.test(rawKey);

      // 1. 中文/原名直存格式：chat_角色名_20261216-061043.jsonl
      strictKeys.add(cjkSanitized.toLowerCase());

      if (hasNonAscii) {
        // 2. SillyTavern PR #5780 新版哈希格式：chat____7a83bf10_20261216-061043.jsonl
        const hash8 = sha256Hex8(rawKey);
        strictKeys.add(`${asciiSanitized}_${hash8}`);

        // 3. 旧版无哈希格式：chat_____20261216-061043.jsonl
        if (asciiSanitized.length > 0) {
          legacyNoHashKeys.add(asciiSanitized);
        }
      } else {
        // 纯英文/数字名本身无哈希，直接属于精确匹配
        strictKeys.add(asciiSanitized);
      }
    }

    return { strictKeys, legacyNoHashKeys, nameSetLower };
  }

  function matchBackupItem(item, descriptor, matchers, includeLegacyNoHash) {
    if (!descriptor.valid) return false;
    const keyLower = String(item._parsed.backupKey || '').toLowerCase();
    const headerNameLower = String(item.header_char_name || '').trim().toLowerCase();

    // 1. 精确无歧义匹配（新版带 8 位哈希、纯英文/数字、或中文直存文件名）
    if (matchers.strictKeys.has(keyLower)) {
      return true;
    }

    // 2. 旧版无哈希下划线折叠备份（如 chat_____20261216-061043.jsonl、chat___20261216-061043.jsonl）
    if (includeLegacyNoHash) {
      if (matchers.legacyNoHashKeys.has(keyLower)) {
        // 若极速插件已提取出首行 character_name，则自动排除明确属于其他同名长角色的冲突文件（如多个两字中文角色同为 chat___）
        if (headerNameLower && !matchers.nameSetLower.has(headerNameLower)) {
          return false;
        }
        return true;
      }

      // 若文件并非其他角色的带哈希文件，但首行 character_name 明确等于当前角色，也一并归入
      if (headerNameLower && matchers.nameSetLower.has(headerNameLower)) {
        const looksLikeOtherHashed = /_[0-9a-f]{8}$/.test(keyLower);
        if (!looksLikeOtherHashed) return true;
      }
    }

    return false;
  }

  // ==================== 3. 状态管理 ====================
  const state = {
    isOpen: false,
    isLoading: false,
    isBusy: false,
    fastPluginAvailable: null, // null = 未探测, true = 极速插件模式, false = 原生接口模式
    activeTab: 'current', // 'current' | 'all'
    searchQuery: '',
    includeLegacyNoHash: (() => {
      try {
        const saved = parentWin.localStorage.getItem(STORAGE_KEY_LEGACY);
        return saved === null ? true : saved === 'true';
      } catch {
        return true;
      }
    })(),
    backups: [], // 归一化后的备份列表
    hasLoadedOnce: false,
    selectedSet: new Set(), // file_name 集合
    lastClickedIndex: -1,
    renderLimit: 60,
    abortController: null,
  };

  function normalizeBackupRecord(raw) {
    const fileName = String(raw.file_name || '');
    const parsed = parseBackupFileName(fileName);
    const displayTime = parsed.displayTime || formatDateTime(raw.last_mes || Date.now());
    const sortTime = parsed.parsedTs || Number(raw.last_mes) || 0;
    const fileSize = String(raw.file_size || '0 B');

    const speaker = String(raw.last_speaker || '').trim();
    const owner = String(raw.header_char_name || '').trim() || deriveOwnerFromKey(parsed.backupKey);
    const previewBody = cleanPreviewText(raw.mes);
    const previewLine = previewBody ? (speaker ? `${speaker}: ${previewBody}` : previewBody) : '';

    return {
      file_name: fileName,
      file_id: String(raw.file_id || fileName.replace(/\.jsonl$/i, '')),
      file_size: fileSize,
      chat_items: Number(raw.chat_items) || 0,
      last_mes: Number(raw.last_mes) || sortTime,
      header_char_name: String(raw.header_char_name || ''),
      display_time: displayTime,
      sort_time: sortTime,
      speaker,
      owner,
      preview_body: previewBody,
      preview_text: previewLine,
      _parsed: parsed,
      _search_blob: `${displayTime} ${fileName} ${owner} ${previewLine}`.toLowerCase(),
    };
  }

  // ==================== 4. 后端通信层（自动探测极速插件 + 原生无缝回退） ====================
  async function detectFastPlugin(force = false) {
    if (state.fastPluginAvailable !== null && !force) {
      return state.fastPluginAvailable;
    }
    try {
      const resp = await pFetch(`${FAST_PLUGIN_BASE}/ping`, {
        method: 'GET',
        headers: getHeaders(),
        cache: 'no-store',
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => null);
        state.fastPluginAvailable = Boolean(data && data.ok);
      } else {
        state.fastPluginAvailable = false;
      }
    } catch {
      state.fastPluginAvailable = false;
    }
    return state.fastPluginAvailable;
  }

  async function fetchBackupsList({ forceProbe = false } = {}) {
    if (state.abortController) {
      state.abortController.abort();
    }
    const controller = new AbortController();
    state.abortController = controller;
    state.isLoading = true;
    renderPanel();

    try {
      const useFast = await detectFastPlugin(forceProbe);
      let rawList = [];

      if (useFast) {
        const resp = await pFetch(`${FAST_PLUGIN_BASE}/list`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({}),
          signal: controller.signal,
        });
        if (!resp.ok) throw new Error(`极速插件请求失败 (${resp.status})`);
        const json = await resp.json();
        rawList = Array.isArray(json?.items) ? json.items : [];
      } else {
        const resp = await pFetch('/api/backups/chat/get', {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({}),
          signal: controller.signal,
        });
        if (resp.status === 404) {
          throw new Error('当前酒馆版本尚未内置原生 /api/backups 接口（如 1.14.x），请将配套 plugins/chat-backup-fast 放入酒馆 plugins/ 目录并在 config.yaml 开启 enableServerPlugins: true。');
        }
        if (!resp.ok) throw new Error(`获取备份列表失败 (${resp.status})`);
        const json = await resp.json();
        rawList = Array.isArray(json) ? json : [];
      }

      const normalized = rawList
        .filter(x => x && x.file_name)
        .map(x => normalizeBackupRecord(x));

      normalized.sort((a, b) => (b.sort_time - a.sort_time) || (b.last_mes - a.last_mes) || b.file_name.localeCompare(a.file_name));

      state.backups = normalized;
      state.hasLoadedOnce = true;

      // 清理已不存在的选中项
      const validNames = new Set(normalized.map(x => x.file_name));
      for (const sel of Array.from(state.selectedSet)) {
        if (!validNames.has(sel)) state.selectedSet.delete(sel);
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.error('[聊天备份管理器] 加载备份列表出错:', err);
      toast('error', String(err?.message || err), '读取聊天备份失败');
    } finally {
      if (state.abortController === controller) {
        state.abortController = null;
        state.isLoading = false;
        renderPanel();
      }
    }
  }

  /**
   * 刷新酒馆原生「聊天记录」下方的列表 (#select_chat_div)，并高亮新复制的聊天记录
   */
  async function refreshNativePastChats(highlightNames = []) {
    const expandedHighlights = highlightNames.flatMap(name => {
      const stem = String(name).replace(/\.jsonl$/i, '');
      return [stem, `${stem}.jsonl`];
    });
    try {
      const stModule = await parentWin.Function('return import("/script.js")')();
      if (typeof stModule?.displayPastChats === 'function') {
        await stModule.displayPastChats(expandedHighlights);
        ensureMounted();
        return;
      }
    } catch (err) {
      console.warn('[聊天备份管理器] 动态调用 displayPastChats 回退至搜索触发:', err);
    }
    const searchInput = parentDoc.getElementById('select_chat_search');
    if (searchInput) {
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  /**
   * 将一个或多个备份复制到当前角色/群聊
   * @returns {Promise<string[]>} 返回新生成的聊天记录名称数组（不含 .jsonl 后缀）
   */
  async function copyBackupsToCurrentTarget(fileNames) {
    const descriptor = getCurrentTargetDescriptor();
    if (!descriptor.valid) {
      toast('warning', '请先打开一个角色或群聊后再执行复制恢复。');
      return [];
    }

    const ctx = getCtx();
    const createdChatStems = [];

    // 路径 A：极速插件磁盘直拷模式
    if (state.fastPluginAvailable) {
      const resp = await pFetch(`${FAST_PLUGIN_BASE}/copy`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          names: fileNames,
          is_group: descriptor.isGroup,
          avatar_url: descriptor.avatarUrl,
          character_name: descriptor.charName,
        }),
      });

      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && Array.isArray(data.copied)) {
          // 若是群聊，将新聊天 ID 注册进群聊元数据
          if (descriptor.isGroup && data.copied.length > 0) {
            await registerCopiedGroupChats(descriptor.groupId, data.copied);
          }
          return data.copied;
        }
      }
      // 若插件返回异常，平滑回退到原生复制流程
    }

    // 路径 B：零插件纯原生接口模式 (/api/backups/chat/download -> /api/chats/import -> /api/chats/rename)
    for (const backupFileName of fileNames) {
      const dlResp = await pFetch('/api/backups/chat/download', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ name: backupFileName }),
      });

      if (!dlResp.ok) {
        throw new Error(`下载备份 ${backupFileName} 失败 (${dlResp.status})`);
      }

      const blob = await dlResp.blob();
      const fileObj = new File([blob], backupFileName, { type: 'application/octet-stream' });

      const formData = new FormData();
      formData.set('file_type', 'jsonl');
      formData.set('avatar', fileObj);
      formData.set('avatar_url', descriptor.avatarUrl);
      formData.set('user_name', String(ctx?.name1 || 'User'));
      formData.set('character_name', String(descriptor.charName || ctx?.name2 || 'Character'));

      let importedStem = '';

      if (descriptor.isGroup) {
        const impResp = await pFetch('/api/chats/group/import', {
          method: 'POST',
          headers: getHeaders(true),
          body: formData,
          cache: 'no-cache',
        });
        if (!impResp.ok) throw new Error(`导入群聊备份失败 (${impResp.status})`);
        const impData = await impResp.json();
        if (!impData?.res) throw new Error('导入群聊备份未返回有效 ID');
        importedStem = String(impData.res).replace(/\.jsonl$/i, '');
        await registerCopiedGroupChats(descriptor.groupId, [importedStem]);
      } else {
        const impResp = await pFetch('/api/chats/import', {
          method: 'POST',
          headers: getHeaders(true),
          body: formData,
          cache: 'no-cache',
        });
        if (!impResp.ok) throw new Error(`导入角色聊天备份失败 (${impResp.status})`);
        const impData = await impResp.json();
        const firstImported = Array.isArray(impData?.fileNames) ? impData.fileNames[0] : '';
        if (!impData?.res || !firstImported) {
          throw new Error(`导入备份 ${backupFileName} 失败，文件格式可能不合法`);
        }
        importedStem = String(firstImported).replace(/\.jsonl$/i, '');
      }

      // 立即重命名为包含备份原始时间戳的清晰名称，彻底避免同秒批量导入时 humanizedDateTime 重名覆盖
      const parsed = parseBackupFileName(backupFileName);
      const readableTag = parsed.timeTag
        ? `${parsed.timeTag.slice(0, 4)}-${parsed.timeTag.slice(4, 6)}-${parsed.timeTag.slice(6, 8)} ${parsed.timeTag.slice(9, 11)}h${parsed.timeTag.slice(11, 13)}m${parsed.timeTag.slice(13, 15)}s`
        : formatDateTime(Date.now()).replace(/:/g, '-');
      const safePrefix = String(descriptor.charName || 'Chat').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'Chat';
      const baseTargetStem = `${safePrefix} - 备份 ${readableTag}`;

      const finalStem = await tryRenameImportedChat({
        isGroup: descriptor.isGroup,
        groupId: descriptor.groupId,
        avatarUrl: descriptor.avatarUrl,
        oldStem: importedStem,
        desiredBaseStem: baseTargetStem,
      });

      createdChatStems.push(finalStem);
    }

    return createdChatStems;
  }

  async function registerCopiedGroupChats(groupId, newChatIds) {
    try {
      const ctx = getCtx();
      const group = Array.isArray(ctx?.groups) ? ctx.groups.find(g => String(g.id) === String(groupId)) : null;
      if (!group) return;
      if (!Array.isArray(group.chats)) group.chats = [];
      for (const cid of newChatIds) {
        if (!group.chats.includes(cid)) {
          group.chats.push(cid);
        }
      }
      await pFetch('/api/groups/edit', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(group),
      });
    } catch (err) {
      console.warn('[聊天备份管理器] 更新群聊列表元数据失败:', err);
    }
  }

  async function tryRenameImportedChat({ isGroup, groupId, avatarUrl, oldStem, desiredBaseStem }) {
    if (!oldStem || oldStem === desiredBaseStem) return oldStem;

    for (let attempt = 1; attempt <= 20; attempt++) {
      const candidate = attempt === 1 ? desiredBaseStem : `${desiredBaseStem} (${attempt})`;
      try {
        const resp = await pFetch('/api/chats/rename', {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({
            is_group: Boolean(isGroup),
            avatar_url: avatarUrl,
            original_file: `${oldStem}.jsonl`,
            renamed_file: `${candidate}.jsonl`,
          }),
        });

        if (resp.ok) {
          const data = await resp.json().catch(() => ({}));
          if (!data?.error) {
            const finalName = String(data?.sanitizedFileName || candidate).replace(/\.jsonl$/i, '');
            if (isGroup && groupId) {
              const ctx = getCtx();
              const group = Array.isArray(ctx?.groups) ? ctx.groups.find(g => String(g.id) === String(groupId)) : null;
              if (group && Array.isArray(group.chats)) {
                const idx = group.chats.indexOf(oldStem);
                if (idx >= 0) group.chats[idx] = finalName;
                await pFetch('/api/groups/edit', {
                  method: 'POST',
                  headers: getHeaders(),
                  body: JSON.stringify(group),
                });
              }
            }
            return finalName;
          }
        }
      } catch {
        // 忽略单次重命名异常，继续尝试或保留原导入名
        break;
      }
    }
    return oldStem;
  }

  async function openRestoredChat(chatStem) {
    if (!chatStem) return;
    const ctx = getCtx();
    if (!ctx) return;

    // 关闭「聊天记录」弹窗
    const closeBtn = parentDoc.getElementById('select_chat_cross');
    if (closeBtn) {
      closeBtn.click();
    } else {
      const shadow = parentDoc.getElementById('shadow_select_chat_popup');
      if (shadow) shadow.style.display = 'none';
    }

    if (ctx.groupId && typeof ctx.openGroupChat === 'function') {
      await ctx.openGroupChat(ctx.groupId, chatStem);
    } else if (typeof ctx.openCharacterChat === 'function') {
      await ctx.openCharacterChat(chatStem);
    }
  }

  async function deleteBackupFiles(fileNames) {
    if (!fileNames.length) return [];

    if (state.fastPluginAvailable) {
      const resp = await pFetch(`${FAST_PLUGIN_BASE}/delete`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ names: fileNames }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && Array.isArray(data.deleted)) {
          return data.deleted;
        }
      }
    }

    const deleted = [];
    const concurrency = 4;
    for (let i = 0; i < fileNames.length; i += concurrency) {
      const batch = fileNames.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map(async name => {
          const resp = await pFetch('/api/backups/chat/delete', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ name }),
          });
          return resp.ok ? name : null;
        }),
      );
      for (const r of results) {
        if (r) deleted.push(r);
      }
    }
    return deleted;
  }

  // ==================== 5. 列表计算与过滤 ====================
  function getComputedLists() {
    const descriptor = getCurrentTargetDescriptor();
    const matchers = buildTargetMatchers(descriptor);

    const currentRoleBackups = [];
    for (const item of state.backups) {
      if (matchBackupItem(item, descriptor, matchers, state.includeLegacyNoHash)) {
        currentRoleBackups.push(item);
      }
    }

    let legacyHiddenCount = 0;
    if (!state.includeLegacyNoHash && descriptor.valid) {
      for (const item of state.backups) {
        if (matchBackupItem(item, descriptor, matchers, true)) legacyHiddenCount++;
      }
      legacyHiddenCount -= currentRoleBackups.length;
    }

    const baseList = state.activeTab === 'current' ? currentRoleBackups : state.backups;
    const q = state.searchQuery.trim().toLowerCase();
    const filteredList = q
      ? baseList.filter(item => item._search_blob.includes(q))
      : baseList;

    return {
      descriptor,
      totalAllCount: state.backups.length,
      totalCurrentCount: currentRoleBackups.length,
      legacyHiddenCount,
      filteredList,
    };
  }

  // ==================== 6. 视图辅助 ====================
  function relativeTime(ts) {
    const diff = Date.now() - Number(ts);
    if (!ts || Number.isNaN(diff) || diff < 0) return '';
    const MIN = 60e3;
    const HOUR = 36e5;
    const DAY = 864e5;
    if (diff < MIN) return '刚刚';
    if (diff < HOUR) return `${Math.floor(diff / MIN)} 分钟前`;
    if (diff < DAY) return `${Math.floor(diff / HOUR)} 小时前`;
    if (diff < 30 * DAY) return `${Math.floor(diff / DAY)} 天前`;
    if (diff < 365 * DAY) return `${Math.floor(diff / (30 * DAY))} 个月前`;
    return `${Math.floor(diff / (365 * DAY))} 年前`;
  }

  function dayKey(ts) {
    const d = new Date(Number(ts));
    if (Number.isNaN(d.getTime())) return 'unknown';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function dayInfo(ts) {
    const d = new Date(Number(ts));
    if (Number.isNaN(d.getTime())) return { main: '未知日期', sub: '' };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const that = new Date(d);
    that.setHours(0, 0, 0, 0);
    const diffDays = Math.round((today - that) / 864e5);
    const md = `${d.getMonth() + 1}月${d.getDate()}日`;
    const week = `周${'日一二三四五六'[d.getDay()]}`;
    if (diffDays === 0) return { main: '今天', sub: md };
    if (diffDays === 1) return { main: '昨天', sub: md };
    if (d.getFullYear() === today.getFullYear()) return { main: md, sub: week };
    return { main: `${d.getFullYear()}年${md}`, sub: week };
  }

  function splitClock(displayTime) {
    const m = /(\d{2}:\d{2})(:\d{2})?$/.exec(String(displayTime || ''));
    return m ? { hm: m[1], s: m[2] || '' } : { hm: String(displayTime || ''), s: '' };
  }

  function cleanPreviewText(raw) {
    const s = String(raw || '');
    if (!s || s === '[The chat is empty]' || s === '[The message is empty]' || s === '[空备份文件]') return '';
    const hidden = /<(think|thinking|reasoning|updatevariable|status[\w-]*)\b[^>]*>[\s\S]*?<\/\1>/gi;
    const stripped = s
      .replace(hidden, ' ')
      .replace(/<\/?[a-z][\w:-]*(?:\s[^<>]{0,200})?\/?>/gi, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^\.\.\.\s*/, '')
      .trim();
    return stripped || s.replace(/\s+/g, ' ').trim();
  }

  function deriveOwnerFromKey(key) {
    const k = String(key || '');
    if (!k || /^_+$/.test(k) || /_[0-9a-f]{8}$/i.test(k) || !/[a-z0-9]/i.test(k)) return '';
    return k;
  }

  function renderMesHtml(mes) {
    const LIMIT = 6000;
    const text = mes.length > LIMIT ? mes.slice(0, LIMIT) : mes;
    let html = escapeHtml(text).replace(
      /&lt;(think|thinking)&gt;([\s\S]*?)(?:&lt;\/\1&gt;|$)/gi,
      (_, _tag, inner) => `<details class="bp-think"><summary>思考过程</summary><div>${inner.trim()}</div></details>`,
    );
    if (mes.length > LIMIT) {
      html += `<div class="bp-msg-trunc">这一楼共 ${mes.length} 字，预览只显示前 ${LIMIT} 字</div>`;
    }
    return html;
  }

  // ==================== 7. 弹窗：预览 / 确认 / 引擎说明 ====================
  function detectThemePolarity() {
    try {
      const raw = parentWin.getComputedStyle(parentDoc.documentElement).getPropertyValue('--SmartThemeBodyColor').trim();
      const m = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      if (m) {
        const lum = (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
        return lum < 0.5 ? 'light' : 'dark';
      }
      const hex = raw.match(/^#([0-9a-f]{6})$/i);
      if (hex) {
        const n = parseInt(hex[1], 16);
        const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
        return lum < 0.5 ? 'light' : 'dark';
      }
    } catch {
      // ignore
    }
    return 'dark';
  }

  function applyThemePolarity(el) {
    if (el) el.setAttribute('data-bp-theme', detectThemePolarity());
  }

  function ensureModalRoot() {
    let root = parentDoc.getElementById(MODAL_ROOT_ID);
    if (!root) {
      root = parentDoc.createElement('div');
      root.id = MODAL_ROOT_ID;
      parentDoc.body.appendChild(root);
    }
    applyThemePolarity(root);
    return root;
  }

  function openOverlay(html, { onClose } = {}) {
    const root = ensureModalRoot();
    const overlay = parentDoc.createElement('div');
    overlay.className = 'bp-overlay';
    overlay.innerHTML = html;
    let closed = false;

    const onKey = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };

    function close(result) {
      if (closed) return;
      closed = true;
      parentWin.removeEventListener('keydown', onKey, true);
      overlay.classList.remove('is-in');
      setTimeout(() => overlay.remove(), 180);
      if (typeof onClose === 'function') onClose(result);
    }

    parentWin.addEventListener('keydown', onKey, true);
    overlay.addEventListener('mousedown', e => {
      if (e.target === overlay) close();
    });
    root.appendChild(overlay);
    parentWin.requestAnimationFrame(() => overlay.classList.add('is-in'));
    return { overlay, close, isClosed: () => closed };
  }

  function showConfirmModal({ title, message, confirmText = '删除', danger = true }) {
    return new Promise(resolve => {
      const { overlay, close } = openOverlay(
        `
        <div class="bp-dialog bp-dialog-sm" role="alertdialog" aria-modal="true">
          <h3 class="bp-dialog-title">${escapeHtml(title)}</h3>
          <div class="bp-dialog-body">${message}</div>
          <div class="bp-dialog-actions">
            <button type="button" class="bp-btn" data-act="cancel">取消</button>
            <button type="button" class="bp-btn ${danger ? 'bp-btn-danger' : 'bp-btn-primary'}" data-act="ok">${escapeHtml(confirmText)}</button>
          </div>
        </div>`,
        { onClose: result => resolve(result === true) },
      );
      overlay.addEventListener('click', e => {
        const btn = e.target.closest('[data-act]');
        if (btn) close(btn.dataset.act === 'ok');
      });
      overlay.querySelector('[data-act="cancel"]')?.focus();
    });
  }

  function showModeInfoModal() {
    const isFast = Boolean(state.fastPluginAvailable);
    const body = isFast
      ? `<p>已连接服务端插件 <code>chat-backup-fast</code>。</p>
         <ul class="bp-bullets">
           <li>列表只读取每个文件的首尾片段，几百份备份也能瞬间列出</li>
           <li>预览按需读取楼层，不会把整个大文件下载到浏览器</li>
           <li>复制在服务器上直接完成，不经过上传下载</li>
         </ul>`
      : `<p>正在使用酒馆自带的备份接口，所有功能都可用。</p>
         <p>备份很多或单个文件很大时，可以安装配套的服务端插件来加速：</p>
         <ol class="bp-bullets">
           <li>在 <code>config.yaml</code> 中设置 <code>enableServerPlugins: true</code></li>
           <li>把 <code>plugins/chat-backup-fast</code> 放进酒馆的 <code>plugins/</code> 目录并重启</li>
         </ol>`;
    const { overlay, close } = openOverlay(`
      <div class="bp-dialog bp-dialog-sm" role="dialog" aria-modal="true">
        <h3 class="bp-dialog-title">${isFast ? '极速模式' : '标准模式'}</h3>
        <div class="bp-dialog-body">${body}</div>
        <div class="bp-dialog-actions">
          <button type="button" class="bp-btn bp-btn-primary" data-act="close">好的</button>
        </div>
      </div>`);
    overlay.querySelector('[data-act="close"]').addEventListener('click', () => close());
  }

  /**
   * 高性能解析巨型 .jsonl 文本中的楼层偏移（避免一次性 JSON.parse 数千行卡死主线程）
   */
  function indexJsonlLines(rawText) {
    const ranges = [];
    let start = 0;
    const len = rawText.length;
    while (start < len) {
      let end = rawText.indexOf('\n', start);
      if (end === -1) end = len;
      let lineEnd = end;
      if (lineEnd > start && rawText.charCodeAt(lineEnd - 1) === 13) lineEnd--;
      if (lineEnd > start) ranges.push([start, lineEnd]);
      start = end + 1;
    }

    let header = null;
    if (ranges.length > 0) {
      try {
        const firstObj = JSON.parse(rawText.slice(ranges[0][0], ranges[0][1]));
        if (firstObj && firstObj.mes === undefined && (firstObj.chat_metadata !== undefined || firstObj.user_name !== undefined)) {
          header = firstObj;
        }
      } catch {
        // ignore
      }
    }

    const msgRanges = header ? ranges.slice(1) : ranges;
    return { header, msgRanges, totalMessages: msgRanges.length };
  }

  function parseIndexedRange(rawText, msgRanges, indices) {
    const out = [];
    for (const idx of indices) {
      if (idx < 0 || idx >= msgRanges.length) continue;
      const [s, e] = msgRanges[idx];
      try {
        const obj = JSON.parse(rawText.slice(s, e));
        if (obj && typeof obj.mes === 'string') {
          out.push({
            floor: idx,
            name: obj.name || (obj.is_user ? 'User' : 'Character'),
            is_user: Boolean(obj.is_user),
            is_system: Boolean(obj.is_system),
            send_date: obj.send_date || '',
            mes: obj.mes,
          });
        }
      } catch {
        // skip corrupted line
      }
    }
    return out;
  }

  function formatSendDate(value) {
    if (!value) return '';
    const ts = typeof value === 'number' ? value : Date.parse(value);
    return Number.isNaN(ts) ? String(value) : formatDateTime(ts);
  }

  async function openPreviewModal(item) {
    const descriptor = getCurrentTargetDescriptor();
    const { hm, s } = splitClock(item.display_time);
    const day = dayInfo(item.sort_time || item.last_mes);
    const { overlay, close, isClosed } = openOverlay(`
      <div class="bp-dialog bp-viewer" role="dialog" aria-modal="true" aria-label="备份预览">
        <header class="bp-pv-head">
          <div class="bp-pv-heading">
            <div class="bp-pv-title">${escapeHtml(day.main)} <span class="bp-pv-clock">${escapeHtml(hm)}<small>${escapeHtml(s)}</small></span></div>
            <div class="bp-pv-meta">
              ${item.owner ? `<span>${escapeHtml(item.owner)}</span>` : ''}
              <span>${escapeHtml(item.file_size)}</span>
              <span id="st-bp-pv-count">读取中…</span>
              <span class="bp-pv-file" title="${escapeHtml(item.file_name)}">${escapeHtml(item.file_name)}</span>
            </div>
          </div>
          <button type="button" class="bp-icon-btn" data-act="close" title="关闭 (Esc)"><i class="fa-solid fa-xmark"></i></button>
        </header>
        <div class="bp-pv-tools">
          <div class="bp-seg" role="tablist">
            <button type="button" class="is-active" data-mode="tail">最近</button>
            <button type="button" data-mode="head">最早</button>
          </div>
          <label class="bp-search">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input type="search" class="bp-input st-bp-pv-search" placeholder="搜索这份备份，或输入 #楼层号" autocomplete="off" />
          </label>
        </div>
        <div class="bp-pv-body" id="st-bp-pv-body"></div>
        <footer class="bp-pv-foot">
          <button type="button" class="bp-btn bp-btn-quiet" data-act="download"><i class="fa-solid fa-download"></i>下载</button>
          <span class="bp-spacer"></span>
          <button type="button" class="bp-btn" data-act="copy" ${descriptor.valid ? '' : 'disabled'}><i class="fa-solid fa-clone"></i>复制到${escapeHtml(descriptor.label)}</button>
          <button type="button" class="bp-btn bp-btn-primary" data-act="copy-open" ${descriptor.valid ? '' : 'disabled'}><i class="fa-solid fa-arrow-up-right-from-square"></i>复制并打开</button>
        </footer>
      </div>`, {
      onClose: () => {
        localCacheText = null;
        localIndex = null;
      },
    });

    const bodyEl = overlay.querySelector('#st-bp-pv-body');
    const countEl = overlay.querySelector('#st-bp-pv-count');
    const searchEl = overlay.querySelector('.st-bp-pv-search');
    const modeBtns = overlay.querySelectorAll('.bp-seg button');

    let pvMode = 'tail';
    let pvQuery = '';
    let localCacheText = null;
    let localIndex = null;

    const skeleton = `<div class="bp-pv-loading">${'<div class="bp-skel"><span></span><span></span></div>'.repeat(4)}</div>`;

    function renderMessagesSlice(messages, totalMessages) {
      if (isClosed()) return;
      countEl.textContent = `${totalMessages} 楼`;
      if (!messages.length) {
        bodyEl.innerHTML = `<div class="bp-empty"><div class="bp-empty-title">${pvQuery ? `没有包含「${escapeHtml(pvQuery)}」的楼层` : '这份备份里没有消息'}</div></div>`;
        return;
      }
      bodyEl.innerHTML = messages
        .map(
          m => `
          <article class="bp-msg${m.is_user ? ' is-user' : ''}">
            <span class="bp-msg-floor">#${m.floor}</span>
            <div class="bp-msg-main">
              <header class="bp-msg-head">
                <b class="bp-msg-name">${escapeHtml(m.name)}</b>
                ${m.send_date ? `<time class="bp-msg-time">${escapeHtml(formatSendDate(m.send_date))}</time>` : ''}
              </header>
              <div class="bp-msg-text">${renderMesHtml(m.mes)}</div>
            </div>
          </article>`,
        )
        .join('');
      bodyEl.scrollTop = pvMode === 'tail' && !pvQuery ? bodyEl.scrollHeight : 0;
    }

    async function updatePreviewContent() {
      if (isClosed()) return;
      bodyEl.innerHTML = skeleton;

      try {
        if (state.fastPluginAvailable) {
          const resp = await pFetch(`${FAST_PLUGIN_BASE}/preview`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ name: item.file_name, mode: pvMode, limit: 50, query: pvQuery }),
          });
          if (resp.ok) {
            const data = await resp.json();
            if (data?.ok) {
              renderMessagesSlice(data.messages || [], data.total_messages || 0);
              return;
            }
          }
        }

        // 原生接口回退：首次下载后缓存在局部变量，切换最近/最早/搜索零重复请求
        if (localCacheText === null) {
          const resp = await pFetch('/api/backups/chat/download', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ name: item.file_name }),
          });
          if (!resp.ok) throw new Error(`下载备份失败 (${resp.status})`);
          localCacheText = await resp.text();
          localIndex = indexJsonlLines(localCacheText);
        }

        const { msgRanges, totalMessages } = localIndex;
        const limit = 50;
        let indices = [];

        if (pvQuery) {
          const qLower = pvQuery.toLowerCase();
          if (/^#\d+$/.test(qLower)) {
            const target = Number(qLower.slice(1));
            for (let i = Math.max(0, target - 5); i < Math.min(totalMessages, target + 6); i++) indices.push(i);
          } else {
            for (let i = msgRanges.length - 1; i >= 0 && indices.length < limit; i--) {
              const [st, en] = msgRanges[i];
              if (localCacheText.slice(st, en).toLowerCase().includes(qLower)) indices.push(i);
            }
            indices.reverse();
          }
        } else if (pvMode === 'head') {
          for (let i = 0; i < Math.min(limit, totalMessages); i++) indices.push(i);
        } else {
          for (let i = Math.max(0, totalMessages - limit); i < totalMessages; i++) indices.push(i);
        }

        renderMessagesSlice(parseIndexedRange(localCacheText, msgRanges, indices), totalMessages);
      } catch (err) {
        if (!isClosed()) {
          bodyEl.innerHTML = `<div class="bp-empty"><div class="bp-empty-title">读取失败</div><div class="bp-empty-hint">${escapeHtml(err?.message || err)}</div></div>`;
        }
      }
    }

    let searchTimer = null;
    searchEl.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        pvQuery = searchEl.value.trim();
        updatePreviewContent();
      }, 220);
    });

    overlay.addEventListener('click', async e => {
      if (e.target.closest('[data-act="close"]')) {
        close();
        return;
      }

      const segBtn = e.target.closest('.bp-seg button');
      if (segBtn) {
        if (segBtn.dataset.mode === pvMode) return;
        pvMode = segBtn.dataset.mode;
        modeBtns.forEach(b => b.classList.toggle('is-active', b === segBtn));
        updatePreviewContent();
        return;
      }

      if (e.target.closest('[data-act="download"]')) {
        try {
          const downloadUrl = state.fastPluginAvailable ? `${FAST_PLUGIN_BASE}/download` : '/api/backups/chat/download';
          const resp = await pFetch(downloadUrl, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ name: item.file_name }),
          });
          if (!resp.ok) throw new Error(`下载失败 (${resp.status})`);
          const blob = await resp.blob();
          const blobUrl = parentWin.URL.createObjectURL(blob);
          const a = parentDoc.createElement('a');
          a.href = blobUrl;
          a.download = item.file_name;
          parentDoc.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => parentWin.URL.revokeObjectURL(blobUrl), 3000);
        } catch (err) {
          toast('error', String(err?.message || err), '下载失败');
        }
        return;
      }

      if (e.target.closest('[data-act="copy"]')) {
        await handleCopyAction([item.file_name], false);
        return;
      }

      if (e.target.closest('[data-act="copy-open"]')) {
        close();
        await handleCopyAction([item.file_name], true);
      }
    });

    updatePreviewContent();
  }

  // ==================== 8. 业务交互处理器 ====================
  async function handleCopyAction(fileNames, openAfterCopy = false) {
    if (state.isBusy || !fileNames.length) return;
    state.isBusy = true;
    renderPanel();

    try {
      const createdStems = await copyBackupsToCurrentTarget(fileNames);
      if (createdStems.length > 0) {
        toast('success', createdStems.length === 1 ? `已复制为「${createdStems[0]}」` : `已复制 ${createdStems.length} 份备份`, '复制完成');
        state.selectedSet.clear();
        if (openAfterCopy) {
          await openRestoredChat(createdStems[0]);
        } else {
          await refreshNativePastChats(createdStems);
        }
      }
    } catch (err) {
      console.error('[聊天备份管理器] 复制备份出错:', err);
      toast('error', String(err?.message || err), '复制失败');
    } finally {
      state.isBusy = false;
      renderPanel();
    }
  }

  async function handleDeleteAction(fileNames) {
    if (state.isBusy || !fileNames.length) return;

    const listHtml = fileNames
      .slice(0, 6)
      .map(n => `<li title="${escapeHtml(n)}">${escapeHtml(n)}</li>`)
      .join('');
    const moreHtml = fileNames.length > 6 ? `<li class="bp-more-li">还有 ${fileNames.length - 6} 个…</li>` : '';

    const ok = await showConfirmModal({
      title: fileNames.length === 1 ? '删除这份备份？' : `删除 ${fileNames.length} 份备份？`,
      message: `<p>文件会从备份目录中永久移除，无法撤销。已经复制到角色下的聊天不受影响。</p><ul class="bp-file-list">${listHtml}${moreHtml}</ul>`,
      confirmText: fileNames.length === 1 ? '删除' : `删除 ${fileNames.length} 份`,
      danger: true,
    });
    if (!ok) return;

    state.isBusy = true;
    renderPanel();

    try {
      const deleted = await deleteBackupFiles(fileNames);
      if (deleted.length > 0) {
        const delSet = new Set(deleted);
        state.backups = state.backups.filter(b => !delSet.has(b.file_name));
        for (const d of deleted) state.selectedSet.delete(d);
        toast('success', `已删除 ${deleted.length} 份备份`);
      } else {
        toast('warning', '没有删除任何文件，请刷新后重试');
      }
    } catch (err) {
      console.error('[聊天备份管理器] 删除备份出错:', err);
      toast('error', String(err?.message || err), '删除失败');
    } finally {
      state.isBusy = false;
      renderPanel();
    }
  }

  // ==================== 8.5 样式：跟随酒馆主题变量，浅色/深色主题自动适配 ====================
  function injectStyles() {
    if (parentDoc.getElementById(STYLE_ID)) return;
    const P = `#${PANEL_ID}`;
    const M = `#${MODAL_ROOT_ID}`;
    const B = `#${BTN_ID}`;

    const style = parentDoc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      /* 隐藏新版酒馆自带的简易备份按钮与列表，避免重复 */
      div[name="selectChatPopupHeader"] > button.menu_button:not(${B}):has(> i.fa-box-open),
      #select_chat_popup > .chatBackupsList { display: none !important; }

      ${P}, ${M} {
        --bp-fg: var(--SmartThemeBodyColor, #dcdcd2);
        --bp-accent: var(--SmartThemeQuoteColor, #537ec5);
        --bp-surface: #1a1b22;
        --bp-panel-bg: rgba(24, 25, 32, 0.86);
        --bp-overlay-bg: rgba(6, 8, 12, 0.64);
        --bp-border: color-mix(in srgb, var(--bp-fg) 12%, transparent);
        --bp-border-strong: color-mix(in srgb, var(--bp-fg) 22%, transparent);
        --bp-muted: color-mix(in srgb, var(--bp-fg) 68%, transparent);
        --bp-faint: color-mix(in srgb, var(--bp-fg) 46%, transparent);
        --bp-hover: color-mix(in srgb, var(--bp-fg) 5.5%, transparent);
        --bp-press: color-mix(in srgb, var(--bp-fg) 10%, transparent);
        --bp-sel: color-mix(in srgb, var(--bp-accent) 13%, transparent);
        --bp-accent-ink: color-mix(in srgb, var(--bp-accent) 85%, var(--bp-fg));
        --bp-danger: #c9473b;
        --bp-danger-ink: color-mix(in srgb, #c9473b 86%, var(--bp-fg));
        --bp-ok: #2e9a62;
        --bp-ease: cubic-bezier(0.22, 1, 0.36, 1);
        color: var(--bp-fg);
      }
      ${P}[data-bp-theme="light"], ${M}[data-bp-theme="light"] {
        --bp-surface: #fcfcfb;
        --bp-panel-bg: rgba(252, 252, 251, 0.92);
        --bp-overlay-bg: rgba(20, 24, 34, 0.42);
      }
      ${P} [hidden], ${M} [hidden] { display: none !important; }

      /* ---------- 顶栏「备份」按钮 ---------- */
      ${B} { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
      ${B} .st-bp-chevron { transition: transform 0.28s var(--bp-ease, ease); }
      ${B}.is-open {
        background-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 15%, transparent);
        border-color: color-mix(in srgb, var(--SmartThemeQuoteColor, #e18a24) 45%, transparent);
      }
      ${B}.is-open .st-bp-chevron { transform: rotate(180deg); }

      /* ---------- 面板 ---------- */
      ${P} {
        display: none;
        position: relative;
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        align-self: stretch;
        flex-direction: column;
        flex-shrink: 0;
        margin: 8px 0 10px;
        padding: 4px 10px 6px;
        border: 1px solid var(--bp-border);
        border-radius: 12px;
        background: var(--bp-panel-bg);
        box-shadow: 0 6px 24px -14px rgba(0, 0, 0, 0.18);
        container-type: inline-size;
        font-size: calc(var(--mainFontSize, 15px) * 0.94);
      }
      ${P}.is-open { display: flex; animation: bp-panel-in 0.3s var(--bp-ease) both; }
      @keyframes bp-panel-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }

      ${P} button, ${M} button { font-family: inherit; }
      ${P} :focus-visible, ${M} :focus-visible {
        outline: 2px solid color-mix(in srgb, var(--bp-accent) 70%, transparent) !important;
        outline-offset: 2px;
      }

      .bp-head {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 12px;
        padding: 4px 4px 0;
        border-bottom: 1px solid var(--bp-border);
      }
      .bp-tabs { display: flex; gap: 20px; min-width: 0; }
      .bp-tab {
        appearance: none;
        display: inline-flex;
        align-items: baseline;
        gap: 6px;
        margin: 0 0 -1px;
        padding: 9px 1px 10px;
        border: 0;
        border-bottom: 2px solid transparent;
        background: none;
        color: var(--bp-muted);
        font-size: 1em;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        transition: color 0.15s, border-color 0.25s var(--bp-ease);
      }
      .bp-tab:hover { color: var(--bp-fg); }
      .bp-tab.is-active { color: var(--bp-fg); border-bottom-color: var(--bp-accent); }
      .bp-num { font-size: 0.8em; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--bp-faint); }
      .bp-tab.is-active .bp-num { color: var(--bp-accent-ink); }

      .bp-head-tools { display: flex; align-items: center; gap: 2px; padding-bottom: 6px; }
      .bp-engine {
        appearance: none;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 4px 9px;
        border: 0;
        border-radius: 999px;
        background: none;
        color: var(--bp-muted);
        font-size: 0.8em;
        cursor: pointer;
        white-space: nowrap;
      }
      .bp-engine:hover { background: var(--bp-hover); color: var(--bp-fg); }
      .bp-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--bp-faint); flex-shrink: 0; }
      .bp-engine.is-fast .bp-dot { background: var(--bp-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--bp-ok) 20%, transparent); }
      .bp-engine.is-native .bp-dot { background: var(--bp-accent); }

      .bp-icon-btn {
        appearance: none;
        display: inline-grid;
        place-items: center;
        width: 30px;
        height: 30px;
        padding: 0;
        border: 0;
        border-radius: 7px;
        background: none;
        color: var(--bp-muted);
        font-size: 0.92em;
        cursor: pointer;
        transition: background 0.15s, color 0.15s;
      }
      .bp-icon-btn:hover:not(:disabled) { background: var(--bp-press); color: var(--bp-fg); }
      .bp-icon-btn.is-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--bp-danger) 13%, transparent); color: var(--bp-danger-ink); }
      .bp-icon-btn:disabled { opacity: 0.35; cursor: default; }
      .bp-spin { animation: bp-rot 0.8s linear infinite; }
      @keyframes bp-rot { to { transform: rotate(360deg); } }

      /* ---------- 筛选行 ---------- */
      .bp-filter { display: flex; align-items: center; gap: 14px; padding: 10px 4px 4px; }
      .bp-search { position: relative; flex: 1; display: flex; align-items: center; min-width: 0; margin: 0; }
      .bp-search > i { position: absolute; left: 11px; font-size: 0.8em; color: var(--bp-faint); pointer-events: none; }
      ${P} input.bp-input, ${M} input.bp-input {
        width: 100% !important;
        min-width: 0;
        height: auto !important;
        margin: 0 !important;
        padding: 7px 30px 7px 31px !important;
        border: 1px solid transparent !important;
        border-radius: 8px !important;
        background: var(--bp-hover) !important;
        box-shadow: none !important;
        color: var(--bp-fg) !important;
        font: inherit !important;
        font-size: 0.95em !important;
        outline: none !important;
        transition: border-color 0.15s, background-color 0.15s;
      }
      ${P} input.bp-input::placeholder, ${M} input.bp-input::placeholder { color: var(--bp-faint) !important; opacity: 1; }
      ${P} input.bp-input:focus, ${M} input.bp-input:focus {
        background: transparent !important;
        border-color: color-mix(in srgb, var(--bp-accent) 55%, transparent) !important;
      }
      ${P} input.bp-input::-webkit-search-cancel-button, ${M} input.bp-input::-webkit-search-cancel-button { display: none; }
      .bp-search-clear { position: absolute; right: 3px; width: 26px; height: 26px; }

      .bp-switch {
        position: relative;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin: 0;
        color: var(--bp-muted);
        font-size: 0.88em;
        white-space: nowrap;
        cursor: pointer;
        user-select: none;
      }
      .bp-switch:hover { color: var(--bp-fg); }
      ${P} .bp-switch input[type="checkbox"] {
        position: absolute !important;
        width: 1px !important;
        height: 1px !important;
        margin: 0 !important;
        opacity: 0 !important;
        pointer-events: none;
      }
      .bp-track {
        position: relative;
        flex-shrink: 0;
        width: 28px;
        height: 16px;
        border-radius: 999px;
        background: var(--bp-border-strong);
        transition: background-color 0.2s;
      }
      .bp-track::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: #fbfaf6;
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
        transition: transform 0.25s var(--bp-ease);
      }
      ${P} .bp-switch input:checked + .bp-track { background: var(--bp-accent); }
      ${P} .bp-switch input:checked + .bp-track::after { transform: translateX(12px); }
      ${P} .bp-switch input:focus-visible + .bp-track { outline: 2px solid color-mix(in srgb, var(--bp-accent) 70%, transparent); outline-offset: 2px; }

      /* ---------- 列表栏 ---------- */
      .bp-listbar {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 6px 8px 4px 8px;
        color: var(--bp-faint);
        font-size: 0.8em;
      }
      .bp-listbar label { display: inline-flex; align-items: center; gap: 12px; margin: 0; cursor: pointer; }

      ${P} input.bp-check[type="checkbox"] {
        appearance: none !important;
        -webkit-appearance: none !important;
        position: relative;
        display: inline-grid !important;
        place-items: center;
        flex-shrink: 0;
        width: 16px !important;
        min-width: 16px !important;
        height: 16px !important;
        margin: 0 !important;
        padding: 0 !important;
        border: 1.5px solid var(--bp-border-strong) !important;
        border-radius: 4px !important;
        background: transparent !important;
        box-shadow: none !important;
        filter: none !important;
        cursor: pointer;
        transition: background-color 0.12s, border-color 0.12s;
      }
      ${P} input.bp-check[type="checkbox"]::before { content: none !important; display: none !important; }
      ${P} input.bp-check[type="checkbox"]::after { content: none !important; }
      ${P} input.bp-check[type="checkbox"]:hover { border-color: var(--bp-accent) !important; }
      ${P} input.bp-check[type="checkbox"]:checked,
      ${P} input.bp-check[type="checkbox"]:indeterminate {
        background: var(--bp-accent) !important;
        border-color: var(--bp-accent) !important;
      }
      ${P} input.bp-check[type="checkbox"]:checked::after {
        content: '' !important;
        position: static !important;
        display: block !important;
        width: 4px !important;
        height: 8px !important;
        margin: -2px 0 0 !important;
        border: solid #fffdf8 !important;
        border-width: 0 2px 2px 0 !important;
        background: none !important;
        transform: rotate(45deg) !important;
      }
      ${P} input.bp-check[type="checkbox"]:indeterminate::after {
        content: '' !important;
        position: static !important;
        display: block !important;
        width: 8px !important;
        height: 2px !important;
        border: 0 !important;
        border-radius: 1px;
        background: #fffdf8 !important;
        transform: none !important;
      }

      /* ---------- 列表 ---------- */
      .bp-list {
        position: relative;
        max-height: min(46vh, 440px);
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 0 2px 8px;
        scrollbar-width: thin;
        scrollbar-color: var(--bp-border-strong) transparent;
        transition: padding-bottom 0.25s var(--bp-ease);
      }
      .bp-list.has-actionbar { padding-bottom: 68px; }

      .bp-group {
        position: sticky;
        top: 0;
        z-index: 2;
        display: flex;
        align-items: baseline;
        gap: 8px;
        padding: 12px 8px 5px;
        background: var(--bp-surface);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        color: var(--bp-fg);
        font-size: 0.8em;
        font-weight: 700;
      }
      .bp-group-sub { color: var(--bp-faint); font-weight: 500; }
      .bp-group-count { margin-left: auto; color: var(--bp-faint); font-weight: 500; font-variant-numeric: tabular-nums; }

      .bp-row {
        position: relative;
        display: grid;
        grid-template-columns: 16px minmax(0, 1fr) auto;
        align-items: start;
        column-gap: 12px;
        padding: 10px 6px 10px 8px;
        border-radius: 8px;
        cursor: pointer;
        transition: background-color 0.12s;
      }
      .bp-row + .bp-row::before {
        content: '';
        position: absolute;
        top: 0;
        left: 36px;
        right: 8px;
        height: 1px;
        background: var(--bp-border);
        transition: opacity 0.12s;
      }
      .bp-row:hover { background: var(--bp-hover); }
      .bp-row.is-selected { background: var(--bp-sel); }
      .bp-row:hover::before, .bp-row:hover + .bp-row::before,
      .bp-row.is-selected::before, .bp-row.is-selected + .bp-row::before { opacity: 0; }
      .bp-row > input.bp-check { margin-top: 3px !important; }

      .bp-row-main { min-width: 0; }
      .bp-line1 { display: flex; align-items: baseline; gap: 9px; min-width: 0; }
      .bp-clock { font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: 0.01em; }
      .bp-clock small { margin-left: 1px; color: var(--bp-faint); font-size: 0.82em; font-weight: 500; }
      .bp-rel { color: var(--bp-faint); font-size: 0.8em; white-space: nowrap; }
      .bp-owner {
        min-width: 0;
        max-width: 42%;
        overflow: hidden;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--bp-press);
        color: var(--bp-muted);
        font-size: 0.76em;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .bp-size { margin-left: auto; color: var(--bp-muted); font-size: 0.8em; font-weight: 500 !important; font-variant-numeric: tabular-nums; white-space: nowrap; }
      ${P} .bp-snippet {
        display: -webkit-box !important;
        -webkit-box-orient: vertical !important;
        -webkit-line-clamp: 2 !important;
        overflow: hidden !important;
        height: auto !important;
        min-height: 0 !important;
        max-height: 3.1em !important;
        margin-top: 3px !important;
        padding: 0 !important;
        color: var(--bp-muted);
        font-size: 0.88em;
        font-weight: 400 !important;
        line-height: 1.5;
        word-break: break-word;
      }
      ${P} .bp-snippet b { margin-right: 6px; color: var(--bp-fg); font-weight: 700 !important; }
      ${P} .bp-snippet.is-empty { color: var(--bp-faint); font-style: italic; }
      ${P} .bp-file {
        overflow: hidden;
        margin-top: 3px;
        color: var(--bp-faint);
        font-size: 0.74em;
        font-weight: 400 !important;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      ${P} .bp-rel, ${P} .bp-group-sub, ${P} .bp-group-count, ${P} .bp-listbar { font-weight: 400 !important; }

      .bp-actions {
        display: flex;
        gap: 1px;
        align-self: center;
        opacity: 0;
        transform: translateX(4px);
        transition: opacity 0.15s, transform 0.22s var(--bp-ease);
      }
      .bp-row:hover .bp-actions, .bp-row:focus-within .bp-actions, .bp-row.is-selected .bp-actions { opacity: 1; transform: none; }
      @media (hover: none) { .bp-actions { opacity: 1; transform: none; } }

      .bp-more { padding: 12px; color: var(--bp-faint); font-size: 0.8em; text-align: center; }

      .bp-list.bp-animate .bp-row, .bp-list.bp-animate .bp-group {
        animation: bp-row-in 0.36s var(--bp-ease) both;
        animation-delay: calc(var(--i, 0) * 16ms);
      }
      @keyframes bp-row-in { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }

      /* ---------- 骨架屏与空状态 ---------- */
      .bp-skel { padding: 13px 8px 13px 36px; }
      .bp-skel span {
        display: block;
        height: 9px;
        border-radius: 4px;
        background: linear-gradient(90deg, var(--bp-hover) 0%, var(--bp-press) 50%, var(--bp-hover) 100%);
        background-size: 200% 100%;
        animation: bp-shimmer 1.3s linear infinite;
      }
      .bp-skel span:first-child { width: 38%; }
      .bp-skel span + span { width: 82%; margin-top: 9px; }
      @keyframes bp-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }

      .bp-empty { padding: 30px 18px 32px; color: var(--bp-muted); text-align: center; }
      .bp-empty-title { margin-bottom: 6px; color: var(--bp-fg); font-weight: 700; }
      .bp-empty-hint { max-width: 36ch; margin: 0 auto 14px; font-size: 0.88em; line-height: 1.6; }
      .bp-empty .bp-btn + .bp-btn { margin-left: 6px; }

      /* ---------- 底部选择操作条 ---------- */
      .bp-actionbar {
        position: absolute;
        left: 6px;
        right: 6px;
        bottom: 10px;
        z-index: 4;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 7px 7px 7px 14px;
        border: 1px solid var(--bp-border-strong);
        border-radius: 11px;
        background: var(--bp-surface);
        backdrop-filter: blur(14px) saturate(1.15);
        -webkit-backdrop-filter: blur(14px) saturate(1.15);
        box-shadow: 0 14px 32px -14px rgba(0, 0, 0, 0.5), 0 2px 6px -2px rgba(0, 0, 0, 0.18);
        opacity: 0;
        transform: translateY(14px);
        pointer-events: none;
        transition: opacity 0.18s, transform 0.3s var(--bp-ease);
      }
      .bp-actionbar.is-visible { opacity: 1; transform: none; pointer-events: auto; }
      .bp-sel-count { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .bp-link {
        appearance: none;
        padding: 4px 7px;
        border: 0;
        border-radius: 6px;
        background: none;
        color: var(--bp-muted);
        font-size: 0.88em;
        cursor: pointer;
      }
      .bp-link:hover { background: var(--bp-hover); color: var(--bp-fg); }
      .bp-spacer { flex: 1; }

      /* ---------- 按钮 ---------- */
      .bp-btn {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        padding: 6px 12px;
        border: 1px solid var(--bp-border-strong);
        border-radius: 7px;
        background: transparent;
        color: var(--bp-fg);
        font-size: 0.9em;
        font-weight: 600;
        line-height: 1.25;
        white-space: nowrap;
        cursor: pointer;
        transition: background-color 0.15s, border-color 0.15s, color 0.15s, transform 0.1s;
      }
      .bp-btn i { font-size: 0.88em; }
      .bp-btn:hover:not(:disabled) { background: var(--bp-hover); }
      .bp-btn:active:not(:disabled) { transform: translateY(1px); }
      .bp-btn:disabled { opacity: 0.42; cursor: not-allowed; }
      .bp-btn-primary {
        border-color: color-mix(in srgb, var(--bp-accent) 50%, transparent);
        background: color-mix(in srgb, var(--bp-accent) 16%, transparent);
        color: var(--bp-accent-ink);
      }
      .bp-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--bp-accent) 26%, transparent); }
      .bp-btn-danger { border-color: var(--bp-danger); background: var(--bp-danger); color: #fff8f5; }
      .bp-btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--bp-danger) 86%, #000); }
      .bp-btn-quiet { border-color: transparent; color: var(--bp-muted); }
      .bp-btn-quiet:hover:not(:disabled) { color: var(--bp-fg); }
      .bp-btn-quiet-danger { border-color: transparent; color: var(--bp-danger-ink); }
      .bp-btn-quiet-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--bp-danger) 12%, transparent); }

      /* ---------- 窄屏 ---------- */
      @container (max-width: 560px) {
        .bp-file, .bp-rel { display: none; }
        .bp-filter { flex-wrap: wrap; gap: 8px 14px; }
        .bp-search { flex-basis: 100%; }
        .bp-actionbar .bp-btn-label { display: none; }
        .bp-actionbar .bp-btn { padding: 6px 10px; }
      }

      /* ---------- 弹窗 ---------- */
      .bp-overlay {
        position: fixed;
        inset: 0;
        z-index: 10050;
        display: grid;
        place-items: center;
        padding: 16px;
        background: var(--bp-overlay-bg);
        backdrop-filter: blur(5px);
        -webkit-backdrop-filter: blur(5px);
        opacity: 0;
        transition: opacity 0.18s;
      }
      .bp-overlay.is-in { opacity: 1; }
      .bp-dialog {
        display: flex;
        flex-direction: column;
        width: min(560px, 100%);
        max-height: calc(100dvh - 32px);
        border: 1px solid var(--bp-border-strong);
        border-radius: 14px;
        background: var(--bp-surface);
        box-shadow: 0 28px 64px -20px rgba(0, 0, 0, 0.42);
        color: var(--bp-fg);
        font-size: calc(var(--mainFontSize, 15px) * 0.95);
        transform: translateY(10px) scale(0.985);
        transition: transform 0.3s var(--bp-ease);
      }
      .bp-overlay.is-in .bp-dialog { transform: none; }
      .bp-dialog-sm { width: min(440px, 100%); padding: 20px 22px 16px; }
      .bp-dialog-title { margin: 0 0 8px; color: var(--bp-fg); font-size: 1.1em; font-weight: 700; }
      .bp-dialog-body { color: var(--bp-muted); font-size: 0.92em; line-height: 1.65; }
      .bp-dialog-body p { margin: 0 0 10px; }
      .bp-dialog-body code {
        padding: 1px 5px;
        border-radius: 4px;
        background: var(--bp-press);
        color: var(--bp-fg);
        font-size: 0.9em;
      }
      .bp-bullets { margin: 0; padding-left: 20px; }
      .bp-bullets li { margin: 3px 0; }
      .bp-file-list {
        max-height: 170px;
        overflow: auto;
        margin: 0;
        padding: 8px 12px;
        border-radius: 8px;
        background: var(--bp-hover);
        list-style: none;
        font-size: 0.88em;
      }
      .bp-file-list li { overflow: hidden; padding: 2px 0; color: var(--bp-fg); text-overflow: ellipsis; white-space: nowrap; }
      .bp-file-list .bp-more-li { color: var(--bp-faint); }
      .bp-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }

      .bp-viewer { width: min(860px, 100%); height: min(84dvh, 780px); overflow: hidden; }
      .bp-pv-head { display: flex; align-items: flex-start; gap: 12px; padding: 16px 14px 12px 20px; }
      .bp-pv-heading { flex: 1; min-width: 0; }
      .bp-pv-title { font-size: 1.15em; font-weight: 700; }
      .bp-pv-clock { margin-left: 6px; font-variant-numeric: tabular-nums; }
      .bp-pv-clock small { color: var(--bp-faint); font-size: 0.8em; font-weight: 500; }
      .bp-pv-meta {
        display: flex;
        flex-wrap: wrap;
        gap: 2px 14px;
        margin-top: 4px;
        color: var(--bp-faint);
        font-size: 0.8em;
      }
      .bp-pv-file { overflow: hidden; max-width: 100%; text-overflow: ellipsis; white-space: nowrap; }
      .bp-pv-tools {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 0 20px 12px;
        border-bottom: 1px solid var(--bp-border);
      }
      .bp-seg { display: inline-flex; flex-shrink: 0; padding: 2px; border-radius: 8px; background: var(--bp-hover); }
      .bp-seg button {
        appearance: none;
        padding: 5px 12px;
        border: 0;
        border-radius: 6px;
        background: none;
        color: var(--bp-muted);
        font-size: 0.86em;
        font-weight: 600;
        cursor: pointer;
        transition: color 0.15s, background-color 0.15s;
      }
      .bp-seg button:hover { color: var(--bp-fg); }
      .bp-seg button.is-active { background: var(--bp-press); color: var(--bp-fg); box-shadow: inset 0 0 0 1px var(--bp-border); }
      .bp-pv-body { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 4px 22px 18px 14px; scrollbar-width: thin; }
      .bp-pv-loading { padding-top: 8px; }
      .bp-msg {
        display: grid;
        grid-template-columns: 42px minmax(0, 1fr);
        column-gap: 12px;
        padding: 15px 0;
        border-bottom: 1px solid var(--bp-border);
      }
      .bp-msg:last-child { border-bottom: 0; }
      .bp-msg-floor { padding-top: 2px; color: var(--bp-faint); font-size: 0.76em; font-variant-numeric: tabular-nums; text-align: right; }
      .bp-msg-main { min-width: 0; }
      .bp-msg-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 5px; }
      .bp-msg-name { color: var(--bp-accent-ink); font-weight: 700; }
      .bp-msg.is-user .bp-msg-name { color: var(--bp-fg); }
      .bp-msg-time { margin-left: auto; color: var(--bp-faint); font-size: 0.76em; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .bp-msg-text { color: var(--bp-fg); font-size: 0.95em; font-weight: 400 !important; line-height: 1.72; white-space: pre-wrap; word-break: break-word; }
      .bp-dialog-body, .bp-think > div, .bp-pv-meta { font-weight: 400 !important; }
      .bp-think { margin: 0 0 8px; border-radius: 8px; background: var(--bp-hover); white-space: normal; }
      .bp-think summary {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 11px;
        color: var(--bp-muted);
        font-size: 0.84em;
        list-style: none;
        cursor: pointer;
        user-select: none;
      }
      .bp-think summary::-webkit-details-marker { display: none; }
      .bp-think summary::before {
        content: '';
        width: 5px;
        height: 5px;
        border-right: 1.5px solid currentColor;
        border-bottom: 1.5px solid currentColor;
        transform: rotate(-45deg);
        transition: transform 0.2s var(--bp-ease);
      }
      .bp-think[open] summary::before { transform: rotate(45deg); }
      .bp-think > div { padding: 0 13px 11px; color: var(--bp-muted); font-size: 0.92em; white-space: pre-wrap; }
      .bp-msg-trunc { margin-top: 8px; color: var(--bp-faint); font-size: 0.8em; font-style: italic; }
      .bp-pv-foot { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--bp-border); }

      @media (max-width: 640px) {
        .bp-pv-tools { flex-wrap: wrap; }
        .bp-pv-foot { flex-wrap: wrap; }
        .bp-msg { grid-template-columns: 30px minmax(0, 1fr); column-gap: 8px; }
      }

      @media (prefers-reduced-motion: reduce) {
        ${P}, ${P} *, ${M} * { animation: none !important; transition: none !important; }
      }
    `;
    parentDoc.head.appendChild(style);
  }

  // ==================== 8.6 DOM 挂载与渲染 ====================
  function ensureMounted() {
    injectStyles();

    const popup = parentDoc.getElementById('select_chat_popup');
    const searchPole = parentDoc.getElementById('select_chat_search');
    const chatDiv = parentDoc.getElementById('select_chat_div');
    if (!popup || !searchPole || !chatDiv) return false;

    let btn = parentDoc.getElementById(BTN_ID);
    if (!btn) {
      btn = parentDoc.createElement('div');
      btn.id = BTN_ID;
      btn.className = 'menu_button menu_button_icon';
      btn.title = '聊天备份';
      btn.setAttribute('role', 'button');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = `<i class="fa-solid fa-box-archive"></i><span>备份</span><i class="fa-solid fa-chevron-down fa-xs st-bp-chevron"></i>`;
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        togglePanel();
      });
      searchPole.parentNode.insertBefore(btn, searchPole);
    }

    let panel = parentDoc.getElementById(PANEL_ID);
    if (!panel) {
      panel = parentDoc.createElement('section');
      panel.id = PANEL_ID;
      panel.setAttribute('aria-label', '聊天备份');
      panel.innerHTML = `
        <header class="bp-head">
          <nav class="bp-tabs" role="tablist">
            <button type="button" class="bp-tab is-active" data-tab="current" role="tab"><span class="bp-tab-label">当前角色</span><span class="bp-num">0</span></button>
            <button type="button" class="bp-tab" data-tab="all" role="tab"><span class="bp-tab-label">全部备份</span><span class="bp-num">0</span></button>
          </nav>
          <div class="bp-head-tools">
            <button type="button" class="bp-engine" id="st-bp-mode-badge"><i class="bp-dot"></i><span class="bp-engine-text">连接中</span></button>
            <button type="button" class="bp-icon-btn" data-action="refresh" title="重新扫描备份目录"><i class="fa-solid fa-arrows-rotate" id="st-bp-refresh-icon"></i></button>
          </div>
        </header>

        <div class="bp-filter">
          <label class="bp-search">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input type="search" class="bp-input" id="st-bp-filter-input" placeholder="按日期、文件名或对话内容筛选" autocomplete="off" />
            <button type="button" class="bp-icon-btn bp-search-clear" id="st-bp-filter-clear" title="清除" hidden><i class="fa-solid fa-xmark"></i></button>
          </label>
          <label class="bp-switch" title="旧版酒馆生成的中文角色备份文件名不含哈希（如 chat_____时间.jsonl），需要靠文件内容辨认归属">
            <input type="checkbox" id="st-bp-legacy-cb" />
            <span class="bp-track"></span>
            <span>含旧版备份</span>
          </label>
        </div>

        <div class="bp-listbar">
          <label><input type="checkbox" class="bp-check" id="st-bp-check-all" aria-label="全选当前列表" /><span id="st-bp-summary"></span></label>
        </div>

        <div class="bp-list" id="st-bp-list" role="list"></div>

        <div class="bp-actionbar" id="st-bp-actionbar" role="toolbar" aria-label="批量操作">
          <span class="bp-sel-count" id="st-bp-sel-count">已选 0 份</span>
          <button type="button" class="bp-link" data-action="clear-sel">取消选择</button>
          <span class="bp-spacer"></span>
          <button type="button" class="bp-btn bp-btn-quiet-danger" data-action="delete-selected" id="st-bp-del-sel-btn" title="删除所选备份"><i class="fa-solid fa-trash-can"></i><span class="bp-btn-label">删除</span></button>
          <button type="button" class="bp-btn" data-action="copy-open-selected" id="st-bp-copy-open-btn" title="复制最新一份并立即打开"><i class="fa-solid fa-arrow-up-right-from-square"></i><span class="bp-btn-label">复制并打开</span></button>
          <button type="button" class="bp-btn bp-btn-primary" data-action="copy-selected" id="st-bp-copy-sel-btn"><i class="fa-solid fa-clone"></i><span class="bp-btn-label" id="st-bp-copy-sel-text">复制到当前角色</span></button>
        </div>
      `;
      bindPanelEvents(panel);
      chatDiv.parentNode.insertBefore(panel, chatDiv);
    }

    syncToggleBtnUI();
    return true;
  }

  function syncToggleBtnUI() {
    const btn = parentDoc.getElementById(BTN_ID);
    const panel = parentDoc.getElementById(PANEL_ID);
    if (btn) {
      btn.classList.toggle('is-open', state.isOpen);
      btn.setAttribute('aria-expanded', String(state.isOpen));
    }
    if (panel) {
      applyThemePolarity(panel);
      panel.classList.toggle('is-open', state.isOpen);
    }
  }

  function togglePanel(forceState) {
    ensureMounted();
    const next = typeof forceState === 'boolean' ? forceState : !state.isOpen;
    if (next && !state.isOpen) state.animateNext = true;
    state.isOpen = next;
    syncToggleBtnUI();

    if (state.isOpen) {
      if (!state.hasLoadedOnce && !state.isLoading) {
        fetchBackupsList();
      } else {
        renderPanel();
      }
    }
  }

  function getOrderedSelectedNames() {
    // 按时间倒序返回，「复制并打开」默认打开所选中最新的一份
    return state.backups.filter(b => state.selectedSet.has(b.file_name)).map(b => b.file_name);
  }

  function setSelection(fileNames, selected) {
    for (const name of fileNames) {
      if (selected) state.selectedSet.add(name);
      else state.selectedSet.delete(name);
    }
  }

  function bindPanelEvents(panel) {
    const filterInput = panel.querySelector('#st-bp-filter-input');
    const clearBtn = panel.querySelector('#st-bp-filter-clear');
    const legacyCb = panel.querySelector('#st-bp-legacy-cb');
    const checkAll = panel.querySelector('#st-bp-check-all');
    const listEl = panel.querySelector('#st-bp-list');

    legacyCb.checked = state.includeLegacyNoHash;

    let filterTimer = null;
    filterInput.addEventListener('input', () => {
      clearBtn.hidden = !filterInput.value;
      clearTimeout(filterTimer);
      filterTimer = setTimeout(() => {
        state.searchQuery = filterInput.value;
        state.renderLimit = 60;
        state.lastClickedIndex = -1;
        renderPanel();
      }, 80);
    });

    clearBtn.addEventListener('click', () => {
      filterInput.value = '';
      clearBtn.hidden = true;
      state.searchQuery = '';
      state.renderLimit = 60;
      renderPanel();
      filterInput.focus();
    });

    legacyCb.addEventListener('change', () => {
      state.includeLegacyNoHash = legacyCb.checked;
      state.renderLimit = 60;
      try {
        parentWin.localStorage.setItem(STORAGE_KEY_LEGACY, String(state.includeLegacyNoHash));
      } catch {
        // ignore
      }
      renderPanel();
    });

    checkAll.addEventListener('click', () => {
      const { filteredList } = getComputedLists();
      const names = filteredList.map(i => i.file_name);
      const allSelected = names.length > 0 && names.every(n => state.selectedSet.has(n));
      setSelection(names, !allSelected);
      state.lastClickedIndex = -1;
      syncSelectionUi();
    });

    listEl.addEventListener('scroll', () => {
      if (listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 120) {
        const { filteredList } = getComputedLists();
        if (state.renderLimit < filteredList.length) {
          state.renderLimit += 60;
          renderPanel();
        }
      }
    });

    // Shift 连选时避免选中文字
    listEl.addEventListener('mousedown', e => {
      if (e.shiftKey && e.target.closest('.bp-row')) e.preventDefault();
    });

    listEl.addEventListener('dblclick', e => {
      const row = e.target.closest('.bp-row');
      if (!row || e.target.closest('.bp-actions, input')) return;
      const item = state.backups.find(b => b.file_name === row.dataset.file);
      if (item) openPreviewModal(item);
    });

    panel.addEventListener('click', async e => {
      const tabBtn = e.target.closest('.bp-tab');
      if (tabBtn) {
        const nextTab = tabBtn.dataset.tab;
        if (nextTab && nextTab !== state.activeTab) {
          state.activeTab = nextTab;
          state.renderLimit = 60;
          state.lastClickedIndex = -1;
          state.animateNext = true;
          listEl.scrollTop = 0;
          renderPanel();
        }
        return;
      }

      if (e.target.closest('#st-bp-mode-badge')) {
        showModeInfoModal();
        return;
      }

      const itemBtn = e.target.closest('button[data-item-act]');
      if (itemBtn) {
        const item = state.backups.find(b => b.file_name === itemBtn.dataset.file);
        if (!item) return;
        const act = itemBtn.dataset.itemAct;
        if (act === 'preview') await openPreviewModal(item);
        else if (act === 'copy') await handleCopyAction([item.file_name], false);
        else if (act === 'delete') await handleDeleteAction([item.file_name]);
        return;
      }

      const actionBtn = e.target.closest('button[data-action]');
      if (actionBtn) {
        const act = actionBtn.dataset.action;
        if (act === 'refresh') {
          state.renderLimit = 60;
          await fetchBackupsList({ forceProbe: true });
        } else if (act === 'clear-sel') {
          state.selectedSet.clear();
          state.lastClickedIndex = -1;
          syncSelectionUi();
        } else if (act === 'copy-selected') {
          await handleCopyAction(getOrderedSelectedNames(), false);
        } else if (act === 'copy-open-selected') {
          const names = getOrderedSelectedNames();
          await handleCopyAction(names.slice(0, 1), true);
        } else if (act === 'delete-selected') {
          await handleDeleteAction(getOrderedSelectedNames());
        } else if (act === 'goto-all') {
          state.activeTab = 'all';
          state.animateNext = true;
          renderPanel();
        } else if (act === 'enable-legacy') {
          legacyCb.checked = true;
          legacyCb.dispatchEvent(new Event('change'));
        } else if (act === 'clear-search') {
          clearBtn.click();
        }
        return;
      }

      // 行选择：点击复选框或整行都可切换，按住 Shift 区间连选
      const row = e.target.closest('.bp-row');
      if (!row || e.target.closest('.bp-actions')) return;
      if (!e.target.matches('input.bp-check') && String(parentWin.getSelection?.() || '').length > 0) return;

      const fileName = row.dataset.file;
      const idx = Number(row.dataset.idx);
      const checkbox = row.querySelector('input.bp-check');
      const willSelect = e.target === checkbox ? checkbox.checked : !state.selectedSet.has(fileName);

      if (e.shiftKey && state.lastClickedIndex >= 0 && !Number.isNaN(idx)) {
        const { filteredList } = getComputedLists();
        const [start, end] = [Math.min(state.lastClickedIndex, idx), Math.max(state.lastClickedIndex, idx)];
        setSelection(filteredList.slice(start, end + 1).map(i => i.file_name), willSelect);
      } else {
        setSelection([fileName], willSelect);
      }
      state.lastClickedIndex = idx;
      syncSelectionUi();
    });
  }

  function renderPanel() {
    const panel = parentDoc.getElementById(PANEL_ID);
    if (!panel) return;
    syncToggleBtnUI();

    const lists = getComputedLists();
    const { descriptor, totalAllCount, totalCurrentCount } = lists;

    const tabCurrent = panel.querySelector('.bp-tab[data-tab="current"]');
    const tabAll = panel.querySelector('.bp-tab[data-tab="all"]');
    if (tabCurrent) {
      tabCurrent.querySelector('.bp-tab-label').textContent = descriptor.label;
      tabCurrent.querySelector('.bp-num').textContent = String(totalCurrentCount);
      tabCurrent.classList.toggle('is-active', state.activeTab === 'current');
      tabCurrent.setAttribute('aria-selected', String(state.activeTab === 'current'));
      tabCurrent.title = descriptor.valid ? descriptor.charName : '';
    }
    if (tabAll) {
      tabAll.querySelector('.bp-num').textContent = String(totalAllCount);
      tabAll.classList.toggle('is-active', state.activeTab === 'all');
      tabAll.setAttribute('aria-selected', String(state.activeTab === 'all'));
    }

    const engine = panel.querySelector('#st-bp-mode-badge');
    if (engine) {
      const mode = state.fastPluginAvailable ? 'is-fast' : state.fastPluginAvailable === false ? 'is-native' : '';
      engine.className = `bp-engine ${mode}`;
      engine.querySelector('.bp-engine-text').textContent = state.fastPluginAvailable ? '极速模式' : state.fastPluginAvailable === false ? '标准模式' : '连接中';
      engine.title = state.fastPluginAvailable ? '已连接 chat-backup-fast 服务端插件，点击查看说明' : '点击查看读取模式说明';
    }

    const refreshBtn = panel.querySelector('button[data-action="refresh"]');
    const refreshIcon = panel.querySelector('#st-bp-refresh-icon');
    if (refreshIcon) refreshIcon.classList.toggle('bp-spin', state.isLoading);
    if (refreshBtn) refreshBtn.disabled = state.isLoading;

    const legacyCb = panel.querySelector('#st-bp-legacy-cb');
    if (legacyCb) legacyCb.checked = state.includeLegacyNoHash;

    renderListDom(panel, lists);
    renderSelectionUi(panel, lists);
  }

  function renderListOnly() {
    renderPanel();
  }

  function syncSelectionUi() {
    const panel = parentDoc.getElementById(PANEL_ID);
    if (!panel) return;
    panel.querySelectorAll('.bp-row').forEach(row => {
      const selected = state.selectedSet.has(row.dataset.file);
      row.classList.toggle('is-selected', selected);
      const cb = row.querySelector('input.bp-check');
      if (cb) cb.checked = selected;
    });
    renderSelectionUi(panel, getComputedLists());
  }

  function renderSelectionUi(panel, lists) {
    const { descriptor, filteredList } = lists;
    const selCount = state.selectedSet.size;
    const listEl = panel.querySelector('#st-bp-list');
    const bar = panel.querySelector('#st-bp-actionbar');
    const visible = selCount > 0;

    bar.classList.toggle('is-visible', visible);
    listEl.classList.toggle('has-actionbar', visible);
    panel.querySelector('#st-bp-sel-count').textContent = `已选 ${selCount} 份`;
    panel.querySelector('#st-bp-copy-sel-text').textContent = `复制到${descriptor.label}`;

    const busy = state.isBusy || state.isLoading;
    panel.querySelector('#st-bp-copy-sel-btn').disabled = busy || !visible || !descriptor.valid;
    panel.querySelector('#st-bp-copy-open-btn').disabled = busy || !visible || !descriptor.valid;
    panel.querySelector('#st-bp-del-sel-btn').disabled = busy || !visible;
    panel.querySelector('#st-bp-copy-open-btn').title = selCount > 1 ? '复制所选中最新的一份并立即打开' : '复制并立即打开';

    const checkAll = panel.querySelector('#st-bp-check-all');
    const names = filteredList.map(i => i.file_name);
    const selectedInView = names.filter(n => state.selectedSet.has(n)).length;
    checkAll.disabled = names.length === 0;
    checkAll.checked = names.length > 0 && selectedInView === names.length;
    checkAll.indeterminate = selectedInView > 0 && selectedInView < names.length;

    const summary = panel.querySelector('#st-bp-summary');
    if (state.isLoading && !state.backups.length) {
      summary.textContent = '正在扫描备份目录…';
    } else if (!names.length) {
      summary.textContent = '';
    } else {
      const newest = filteredList[0];
      const rel = relativeTime(newest.sort_time || newest.last_mes);
      const scope = state.searchQuery.trim() ? `匹配 ${names.length} 份` : `${names.length} 份`;
      summary.textContent = rel ? `${scope} · 最新一份在 ${rel}` : scope;
    }
  }

  function renderEmptyState(lists) {
    const { descriptor, legacyHiddenCount } = lists;
    const q = state.searchQuery.trim();
    const box = (title, hint, actions = '') =>
      `<div class="bp-empty"><div class="bp-empty-title">${title}</div>${hint ? `<div class="bp-empty-hint">${hint}</div>` : ''}${actions}</div>`;

    if (q) {
      return box(
        `没有匹配「${escapeHtml(q)}」的备份`,
        '可以试试日期（如 2026-11-20）、文件名片段，或对话里的一句话。',
        `<button type="button" class="bp-btn" data-action="clear-search">清除筛选</button>`,
      );
    }
    if (state.activeTab === 'current') {
      if (!descriptor.valid) {
        return box('还没有打开角色', '打开一个角色或群聊后，这里会列出它的自动备份。', `<button type="button" class="bp-btn" data-action="goto-all">浏览全部备份</button>`);
      }
      if (legacyHiddenCount > 0) {
        return box(
          `有 ${legacyHiddenCount} 份旧版备份被隐藏`,
          '旧版酒馆生成的中文角色备份文件名不含哈希，打开「含旧版备份」即可显示。',
          `<button type="button" class="bp-btn bp-btn-primary" data-action="enable-legacy">显示旧版备份</button>`,
        );
      }
      return box(
        `「${escapeHtml(descriptor.charName)}」还没有备份`,
        '酒馆每次保存聊天时都会自动写入一份备份，聊几句之后就会出现在这里。',
        `<button type="button" class="bp-btn" data-action="goto-all">浏览全部备份</button>`,
      );
    }
    return box('备份目录是空的', '酒馆会在保存聊天时自动生成备份文件。');
  }

  function renderRow(item, idx, showOwner, descriptor) {
    const selected = state.selectedSet.has(item.file_name);
    const f = escapeHtml(item.file_name);
    const { hm, s } = splitClock(item.display_time);
    const rel = relativeTime(item.sort_time || item.last_mes);
    const owner = showOwner && item.owner ? `<span class="bp-owner" title="${escapeHtml(item.owner)}">${escapeHtml(item.owner)}</span>` : '';
    const preview = item.preview_body
      ? `<div class="bp-snippet">${item.speaker ? `<b>${escapeHtml(item.speaker)}</b>` : ''}${escapeHtml(item.preview_body)}</div>`
      : `<div class="bp-snippet is-empty">没有可预览的文字</div>`;
    const dis = state.isBusy ? 'disabled' : '';
    const copyDis = state.isBusy || !descriptor.valid ? 'disabled' : '';

    return `
      <div class="bp-row${selected ? ' is-selected' : ''}" role="listitem" data-file="${f}" data-idx="${idx}" style="--i:${Math.min(idx, 14) + 1}">
        <input type="checkbox" class="bp-check" ${selected ? 'checked' : ''} aria-label="选择 ${escapeHtml(item.display_time)} 的备份" />
        <div class="bp-row-main">
          <div class="bp-line1">
            <span class="bp-clock">${escapeHtml(hm)}<small>${escapeHtml(s)}</small></span>
            <span class="bp-rel">${rel}</span>
            ${owner}
            <span class="bp-size">${escapeHtml(item.file_size)}</span>
          </div>
          ${preview}
          <div class="bp-file" title="${f}">${f}</div>
        </div>
        <div class="bp-actions">
          <button type="button" class="bp-icon-btn" data-item-act="preview" data-file="${f}" title="预览（双击行也可以）" ${dis}><i class="fa-solid fa-eye"></i></button>
          <button type="button" class="bp-icon-btn" data-item-act="copy" data-file="${f}" title="复制到${escapeHtml(descriptor.label)}（作为新聊天，不覆盖现有记录）" ${copyDis}><i class="fa-solid fa-clone"></i></button>
          <button type="button" class="bp-icon-btn is-danger" data-item-act="delete" data-file="${f}" title="删除这份备份" ${dis}><i class="fa-solid fa-trash-can"></i></button>
        </div>
      </div>`;
  }

  function renderListDom(panel, lists) {
    const listEl = panel.querySelector('#st-bp-list');
    if (!listEl) return;
    const { descriptor, filteredList } = lists;

    if (state.isLoading && state.backups.length === 0) {
      listEl.innerHTML = '<div class="bp-skel"><span></span><span></span></div>'.repeat(5);
      return;
    }

    if (filteredList.length === 0) {
      listEl.innerHTML = renderEmptyState(lists);
      return;
    }

    const groupCounts = new Map();
    for (const item of filteredList) {
      const k = dayKey(item.sort_time || item.last_mes);
      groupCounts.set(k, (groupCounts.get(k) || 0) + 1);
    }

    const showOwner = state.activeTab === 'all';
    const slice = filteredList.slice(0, state.renderLimit);
    const parts = [];
    let lastDay = null;
    slice.forEach((item, idx) => {
      const ts = item.sort_time || item.last_mes;
      const k = dayKey(ts);
      if (k !== lastDay) {
        const d = dayInfo(ts);
        parts.push(
          `<div class="bp-group" style="--i:${Math.min(idx, 14)}"><span>${escapeHtml(d.main)}</span><span class="bp-group-sub">${escapeHtml(d.sub)}</span><span class="bp-group-count">${groupCounts.get(k)} 份</span></div>`,
        );
        lastDay = k;
      }
      parts.push(renderRow(item, idx, showOwner, descriptor));
    });

    if (filteredList.length > slice.length) {
      parts.push(`<div class="bp-more">继续向下滚动加载更多 · ${slice.length} / ${filteredList.length}</div>`);
    }

    listEl.innerHTML = parts.join('');

    if (state.animateNext) {
      state.animateNext = false;
      listEl.classList.remove('bp-animate');
      void listEl.offsetWidth;
      listEl.classList.add('bp-animate');
      clearTimeout(listEl._bpAnimTimer);
      listEl._bpAnimTimer = setTimeout(() => listEl.classList.remove('bp-animate'), 700);
    }
  }

  // ==================== 9. 生命周期监听、酒馆助手按钮联动与无痕卸载 ====================
  // 清理旧实例残留（幂等热重载保护）
  parentDoc.getElementById(BTN_ID)?.remove();
  parentDoc.getElementById(PANEL_ID)?.remove();
  parentDoc.getElementById(MODAL_ROOT_ID)?.remove();
  parentDoc.getElementById(STYLE_ID)?.remove();

  ensureMounted();
  // 后台静默探测一次是否安装了极速插件
  detectFastPlugin().then(() => {
    if (state.isOpen) renderPanel();
  });

  // 监听「聊天记录」遮罩弹窗打开，每次打开时自动挂载并刷新当前角色过滤视图
  const shadowPopup = parentDoc.getElementById('shadow_select_chat_popup');
  let popupObserver = null;
  let wasPopupVisible = false;

  if (shadowPopup) {
    popupObserver = new MutationObserver(() => {
      ensureMounted();
      const isVisible = shadowPopup.style.display !== 'none' && parentWin.getComputedStyle(shadowPopup).display !== 'none';
      if (isVisible && !wasPopupVisible) {
        state.renderLimit = 60;
        if (state.isOpen) {
          renderPanel();
        }
      }
      wasPopupVisible = isVisible;
    });
    popupObserver.observe(shadowPopup, { attributes: true, attributeFilter: ['style', 'class'] });
  }

  // 兜底监听 DOM 结构变化（防止部分主题重建 selectChatPopupHeader）
  const headerHost = parentDoc.getElementById('select_chat_popup');
  let headerObserver = null;
  if (headerHost) {
    headerObserver = new MutationObserver(() => {
      if (!parentDoc.getElementById(BTN_ID) || !parentDoc.getElementById(PANEL_ID)) {
        ensureMounted();
      }
    });
    headerObserver.observe(headerHost, { childList: true, subtree: false });
  }

  // 监听角色/聊天切换事件：同时挂载父窗口 SillyTavern.eventSource 与酒馆助手 eventOn，确保面板展开时即时重算当前角色计数
  const onChatChanged = () => {
    state.selectedSet.clear();
    state.lastClickedIndex = -1;
    state.renderLimit = 60;
    if (state.isOpen) {
      renderPanel();
    }
  };

  let stEventSource = null;
  let stChatChangedEvent = null;
  const ctxForEvents = getCtx();
  if (ctxForEvents?.eventSource?.on && ctxForEvents?.eventTypes?.CHAT_CHANGED) {
    stEventSource = ctxForEvents.eventSource;
    stChatChangedEvent = ctxForEvents.eventTypes.CHAT_CHANGED;
    stEventSource.on(stChatChangedEvent, onChatChanged);
  }
  if (typeof eventOn === 'function' && typeof tavern_events !== 'undefined' && tavern_events.CHAT_CHANGED) {
    eventOn(tavern_events.CHAT_CHANGED, onChatChanged);
  }

  // 联动酒馆助手脚本面板按钮：「打开备份管理」一键呼出聊天记录并展开备份抽屉
  if (typeof eventOn === 'function' && typeof getButtonEvent === 'function') {
    eventOn(getButtonEvent('打开备份管理'), async () => {
      const shadow = parentDoc.getElementById('shadow_select_chat_popup');
      const isVisible = shadow && shadow.style.display !== 'none' && parentWin.getComputedStyle(shadow).display !== 'none';
      if (!isVisible) {
        const optBtn = parentDoc.getElementById('option_select_chat');
        if (optBtn) {
          optBtn.click();
          await new Promise(r => setTimeout(r, 120));
        }
      }
      ensureMounted();
      togglePanel(true);
    });
  }

  // 脚本停用或重载时完整清理父窗口注入元素，瞬间恢复酒馆原生界面
  function cleanup() {
    if (state.abortController) {
      state.abortController.abort();
      state.abortController = null;
    }
    if (popupObserver) {
      popupObserver.disconnect();
      popupObserver = null;
    }
    if (headerObserver) {
      headerObserver.disconnect();
      headerObserver = null;
    }
    if (stEventSource && stChatChangedEvent && typeof stEventSource.removeListener === 'function') {
      stEventSource.removeListener(stChatChangedEvent, onChatChanged);
      stEventSource = null;
    }
    parentDoc.getElementById(BTN_ID)?.remove();
    parentDoc.getElementById(PANEL_ID)?.remove();
    parentDoc.getElementById(MODAL_ROOT_ID)?.remove();
    parentDoc.getElementById(STYLE_ID)?.remove();
  }

  window.addEventListener('pagehide', cleanup);
  window.addEventListener('beforeunload', cleanup);
})();
