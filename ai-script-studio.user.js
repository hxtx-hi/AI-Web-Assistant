// ==UserScript==
// @name         AI 网页助手 - AI 写脚本拓展
// @namespace    https://workbuddy.cn/ai-assistant-script-studio
// @version      1.1.0
// @description  附属脚本：为「AI 网页助手 Pro」增加脚本编写能力——AI 可读取当前网页 HTML 与 CSS、创建 / 编辑 / 删除 / 开关 / 执行 JS 脚本（在壳内运行并捕获日志与结果），也可把脚本下载为 .js 或生成带 UserScript 头的 .user.js 安装为独立脚本；用户可在面板「脚本」抽屉里管理、运行、导出脚本
// @author       WorkBuddy
// @match        http://*/*
// @match        https://*/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @grant        GM_openInTab
// @grant        GM_addStyle
// @grant        GM_notification
// @run-at       document-idle
// @noframes
// ==/UserScript==

/*
 * AI 写脚本拓展 v1.1.0（附属脚本，需配合 AI 网页助手 Pro ≥ 2.6.1）
 *
 * 通过主脚本开放的 window.AIAssistant.registerTool(def, exec, meta) 注入 10 个工具：
 *   sc_read_html / sc_read_css（读取当前网页 HTML 源码与 CSS 样式，便于写精准选择器与脚本）
 *   sc_create_script / sc_edit_script / sc_delete_script / sc_toggle_script /
 *   sc_run_script / sc_list_scripts / sc_read_script / sc_export_script
 *
 * 壳套运行：脚本在 currentFunction / AsyncFunction 构造的壳内执行，注入 GM_* / AIAssistant / AIWorkspace
 *   与捕获版 console，收集日志、返回值、错误与耗时；开启的脚本在页面加载时自动执行（每页一次）。
 * 导出：可下载纯 .js，或生成带完整 // ==UserScript== 头的 .user.js 安装为独立油猴脚本；
 *   若已安装「文件与工作区拓展」，导出会同时把文件存入工作区并在对话末尾渲染可下载文件卡片。
 *
 * 存储于 GM 命名空间 aiwebassist_sc_scripts（localStorage 同源镜像兜底），跨页同步。
 */
(function () {
  'use strict';

  var W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  var NS = 'aiwebassist_sc_';
  var MAX_CODE = 512 * 1024;      // 单脚本源码上限 512KB
  var MAX_TOTAL = 8 * 1024 * 1024; // 脚本库总上限 8MB
  var RUN_TIMEOUT = 10000;        // 异步脚本执行超时 10s

  /* ============ 存储层（GM 主存储 + localStorage 镜像兜底） ============ */
  function loadAll() {
    try {
      if (typeof GM_getValue === 'function') {
        var v = GM_getValue(NS + 'scripts', null);
        if (v != null) {
          var m = (typeof v === 'string') ? JSON.parse(v) : v;
          if (m && typeof m === 'object') return m;
        }
      }
    } catch (e) {}
    try { return JSON.parse(W.localStorage.getItem(NS + 'scripts') || '{}'); } catch (e) { return {}; }
  }
  function saveAll(map) {
    var s = JSON.stringify(map), ok = false;
    try { if (typeof GM_setValue === 'function') { GM_setValue(NS + 'scripts', s); ok = true; } } catch (e) {}
    try { W.localStorage.setItem(NS + 'scripts', s); } catch (e) {}
    try { W.dispatchEvent(new CustomEvent('aa-sc-updated')); } catch (e) {}
    return ok;
  }
  function totalSize(map) {
    var n = 0;
    for (var k in map) n += (map[k].code || '').length;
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
    if (!ts) return '—';
    var d = new Date(ts);
    function p(x) { return (x < 10 ? '0' : '') + x; }
    return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function toast(t) {
    if (W.AIAssistant && typeof W.AIAssistant.toast === 'function') W.AIAssistant.toast(t);
    else console.log('[AI 写脚本]', t);
  }
  function cleanName(name) {
    var n = String(name || '').trim().replace(/^\/+/, '').replace(/[\\/:*?"<>|]/g, '_');
    n = n.replace(/\s+/g, ' ');
    if (!n) return '';
    if (!/\.(user\.js|js)$/i.test(n)) n += '.js';
    if (n.length > 100) n = n.slice(0, 100);
    return n;
  }
  function keyOf(name) { return cleanName(name); }

  /* ============ 下载（Blob 优先 + GM_download 兜底） ============ */
  function downloadText(filename, text, mime) {
    mime = mime || 'text/javascript;charset=utf-8';
    try {
      var url = URL.createObjectURL(new Blob([text], { type: mime }));
      var a = document.createElement('a');
      a.href = url; a.download = filename; a.rel = 'noopener'; a.style.display = 'none';
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { a.remove(); URL.revokeObjectURL(url); } catch (e) {} }, 8000);
      return true;
    } catch (e1) {}
    try {
      if (typeof GM_download === 'function') {
        GM_download({ url: 'data:' + mime + ',' + encodeURIComponent(text), name: filename });
        return true;
      }
    } catch (e2) {}
    return false;
  }

  /* ============ 生成独立油猴脚本 ============ */
  function stripUserHeader(code) {
    return String(code || '').replace(/^\s*\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\s*/, '');
  }
  function buildUserScript(rec) {
    var title = cleanName(rec.name).replace(/\.user\.js$/i, '').replace(/\.js$/i, '') || 'AI 脚本';
    var match = String(rec.match || '*://*/*').trim() || '*://*/*';
    var grants = (Array.isArray(rec.grant) && rec.grant.length) ? rec.grant
      : ['GM_setValue', 'GM_getValue', 'GM_download', 'GM_xmlhttpRequest'];
    var desc = String(rec.desc || '由 AI 网页助手 · AI 写脚本拓展创建').replace(/\s*\n\s*/g, ' ');
    var lines = [
      '// ==UserScript==',
      '// @name         ' + title,
      '// @namespace    https://workbuddy.cn/ai-assistant-script-studio',
      '// @version      1.0.0',
      '// @description  ' + desc,
      '// @author       AI 网页助手'
    ];
    match.split(/\s+/).filter(Boolean).forEach(function (m) { lines.push('// @match        ' + m); });
    grants.forEach(function (g) { lines.push('// @grant        ' + g); });
    lines.push('// ==/UserScript==');
    return lines.join('\n') + '\n\n(function () {\n  \'use strict\';\n\n' +
      stripUserHeader(rec.code).replace(/\s+$/, '') + '\n\n})();\n';
  }

  /* ============ 壳套执行 ============ */
  var AsyncFunction = (function () {
    try { return Object.getPrototypeOf(async function () {}).constructor; } catch (e) { return null; }
  })();
  function runInShell(code, args) {
    var logs = [];
    function fmtArg(v) {
      if (typeof v === 'string') return v;
      try { return JSON.stringify(v); } catch (e) { return String(v); }
    }
    var capConsole = {
      log: function () { logs.push(Array.prototype.map.call(arguments, fmtArg).join(' ')); },
      info: function () { logs.push(Array.prototype.map.call(arguments, fmtArg).join(' ')); },
      warn: function () { logs.push('[warn] ' + Array.prototype.map.call(arguments, fmtArg).join(' ')); },
      error: function () { logs.push('[error] ' + Array.prototype.map.call(arguments, fmtArg).join(' ')); },
      debug: function () { logs.push(Array.prototype.map.call(arguments, fmtArg).join(' ')); }
    };
    var api = {
      toast: toast,
      args: args || {},
      list: function () { return execList(); },
      get: function (n) { return loadAll()[keyOf(n)] || null; },
      save: function (n, c, o) { return execCreate(Object.assign({ name: n, code: c }, o || {})); },
      remove: function (n) { return execDelete({ name: n }); },
      download: function (n, t) { return downloadText(n, t); },
      readHTML: function (selector, maxChars) { return execReadHtml({ selector: selector, maxChars: maxChars }); },
      readCSS: function (selector, maxChars) { return execReadCss({ selector: selector, maxChars: maxChars }); },
      cfg: (W.AIAssistant && W.AIAssistant.getState) ? W.AIAssistant.getState().config : {}
    };
    var paramNames = [
      'GM_setValue', 'GM_getValue', 'GM_deleteValue', 'GM_listValues',
      'GM_addValueChangeListener', 'GM_xmlhttpRequest', 'GM_download',
      'GM_openInTab', 'GM_addStyle', 'GM_notification',
      'AIAssistant', 'AIWorkspace', 'console', 'api', 'args'
    ];
    var paramVals = [
      typeof GM_setValue === 'function' ? GM_setValue : null,
      typeof GM_getValue === 'function' ? GM_getValue : null,
      typeof GM_deleteValue === 'function' ? GM_deleteValue : null,
      typeof GM_listValues === 'function' ? GM_listValues : null,
      typeof GM_addValueChangeListener === 'function' ? GM_addValueChangeListener : null,
      typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null,
      typeof GM_download === 'function' ? GM_download : null,
      typeof GM_openInTab === 'function' ? GM_openInTab : null,
      typeof GM_addStyle === 'function' ? GM_addStyle : null,
      typeof GM_notification === 'function' ? GM_notification : null,
      W.AIAssistant || null, W.AIWorkspace || null, capConsole, api, args || {}
    ];
    var body = stripUserHeader(code);
    var Ctor = AsyncFunction || Function;
    var fullArgs = paramNames.concat(['"use strict";\n' + body]);
    var fn;
    if (typeof Reflect !== 'undefined' && typeof Reflect.construct === 'function') {
      fn = Reflect.construct(Ctor, fullArgs);
    } else {
      var Bound = Function.prototype.bind.apply(Ctor, [null].concat(fullArgs));
      fn = new Bound();
    }
    var t0 = Date.now();
    var p = Promise.resolve().then(function () { return fn.apply(null, paramVals); });
    return Promise.race([
      p,
      new Promise(function (_, rej) {
        setTimeout(function () { rej(new Error('脚本执行超时（>' + RUN_TIMEOUT + 'ms，可能存在未结束的异步操作）')); }, RUN_TIMEOUT);
      })
    ]).then(function (result) {
      return { success: true, result: result === undefined ? null : (typeof result === 'string' ? result : safeJson(result)), logs: logs, duration: Date.now() - t0 };
    }).catch(function (e) {
      return { success: false, error: String(e && e.message || e), logs: logs, duration: Date.now() - t0 };
    });
  }
  function safeJson(v) {
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }

  /* ============ AI 工具实现 ============ */
  function def(name, desc, params, required) {
    return { type: 'function', function: { name: name, description: desc, parameters: { type: 'object', properties: params || {}, required: required || [] } } };
  }
  function execCreate(a) {
    var name = cleanName(a.name);
    if (!name) return { success: false, error: '脚本名不能为空' };
    var code = String(a.code == null ? '' : a.code);
    if (!code.trim()) return { success: false, error: '脚本代码不能为空' };
    if (code.length > MAX_CODE) return { success: false, error: '脚本超过单脚本上限 ' + fmtSize(MAX_CODE) };
    var map = loadAll(), prev = map[name];
    var budget = MAX_TOTAL - totalSize(map) + (prev ? (prev.code || '').length : 0);
    if (code.length > budget) return { success: false, error: '脚本库空间不足（已用 ' + fmtSize(totalSize(map)) + ' / ' + fmtSize(MAX_TOTAL) + '）' };
    var now = Date.now();
    map[name] = {
      name: name, code: code,
      desc: String(a.desc || (prev && prev.desc) || ''),
      match: String(a.match || (prev && prev.match) || '*://*/*'),
      grant: Array.isArray(a.grant) ? a.grant : (prev && prev.grant) || [],
      enabled: a.enabled === undefined ? (prev ? !!prev.enabled : false) : !!a.enabled,
      createdAt: (prev && prev.createdAt) || now, updatedAt: now, lastRun: prev && prev.lastRun || null
    };
    if (!saveAll(map)) return { success: false, error: '存储写入失败（可能超出脚本管理器配额）' };
    return { success: true, op: prev ? '覆盖' : '创建', name: name, size: code.length, enabled: map[name].enabled, total: fmtSize(totalSize(map)) + ' / ' + fmtSize(MAX_TOTAL) };
  }
  function execEdit(a) {
    var name = keyOf(a.name);
    var map = loadAll(), rec = map[name];
    if (!rec) return { success: false, error: '脚本不存在：' + a.name + '（可先用 sc_list_scripts 查看已有脚本）' };
    if (a.code !== undefined) {
      var code = String(a.code);
      if (!code.trim()) return { success: false, error: '脚本代码不能为空' };
      if (code.length > MAX_CODE) return { success: false, error: '脚本超过单脚本上限 ' + fmtSize(MAX_CODE) };
      var budget = MAX_TOTAL - totalSize(map) + (rec.code || '').length;
      if (code.length > budget) return { success: false, error: '脚本库空间不足' };
      rec.code = code;
    }
    if (a.desc !== undefined) rec.desc = String(a.desc);
    if (a.match !== undefined) rec.match = String(a.match);
    if (a.grant !== undefined) rec.grant = Array.isArray(a.grant) ? a.grant : [];
    if (a.enabled !== undefined) rec.enabled = !!a.enabled;
    if (a.newName !== undefined) {
      var nn = cleanName(a.newName);
      if (!nn) return { success: false, error: '新脚本名不能为空' };
      if (nn !== name && map[nn]) return { success: false, error: '已存在同名脚本：' + nn };
      delete map[name]; rec.name = nn; name = nn;
    }
    rec.updatedAt = Date.now();
    map[name] = rec;
    if (!saveAll(map)) return { success: false, error: '存储写入失败' };
    renderIfOpen();
    return { success: true, name: name, size: (rec.code || '').length, enabled: rec.enabled };
  }
  function execDelete(a) {
    var name = keyOf(a.name), map = loadAll();
    if (!map[name]) return { success: false, error: '脚本不存在：' + a.name };
    delete map[name];
    saveAll(map);
    renderIfOpen();
    return { success: true, deleted: name };
  }
  function execToggle(a) {
    var name = keyOf(a.name), map = loadAll(), rec = map[name];
    if (!rec) return { success: false, error: '脚本不存在：' + a.name };
    rec.enabled = a.enabled === undefined ? !rec.enabled : !!a.enabled;
    rec.updatedAt = Date.now();
    saveAll(map);
    renderIfOpen();
    return { success: true, name: name, enabled: rec.enabled, note: rec.enabled ? '已开启：页面加载时自动执行，也可手动执行' : '已关闭：不再自动执行' };
  }
  function execList() {
    var map = loadAll(), rows = Object.keys(map).map(function (k) {
      var r = map[k];
      return { name: r.name, enabled: !!r.enabled, size: (r.code || '').length, desc: r.desc || '', match: r.match || '', updatedAt: r.updatedAt, lastRun: r.lastRun || null };
    });
    return { success: true, count: rows.length, total: fmtSize(totalSize(map)) + ' / ' + fmtSize(MAX_TOTAL), scripts: rows };
  }
  function execRead(a) {
    var name = keyOf(a.name), rec = loadAll()[name];
    if (!rec) return { success: false, error: '脚本不存在：' + a.name };
    return { success: true, name: rec.name, code: rec.code, enabled: !!rec.enabled, desc: rec.desc || '', match: rec.match || '' };
  }
  function execRun(a) {
    var name = keyOf(a.name), map = loadAll(), rec = map[name];
    if (!rec) return Promise.resolve({ success: false, error: '脚本不存在：' + a.name });
    if (!rec.enabled) return Promise.resolve({ success: false, error: '脚本已关闭，请先开启（sc_toggle_script）再执行' });
    return runInShell(rec.code, a.args).then(function (out) {
      rec.lastRun = { ok: out.success, at: Date.now(), duration: out.duration, error: out.error || null };
      map[name] = rec; saveAll(map); renderIfOpen();
      return { success: out.success, name: name, result: out.result, logs: out.logs, error: out.error, duration: out.duration + 'ms' };
    });
  }
  function execExport(a) {
    var name = keyOf(a.name), rec = loadAll()[name];
    if (!rec) return { success: false, error: '脚本不存在：' + a.name };
    var asUserScript = !!a.asUserScript;
    var fileName = cleanName(rec.name).replace(/\.user\.js$/i, '').replace(/\.js$/i, '') + (asUserScript ? '.user.js' : '.js');
    var content = asUserScript ? buildUserScript(rec) : stripUserHeader(rec.code).replace(/^\s+|\s+$/g, '') + '\n';
    var downloaded = downloadText(fileName, content);
    // 若已安装工作区拓展，同时存入工作区让主脚本渲染可下载文件大卡片
    var wsInfo = null;
    if (W.AIWorkspace && typeof W.AIWorkspace.save === 'function') {
      var r = W.AIWorkspace.save(fileName, { kind: 'text', mime: 'text/javascript', size: content.length, data: content });
      if (r && !r.err) wsInfo = { name: fileName, kind: 'text', size: r.size };
    }
    return {
      success: true,
      action: asUserScript ? '下载为独立油猴脚本（.user.js）' : '下载为 JS 文件',
      file: fileName,
      downloaded: downloaded,
      wsFile: wsInfo,
      note: asUserScript
        ? '已生成带 // ==UserScript== 头的独立脚本，下载后在 Via / 脚本管理器中打开该 .user.js 即可安装为独立脚本'
        : '已触发下载 ' + fileName
    };
  }

  /* ============ 读取当前网页 HTML / CSS（辅助写脚本） ============ */
  var DEFAULT_CSS_PROPS = [
    'display', 'position', 'top', 'right', 'bottom', 'left', 'width', 'height',
    'min-width', 'max-width', 'min-height', 'max-height',
    'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'color', 'background-color', 'background', 'border', 'border-radius', 'box-shadow',
    'font-family', 'font-size', 'font-weight', 'line-height', 'text-align',
    'z-index', 'opacity', 'visibility', 'overflow', 'overflow-x', 'overflow-y',
    'flex', 'flex-direction', 'align-items', 'justify-content', 'gap',
    'grid-template-columns', 'transform', 'cursor', 'pointer-events', 'white-space'
  ];
  function clampChars(v, def) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) n = def;
    return Math.min(Math.round(n), 60000);
  }
  function safeIdent(s) {
    try { if (typeof CSS !== 'undefined' && CSS.escape) return CSS.escape(s); } catch (e) {}
    return String(s || '').replace(/[^a-zA-Z0-9_\-\u00a0-\uffff]/g, function (m) { return '\\' + m; });
  }
  function selectorOf(el) {
    if (!el || el.nodeType !== 1) return '';
    var parts = [], cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
      var seg = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift(seg + '#' + safeIdent(cur.id));
        break;
      }
      var cls = (typeof cur.className === 'string' ? cur.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
      cls.forEach(function (c) { seg += '.' + safeIdent(c); });
      var parent = cur.parentElement;
      if (parent) {
        var sibs = Array.prototype.filter.call(parent.children, function (s) { return s.tagName === cur.tagName; });
        if (sibs.length > 1) seg += ':nth-of-type(' + (sibs.indexOf(cur) + 1) + ')';
      }
      parts.unshift(seg);
      if (parts.length >= 4) break;
      cur = parent;
    }
    return parts.join(' > ') || cur.tagName.toLowerCase();
  }
  function elLabel(el) {
    var s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    var cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 3);
    if (cls.length) s += '.' + cls.join('.');
    var attrs = [];
    for (var i = 0; i < el.attributes.length; i++) {
      var at = el.attributes[i];
      if (/^data-/i.test(at.name) || at.name === 'role' || at.name === 'type' || at.name === 'name') {
        attrs.push(at.name + '=' + at.value.slice(0, 60));
      }
    }
    return s + (attrs.length ? ' [' + attrs.slice(0, 4).join(' ') + ']' : '');
  }
  function outlineOf(node, maxDepth, maxNodes) {
    var lines = [], count = 0;
    function walk(el, depth) {
      if (count >= maxNodes || depth > maxDepth) return;
      count++;
      lines.push(new Array(depth + 1).join('  ') + elLabel(el));
      if (/^(SCRIPT|STYLE|SVG|NOSCRIPT|CANVAS|IFRAME)$/.test(el.tagName)) return;
      var text = '';
      for (var i = 0; i < el.childNodes.length; i++) {
        var ch = el.childNodes[i];
        if (ch.nodeType === 1) {
          if (ch.id === 'aa-wrap') continue;
          walk(ch, depth + 1);
        } else if (ch.nodeType === 3 && !text) {
          var t = ch.nodeValue.replace(/\s+/g, ' ').trim();
          if (t) text = t.slice(0, 60);
        }
      }
      if (text) lines.push(new Array(depth + 2).join('  ') + '"' + text + (text.length >= 60 ? '…' : '') + '"');
    }
    walk(node, 0);
    return lines.join('\n');
  }
  function cleanHtmlClone(node) {
    var clone = node.cloneNode(true);
    if (clone.nodeType === 1 && clone.id === 'aa-wrap') return null;
    try {
      var wraps = clone.querySelectorAll ? clone.querySelectorAll('#aa-wrap') : [];
      for (var i = wraps.length - 1; i >= 0; i--) wraps[i].remove();
    } catch (e) {}
    return clone;
  }
  function truncateText(text, maxChars) {
    if (text.length <= maxChars) return { text: text, truncated: false, totalChars: text.length };
    return {
      text: text.slice(0, maxChars) + '\n... [已截断，完整长度 ' + text.length + ' 字符；可用 selector / maxChars 精确读取]',
      truncated: true, totalChars: text.length
    };
  }
  function execReadHtml(a) {
    a = a || {};
    var sel = String(a.selector || '').trim();
    var mode = String(a.mode || 'outer').toLowerCase();
    if (['outer', 'inner', 'outline'].indexOf(mode) < 0) mode = 'outer';
    var maxChars = clampChars(a.maxChars, 12000);
    var index = Math.max(0, Number(a.index) || 0);
    var includeHead = !!a.includeHead;
    var out = { success: true, url: location.href, title: document.title, mode: mode };
    try {
      var nodes, scope;
      if (sel) {
        try { nodes = document.querySelectorAll(sel); }
        catch (e) { return { success: false, error: 'CSS 选择器无效：' + sel + '（' + e.message + '）' }; }
        if (!nodes.length) return { success: false, error: '选择器未匹配到元素：' + sel, url: location.href };
        out.selector = sel;
        out.total = nodes.length;
        out.index = index;
        scope = nodes[Math.min(index, nodes.length - 1)];
        out.selectorHint = selectorOf(scope);
      } else {
        scope = document.body || document.documentElement;
        out.total = 1;
        out.selectorHint = 'body';
      }
      var clone = cleanHtmlClone(scope);
      if (!clone) return { success: false, error: '所选节点为 AI 助手自身 UI，无网页内容可读' };
      if (mode === 'outline') {
        var ol = truncateText(outlineOf(clone, 7, 260), maxChars);
        out.outline = ol.text; out.truncated = ol.truncated; out.totalChars = ol.totalChars;
      } else {
        var html = mode === 'inner' && clone.nodeType === 1 ? clone.innerHTML : clone.outerHTML;
        var tr = truncateText(html || '', maxChars);
        out.html = tr.text; out.truncated = tr.truncated; out.totalChars = tr.totalChars;
      }
      if (includeHead && !sel) {
        var head = document.head;
        var headBudget = Math.min(4000, Math.max(500, maxChars - Math.min(out.totalChars, maxChars)));
        out.head = head ? truncateText(head.outerHTML, headBudget).text : '';
      }
      out.note = '这是 DOM 源码（含 id/class/data-* 与内联结构），可用于写精准 CSS 选择器；若只需正文文字请用 read_page';
      return out;
    } catch (e) {
      return { success: false, error: '读取 HTML 失败：' + String(e && e.message || e) };
    }
  }
  function collectRules(sheet, out, prefix) {
    var rules;
    try { rules = sheet.cssRules || sheet.rules; } catch (e) { out.blocked++; return; }
    if (!rules) return;
    for (var i = 0; i < rules.length && out.list.length < out.limit; i++) {
      var r = rules[i];
      var txt = r.cssText || '';
      if (!txt) continue;
      var type = r.type;
      // 1=STYLE_RULE, 4=MEDIA_RULE, 12=SUPPORTS_RULE, 5=FONT_FACE_RULE, 3=IMPORT_RULE
      if (type === 4 || type === 12) {
        var inner = { list: out.list, blocked: out.blocked, limit: out.limit };
        var at = type === 4 ? '@media ' : '@supports ';
        var cond = r.conditionText || (r.media && r.media.mediaText) || '';
        try { collectRules(r, inner, prefix + at + cond + ' { '); }
        catch (e) { out.blocked++; }
        out.blocked = inner.blocked;
        continue;
      }
      if (type === 7) continue; // KEYFRAMES_RULE：跳过动画帧，避免噪声
      if (prefix) txt = prefix + txt + ' }';
      if (/^\s*#aa-wrap\b/.test(txt) || /#aa-sc\b/.test(txt)) continue; // 排除 AI 助手自身样式
      out.list.push(txt.slice(0, 1200));
    }
  }
  function execReadCss(a) {
    a = a || {};
    var sel = String(a.selector || '').trim();
    var mode = String(a.mode || 'both').toLowerCase();
    if (['computed', 'rules', 'both'].indexOf(mode) < 0) mode = 'both';
    var maxChars = clampChars(a.maxChars, 12000);
    var maxRules = Math.min(Math.max(1, Number(a.maxRules) || 60), 200);
    var index = Math.max(0, Number(a.index) || 0);
    var limit = Math.min(Math.max(1, Number(a.limit) || 1), 10);
    var props = Array.isArray(a.properties) && a.properties.length
      ? a.properties.map(function (p) { return String(p).trim(); }).filter(Boolean)
      : DEFAULT_CSS_PROPS;
    var out = { success: true, url: location.href, title: document.title, mode: mode };
    try {
      var nodes = null;
      if (sel) {
        try { nodes = document.querySelectorAll(sel); }
        catch (e) { return { success: false, error: 'CSS 选择器无效：' + sel + '（' + e.message + '）' }; }
        out.selector = sel;
        out.total = nodes.length;
        if (!nodes.length) return { success: false, error: '选择器未匹配到元素：' + sel, url: location.href };
      }
      if (mode === 'computed' || mode === 'both') {
        var computed = [];
        if (nodes) {
          for (var i = index; i < nodes.length && computed.length < limit; i++) {
            var el = nodes[i];
            var cs = window.getComputedStyle ? getComputedStyle(el) : null;
            var styles = {};
            if (cs) {
              props.forEach(function (p) {
                var v = cs.getPropertyValue(p);
                if (v !== '' && v != null) styles[p] = String(v).trim();
              });
            }
            computed.push({
              index: i, selectorHint: selectorOf(el), label: elLabel(el),
              inlineStyle: el.getAttribute('style') || '',
              rect: { w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) },
              styles: styles
            });
          }
        } else {
          var csBody = window.getComputedStyle ? getComputedStyle(document.body || document.documentElement) : null;
          var bodyStyles = {};
          if (csBody) props.forEach(function (p) {
            var v = csBody.getPropertyValue(p);
            if (v !== '' && v != null) bodyStyles[p] = String(v).trim();
          });
          computed.push({ label: 'body', selectorHint: 'body', styles: bodyStyles });
        }
        out.computed = computed;
      }
      if (mode === 'rules' || mode === 'both') {
        var acc = { list: [], blocked: 0, limit: maxRules };
        var sheets = document.styleSheets || [];
        // 先收集同源样式表，跨域样式表会抛 SecurityError，统计后提示
        for (var si = 0; si < sheets.length; si++) {
          var sh = sheets[si];
          var ownerTxt = '';
          try { ownerTxt = (sh.ownerNode && sh.ownerNode.textContent) || ''; } catch (e) {}
          // 排除 AI 助手 / 脚本拓展自身注入的样式表，避免淹没网页样式
          if (/#aa-wrap\s*\{/.test(ownerTxt) || /#aa-sc\s*\{/.test(ownerTxt)) continue;
          collectRules(sh, acc, '');
          if (acc.list.length >= maxRules) break;
        }
        out.rules = acc.list;
        out.sheetCount = sheets.length;
        if (acc.blocked) out.note = acc.blocked + ' 条跨域样式表规则不可读（浏览器同源限制）';
      }
      var serialized = JSON.stringify(out, null, 2);
      if (serialized.length > maxChars && out.rules && out.rules.length > 1) {
        var keep = Math.max(0, Math.floor(out.rules.length * (maxChars / serialized.length)));
        out.rules = out.rules.slice(0, keep);
        out.rulesTruncated = true;
        serialized = JSON.stringify(out, null, 2);
      }
      if (serialized.length > maxChars) {
        return {
          success: true, url: location.href, title: document.title,
          truncated: true, totalChars: serialized.length,
          content: truncateText(serialized, Math.max(200, maxChars - 260)).text,
          hint: '结果过长已截断，可用 properties / maxRules / selector / maxChars 缩小范围'
        };
      }
      out.truncated = !!out.rulesTruncated;
      out.totalChars = serialized.length;
      if (out.truncated) out.hint = '规则已按长度裁剪，可用 maxRules / selector 缩小范围';
      return out;
    } catch (e) {
      return { success: false, error: '读取 CSS 失败：' + String(e && e.message || e) };
    }
  }

  var SC_TOOLS = [
    { def: def('sc_read_html', '读取当前网页的 HTML 源码与 DOM 结构（含 id / class / data-* 属性、内联结构），用于编写精准的 CSS 选择器与油猴脚本。与 read_page（读正文文字）不同，本工具返回真实 DOM 源码；默认排除 AI 助手自身面板。页面很大时建议先用 mode=outline 看结构，再用 selector 精确读取局部。',
      { selector: { type: 'string', description: 'CSS 选择器，如 #app、.list > li、[data-id]；不填则读取整个 body' },
        mode: { type: 'string', description: 'outer=含标签自身的完整 HTML（默认）；inner=仅子元素 HTML；outline=DOM 结构大纲（标签/属性/文本摘要，适合大页面）' },
        index: { type: 'number', description: '选择器匹配多个元素时的序号，默认 0' },
        maxChars: { type: 'number', description: '最多返回字符数，默认 12000，上限 60000' },
        includeHead: { type: 'boolean', description: '不传 selector 时是否附带 <head> 源码（title/meta/link），默认 false' } }, []),
      exec: execReadHtml, meta: { label: '读网页HTML', desc: '读取当前网页 DOM 源码与结构，辅助写 CSS 选择器' } },
    { def: def('sc_read_css', '读取当前网页的 CSS 样式：给定 selector 时返回匹配元素的计算样式（实际生效的布局/字体/颜色/定位等）、精准选择器建议、行内 style 与尺寸；同时可枚举同源样式表规则。用于编写与页面样式匹配的油猴脚本（如注入样式、定位浮动元素）。跨域样式表受浏览器同源限制无法读取。',
      { selector: { type: 'string', description: 'CSS 选择器；不填则返回 body 计算样式与样式表规则概览' },
        mode: { type: 'string', description: 'computed=计算样式；rules=样式表规则；both=两者都返回（默认）' },
        properties: { type: 'array', items: { type: 'string' }, description: '只返回指定的计算样式属性名数组，如 ["display","z-index","padding"]；不填则返回约 45 个常用属性' },
        index: { type: 'number', description: '选择器匹配多个元素时的起始序号，默认 0' },
        limit: { type: 'number', description: '最多返回几个元素的计算样式，默认 1，上限 10' },
        maxRules: { type: 'number', description: '最多返回多少条样式表规则，默认 60，上限 200' },
        maxChars: { type: 'number', description: '最多返回字符数，默认 12000，上限 60000' } }, []),
      exec: execReadCss, meta: { label: '读网页CSS', desc: '读取元素计算样式与样式表规则，辅助写样式脚本' } },
    { def: def('sc_create_script', '创建一段 JavaScript 脚本并存入脚本库。代码在当前页面油猴脚本的壳内运行，可用 GM_*、AIAssistant、AIWorkspace 等 API；设置 enabled=true 可让脚本在页面加载时自动执行。也可在代码里写 // ==UserScript== 头，导出独立脚本时会自动保留元数据。',
      { name: { type: 'string', description: '脚本名，如 auto_scroll.js（自动补 .js）' }, code: { type: 'string', description: 'JavaScript 源码' },
        desc: { type: 'string', description: '脚本说明（可选）' }, match: { type: 'string', description: '独立脚本的 @match 网址匹配，默认 *://*/*（可选）' },
        grant: { type: 'array', items: { type: 'string' }, description: '独立脚本的 @grant 权限列表（可选）' },
        enabled: { type: 'boolean', description: '是否开启（开启后页面加载自动执行），默认 false' } }, ['name', 'code']),
      exec: execCreate, meta: { label: '创建脚本', desc: '新建 JS 脚本存入脚本库' } },
    { def: def('sc_edit_script', '修改已有脚本的源码、说明、网址匹配或开启状态；newName 可重命名。编辑前可用 sc_read_script 读取当前源码。',
      { name: { type: 'string', description: '脚本名' }, code: { type: 'string', description: '新的 JavaScript 源码（不传则保持不变）' },
        desc: { type: 'string', description: '新说明' }, match: { type: 'string', description: '新 @match' },
        grant: { type: 'array', items: { type: 'string' }, description: '新 @grant 列表' },
        enabled: { type: 'boolean', description: '新开启状态' }, newName: { type: 'string', description: '重命名（可选）' } }, ['name']),
      exec: execEdit, meta: { label: '编辑脚本', desc: '修改脚本源码与属性' } },
    { def: def('sc_delete_script', '从脚本库删除指定脚本。',
      { name: { type: 'string', description: '脚本名' } }, ['name']),
      exec: execDelete, meta: { label: '删除脚本', desc: '删除脚本库中的脚本' } },
    { def: def('sc_toggle_script', '开启或关闭脚本。开启后页面加载时自动壳套执行，也允许手动执行；关闭则两者都禁止。',
      { name: { type: 'string', description: '脚本名' }, enabled: { type: 'boolean', description: 'true 开启 / false 关闭（不传则取反）' } }, ['name']),
      exec: execToggle, meta: { label: '开关脚本', desc: '开启 / 关闭脚本自动执行' } },
    { def: def('sc_run_script', '在脚本壳内执行指定脚本，捕获 console 日志、返回值、错误与耗时。脚本需先开启。args 会作为全局变量 args 注入。',
      { name: { type: 'string', description: '脚本名' }, args: { type: 'object', description: '传给脚本的参数（可选，脚本内通过 args 访问）' } }, ['name']),
      exec: execRun, meta: { label: '执行脚本', desc: '壳套运行脚本并返回日志与结果' } },
    { def: def('sc_list_scripts', '列出脚本库中的全部脚本（名称 / 开启状态 / 大小 / 更新时间 / 最近执行）。',
      {}),
      exec: execList, meta: { label: '列脚本', desc: '列出全部脚本及状态' } },
    { def: def('sc_read_script', '读取指定脚本的完整源码与属性，便于编辑前查看。',
      { name: { type: 'string', description: '脚本名' } }, ['name']),
      exec: execRead, meta: { label: '读脚本', desc: '读取脚本源码' } },
    { def: def('sc_export_script', '把脚本交付给用户：asUserScript=false 下载为纯 .js 文件；asUserScript=true 生成带完整 // ==UserScript== 头的 .user.js，可在 Via / 脚本管理器中安装为独立脚本。若已装工作区拓展，会同时在对话末尾显示可下载文件卡片。',
      { name: { type: 'string', description: '脚本名' }, asUserScript: { type: 'boolean', description: 'true 生成可安装的独立脚本 .user.js，false 下载普通 .js' } }, ['name']),
      exec: execExport, meta: { label: '导出脚本', desc: '下载 .js 或安装为独立 .user.js' } }
  ];

  /* ============ 对外桥 ============ */
  W.AIScripts = {
    list: execList, get: function (n) { return loadAll()[keyOf(n)] || null; },
    create: execCreate, edit: execEdit, remove: execDelete, toggle: execToggle,
    run: execRun, read: execRead, export: execExport,
    readHTML: execReadHtml, readCSS: execReadCss,
    buildUserScript: function (n) { var r = loadAll()[keyOf(n)]; return r ? buildUserScript(r) : null; }
  };

  /* ============ 用户 UI：头部「脚本」按钮 + 管理抽屉 ============ */
  var ICON_CODE = '<svg viewBox="0 0 24 24"><path d="M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICON_BACK = '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>';

  function injectStyle() {
    if (document.getElementById('aa-sc-style')) return;
    var css = '' +
      '#aa-sc{position:absolute;inset:0;z-index:12;display:none;align-items:center;justify-content:center;padding:14px;}' +
      '#aa-sc.open{display:flex;}' +
      '#aa-sc .aa-sc-mask{position:absolute;inset:0;background:rgba(0,0,0,.36);}' +
      '#aa-sc .aa-sc-card{position:relative;width:340px;height:470px;max-width:calc(100% - 28px);max-height:88%;background:#fff;border-radius:20px;box-shadow:0 18px 56px rgba(15,23,42,.22);display:flex;flex-direction:column;overflow:hidden;}' +
      '@media (max-width:600px){#aa-sc{padding:0;align-items:flex-end;}#aa-sc .aa-sc-card{width:100%;max-width:none;height:78%;max-height:none;border-radius:20px 20px 0 0;}}' +
      '#aa-sc-head{display:flex;align-items:center;gap:8px;padding:14px 16px 10px;flex-shrink:0;}' +
      '#aa-sc-head b{font-size:15px;color:#0f1115;flex:1;font-weight:600;}' +
      '#aa-sc-usage{font-size:11px;color:#9ca3af;flex:none;}' +
      '#aa-sc-x{width:30px;height:30px;flex:none;border:0;border-radius:9px;background:#f1f3f5;color:#4b5563;display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
      '#aa-sc-x svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;}' +
      '#aa-sc-list{flex:1;overflow-y:auto;padding:0 16px 8px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;}' +
      '.aa-sc-row{display:flex;align-items:center;gap:8px;padding:11px 2px;border-bottom:1px solid rgba(0,0,0,.06);}' +
      '.aa-sc-row .aa-sc-ico{width:30px;height:30px;flex:none;border-radius:8px;background:rgba(var(--aa-c1-rgb,.2),.1);display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--aa-c1,#4f7cff);font-weight:700;}' +
      '.aa-sc-row .aa-sc-meta{flex:1;min-width:0;display:block;}' +
      '.aa-sc-row .aa-sc-name{display:block;font-size:13px;color:#0f1115;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '.aa-sc-row .aa-sc-sub{display:block;font-size:11px;color:#9ca3af;margin-top:2px;}' +
      '.aa-sc-row .aa-sc-act{flex:none;display:flex;gap:2px;white-space:nowrap;}' +
      '.aa-sc-row .aa-sc-act button{border:0;background:transparent;color:var(--aa-c1,#4f7cff);font-size:12px;padding:4px 6px;cursor:pointer;border-radius:6px;font-family:inherit;}' +
      '.aa-sc-row .aa-sc-act button.del{color:#adb2b8;}' +
      '.aa-sc-row .aa-sc-act button:active{background:rgba(0,0,0,.05);}' +
      '.aa-sc-sw{width:34px;height:20px;flex:none;border:0;border-radius:10px;background:#e2e8f0;position:relative;cursor:pointer;padding:0;transition:background .2s;}' +
      '.aa-sc-sw.on{background:var(--aa-c1,#4f7cff);}' +
      '.aa-sc-sw i{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s;box-shadow:0 1px 3px rgba(0,0,0,.15);}' +
      '.aa-sc-sw.on i{transform:translateX(14px);}' +
      '#aa-sc-empty{height:100%;display:flex;align-items:center;justify-content:center;text-align:center;font-size:13px;color:#9ca3af;}' +
      '#aa-sc-foot{padding:10px 16px 13px;border-top:1px solid rgba(0,0,0,.06);flex-shrink:0;display:flex;gap:8px;}' +
      '#aa-sc-foot button{flex:1;padding:9px;border-radius:14px;border:0;background:#f5f6f7;font-size:13px;cursor:pointer;color:#0f1115;font-family:inherit;}' +
      '#aa-sc-foot button.primary{background:rgba(var(--aa-c1-rgb),.12);color:var(--aa-c1,#4f7cff);font-weight:600;}' +
      '#aa-sc-view{position:absolute;inset:0;background:#fff;display:none;flex-direction:column;}' +
      '#aa-sc-view.open{display:flex;}' +
      '#aa-sc-vhead{display:flex;align-items:center;gap:8px;padding:13px 16px;border-bottom:1px solid rgba(0,0,0,.06);flex-shrink:0;}' +
      '#aa-sc-vback{width:30px;height:30px;flex:none;border:0;border-radius:9px;background:#f1f3f5;color:#4b5563;display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
      '#aa-sc-vback svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;}' +
      '#aa-sc-vname{flex:1;min-width:0;font-size:14px;font-weight:600;color:#0f1115;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '#aa-sc-vbody{flex:1;display:flex;flex-direction:column;padding:12px 16px;min-height:0;gap:8px;}' +
      '#aa-sc-code{flex:1;width:100%;resize:none;border:1px solid rgba(0,0,0,.1);border-radius:12px;padding:10px 12px;font-size:12px;line-height:1.6;font-family:ui-monospace,Menlo,Consolas,monospace;color:#0f1115;outline:none;background:#fafafa;min-height:120px;}' +
      '#aa-sc-code:focus{border-color:var(--aa-c1,#4f7cff);}' +
      '#aa-sc-vinfo{font-size:11px;color:#9ca3af;}' +
      '#aa-sc-vact{display:flex;gap:6px;flex-wrap:wrap;padding:0 16px 13px;flex-shrink:0;}' +
      '#aa-sc-vact button{border:0;border-radius:12px;padding:8px 11px;font-size:12px;cursor:pointer;font-family:inherit;background:#f5f6f7;color:#0f1115;}' +
      '#aa-sc-vact button.primary{background:var(--aa-c1,#4f7cff);color:#fff;font-weight:600;}' +
      '#aa-sc-out{border-top:1px solid rgba(0,0,0,.06);max-height:34%;overflow:auto;padding:8px 16px;font-size:11px;line-height:1.6;white-space:pre-wrap;word-break:break-word;color:#4b5563;font-family:ui-monospace,Menlo,Consolas,monospace;display:none;}' +
      '#aa-sc-out.show{display:block;}';
    var st = document.createElement('style'); st.id = 'aa-sc-style'; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  var scRoot = null, _uiRefresh = null;
  function renderIfOpen() { if (_uiRefresh) { try { _uiRefresh(); } catch (e) {} } }
  function injectUI() {
    var panel = document.getElementById('aa-panel'), head = document.getElementById('aa-head');
    if (!panel || !head || document.getElementById('aa-sc')) return;
    injectStyle();
    var btn = document.createElement('button');
    btn.className = 'aa-ib'; btn.id = 'aa-scbtn'; btn.title = '脚本';
    btn.innerHTML = ICON_CODE;
    head.insertBefore(btn, head.lastElementChild);

    scRoot = document.createElement('div');
    scRoot.id = 'aa-sc';
    scRoot.innerHTML = '' +
      '<div class="aa-sc-mask" id="aa-sc-mask"></div>' +
      '<div class="aa-sc-card">' +
        '<div id="aa-sc-head"><b>脚本</b><span id="aa-sc-usage"></span><button id="aa-sc-x" title="关闭">' + ICON_CLOSE + '</button></div>' +
        '<div id="aa-sc-list"></div>' +
        '<div id="aa-sc-foot"><button id="aa-sc-new" class="primary">新建脚本</button></div>' +
        '<div id="aa-sc-view">' +
          '<div id="aa-sc-vhead"><button id="aa-sc-vback" title="返回">' + ICON_BACK + '</button><span id="aa-sc-vname"></span></div>' +
          '<div id="aa-sc-vbody"><textarea id="aa-sc-code" spellcheck="false" placeholder="// 在此编写 JavaScript 代码"></textarea><div id="aa-sc-vinfo"></div></div>' +
          '<div id="aa-sc-vact">' +
            '<button id="aa-sc-save" class="primary">保存</button>' +
            '<button id="aa-sc-run">运行</button>' +
            '<button id="aa-sc-dl">下载 .js</button>' +
            '<button id="aa-sc-inst">安装 .user.js</button>' +
            '<button id="aa-sc-del" style="margin-left:auto;color:#ef4444">删除</button>' +
          '</div>' +
          '<div id="aa-sc-out"></div>' +
        '</div>' +
      '</div>';
    panel.appendChild(scRoot);

    var listEl = scRoot.querySelector('#aa-sc-list'), usageEl = scRoot.querySelector('#aa-sc-usage');
    var viewEl = scRoot.querySelector('#aa-sc-view'), codeEl = scRoot.querySelector('#aa-sc-code');
    var vnameEl = scRoot.querySelector('#aa-sc-vname'), vinfoEl = scRoot.querySelector('#aa-sc-vinfo');
    var outEl = scRoot.querySelector('#aa-sc-out');
    var curName = null;

    function openDrawer() {
      renderList(); viewEl.classList.remove('open'); outEl.classList.remove('show');
      scRoot.classList.add('open');
    }
    function closeDrawer() { scRoot.classList.remove('open'); }
    _uiRefresh = function () { if (scRoot.classList.contains('open')) renderList(); };
    btn.addEventListener('click', function (e) { e.stopPropagation(); openDrawer(); });
    scRoot.querySelector('#aa-sc-mask').addEventListener('click', closeDrawer);
    scRoot.querySelector('#aa-sc-x').addEventListener('click', closeDrawer);

    function renderList() {
      var map = loadAll(), names = Object.keys(map).sort(function (a, b) { return (map[b].updatedAt || 0) - (map[a].updatedAt || 0); });
      usageEl.textContent = names.length + ' 个 · ' + fmtSize(totalSize(map));
      if (!names.length) { listEl.innerHTML = '<div id="aa-sc-empty">暂无脚本，点下方「新建脚本」或让 AI 创建</div>'; return; }
      listEl.innerHTML = names.map(function (n) {
        var r = map[n];
        var sub = (r.enabled ? '已开启' : '已关闭') + ' · ' + fmtSize((r.code || '').length) + ' · ' + fmtTime(r.updatedAt) +
          (r.lastRun ? (r.lastRun.ok ? ' · 上次成功' : ' · 上次失败') : '');
        return '<div class="aa-sc-row" data-name="' + esc(n) + '">' +
          '<span class="aa-sc-ico">JS</span>' +
          '<span class="aa-sc-meta"><span class="aa-sc-name">' + esc(n) + '</span><span class="aa-sc-sub">' + esc(sub) + '</span></span>' +
          '<button class="aa-sc-sw' + (r.enabled ? ' on' : '') + '" data-act="toggle" title="开启 / 关闭"><i></i></button>' +
          '<span class="aa-sc-act">' +
            '<button data-act="open">编辑</button>' +
            '<button data-act="run">运行</button>' +
            '<button data-act="dl">下载</button>' +
          '</span></div>';
      }).join('');
    }
    function openEditor(name, code) {
      curName = name;
      vnameEl.textContent = name;
      codeEl.value = code;
      vinfoEl.textContent = '壳内可用 GM_* / AIAssistant / AIWorkspace / api.readHTML() / api.readCSS()';
      outEl.classList.remove('show');
      viewEl.classList.add('open');
    }
    function showOut(text) { outEl.textContent = text; outEl.classList.add('show'); }
    function currentCode() { return codeEl.value; }
    function saveEditor() {
      var r = curName ? execEdit({ name: curName, code: currentCode() }) : execCreate({ name: '新建脚本.js', code: currentCode(), enabled: false });
      toast(r.success ? '已保存 ' + r.name : (r.error || '保存失败'));
      if (r.success) { curName = r.name; vnameEl.textContent = r.name; renderList(); }
      return r;
    }

    listEl.addEventListener('click', function (e) {
      var actBtn = e.target.closest('[data-act]');
      var row = e.target.closest('.aa-sc-row');
      if (!row) return;
      var name = row.getAttribute('data-name'), act = actBtn && actBtn.getAttribute('data-act');
      if (act === 'toggle') { var t = execToggle({ name: name }); toast(t.success ? (t.enabled ? '已开启 ' : '已关闭 ') + name : t.error); return; }
      if (act === 'open') { var rec = loadAll()[name]; if (rec) openEditor(name, rec.code); return; }
      if (act === 'run') {
        var rr = execRun({ name: name });
        if (rr && typeof rr.then === 'function') rr.then(function (o) {
          toast(o.success ? '运行成功（' + o.duration + '）' : '运行失败：' + (o.error || ''));
          showOut((o.logs && o.logs.length ? o.logs.join('\n') + '\n' : '') + (o.success ? '✓ 成功 ' + o.duration : '✕ ' + (o.error || '')));
        });
        return;
      }
      if (act === 'dl') { var r = execExport({ name: name, asUserScript: false }); toast(r.success ? '已下载 ' + r.file : r.error); }
    });
    scRoot.querySelector('#aa-sc-new').addEventListener('click', function () {
      openEditor('新建脚本.js', 'console.log(\'Hello from AI 写脚本\');');
    });
    scRoot.querySelector('#aa-sc-vback').addEventListener('click', function () { viewEl.classList.remove('open'); renderList(); });
    scRoot.querySelector('#aa-sc-save').addEventListener('click', saveEditor);
    scRoot.querySelector('#aa-sc-run').addEventListener('click', function () {
      var r = saveEditor();
      if (!r.success) return;
      execRun({ name: r.name }).then(function (o) {
        var lines = (o.logs && o.logs.length ? o.logs.join('\n') : '(无 console 输出)');
        if (o.result != null) lines += '\n返回值: ' + o.result;
        lines += '\n' + (o.success ? '✓ 成功 ' + o.duration : '✕ ' + (o.error || ''));
        showOut(lines);
        toast(o.success ? '运行成功（' + o.duration + '）' : '运行失败：' + (o.error || ''));
      });
    });
    scRoot.querySelector('#aa-sc-dl').addEventListener('click', function () {
      if (!curName) return;
      var r = execExport({ name: curName, asUserScript: false });
      toast(r.success ? '已下载 ' + r.file : r.error);
    });
    scRoot.querySelector('#aa-sc-inst').addEventListener('click', function () {
      if (!curName) return;
      var r = execExport({ name: curName, asUserScript: true });
      toast(r.success ? '已生成 ' + r.file + '，在脚本管理器中打开即可安装' : r.error);
    });
    scRoot.querySelector('#aa-sc-del').addEventListener('click', function () {
      if (!curName) return;
      var r = execDelete({ name: curName });
      toast(r.success ? '已删除 ' + r.deleted : r.error);
      viewEl.classList.remove('open'); renderList();
    });
  }

  /* ============ 自动执行已开启的脚本（每页一次） ============ */
  var autoRan = false;
  function autoRunEnabled() {
    if (autoRan) return;
    autoRan = true;
    var map = loadAll();
    Object.keys(map).forEach(function (n) {
      var rec = map[n];
      if (!rec.enabled) return;
      Promise.resolve().then(function () { return runInShell(rec.code, {}); }).then(function (out) {
        rec.lastRun = { ok: out.success, at: Date.now(), duration: out.duration, error: out.error || null };
        saveAll(loadAll());
        if (!out.success) console.warn('[AI 写脚本] 自动执行 ' + n + ' 出错：', out.error);
      });
    });
  }

  /* ============ 与主脚本握手（加载顺序无关） ============ */
  var registered = false;
  function tryRegister() {
    if (registered) return true;
    var api = W.AIAssistant;
    if (api && typeof api.registerTool === 'function') {
      SC_TOOLS.forEach(function (t) { api.registerTool(t.def, t.exec, t.meta); });
      registered = true;
      try { injectUI(); } catch (e) { console.warn('[AI 写脚本] UI 注入失败', e); }
      setTimeout(autoRunEnabled, 120);
      console.log('[AI 写脚本] 已向主脚本注册 ' + SC_TOOLS.length + ' 个工具');
      return true;
    }
    return false;
  }
  W.addEventListener('aa:ready', function () { tryRegister(); });
  W.addEventListener('aa-sc-updated', function () { renderIfOpen(); });
  try {
    if (typeof GM_addValueChangeListener === 'function') {
      GM_addValueChangeListener(NS + 'scripts', function () { renderIfOpen(); });
    }
  } catch (e) {}
  var tries = 0;
  var iv = setInterval(function () {
    if (tryRegister() || ++tries > 120) clearInterval(iv);
  }, 500);
  tryRegister();
})();
