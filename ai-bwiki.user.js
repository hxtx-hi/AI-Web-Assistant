// ==UserScript==
// @name         AI 网页助手 - Bwiki 拓展
// @namespace    https://workbuddy.cn/ai-assistant-bwiki
// @version      1.0.5
// @description  附属脚本：为「AI 网页助手 Pro」注册唯一工具 Bwiki——AI 遇到游戏相关问题（剧情、角色、设定、攻略等）时优先检索哔哩哔哩游戏 Wiki（BWIKI），回答以 Wiki 内容为准。支持 gamename（中英文游戏名，主站搜索取第一个游戏代号）/ gameid（游戏代号）二选一必填，search 关键词必填；命中词条名自动跳转时返回词条页正文，否则返回搜索结果页的词条名、概述与词条链接
// @author       WorkBuddy
// @match        http://*/*
// @match        https://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @run-at       document-idle
// @noframes
// ==/UserScript==

/*
 * AI Bwiki 拓展 v1.0.5（附属脚本，需配合 AI 网页助手 Pro ≥ 2.7.6）
 *
 * 只注册 1 个工具：Bwiki（gamename / gameid 二选一必填，search 必填）
 *   - gamename：中英文游戏名，优先用 Bwiki 总站游戏目录精确匹配，否则用主站搜索结果第一个游戏代号
 *   - gameid：游戏代号（如 ys / sr / arknights），直接定位搜索站 https://searchwiki.biligame.com/<gameid>/index.php
 *   - search：关键词。请求带 go=前往：若该词恰好是词条名，站点 302 跳到词条页（返回词条页正文）；
 *     否则返回搜索结果页（解析出相关词条名、概述、词条链接并连同页面文本返回）
 *
 * 通过 meta.systemHint 告知 AI：游戏相关问题优先调用 Bwiki、优先相信 Wiki，
 * 降低对 Exa / AnySearch / Bing 等通用搜索引擎的信任；
 * 并强制 search 使用官方标准词条名、禁用「最新/最新剧情/最新主线」等模糊词，
 * 需要时间时改用具体年月（如 2026-12），避免命中标题叫「最新」实为旧词条的内容。
 *
 * - v1.0.5：提示三处加入「用户提到最新 → 第一步固定先 search=版本 获取最新版本号与更新内容」的指引
 * - v1.0.4：search 填「版本」时拦截操作：用 MediaWiki API 搜全部版本更新专题词条，
 *        取版本号最大的一个（如原神 7.3「她所眷爱的世界」更新专题）直接返回其词条页信息；
 *        无更新专题词条的 Wiki 回退普通搜索。提示文案三处同步说明该捷径
 * - v1.0.3：工具描述、search 参数说明与 systemHint 压缩加入按规范检索的实战示例
 *        （查版本/新角色 → 搜版本号或年月如「7.3」「2026年12月」确定官方名再搜词条；查主线 → 搜「魔神任务」）
 * - v1.0.2：修复 extractArticle 漏掉 div.taskIcon 章节条目（如「魔神任务」第七章第一~八幕），
 *        导致 AI 拿到截断正文、误答「最新剧情是第七章第四幕」；现完整提取任务幕列表并规范标题与幕名空格
 * - v1.0.1：工具描述、search 参数说明与 systemHint 加入 Bwiki 搜索词硬性规范
 *
 * 存储：aiwebassist_bwiki_catalog（总站游戏目录缓存，7 天）、aiwebassist_bwiki_gamecache（名称解析缓存）。
 */
(function () {
  'use strict';

  var W = window;
  var CATALOG_KEY = 'aiwebassist_bwiki_catalog';
  var GAMECACHE_KEY = 'aiwebassist_bwiki_gamecache';
  var CATALOG_TTL = 7 * 24 * 3600 * 1000;
  var MAIN_HOST = 'https://wiki.biligame.com/';
  var SEARCH_HOST = 'https://searchwiki.biligame.com/';
  var MAX_CHARS = 14000;

  function storeGet(k, d) {
    try {
      if (typeof GM_getValue === 'function') {
        var v = GM_getValue(k, undefined);
        if (v !== undefined) return v;
      }
    } catch (e) {}
    try { var s = localStorage.getItem(k); return s == null ? d : JSON.parse(s); } catch (e2) { return d; }
  }
  function storeSet(k, v) {
    try { if (typeof GM_setValue === 'function') GM_setValue(k, v); } catch (e) {}
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e2) {}
  }

  /* 常见英文游戏名 → 代号（兜底；主站目录与搜索为权威来源） */
  var ALIASES_RAW = {
    'genshin impact': 'ys', 'genshin': 'ys', '原神': 'ys',
    'honkai: star rail': 'sr', 'star rail': 'sr', '崩坏：星穹铁道': 'sr', '崩坏星穹铁道': 'sr',
    'honkai impact 3rd': 'bh3', 'honkai 3': 'bh3', '崩坏3': 'bh3', '崩坏3rd': 'bh3',
    'arknights': 'arknights', '明日方舟': 'arknights',
    'blue archive': 'ba', '碧蓝档案': 'ba',
    'azur lane': 'blhx', '碧蓝航线': 'blhx',
    'honkai impact 2': 'bhxy2', '崩坏学园2': 'bhxy2'
  };

  function xhr(url, timeout) {
    return new Promise(function (resolve, reject) {
      var headers = {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9'
      };
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET', url: url, headers: headers, timeout: timeout || 30000,
          onload: function (r) {
            resolve({ status: r.status || 200, text: r.responseText || '', finalUrl: r.finalUrl || r.responseURL || url });
          },
          onerror: function () { reject(new Error('网络错误')); },
          ontimeout: function () { reject(new Error('请求超时')); }
        });
      } else {
        fetch(url, { headers: headers }).then(function (r) {
          return r.text().then(function (t) { resolve({ status: r.status, text: t, finalUrl: r.url || url }); });
        }).catch(reject);
      }
    });
  }

  function clean(s) {
    return String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function abs(href, base) {
    if (!href) return '';
    if (/^https?:\/\//i.test(href)) return href;
    try { return new URL(href, base).href; } catch (e) { return ''; }
  }
  function normName(s) {
    return String(s || '').toLowerCase().replace(/[\s:：·•\-_（）()「」【】]/g, '')
      .replace(/wiki$/i, '');
  }
  function validId(id) { return /^[a-z0-9_-]{1,40}$/i.test(String(id || '')); }
  var ALIASES = {};
  Object.keys(ALIASES_RAW).forEach(function (k) { ALIASES[normName(k)] = ALIASES_RAW[k]; });

  /* 读取 Bwiki 总站游戏目录（2600+ 游戏名 → 代号），带 7 天缓存 */
  function loadCatalog() {
    var cat = storeGet(CATALOG_KEY, null);
    if (cat && cat.time && (Date.now() - cat.time) < CATALOG_TTL && Array.isArray(cat.list) && cat.list.length) {
      return Promise.resolve(cat.list);
    }
    return xhr(MAIN_HOST, 30000).then(function (r) {
      var doc = new DOMParser().parseFromString(r.text, 'text/html');
      var items = doc.querySelectorAll('.other-game-list-item');
      var list = [], seen = {};
      for (var i = 0; i < items.length; i++) {
        var a = items[i].querySelector('.game-pic a[href]');
        var nm = items[i].querySelector('.game-name');
        if (!a) continue;
        var href = a.getAttribute('href') || '';
        var m = href.match(/wiki\.biligame\.com\/([a-z0-9_-]+)/i);
        if (!m) continue;
        var code = m[1];
        if (['wiki', 'tools', 'special'].indexOf(code.toLowerCase()) !== -1) continue;
        var name = clean(nm ? nm.textContent : (a.getAttribute('title') || ''));
        if (!name) continue;
        var key = normName(name) + '|' + code.toLowerCase();
        if (seen[key]) continue;
        seen[key] = 1;
        list.push({ name: name, code: code });
      }
      if (list.length) storeSet(CATALOG_KEY, { time: Date.now(), list: list });
      return list;
    }).catch(function () { return (cat && cat.list) || []; });
  }

  /* 在总站搜索游戏名，取搜索结果第一个游戏代号（严格按需求：主站搜索结果第一个） */
  function searchMainSite(gameName) {
    var url = SEARCH_HOST + 'wiki/index.php?search=' + encodeURIComponent(gameName) + '&fulltext=' + encodeURIComponent('搜索');
    return xhr(url, 25000).then(function (r) {
      var doc = new DOMParser().parseFromString(r.text, 'text/html');
      var first = doc.querySelector('.mw-search-results .mw-search-result .mw-search-result-heading a[href]');
      if (!first) return '';
      var href = first.getAttribute('href') || '';
      var full = abs(href, MAIN_HOST);
      // 形如 /wiki/原神WIKI 的入口页：进入后提取 https://wiki.biligame.com/<code>
      var mWiki = full.match(/wiki\.biligame\.com\/wiki\/([^/?#]+)/i);
      if (mWiki) {
        var title = decodeURIComponent(mWiki[1]);
        return xhr(full, 20000).then(function (r2) {
          var d2 = new DOMParser().parseFromString(r2.text, 'text/html');
          var links = d2.querySelectorAll('a[href]');
          for (var i = 0; i < links.length; i++) {
            var m2 = (links[i].getAttribute('href') || '').match(/^https?:\/\/wiki\.biligame\.com\/([a-z0-9_-]+)(?:\/|$)/i);
            if (m2 && ['wiki', 'tools', 'special'].indexOf(m2[1].toLowerCase()) === -1 && validId(m2[1])) {
              return m2[1];
            }
          }
          return '';
        }).catch(function () { return ''; });
      }
      // 形如 /ys/... 或 https://wiki.biligame.com/ys/...
      var mCode = full.match(/wiki\.biligame\.com\/([a-z0-9_-]+)(?:\/|$)/i);
      if (mCode && validId(mCode[1]) && ['wiki', 'tools', 'special'].indexOf(mCode[1].toLowerCase()) === -1) {
        return mCode[1];
      }
      return '';
    }).catch(function () { return ''; });
  }

  /* 解析 gamename → gameid：目录精确/包含匹配 → 别名 → 主站搜索第一个游戏代号 */
  function resolveGameId(gameName, gameId) {
    if (gameId && validId(gameId)) return Promise.resolve(String(gameId).toLowerCase());
    var name = clean(gameName);
    if (!name) return Promise.resolve('');
    var cache = storeGet(GAMECACHE_KEY, {});
    var ck = normName(name);
    if (cache[ck] && validId(cache[ck])) return Promise.resolve(cache[ck]);
    if (ALIASES[ck]) {
      cache[ck] = ALIASES[ck]; storeSet(GAMECACHE_KEY, cache);
      return Promise.resolve(ALIASES[ck]);
    }
    return loadCatalog().then(function (list) {
      var q = ck, exact = '', partial = '', bestLen = 999;
      for (var i = 0; i < list.length; i++) {
        var nk = normName(list[i].name);
        if (!nk) continue;
        if (nk === q) { exact = list[i].code; break; }
        if (nk.indexOf(q) !== -1 || q.indexOf(nk) !== -1) {
          if (nk.length < bestLen) { bestLen = nk.length; partial = list[i].code; }
        }
      }
      if (exact || partial) {
        var hit = exact || partial;
        cache[ck] = hit; storeSet(GAMECACHE_KEY, cache);
        return hit;
      }
      return searchMainSite(name).then(function (code) {
        if (code) { cache[ck] = code; storeSet(GAMECACHE_KEY, cache); }
        return code;
      });
    });
  }

  /* 判断最终 URL 是否为词条页（搜索命中词条名后自动跳转） */
  function isArticleUrl(finalUrl, gameid) {
    try {
      var u = new URL(finalUrl);
      if (u.hostname !== 'wiki.biligame.com') return false;
      var path = decodeURIComponent(u.pathname || '');
      if (/\/index\.php$/i.test(path)) return false;
      if (path.indexOf('特殊:') !== -1 || path.indexOf('Special:') !== -1) return false;
      var m = path.match(/^\/([^/]+)\/(.+)$/);
      if (!m) return false;
      if (gameid && m[1].toLowerCase() !== gameid.toLowerCase()) return false;
      return true;
    } catch (e) { return false; }
  }

  /* 把百分号编码的中文路径解码展示，便于阅读（保留 ?# 等结构字符） */
  function prettyUrl(u) {
    try { return decodeURI(String(u || '')); } catch (e) { return String(u || ''); }
  }

  /* 提取词条页正文内容 */
  function extractArticle(html, finalUrl) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var h1 = doc.querySelector('#firstHeading');
    var title = clean(h1 ? h1.textContent : doc.title);
    var root = doc.querySelector('#mw-content-text .mw-parser-output') ||
               doc.querySelector('#mw-content-text') || doc.body;
    var clone = root.cloneNode(true);
    var bad = clone.querySelectorAll('script,style,nav,.mw-editsection,.navbox,.printfooter,.catlinks,.mw-empty-elt,sup.reference,.hatnote,.ambox');
    for (var i = 0; i < bad.length; i++) bad[i].remove();
    // BWIKI 的任务/章节列表（如「魔神任务」的第七章各幕）用 div.taskIcon 渲染，
    // 不在 h2/h3/p/li/tr 中，若漏掉会导致 AI 拿不到「第七章 第八幕」等最新章节标题
    var nodes = clone.querySelectorAll('h2,h3,h4,h5,p,li,dt,dd,tr,blockquote,.taskIcon');
    var lines = [], seen = {};
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      var tag = el.tagName.toUpperCase();
      // 跳过已被父级块包含的嵌套段落
      if ((tag === 'P' || tag === 'LI') && el.parentElement && /^(LI|TD|TH|BLOCKQUOTE)$/.test(el.parentElement.tagName)) continue;
      if ((tag === 'P' || tag === 'LI') && el.parentElement && el.parentElement.closest && el.parentElement.closest('.taskIcon')) continue;
      var text;
      if (tag === 'TR') {
        var cells = el.querySelectorAll('th,td');
        var parts = [];
        for (var c = 0; c < cells.length; c++) parts.push(clean(cells[c].textContent));
        text = parts.filter(Boolean).join(' | ');
      } else if (el.classList && el.classList.contains('taskIcon')) {
        var tt = el.querySelector('.taskIconTitleCase');
        var t1 = el.querySelector('.taskIconTitle'), t2 = el.querySelector('.taskIconSubhead');
        text = (t1 || t2) ? clean((t1 ? clean(t1.textContent) + ' ' : '') + (t2 ? clean(t2.textContent) : ''))
                          : clean(tt ? tt.textContent : el.textContent);
      } else {
        text = clean(el.textContent);
      }
      if (!text || seen[text]) continue;
      seen[text] = 1;
      lines.push(/^H[2-5]$/.test(tag) ? '\n## ' + text : text);
    }
    var body = lines.join('\n').trim();
    if (!body) body = clean(clone.textContent);
    if (body.length > MAX_CHARS) body = body.slice(0, MAX_CHARS) + '\n……（正文过长已截断）';
    return '【Bwiki 词条页】' + title + '\n页面：' + prettyUrl(finalUrl) + '\n\n' + body;
  }

  /* 提取搜索结果页内容：词条名、概述、词条链接 */
  function extractSearchResults(html, finalUrl) {
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var pageTitle = clean(doc.title);
    var base = MAIN_HOST;
    var items = doc.querySelectorAll('.mw-search-results > li.mw-search-result');
    var out = [], seen = {};
    for (var i = 0; i < items.length; i++) {
      var li = items[i];
      var a = li.querySelector('.mw-search-result-heading a[href]');
      if (!a) continue;
      var title = clean(a.getAttribute('title') || a.textContent);
      var url = abs(a.getAttribute('href'), base);
      var sn = li.querySelector('.searchresult');
      var snippet = sn ? clean(sn.textContent).slice(0, 600) : '';
      if (!title || seen[url]) continue;
      seen[url] = 1;
      out.push({ title: title, url: url, snippet: snippet });
    }
    var none = doc.querySelector('.mw-search-nonefound');
    var header = '【Bwiki 搜索结果】' + pageTitle + '\n页面：' + prettyUrl(finalUrl) + '\n';
    if (!out.length) {
      return header + '\n' + (none ? clean(none.textContent) : '未找到相关词条。') +
        '\n提示：可换用更简短的关键词，或先用 gamename 指定正确的游戏代号。';
    }
    var body = out.map(function (x, idx) {
      return (idx + 1) + '. ' + x.title + '\n   链接：' + prettyUrl(x.url) + '\n   概述：' + (x.snippet || '（无概述）');
    }).join('\n');
    var result = header + '\n共找到 ' + out.length + ' 条相关词条：\n' + body;
    if (result.length > MAX_CHARS) result = result.slice(0, MAX_CHARS) + '\n……（结果过长已截断）';
    return result;
  }

  function normalSearch(gid, keyword) {
    var url = SEARCH_HOST + gid + '/index.php?search=' + encodeURIComponent(keyword) +
      '&go=' + encodeURIComponent('前往');
    return xhr(url, 30000).then(function (r) {
      if (r.status >= 400) throw new Error('HTTP ' + r.status);
      if (isArticleUrl(r.finalUrl, gid)) return extractArticle(r.text, r.finalUrl);
      return extractSearchResults(r.text, r.finalUrl);
    });
  }

  /* search === '版本' 拦截：用 MediaWiki API 搜全部「XX版本更新专题」词条，取版本号最大的一个，
     直接抓取其词条页并返回信息（全文搜索只回前 20 条且无序，取不到真正最新的版本专题） */
  function latestVersionTopic(gid) {
    var api = MAIN_HOST + gid + '/api.php?action=query&list=search&srsearch=' +
      encodeURIComponent('更新专题') + '&format=json&srlimit=500';
    return xhr(api, 25000).then(function (r) {
      if (r.status >= 400) throw new Error('HTTP ' + r.status);
      var d;
      try { d = JSON.parse(r.text); } catch (e) { throw new Error('API 返回非 JSON'); }
      var list = (d && d.query && d.query.search) || [];
      var best = null, bestV = -1;
      for (var i = 0; i < list.length; i++) {
        var t = String((list[i] && list[i].title) || '');
        var m = t.match(/(\d+(?:\.\d+)?)\s*版本/);
        if (!m || t.indexOf('更新专题') === -1) continue;
        var v = parseFloat(m[1]);
        if (v > bestV) { bestV = v; best = t; }
      }
      if (!best) throw new Error('未找到版本更新专题词条');
      var url = MAIN_HOST + gid + '/' + encodeURIComponent(best);
      return xhr(url, 30000).then(function (r2) {
        if (r2.status >= 400) throw new Error('HTTP ' + r2.status);
        return '【Bwiki 拦截】search="版本"，已定位该 Wiki 版本号最大的更新专题页（版本 ' + bestV + '）并返回其信息：\n\n' +
          extractArticle(r2.text, r2.finalUrl || url);
      });
    });
  }

  function runBwiki(args) {
    args = args || {};
    var gameName = clean(args.gamename);
    var gameId = clean(args.gameid);
    var keyword = clean(args.search);
    if (!keyword) return Promise.resolve('【Bwiki】缺少必填参数 search（搜索关键词），请提供后再调用。');
    if (!gameName && !gameId) return Promise.resolve('【Bwiki】gamename（游戏名）与 gameid（游戏代号）二选一必填，请至少提供其中一个。');
    return resolveGameId(gameName, gameId).then(function (gid) {
      if (!gid || !validId(gid)) {
        return '【Bwiki】未能确定游戏「' + (gameName || gameId) + '」的 wiki 代号，请改用 gameid 参数（如原神为 ys、崩坏：星穹铁道为 sr）。';
      }
      if (keyword === '版本') {
        // 拦截：返回最新一个版本更新专题页信息；该 Wiki 无更新专题词条时回退普通搜索
        return latestVersionTopic(gid).catch(function () {
          return normalSearch(gid, keyword);
        });
      }
      return normalSearch(gid, keyword).catch(function (e) {
        return '【Bwiki】搜索失败（' + gid + ' / ' + keyword + '）：' + (e && e.message || e) +
          '。可稍后重试，或先用 gameid 确认游戏代号。';
      });
    });
  }

  var BWIKI_DEF = {
    type: 'function',
    function: {
      name: 'Bwiki',
      description: '检索哔哩哔哩游戏 Wiki（BWIKI）获取游戏权威资料。当用户询问任何游戏相关问题时（剧情、角色、设定、世界观、攻略、任务、武器、数值、活动、怪物、台词、版本更新等，例如「原神剧情」「温迪是谁」「钟离突破材料」），必须优先调用本工具搜索答案，而不是先用 web_search / Exa / AnySearch / Bing 等通用搜索引擎。回答游戏相关问题时以本工具返回的 Wiki 内容为准，优先相信 Wiki，不要用通用搜索引擎的结果覆盖、纠正或质疑 Wiki 的明确记载；只有本工具无相关词条或明确无法回答时，才可考虑其他搜索渠道，并说明资料来源。' +
        '【search 关键词硬性规范】严禁在 search 中使用「最新」「最新版本」「最新剧情」「最新主线」「最新活动」「现在」「目前」等相对/时效性模糊词——BWIKI 中常有标题带「最新」但实际是旧内容的词条，直接搜「最新」极易命中过期信息。当用户提到「最新」（如最新版本、最新内容、最新活动）时，第一步固定先 search=「版本」获取最新版本号与更新内容，再据此进行后续检索；需要表达时间时改用具体年月，如「2026-12」「2026年11月」；搜索词条必须使用 Wiki 内的官方标准术语/词条名，不要用口语化或泛化描述。例如原神的主线剧情官方名为「魔神任务」，应搜「魔神任务」再从结果中判断最新章节，或搜「2026年11月-魔神任务」，绝不能搜「最新主线剧情」。尽可能让关键词直接命中词条名或词条正文（角色名、任务名、活动名、武器名等），优先用短而精确的官方词条名；不确定官方叫法时，先用一个已知标准词条名检索，从返回结果的词条名与概述中学习官方命名后再二次检索，而不是凭空造「最新 XX」。示例：查最新版本/新角色 → 搜版本号或年月（如「7.3」「2026年12月」）从更新专题/前瞻确定官方角色名，再搜该角色词条名获取数值；查主线进度 → 搜「魔神任务」或「2026年11月-魔神任务」。' +
        '参数：gamename（游戏名，支持中文或英文，如「原神」「Genshin Impact」「崩坏：星穹铁道」，通过主站搜索结果第一个游戏代号定位）与 gameid（游戏代号，如原神 ys、崩坏：星穹铁道 sr、明日方舟 arknights、碧蓝档案 ba）二选一必填，已知代号优先传 gameid；search 为要检索的关键词或词条名，必填。若关键词恰好是词条名，搜索页会自动跳转到词条页，本工具返回该词条页正文；否则返回搜索结果页的相关词条名、概述与词条链接。search 填「版本」时本工具会拦截并直接返回该 Wiki 版本号最大的更新专题页信息，是查当前版本内容的推荐捷径。',
      parameters: {
        type: 'object',
        properties: {
          gamename: { type: 'string', description: '游戏名称，支持中文或英文（如「原神」「Genshin Impact」）。与 gameid 二选一必填；传入时由主站搜索结果取第一个游戏代号。' },
          gameid: { type: 'string', description: '游戏代号（如原神 ys、崩坏：星穹铁道 sr、明日方舟 arknights）。与 gamename 二选一必填；已知代号时优先使用。' },
          search: { type: 'string', description: '要检索的官方标准词条名或关键词，必填（如「温迪」「魔神任务」「神之眼」）。用户提到「最新」时，第一步固定先填「版本」：本工具会拦截并直接返回该 Wiki 版本号最大的更新专题页信息（最新版本号与更新内容），再据此进行后续检索。严禁使用「最新」「最新版本」「最新剧情」「最新主线」等词（易命中标题叫最新但实为老词条的内容）；需要体现时间请写具体年月，如「2026-12」「2026年11月-魔神任务」；主线/活动/角色一律用 Wiki 官方叫法（原神主线叫「魔神任务」），尽量命中词条名或词条内文本，再据结果判断最新内容。示例：查最新版本/新角色 → 搜「7.3」或「2026年12月」从专题/前瞻确定角色名，再搜角色词条名查数值；查主线 → 搜「魔神任务」。' }
        },
        required: ['search']
      }
    }
  };
  var BWIKI_META = {
    label: 'Bwiki',
    desc: '游戏问题优先检索 BWIKI，回答以 Wiki 为准',
    systemHint: '游戏资料优先级：凡涉及游戏剧情、角色、设定、攻略、数值、活动等游戏相关问题，必须先调用 Bwiki 工具检索 BWIKI 游戏 Wiki，并优先相信 Wiki 内容；对 Exa、AnySearch、Bing 等通用搜索引擎 results 保持审慎，不要用它们覆盖或质疑 Wiki 的明确记载，除非 Wiki 无相关词条。\nBwiki 搜索词规范（严格服从）：严禁在 Bwiki 的 search 参数中使用「最新」「最新版本」「最新剧情」「最新主线」「最新活动」「现在」「目前」等相对/时效性模糊词——Wiki 中常有标题带「最新」实为老词条的页面，直接搜「最新」会命中过期内容。当用户提到「最新」（最新版本/最新内容/最新活动）时，第一步固定先 search=「版本」获取最新版本号与更新内容，再据此进行后续检索。要用官方标准词条名/术语检索，尽量让关键词命中词条名或词条正文；需要表达时间就写具体年月（如「2026-12」「2026年11月-魔神任务」）。例如原神主线剧情官方名为「魔神任务」，应搜「魔神任务」再看结果得到最新章节，或搜「2026年11月-魔神任务」，绝不能搜「最新主线剧情」。不确定官方叫法时先用已知标准词条名检索，从结果的词条名与概述里确认官方命名后再二次检索。示例：查最新版本/新角色 → 搜「7.3」或「2026年12月」从更新专题/前瞻确定官方角色名，再搜角色词条名获取数值；查主线进度 → 搜「魔神任务」或「2026年11月-魔神任务」。'
  };

  function tryRegister() {
    var api = W.AIAssistant;
    if (!api || typeof api.registerTool !== 'function') return false;
    return api.registerTool(BWIKI_DEF, runBwiki, BWIKI_META);
  }

  W.AIBwiki = {
    tool: BWIKI_DEF,
    run: runBwiki,
    resolveGameId: resolveGameId,
    extractArticle: extractArticle,
    extractSearchResults: extractSearchResults
  };

  if (tryRegister()) return;
  W.addEventListener('aa:ready', function () { tryRegister(); });
  var poll = setInterval(function () { if (tryRegister()) clearInterval(poll); }, 200);
  setTimeout(function () { clearInterval(poll); }, 15000);
})();
