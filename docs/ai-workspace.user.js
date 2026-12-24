// ==UserScript==
// @name         AI 网页助手 - 文件与工作区拓展
// @namespace    https://workbuddy.cn/ai-assistant-workspace
// @version      1.1.6
// @description  附属脚本：为「AI 网页助手 Pro」扩展持久化工作区——AI 可创建/读写文本文档与 Office 文档（docx/xlsx/pptx）、保存与读取图片（含长截图）、在对话中展示文件卡片；用户可在工作区抽屉上传、下载、查看、删除文件（模仿 newapi 操练场工作区）
// @author       WorkBuddy
// @match        http://*/*
// @match        https://*/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_download
// @grant        GM_addValueChangeListener
// @run-at       document-idle
// @noframes
// ==/UserScript==

/*
 * 文件与工作区拓展 v1.1.6（附属脚本，需配合 AI 网页助手 Pro ≥ 2.6.2）
 *
 * v1.1.6：修复上传的真实 Office 文件（docx/xlsx/pptx，deflate 压缩）读不出文本——ooxmlToText\n *         补上同步 raw DEFLATE 解压，并修正 ZIP local header 压缩大小偏移（18 而非 22）；幻灯片按页码排序。\n * v1.1.5：容量上限放宽（单文件 2.5MB→50MB、文本 200KB→2MB、总量 4.5MB→200MB），\n *         解除历史 localStorage 5MB 配额遗留限制；超 4MB 跳过 localStorage 镜像写入仅用 GM 主存储。\n * v1.1.4：DOCX 支持富文本（颜色/字号/加粗/下划线/斜体/字体/高亮）与按内容分配表格列宽；去掉 Office 预览废话。
 * v1.1.3：文件弹窗固定尺寸对齐设置页，文件行名称/详情分行避免挤压。
 * v1.1.2：界面统一 aichat 风格（白底细线、精简文案），保留原有图标与主题色。
 *
 * v1.1.1 修复：
 * - 下载的 docx/xlsx/pptx 损坏：OOXML 文档以 dataURL(base64) 存储，但 recBlob 只对 image/binary
 *   解码，office 走了纯文本分支把整串 "data:...;base64,..." 写进文件（表现为打开全是乱码/文件损坏）。
 *   现改为按 dataURL 通用解码还原原始二进制字节；dataUri 兜底也不再二次包装已有 dataURL。
 *
 * v1.1.0：
 * - 真 OOXML 生成：ws_write_office 现在输出真正的 Word(.docx) / Excel(.xlsx) / PowerPoint(.pptx)
 *   （自实现 store-only ZIP 容器 + OOXML 构建，无外部依赖），.doc/.xls/.ppt 自动升级为新格式；
 *   读取端 ooxmlToText 支持从自产包抽取纯文本；抽屉查看对 OOXML 显示文本预览。
 * - 回复末尾文件大卡片：AI 调「展示文件」后，聊天软件风格的文件卡片（图标+名称+类型·大小，
 *   点击即下载）直接渲染在 AI 回复末尾，不再藏在工具详情里。
 *
 * v1.0.1 修复：
 * - 跨页不同步：主存储由 localStorage 改为 GM 存储（脚本管理器跨站共享；localStorage 按网站
 *   origin 隔离，A 站写入 B 站不可见），localStorage 降级为同源镜像兜底；并监听 GM 存储变化，
 *   其他页面写入时抽屉列表自动刷新。
 * - Via 点击下载无反应：data: URI 作为 <a href> 会被 Chromium 内核拦截顶层导航（地址栏闪现后
 *   无动静），改为 Blob URL + a[download] 原生下载通道，GM_download 与 data: 双兜底；对话内
 *   文件卡片下载链接同步改为点击委托调用统一下载函数。
 *
 * 与主脚本的协作方式（两个油猴脚本互相调用）：
 * - 同页运行共享 window：主脚本暴露 window.AIAssistant.registerTool(def, exec, meta) 开放工具注册接口；
 *   本脚本无论先加载还是后加载，均通过轮询 + 监听 aa:ready 事件握手，把 9 个工作区工具注入主对话。
 * - 注入的工具自动进入：AI 工具列表（模型可调用）、设置→工具 开关页、执行链路与终端风卡片展示。
 * - 工具结果含 images 字段时主脚本自动拆出多模态图片（AI 可直接"看"），含 wsFile 字段时自动渲染
 *   可下载/预览的文件卡片（渲染器由本脚本经 window.AIWorkspace.fileCard 提供）。
 *
 * 工作区（持久化目录）：
 * - 存储于 GM 存储命名空间 aiwebassist_ws_files（同源 localStorage 镜像兜底），即"持久化区里的工作目录"；
 * - 单文件上限 50MB、总容量 200MB，文本类另限 2MB（实际受脚本管理器 GM 配额约束）；
 * - Office 文档采用 Word/Excel 原生兼容的 HTML 格式（.doc/.xls，双击即可用 Office/WPS 打开），AI 写入
 *   时传 Markdown/表格文本，由本脚本转成 doc/xls；读取时提取纯文本返回。
 *
 * 用户功能（面板头部「工作区」按钮）：
 * - 文件列表（名称/类型/大小/时间 + 占用统计）、上传（多选，自动识别文本/图片/二进制）、
 *   查看（文本高亮预览 / 图片 / Office 渲染）、下载、删除。
 */
(function () {
  'use strict';

  var W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  var NS = 'aiwebassist_ws_';
  /* 容量上限：早期以 localStorage 为主存储时受浏览器 5MB 配额限制（4.5MB 安全线），
     现主存储已迁至 GM 存储（容量远大于 localStorage），相应放宽；实际写入仍受脚本管理器
     配额约束，超限时 GM_setValue 抛错由 saveAll 捕获并提示。 */
  var MAX_FILE = 50 * 1024 * 1024;    // 单文件上限 50MB
  var MAX_TEXT = 2 * 1024 * 1024;     // 文本类上限 2MB
  var MAX_TOTAL = 200 * 1024 * 1024;  // 工作区总容量 200MB

  /* ============ 工作区存储层（GM 为主 = 跨页共享；localStorage 仅作同源镜像兜底） ============
     Via / Tampermonkey 的 GM 存储由脚本管理器统一持有，任意网站下读写同一份 → 跨页同步；
     localStorage 按网站 origin 隔离，不同站点互不可见，因此只做镜像与 GM 不可用时的兜底。 */
  function loadAll() {
    try {
      if (typeof GM_getValue === 'function') {
        var v = GM_getValue(NS + 'files', null);
        if (v != null) {
          var m = (typeof v === 'string') ? JSON.parse(v) : v;
          if (m && typeof m === 'object') return m;
        }
      }
    } catch (e) {}
    try { return JSON.parse(W.localStorage.getItem(NS + 'files') || '{}'); } catch (e) { return {}; }
  }
  function saveAll(map) {
    var s = JSON.stringify(map), ok = false;
    try { if (typeof GM_setValue === 'function') { GM_setValue(NS + 'files', s); ok = true; } } catch (e) {}
    // localStorage 仅作同源镜像兜底（配额约 5MB）：超过安全线就跳过，避免每次全量写入触发配额异常
    if (s.length < 4 * 1024 * 1024) {
      try { W.localStorage.setItem(NS + 'files', s); } catch (e) {}
    }
    return ok;
  }
  function totalSize(map) {
    var n = 0;
    for (var k in map) n += (map[k].size || 0);
    return n;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function fmtSize(n) {
    if (n < 1024) return n + 'B';
    if (n < 1048576) return (n / 1024).toFixed(1) + 'KB';
    return (n / 1048576).toFixed(2) + 'MB';
  }
  function fmtTime(ts) {
    var d = new Date(ts || Date.now());
    function p(x) { return (x < 10 ? '0' : '') + x; }
    return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function get(name) { return loadAll()[String(name || '')] || null; }
  function put(name, rec) {
    name = String(name || '').trim().replace(/^\/+/, '');
    if (!name) return { err: '文件名不能为空' };
    if (name.length > 120) return { err: '文件名过长' };
    if (!rec || !rec.data) return { err: '内容为空' };
    var map = loadAll();
    var prev = map[name];
    var budget = MAX_TOTAL - totalSize(map) + (prev ? (prev.size || 0) : 0);
    if (rec.size > MAX_FILE) return { err: '文件超过单文件上限 ' + fmtSize(MAX_FILE) };
    if (rec.size > budget) return { err: '工作区空间不足（已用 ' + fmtSize(totalSize(map)) + ' / ' + fmtSize(MAX_TOTAL) + '），请先删除部分文件' };
    rec.name = name;
    rec.ts = Date.now();
    map[name] = rec;
    if (!saveAll(map)) return { err: '存储写入失败（可能超出浏览器配额）' };
    return { ok: true, name: name, size: rec.size, total: totalSize(map) };
  }
  function remove(name) {
    var map = loadAll();
    if (!(name in map)) return { err: '文件不存在' };
    delete map[name];
    saveAll(map);
    return { ok: true };
  }

  /* ============ 类型识别 ============ */
  var TEXT_EXT = ['txt', 'md', 'json', 'csv', 'log', 'js', 'css', 'html', 'htm', 'xml', 'yaml', 'yml', 'tsv', 'ini', 'conf'];
  function extOf(name) {
    var m = /\.([A-Za-z0-9]+)$/.exec(String(name || ''));
    return m ? m[1].toLowerCase() : '';
  }
  function mimeOf(name) {
    var e = extOf(name), M = {
      txt: 'text/plain', md: 'text/plain', json: 'application/json', csv: 'text/csv', tsv: 'text/tab-separated-values',
      log: 'text/plain', js: 'text/javascript', css: 'text/css', html: 'text/html', htm: 'text/html', xml: 'text/xml',
      doc: 'application/msword', xls: 'application/vnd.ms-excel',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
      pdf: 'application/pdf'
    };
    return M[e] || 'application/octet-stream';
  }
  function kindOf(name, mime) {
    if (/^image\//.test(mime || '')) return 'image';
    var e = extOf(name);
    if (/^(doc|docx|xls|xlsx|ppt|pptx)$/.test(e)) return 'office';
    if ((mime && /text|json|xml|javascript/.test(mime)) || TEXT_EXT.indexOf(e) !== -1 || !e) return 'text';
    return 'binary';
  }
  function dataUri(rec) {
    if (String(rec.data).indexOf('data:') === 0) return rec.data; // 已是 dataURL（图片 / 上传的二进制 / 真 OOXML Office）
    return 'data:' + rec.mime + ';charset=utf-8,' + encodeURIComponent(rec.data);
  }

  /* ============ 统一提示与下载（顶层作用域：对话卡片委托、抽屉按钮共用） ============ */
  function toast(t) {
    if (W.AIAssistant && typeof W.AIAssistant.toast === 'function') W.AIAssistant.toast(t);
    else console.log('[工作区]', t);
  }
  /* 下载：data: URI 作为 <a href> 会被 Chromium 内核拦截顶层导航（Via 里表现为地址栏闪现后无动静）。
     改为三级兜底：① Blob URL + a[download]（内核原生下载通道，Via / 桌面 Chrome 均走下载管理）
     ② GM_download ③ data: 回退 */
  function recBlob(rec) {
    var mime = rec.mime || 'application/octet-stream';
    var s = String(rec.data || '');
    // 任何 dataURL（image / binary / 真 docx·xlsx·pptx）都还原为原始字节，不能把 base64 文本当文件内容
    if (s.indexOf('data:') === 0) {
      var comma = s.indexOf(',');
      var head = s.slice(0, comma), payload = s.slice(comma + 1);
      if (/;base64/i.test(head)) {
        var bin = atob(payload), u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new Blob([u8], { type: mime });
      }
      return new Blob([decodeURIComponent(payload)], { type: mime });
    }
    if (rec.kind === 'image' || rec.kind === 'binary') {
      var bin2 = atob(s), u82 = new Uint8Array(bin2.length);
      for (var j = 0; j < bin2.length; j++) u82[j] = bin2.charCodeAt(j);
      return new Blob([u82], { type: mime });
    }
    return new Blob([s], { type: mime + ';charset=utf-8' });
  }
  function triggerDownload(name) {
    var rec = get(name);
    if (!rec) { toast('文件不存在'); return; }
    try {
      var url = URL.createObjectURL(recBlob(rec));
      var a = document.createElement('a');
      a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
      document.body.appendChild(a); a.click();
      // 延迟回收：部分 WebView 点击后异步才开始下载，立即 revoke 会失败
      setTimeout(function () { try { a.remove(); URL.revokeObjectURL(url); } catch (e) {} }, 8000);
      return;
    } catch (e1) {}
    try { if (typeof GM_download === 'function') { GM_download({ url: dataUri(rec), name: name }); return; } } catch (e2) {}
    var a2 = document.createElement('a');
    a2.href = dataUri(rec); a2.download = name; a2.style.display = 'none';
    document.body.appendChild(a2); a2.click(); a2.remove();
  }

  /* ============ Office 文档（Word/Excel 兼容 HTML 格式） ============ */
  function mdLite(s) {
    return esc(s)
      .replace(/^###\s?(.+)$/gm, '<h3>$1</h3>')
      .replace(/^##\s?(.+)$/gm, '<h2>$1</h2>')
      .replace(/^#\s?(.+)$/gm, '<h1>$1</h1>')
      .replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
      // Markdown 表格 → <table>（Word/WPS 兼容）
      .replace(/(^\|[^\n]*\n\|[ :\-|]+\n(?:\|[^\n]*\n?)+)/gm, function (_, blk) {
        var rows = blk.replace(/\n$/, '').split('\n');
        function cells(r) { return r.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|'); }
        var head = '<tr>' + cells(rows[0]).map(function (c) { return '<th style="background:#eef1f4">' + c.trim() + '</th>'; }).join('') + '</tr>';
        var body = '';
        for (var ri = 2; ri < rows.length; ri++) {
          if (!/\S/.test(rows[ri])) continue;
          body += '<tr>' + cells(rows[ri]).map(function (c) { return '<td>' + c.trim() + '</td>'; }).join('') + '</tr>';
        }
        return '<table border="1" cellspacing="0" cellpadding="4" style="border-collapse:collapse;font-size:13px">' + head + body + '</table>';
      })
      .replace(/\n/g, '<br>');
  }
  function toWordHtml(content) {
    var c = String(content || '');
    if (/^\s*</.test(c)) return c; // AI 直接给了 HTML 则原样使用
    return '<html><head><meta charset="utf-8"><title>doc</title></head>' +
      '<body style="font-family:' + "'Microsoft YaHei',sans-serif" + ';font-size:14px;line-height:1.7">' + mdLite(c) + '</body></html>';
  }
  function toExcelHtml(content) {
    var lines = String(content || '').split('\n').filter(function (l) { return l.trim(); });
    var rows = lines.map(function (l) {
      var cells = l.indexOf('\t') !== -1 ? l.split('\t') : (l.indexOf('|') !== -1 ? l.split('|').filter(function (c, i, a) { return !(i === 0 && !c.trim()) && !(i === a.length - 1 && !c.trim()); }) : [l]);
      return '<tr>' + cells.map(function (c) {
        return '<td style="border:1px solid #999;padding:4px 8px">' + esc(c.trim()) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<html><head><meta charset="utf-8"><title>xls</title></head>' +
      '<body><table border="1" style="border-collapse:collapse;font-size:13px">' + rows + '</table></body></html>';
  }
  function officeToText(rec) {
    try {
      if (String(rec.data).indexOf('data:') === 0) return ooxmlToText(rec.data); // 真 OOXML（docx/xlsx/pptx）
      var doc = new DOMParser().parseFromString(rec.data, 'text/html');
      var body = doc.body || doc.documentElement;
      var blocks = body.querySelectorAll('tr,br,p,div,h1,h2,h3,li');
      for (var i = 0; i < blocks.length; i++) {
        if (blocks[i].tagName === 'BR') { if (blocks[i].parentNode) blocks[i].parentNode.insertBefore(doc.createTextNode('\n'), blocks[i]); }
        else blocks[i].appendChild(doc.createTextNode('\n'));
      }
      return (body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    } catch (e) { return rec.data; }
  }

  /* ============ 真 OOXML 生成（docx / xlsx / pptx） ============
     自实现 store-only ZIP 容器（无压缩，避免引入 JSZip），三个构建器把 AI 的
     Markdown/表格文本转成真正的 Office Open XML，Word / Excel / PowerPoint / WPS 原生可开。 */
  function mdToBlocks(content) {
    function parseRow(r) { return r.replace(/^\||\|$/g, '').split('|').map(function (c) { return c.trim(); }); }
    var lines = String(content || '').replace(/\r\n?/g, '\n').split('\n');
    var blocks = [], i = 0;
    while (i < lines.length) {
      var tl = lines[i].trim();
      if (/^\|.+\|/.test(tl) && i + 1 < lines.length && /^\|[\s:\-|]+\|?$/.test(lines[i + 1].trim())) {
        var rows = [parseRow(tl)];
        i += 2;
        while (i < lines.length && /^\s*\|.+\|/.test(lines[i])) { rows.push(parseRow(lines[i].trim())); i++; }
        blocks.push({ t: 'table', rows: rows });
        continue;
      }
      var hm = /^(#{1,3})\s+(.*)$/.exec(tl);
      if (hm) { blocks.push({ t: 'h', lv: hm[1].length, n: hm[2] }); }
      else if (/^\s*[-*]\s+(.+)/.test(lines[i])) { blocks.push({ t: 'li', n: lines[i].trim().replace(/^[-*]\s+/, '') }); }
      else if (/^\s*\d+\.\s+(.+)/.test(lines[i])) { blocks.push({ t: 'li', n: lines[i].trim().replace(/^\d+\.\s+/, '') }); }
      else if (tl) { blocks.push({ t: 'p', n: tl }); }
      i++;
    }
    return blocks;
  }
  function zipStore(files) {
    var enc = new TextEncoder();
    var crcT = zipStore._t || (zipStore._t = (function () {
      var t = [], c, n, k;
      for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
      return t;
    })());
    function crc32(u8) {
      var c = 0xFFFFFFFF;
      for (var i = 0; i < u8.length; i++) c = crcT[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
      return (c ^ 0xFFFFFFFF) >>> 0;
    }
    var chunks = [], central = [], offset = 0;
    files.forEach(function (f) {
      var nb = enc.encode(f.name), d = f.data, c = crc32(d);
      var lb = new ArrayBuffer(30), lv = new DataView(lb);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); lv.setUint16(10, 0, true); lv.setUint16(12, 0, true);
      lv.setUint32(14, c, true); lv.setUint32(18, d.length, true); lv.setUint32(22, d.length, true);
      lv.setUint16(26, nb.length, true); lv.setUint16(28, 0, true);
      chunks.push(new Uint8Array(lb), nb, d);
      var cb = new ArrayBuffer(46 + nb.length), cv = new DataView(cb);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, 0, true); cv.setUint16(14, 0, true);
      cv.setUint32(16, c, true); cv.setUint32(20, d.length, true); cv.setUint32(24, d.length, true);
      cv.setUint16(28, nb.length, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(cb).set(nb, 46);
      central.push(cb);
      offset += 30 + nb.length + d.length;
    });
    var cdSize = central.reduce(function (s, b) { return s + b.byteLength; }, 0);
    var eb = new ArrayBuffer(22), ev = new DataView(eb);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    var out = new Uint8Array(offset + cdSize + 22), pos = 0;
    chunks.forEach(function (part) { out.set(part, pos); pos += part.length; });
    central.forEach(function (b) { out.set(new Uint8Array(b), pos); pos += b.byteLength; });
    out.set(new Uint8Array(eb), pos);
    return out;
  }
  function u8ToDataUrl(u8, mime) {
    var s = '', CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + CH, u8.length)));
    return 'data:' + (mime || 'application/octet-stream') + ';base64,' + btoa(s);
  }
  function bytesLen(str) { return new TextEncoder().encode(str).length; }
  /* ---- 内联富文本解析：Markdown / 简单 HTML → OOXML run 属性（加粗/斜体/下划线/删除线/颜色/字号/字体/高亮） ---- */
  var CSS_COLORS = { red:'FF0000', blue:'0000FF', green:'008000', orange:'FFA500', purple:'800080',
    yellow:'FFFF00', gray:'808080', grey:'808080', black:'000000', white:'FFFFFF', pink:'FFC0CB',
    cyan:'00FFFF', teal:'008080', navy:'000080', gold:'D4AF37' };
  function normColor(c) {
    c = String(c || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(c)) return c.slice(1).toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(c)) return c[1]+c[1]+c[2]+c[2]+c[3]+c[3];
    var m = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(c);
    if (m) return [+m[1],+m[2],+m[3]].map(function (x) { return ('0' + Math.min(255,x).toString(16)).slice(-2); }).join('').toUpperCase();
    return CSS_COLORS[c.toLowerCase()] || '';
  }
  function normSz(s) {
    s = String(s || '').trim().toLowerCase();
    var m = /^([\d.]+)\s*(pt|px|em)?$/.exec(s);
    if (!m) return 0;
    var n = parseFloat(m[1]), u = m[2] || 'pt';
    var pt = u === 'px' ? n * 0.75 : (u === 'em' ? n * 16 : n);
    return Math.max(12, Math.min(96, Math.round(pt * 2))); // w:sz 以半磅为单位
  }
  function styleAttrToFmt(tag, attr) {
    var f = {}, tl = (tag || '').toLowerCase();
    if (tl === 'b' || tl === 'strong') { f.b = 1; return f; }
    if (tl === 'i' || tl === 'em') { f.i = 1; return f; }
    if (tl === 'u') { f.u = 1; return f; }
    if (tl === 's' || tl === 'del' || tl === 'strike') { f.strike = 1; return f; }
    var st = (/style\s*=\s*["']([^"']*)["']/i.exec(attr) || [,''])[1];
    function prop(k) { var r = new RegExp('(?:^|;)\\s*' + k + '\\s*:\\s*([^;]+)', 'i').exec(st); return r ? r[1].trim() : ''; }
    var col = prop('color') || (/color\s*=\s*["']?([^"'\s>]+)/i.exec(attr) || [,''])[1];
    var sz = prop('font-size') || (/size\s*=\s*["']?(\d+(?:\.\d+)?)/i.exec(attr) || [,''])[1];
    var font = prop('font-family') || (/face\s*=\s*["']([^"']+)["']/i.exec(attr) || [,''])[1];
    var hl = prop('background-color') || prop('background');
    if (col) { var cv = normColor(col); if (cv) f.color = cv; }
    if (sz) { var sv = normSz(sz); if (sv) f.sz = sv; }
    if (/bold|bolder|700|800|900/i.test(prop('font-weight'))) f.b = 1;
    if (/italic|oblique/i.test(prop('font-style'))) f.i = 1;
    if (/underline/i.test(prop('text-decoration'))) f.u = 1;
    if (/line-through/i.test(prop('text-decoration'))) f.strike = 1;
    if (font) f.font = String(font).split(',')[0].replace(/["']/g, '').trim();
    if (hl) { var hv = normColor(hl); if (hv) f.hl = hv; }
    return f;
  }
  function findCloseTag(s, tag) {
    var depth = 0, re = /<\/?([a-z]+)\b[^>]*>/gi, m;
    while ((m = re.exec(s))) {
      if (m[1].toLowerCase() !== tag) continue;
      if (m[0].charAt(1) === '/') { if (depth === 0) return m.index; depth--; }
      else depth++;
    }
    return -1;
  }
  function inlineRuns(text, base) {
    base = base || {};
    var out = [], buf = '', i = 0, s = String(text);
    function flush() { if (buf) { out.push({ t: buf, f: base }); buf = ''; } }
    function merged(extra) { var o = {}; for (var k in base) o[k] = base[k]; for (var k2 in extra) o[k2] = extra[k2]; return o; }
    while (i < s.length) {
      var rest = s.slice(i);
      var ht = /^<(span|font|b|strong|i|em|u|s|del|strike)\b([^>]*)>/i.exec(rest);
      if (ht) {
        var tag = ht[1].toLowerCase(), ci = findCloseTag(rest.slice(ht[0].length), tag);
        if (ci >= 0) {
          flush();
          var inner = rest.slice(ht[0].length, ht[0].length + ci);
          out = out.concat(inlineRuns(inner, merged(styleAttrToFmt(tag, ht[2]))));
          i += ht[0].length + ci + (tag.length + 3);
          continue;
        }
      }
      var md = /^(\*\*|__|\*|_|~~|==|\+\+|`)/.exec(rest);
      if (md) {
        var mk = md[1], end = rest.indexOf(mk, mk.length);
        if (end > mk.length) {
          flush();
          var mf = {};
          if (mk === '**' || mk === '__') mf.b = 1;
          else if (mk === '*' || mk === '_') mf.i = 1;
          else if (mk === '~~') mf.strike = 1;
          else if (mk === '++') mf.u = 1;
          else if (mk === '==') mf.hl = 'FFF2A8';
          else if (mk === '`') mf.font = 'Consolas';
          out = out.concat(inlineRuns(rest.slice(mk.length, end), merged(mf)));
          i += end + mk.length;
          continue;
        }
      }
      buf += s[i++];
    }
    flush();
    return out;
  }
  function stripInline(s) {
    return String(s || '').replace(/<\/?[a-z]+[^>]*>/gi, '').replace(/(\*\*|__|\*|_|~~|==|\+\+|`)/g, '');
  }
  function xmlP(text, style, bold) {
    var runs = inlineRuns(text, bold ? { b: 1 } : {});
    var body = runs.map(function (r) {
      var pr = [], f = r.f || {};
      if (f.b) pr.push('<w:b/>');
      if (f.i) pr.push('<w:i/>');
      if (f.u) pr.push('<w:u w:val="single"/>');
      if (f.strike) pr.push('<w:strike/>');
      if (f.color) pr.push('<w:color w:val="' + f.color + '"/>');
      if (f.sz) pr.push('<w:sz w:val="' + f.sz + '"/><w:szCs w:val="' + f.sz + '"/>');
      if (f.font) pr.push('<w:rFonts w:ascii="' + esc(f.font) + '" w:hAnsi="' + esc(f.font) + '" w:eastAsia="' + esc(f.font) + '"/>');
      if (f.hl) pr.push('<w:shd w:val="clear" w:color="auto" w:fill="' + f.hl + '"/>');
      var rpr = pr.length ? '<w:rPr>' + pr.join('') + '</w:rPr>' : '';
      return String(r.t).split('\n').map(function (seg, idx) {
        return (idx ? '<w:r><w:br/></w:r>' : '') + (seg ? '<w:r>' + rpr + '<w:t xml:space="preserve">' + esc(seg) + '</w:t></w:r>' : '');
      }).join('');
    }).join('');
    return '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : '') + body + '</w:p>';
  }
  function xmlTbl(rows) {
    var ncol = 0;
    rows.forEach(function (r) { if (r.length > ncol) ncol = r.length; });
    if (!ncol) return '';
    var avail = 8306; // A4 11906 - 左右页边距 1800*2
    var weights = [];
    for (var c = 0; c < ncol; c++) {
      var w = 10;
      rows.forEach(function (r) {
        var cell = stripInline(r[c] || ''), lw = 0, best = 0;
        for (var j = 0; j < cell.length; j++) {
          if (cell[j] === '\n') { best = Math.max(best, lw); lw = 0; }
          else lw += cell.charCodeAt(j) > 255 ? 2 : 1;
        }
        w = Math.max(w, Math.max(best, lw));
      });
      weights.push(Math.min(w, 60));
    }
    var sum = weights.reduce(function (a, b) { return a + b; }, 0);
    var widths = weights.map(function (w) { return Math.max(900, Math.round(avail * w / sum)); });
    var tot = widths.reduce(function (a, b) { return a + b; }, 0);
    widths[0] += avail - tot;
    var grid = '<w:tblGrid>' + widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>';
    var bd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(function (s) {
      return '<w:' + s + ' w:val="single" w:sz="4" w:color="999999"/>';
    }).join('');
    var tblPr = '<w:tblW w:w="' + avail + '" w:type="dxa"/>' +
      '<w:tblBorders>' + bd + '</w:tblBorders>' +
      '<w:tblLayout w:type="fixed"/>' +
      '<w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="110" w:type="dxa"/>' +
      '<w:bottom w:w="80" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar>';
    var xml = '<w:tbl><w:tblPr>' + tblPr + '</w:tblPr>' + grid;
    rows.forEach(function (r, ri) {
      xml += '<w:tr>' + (ri === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : '');
      for (var c = 0; c < ncol; c++) {
        xml += '<w:tc><w:tcPr><w:tcW w:w="' + widths[c] + '" w:type="dxa"/><w:vAlign w:val="center"/>' +
          (ri === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2FF"/>' : '') +
          '</w:tcPr>' + xmlP(r[c] || '', null, ri === 0) + '</w:tc>';
      }
      xml += '</w:tr>';
    });
    return xml + '</w:tbl>' + xmlP('');
  }
  var DOCX_STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/><w:spacing w:before="280" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="1F2937"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="1"/><w:spacing w:before="240" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="1F2937"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="2"/><w:spacing w:before="200" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>' +
    '</w:styles>';
  function buildDocx(blocks) {
    var body = blocks.map(function (b) {
      if (b.t === 'h') return xmlP(b.n, 'Heading' + Math.min(b.lv, 3));
      if (b.t === 'li') return xmlP('• ' + b.n);
      if (b.t === 'table') return xmlTbl(b.rows);
      return xmlP(b.n);
    }).join('');
    body += '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992"/></w:sectPr>';
    var documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '</w:body></w:document>';
    var enc = new TextEncoder();
    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '</Types>';
    var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';
    var drels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';
    return zipStore([
      { name: '[Content_Types].xml', data: enc.encode(ct) },
      { name: '_rels/.rels', data: enc.encode(rels) },
      { name: 'word/document.xml', data: enc.encode(documentXml) },
      { name: 'word/_rels/document.xml.rels', data: enc.encode(drels) },
      { name: 'word/styles.xml', data: enc.encode(DOCX_STYLES) }
    ]);
  }
  function colName(idx) {
    var s = '';
    idx++;
    while (idx > 0) { var m = (idx - 1) % 26; s = String.fromCharCode(65 + m) + s; idx = Math.floor((idx - 1) / 26); }
    return s;
  }
  function buildXlsx(blocks) {
    var rows = [];
    blocks.forEach(function (b) {
      if (b.t === 'table') rows = rows.concat(b.rows);
      else rows.push([b.n]);
    });
    if (!rows.length) rows = [['（空）']];
    var sheetData = rows.map(function (r, ri) {
      return '<row r="' + (ri + 1) + '">' + r.map(function (c, ci) {
        return '<c r="' + colName(ci) + (ri + 1) + '" t="inlineStr"><is><t xml:space="preserve">' + esc(c) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var maxCol = 0;
    rows.forEach(function (r) { if (r.length > maxCol) maxCol = r.length; });
    var colsXml = maxCol ? '<cols>' + (function () {
      var out = '';
      for (var c = 0; c < maxCol; c++) {
        var w = 10;
        rows.forEach(function (r) {
          var cell = stripInline(r[c] || ''), lw = 0, best = 0;
          for (var j = 0; j < cell.length; j++) {
            if (cell[j] === '\n') { best = Math.max(best, lw); lw = 0; }
            else lw += cell.charCodeAt(j) > 255 ? 2 : 1;
          }
          w = Math.max(w, Math.max(best, lw));
        });
        out += '<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + Math.min(60, Math.max(10, w + 2)) + '" customWidth="1"/>';
      }
      return out;
    })() + '</cols>' : '';
    var sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + colsXml + '<sheetData>' + sheetData + '</sheetData></worksheet>';
    var wbXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>';
    var enc = new TextEncoder();
    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>';
    var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';
    var wrels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>';
    return zipStore([
      { name: '[Content_Types].xml', data: enc.encode(ct) },
      { name: '_rels/.rels', data: enc.encode(rels) },
      { name: 'xl/workbook.xml', data: enc.encode(wbXml) },
      { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(wrels) },
      { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheetXml) }
    ]);
  }
  var PPTX_NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  var PPTX_THEME = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="默认主题"><a:themeElements>' +
    '<a:clrScheme name="默认"><a:dk1><a:srgbClr val="1F2937"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>' +
    '<a:dk2><a:srgbClr val="1E293B"/></a:dk2><a:lt2><a:srgbClr val="F1F5F9"/></a:lt2>' +
    '<a:accent1><a:srgbClr val="4F7CFF"/></a:accent1><a:accent2><a:srgbClr val="22B8CF"/></a:accent2>' +
    '<a:accent3><a:srgbClr val="10B981"/></a:accent3><a:accent4><a:srgbClr val="F59E0B"/></a:accent4>' +
    '<a:accent5><a:srgbClr val="8B5CF6"/></a:accent5><a:accent6><a:srgbClr val="EF4444"/></a:accent6>' +
    '<a:hlink><a:srgbClr val="4F7CFF"/></a:hlink><a:folHlink><a:srgbClr val="8B5CF6"/></a:folHlink></a:clrScheme>' +
    '<a:fontScheme name="默认"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:majorFont>' +
    '<a:minorFont><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
    '<a:fmtScheme name="默认">' +
    '<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>' +
    '<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>' +
    '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
    '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>' +
    '</a:fmtScheme></a:themeElements></a:theme>';
  function buildPptx(blocks, docTitle) {
    // 分页：h1/h2 开新页做标题，其余内容进当前页 bullet；表格行转文字
    var pages = [], cur = null;
    blocks.forEach(function (b) {
      if (b.t === 'h' && b.lv <= 2) { cur = { title: b.n, items: [] }; pages.push(cur); }
      else {
        if (!cur) { cur = { title: '', items: [] }; pages.push(cur); }
        if (b.t === 'table') b.rows.forEach(function (r) { cur.items.push(r.join('  |  ')); });
        else cur.items.push(b.n);
      }
    });
    if (!pages.length) pages = [{ title: String(docTitle || '演示'), items: [] }];
    var enc = new TextEncoder();
    var GRP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
    function sp(id, name, off, ext, txBody) {
      return '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + name + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
        '<p:spPr><a:xfrm><a:off ' + off + '/><a:ext ' + ext + '/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
        '<p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>' + txBody + '</p:txBody></p:sp>';
    }
    var ctSlides = '', presSldIds = '', presRels = '', slideFiles = [];
    pages.forEach(function (pg, pi) {
      var n = pi + 1;
      var titleTx = '<a:p><a:r><a:rPr lang="zh-CN" sz="3200" b="1"><a:solidFill><a:srgbClr val="1F2937"/></a:solidFill></a:rPr><a:t xml:space="preserve">' + esc(pg.title || (pi === 0 ? String(docTitle || '') : '')) + '</a:t></a:r></a:p>';
      var itemsTx = pg.items.length ? pg.items.map(function (t) {
        return '<a:p><a:pPr marL="228600" indent="-228600"><a:buChar char="•"/></a:pPr><a:r><a:rPr lang="zh-CN" sz="1600"><a:solidFill><a:srgbClr val="374151"/></a:solidFill></a:rPr><a:t xml:space="preserve">' + esc(t) + '</a:t></a:r></a:p>';
      }).join('') : '<a:p><a:endParaRPr lang="zh-CN"/></a:p>';
      var sld = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<p:sld ' + PPTX_NS + '><p:cSld><p:spTree>' + GRP +
        sp(2, '标题', 'x="838200" y="450000"', 'cx="10515600" cy="1100000"', titleTx) +
        sp(3, '内容', 'x="838200" y="1750000"', 'cx="10515600" cy="4500000"', itemsTx) +
        '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
      var srels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>' +
        '</Relationships>';
      ctSlides += '<Override PartName="/ppt/slides/slide' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>';
      presSldIds += '<p:sldId id="' + (256 + pi) + '" r:id="rId' + (pi + 2) + '"/>';
      presRels += '<Relationship Id="rId' + (pi + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + n + '.xml"/>';
      slideFiles.push({ name: 'ppt/slides/slide' + n + '.xml', data: enc.encode(sld) });
      slideFiles.push({ name: 'ppt/slides/_rels/slide' + n + '.xml.rels', data: enc.encode(srels) });
    });
    var presXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:presentation ' + PPTX_NS + '><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
      '<p:sldIdLst>' + presSldIds + '</p:sldIdLst>' +
      '<p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>';
    var presRelsXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' +
      presRels + '</Relationships>';
    var masterXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:sldMaster ' + PPTX_NS + '><p:cSld><p:spTree>' + GRP + '</p:spTree></p:cSld>' +
      '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>';
    var mrels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>' +
      '</Relationships>';
    var layoutXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:sldLayout ' + PPTX_NS + ' type="blank"><p:cSld name="空白"><p:spTree>' + GRP + '</p:spTree></p:cSld>' +
      '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';
    var lrels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>' +
      '</Relationships>';
    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
      '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>' +
      '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' +
      '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
      ctSlides + '</Types>';
    var rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>' +
      '</Relationships>';
    return zipStore([
      { name: '[Content_Types].xml', data: enc.encode(ct) },
      { name: '_rels/.rels', data: enc.encode(rootRels) },
      { name: 'ppt/presentation.xml', data: enc.encode(presXml) },
      { name: 'ppt/_rels/presentation.xml.rels', data: enc.encode(presRelsXml) },
      { name: 'ppt/slideMasters/slideMaster1.xml', data: enc.encode(masterXml) },
      { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: enc.encode(mrels) },
      { name: 'ppt/slideLayouts/slideLayout1.xml', data: enc.encode(layoutXml) },
      { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: enc.encode(lrels) },
      { name: 'ppt/theme/theme1.xml', data: enc.encode(PPTX_THEME) }
    ].concat(slideFiles));
  }
  /* 精简 raw DEFLATE（RFC 1951）解压：真实 Office 文件（Word/Excel/PPT）的 ZIP 条目几乎都是
     method=8 压缩存储，早期只处理 method=0 导致任何外部 Office 文件都读不出文本。同步实现，
     不依赖较新的 DecompressionStream，兼容 Via 等 Android WebView。 */
  function inflateRaw(src) {
    var out = [], p = 0, bitbuf = 0, bitcnt = 0;
    function bits(n) {
      while (bitcnt < n) {
        if (p >= src.length) throw new Error('eof');
        bitbuf |= src[p++] << bitcnt; bitcnt += 8;
      }
      var v = bitbuf & ((1 << n) - 1);
      bitbuf >>>= n; bitcnt -= n;
      return v;
    }
    function buildTree(lens) {
      var max = 0, i;
      for (i = 0; i < lens.length; i++) if (lens[i] > max) max = lens[i];
      var cnt = new Array(max + 1), next = new Array(max + 1), code = 0, map = {};
      for (i = 0; i <= max; i++) cnt[i] = 0;
      for (i = 0; i < lens.length; i++) if (lens[i]) cnt[lens[i]]++;
      for (i = 1; i <= max; i++) { code = (code + cnt[i - 1]) << 1; next[i] = code; }
      for (i = 0; i < lens.length; i++) {
        if (lens[i]) map[(1 << lens[i]) + next[lens[i]]++] = i;
      }
      return { map: map, max: max };
    }
    function decode(tree) {
      var code = 0;
      for (var len = 1; len <= tree.max; len++) {
        code = (code << 1) | bits(1);
        var s = tree.map[(1 << len) + code];
        if (s !== undefined) return s;
      }
      throw new Error('bad huffman');
    }
    var LENBASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
    var LENEXTRA = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
    var DISTBASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
    var DISTEXTRA = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
    var last;
    do {
      last = bits(1);
      var type = bits(2);
      if (type === 0) {
        bitbuf = 0; bitcnt = 0; // 丢弃不足一字节的位，对齐到字节边界
        var len = src[p] | (src[p + 1] << 8); p += 4;
        for (var k = 0; k < len; k++) out.push(src[p++]);
      } else if (type === 1 || type === 2) {
        var litTree, distTree;
        if (type === 1) {
          var ll = [], dl = [], i;
          for (i = 0; i < 288; i++) ll.push(i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8);
          for (i = 0; i < 30; i++) dl.push(5);
          litTree = buildTree(ll); distTree = buildTree(dl);
        } else {
          var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
          var order = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
          var cl = new Array(19), a;
          for (a = 0; a < 19; a++) cl[a] = 0;
          for (a = 0; a < hclen; a++) cl[order[a]] = bits(3);
          var clTree = buildTree(cl), lens = [];
          while (lens.length < hlit + hdist) {
            var sym = decode(clTree);
            if (sym < 16) lens.push(sym);
            else if (sym === 16) { var r = bits(2) + 3, v = lens[lens.length - 1]; while (r--) lens.push(v); }
            else if (sym === 17) { var r = bits(3) + 3; while (r--) lens.push(0); }
            else { var r = bits(7) + 11; while (r--) lens.push(0); }
          }
          litTree = buildTree(lens.slice(0, hlit));
          distTree = buildTree(lens.slice(hlit));
        }
        while (true) {
          var s = decode(litTree);
          if (s < 256) out.push(s);
          else if (s === 256) break;
          else {
            var li = s - 257;
            var length = LENBASE[li] + bits(LENEXTRA[li]);
            var ds = decode(distTree);
            var dist = DISTBASE[ds] + bits(DISTEXTRA[ds]);
            for (var m = 0; m < length; m++) out.push(out[out.length - dist]);
          }
        }
      } else throw new Error('bad block type');
    } while (!last);
    return new Uint8Array(out);
  }
  function ooxmlToText(dataUrl) {
    function unesc(s) {
      var t = document.createElement('textarea'); t.innerHTML = s; return t.value;
    }
    function extract(xml, paraTag, textRe) {
      return xml.split(new RegExp('</' + paraTag + '>')).map(function (seg) {
        var ms = seg.match(textRe) || [];
        return ms.map(function (t) { return unesc(t.replace(/<[^>]*>/g, '')); }).join('');
      }).filter(function (s2) { return s2; }).join('\n');
    }
    try {
      var b64 = String(dataUrl).split(',')[1] || '';
      var bin = atob(b64), u8 = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      var dv = new DataView(u8.buffer), pos = 0, parts = [];
      var td = new TextDecoder();
      while (pos + 30 < u8.length) {
        if (dv.getUint32(pos, true) !== 0x04034b50) break;
        var method = dv.getUint16(pos + 8, true);
        var csize = dv.getUint32(pos + 18, true); // local header: compressed size 在偏移 18（22 是未压缩大小，deflate 包两者不等）
        var nlen = dv.getUint16(pos + 26, true), elen = dv.getUint16(pos + 28, true);
        var name = td.decode(u8.subarray(pos + 30, pos + 30 + nlen));
        var dstart = pos + 30 + nlen + elen;
        if (method === 0 || method === 8) {
          var raw = u8.subarray(dstart, dstart + csize);
          var xml = td.decode(method === 8 ? inflateRaw(raw) : raw);
          var ord = 0, txt = '', mm;
          if (/word\/document\.xml$/.test(name)) { ord = 0; txt = extract(xml, 'w:p', /<w:t[^>]*>[^<]*<\/w:t>/g); }
          else if ((mm = name.match(/ppt\/slides\/slide(\d+)\.xml$/))) { ord = 1000 + (+mm[1]); txt = extract(xml, 'a:p', /<a:t[^>]*>[^<]*<\/a:t>/g); }
          else if ((mm = name.match(/xl\/worksheets\/sheet(\d+)\.xml$/))) { ord = 2000 + (+mm[1]); txt = extract(xml, 'row', /<t[^>]*>[^<]*<\/t>/g); }
          if (txt) parts.push({ ord: ord, txt: txt });
        }
        pos = dstart + csize;
      }
      parts.sort(function (a, b) { return a.ord - b.ord; });
      return parts.map(function (x) { return x.txt; }).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    } catch (e) { return '（OOXML 文本抽取失败，请下载后用 Office 打开）'; }
  }

  /* 回复末尾大卡片（仿聊天软件文件卡片：图标 + 名称 + 类型·大小，点击即下载） */
  function bigCard(name) {
    var rec = get(name);
    if (!rec) return '';
    var e = extOf(name);
    var kindLabel = { docx: 'Word 文档', doc: 'Word 文档', xlsx: 'Excel 表格', xls: 'Excel 表格', pptx: 'PPT 演示', ppt: 'PPT 演示', text: '文本文件', image: '图片' }[e] || '文件';
    var FILE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
    return '<a class="aa-fcard" data-ws-dl="' + esc(name) + '" title="点击下载">' +
      '<span class="aa-fc-ico">' + FILE_ICON + '</span>' +
      '<span style="flex:1;min-width:0"><div class="aa-fc-name">' + esc(name) + '</div>' +
      '<div class="aa-fc-sub">' + esc(kindLabel) + ' · ' + fmtSize(rec.size) + '</div></span></a>';
  }

  /* ============ 对话内文件卡片（主脚本 renderToolRows 回调） ============ */
  function fileCard(name) {
    var rec = get(name);
    if (!rec) return '<div style="font-size:12px;color:#9ca3af">（工作区文件不存在或已删除）</div>';
    var dl = '<a href="javascript:void(0)" data-ws-dl="' + esc(name) + '" style="color:var(--aa-c1,#4f7cff);font-size:12px;text-decoration:none;font-weight:600;cursor:pointer">⬇ 下载 ' + esc(name) + '（' + fmtSize(rec.size) + '）</a>';
    if (rec.kind === 'image') {
      return '<div style="margin:6px 0 2px"><img src="' + rec.data + '" alt="' + esc(name) + '" style="max-width:100%;max-height:200px;object-fit:contain;border-radius:8px;border:1px solid rgba(0,0,0,.08);display:block;margin-bottom:5px">' + dl + '</div>';
    }
    return '<div style="margin:6px 0 2px;padding:8px 10px;border:1px solid rgba(0,0,0,.08);border-radius:8px;background:#f7f8fa">' +
      '<div style="font-size:13px;font-weight:600;color:#1f2937;margin-bottom:4px">' + esc(name) + '</div>' +
      '<div style="font-size:11px;color:#9ca3af;margin-bottom:5px">' + (rec.kind === 'office' ? 'Office 文档' : '文本文件') + ' · ' + fmtSize(rec.size) + ' · ' + fmtTime(rec.ts) + '</div>' + dl + '</div>';
  }

  /* 对话内卡片「下载」点击委托：卡片 HTML 由主脚本插入，这里全局接管 a[data-ws-dl] 的点击 */
  document.addEventListener('click', function (e) {
    var node = e.target, a = null;
    while (node && node !== document) { if (node.getAttribute && node.getAttribute('data-ws-dl')) { a = node; break; } node = node.parentNode; }
    if (!a) return;
    e.preventDefault(); e.stopPropagation();
    triggerDownload(a.getAttribute('data-ws-dl'));
  }, true);

  /* 跨页同步：其他页面/标签写入工作区时派发事件（抽屉内监听刷新列表） */
  try {
    if (typeof GM_addValueChangeListener === 'function') {
      GM_addValueChangeListener(NS + 'files', function () {
        try { document.dispatchEvent(new CustomEvent('aa-ws-updated')); } catch (e) {}
      });
    }
  } catch (e) {}

  /* ============ AI 工具定义与实现 ============ */
  function def(name, desc, params, required) {
    return { type: 'function', function: { name: name, description: desc, parameters: { type: 'object', properties: params || {}, required: required || [] } } };
  }
  function execWsWriteText(a) {
    var name = String(a.name || ''), modeAppend = !!a.append;
    var old = modeAppend ? ((get(name) && get(name).kind === 'text') ? get(name).data : '') : '';
    var data = old + String(a.content == null ? '' : a.content);
    if (!data.trim()) return { success: false, error: '写入内容为空' };
    if (data.length > MAX_TEXT) return { success: false, error: '文本超过 ' + fmtSize(MAX_TEXT) + ' 上限' };
    var r = put(name, { kind: 'text', mime: 'text/plain', size: data.length, data: data });
    return r.err ? { success: false, error: r.err } : { success: true, file: r.name, size: r.size, op: modeAppend ? '追加' : (old ? '覆盖（原内容已存在）' : '创建'), workspace: fmtSize(r.total) + ' / ' + fmtSize(MAX_TOTAL) };
  }
  function execWsReadText(a) {
    var rec = get(a.name);
    if (!rec) return { success: false, error: '文件不存在：' + a.name };
    if (rec.kind !== 'text') return { success: false, error: '不是文本文档（实际类型：' + rec.kind + '），Office 文档请用 ws_read_office，图片请用 ws_read_image' };
    return { success: true, file: rec.name, size: rec.size, content: rec.data };
  }
  function execWsList() {
    var map = loadAll();
    var files = Object.keys(map).map(function (k) {
      var r = map[k];
      return { name: r.name, kind: r.kind, size: r.size, time: fmtTime(r.ts) };
    }).sort(function (a, b) { return (b.time || '') < (a.time || '') ? 0 : 1; });
    return { success: true, count: files.length, usage: fmtSize(totalSize(map)) + ' / ' + fmtSize(MAX_TOTAL), files: files };
  }
  function execWsWriteOffice(a) {
    var name = String(a.name || '').trim();
    if (!name) return { success: false, error: '文件名不能为空' };
    var e = extOf(name);
    // 统一为真 OOXML 格式：doc→docx、xls→xlsx、ppt→pptx（Word/Excel/PowerPoint/WPS 原生打开）
    if (e === 'doc') { name = name.replace(/\.doc$/i, '.docx'); e = 'docx'; }
    if (e === 'xls') { name = name.replace(/\.xls$/i, '.xlsx'); e = 'xlsx'; }
    if (e === 'ppt') { name = name.replace(/\.ppt$/i, '.pptx'); e = 'pptx'; }
    if (!/^(docx|xlsx|pptx)$/.test(e)) { name += '.docx'; e = 'docx'; }
    var blocks = mdToBlocks(a.content);
    var bytes, kindLabel;
    if (e === 'docx') {
      bytes = buildDocx(blocks);
      kindLabel = 'Word(.docx)';
    } else if (e === 'xlsx') {
      bytes = buildXlsx(blocks);
      kindLabel = 'Excel(.xlsx)';
    } else {
      bytes = buildPptx(blocks, name.replace(/\.\w+$/, ''));
      kindLabel = 'PowerPoint(.pptx)';
    }
    var mime = mimeOf(name);
    var dataUrl = u8ToDataUrl(bytes, mime);
    var r = put(name, { kind: 'office', mime: mime, size: dataUrl.length, data: dataUrl, officeKind: e });
    if (r.err) return { success: false, error: r.err };
    return { success: true, file: r.name, size: bytes.length, op: '已生成 ' + kindLabel + ' 文档（' + pagesInfo(blocks, e) + '），可在工作区下载，也可在对话中展示给用户', workspace: fmtSize(r.total) + ' / ' + fmtSize(MAX_TOTAL) };
  }
  function pagesInfo(blocks, e) {
    if (e === 'pptx') { var n = 1; blocks.forEach(function (b) { if (b.t === 'h' && b.lv <= 2) n++; }); return '共 ' + n + ' 页'; }
    if (e === 'xlsx') { var r2 = 0; blocks.forEach(function (b) { r2 += (b.t === 'table' ? b.rows.length : 1); }); return '共 ' + r2 + ' 行'; }
    var ps = 0; blocks.forEach(function (b) { ps += (b.t === 'table' ? 1 : 1); });
    return '共 ' + ps + ' 段';
  }
  function execWsReadOffice(a) {
    var rec = get(a.name);
    if (!rec) return { success: false, error: '文件不存在：' + a.name };
    if (rec.kind !== 'office') return { success: false, error: '不是 Office 文档（实际类型：' + rec.kind + '）' };
    return { success: true, file: rec.name, officeKind: rec.officeKind, content: officeToText(rec) };
  }
  function execWsSaveImage() {
    if (!W.AIAssistant || typeof W.AIAssistant.captureScreenshot !== 'function') return Promise.resolve({ success: false, error: '主脚本不支持截图（需 AI 网页助手 Pro ≥ 2.6.1）' });
    return Promise.resolve().then(function () { return W.AIAssistant.captureScreenshot(); }).then(function (raw) {
      var j = (typeof raw === 'string') ? JSON.parse(raw) : raw;
      var img = j && j.images && j.images[0];
      if (!img) return { success: false, error: '截图生成失败' };
      var name = '截图_' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-') + '.png';
      var r = put(name, { kind: 'image', mime: 'image/png', size: img.length, data: img });
      if (r.err) return { success: false, error: r.err };
      return { success: true, file: r.name, size: r.size, note: '长截图已保存到工作区，可用 ws_read_image 查看、ws_show_file 展示给用户', workspace: fmtSize(r.total) + ' / ' + fmtSize(MAX_TOTAL) };
    }).catch(function (e) { return { success: false, error: '截图失败：' + (e && e.message || e) }; });
  }
  function execWsReadImage(a) {
    var rec = get(a.name);
    if (!rec) return { success: false, error: '文件不存在：' + a.name };
    if (rec.kind !== 'image') return { success: false, error: '不是图片文件（实际类型：' + rec.kind + '）' };
    // images 字段由主脚本自动拆出为多模态内容，AI 可直接查看图片
    return { success: true, file: rec.name, size: rec.size, images: [rec.data], note: '图片已附在本结果中，可直接观察图片内容' };
  }
  function execWsShowFile(a) {
    var rec = get(a.name);
    if (!rec) return { success: false, error: '文件不存在：' + a.name };
    return { success: true, wsFile: { name: rec.name, kind: rec.kind, size: rec.size }, note: '已在对话中展示文件卡片，用户可下载或查看' };
  }

  var WS_TOOLS = [
    { def: def('ws_write_text', '在工作区创建或写入文本文档（.txt/.md 等）。已存在同名文件时默认覆盖，append=true 则在末尾追加。',
      { name: { type: 'string', description: '文件名，如 notes.md' }, content: { type: 'string', description: '要写入的文本内容' }, append: { type: 'boolean', description: '是否追加到末尾，默认 false 覆盖' } }, ['name', 'content']),
      exec: execWsWriteText, meta: { label: '写文本', desc: '创建 / 覆盖 / 追加工作区文本文档' } },
    { def: def('ws_read_text', '读取工作区文本文档的完整内容。',
      { name: { type: 'string', description: '文件名' } }, ['name']),
      exec: execWsReadText, meta: { label: '读文本', desc: '读取工作区文本文档内容' } },
    { def: def('ws_list_files', '列出工作区中的全部文件（名称 / 类型 / 大小 / 时间）。',
      {}),
      exec: execWsList, meta: { label: '列文件', desc: '列出工作区全部文件' } },
    { def: def('ws_write_office', '在工作区创建真正的 Office 文档：Word(.docx)、Excel(.xlsx)、PowerPoint(.pptx)，原生 OOXML 格式，用户可直接下载用 Office/WPS 打开。docx 传 Markdown 或纯文本（支持 # 标题、- 列表、| 表格 |，会转成真正的标题样式与表格）；xlsx 传表格文本，每行一条记录，单元格用 Tab 或 | 分隔；pptx 传 Markdown，每个 ## 标题自动成为一页幻灯片（页内列表成为要点）。',
      { name: { type: 'string', description: '文件名（支持 .docx/.xlsx/.pptx，自动补后缀）' }, content: { type: 'string', description: '文档内容（Markdown 或表格文本）' } }, ['name', 'content']),
      exec: execWsWriteOffice, meta: { label: '写 Office', desc: '创建 Word(.docx) / Excel(.xlsx) / PPT(.pptx) 文档' } },
    { def: def('ws_read_office', '读取工作区 Office 文档（docx/xlsx/pptx/doc/xls）的纯文本内容。',
      { name: { type: 'string', description: '文件名' } }, ['name']),
      exec: execWsReadOffice, meta: { label: '读 Office', desc: '读取 docx / xlsx / pptx 文档文本内容' } },
    { def: def('ws_save_image', '把当前网页的长截图保存到工作区（图片文件），供后续读取、展示或下载。',
      {}),
      exec: execWsSaveImage, meta: { label: '存截图', desc: '长截图保存为工作区图片' } },
    { def: def('ws_read_image', '读取工作区图片并以多模态图片返回，可直接观察图片内容。',
      { name: { type: 'string', description: '文件名' } }, ['name']),
      exec: execWsReadImage, meta: { label: '读图片', desc: '读取工作区图片供 AI 查看' } },
    { def: def('ws_show_file', '在对话中把工作区文件展示给用户（渲染为可下载/预览的文件卡片）。',
      { name: { type: 'string', description: '文件名' } }, ['name']),
      exec: execWsShowFile, meta: { label: '展示文件', desc: '在对话中展示文件卡片给用户' } }
  ];

  /* ============ 对外桥（fileCard 由主脚本渲染文件卡片时回调） ============ */
  W.AIWorkspace = {
    list: function () { return execWsList(); },
    get: get,
    save: put,
    remove: remove,
    fileCard: fileCard,
    bigCard: bigCard
  };

  /* ============ 用户 UI：面板头部「工作区」按钮 + 文件管理抽屉 ============ */
  var FOLDER_SVG = '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  var ICON_WS_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var KIND_LABEL = { text: '文本', image: '图片', office: 'Office', binary: '文件' };

  function injectStyle() {
    var css = '' +
      '#aa-ws{position:absolute;inset:0;z-index:12;display:none;align-items:center;justify-content:center;padding:14px;}' +
      '#aa-ws.open{display:flex;}' +
      '#aa-ws .aa-ws-mask{position:absolute;inset:0;background:rgba(0,0,0,.36);}' +
      '#aa-ws .aa-ws-card{position:relative;width:340px;height:470px;max-width:calc(100% - 28px);max-height:88%;background:#fff;border-radius:20px;box-shadow:0 18px 56px rgba(15,23,42,.22);display:flex;flex-direction:column;overflow:hidden;}' +
      '@media (max-width:600px){#aa-ws{padding:0;align-items:flex-end;}#aa-ws .aa-ws-card{width:100%;max-width:none;height:78%;max-height:none;border-radius:20px 20px 0 0;}}' +
      '#aa-ws-head{display:flex;align-items:center;gap:8px;padding:14px 16px 10px;flex-shrink:0;}' +
      '#aa-ws-head b{font-size:15px;color:#0f1115;flex:1;font-weight:600;}' +
      '#aa-ws-usage{font-size:11px;color:#9ca3af;flex:none;}' +
      '#aa-ws-x{width:30px;height:30px;flex:none;border:0;border-radius:9px;background:#f1f3f5;color:#4b5563;display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
      '#aa-ws-x svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;}' +
      '#aa-ws-list{flex:1;overflow-y:auto;padding:0 16px 8px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;}' +
      '.aa-ws-row{display:flex;align-items:center;gap:8px;padding:11px 2px;border-bottom:1px solid rgba(0,0,0,.06);}' +
      '.aa-ws-row .aa-ws-ico{width:30px;height:30px;flex:none;border-radius:8px;background:rgba(var(--aa-c1-rgb,.2),.1);display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--aa-c1,#4f7cff);font-weight:700;}' +
      '.aa-ws-row .aa-ws-meta{flex:1;min-width:0;display:block;}' +
      '.aa-ws-row .aa-ws-name{display:block;font-size:13px;color:#0f1115;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '.aa-ws-row .aa-ws-sub{display:block;font-size:11px;color:#9ca3af;margin-top:2px;}' +
      '.aa-ws-row .aa-ws-act{flex:none;display:flex;gap:2px;white-space:nowrap;}' +
      '.aa-ws-row .aa-ws-act button{border:0;background:transparent;color:var(--aa-c1,#4f7cff);font-size:12px;padding:4px 6px;cursor:pointer;border-radius:6px;font-family:inherit;}' +
      '.aa-ws-row .aa-ws-act button.del{color:#adb2b8;}' +
      '.aa-ws-row .aa-ws-act button:active{background:rgba(0,0,0,.05);}' +
      '#aa-ws-empty{height:100%;display:flex;align-items:center;justify-content:center;text-align:center;font-size:13px;color:#9ca3af;}' +
      '#aa-ws-foot{padding:10px 16px 13px;border-top:1px solid rgba(0,0,0,.06);flex-shrink:0;display:flex;gap:8px;}' +
      '#aa-ws-foot button{flex:1;padding:9px;border-radius:14px;border:0;background:#f5f6f7;font-size:13px;cursor:pointer;color:#0f1115;font-family:inherit;}' +
      '#aa-ws-view{position:absolute;inset:0;background:#fff;display:none;flex-direction:column;}' +
      '#aa-ws-view.open{display:flex;}' +
      '#aa-ws-vhead{display:flex;align-items:center;gap:8px;padding:13px 16px;border-bottom:1px solid rgba(0,0,0,.06);flex-shrink:0;}' +
      '#aa-ws-vname{flex:1;min-width:0;font-size:14px;font-weight:600;color:#0f1115;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '#aa-ws-vdl{border:0;background:rgba(var(--aa-c1-rgb),.12);color:var(--aa-c1,#4f7cff);font-size:12px;padding:7px 11px;border-radius:14px;cursor:pointer;flex:none;font-family:inherit;}' +
      '#aa-ws-vback{width:30px;height:30px;flex:none;border:0;border-radius:9px;background:#f1f3f5;color:#4b5563;display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
      '#aa-ws-vback svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;}' +
      '#aa-ws-vbody{flex:1;overflow:auto;padding:12px 16px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;}' +
      '#aa-ws-vbody pre{white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.7;color:#0f1115;font-family:ui-monospace,Menlo,Consolas,monospace;}' +
      '#aa-ws-vbody img{max-width:100%;border-radius:8px;display:block;}' +
      '#aa-ws-vbody iframe{width:100%;height:100%;border:1px solid rgba(0,0,0,.08);border-radius:8px;background:#fff;}' +
      '#aa-ws-vbody .aa-ws-bin{font-size:13px;color:#6b7280;text-align:center;padding:40px 0;}';
    var st = document.createElement('style');
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  function injectUI() {
    var panel = document.getElementById('aa-panel');
    var head = document.getElementById('aa-head');
    if (!panel || !head || document.getElementById('aa-ws')) return;
    injectStyle();

    var btn = document.createElement('button');
    btn.className = 'aa-ib'; btn.id = 'aa-wsbtn'; btn.title = '工作区';
    btn.innerHTML = FOLDER_SVG;
    head.insertBefore(btn, head.lastElementChild); // 插到关闭键之前

    var root = document.createElement('div');
    root.id = 'aa-ws';
    root.innerHTML = '' +
      '<div class="aa-ws-mask" id="aa-ws-mask"></div>' +
      '<div class="aa-ws-card">' +
        '<div id="aa-ws-head"><b>工作区</b><span id="aa-ws-usage"></span><button id="aa-ws-x" title="关闭">' + ICON_WS_CLOSE + '</button></div>' +
        '<div id="aa-ws-list"></div>' +
        '<div id="aa-ws-foot"><button id="aa-ws-upload">上传文件</button></div>' +
        '<div id="aa-ws-view">' +
          '<div id="aa-ws-vhead"><button id="aa-ws-vback"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>' +
            '<span id="aa-ws-vname"></span><button id="aa-ws-vdl">下载</button></div>' +
          '<div id="aa-ws-vbody"></div>' +
        '</div>' +
      '</div>';
    panel.appendChild(root);

    var input = document.createElement('input');
    input.type = 'file'; input.multiple = true; input.style.display = 'none';
    panel.appendChild(input);

    var list = root.querySelector('#aa-ws-list');
    var usage = root.querySelector('#aa-ws-usage');
    var view = root.querySelector('#aa-ws-view');
    var vbody = root.querySelector('#aa-ws-vbody');
    var vname = root.querySelector('#aa-ws-vname');
    var curView = null;

    function kindIco(k) { return { text: '文', image: '图', office: '表', binary: '件' }[k] || '件'; }

    function renderList() {
      var map = loadAll();
      usage.textContent = fmtSize(totalSize(map)) + ' / ' + fmtSize(MAX_TOTAL);
      var names = Object.keys(map).sort(function (a, b) { return map[b].ts - map[a].ts; });
      if (!names.length) { list.innerHTML = '<div id="aa-ws-empty">暂无文件</div>'; return; }
      list.innerHTML = names.map(function (n) {
        var r = map[n];
        return '<div class="aa-ws-row" data-fn="' + esc(n) + '">' +
          '<span class="aa-ws-ico">' + kindIco(r.kind) + '</span>' +
          '<span class="aa-ws-meta"><span class="aa-ws-name">' + esc(n) + '</span>' +
          '<span class="aa-ws-sub">' + KIND_LABEL[r.kind] + ' · ' + fmtSize(r.size) + ' · ' + fmtTime(r.ts) + '</span></span>' +
          '<span class="aa-ws-act"><button data-act="view">查看</button><button data-act="dl">下载</button><button class="del" data-act="del">删除</button></span>' +
          '</div>';
      }).join('');
    }
    function openView(name) {
      var rec = get(name);
      if (!rec) { toast('文件不存在'); return; }
      curView = name;
      vname.textContent = name;
      if (rec.kind === 'image') vbody.innerHTML = '<img src="' + rec.data + '" alt="' + esc(name) + '">';
      else if (rec.kind === 'office' && String(rec.data).indexOf('data:') !== 0) vbody.innerHTML = '<iframe id="aa-ws-frame" title="office"></iframe>';
      else if (rec.kind === 'office') vbody.innerHTML = '<pre style="font-size:12px;line-height:1.7;white-space:pre-wrap">' + esc(ooxmlToText(rec.data) || '（空文档）') + '</pre>';
      else if (rec.kind === 'text') vbody.innerHTML = '<pre>' + esc(rec.data) + '</pre>';
      else vbody.innerHTML = '<div class="aa-ws-bin">二进制文件暂不支持预览<br>可直接下载查看</div>';
      view.classList.add('open');
      if (rec.kind === 'office' && String(rec.data).indexOf('data:') !== 0) {
        var fr = document.getElementById('aa-ws-frame');
        if (fr) fr.srcdoc = rec.data;
      }
    }
    btn.addEventListener('click', function (e) { e.stopPropagation(); renderList(); root.classList.add('open'); view.classList.remove('open'); });
    root.querySelector('#aa-ws-mask').addEventListener('click', function () { root.classList.remove('open'); });
    root.querySelector('#aa-ws-x').addEventListener('click', function () { root.classList.remove('open'); });
    root.querySelector('#aa-ws-vback').addEventListener('click', function () { view.classList.remove('open'); curView = null; });
    root.querySelector('#aa-ws-vdl').addEventListener('click', function () { if (curView) triggerDownload(curView); });
    document.addEventListener('aa-ws-updated', function () { renderList(); });
    root.querySelector('#aa-ws-upload').addEventListener('click', function () { input.click(); });
    list.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var row = e.target.closest('.aa-ws-row');
      var n = row ? row.getAttribute('data-fn') : '';
      var act = b.getAttribute('data-act');
      if (act === 'view') openView(n);
      else if (act === 'dl') triggerDownload(n);
      else if (act === 'del') { var r = remove(n); toast(r.err || ('已删除 ' + n)); renderList(); }
    });
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(this.files || []);
      this.value = '';
      if (!files.length) return;
      var ok = 0, fail = [];
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          return new Promise(function (resolve) {
            if (f.size > MAX_FILE) { fail.push(f.name + '（超大小上限）'); return resolve(); }
            var mime = f.type || mimeOf(f.name);
            var kind = kindOf(f.name, mime);
            var r = new FileReader();
            r.onerror = function () { fail.push(f.name + '（读取失败）'); resolve(); };
            r.onload = function () {
              var data = r.result;
              if (kind === 'image') { /* dataURL 原样 */ }
              else if (kind === 'text') {
                var t = String(data);
                if (/\u0000/.test(t.slice(0, 1000))) { kind = 'binary'; }
                else {
                  if (t.length > MAX_TEXT) { fail.push(f.name + '（文本超上限）'); return resolve(); }
                  data = t;
                }
              } else {
                // 二进制转 dataURL 存储
                var r2 = new FileReader();
                r2.onerror = function () { fail.push(f.name + '（读取失败）'); resolve(); };
                r2.onload = function () { data = r2.result; done(); };
                r2.readAsDataURL(f);
                function done() {
                  var rr = put(f.name, { kind: 'binary', mime: mime, size: f.size, data: data });
                  if (rr.err) fail.push(f.name + '（' + rr.err + '）'); else ok++;
                  resolve();
                }
                return;
              }
              var res = put(f.name, { kind: kind, mime: mime, size: (kind === 'image' ? data.length : data.length), data: data });
              if (res.err) fail.push(f.name + '（' + res.err + '）'); else ok++;
              resolve();
            };
            if (kind === 'image' || kind === 'binary') r.readAsDataURL(f); else r.readAsText(f);
          });
        });
      });
      chain.then(function () {
        renderList();
        if (ok) toast('已上传 ' + ok + ' 个文件' + (fail.length ? '；' + fail.join('、') : ''));
        else if (fail.length) toast(fail.join('、'));
      });
    });
  }

  /* ============ 与主脚本握手（加载顺序无关） ============ */
  var registered = false;
  function tryRegister() {
    if (registered) return true;
    var api = W.AIAssistant;
    if (api && typeof api.registerTool === 'function') {
      WS_TOOLS.forEach(function (t) { api.registerTool(t.def, t.exec, t.meta); });
      registered = true;
      try { injectUI(); } catch (e) { console.warn('[工作区] UI 注入失败', e); }
      console.log('[AI 工作区] 已向主脚本注册 ' + WS_TOOLS.length + ' 个工具');
      return true;
    }
    return false;
  }
  W.addEventListener('aa:ready', function () { tryRegister(); });
  var tries = 0;
  var iv = setInterval(function () {
    if (tryRegister() || ++tries > 120) clearInterval(iv); // 最长等 60s（主脚本未安装则放弃）
  }, 500);
  tryRegister();
})();
