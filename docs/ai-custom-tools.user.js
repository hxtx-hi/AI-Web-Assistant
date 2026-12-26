// ==UserScript==
// @name         AI 网页助手 - 自定义工具拓展
// @namespace    https://workbuddy.cn/ai-assistant-custom-tools
// @version      1.0.0
// @description  附属脚本：让 AI 自定义工具——创建 / 编辑 / 删除工具，工具带 JSON Schema 参数与 JS 执行体，新增后立即注册进「AI 网页助手 Pro」的工具列表，无需刷新页面即可调用；也可在面板「工具」抽屉里管理、测试自定义工具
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
 * AI 自定义工具拓展 v1.0.0（附属脚本，需配合 AI 网页助手 Pro ≥ 2.7.1）
 *
 * 通过 window.AIAssistant.registerTool(def, exec, meta) 注入 4 个元工具：
 *   ct_create_tool / ct_edit_tool / ct_delete_tool / ct_list_tools
 * AI 创建的自定义工具同样立刻通过 registerTool 注入，无需刷新页面即可在下一轮对话被调用；
 * 编辑 / 删除 / 关闭则通过 unregisterTool 即时注销。新开页面自动从 GM 存储恢复全部已开启工具。
 *
 * 自定义工具的执行体在 AsyncFunction 壳内运行，注入 args / console（捕获）/ GM_* /
 * AIAssistant / AIWorkspace / AIScripts / AICustomTools / document / window 等，支持 async 与 return。
 *
 * 存储于 GM 命名空间 aiwebassist_ct_tools（localStorage 同源镜像兜底），跨页同步。
 */
(function () {
  'use strict';

  var W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  var NS = 'aiwebassist_ct_';
  var MAX_CODE = 128 * 1024;       // 单工具代码上限 128KB
  var MAX_TOTAL = 4 * 1024 * 1024; // 工具库总上限 4MB
  var DEFAULT_TIMEOUT = 10000;

  /* 保留工具名：内置工具 + 本拓展元工具，避免自定义工具覆盖它们 */
  var RESERVED = {
    read_page: 1, fetch_page: 1, click_element: 1, type_input: 1,
    screenshot_page: 1, navigate: 1, web_search: 1, necromancy: 1, recall_archive: 1,
    ct_create_tool: 1, ct_edit_tool: 1, ct_delete_tool: 1, ct_list_tools: 1
  };

  /* ============ 存储层（GM 主存储 + localStorage 镜像兜底） ============ */
  function loadAll() {
    try {
      if (typeof GM_getValue === 'function') {
        var v = GM_getValue(NS + 'tools', null);
        if (v != null) {
          var m = (typeof v === 'string') ? JSON.parse(v) : v;
          if (m && typeof m === 'object') return m;
        }
      }
    } catch (e) {}
    try { return JSON.parse(W.localStorage.getItem(NS + 'tools') || '{}'); } catch (e) { return {}; }
  }
  function saveAll(map) {
    var s = JSON.stringify(map), ok = false;
    try { if (typeof GM_setValue === 'function') { GM_setValue(NS + 'tools', s); ok = true; } } catch (e) {}
    try { W.localStorage.setItem(NS + 'tools', s); } catch (e) {}
    try { W.dispatchEvent(new CustomEvent('aa-ct-updated')); } catch (e) {}
    return ok;
  }
  function totalSize(map) {
    var n = 0;
    for (var k in map) n += (map[k].code || '').length + (map[k].description || '').length;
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
    else console.log('[自定义工具]', t);
  }
  function safeJson(v) {
    try { return JSON.stringify(v); } catch (e) { return String(v); }
  }

  /* ============ 名称 / 参数规整 ============ */
  function normalizeName(raw) {
    var s = String(raw || '').trim().replace(/[^a-zA-Z0-9_]/g, '_').replace(/^[^a-zA-Z_]+/, '');
    if (s.length > 48) s = s.slice(0, 48);
    if (!s) return { name: '', renamed: false };
    if (RESERVED[s]) {
      var alt = 'ct_' + s;
      if (RESERVED[alt]) return { name: '', renamed: false, conflict: true };
      return { name: alt, renamed: true };
    }
    return { name: s, renamed: false };
  }
  function normalizeParams(p) {
    if (p === undefined || p === null || p === '') return { type: 'object', properties: {}, required: [] };
    var obj = p;
    if (typeof p === 'string') {
      try { obj = JSON.parse(p); }
      catch (e) { return { error: 'parameters 不是合法 JSON：' + e.message }; }
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { error: 'parameters 必须是 JSON 对象' };
    if (obj.type && obj.type !== 'object') return { error: 'parameters.type 必须为 object' };
    var props = obj.properties || {};
    if (typeof props !== 'object' || Array.isArray(props)) return { error: 'parameters.properties 必须是对象' };
    var req = obj.required || [];
    if (!Array.isArray(req)) return { error: 'parameters.required 必须是数组' };
    return {
      type: 'object',
      properties: props,
      required: req,
      additionalProperties: obj.additionalProperties
    };
  }
  function def(name, desc, params) {
    return { type: 'function', function: {
      name: name, description: desc || name,
      parameters: params || { type: 'object', properties: {}, required: [] }
    } };
  }

  /* ============ 自定义工具的动态注册 / 注销 ============ */
  var registeredNames = [];
  function buildDef(rec) {
    return def(rec.name, rec.description, rec.parameters);
  }
  function makeExec(rec) {
    return function (args) { return execToolCode(rec, args); };
  }
  function registerOne(rec) {
    if (!W.AIAssistant || typeof W.AIAssistant.registerTool !== 'function') return false;
    var ok = W.AIAssistant.registerTool(
      buildDef(rec), makeExec(rec),
      { label: rec.label || rec.name, desc: (rec.description || '自定义工具').slice(0, 80) }
    );
    if (ok && registeredNames.indexOf(rec.name) < 0) registeredNames.push(rec.name);
    return ok;
  }
  function unregisterOne(name) {
    if (W.AIAssistant && typeof W.AIAssistant.unregisterTool === 'function') {
      W.AIAssistant.unregisterTool(name);
    }
    var i = registeredNames.indexOf(name);
    if (i >= 0) registeredNames.splice(i, 1);
  }
  function syncAll() {
    var map = loadAll();
    // 注销已被删除 / 关闭 / 改名的旧工具
    for (var i = registeredNames.length - 1; i >= 0; i--) {
      var old = registeredNames[i];
      if (!map[old] || !map[old].enabled) unregisterOne(old);
    }
    Object.keys(map).forEach(function (n) {
      var r = map[n];
      if (r.enabled !== false) registerOne(r);
    });
    renderIfOpen();
  }

  /* ============ 自定义工具执行壳 ============ */
  var AsyncFunction = (function () {
    try { return Object.getPrototypeOf(async function () {}).constructor; } catch (e) { return null; }
  })();
  function execToolCode(rec, args) {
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
      cfg: (W.AIAssistant && W.AIAssistant.getState) ? W.AIAssistant.getState().config : {},
      list: function () { return execList(); },
      get: function (n) { return loadAll()[String(n)] || null; },
      create: function (o) { return execCreate(o); },
      edit: function (o) { return execEdit(o); },
      remove: function (n) { return execDelete({ name: n }); }
    };
    var paramNames = [
      'GM_setValue', 'GM_getValue', 'GM_deleteValue', 'GM_listValues',
      'GM_addValueChangeListener', 'GM_xmlhttpRequest', 'GM_download',
      'GM_openInTab', 'GM_addStyle', 'GM_notification',
      'AIAssistant', 'AIWorkspace', 'AIScripts', 'AICustomTools',
      'document', 'window', 'location', 'console', 'api', 'args'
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
      W.AIAssistant || null, W.AIWorkspace || null, W.AIScripts || null, W.AICustomTools || null,
      document, W, location, capConsole, api, args || {}
    ];
    var Ctor = AsyncFunction || Function;
    var fullArgs = paramNames.concat(['"use strict";\n' + String(rec.code || '')]);
    var fn;
    try {
      if (typeof Reflect !== 'undefined' && typeof Reflect.construct === 'function') {
        fn = Reflect.construct(Ctor, fullArgs);
      } else {
        var Bound = Function.prototype.bind.apply(Ctor, [null].concat(fullArgs));
        fn = new Bound();
      }
    } catch (e) {
      return Promise.resolve({ success: false, error: '工具代码编译失败：' + String(e && e.message || e), logs: logs });
    }
    var timeout = Math.min(Math.max(1000, Number(rec.timeout) || DEFAULT_TIMEOUT), 30000);
    var t0 = Date.now();
    var p = Promise.resolve().then(function () { return fn.apply(null, paramVals); });
    return Promise.race([
      p,
      new Promise(function (_, rej) {
        setTimeout(function () { rej(new Error('工具执行超时（>' + timeout + 'ms）')); }, timeout);
      })
    ]).then(function (result) {
      return {
        success: true,
        tool: rec.name,
        result: result === undefined ? (logs.length ? logs.join('\n') : null) : (typeof result === 'string' ? result : safeJson(result)),
        logs: logs,
        duration: Date.now() - t0 + 'ms'
      };
    }).catch(function (e) {
      return {
        success: false, tool: rec.name,
        error: String(e && e.message || e), logs: logs,
        duration: Date.now() - t0 + 'ms'
      };
    });
  }

  /* ============ AI 元工具实现 ============ */
  function execCreate(a) {
    a = a || {};
    var nm = normalizeName(a.name);
    if (nm.conflict) return { success: false, error: '工具名与保留名冲突：' + a.name };
    if (!nm.name) return { success: false, error: '工具名不能为空且须含字母/下划线，如 get_links' };
    var code = String(a.code == null ? '' : a.code);
    if (!code.trim()) return { success: false, error: '工具执行代码不能为空' };
    if (code.length > MAX_CODE) return { success: false, error: '代码超过单工具上限 ' + fmtSize(MAX_CODE) };
    var map = loadAll(), prev = map[nm.name];
    var budget = MAX_TOTAL - totalSize(map) + (prev ? totalSize({ x: prev }) : 0);
    if (code.length > budget) return { success: false, error: '工具库空间不足（已用 ' + fmtSize(totalSize(map)) + ' / ' + fmtSize(MAX_TOTAL) + '）' };
    var params = normalizeParams(a.parameters);
    if (params.error) return { success: false, error: params.error };
    var desc = String(a.description || '').trim();
    if (!desc) return { success: false, error: '工具描述不能为空（AI 需要据此判断何时调用）' };
    var now = Date.now();
    map[nm.name] = {
      name: nm.name,
      label: String(a.label || nm.name).trim().slice(0, 40),
      description: desc.slice(0, 800),
      code: code,
      parameters: params,
      enabled: a.enabled === undefined ? true : !!a.enabled,
      timeout: Math.min(Math.max(1000, Number(a.timeout) || DEFAULT_TIMEOUT), 30000),
      createdAt: (prev && prev.createdAt) || now, updatedAt: now, lastRun: (prev && prev.lastRun) || null
    };
    if (!saveAll(map)) return { success: false, error: '存储写入失败（可能超出脚本管理器配额）' };
    syncAll();
    var registered = !!(map[nm.name].enabled && registeredNames.indexOf(nm.name) >= 0);
    return {
      success: true, name: nm.name, label: map[nm.name].label,
      registered: registered,
      note: registered ? '已即时注册到工具列表，无需刷新页面即可调用（下一轮对话生效）' : '已保存但未开启，开启后即可调用'
    };
  }
  function execEdit(a) {
    a = a || {};
    var name = String(a.name || '').trim(), map = loadAll(), rec = map[name];
    if (!rec) return { success: false, error: '自定义工具不存在：' + name + '（可先用 ct_list_tools 查看）' };
    if (a.code !== undefined) {
      var code = String(a.code);
      if (!code.trim()) return { success: false, error: '工具代码不能为空' };
      if (code.length > MAX_CODE) return { success: false, error: '代码超过单工具上限 ' + fmtSize(MAX_CODE) };
      if (code.length > MAX_TOTAL - totalSize(map) + (rec.code || '').length) return { success: false, error: '工具库空间不足' };
      rec.code = code;
    }
    if (a.description !== undefined) {
      var d = String(a.description).trim();
      if (!d) return { success: false, error: '工具描述不能为空' };
      rec.description = d.slice(0, 800);
    }
    if (a.parameters !== undefined) {
      var params = normalizeParams(a.parameters);
      if (params.error) return { success: false, error: params.error };
      rec.parameters = params;
    }
    if (a.label !== undefined) rec.label = String(a.label).trim().slice(0, 40) || rec.name;
    if (a.timeout !== undefined) rec.timeout = Math.min(Math.max(1000, Number(a.timeout) || DEFAULT_TIMEOUT), 30000);
    if (a.enabled !== undefined) rec.enabled = !!a.enabled;
    if (a.newName !== undefined) {
      var nn = normalizeName(a.newName);
      if (nn.conflict) return { success: false, error: '新工具名与保留名冲突：' + a.newName };
      if (!nn.name) return { success: false, error: '新工具名不合法' };
      if (nn.name !== name && map[nn.name]) return { success: false, error: '已存在同名工具：' + nn.name };
      unregisterOne(name);
      delete map[name]; rec.name = nn.name; name = nn.name;
    }
    rec.updatedAt = Date.now();
    map[name] = rec;
    if (!saveAll(map)) return { success: false, error: '存储写入失败' };
    syncAll();
    var registered = !!(rec.enabled && registeredNames.indexOf(name) >= 0);
    return {
      success: true, name: name, enabled: !!rec.enabled, registered: registered,
      note: registered ? '已即时更新，无需刷新页面' : '已保存但未开启'
    };
  }
  function execDelete(a) {
    var name = String((a && a.name) || '').trim(), map = loadAll();
    if (!map[name]) return { success: false, error: '自定义工具不存在：' + name };
    unregisterOne(name);
    delete map[name];
    saveAll(map);
    renderIfOpen();
    return { success: true, deleted: name, note: '已即时从工具列表移除，无需刷新页面' };
  }
  function execList() {
    var map = loadAll(), rows = Object.keys(map).map(function (k) {
      var r = map[k], ps = (r.parameters && r.parameters.properties) || {};
      return {
        name: r.name, label: r.label || r.name, description: r.description || '',
        enabled: r.enabled !== false, registered: registeredNames.indexOf(r.name) >= 0,
        params: Object.keys(ps), required: (r.parameters && r.parameters.required) || [],
        codeSize: (r.code || '').length, updatedAt: r.updatedAt, lastRun: r.lastRun || null
      };
    });
    return { success: true, count: rows.length, total: fmtSize(totalSize(map)) + ' / ' + fmtSize(MAX_TOTAL), tools: rows };
  }

  var CT_TOOLS = [
    { def: def('ct_create_tool',
      '创建并立即注册一个 AI 自定义工具，无需刷新页面即可在下一轮对话调用。工具由 JSON Schema 参数定义与一段 JavaScript 执行体组成；执行体内可通过 args 读取参数、console.log 输出日志、return 返回结果，并可用 GM_* / AIAssistant / AIWorkspace / AIScripts / document / window 等 API。支持 async 函数体（直接写 await 即可）。注意：name 应使用英文标识符，description 要写清何时调用该工具。',
      {
        name: { type: 'string', description: '工具名（英文标识符，如 get_page_links；若与内置工具重名会自动加 ct_ 前缀）' },
        description: { type: 'string', description: '工具功能说明，AI 依据它判断何时调用（必填）' },
        code: { type: 'string', description: 'JavaScript 执行体，通过 args 访问参数、return 返回结果（必填）' },
        parameters: { type: 'object', description: 'JSON Schema 参数定义：{type:"object", properties:{...}, required:[...]}；无参数可省略' },
        label: { type: 'string', description: '在设置页与工具卡片显示的中文名（可选）' },
        enabled: { type: 'boolean', description: '是否立即启用，默认 true' },
        timeout: { type: 'number', description: '执行超时毫秒数，默认 10000，范围 1000~30000' }
      }, ['name', 'description', 'code']),
      exec: execCreate, meta: { label: '创建工具', desc: '创建自定义工具并即时注册，无需刷新页面' } },
    { def: def('ct_edit_tool',
      '修改已有自定义工具的描述、执行代码、参数定义、显示名、超时或开启状态，newName 可重命名；修改后立即生效，无需刷新页面。编辑前可用 ct_list_tools 查看已有工具。',
      {
        name: { type: 'string', description: '要编辑的工具名' },
        description: { type: 'string', description: '新描述' },
        code: { type: 'string', description: '新的 JavaScript 执行体' },
        parameters: { type: 'object', description: '新的 JSON Schema 参数定义' },
        label: { type: 'string', description: '新显示名' },
        enabled: { type: 'boolean', description: '新开启状态（false 会从工具列表即时移除）' },
        timeout: { type: 'number', description: '新超时毫秒数' },
        newName: { type: 'string', description: '重命名（可选）' }
      }, ['name']),
      exec: execEdit, meta: { label: '编辑工具', desc: '修改自定义工具并即时生效' } },
    { def: def('ct_delete_tool',
      '删除指定的自定义工具，并立即从 AI 工具列表注销，无需刷新页面。',
      { name: { type: 'string', description: '要删除的工具名' } }, ['name']),
      exec: execDelete, meta: { label: '删除工具', desc: '删除自定义工具并即时注销' } },
    { def: def('ct_list_tools',
      '列出全部自定义工具（名称 / 显示名 / 描述 / 参数 / 启用与注册状态 / 最近执行），便于编辑或删除前确认。',
      {}),
      exec: execList, meta: { label: '列自定义工具', desc: '列出全部自定义工具及状态' } }
  ];

  /* ============ 对外桥 ============ */
  W.AICustomTools = {
    list: execList, get: function (n) { return loadAll()[String(n)] || null; },
    create: execCreate, edit: execEdit, remove: execDelete,
    run: function (n, args) {
      var rec = loadAll()[String(n)];
      return rec ? execToolCode(rec, args) : Promise.resolve({ success: false, error: '工具不存在：' + n });
    },
    sync: syncAll
  };

  /* ============ 用户 UI：头部「工具」按钮 + 管理抽屉 ============ */
  var ICON_TOOL = '<svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-6.6 6.6a2 2 0 0 0 2.8 2.8l6.6-6.6a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.8-2.8z"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICON_BACK = '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>';

  function injectStyle() {
    if (document.getElementById('aa-ct-style')) return;
    var css = '' +
      '#aa-ct{position:absolute;inset:0;z-index:12;display:none;align-items:center;justify-content:center;padding:14px;}' +
      '#aa-ct.open{display:flex;}' +
      '#aa-ct .aa-ct-mask{position:absolute;inset:0;background:rgba(0,0,0,.36);}' +
      '#aa-ct .aa-ct-card{position:relative;width:340px;height:470px;max-width:calc(100% - 28px);max-height:88%;background:#fff;border-radius:20px;box-shadow:0 18px 56px rgba(15,23,42,.22);display:flex;flex-direction:column;overflow:hidden;}' +
      '@media (max-width:600px){#aa-ct{padding:0;align-items:flex-end;}#aa-ct .aa-ct-card{width:100%;max-width:none;height:78%;max-height:none;border-radius:20px 20px 0 0;}}' +
      '#aa-ct-head{display:flex;align-items:center;gap:8px;padding:14px 16px 10px;flex-shrink:0;}' +
      '#aa-ct-head b{font-size:15px;color:#0f1115;flex:1;font-weight:600;}' +
      '#aa-ct-usage{font-size:11px;color:#9ca3af;flex:none;}' +
      '#aa-ct-x{width:30px;height:30px;flex:none;border:0;border-radius:9px;background:#f1f3f5;color:#4b5563;display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
      '#aa-ct-x svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;}' +
      '#aa-ct-list{flex:1;overflow-y:auto;padding:0 16px 8px;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;}' +
      '.aa-ct-row{display:flex;align-items:center;gap:8px;padding:11px 2px;border-bottom:1px solid rgba(0,0,0,.06);}' +
      '.aa-ct-row .aa-ct-ico{width:30px;height:30px;flex:none;border-radius:8px;background:rgba(var(--aa-c1-rgb,.2),.1);display:flex;align-items:center;justify-content:center;font-size:10px;color:var(--aa-c1,#4f7cff);font-weight:700;}' +
      '.aa-ct-row .aa-ct-meta{flex:1;min-width:0;display:block;}' +
      '.aa-ct-row .aa-ct-name{display:block;font-size:13px;color:#0f1115;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '.aa-ct-row .aa-ct-sub{display:block;font-size:11px;color:#9ca3af;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '.aa-ct-row .aa-ct-act{flex:none;display:flex;gap:2px;white-space:nowrap;}' +
      '.aa-ct-row .aa-ct-act button{border:0;background:transparent;color:var(--aa-c1,#4f7cff);font-size:12px;padding:4px 6px;cursor:pointer;border-radius:6px;font-family:inherit;}' +
      '.aa-ct-row .aa-ct-act button.del{color:#adb2b8;}' +
      '.aa-ct-sw{width:34px;height:20px;flex:none;border:0;border-radius:10px;background:#e2e8f0;position:relative;cursor:pointer;padding:0;transition:background .2s;}' +
      '.aa-ct-sw.on{background:var(--aa-c1,#4f7cff);}' +
      '.aa-ct-sw i{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s;box-shadow:0 1px 3px rgba(0,0,0,.15);}' +
      '.aa-ct-sw.on i{transform:translateX(14px);}' +
      '#aa-ct-empty{height:100%;display:flex;align-items:center;justify-content:center;text-align:center;font-size:13px;color:#9ca3af;padding:0 20px;}' +
      '#aa-ct-foot{padding:10px 16px 13px;border-top:1px solid rgba(0,0,0,.06);flex-shrink:0;display:flex;gap:8px;}' +
      '#aa-ct-foot button{flex:1;padding:9px;border-radius:14px;border:0;background:#f5f6f7;font-size:13px;cursor:pointer;color:#0f1115;font-family:inherit;}' +
      '#aa-ct-foot button.primary{background:rgba(var(--aa-c1-rgb),.12);color:var(--aa-c1,#4f7cff);font-weight:600;}' +
      '#aa-ct-view{position:absolute;inset:0;background:#fff;display:none;flex-direction:column;}' +
      '#aa-ct-view.open{display:flex;}' +
      '#aa-ct-vhead{display:flex;align-items:center;gap:8px;padding:13px 16px;border-bottom:1px solid rgba(0,0,0,.06);flex-shrink:0;}' +
      '#aa-ct-vback{width:30px;height:30px;flex:none;border:0;border-radius:9px;background:#f1f3f5;color:#4b5563;display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
      '#aa-ct-vback svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;}' +
      '#aa-ct-vname{flex:1;min-width:0;font-size:14px;font-weight:600;color:#0f1115;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '#aa-ct-vbody{flex:1;display:flex;flex-direction:column;padding:10px 16px;min-height:0;gap:6px;overflow-y:auto;}' +
      '.aa-ct-f{display:flex;flex-direction:column;gap:3px;}' +
      '.aa-ct-f label{font-size:11px;color:#9ca3af;}' +
      '.aa-ct-f input,.aa-ct-f textarea{width:100%;border:1px solid rgba(0,0,0,.1);border-radius:10px;padding:7px 10px;font-size:12px;line-height:1.5;color:#0f1115;outline:none;background:#fafafa;font-family:inherit;}' +
      '.aa-ct-f input:focus,.aa-ct-f textarea:focus{border-color:var(--aa-c1,#4f7cff);}' +
      '.aa-ct-f textarea.code{flex:1;min-height:130px;resize:none;font-family:ui-monospace,Menlo,Consolas,monospace;}' +
      '#aa-ct-vact{display:flex;gap:6px;flex-wrap:wrap;padding:0 16px 13px;flex-shrink:0;}' +
      '#aa-ct-vact button{border:0;border-radius:12px;padding:8px 11px;font-size:12px;cursor:pointer;font-family:inherit;background:#f5f6f7;color:#0f1115;}' +
      '#aa-ct-vact button.primary{background:var(--aa-c1,#4f7cff);color:#fff;font-weight:600;}' +
      '#aa-ct-out{border-top:1px solid rgba(0,0,0,.06);max-height:32%;overflow:auto;padding:8px 16px;font-size:11px;line-height:1.6;white-space:pre-wrap;word-break:break-word;color:#4b5563;font-family:ui-monospace,Menlo,Consolas,monospace;display:none;}' +
      '#aa-ct-out.show{display:block;}';
    var st = document.createElement('style'); st.id = 'aa-ct-style'; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  var ctRoot = null, _uiRefresh = null;
  function renderIfOpen() { if (_uiRefresh) { try { _uiRefresh(); } catch (e) {} } }
  function injectUI() {
    var panel = document.getElementById('aa-panel'), head = document.getElementById('aa-head');
    if (!panel || !head || document.getElementById('aa-ct')) return;
    injectStyle();
    var btn = document.createElement('button');
    btn.className = 'aa-ib'; btn.id = 'aa-ctbtn'; btn.title = '自定义工具';
    btn.innerHTML = ICON_TOOL;
    head.insertBefore(btn, head.lastElementChild);

    ctRoot = document.createElement('div');
    ctRoot.id = 'aa-ct';
    ctRoot.innerHTML = '' +
      '<div class="aa-ct-mask" id="aa-ct-mask"></div>' +
      '<div class="aa-ct-card">' +
        '<div id="aa-ct-head"><b>自定义工具</b><span id="aa-ct-usage"></span><button id="aa-ct-x" title="关闭">' + ICON_CLOSE + '</button></div>' +
        '<div id="aa-ct-list"></div>' +
        '<div id="aa-ct-foot"><button id="aa-ct-new" class="primary">新建工具</button></div>' +
        '<div id="aa-ct-view">' +
          '<div id="aa-ct-vhead"><button id="aa-ct-vback" title="返回">' + ICON_BACK + '</button><span id="aa-ct-vname"></span></div>' +
          '<div id="aa-ct-vbody">' +
            '<div class="aa-ct-f"><label>工具名（英文标识符）</label><input id="aa-ct-fname" placeholder="如 get_links"></div>' +
            '<div class="aa-ct-f"><label>显示名（可选）</label><input id="aa-ct-flabel" placeholder="如 读取链接"></div>' +
            '<div class="aa-ct-f"><label>功能描述（AI 据此判断何时调用）</label><input id="aa-ct-fdesc" placeholder="描述工具的作用"></div>' +
            '<div class="aa-ct-f"><label>参数 JSON Schema（可选，无参数留空）</label><textarea id="aa-ct-fparams" rows="3" spellcheck="false" placeholder=\'{"type":"object","properties":{"url":{"type":"string"}},"required":["url"]}\'></textarea></div>' +
            '<div class="aa-ct-f"><label>JavaScript 执行体（args 读取参数，return 返回结果）</label><textarea id="aa-ct-fcode" class="code" spellcheck="false" placeholder="return args;"></textarea></div>' +
          '</div>' +
          '<div id="aa-ct-vact">' +
            '<button id="aa-ct-save" class="primary">保存并启用</button>' +
            '<button id="aa-ct-test">测试运行</button>' +
            '<button id="aa-ct-del" style="margin-left:auto;color:#ef4444">删除</button>' +
          '</div>' +
          '<div id="aa-ct-out"></div>' +
        '</div>' +
      '</div>';
    panel.appendChild(ctRoot);

    var listEl = ctRoot.querySelector('#aa-ct-list'), usageEl = ctRoot.querySelector('#aa-ct-usage');
    var viewEl = ctRoot.querySelector('#aa-ct-view'), nameEl = ctRoot.querySelector('#aa-ct-fname');
    var labelEl = ctRoot.querySelector('#aa-ct-flabel'), descEl = ctRoot.querySelector('#aa-ct-fdesc');
    var paramsEl = ctRoot.querySelector('#aa-ct-fparams'), codeEl = ctRoot.querySelector('#aa-ct-fcode');
    var vnameEl = ctRoot.querySelector('#aa-ct-vname'), outEl = ctRoot.querySelector('#aa-ct-out');
    var curName = null;

    function openDrawer() {
      renderList(); viewEl.classList.remove('open'); outEl.classList.remove('show');
      ctRoot.classList.add('open');
    }
    function closeDrawer() { ctRoot.classList.remove('open'); }
    _uiRefresh = function () { if (ctRoot.classList.contains('open') && !viewEl.classList.contains('open')) renderList(); };
    btn.addEventListener('click', function (e) { e.stopPropagation(); openDrawer(); });
    ctRoot.querySelector('#aa-ct-mask').addEventListener('click', closeDrawer);
    ctRoot.querySelector('#aa-ct-x').addEventListener('click', closeDrawer);

    function renderList() {
      var map = loadAll(), names = Object.keys(map).sort(function (a, b) { return (map[b].updatedAt || 0) - (map[a].updatedAt || 0); });
      usageEl.textContent = names.length + ' 个 · ' + fmtSize(totalSize(map));
      if (!names.length) { listEl.innerHTML = '<div id="aa-ct-empty">暂无自定义工具，点下方「新建工具」或让 AI 创建</div>'; return; }
      listEl.innerHTML = names.map(function (n) {
        var r = map[n];
        var on = r.enabled !== false;
        var sub = (on ? '已启用' : '已关闭') + ' · ' + fmtSize((r.code || '').length) + ' · ' + fmtTime(r.updatedAt);
        return '<div class="aa-ct-row" data-name="' + esc(n) + '">' +
          '<span class="aa-ct-ico">TOOL</span>' +
          '<span class="aa-ct-meta"><span class="aa-ct-name">' + esc(r.label || r.name) + '</span>' +
          '<span class="aa-ct-sub">' + esc(r.name) + ' · ' + esc(sub) + '</span></span>' +
          '<button class="aa-ct-sw' + (on ? ' on' : '') + '" data-act="toggle" title="启用 / 关闭"><i></i></button>' +
          '<span class="aa-ct-act">' +
            '<button data-act="open">编辑</button>' +
            '<button data-act="test">测试</button>' +
          '</span></div>';
      }).join('');
    }
    function openEditor(name) {
      var r = name ? loadAll()[name] : null;
      curName = name || null;
      vnameEl.textContent = r ? r.label || r.name : '新建工具';
      nameEl.value = r ? r.name : '';
      labelEl.value = r ? (r.label || '') : '';
      descEl.value = r ? (r.description || '') : '';
      paramsEl.value = r && r.parameters && Object.keys(r.parameters.properties || {}).length ? JSON.stringify(r.parameters, null, 2) : '';
      codeEl.value = r ? (r.code || '') : '// 通过 args 读取参数，return 返回结果\nreturn { ok: true, args: args };';
      outEl.classList.remove('show');
      viewEl.classList.add('open');
    }
    function collectForm() {
      return {
        name: nameEl.value.trim(),
        label: labelEl.value.trim(),
        description: descEl.value.trim(),
        parameters: paramsEl.value.trim(),
        code: codeEl.value
      };
    }
    function saveEditor() {
      var f = collectForm();
      var r = curName
        ? execEdit({ name: curName, label: f.label, description: f.description, parameters: f.parameters, code: f.code, enabled: true })
        : execCreate({ name: f.name, label: f.label, description: f.description, parameters: f.parameters, code: f.code, enabled: true });
      toast(r.success ? '已保存并启用 ' + r.name : (r.error || '保存失败'));
      if (r.success) { curName = r.name; vnameEl.textContent = r.label || r.name; renderList(); }
      return r;
    }
    function showOut(text) { outEl.textContent = text; outEl.classList.add('show'); }

    listEl.addEventListener('click', function (e) {
      var actBtn = e.target.closest('[data-act]');
      var row = e.target.closest('.aa-ct-row');
      if (!row) return;
      var name = row.getAttribute('data-name'), act = actBtn && actBtn.getAttribute('data-act');
      if (act === 'toggle') {
        var t = execEdit({ name: name, enabled: !(loadAll()[name].enabled !== false) });
        toast(t.success ? (t.enabled ? '已启用 ' : '已关闭 ') + name : t.error);
        return;
      }
      if (act === 'open') { openEditor(name); return; }
      if (act === 'test') {
        var rec = loadAll()[name];
        if (!rec) return;
        W.AICustomTools.run(name, {}).then(function (o) {
          showOut((o.logs && o.logs.length ? o.logs.join('\n') + '\n' : '') +
            (o.success ? '✓ 成功 ' + o.duration + '\n返回值: ' + o.result : '✕ ' + (o.error || '')));
          toast(o.success ? '测试成功（' + o.duration + '）' : '测试失败：' + (o.error || ''));
        });
      }
    });
    ctRoot.querySelector('#aa-ct-new').addEventListener('click', function () { openEditor(null); });
    ctRoot.querySelector('#aa-ct-vback').addEventListener('click', function () { viewEl.classList.remove('open'); renderList(); });
    ctRoot.querySelector('#aa-ct-save').addEventListener('click', saveEditor);
    ctRoot.querySelector('#aa-ct-test').addEventListener('click', function () {
      var r = saveEditor();
      if (!r.success) return;
      W.AICustomTools.run(r.name, {}).then(function (o) {
        showOut((o.logs && o.logs.length ? o.logs.join('\n') + '\n' : '') +
          (o.success ? '✓ 成功 ' + o.duration + '\n返回值: ' + o.result : '✕ ' + (o.error || '')));
        toast(o.success ? '测试成功（' + o.duration + '）' : '测试失败：' + (o.error || ''));
      });
    });
    ctRoot.querySelector('#aa-ct-del').addEventListener('click', function () {
      if (!curName) return;
      var r = execDelete({ name: curName });
      toast(r.success ? '已删除 ' + r.deleted : r.error);
      viewEl.classList.remove('open'); renderList();
    });
  }

  /* ============ 与主脚本握手（加载顺序无关） ============ */
  var registered = false;
  function tryRegister() {
    if (registered) return true;
    var api = W.AIAssistant;
    if (api && typeof api.registerTool === 'function' && typeof api.unregisterTool === 'function') {
      CT_TOOLS.forEach(function (t) { api.registerTool(t.def, t.exec, t.meta); });
      registered = true;
      try { injectUI(); } catch (e) { console.warn('[自定义工具] UI 注入失败', e); }
      syncAll();
      console.log('[自定义工具] 已向主脚本注册 ' + CT_TOOLS.length + ' 个元工具，恢复 ' + registeredNames.length + ' 个自定义工具');
      return true;
    }
    return false;
  }
  W.addEventListener('aa:ready', function () { tryRegister(); });
  W.addEventListener('aa-ct-updated', function () { renderIfOpen(); });
  try {
    if (typeof GM_addValueChangeListener === 'function') {
      GM_addValueChangeListener(NS + 'tools', function () { renderIfOpen(); syncAll(); });
    }
  } catch (e) {}
  var tries = 0;
  var iv = setInterval(function () {
    if (tryRegister() || ++tries > 120) clearInterval(iv);
  }, 500);
  tryRegister();
})();
