// ==UserScript==
// @name         AI 网页助手 Pro（Via / 移动端）
// @namespace    https://workbuddy.cn/ai-assistant
// @version      2.8.4
// @description  悬浮球 AI 面板：液态玻璃 / 思考过程 / 流式输出 / MD+公式 / 工具折叠 / 多会话 / 多厂商 / 多搜索渠道 / 拓展管理 / 跨页续接 / 上下文压缩 / 记忆焚化工
// @author       WorkBuddy
// @match        http://*/*
// @match        https://*/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @run-at       document-end
// @noframes
// ==/UserScript==

/*
 * AI 网页助手 Pro v2.1
 * - 悬浮球拖拽逻辑对齐 hxtx-hi/Genshin-Wiki-Beautify（毛玻璃球 + 容器定位 + 阈值区分点击 + 坐标持久化 + 边界限制）
 * - 整体界面改为液态玻璃白色透明效果
 * - 思考行：思考中显示「思考中…」，完成显示「已思考」，点击可展开思考过程（思考中也可展开）
 * - 流式输出（SSE），失败自动回退打字机模拟；思考过程 reasoning_content 同步渲染
 * - Markdown + LaTeX 公式、工具调用折叠成一行、网页注入开关、多厂商预设、模型管理、Exa 免费无密钥搜索
 * - v2.2：AI 调用跳转/点击类工具换页后，持久化标记 + 恢复悬浮球状态 + 新页自动续接回答（网页注入开启则注入新页内容）
 * - v2.2：悬浮球图标改为斜体粗体「AI」，不再沿用原神美化的菱形
 * - v2.4.2：上下文硬预算 / 压缩触发阈值开放自定义（设置→上下文管理，适配千问 262k 等大窗口模型）
 * - v2.4.3：内置 URL 转换器（AI 跳转含中文网址自动编码，不再手写错）；停止输出按钮（生成中发送键变停止键）；修复模拟点击从未真正触发点击事件的 bug
 * - v2.4.4：修复拖慢宿主网页加载的问题——KaTeX 改为按需懒加载 + 多 CDN 源回退 + 超时放弃，不再在页面加载阶段请求 jsdelivr（大陆访问挂起会推迟整页 load 事件）
 * - v2.4.5：自动注入网页内容改为「提问前 / 换页续接后先真实 tool call 一次 read_page」，结果落盘为标准对话历史；移除 pageSnapshot 避免覆盖注入内容
 * - v2.5.0：read_page 递归覆盖 Shadow DOM / 同源 iframe（修复 MSN 新闻读不出）；click_element 修复 target=_blank 新标签页不续接（Bing 搜索结果点不动）；新增 fetch_page / type_input / screenshot_page（长截图自动隐藏弹窗）；网页搜索可关闭；设置拆分为基础/模型服务/搜索服务/上下文管理四板块
 * - v2.5.1：工具失败由「强制移除 tools 硬熔断」改为「系统提示词软引导」——告知 AI 调用失败可能是正常现象，如实告诉用户即可，无需反复调用方法，不剥夺工具调用权
 * - v2.5.2：长截图改为多模态图片返回给 AI 查看（压缩 JPEG data URL 附在 tool 消息的 content 数组，模型可直接观察页面视觉排版）；UI 展开显示缩略图，token 估算排除 base64
 * - v2.5.3：截图删除 HTML 注释节点修复 wiki.biligame.com 等含 "--" 注释页的 SVG 解析失败，改为分段截图保持原宽可读；截图 base64 不落盘避免撑爆存储致插件不加载；resume 标记记录 fromUrl + pagehide/pageshow 守卫，修复手动返回原页再跳一次
 * - v2.5.4：修复长截图混入 AI 面板（克隆 DOM 后清除行内 style 会抹掉 #aa-wrap 的 display:none，导致全屏半透明玻璃面板渲染进截图）；改为从克隆 DOM 中直接移除 #aa-wrap 节点
 * - v2.5.5：长截图内联页面图片——用 GM_xmlhttpRequest 跨域把 img 转成 data URL 后写入克隆 DOM，章节插图/图标不再丢失；SVG 必须用 data: URI 加载（Blob URL 含 foreignObject 会污染 canvas）
 * - v2.5.6：修复回答与跳转后极端卡顿——read_page 不再逐元素调 innerText（上千次强制重排），改为定位主内容容器整体读取；流式输出只增量更新当前回答框，不再每 token 全量重建历史；read_page/fetch_page 优先主内容容器并隐藏导航侧边栏等噪音，解决原神 wiki 抓回整页菜单不含正文；恢复「自动注入网页内容」开关并在底部增加「读网页」快捷开关
 * - v2.7.0：桌面分屏夹逼——缩窄 html 后，用 100vw / position:fixed / 固定 margin 按原视口布局的站点（Bing、MSN 等）
 *         会伸到右侧面板下；分屏时临时把越界元素限宽到左屏宽度并归零负 right / 越界 margin-left，关闭时完整还原
 * - v2.6.9：界面逻辑优化——竖屏布局（≤600px）打开面板时临时禁用双指缩放（改写 viewport meta + gesturestart），关闭恢复原网页；桌面端由右下浮窗改为左右分屏（左侧原网页、右侧竖屏窄栏 AI 面板），关闭恢复；横竖屏/窗口尺寸变化实时切换；长截图同步区间临时移除布局类避免截成窄栏
 * - v2.6.8：修复压缩阈值被硬预算 80% 钳位（设 161k 实际只生效 19.2k）——改为以阈值为准自动抬高硬预算；压缩后在会话级 archive 保留原文，摘要卡「查看原文」可展开，新增 recall_archive 工具供 AI 按关键词召回（归档原文不进 API 上下文/token 估算）
 * - v2.8.4：系统提示词加入每次提问实时生成的本地时间（含星期与 UTC 时区偏移），
 *        并提示 AI 涉及今天/昨天/本周/今年等相对时间或时效性信息时以此为准，不再凭训练记忆猜测日期
 * - v2.8.3：修复搜狗微信返回空结果——旧入口 weixin.sogou.com/weixin?type=2 返回 0 字节，
 *        改用移动版 m.sogou.com/iweixin?tab=weixin_vertical&query={q}（tab 参数必需，其余 s_from/sourceid/sessiontime 可省），
 *        按 article.result-card 解析标题、摘要、公众号与日期，可拿到 50~60 条真实结果
 * - v2.8.2：修复 AnySearch（免费/带 Key）返回空结果——真实响应结构为 {code:0,data:{results:[...]}}，
 *        旧版读取顶层 d.results 导致始终解析出 0 条；改为优先读 d.data.results 并兼容顶层，摘要字段兼容 content/text
 * - v2.8.1：修复百度/百度百科/搜狗微信返回空结果——百度改按移动版 h3 解析并放行 m.baidu.com 结果跳转外链、
 *        百度百科 302 词条页改按标题+meta 描述直达解析、搜狗微信补 Referer 并给空页面明确错误与自动回退；
 *        source 现可指定任意已启用的搜索渠道或引擎，web_search 描述与 source 参数说明动态列出已开启渠道/引擎及 ID
 * - v2.8.0：上下文压缩改为「原文照常显示 + 压缩边界一条细线写已压缩上下文」——不再把旧消息替换成摘要卡，
 *        对话界面完整保留原文，仅以 compactCut 标记边界；压缩摘要请求与继续生成请求并发发出，不再等待压缩完成；
 *        设置→上下文新增「最近多少 % 上下文不压缩」（按 token 占比保护尾部）
 * - v2.7.7：修复「顶栏显示 55k/120k 却提前触发上下文压缩」——压缩判定与顶栏显示统一取 buildMessages 的真实 API 上下文估算；
 *         token 估算只统计实际发往 API 的字段，排除 assistant.tools 工具结果 UI 副本的重复计数，避免估算翻倍误触发压缩
 * - v2.7.6：外部工具注册支持 meta.systemHint，启用的拓展可向系统提示追加领域偏好（配套「Bwiki 拓展」：游戏相关问题优先相信 Bwiki Wiki）
 * - v2.7.5：修复嵌入设置页的拓展标签空白（pane 高度归零）；新对话图标改规整方框加号并禁止空对话下重复新建；搜索渠道改为多选并按优先级串行尝试，搜索引擎多选优先级可调，web_search 动态向 AI 声明已开启渠道与引擎
 * - v2.7.4：新对话按钮移到主界面设置键左侧；设置新增「拓展管理」标签页（清空指定拓展数据 / 调整拓展按钮顺序 / 将拓展按钮移到设置作为标签页）；
 *         搜索渠道新增 AnySearch（免费/带 Key）与「网络搜索引擎」（百度/谷歌/必应/搜狗微信/有道词典/百度百科/必应国际/自定义多选，抓网页解析结果，AI 可用 source 指定来源）
 * - v2.7.3：上下文阈值输入支持 161k / 161ktk 等简写并显式显示生效阈值——此前输入框为 number 类型，填「161k」会被浏览器清空并在保存时静默回退到 16000，导致误以为设了 161k 却很早压缩；顶栏用量同步显示当前压缩阈值，便于核对；压缩触发与模型窗口无关，只取决于本地 compactAt
 * - v2.7.2：悬浮球出格自动回归——每次加载页面（及窗口尺寸变化）检测悬浮球是否完整在视口内，若因跨分辨率/跨设备同步坐标导致出格，自动夹回最近的屏幕边缘内部并写回持久化坐标
 * - v2.7.1：外部工具支持即时注销与设置页热刷新——新增 unregisterTool(name)，registerTool / unregisterTool 派发 aa-tools-updated 事件，设置页打开时自动刷新工具开关列表（配套「自定义工具拓展」：AI 可创建/编辑/删除工具，新增后立即生效无需刷新页面）
 * - v2.6.1：开放外部工具注册接口——附属脚本可通过 window.AIAssistant.registerTool(def, exec, meta) 注入自定义工具（自动进入工具列表 / 设置→工具开关页 / 执行与展示链路，工具结果含 images 字段自动走多模态、含 wsFile 字段自动渲染文件卡片）；暴露 captureScreenshot 长截图能力供附属脚本复用；UI 就绪后派发 aa:ready 事件（配套「文件与工作区拓展」附属脚本：持久化工作区 + 文本/Office/图片读写工具 + 用户上传下载查看）
 * - v2.6.0：设置新增「工具」标签页（8 个工具逐项开关，关闭后不再注入给 AI）；思考与工具调用展示对齐 DeepSeek Harness Web UI——思考为灰色斜体「思考中…」微光动画 /「已深度思考（用时 Xs）」可折叠，工具为终端风卡片行 ⏺ 工具名(参数摘要) + 状态点（执行中旋转 / 成功绿 / 失败红）+ 用时；输入区新增「+」按钮可附加图片与文件（图片多模态发给模型、文本文件内容并入提问）；所有下拉菜单全部自写（通用自定义下拉组件替换思考深度 / 服务商预设 / 搜索服务三处原生 select）
 * - v2.5.8：设置弹窗改为固定尺寸白色弹层（手机底部弹出 / 桌面居中）+ 左侧导航 + 36×20 药丸开关（风格对齐 aichat，主题色仅作强调色）；删除设置页所有括号说明与冗余提示文案，取消/保存按钮合并为右上角 ✕ 保存并关闭；整体界面改为白色实底风格（面板/头部/消息区/输入区/抽屉），AI 气泡浅灰实底；修复设置 ✕ 图标无描边不可见的问题；关闭态面板/悬浮球挂 visibility:hidden 彻底移出合成层，渲染缓存 _ghtml/_gsig 不再随持久化落盘（空闲卡顿优化）
 * - v2.5.7：修复长上下文界面卡顿——持久化改为 180ms 防抖 + 关键点强制落盘（避免每个工具结果全量双写 GM/localStorage）；已定稿历史消息缓存渲染 HTML + 前缀 DOM 复用（只重建变化部分）；工具详情与截图 base64 改为展开时按需生成；流式增量按帧节流；Markdown 列表正则改线性扫描消除 O(n²) 回溯
 */
(function () {
  'use strict';

  var W = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
  var NS = 'aiwebassist_';

  /* ============ 厂商预设 ============ */
  var PRESETS = [
    { id: 'deepseek', name: 'DeepSeek', baseURL: 'https://api.deepseek.com', models: ['deepseek-chat', 'deepseek-reasoner'] },
    { id: 'aliyun', name: '阿里云百炼', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1', models: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'deepseek-v3'] },
    { id: 'openrouter', name: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', models: ['deepseek/deepseek-chat', 'openai/gpt-4o-mini', 'qwen/qwen3-235b-a22b'] },
    { id: 'doubao', name: '豆包·火山方舟', baseURL: 'https://ark.cn-beijing.volces.com/api/v3', models: ['doubao-seed-2-2-turbo-261215', 'deepseek-v3-1-250821'] },
    { id: 'modelscope', name: '魔搭社区', baseURL: 'https://api-inference.modelscope.cn/v1', models: ['Qwen/Qwen3-235B-A22B', 'deepseek-ai/DeepSeek-V3'] },
    { id: 'openai', name: 'OpenAI', baseURL: 'https://api.openai.com/v1', models: ['gpt-4o-mini', 'gpt-4o'] },
    { id: 'zhipu', name: '智谱 GLM', baseURL: 'https://open.bigmodel.cn/api/paas/v4', models: ['glm-4-plus', 'glm-4-air'] },
    { id: 'kimi', name: 'Kimi 月之暗面', baseURL: 'https://api.moonshot.cn/v1', models: ['moonshot-v1-8k', 'moonshot-v1-32k'] },
    { id: 'siliconflow', name: '硅基流动', baseURL: 'https://api.siliconflow.cn/v1', models: ['deepseek-ai/DeepSeek-V3', 'Qwen/Qwen3-8B'] },
    { id: 'baidu', name: '百度千帆', baseURL: 'https://qianfan.baidubce.com/v2', models: ['ernie-4.0-8k', 'deepseek-v3'] },
    { id: 'hunyuan', name: '腾讯混元', baseURL: 'https://api.hunyuan.cloud.tencent.com/v1', models: ['hunyuan-turbo', 'hunyuan-standard'] },
    { id: 'custom', name: '自定义', baseURL: '', models: [] }
  ];

  var DEFAULT_CONFIG = {
    preset: 'deepseek',
    baseURL: 'https://api.deepseek.com',
    apiKey: '',
    model: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    thinking: true,
    thinkDepth: 'medium',
    injectPage: false,
    searchProvider: 'exa-free',
    searchChannels: ['exa-free'],
    exaKey: '',
    anysearchKey: '',
    selectedEngines: ['baidu'],
    customEngines: [],
    extMgr: { order: [], placement: {} },
    useStream: true,
    enableWebSearch: true,
    autoCompact: true,
    ctxBudget: 24000,
    compactAt: 16000,
    compactKeepPct: 20,
    cremator: false,
    toolToggles: {},
    theme: 'teyvat'
  };

  /* 上下文参数：可自定义（大窗口模型如千问 262k 可调大），带值域约束。
     以用户设定的「压缩触发阈值」为准：若阈值高于硬预算的 80%，自动抬高硬预算而非压低阈值，
     否则设置 161k 会被默认 24k 预算钳到 19.2k 提前压缩。 */
  function ctxParams(cfg) {
    var compactAt = Math.round(+cfg.compactAt) || 16000;
    if (compactAt < 2000) compactAt = 2000;
    if (compactAt > 999999) compactAt = 999999;
    var budget = Math.round(+cfg.ctxBudget) || 24000;
    if (budget < 4000) budget = 4000;
    if (budget > 999999) budget = 999999;
    var minBudget = Math.ceil(compactAt / 0.8); // 阈值为预算的 80%，留出生成空间
    if (budget < minBudget) budget = Math.min(minBudget, 999999);
    return { budget: budget, compactAt: compactAt };
  }
  /* 解析上下文数值输入：支持 161000 / 161k / 161ktk / 161K 等写法，返回 token 数或 NaN */
  function parseTkInput(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase().replace(/[\s,_]/g, '');
    if (!s) return NaN;
    var m = /^(\d+(?:\.\d+)?)(k|kt|ktk|tk|ttk)?$/.exec(s);
    if (!m) return NaN;
    var n = parseFloat(m[1]);
    if (m[2]) n *= 1000;
    return Math.round(n);
  }

  /* 主题配色：参考 hxtx-hi/Genshin-Wiki-Beautify 的配色方案 */
  var THEMES = {
    teyvat:    { name: '提瓦特', c1: '#5b8cff', c2: '#a06bff', c3: '#ffd76a' },
    liyue:     { name: '璃月',   c1: '#c8913a', c2: '#8c5a1e', c3: '#ffe6a8' },
    mond:      { name: '蒙德',   c1: '#4fb486', c2: '#2f7d6b', c3: '#c9f5df' },
    inazuma:   { name: '稻妻',   c1: '#a05ce0', c2: '#e05c9c', c3: '#f3ccff' },
    fontaine:  { name: '枫丹',   c1: '#3d9be9', c2: '#5ad0d8', c3: '#bfefff' },
    natlan:    { name: '纳塔',   c1: '#e8643c', c2: '#f0a13c', c3: '#ffd9b8' },
    snezhnaya: { name: '至冬',   c1: '#7f9fc9', c2: '#b9d4ea', c3: '#eaf4ff' }
  };
  function hex2rgba(hex, a) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.slice(0,2),16), g = parseInt(h.slice(2,4),16), b = parseInt(h.slice(4,6),16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  /* ============ 存储层（跨页持久化，含悬浮球坐标） ============ */
  var Store = {
    get: function (key, def) {
      try {
        if (typeof GM_getValue !== 'undefined') {
          var v = GM_getValue(NS + key, undefined);
          if (v !== undefined && v !== null) return v;
        }
      } catch (e) {}
      try {
        var raw = W.localStorage.getItem(NS + key);
        return raw === null ? def : JSON.parse(raw);
      } catch (e) { return def; }
    },
    set: function (key, val) {
      try { if (typeof GM_setValue !== 'undefined') GM_setValue(NS + key, val); } catch (e) {}
      try { W.localStorage.setItem(NS + key, JSON.stringify(val)); } catch (e) {}
    }
  };

  function getConfig() {
    var c = Store.get('config', null);
    if (!c || typeof c !== 'object') c = {};
    for (var k in DEFAULT_CONFIG) if (!(k in c)) c[k] = DEFAULT_CONFIG[k];
    if (!Array.isArray(c.searchChannels)) c.searchChannels = c.searchProvider ? [c.searchProvider] : ['exa-free'];
    if (!Array.isArray(c.selectedEngines)) c.selectedEngines = ['baidu'];
    if (!Array.isArray(c.customEngines)) c.customEngines = [];
    return c;
  }
  function saveConfig(c) { Store.set('config', c); }

  /* 应用主题配色到悬浮球面板（CSS 变量） */
  function applyTheme() {
    var wrap = document.getElementById('aa-wrap');
    if (!wrap) return;
    var cfg = getConfig();
    var t = THEMES[cfg.theme] || THEMES.teyvat;
    var s = wrap.style;
    s.setProperty('--aa-c1', t.c1);
    s.setProperty('--aa-c2', t.c2);
    s.setProperty('--aa-c1-light', t.c1);
    s.setProperty('--aa-c2-dark', t.c2);
    s.setProperty('--aa-c1-rgb', hex2rgba(t.c1, 0).match(/\d+/g).slice(0,3).join(','));
    s.setProperty('--aa-c2-rgb', hex2rgba(t.c2, 0).match(/\d+/g).slice(0,3).join(','));
    s.setProperty('--aa-soft-rgb', mixRGB(t.c1, 255, 255, 255, 0.14));
    s.setProperty('--aa-border-rgb', mixRGB(t.c1, 255, 255, 255, 0.28));
  }
  function mixRGB(hex, r2, g2, b2, ratio) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    var r = parseInt(h.slice(0,2),16), g = parseInt(h.slice(2,4),16), b = parseInt(h.slice(4,6),16);
    return [Math.round(r+(r2-r)*ratio), Math.round(g+(g2-g)*ratio), Math.round(b+(b2-b)*ratio)].join(',');
  }

  function uid() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function newConversation() { return { id: uid(), title: '新对话', messages: [], createdAt: Date.now(), updatedAt: Date.now() }; }
  function getConversations() {
    var list = Store.get('conversations', null);
    if (!Array.isArray(list) || !list.length) { list = [newConversation()]; Store.set('conversations', list); }
    return list;
  }
  /* 持久化时剥离截图 base64：图片只作为当轮多模态内容留在内存，不写入 GM/localStorage，
     否则几张长截图的 base64 会撑爆存储配额，导致后续页面脚本读取/写入异常甚至不加载。 */
  function cleanMsg(m) {
    var o = {};
    // 剥离图片与运行期缓存字段（_ghtml/_gsig 渲染缓存可能达数 MB，落盘会拖慢序列化与启动解析）
    for (var k in m) if (k !== 'image' && k !== 'images' && k.charAt(0) !== '_') o[k] = m[k];
    return o;
  }
  function stripImages(list) {
    return list.map(function (c) {
      return {
        id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt,
        crematorium: c.crematorium,
        // 压缩边界与摘要（原文仍完整留在 messages 中供界面显示，仅 API 上下文以摘要替代）
        compactCut: c.compactCut, compactSummary: c.compactSummary,
        // 压缩归档原文：随会话落盘，供页面展开查看与 AI 召回，但同样剥离图片 base64
        archive: (c.archive || []).map(function (a) {
          return { id: a.id, count: a.count, ts: a.ts, messages: (a.messages || []).map(cleanMsg) };
        }),
        messages: (c.messages || []).map(cleanMsg)
      };
    });
  }
  function saveConversations(list) { Store.set('conversations', stripImages(list)); }

  var conversations = getConversations();
  var currentId = Store.get('currentId', conversations[0].id);
  if (!conversations.some(function (c) { return c.id === currentId; })) currentId = conversations[0].id;
  function currentConv() {
    for (var i = 0; i < conversations.length; i++) if (conversations[i].id === currentId) return conversations[i];
    return conversations[0];
  }
  /* 持久化防抖：工具循环 / 流式轮次里每个工具结果都会调用 persist()，上下文长时
     每次全量 JSON 序列化 + GM/localStorage 双写会同步阻塞主线程造成界面卡顿。
     合并为一帧后的单次写入，并在页面离开、跳转续接、停止生成等关键点强制 flush。 */
  var _persistTimer = null, _persistDirty = false;
  function flushPersist() {
    if (_persistTimer) { clearTimeout(_persistTimer); _persistTimer = null; }
    if (!_persistDirty) return;
    _persistDirty = false;
    saveConversations(conversations);
    Store.set('currentId', currentId);
  }
  function persist() {
    _persistDirty = true;
    if (_persistTimer) return;
    _persistTimer = setTimeout(flushPersist, 180);
  }

  /* 页面实例守卫：pagehide（含进入 bfcache）后本页所有挂起的跳转/续接定时器一律作废，
     避免用户手动返回原页时，旧页残留的 setTimeout 重放导致「再跳一次」循环。 */
  var LEAVING = false;
  W.addEventListener('pagehide', function () { LEAVING = true; flushPersist(); });
  W.addEventListener('pageshow', function (e) {
    if (e.persisted) {
      // 从 bfcache 恢复（多为浏览器后退）：本页重新可用，但用户主动离开过，
      // 视为放弃自动续接任务，清除标记，避免旧上下文「再跳一次」。
      LEAVING = false;
      try { GM_setValue(NS + 'resume', null); } catch (err) {}
      try { W.localStorage.setItem(NS + 'resume', 'null'); } catch (err) {}
      GEN.aborted = true; // 中止离开前可能仍在进行的生成/工具循环
    }
  });

  /* ============ 网络请求 ============ */
  /* 全局生成状态：停止输出用（aborted 标志 + 当前请求的 AbortController） */
  var GEN = { aborted: false, ctrl: null, compacting: false };

  function httpRequest(opts) {
    return new Promise(function (resolve, reject) {
      if (typeof GM_xmlhttpRequest !== 'undefined') {
        var req = GM_xmlhttpRequest({
          method: opts.method || 'GET', url: opts.url,
          headers: opts.headers || {}, data: opts.data, timeout: opts.timeout || 90000,
          onload: function (r) { resolve({ status: r.status, text: r.responseText, headers: r.responseHeaders || '', finalUrl: r.finalUrl || '' }); },
          onerror: function () { reject(new Error('网络错误')); },
          ontimeout: function () { reject(new Error('请求超时')); }
        });
        if (opts.signal && opts.signal.addEventListener) {
          opts.signal.addEventListener('abort', function () { try { req.abort(); } catch (e) {} });
        }
      } else {
        fetch(opts.url, { method: opts.method || 'GET', headers: opts.headers || {}, body: opts.data, signal: opts.signal })
          .then(function (r) { return r.text().then(function (t) { resolve({ status: r.status, text: t, headers: '', finalUrl: r.url || '' }); }); })
          .catch(function (e) { reject(e); });
      }
    });
  }
  function normalizeBase(base) {
    base = (base || '').trim().replace(/\/+$/, '');
    return base.replace(/\/chat\/completions$/, '');
  }

  /* ============ 流式聊天（SSE，含思考过程，可中途停止） ============ */
  function streamChat(payload, cfg, onDelta, onReasoning) {
    var url = normalizeBase(cfg.baseURL) + '/chat/completions';
    var headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey };
    if (cfg.preset === 'openrouter') headers['HTTP-Referer'] = location.origin;
    if (typeof AbortController === 'function') GEN.ctrl = new AbortController();
    var signal = GEN.ctrl ? GEN.ctrl.signal : undefined;

    function fallback() {
      return httpRequest({ method: 'POST', url: url, headers: headers, data: JSON.stringify(payload), signal: signal })
        .then(function (r) {
          var j;
          try { j = JSON.parse(r.text); } catch (e) { throw new Error('接口返回非 JSON：' + r.text.slice(0, 160)); }
          if (j.error) throw new Error(j.error.message || '接口错误');
          var msg = (j.choices && j.choices[0] && j.choices[0].message) || {};
          var full = msg.content || '';
          var reasoning = msg.reasoning_content || msg.reasoning || '';
          if (reasoning) onReasoning(reasoning);
          return typeWriter(full, onDelta).then(function () {
            return { content: full, toolCalls: msg.tool_calls || [], reasoning: reasoning };
          });
        });
    }

    if (!cfg.useStream || typeof fetch !== 'function') return fallback();

    return new Promise(function (resolve, reject) {
      var settled = false;
      fetch(url, { method: 'POST', headers: headers, body: JSON.stringify(payload), signal: signal })
        .then(function (resp) {
          if (!resp.ok) return resp.text().then(function (t) { throw new Error('HTTP ' + resp.status + '：' + t.slice(0, 200)); });
          if (!resp.body || !resp.body.getReader) throw new Error('流式不可用');
          var reader = resp.body.getReader();
          var decoder = new TextDecoder('utf-8');
          var buf = '', content = '', reasoningText = '', toolCalls = [];

          function handleLine(line) {
            line = line.trim();
            if (!line || line.indexOf('data:') !== 0) return;
            var data = line.slice(5).trim();
            if (!data || data === '[DONE]') return;
            var j;
            try { j = JSON.parse(data); } catch (e) { return; }
            if (j.error) throw new Error(j.error.message || '接口错误');
            var ch = j.choices && j.choices[0];
            if (!ch) return;
            var delta = ch.delta || {};
            var rd = delta.reasoning_content || delta.reasoning || (ch.message && ch.message.reasoning_content);
            if (rd) { reasoningText += rd; onReasoning(reasoningText); }
            if (delta.content) { content += delta.content; onDelta(content); }
            if (delta.tool_calls) {
              delta.tool_calls.forEach(function (tc) {
                var idx = (tc.index != null) ? tc.index : 0;
                if (!toolCalls[idx]) toolCalls[idx] = { id: '', type: 'function', function: { name: '', arguments: '' } };
                if (tc.id) toolCalls[idx].id = tc.id;
                if (tc.function) {
                  if (tc.function.name) toolCalls[idx].function.name += tc.function.name;
                  if (tc.function.arguments) toolCalls[idx].function.arguments += tc.function.arguments;
                }
              });
            }
          }

          function pump() {
            return reader.read().then(function (res) {
              if (res.done) {
                buf.split('\n').forEach(handleLine);
                toolCalls = toolCalls.filter(Boolean);
                settled = true;
                resolve({ content: content, toolCalls: toolCalls, reasoning: reasoningText });
                return;
              }
              buf += decoder.decode(res.value, { stream: true });
              var lines = buf.split('\n');
              buf = lines.pop();
              lines.forEach(handleLine);
              if (GEN.aborted) { // 用户停止：立即结束流，保留已生成内容
                try { reader.cancel(); } catch (e) {}
                settled = true;
                resolve({ content: content, toolCalls: [], reasoning: reasoningText, aborted: true });
                return;
              }
              return pump();
            });
          }
          return pump();
        })
        .catch(function (e) {
          if (GEN.aborted || (e && e.name === 'AbortError')) {
            if (!settled) { settled = true; resolve({ content: '', toolCalls: [], reasoning: '', aborted: true }); }
            return;
          }
          if (!settled) { settled = true; fallback().then(resolve, reject); }
        });
    });
  }

  function typeWriter(full, onDelta) {
    return new Promise(function (resolve) {
      var i = 0;
      function step() {
        if (GEN.aborted) { resolve(); return; }
        i = Math.min(full.length, i + Math.max(2, Math.ceil(full.length / 120)));
        onDelta(full.slice(0, i));
        if (i < full.length) setTimeout(step, 16);
        else resolve();
      }
      step();
    });
  }

  /* ============ 搜索实现 ============ */
  function exaFreeSearch(query, numResults) {
    var BASE = 'https://mcp.exa.ai/mcp';
    var H = { 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream' };
    function parseSSE(text) {
      var out = '';
      text.split('\n').forEach(function (l) {
        l = l.trim();
        if (l.indexOf('data:') === 0) out += l.slice(5).trim();
      });
      try { return JSON.parse(out); } catch (e) { return null; }
    }
    return httpRequest({
      method: 'POST', url: BASE, headers: H,
      data: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'ai-assistant', version: '2.1' } } })
    }).then(function (r) {
      var sid = '';
      (r.headers || '').split('\n').forEach(function (h) {
        if (h.toLowerCase().indexOf('mcp-session-id:') === 0) sid = h.split(':').slice(1).join(':').trim();
      });
      var h2 = Object.assign({}, H);
      if (sid) h2['Mcp-Session-Id'] = sid;
      h2['MCP-Protocol-Version'] = '2024-11-05';
      return httpRequest({
        method: 'POST', url: BASE, headers: h2,
        data: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call',
          params: { name: 'web_search_exa', arguments: { query: query, objective: '找到与查询最相关、信息最新的网页并给出关键内容', numResults: numResults || 5 } } })
      });
    }).then(function (r) {
      var j = parseSSE(r.text);
      var text = '';
      if (j && j.result && j.result.content) {
        j.result.content.forEach(function (c) { if (c.type === 'text') text += c.text + '\n'; });
      }
      if (!text && j) text = JSON.stringify(j).slice(0, 3000);
      return JSON.stringify({ success: true, provider: 'Exa（免费无密钥）', results: text.trim() });
    }).catch(function (e) {
      return JSON.stringify({ success: false, error: 'Exa 免费搜索失败：' + e.message });
    });
  }

  function exaKeySearch(query, numResults, key) {
    return httpRequest({
      method: 'POST', url: 'https://api.exa.ai/search',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      data: JSON.stringify({ query: query, numResults: numResults || 5, type: 'auto', contents: { text: true, highlights: true } })
    }).then(function (r) {
      var d = JSON.parse(r.text);
      var results = (d.results || []).map(function (x) {
        return { title: x.title || '', url: x.url || '', snippet: (x.text || (x.highlights || []).join(' ')).slice(0, 600) };
      });
      return JSON.stringify({ success: true, provider: 'Exa API', results: results });
    }).catch(function (e) { return JSON.stringify({ success: false, error: 'Exa 搜索失败：' + e.message }); });
  }

  function ddgSearch(query, numResults) {
    return httpRequest({
      method: 'GET', url: 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query),
      headers: { 'User-Agent': 'Mozilla/5.0' }
    }).then(function (r) {
      var doc = new DOMParser().parseFromString(r.text, 'text/html');
      var nodes = doc.querySelectorAll('.result');
      var results = [];
      for (var i = 0; i < nodes.length && i < (numResults || 5); i++) {
        var a = nodes[i].querySelector('.result__a');
        var s = nodes[i].querySelector('.result__snippet');
        if (a) results.push({ title: a.textContent.trim(), url: a.href, snippet: s ? s.textContent.trim().slice(0, 400) : '' });
      }
      return JSON.stringify({ success: true, provider: 'DuckDuckGo（免费无密钥）', results: results });
    }).catch(function (e) { return JSON.stringify({ success: false, error: 'DDG 搜索失败：' + e.message }); });
  }

  /* ============ 搜索渠道：AnySearch 与网络搜索引擎（抓网页解析结果） ============ */
  var SEARCH_ENGINES = [
    { id: 'baidu',        name: '百度',     url: 'https://www.baidu.com/s?wd={q}' },
    { id: 'google',       name: '谷歌',     url: 'https://www.google.com/search?q={q}' },
    { id: 'bing',         name: '必应',     url: 'https://www.bing.com/search?q={q}' },
    { id: 'sogou_weixin', name: '搜狗微信', url: 'https://m.sogou.com/iweixin?tab=weixin_vertical&query={q}' },
    { id: 'youdao',       name: '有道词典', url: 'https://dict.youdao.com/result?word={q}&lang=en' },
    { id: 'baike',        name: '百度百科', url: 'https://baike.baidu.com/search/word?word={q}' },
    { id: 'bing_en',      name: '必应国际', url: 'https://www.bing.com/search?q={q}&setlang=en-US&cc=US' }
  ];
  var ENGINE_SELECTORS = {
    baidu:        '#content_left .result, #content_left .c-container',
    google:       'div.MjjYud, div.g, div.tF2Cxc',
    bing:         'li.b_algo',
    bing_en:      'li.b_algo',
    sogou_weixin: 'article.result-card',
    youdao:       '.trans-container, #phrsListTab, .trans-wrapper',
    baike:        '.search-result-item, .result-item, .para, .lemma-summary'
  };
  function allEngines(cfg) {
    var list = SEARCH_ENGINES.slice();
    var customs = (cfg && cfg.customEngines) || [];
    for (var i = 0; i < customs.length; i++) {
      var c = customs[i];
      if (c && c.name && c.url) list.push({ id: c.id || ('ce_' + i), name: c.name, url: c.url, custom: true });
    }
    return list;
  }
  function pickEngine(source, cfg) {
    var list = allEngines(cfg);
    var enabled = (cfg && cfg.selectedEngines && cfg.selectedEngines.length) ? cfg.selectedEngines : ['baidu'];
    var q = String(source || '').trim().toLowerCase();
    if (!q) {
      for (var i = 0; i < enabled.length; i++) {
        for (var j = 0; j < list.length; j++) if (list[j].id === enabled[i]) return list[j];
      }
      return list[0];
    }
    for (var k = 0; k < list.length; k++) {
      if (list[k].id.toLowerCase() === q || list[k].name.toLowerCase() === q) return list[k];
    }
    for (var m = 0; m < list.length; m++) {
      if (list[m].name.toLowerCase().indexOf(q) !== -1 || q.indexOf(list[m].name.toLowerCase()) !== -1) return list[m];
    }
    return null;
  }
  function absUrl(href, base) {
    if (!href) return '';
    if (/^https?:\/\//i.test(href)) return href;
    try { return new URL(href, base).href; } catch (e) { return ''; }
  }
  function cleanTxt(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function parseEngineHtml(html, eng, limit, finalUrl) {
    var base = eng.url.replace(/\{q\}/g, 'test');
    var doc = new DOMParser().parseFromString(html, 'text/html');
    var out = [], seen = {};
    function push(title, url, snippet) {
      title = cleanTxt(title); snippet = cleanTxt(snippet).slice(0, 500);
      if (!title && !snippet) return;
      if (url && seen[url]) return;
      if (url) seen[url] = 1;
      out.push({ title: title, url: url || '', snippet: snippet });
    }
    // 百度移动版：结果标题在 h3，真实跳转链接为 m.baidu.com/baidu.php?url= 或 /from=，
    // PC 版选择器 #content_left .result 在移动 UA 下命中 0，故单独按 h3 解析并允许百度跳转外链
    if (eng.id === 'baidu') {
      var hs = doc.querySelectorAll('h3');
      for (var bi = 0; bi < hs.length && out.length < limit; bi++) {
        var h3 = hs[bi], title3 = cleanTxt(h3.textContent);
        if (!title3) continue;
        // 向上找既含链接、又含摘要的结果卡片（摘要容器文本明显长于标题）
        var box = h3.parentElement, snBox = null;
        for (var lv = 0; lv < 6 && box; lv++) {
          if (!snBox && cleanTxt(box.textContent).length > title3.length + 20) snBox = box;
          if (snBox && box.querySelector('a[href]')) break;
          box = box.parentElement;
        }
        var a3 = (h3.querySelector('a[href]') || (h3.parentElement && h3.parentElement.tagName === 'A' ? h3.parentElement : null) ||
                 (box && box.querySelector('a[href*="baidu.php"], a[href*="/from="], a[href^="http"]')));
        var href3 = a3 ? absUrl(a3.getAttribute('href'), base) : '';
        if (href3) {
          var h3host = '';
          try { h3host = new URL(href3).hostname; } catch (e5) {}
          if (h3host === 'm.baidu.com' && !/\/baidu\.php|\/from=/.test(href3)) href3 = '';
        }
        var snSource = snBox || box;
        var sn3 = snSource ? cleanTxt(snSource.textContent).replace(title3, '').trim().slice(0, 400) : '';
        push(title3, href3, sn3);
      }
    }
    // 搜狗微信移动版（m.sogou.com/iweixin?tab=weixin_vertical）：结果卡片为 article.result-card，
    // 标题在 a[data-log*="title"]，摘要 p.text-yb-summary，公众号与日期在 a[data-log*="source"] 的 .text-yb-caption
    if (eng.id === 'sogou_weixin') {
      var cards = doc.querySelectorAll('article.result-card');
      for (var si = 0; si < cards.length && out.length < limit; si++) {
        var card = cards[si];
        var ta = card.querySelector('a[data-log*="title"], a.text-yb-h2, a[href*="mp.weixin.qq.com"]');
        var stitle = ta ? cleanTxt(ta.textContent) : '';
        var surl = ta ? absUrl(ta.getAttribute('href'), base) : '';
        var sp = card.querySelector('p.text-yb-summary, .text-yb-summary');
        var ssum = sp ? cleanTxt(sp.textContent) : '';
        var srca = card.querySelector('a[data-log*="source"]');
        var caps = srca ? Array.prototype.map.call(srca.querySelectorAll('.text-yb-caption'), function (c) { return cleanTxt(c.textContent); }).filter(Boolean) : [];
        var meta = caps.join(' · ');
        var full = meta ? (meta + '｜' + ssum) : ssum;
        if (stitle || full) push(stitle, surl, full);
      }
    }
    var sel = ENGINE_SELECTORS[eng.id];
    if (sel && out.length < limit) {
      var nodes = doc.querySelectorAll(sel);
      for (var i = 0; i < nodes.length && out.length < limit; i++) {
        var n = nodes[i];
        var a = n.querySelector('h3 a, h2 a, .t a, a[href^="http"]') || (n.tagName === 'A' ? n : null);
        var href = a ? absUrl(a.getAttribute('href'), base) : '';
        var title = a ? cleanTxt(a.textContent) : '';
        var sn = n.querySelector('.c-abstract, .content-right_8Zs40, .b_caption p, .txt-info, .abstract, .snippet, .para, p');
        var snippet = sn ? cleanTxt(sn.textContent) : cleanTxt(n.textContent).slice(0, 400);
        if (title || snippet) push(title, href, snippet);
      }
    }
    if (out.length < limit) {
      var all = doc.querySelectorAll('a[href]');
      var selfHost = '';
      try { selfHost = new URL(base).hostname; } catch (e) {}
      for (var j = 0; j < all.length && out.length < limit; j++) {
        var a2 = all[j];
        var u = absUrl(a2.getAttribute('href'), base);
        if (!u || seen[u]) continue;
        var t = cleanTxt(a2.textContent);
        if (t.length < 4) continue;
        var host = '';
        try { host = new URL(u).hostname; } catch (e2) {}
        // 百度结果跳转链接 m.baidu.com/baidu.php?url= 或 /from= 视为有效结果外链
        var baiduJump = eng.id === 'baidu' && host === 'm.baidu.com' && /\/baidu\.php|\/from=/.test(u);
        if (!baiduJump && host && (host === selfHost || /(?:^|\.)(?:baidu|google|bing|sogou|youdao|microsoft|w3\.org)\.(?:com|cn|net)$/.test(host))) continue;
        if (/^(?:登录|注册|帮助|关于|隐私|设置|更多|首页|返回)/.test(t)) continue;
        var par = a2.parentElement;
        var snip = par ? cleanTxt(par.textContent).replace(t, '').trim().slice(0, 400) : '';
        push(t, u, snip);
      }
    }
    // 词条直达：百度百科 search/word 会 302 到 wapbaike 词条页，没有结果列表，
    // 从 <title> 与 meta description 构造单条结果，链接取最终跳转地址
    if (!out.length && eng.id === 'baike') {
      var mt = doc.querySelector('meta[name="description"]');
      var bdesc = mt ? cleanTxt(mt.getAttribute('content')) : '';
      var btitle = cleanTxt(doc.title || '').replace(/_百度百科\s*$/, '');
      if (btitle || bdesc) push(btitle, finalUrl || doc.URL || base, bdesc);
    }
    return out.slice(0, limit);
  }
  function anySearch(query, numResults, key) {
    var headers = { 'Content-Type': 'application/json', 'X-Anysearch-Client': 'ai-web-assistant/2.7.4' };
    if (key) headers['Authorization'] = 'Bearer ' + key;
    return httpRequest({
      method: 'POST', url: 'https://api.anysearch.com/v1/search', headers: headers,
      data: JSON.stringify({ query: query, max_results: numResults || 5 })
    }).then(function (r) {
      var d;
      try { d = JSON.parse(r.text); } catch (e) { throw new Error('返回非 JSON：' + r.text.slice(0, 160)); }
      if (d.code && d.code !== 0) throw new Error(d.message || '错误码 ' + d.code);
      // 响应结构为 { code:0, message:'success', data:{ results:[...], metadata:... } }
      // 同时兼容旧版/带 Key 端点可能直接返回顶层 results 的情况
      var raw = (d.data && Array.isArray(d.data.results)) ? d.data.results
              : (Array.isArray(d.results) ? d.results
              : (d.data && typeof d.data === 'object' ? d.data.results : null));
      if (!Array.isArray(raw)) throw new Error('响应中无 results 数组：' + r.text.slice(0, 160));
      var results = raw.map(function (x) {
        return { title: x.title || '', url: x.url || '', snippet: String(x.snippet || x.content || x.text || '').slice(0, 600) };
      });
      return JSON.stringify({ success: true, provider: key ? 'AnySearch（带 Key）' : 'AnySearch（免费无密钥）', results: results });
    }).catch(function (e) { return JSON.stringify({ success: false, error: 'AnySearch 搜索失败：' + e.message }); });
  }
  function webEngineSearch(query, source, numResults, cfg) {
    var eng = pickEngine(source, cfg);
    if (!eng) {
      var avail = allEngines(cfg).map(function (e) { return e.name + '(' + e.id + ')'; }).join('、');
      return Promise.resolve(JSON.stringify({ success: false, error: '未知搜索来源：' + source, available: avail }));
    }
    var url = eng.url.indexOf('{q}') !== -1
      ? eng.url.replace(/\{q\}/g, encodeURIComponent(query))
      : eng.url + (eng.url.indexOf('?') === -1 ? '?' : '&') + 'q=' + encodeURIComponent(query);
    var headers = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', 'Accept-Language': 'zh-CN,zh;q=0.9' };
    if (eng.id === 'sogou_weixin') headers['Referer'] = 'https://m.sogou.com/';
    return httpRequest({
      method: 'GET', url: url, headers: headers
    }).then(function (r) {
      if (r.status && r.status >= 400) throw new Error('HTTP ' + r.status);
      if (!r.text || !r.text.trim()) throw new Error('返回空页面（可能被反爬拦截，请换用其他渠道）');
      var results = parseEngineHtml(r.text, eng, Math.max(1, Math.min(20, parseInt(numResults, 10) || 5)), r.finalUrl);
      if (!results.length) return JSON.stringify({ success: false, error: eng.name + ' 未返回可解析的搜索结果（页面结构可能已变化或被拦截）' });
      return JSON.stringify({ success: true, provider: eng.name, source: eng.id, query: query, results: results });
    }).catch(function (e) { return JSON.stringify({ success: false, error: eng.name + ' 搜索失败：' + e.message }); });
  }
  var CHANNEL_DEFS = [
    { id: 'exa-free', label: 'Exa（免费无密钥）' },
    { id: 'exa-key', label: 'Exa API Key' },
    { id: 'ddg', label: 'DuckDuckGo（免费无密钥）' },
    { id: 'anysearch', label: 'AnySearch（免费无密钥）' },
    { id: 'anysearch-key', label: 'AnySearch（带 Key）' },
    { id: 'web-engines', label: '网络搜索引擎' }
  ];
  function channelName(id) {
    for (var i = 0; i < CHANNEL_DEFS.length; i++) if (CHANNEL_DEFS[i].id === id) return CHANNEL_DEFS[i].label;
    return String(id);
  }
  function activeChannels(cfg) {
    var list = Array.isArray(cfg.searchChannels) ? cfg.searchChannels : (cfg.searchProvider ? [cfg.searchProvider] : ['exa-free']);
    return list.filter(function (c) {
      for (var i = 0; i < CHANNEL_DEFS.length; i++) if (CHANNEL_DEFS[i].id === c) return true;
      return false;
    });
  }
  function selectedEngineList(cfg) {
    var list = allEngines(cfg), sel = (cfg && cfg.selectedEngines) || [], out = [];
    for (var i = 0; i < sel.length; i++) {
      for (var j = 0; j < list.length; j++) if (list[j].id === sel[i]) { out.push(list[j]); break; }
    }
    return out;
  }
  function pickChannel(source, cfg) {
    var q = String(source || '').trim().toLowerCase();
    if (!q) return null;
    for (var i = 0; i < CHANNEL_DEFS.length; i++) {
      if (CHANNEL_DEFS[i].id.toLowerCase() === q || CHANNEL_DEFS[i].label.toLowerCase() === q) return CHANNEL_DEFS[i].id;
    }
    for (var j = 0; j < CHANNEL_DEFS.length; j++) {
      if (CHANNEL_DEFS[j].id.toLowerCase().indexOf(q) !== -1 || CHANNEL_DEFS[j].label.toLowerCase().indexOf(q) !== -1) return CHANNEL_DEFS[j].id;
    }
    return null;
  }
  function webSearchDescription(cfg) {
    var chs = activeChannels(cfg);
    var s = '联网搜索互联网，返回相关网页标题、链接与摘要。当前按优先级启用的搜索渠道（source 可填渠道 ID 或名称直接指定）：' +
      (chs.map(function (c, i) { return (i + 1) + '. ' + channelName(c) + '(' + c + ')'; }).join(' → ') || 'Exa（免费无密钥）(exa-free)') + '。';
    if (chs.indexOf('web-engines') !== -1) {
      var en = selectedEngineList(cfg);
      s += ' 网络搜索引擎按优先级启用的来源：' +
        (en.map(function (e, i) { return (i + 1) + '. ' + e.name + '(' + e.id + ')'; }).join('、') || '百度(baidu)') +
        '；source 也可直接填上述引擎名称或 ID，未指定 source 则按渠道优先级顺序尝试，失败自动回退下一渠道。';
    } else s += ' 未指定 source 时按渠道优先级依次尝试，失败自动回退下一渠道。';
    return s;
  }
  function sourceParamDescription(cfg) {
    var chs = activeChannels(cfg);
    var parts = chs.map(function (c) { return channelName(c) + '(' + c + ')'; });
    if (chs.indexOf('web-engines') !== -1) {
      parts = parts.concat(selectedEngineList(cfg).map(function (e) { return e.name + '(' + e.id + ')'; }));
    }
    return '可选：指定搜索渠道或搜索引擎（填名称或 ID）：' + (parts.join('、') || 'exa-free') + '；不填则按渠道优先级依次尝试。';
  }
  function runChannel(ch, query, numResults, source, cfg) {
    if (ch === 'anysearch') return anySearch(query, numResults, '');
    if (ch === 'anysearch-key') return cfg.anysearchKey ? anySearch(query, numResults, cfg.anysearchKey) : Promise.resolve(JSON.stringify({ success: false, error: '未配置 AnySearch API Key' }));
    if (ch === 'exa-key') return cfg.exaKey ? exaKeySearch(query, numResults, cfg.exaKey) : Promise.resolve(JSON.stringify({ success: false, error: '未配置 Exa API Key' }));
    if (ch === 'ddg') return ddgSearch(query, numResults);
    if (ch === 'web-engines') return webEngineSearch(query, source, numResults, cfg);
    return exaFreeSearch(query, numResults);
  }
  function webSearch(query, numResults, source) {
    var cfg = getConfig();
    var chs = activeChannels(cfg);
    if (!chs.length) return Promise.resolve(JSON.stringify({ success: false, error: '未启用任何搜索渠道' }));
    var forced = null, forcedCh = null;
    if (source && String(source).trim()) {
      forced = pickEngine(source, cfg);
      if (forced) forcedCh = 'web-engines';
      else {
        forcedCh = pickChannel(source, cfg);
        if (!forcedCh) {
          var availC = chs.map(function (c) { return channelName(c) + '(' + c + ')'; }).join('、');
          var availE = selectedEngineList(cfg).map(function (e) { return e.name + '(' + e.id + ')'; }).join('、');
          return Promise.resolve(JSON.stringify({ success: false, error: '未知搜索来源：' + source, availableChannels: availC, availableEngines: availE }));
        }
      }
      if (chs.indexOf(forcedCh) === -1) {
        return Promise.resolve(JSON.stringify({ success: false, error: '指定来源未启用：' + (forced ? forced.name : channelName(forcedCh)), availableChannels: chs.map(channelName).join('、') }));
      }
    }
    var order = forcedCh ? [forcedCh] : chs;
    var engSrc = forced ? forced.id : (forcedCh === 'web-engines' ? '' : source);
    var errors = [];
    function step(i) {
      if (i >= order.length) return Promise.resolve(JSON.stringify({ success: false, error: '全部搜索渠道失败：' + errors.join('；') }));
      var ch = order[i];
      return runChannel(ch, query, numResults, engSrc, cfg).then(function (txt) {
        var d;
        try { d = JSON.parse(txt); } catch (e) { d = { success: true, results: txt }; }
        var hasData = d && Array.isArray(d.results) ? d.results.length > 0 : String((d && d.results) || '').trim().length > 0;
        if (d && d.success && hasData) return txt;
        errors.push(channelName(ch) + '：' + ((d && d.error) || '无结果'));
        return step(i + 1);
      });
    }
    return step(0);
  }

  /* ============ 注入工具 ============ */
  var TOOLS = [
    { type: 'function', function: {
      name: 'read_page',
      description: '读取当前网页的标题、网址和正文内容（含 Shadow DOM 与同源 iframe）。用于理解当前页面、总结、提取信息。',
      parameters: { type: 'object', properties: {
        maxChars: { type: 'number', description: '最多返回字符数，默认 8000' },
        selector: { type: 'string', description: '可选：只读取某个 CSS 选择器区域内的文字' }
      } }
    } },
    { type: 'function', function: {
      name: 'fetch_page',
      description: '【读取网页内容优先用这个】在后台请求指定 URL 并解析返回其标题与正文，不会跳转当前页面、不打断用户浏览，也不会丢失当前页面上下文。想知道某个链接/搜索结果的内容时，一律优先调用 fetch_page，只有 fetch_page 失败或必须与页面交互（登录、点击、表单、翻页）时才考虑 navigate。网址可直接写中文，系统自动编码。',
      parameters: { type: 'object', properties: {
        url: { type: 'string', description: '目标网页地址，可直接包含中文' },
        maxChars: { type: 'number', description: '最多返回字符数，默认 8000' }
      }, required: ['url'] }
    } },
    { type: 'function', function: {
      name: 'click_element',
      description: '模拟点击网页上的元素，如按钮、链接。可用 CSS 选择器或可见文字定位。会尽量在当前标签页完成跳转以支持跨页续接。',
      parameters: { type: 'object', properties: {
        selector: { type: 'string', description: 'CSS 选择器，优先使用' },
        text: { type: 'string', description: '要点击元素的可见文字' },
        index: { type: 'number', description: '匹配多个时的序号，默认 0' }
      } }
    } },
    { type: 'function', function: {
      name: 'type_input',
      description: '向网页的输入框（input/textarea/可编辑区域）注入文本，常用于填写搜索框、表单。可附带回车提交。',
      parameters: { type: 'object', properties: {
        text: { type: 'string', description: '要输入的文本内容' },
        selector: { type: 'string', description: '可选：输入框的 CSS 选择器；不填则自动找页面最合适的可见输入框' },
        submit: { type: 'boolean', description: '是否随后按回车提交，默认 false' }
      }, required: ['text'] }
    } },
    { type: 'function', function: {
      name: 'screenshot_page',
      description: '获取当前网页的长截图（整页图像）。截图时会自动临时隐藏 AI 助手弹窗，不遮挡页面内容，截图后自动恢复；图片会直接作为多模态内容返回给你查看，适合需要观察页面视觉排版、图片、布局或 read_page 读不到内容时使用。',
      parameters: { type: 'object', properties: {} }
    } },
    { type: 'function', function: {
      name: 'navigate',
      description: '让当前标签页跳转到指定网址（仅当必须切换页面交互时才用；单纯读取某网页内容请优先用 fetch_page）。网址可直接包含中文或未编码字符，系统会自动百分号编码，不要手动 encodeURI。',
      parameters: { type: 'object', properties: { url: { type: 'string', description: '以 http:// 或 https:// 开头的网址，可直接写中文' } }, required: ['url'] }
    } },
    { type: 'function', function: {
      name: 'web_search',
      description: '联网搜索互联网，返回相关网页标题、链接与摘要。默认使用 Exa 免费无密钥搜索（可在设置中关闭）。',
      parameters: { type: 'object', properties: {
        query: { type: 'string', description: '搜索关键词或自然语言查询' },
        numResults: { type: 'number', description: '结果数量，默认 5' },
        source: { type: 'string', description: '可选：指定搜索渠道或搜索引擎（名称或 ID），不填则按渠道优先级依次尝试' }
      }, required: ['query'] }
    } }
  ];

  var TOOL_LABEL = { read_page: '网页读取', fetch_page: '获取网页', click_element: '模拟点击', type_input: '输入文本', screenshot_page: '长截图', navigate: '网页跳转', web_search: '联网搜索', necromancy: '记忆召回', recall_archive: '原文召回' };

  /* 工具说明（设置→工具 标签页展示） */
  var TOOL_DESC = {
    read_page:       { name: '网页读取', d: '读取当前网页正文（含 Shadow DOM 与同源 iframe）' },
    fetch_page:      { name: '获取网页', d: '后台请求指定网址并解析正文，不跳转当前页面' },
    click_element:   { name: '模拟点击', d: '点击网页上的按钮、链接等元素' },
    type_input:      { name: '输入文本', d: '向输入框填写文字，可回车提交' },
    screenshot_page: { name: '长截图',   d: '整页长截图，以图片返回给 AI 查看' },
    navigate:        { name: '网页跳转', d: '跳转到指定网址' },
    web_search:      { name: '联网搜索', d: 'Exa / AnySearch / DuckDuckGo / 网络搜索引擎' },
    necromancy:      { name: '记忆召回', d: '凭召回 ID 取回被焚化的记忆原文' },
    recall_archive:  { name: '原文召回', d: '按关键词从已压缩的对话原文中召回完整内容' }
  };

  /* 记忆焚化工 CREMATOR 的召回工具：AI 凭墓碑中的召回 ID 取回原文（仅焚化开启时注入） */
  var NECRO_TOOL = { type: 'function', function: {
    name: 'necromancy',
    description: '凭召回 ID 取回被焚化记忆的完整原文。当历史中某条记忆显示为「已焚化」墓碑且其内容对当前任务重新变得重要时调用。',
    parameters: { type: 'object', properties: {
      recallId: { type: 'string', description: '墓碑中标注的召回 ID，如 mem-a3f2c1' }
    }, required: ['recallId'] }
  } };

  /* 上下文压缩后的原文召回工具：仅当当前会话存在压缩归档时注入，按关键词取回完整原文 */
  var RECALL_TOOL = { type: 'function', function: {
    name: 'recall_archive',
    description: '按关键词从已压缩的对话原文中召回完整内容。当压缩摘要缺少某项原始细节（如某网页正文、某次工具结果、用户早先的具体要求）时调用，返回匹配的原文消息。',
    parameters: { type: 'object', properties: {
      query: { type: 'string', description: '检索关键词；留空则返回最近的原文消息' },
      limit: { type: 'integer', description: '最多返回条数，默认 6' }
    } }
  } };

  /* 动态工具集：网页搜索可在设置中关闭（部分网关拦截 Exa 会卡住）；
     设置→工具 标签页可逐项关闭每个工具（toolToggles 缺省视为开启）；
     附属脚本经 registerTool 注入的外部工具一并参与注入 / 开关 / 执行 */
  var EXT_TOOLS = []; // [{ def:{type:'function',function:{...}}, exec:fn(args)=>Promise, meta:{label,desc} }]
  function notifyToolsUpdated() {
    try { W.dispatchEvent(new CustomEvent('aa-tools-updated')); } catch (e) {}
  }
  function registerTool(def, exec, meta) {
    if (!def || !def.function || !def.function.name || typeof exec !== 'function') return false;
    for (var i = 0; i < EXT_TOOLS.length; i++) {
      if (EXT_TOOLS[i].def.function.name === def.function.name) EXT_TOOLS.splice(i, 1);
    }
    EXT_TOOLS.push({ def: def, exec: exec, meta: meta || {} });
    notifyToolsUpdated();
    return true;
  }
  function unregisterTool(name) {
    var removed = false;
    for (var i = EXT_TOOLS.length - 1; i >= 0; i--) {
      if (EXT_TOOLS[i].def && EXT_TOOLS[i].def.function && EXT_TOOLS[i].def.function.name === name) {
        EXT_TOOLS.splice(i, 1); removed = true;
      }
    }
    if (removed) notifyToolsUpdated();
    return removed;
  }
  function toolLabelOf(name) {
    if (TOOL_LABEL[name]) return TOOL_LABEL[name];
    for (var i = 0; i < EXT_TOOLS.length; i++) {
      var f = EXT_TOOLS[i].def && EXT_TOOLS[i].def.function;
      if (f && f.name === name) return (EXT_TOOLS[i].meta && EXT_TOOLS[i].meta.label) || name;
    }
    return name;
  }
  function activeTools(cfg) {
    var tt = cfg.toolToggles || {};
    var list = TOOLS.filter(function (t) {
      var n = t.function.name;
      if (tt[n] === false) return false;
      return !(n === 'web_search' && cfg.enableWebSearch === false);
    });
    // web_search 描述与 source 参数说明随当前渠道动态生成，便于 AI 了解已开启的渠道与来源
    for (var wi = 0; wi < list.length; wi++) {
      if (list[wi].function.name === 'web_search') {
        var wf = Object.assign({}, list[wi].function, { description: webSearchDescription(cfg) });
        wf.parameters = Object.assign({}, wf.parameters, {
          properties: Object.assign({}, wf.parameters.properties, { source: { type: 'string', description: sourceParamDescription(cfg) } })
        });
        list[wi] = { type: 'function', function: wf };
      }
    }
    if (cfg.cremator && tt.necromancy !== false) list = list.concat([NECRO_TOOL]);
    // 当前会话有压缩归档时才注入原文召回工具（不占无压缩会话的工具位）
    if (cfg.autoCompact !== false && tt.recall_archive !== false) {
      var cv = currentConv();
      if (cv && (cv.archive || []).some(function (a) { return a.messages && a.messages.length; })) {
        list = list.concat([RECALL_TOOL]);
      }
    }
    EXT_TOOLS.forEach(function (et) {
      if (et.def && et.def.function && tt[et.def.function.name] !== false) list.push(et.def);
    });
    return list;
  }

  /* 内置 URL 转换器：AI 手写含中文/空格/全角符号的网址容易编码错误，自动百分号编码修复。
     已编码段（%XX）原样保留，不重复编码；结构字符 :/?#&= 等不受影响。 */
  function fixUrl(raw) {
    var u = String(raw || '').trim().replace(/^["'<\s]+|["'>\s]+$/g, '');
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u.replace(/^\/+/, '');
    var out = u.replace(/%[0-9A-Fa-f]{2}|[\u0080-\uFFFF\s"'<>\[\]{}|\\^`]/g, function (s) {
      if (s.length === 3) return s; // 已编码序列原样保留
      try { return encodeURIComponent(s); } catch (e) { return s; }
    });
    try { new URL(out); return out; } catch (e) { return u; } // 转换后非法则退回原串
  }

  /* 点击目标是否可见（隐藏元素点击无反应，直接跳过） */
  function visibleNode(n) {
    try { var r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0; } catch (e) { return false; }
  }

  /* 提取页面正文：
     1) 优先定位主内容容器（MediaWiki / article / main 等），先隐藏导航、侧边栏、页脚、目录等噪音再整体读取，
        避免把整页菜单塞满 8000 字符而挤掉正文（原神 wiki 典型症状）。
     2) 只对少量容器调用 innerText（旧版对每个 DOM 元素都调 innerText，上千次强制重排导致移动端极端卡顿，
        跳转后页面刚加载时尤其明显），Shadow DOM / 同源 iframe 只按宿主整体取一次文本。
     3) 依然递归覆盖 Shadow DOM 与同源 iframe，兼容 MSN 等 Web Components 站点。 */
  var NOISE_SEL = [
    'script,style,noscript,svg,template,link,meta',
    'nav,header,footer,aside',
    '[role="navigation"],[role="banner"],[role="complementary"],[role="search"]',
    '.sidebar,.side-bar,.sidenav,.nav,.navbar,.nav-bar,.menu,.main-menu,.site-nav,.site-header,.site-footer',
    '.header,.footer,.ad,.ads,.advert,.advertisement,.comment,.comments,.breadcrumb,.breadcrumbs,.toc,.share,.share-bar',
    '.related,.recommend,.recommendations,.popup,.modal,.modal-dialog,.mw-editsection,.navbox,.printfooter,.catlinks,.map-dh,.mw-breadcrumb'
  ].join(',');
  var MAIN_SEL = [
    '#mw-content-text .mw-parser-output', '#mw-content-text', '#bodyContent', '.mw-parser-output',
    'article', 'main', '[role="main"]', '#content', '#main', '#article',
    '.article-content', '.post-content', '.entry-content', '.markdown-body', '.doc-content', '.article', '.content'
  ];
  function cleanText(s) { return (s || '').replace(/\n{3,}/g, '\n\n').trim(); }
  function extractPageText(root, maxChars, selector) {
    var cap = Math.min(maxChars || 8000, 50000), out = [];
    // 临时隐藏 AI 助手自身 UI，避免把面板文字读进网页正文浪费 token
    var wrap = document.getElementById('aa-wrap'), prevWrap = wrap ? wrap.style.display : '';
    if (wrap) wrap.style.display = 'none';

    // 定位主内容容器：显式 selector 优先；否则按站点/通用选择器命中第一个可见容器
    var scope = root, mainEl = null;
    if (selector) { try { var s = document.querySelector(selector); if (s) { scope = s; mainEl = s; } } catch (e) {} }
    if (!mainEl && root && root.nodeType === 1) {
      for (var si = 0; si < MAIN_SEL.length; si++) {
        try {
          var cand = root.querySelector ? root.querySelector(MAIN_SEL[si]) : document.querySelector(MAIN_SEL[si]);
          if (cand && visibleNode(cand)) { mainEl = cand; scope = cand; break; }
        } catch (e) {}
      }
    }
    // 临时隐藏噪音节点（只改 style，读完统一恢复；不永久改动原页面 DOM）
    var hidden = [];
    function hideNoise() {
      try {
        var junk = scope.querySelectorAll ? scope.querySelectorAll(NOISE_SEL) : [];
        for (var i = 0; i < junk.length; i++) {
          var n = junk[i];
          if (n === scope || n.contains(scope) || n.id === 'aa-wrap') continue;
          try {
            var st = n.style.display;
            if (st === 'none') continue;
            n.style.display = 'none';
            hidden.push([n, st]);
          } catch (e) {}
        }
      } catch (e) {}
    }
    function restoreNoise() {
      for (var i = 0; i < hidden.length; i++) {
        try { hidden[i][0].style.display = hidden[i][1]; } catch (e) {}
      }
    }
    try {
      hideNoise();
      try { out.push(cleanText(scope.innerText || scope.textContent || '')); } catch (e) {}
    } finally {
      restoreNoise();
    }

    // 补充 Shadow DOM 与同源 iframe 文本（整体读取一次，不逐元素遍历）
    try {
      var all = (root || document.body).querySelectorAll('*');
      var SOLID = /^(STYLE|SCRIPT|NOSCRIPT|LINK|META|SVG|TEMPLATE)$/i;
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        if (el.id === 'aa-wrap') continue;
        if (el.shadowRoot) {
          var st = '';
          var sr = el.shadowRoot;
          for (var c = 0; c < sr.childNodes.length; c++) {
            var cn = sr.childNodes[c];
            if (cn.nodeType === 11 || (cn.nodeType === 1 && !SOLID.test(cn.tagName))) {
              try { st += (cn.innerText || cn.textContent || '') + '\n'; } catch (e) {}
            }
          }
          var ct = cleanText(st);
          if (ct) out.push(ct);
        }
        if (el.tagName === 'IFRAME') {
          try { if (el.contentDocument && el.contentDocument.body) out.push(cleanText(el.contentDocument.body.innerText || el.contentDocument.body.textContent)); } catch (e2) {}
        }
      }
    } catch (e) {}

    if (wrap) wrap.style.display = prevWrap;
    // 去重重复片段（shadowRoot 与宿主可能重叠）
    var uniq = [], seen = {};
    for (var j = 0; j < out.length; j++) {
      var key = out[j].slice(0, 120);
      if (key && !seen[key]) { seen[key] = 1; uniq.push(out[j]); }
    }
    var text = uniq.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    return { content: text.slice(0, cap), truncated: text.length > cap, total: text.length };
  }

  /* 后台获取指定 URL 网页（不跳转）：借助 GM_xmlhttpRequest 的跨域能力，解析 HTML 正文 */
  function fetchPage(url, maxChars) {
    var u = fixUrl(url);
    if (!/^https?:\/\//i.test(u)) return Promise.resolve(JSON.stringify({ success: false, error: '无效网址' }));
    var cap = Math.min(maxChars || 8000, 50000);
    return httpRequest({ method: 'GET', url: u, timeout: 30000 }).then(function (r) {
      if (r.status && (r.status < 200 || r.status >= 400)) throw new Error('HTTP ' + r.status);
      var doc = new DOMParser().parseFromString(r.text || '', 'text/html');
      var title = (doc.title || '').trim();
      var body = doc.body || doc.documentElement;
      // 与 read_page 一致：优先主内容容器并剔除菜单噪音，避免跨域抓回整页导航
      var scope = body;
      for (var si = 0; si < MAIN_SEL.length; si++) {
        try { var cand = doc.querySelector(MAIN_SEL[si]); if (cand) { scope = cand; break; } } catch (e) {}
      }
      var junk = scope.querySelectorAll(NOISE_SEL);
      for (var i = 0; i < junk.length; i++) {
        if (junk[i] !== scope && !junk[i].contains(scope) && junk[i].parentNode) junk[i].parentNode.removeChild(junk[i]);
      }
      // 脱离文档时 innerText 会退化为 textContent（无换行），补块级换行保证可读性
      var blocks = scope.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,section,article,table,br');
      for (var bi = 0; bi < blocks.length; bi++) {
        var bn = blocks[bi];
        if (bn.tagName === 'BR') { if (bn.parentNode) bn.parentNode.insertBefore(doc.createTextNode('\n'), bn); }
        else bn.appendChild(doc.createTextNode('\n'));
      }
      var text = cleanText(scope.innerText || scope.textContent || '');
      return JSON.stringify({ success: true, url: u, title: title, content: text.slice(0, cap), truncated: text.length > cap });
    }).catch(function (e) {
      return JSON.stringify({ success: false, url: u, error: '获取失败：' + (e && e.message || e) + '（站点可能拦截跨域请求，必要时改用 navigate 跳转）' });
    });
  }

  /* 把跨域图片转成内联 data URL：SVG foreignObject 内任何外链资源都会污染 canvas 导致 toDataURL 失败，
     而 data: 图片属于同源可信资源，可正常渲染并导出。借助油猴 GM_xmlhttpRequest 绕过跨域限制。 */
  function fetchImageDataUrl(url) {
    return new Promise(function (resolve) {
      if (!url || !/^https?:\/\//i.test(url)) return resolve('');
      var done = false;
      function finish(d) { if (!done) { done = true; resolve(d || ''); } }
      var timer = setTimeout(function () { finish(''); }, 7000);
      function arrayBufferToBase64(buf) {
        var bytes = new Uint8Array(buf), bin = '', step = 0x8000;
        for (var i = 0; i < bytes.length; i += step) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        return btoa(bin);
      }
      try {
        GM_xmlhttpRequest({
          method: 'GET', url: url, responseType: 'arraybuffer', timeout: 6500,
          onload: function (r) {
            if (!r || r.status < 200 || r.status >= 400 || !r.response) return finish('');
            try {
              var ct = 'image/png';
              var m = /content-type:\s*([^\r\n;]+)/i.exec(r.responseHeaders || '');
              if (m && /^image\//i.test(m[1].trim())) ct = m[1].trim();
              var b64 = arrayBufferToBase64(r.response);
              if (b64.length > 1400000) return finish(''); // 单图过大跳过，避免撑爆 SVG
              clearTimeout(timer);
              finish('data:' + ct + ';base64,' + b64);
            } catch (e) { finish(''); }
          },
          onerror: function () { finish(''); },
          ontimeout: function () { finish(''); }
        });
      } catch (e) { finish(''); }
    });
  }

  /* 获取整页长截图：把网页图片内联为 data URL 后，用 SVG foreignObject 渲染并分段导出 JPEG，
     作为多模态图片附在工具结果里供 AI 直接「看」网页排版与插图。
     AI 助手自身 UI 不通过隐藏原页面实现，而是直接从克隆 DOM 移除 #aa-wrap，避免动画未结束/样式被清导致面板混入。 */
  function captureLongScreenshot() {
    return new Promise(function (resolve) {
      // 分屏/全屏布局类会收窄 html 宽度，截图计算的同步区间内临时移除再恢复，避免截成窄栏
      var _shotCls = document.documentElement.className;
      try {
        document.documentElement.classList.remove('aa-split', 'aa-lock');
        var w = Math.max(document.documentElement.scrollWidth || 0, document.body ? document.body.scrollWidth : 0, W.innerWidth || 390);
        var h = Math.max(document.documentElement.scrollHeight || 0, document.body ? document.body.scrollHeight : 0, W.innerHeight || 844);
        h = Math.min(h, 24000); // 防止超长页面撑爆内存
        var css = '';
        for (var si = 0; si < document.styleSheets.length; si++) {
          try {
            var rules = document.styleSheets[si].cssRules;
            for (var ri = 0; ri < rules.length; ri++) {
              var ct = rules[ri].cssText || '';
              if (ct.indexOf('url(') === -1 && ct.indexOf('@import') === -1) css += ct + '\n';
            }
          } catch (e) {}
        }
        // 关键：克隆渲染进 foreignObject 后，vh/vw 相对的是整个截图高度（而不是原视口），
        // 100vh 的容器/背景层会被拉伸出成屏空白。把样式表里所有视口单位固定为像素值。
        var innerW = W.innerWidth || 390, innerH = W.innerHeight || 844;
        css = css
          .replace(/(-?\d*\.?\d+)(?:svh|lvh|dvh|vh)\b/g, function (_, n) { return (parseFloat(n) * innerH / 100) + 'px'; })
          .replace(/(-?\d*\.?\d+)(?:svw|lvw|dvw|vw)\b/g, function (_, n) { return (parseFloat(n) * innerW / 100) + 'px'; })
          .replace(/(-?\d*\.?\d+)vmin\b/g, function (_, n) { return (parseFloat(n) * Math.min(innerW, innerH) / 100) + 'px'; })
          .replace(/(-?\d*\.?\d+)vmax\b/g, function (_, n) { return (parseFloat(n) * Math.max(innerW, innerH) / 100) + 'px'; });
        // 收集页面图片 URL（去重、限量），并发转成内联 data URL
        var origImgs = document.querySelectorAll('img');
        var urlList = [], seen = {};
        for (var oi = 0; oi < origImgs.length; oi++) {
          var raw = origImgs[oi].getAttribute('src') || origImgs[oi].getAttribute('data-src') || '';
          if (!/^(https?:)?\/\//i.test(raw) && raw.indexOf('data:image/') !== 0) continue;
          try { raw = new URL(raw, location.href).href; } catch (e) {}
          if (seen[raw]) continue;
          seen[raw] = 1; urlList.push(raw);
          if (urlList.length >= 42) break;
        }
        var dataMap = {};
        var tasks = [];
        for (var ui = 0; ui < urlList.length; ui++) {
          (function (u) {
            if (u.indexOf('data:image/') === 0) { dataMap[u] = u; return; }
            tasks.push(fetchImageDataUrl(u).then(function (d) { if (d) dataMap[u] = d; }));
          })(urlList[ui]);
        }
        var loadPromise = tasks.length ? Promise.all(tasks) : Promise.resolve();
        var clone = document.documentElement.cloneNode(true);
        document.documentElement.className = _shotCls; // 恢复分屏/全屏布局类（同步区间结束）
        // 同步遍历原 DOM 与克隆树：position:fixed / sticky 的元素（吸顶栏、悬浮球、全屏玻璃
        // 背景装饰层）在长截图拼接场景下会错位、重复渲染或混入画面，一律从克隆中移除，
        // 正文流式内容不受影响。必须在删除 script 等节点之前做（保证两棵树 children 一一对应）。
        (function () {
          function walk(o, c) {
            // 注意：children 是动态 HTMLCollection，删除节点会让两侧索引错位，必须先转静态数组
            var oc = o.children ? Array.prototype.slice.call(o.children) : [];
            var cc = c.children ? Array.prototype.slice.call(c.children) : [];
            if (oc.length === cc.length) {
              for (var i = 0; i < oc.length; i++) walk(oc[i], cc[i]);
            }
            try {
              var pos = W.getComputedStyle(o).position;
              if ((pos === 'fixed' || pos === 'sticky') && c.parentNode) c.parentNode.removeChild(c);
            } catch (e) {}
          }
          walk(document.documentElement, clone);
        })();
        // 关键：必须把 AI 助手自身 UI 节点从克隆 DOM 中彻底移除，不能只靠行内 display:none。
        // 因为下方会清除所有行内 style（防外链 url 污染 canvas），会把 display:none 一并抹掉，
        // 导致移动端全屏半透明玻璃面板被重新渲染进截图，遮住网页并露出顶部 AI 对话。
        var cloneWraps = clone.querySelectorAll('#aa-wrap');
        for (var wi = 0; wi < cloneWraps.length; wi++) {
          try { if (cloneWraps[wi].parentNode) cloneWraps[wi].parentNode.removeChild(cloneWraps[wi]); } catch (e) {}
        }
        // 剥离其他可能触发外部加载/污染 canvas 的元素，但保留 img（随后替换为内联 data URL）
        var junk = clone.querySelectorAll('script,link,iframe,video,audio,canvas,picture,source,object,embed,svg');
        for (var k = 0; k < junk.length; k++) junk[k].remove();
        // 去掉行内样式里的 url(...)
        var styled = clone.querySelectorAll('[style]');
        for (var j = 0; j < styled.length; j++) {
          try { styled[j].removeAttribute('style'); } catch (e) {}
        }
        // 关键：删除全部 HTML 注释节点。注释里若含 "--"（如 <!-- xxx -- yyy -->），
        // XMLSerializer 输出后不是合法 XML，SVG foreignObject 会直接解析失败（img.onerror）。
        // 典型触发页面：wiki.biligame.com 等含大量分隔注释的站点。
        try {
          var tw = document.createTreeWalker(clone, NodeFilter.SHOW_COMMENT);
          var comments = [];
          while (tw.nextNode()) comments.push(tw.currentNode);
          for (var ci = 0; ci < comments.length; ci++) {
            try { if (comments[ci].parentNode) comments[ci].parentNode.removeChild(comments[ci]); } catch (e) {}
          }
        } catch (e) {}
        var st = document.createElement('style'); st.textContent = css;
        clone.insertBefore(st, clone.firstChild);
        clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
        // 等待图片转成 data URL 后，再替换克隆里的 img 并渲染 SVG
        loadPromise.then(function () {
          var inlineCount = 0, totalB64 = 0;
          var cloneImgs = clone.querySelectorAll('img');
          for (var mi = 0; mi < cloneImgs.length; mi++) {
            var el = cloneImgs[mi];
            var usrc = el.getAttribute('src') || el.getAttribute('data-src') || '';
            try { usrc = new URL(usrc, location.href).href; } catch (e) {}
            var d = dataMap[usrc];
            el.removeAttribute('srcset'); el.removeAttribute('sizes');
            if (d && totalB64 + d.length < 3500000) {
              el.setAttribute('src', d);
              totalB64 += d.length; inlineCount++;
            } else {
              try { if (el.parentNode) el.parentNode.removeChild(el); } catch (e) {}
            }
          }
          var xhtml = new XMLSerializer().serializeToString(clone);
          // 兜底校验：若序列化结果仍非合法 XML，降级去掉 <style> 再试，避免整张截图失败
          try {
            var parsed = new DOMParser().parseFromString(xhtml, 'application/xml');
            if (parsed.querySelector('parsererror')) {
              if (st.parentNode) st.parentNode.removeChild(st);
              xhtml = new XMLSerializer().serializeToString(clone);
            }
          } catch (e) {}
          var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' +
            '<foreignObject width="100%" height="100%">' + xhtml + '</foreignObject></svg>';
          // 必须用 data: URI 加载 SVG：含 foreignObject 的 SVG 用 Blob URL 会被浏览器视为跨域而污染 canvas
          var svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
          var img = new Image();
          img.onload = function () {
            try {
              var canvas = document.createElement('canvas');
              canvas.width = w; canvas.height = h;
              var ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
              ctx.drawImage(img, 0, 0, w, h);
              // 分段截图：保持原始宽度（文字清晰可读），按高度切为若干段，每段独立压缩；
              // 避免把超长页整体等比缩小导致宽度只剩几十像素、AI 看不清字。
              var SEG_H = 2200, MAX_SEG = 6, MAX_B64 = 900000;
              var segCount = Math.min(MAX_SEG, Math.max(1, Math.ceil(h / SEG_H)));
              var segH = Math.ceil(h / segCount);
              var images = [];
              for (var s = 0; s < segCount; s++) {
                var sy = s * segH, sh = Math.min(segH, h - sy);
                var sc = document.createElement('canvas');
                sc.width = w; sc.height = sh;
                sc.getContext('2d').drawImage(canvas, 0, sy, w, sh, 0, 0, w, sh);
                var q = 0.74, d = '';
                while (q >= 0.35) {
                  d = sc.toDataURL('image/jpeg', q);
                  if (d.length <= MAX_B64) break;
                  q -= 0.13;
                }
                images.push(d);
              }
              resolve(JSON.stringify({
                success: true, image: images[0], images: images, mime: 'image/jpeg', width: w, height: h,
                segments: images.length, inlineImages: inlineCount, title: document.title, url: location.href,
                note: '已生成整页长截图并分为 ' + images.length + ' 段（已内联 ' + inlineCount + ' 张页面图片）。全部图片随本工具结果作为多模态内容提供给 AI 查看。'
              }));
            } catch (e2) {
              resolve(JSON.stringify({ success: false, error: '截图导出失败：' + (e2 && e2.message || e2) }));
            }
          };
          img.onerror = function () { resolve(JSON.stringify({ success: false, error: '截图渲染失败（页面结构过于复杂）' })); };
          setTimeout(function () { if (img.src) { img.onload = img.onerror = null; resolve(JSON.stringify({ success: false, error: '截图超时' })); } }, 35000);
          img.src = svgUrl;
        });
      } catch (e) {
        try { document.documentElement.className = _shotCls; } catch (e3) {}
        resolve(JSON.stringify({ success: false, error: '截图失败：' + (e && e.message || e) }));
      }
    });
  }

  /* 向网页输入框注入文本（兼容 React/Vue 的受控组件：用原生 setter + input/change 事件） */
  function typeInput(args) {
    var el = null;
    if (args.selector) { try { el = document.querySelector(args.selector); } catch (e) {} }
    if (!el) {
      var cands = document.querySelectorAll('input:not([type=hidden]):not([type=password]),textarea,[contenteditable="true"]');
      for (var i = 0; i < cands.length; i++) if (visibleNode(cands[i])) { el = cands[i]; break; }
    }
    if (!el) return Promise.resolve(JSON.stringify({ success: false, error: '未找到可输入的文本框' }));
    try { el.scrollIntoView({ block: 'center' }); } catch (e) {}
    var val = String(args.text == null ? '' : args.text);
    try {
      el.focus();
      var isCE = el.isContentEditable || el.getAttribute('contenteditable') === 'true';
      if (isCE) {
        el.textContent = val;
      } else {
        var proto = el.tagName === 'TEXTAREA' ? W.HTMLTextAreaElement.prototype : W.HTMLInputElement.prototype;
        var setter = Object.getOwnPropertyDescriptor(proto, 'value') && Object.getOwnPropertyDescriptor(proto, 'value').set;
        if (setter) setter.call(el, val); else el.value = val;
      }
      var E = W.Event || Event;
      el.dispatchEvent(new E('input', { bubbles: true }));
      el.dispatchEvent(new E('change', { bubbles: true }));
    } catch (e) { return Promise.resolve(JSON.stringify({ success: false, error: '注入文本失败：' + e.message })); }
    var submitted = false;
    if (args.submit) {
      try {
        var K = W.KeyboardEvent || KeyboardEvent;
        el.dispatchEvent(new K('keydown', { bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13, which: 13 }));
        el.dispatchEvent(new K('keypress', { bubbles: true, cancelable: true, key: 'Enter', code: 'Enter', keyCode: 13, which: 13 }));
      } catch (e) {}
      submitted = true;
    }
    return Promise.resolve(JSON.stringify({ success: true, tag: el.tagName, text: val.slice(0, 120), submitted: submitted }));
  }

  function executeTool(name, args) {
    args = args || {};
    try {
      /* 附属脚本注册的外部工具：exec 返回字符串或对象（对象自动 JSON 化；
         结果含 images 字段时由主链路自动拆出多模态图片，含 wsFile 字段时渲染文件卡片） */
      for (var xi = 0; xi < EXT_TOOLS.length; xi++) {
        var xf = EXT_TOOLS[xi].def && EXT_TOOLS[xi].def.function;
        if (xf && xf.name === name) {
          var xr = EXT_TOOLS[xi];
          return Promise.resolve().then(function () { return xr.exec(args); })
            .then(function (r) { return (typeof r === 'string') ? r : JSON.stringify(r); })
            .catch(function (e) { return JSON.stringify({ success: false, error: String(e && e.message || e) }); });
        }
      }
      if (name === 'read_page') {
        var selErr = '';
        if (args.selector) { try { if (!document.querySelector(args.selector)) selErr = '未找到选择器 ' + args.selector; } catch (e) { selErr = '选择器无效：' + args.selector; } }
        if (selErr) return Promise.resolve(JSON.stringify({ success: false, error: selErr }));
        var root = document.body || document.documentElement;
        var res = extractPageText(root, args.maxChars || 8000, args.selector);
        return Promise.resolve(JSON.stringify({ success: true, title: document.title, url: location.href, content: res.content, truncated: res.truncated }));
      }
      if (name === 'fetch_page') return fetchPage(args.url, args.maxChars || 8000);
      if (name === 'type_input') return typeInput(args);
      if (name === 'screenshot_page') return captureLongScreenshot();
      if (name === 'click_element') {
        var el = null;
        if (args.selector) { try { el = document.querySelector(args.selector); } catch (e) {} }
        if (el && !visibleNode(el)) el = null;
        // Shadow DOM 内元素：selector 由内部根查找
        if (!el && args.selector) {
          var all = document.querySelectorAll('*');
          for (var si = 0; si < all.length; si++) {
            if (all[si].shadowRoot) {
              try { var inShadow = all[si].shadowRoot.querySelector(args.selector); if (inShadow && visibleNode(inShadow)) { el = inShadow; break; } } catch (e) {}
            }
          }
        }
        if (!el && args.text) {
          var nodes = document.querySelectorAll('a,button,input,[role="button"],[onclick],li,span,div');
          var m = [];
          for (var i = 0; i < nodes.length; i++) {
            var label = (nodes[i].innerText || nodes[i].value || '').trim();
            if (label && label.indexOf(args.text) !== -1 && visibleNode(nodes[i])) m.push(nodes[i]);
          }
          el = m[args.index || 0] || null;
        }
        if (!el) return Promise.resolve(JSON.stringify({ success: false, error: '未找到匹配元素' }));
        try { el.scrollIntoView({ block: 'center' }); } catch (e) {}
        // 短暂高亮，方便确认点到的是哪个元素
        try {
          var oldOutline = el.style.outline;
          el.style.outline = '2px solid #6366f1'; el.style.outlineOffset = '2px';
          setTimeout(function () { try { el.style.outline = oldOutline; } catch (e) {} }, 1000);
        } catch (e) {}
        // 关键修复：链接带 target="_blank" 时会在新标签页打开，当前页不变 + 续接失效（Bing 搜索结果全是 _blank）。
        // 先把 target 临时改为 _self，让点击在当前标签页完成跳转。
        var oldTarget = null, aHref = '';
        try {
          if (el.tagName === 'A' && el.getAttribute('href') && el.getAttribute('href') !== '#') {
            aHref = el.href || el.getAttribute('href');
            if (el.getAttribute('target') === '_blank') {
              oldTarget = '_blank';
              el.setAttribute('target', '_self');
              setTimeout(function () { try { if (el && oldTarget) el.setAttribute('target', oldTarget); } catch (e) {} }, 2500);
            }
          }
        } catch (e) {}
        // 真正触发点击：合成完整指针/鼠标事件序列
        try {
          var cr = el.getBoundingClientRect();
          var clickOpt = { bubbles: true, cancelable: true, view: W, clientX: cr.left + cr.width / 2, clientY: cr.top + cr.height / 2 };
          var evNames = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
          for (var ei = 0; ei < evNames.length; ei++) {
            var evName = evNames[ei];
            if (evName.indexOf('pointer') === 0 && typeof W.PointerEvent !== 'function') continue;
            var EvCtor = (evName.indexOf('pointer') === 0) ? W.PointerEvent : W.MouseEvent;
            el.dispatchEvent(new EvCtor(evName, clickOpt));
          }
        } catch (e) {}
        // a 链接兜底：合成事件未触发导航时手动在当前页跳转（含中文自动编码）
        if (aHref) {
          var goUrl = fixUrl(aHref);
          setTimeout(function () {
            if (LEAVING) return;
            try {
              if (location.href === aHref || location.href === goUrl) location.href = goUrl;
            } catch (e) {}
          }, 450);
        }
        var clickRes = { success: true, tag: el.tagName, text: (el.innerText || el.value || '').trim().slice(0, 120), clicked: true, note: '已触发点击事件序列（pointer/mouse/click）' };
        if (aHref) { clickRes.link = aHref; clickRes.note = '已尝试在当前标签页打开链接'; }
        return Promise.resolve(JSON.stringify(clickRes));
      }
      if (name === 'navigate') {
        // AI 手写中文网址常编码出错：内置转换器自动百分号编码
        var rawUrl = String(args.url || '');
        var navUrl = fixUrl(rawUrl);
        if (!/^https?:\/\//i.test(navUrl)) return Promise.resolve(JSON.stringify({ success: false, error: '无效网址' }));
        setTimeout(function () { if (!LEAVING) location.href = navUrl; }, 300);
        var navRes = { success: true, url: navUrl, note: '即将跳转' };
        if (navUrl !== rawUrl) { navRes.urlFixed = true; navRes.originalUrl = rawUrl; navRes.note = '网址含中文/空格，已自动编码后跳转'; }
        return Promise.resolve(JSON.stringify(navRes));
      }
      if (name === 'web_search') {
        var scfg = getConfig();
        if (scfg.enableWebSearch === false) return Promise.resolve(JSON.stringify({ success: false, error: '网页搜索已在设置中关闭' }));
        return webSearch(args.query, args.numResults, args.source);
      }
      if (name === 'necromancy') {
        // 记忆焚化工的召回：凭召回 ID 从当前会话的焚化账本取回原文
        var ledger = [];
        try { ledger = (typeof currentConv === 'function' ? currentConv() : null); } catch (e) {}
        ledger = (ledger && ledger.crematorium) || [];
        if (!ledger.length && typeof GM_getValue === 'function') {
          // buildUI 外调用（无 currentConv）：从持久化会话兜底查找
          try {
            var allConvs = Store.get('conversations', []) || [];
            var rid0 = String(args.recallId || '');
            for (var ci = 0; ci < allConvs.length; ci++) {
              var led = allConvs[ci].crematorium || [];
              for (var li0 = 0; li0 < led.length; li0++) {
                if (led[li0].recallId === rid0) { ledger = [led[li0]]; break; }
              }
              if (ledger.length) break;
            }
          } catch (e2) {}
        }
        var rid = String(args.recallId || '');
        for (var li = 0; li < ledger.length; li++) {
          if (ledger[li].recallId === rid) {
            return Promise.resolve(JSON.stringify({ success: true, recallId: rid, tool: ledger[li].name, content: ledger[li].content }));
          }
        }
        return Promise.resolve(JSON.stringify({ success: false, error: '未找到召回 ID ' + rid + ' 对应的记忆（可能已被彻底清除或属于其他会话）' }));
      }
      if (name === 'recall_archive') {
        // 压缩原文召回：从当前会话的 archive 账本按关键词检索完整原文
        var acv = null;
        try { acv = (typeof currentConv === 'function' ? currentConv() : null); } catch (e3) {}
        var arcs = (acv && acv.archive) || [];
        var all = [];
        for (var ai = 0; ai < arcs.length; ai++) {
          var ms = (arcs[ai] && arcs[ai].messages) || [];
          for (var mi = 0; mi < ms.length; mi++) all.push(ms[mi]);
        }
        var q = String(args.query || '').trim().toLowerCase();
        var lim = Math.max(1, Math.min(20, parseInt(args.limit, 10) || 6));
        var picked = [];
        for (var pi = all.length - 1; pi >= 0 && picked.length < lim; pi--) {
          var am = all[pi];
          var txt = Array.isArray(am.content)
            ? am.content.map(function (p) { return (p && p.type === 'text') ? p.text : (p && p.type === 'image_url' ? '[图片]' : ''); }).join('\n')
            : String(am.content || am.text || '');
          var hay = (txt + ' ' + (am.name || '') + ' ' + (am.role || '')).toLowerCase();
          if (!q || hay.indexOf(q) !== -1) {
            var who = am.role === 'user' ? '[用户]' : am.role === 'tool' ? ('[工具·' + toolLabelOf(am.name) + ']') : am.role === 'summary' ? '[早期摘要]' : '[助手]';
            picked.push(who + ' ' + txt.slice(0, 8000));
          }
        }
        picked.reverse();
        return Promise.resolve(JSON.stringify({
          success: true, total: all.length, matched: picked.length,
          items: picked,
          note: picked.length ? '以上为已压缩原文中匹配的完整消息' : '归档原文中未找到匹配内容'
        }));
      }
      return Promise.resolve(JSON.stringify({ success: false, error: '未知工具：' + name }));
    } catch (e) { return Promise.resolve(JSON.stringify({ success: false, error: String(e && e.message || e) })); }
  }

  /* ============ Markdown + 公式渲染 ============ */
  /* KaTeX 多源懒加载：仅当消息真的包含公式才注入，逐源尝试（大陆可达的 npmmirror 优先兜底），
     单源 8 秒超时放弃，全部失败后不再重复注入。绝不在页面加载阶段预热，避免拖慢宿主网页 load 事件。 */
  var KATEX_SOURCES = [
    'https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.11/',
    'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/',
    'https://registry.npmmirror.com/katex/0.16.11/files/dist/'
  ];
  var _katexState = 'idle'; // idle | loading | ok | failed
  var _needsKatex = false;  // 本轮渲染出现了公式但引擎未就绪 → renderMessages 收口触发懒加载
  function loadKatex(cb) {
    if (W.katex) { _katexState = 'ok'; return cb(true); }
    if (_katexState === 'ok') return cb(true);
    if (_katexState === 'failed') return cb(false);
    if (_katexState === 'loading') { _katexCbs.push(cb); return; }
    _katexState = 'loading'; _katexCbs = [cb];
    function trySource(idx) {
      if (idx >= KATEX_SOURCES.length) { _katexState = 'failed'; finish(false); return; }
      var base = KATEX_SOURCES[idx];
      var link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = base + 'katex.min.css';
      var s = document.createElement('script');
      s.src = base + 'katex.min.js';
      var done = false, timer = null;
      function next() { if (done) return; done = true; clearTimeout(timer); try { s.remove(); link.remove(); } catch (e) {} trySource(idx + 1); }
      function finish(ok) { if (done) return; done = true; clearTimeout(timer); _katexState = ok ? 'ok' : 'failed'; var cbs = _katexCbs; _katexCbs = []; for (var i = 0; i < cbs.length; i++) { try { cbs[i](ok); } catch (e) {} } }
      s.onload = function () { if (W.katex) finish(true); else next(); };
      s.onerror = next;
      timer = setTimeout(next, 8000); // 单源超时 8 秒换下一源
      document.head.appendChild(link);
      document.head.appendChild(s);
    }
    trySource(0);
  }
  var _katexCbs = [];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  /* ============ 通用自写下拉菜单（全部替代原生 select） ============ */
  var _ddRegistry = [];
  function closeAllDropdowns() {
    for (var i = 0; i < _ddRegistry.length; i++) { try { _ddRegistry[i](); } catch (e) {} }
  }
  /* opts: { items:[{v,label}], get:()=>v, set:(v)=>void, onPick:(v)=>void, small?, block?, up? } */
  function buildDropdown(host, opts) {
    var box = document.createElement('span');
    box.className = 'aa-dd' + (opts.up ? ' up' : '');
    box.innerHTML = '<button type="button" class="aa-ddbtn' + (opts.small ? ' aa-ddbtn-sm' : '') + '">' +
      (opts.icon ? '<span class="aa-ddico">' + opts.icon + '</span>' : '') +
      '<span class="aa-ddlabel"></span><span class="aa-ddcaret">▾</span></button>' +
      '<div class="aa-ddmenu"></div>';
    host.appendChild(box);
    var btn = box.children[0], menu = box.children[1];
    var label = box.querySelector('.aa-ddlabel');
    var items = opts.items || [];
    function labelOf(v) {
      for (var i = 0; i < items.length; i++) if (items[i].v === v) return items[i].label;
      return String(v);
    }
    function refresh() {
      var cur = opts.get();
      label.textContent = labelOf(cur);
      menu.innerHTML = items.map(function (it) {
        return '<div class="aa-mopt' + (it.v === cur ? ' active' : '') + '" data-v="' + esc(it.v) + '">' +
          '<span class="aa-mo-name">' + esc(it.label) + '</span>' +
          (it.v === cur ? '<span class="aa-mo-check">✓</span>' : '') + '</div>';
      }).join('');
    }
    function close() { box.classList.remove('open'); }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var was = box.classList.contains('open');
      closeAllDropdowns();
      if (!was) { refresh(); box.classList.add('open'); }
    });
    menu.addEventListener('click', function (e) {
      var opt = e.target.closest('[data-v]');
      if (!opt) return;
      e.stopPropagation();
      var v = opt.getAttribute('data-v');
      opts.set(v);
      close(); refresh();
      if (opts.onPick) opts.onPick(v);
    });
    _ddRegistry.push(close);
    refresh();
    return { refresh: refresh, close: close, el: box };
  }

  function renderMarkdown(text) {
    var src = String(text == null ? '' : text);
    var formulas = [];
    src = src.replace(/\$\$([\s\S]+?)\$\$/g, function (_, f) { formulas.push({ inline: false, f: f }); return '\u0000F' + (formulas.length - 1) + '\u0000'; });
    src = src.replace(/\$([^$\n]+?)\$/g, function (_, f) { formulas.push({ inline: true, f: f }); return '\u0000F' + (formulas.length - 1) + '\u0000'; });

    var html = esc(src);
    html = html.replace(/```([\s\S]*?)```/g, function (_, code) { return '<pre><code>' + code.replace(/^\n/, '') + '</code></pre>'; });
    html = html.replace(/`([^`\n]+?)`/g, '<code>$1</code>');
    html = html.replace(/^###\s+(.+)$/gm, '<h3>$1</h3>').replace(/^##\s+(.+)$/gm, '<h2>$1</h2>').replace(/^#\s+(.+)$/gm, '<h1>$1</h1>');
    html = html.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\n]+?)\*/g, '$1<em>$2</em>');
    html = html.replace(/^&gt;\s?(.+)$/gm, '<blockquote>$1</blockquote>');
    html = html.replace(/^\s*[-*]\s+(.+)$/gm, '<li>$1</li>').replace(/^\s*\d+\.\s+(.+)$/gm, '<li>$1</li>');
    // Markdown 表格：| 表头 | / |---|---| / | 行 | → <table>（在 li 包裹之前解析）
    html = html.replace(/(^\|[^\n]*\n\|[ :\-|]+\n(?:\|[^\n]*\n?)+)/gm, function (_, blk) {
      var rows = blk.replace(/\n$/, '').split('\n');
      function cells(r) { return r.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|'); }
      var head = cells(rows[0]).map(function (c) { return '<th>' + c.trim() + '</th>'; }).join('');
      var body = '';
      for (var ri = 2; ri < rows.length; ri++) {
        if (!/\S/.test(rows[ri])) continue;
        body += '<tr>' + cells(rows[ri]).map(function (c) { return '<td>' + c.trim() + '</td>'; }).join('') + '</tr>';
      }
      return '<table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
    });
    // 连续 <li> 行合并进单个 <ul>：线性扫描，避免旧正则在长列表/长回答上 O(n²) 回溯卡死
    var _lines = html.split('\n'), _out = [], _inUl = false;
    for (var _li = 0; _li < _lines.length; _li++) {
      var _isLi = /^\s*<li>/.test(_lines[_li]);
      if (_isLi && !_inUl) { _out.push('<ul>'); _inUl = true; }
      else if (!_isLi && _inUl) { _out.push('</ul>'); _inUl = false; }
      _out.push(_lines[_li]);
    }
    if (_inUl) _out.push('</ul>');
    html = _out.join('\n');
    html = html.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    html = html.replace(/^\s*---+\s*$/gm, '<hr>');
    html = html.replace(/\n/g, '<br>');

    var _hadPendingFormula = false;
    html = html.replace(/\u0000F(\d+)\u0000/g, function (_, idx) {
      var item = formulas[+idx];
      if (!item) return '';
      if (W.katex) {
        try { return W.katex.renderToString(item.f, { displayMode: !item.inline, throwOnError: false }); }
        catch (e) { return esc((item.inline ? '$' : '$$') + item.f + (item.inline ? '$' : '$$')); }
      }
      if (_katexState !== 'failed') _hadPendingFormula = true; // 有公式但 KaTeX 未就绪
      return esc((item.inline ? '$' : '$$') + item.f + (item.inline ? '$' : '$$'));
    });
    if (_hadPendingFormula) _needsKatex = true; // 由 renderMessages 收口触发懒加载，成功后重渲染
    return html;
  }

  /* ============ 液态玻璃样式 ============ */
  var CSS = '' +
    '#aa-wrap{all:initial;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",Roboto,sans-serif;' +
      '--aa-c1:#5b8cff;--aa-c2:#a06bff;--aa-c1-light:#a5b4fc;--aa-c2-dark:#6d28d9;' +
      '--aa-c1-rgb:91,140,255;--aa-c2-rgb:160,107,255;--aa-soft-rgb:238,242,255;--aa-border-rgb:199,210,254;}' +
    '#aa-wrap *{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}' +
    /* 悬浮球容器：拖拽移动的是它（对齐 hxtx-hi/Genshin-Wiki-Beautify） */
    '#aa-stage{position:fixed;left:0;top:0;z-index:2147483000;}' +
    '#aa-fab{position:relative;width:52px;height:52px;border-radius:50%;' +
      'background:rgba(255,255,255,.62);-webkit-backdrop-filter:blur(20px) saturate(180%);backdrop-filter:blur(20px) saturate(180%);' +
      'border:1px solid rgba(255,255,255,.6);box-shadow:0 4px 20px rgba(20,24,48,.18), inset 0 1px 0 rgba(255,255,255,.7);' +
      'cursor:grab;display:flex;align-items:center;justify-content:center;user-select:none;-webkit-user-select:none;' +
      'touch-action:none;transition:box-shadow .2s ease, transform .2s ease, opacity .2s ease;}' +
    '#aa-fab::after{content:"";position:absolute;inset:0;border-radius:50%;background:linear-gradient(135deg,rgba(var(--aa-c1-rgb),.18),rgba(var(--aa-c2-rgb),.18));pointer-events:none;}' +
    /* 悬浮球图标：斜体粗体 AI（不再沿用原神美化的菱形） */
    '#aa-fab::before{content:"AI";position:relative;z-index:1;font-family:Georgia,"Times New Roman",serif;' +
      'font-style:italic;font-weight:800;font-size:23px;letter-spacing:-1.5px;line-height:1;' +
      'background:linear-gradient(135deg,var(--aa-c1),var(--aa-c2));-webkit-background-clip:text;background-clip:text;' +
      '-webkit-text-fill-color:transparent;filter:drop-shadow(0 1px 2px rgba(var(--aa-c1-rgb),.35));pointer-events:none;}' +
    '#aa-fab:hover{box-shadow:0 8px 28px rgba(20,24,48,.28), inset 0 1px 0 rgba(255,255,255,.8);}' +
    '#aa-fab:active{cursor:grabbing;transform:scale(.92);}' +
    '#aa-fab.hidden{opacity:0;transform:scale(.6);pointer-events:none;visibility:hidden;transition:box-shadow .2s ease,transform .2s ease,opacity .2s ease,visibility 0s linear .21s;}' +
    /* 面板：aichat 风格纯白实底 */
    '#aa-panel{position:absolute;right:0;bottom:68px;width:420px;height:680px;max-width:calc(100vw - 32px);max-height:calc(100vh - 120px);' +
      'background:#fff;' +
      'border:1px solid rgba(0,0,0,.08);box-shadow:0 12px 40px rgba(15,23,42,.12);' +
      'border-radius:18px;display:flex;flex-direction:column;overflow:hidden;transform-origin:bottom right;' +
      'transition:transform .34s cubic-bezier(.34,1.3,.5,1),opacity .26s ease;z-index:2147483001;}' +
    /* 关闭时延迟挂 visibility:hidden：动画播完彻底移出合成层，避免关闭后仍常驻全屏模糊重绘（空闲卡顿主因之一） */
    '#aa-panel.hidden{transform:scale(.85) translateY(24px);opacity:0;pointer-events:none;visibility:hidden;' +
      'transition:transform .34s cubic-bezier(.34,1.3,.5,1),opacity .26s ease,visibility 0s linear .27s;}' +
    '@media (max-width:600px){#aa-panel{position:fixed;inset:0;right:0;bottom:0;width:100%;height:100%;max-width:none;max-height:none;border-radius:0;border:0;transform-origin:center;}#aa-panel.hidden{transform:translateY(100%);}}' +
    /* 桌面端分屏：左侧原网页、右侧竖屏窄栏显示 AI 面板；关闭后移除 aa-split 完全恢复 */
    'html{--aa-split-w:0px;}' +
    'html.aa-split{--aa-split-w:min(420px,calc(100vw - 360px));width:calc(100% - var(--aa-split-w))!important;overflow-x:hidden!important;}' +
    'html.aa-split body{max-width:100%!important;overflow-x:clip!important;}' +
    'html.aa-split #aa-panel{position:fixed;top:0;right:0;bottom:0;left:auto;width:var(--aa-split-w);height:100%;max-width:none;max-height:none;border-radius:0;border:0;border-left:1px solid rgba(0,0,0,.08);box-shadow:-4px 0 24px rgba(15,23,42,.08);transform-origin:right center;}' +
    'html.aa-split #aa-panel.hidden{transform:translateX(100%);opacity:0;}' +
    '#aa-head{height:50px;min-height:50px;display:flex;align-items:center;gap:4px;padding:0 14px;background:#fff;border-bottom:1px solid rgba(0,0,0,.06);color:#0f1115;}' +
    '#aa-head .aa-title{font-size:15px;font-weight:600;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '#aa-ctx{font-size:11px;color:#9ca3af;white-space:nowrap;flex-shrink:0;}' +
    '#aa-ctx:empty{display:none;}' +
    '.aa-ib{width:34px;height:34px;border:0;background:transparent;color:#4b5563;border-radius:9px;display:flex;align-items:center;justify-content:center;cursor:pointer;flex:none;}' +
    '.aa-ib:active{background:rgba(var(--aa-c1-rgb),.12);}.aa-ib svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}' +
    '#aa-msgs{flex:1;overflow-y:auto;padding:16px 16px;background:#fff;-webkit-overflow-scrolling:touch;}' +
    /* content-visibility:auto：视口外的历史消息跳过布局与绘制，长对话滚动/合成大幅减负 */
    '.aa-msg{margin-bottom:16px;display:flex;flex-direction:column;content-visibility:auto;contain-intrinsic-size:auto 96px;}.aa-msg.user{align-items:flex-end;}.aa-msg.assistant{align-items:flex-start;}' +
    '.aa-welcome{min-height:60vh;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px 20px;color:var(--aa-c1);font-size:24px;font-weight:600;letter-spacing:.02em;line-height:1.4;}' +
    '.aa-bubble{max-width:calc(100% - 48px);padding:10px 15px;border-radius:18px;font-size:15px;line-height:1.7;word-break:break-word;}' +
    '.aa-msg.user .aa-bubble{background:rgba(var(--aa-c1-rgb),.1);color:#0f1115;border-bottom-right-radius:6px;}' +
    '.aa-msg.assistant .aa-bubble{background:transparent;color:#0f1115;border-radius:0;padding:0;width:100%;max-width:100%;}' +
    '.aa-bubble h1,.aa-bubble h2,.aa-bubble h3{margin:8px 0 4px;font-size:15px;}.aa-bubble pre{background:rgba(15,23,42,.88);color:#e2e8f0;padding:10px;border-radius:8px;overflow:auto;font-size:12px;}' +
    '.aa-bubble code{background:rgba(241,245,249,.9);padding:1px 5px;border-radius:4px;font-size:13px;}.aa-bubble pre code{background:none;padding:0;}' +
    '.aa-bubble table{border-collapse:collapse;margin:8px 0;font-size:12.5px;max-width:100%;display:block;overflow-x:auto;white-space:nowrap;}' +
    '.aa-bubble th,.aa-bubble td{border:1px solid rgba(var(--aa-border-rgb),1);padding:5px 9px;text-align:left;}' +
    '.aa-bubble th{background:rgba(var(--aa-soft-rgb),.75);font-weight:600;}' +
    '.aa-fcard{display:flex;align-items:center;gap:11px;margin:8px 0 2px;padding:11px 13px;border-radius:12px;background:rgba(var(--aa-soft-rgb),.6);border:1px solid rgba(var(--aa-border-rgb),.8);text-decoration:none;cursor:pointer;max-width:100%;}' +
    '.aa-fcard .aa-fc-ico{flex:none;width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#22b8cf,#1a91a8);display:flex;align-items:center;justify-content:center;}' +
    '.aa-fcard .aa-fc-ico svg{width:20px;height:20px;color:#fff;}' +
    '.aa-fcard .aa-fc-name{font-size:14px;font-weight:600;color:#0f1115;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.aa-fcard .aa-fc-sub{font-size:11.5px;color:#9ca3af;margin-top:2px;}' +
    '.aa-bubble blockquote{margin:6px 0;padding:4px 10px;border-left:3px solid rgba(var(--aa-border-rgb),.9);color:#6b7280;}.aa-bubble ul{margin:6px 0;padding-left:20px;}.aa-bubble a{color:var(--aa-c1);}' +
    '.aa-bubble .katex-display{overflow-x:auto;}' +
    /* 思考轨迹：折叠只显示第一次 thinking 摘要，展开为按时间顺序的 thinking/工具行 + --end-- */
    '.aa-think{margin:0 0 10px;font-size:12px;color:#8a8f99;}' +
    '.aa-think-row{display:inline-flex;align-items:center;gap:5px;cursor:pointer;user-select:none;color:#8a8f99;padding:2px 0;}' +
    '.aa-think-row .aa-tlabel{font-style:italic;}' +
    '.aa-think.thinking .aa-tlabel{background:linear-gradient(90deg,#b3b9c4,#4b5563,#b3b9c4);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;animation:aa-shimmer 1.6s linear infinite;}' +
    '.aa-think-row .aa-topen{color:#adb2b8;font-style:normal;font-size:11px;}' +
    '.aa-think.open .aa-topen{display:none;}' +
    '@keyframes aa-shimmer{to{background-position:-200% 0}}' +
    '.aa-think-detail{display:none;margin-top:4px;border-left:1px solid #e5e7eb;padding-left:10px;}' +
    '.aa-think.open .aa-think-detail{display:block;}' +
    '.aa-tline{font-size:11.5px;color:#8a8f99;line-height:1.7;}' +
    '.aa-tline-h{display:inline-flex;align-items:center;gap:5px;cursor:pointer;user-select:none;}' +
    '.aa-tline-h:hover{color:#61666b;}' +
    '.aa-tline-h .aa-tl-more{color:#adb2b8;font-size:10.5px;}' +
    '.aa-tline.open .aa-tl-more{color:var(--aa-c1);}' +
    '.aa-tline-detail{display:none;margin:3px 0 7px 10px;padding:8px 10px;border-radius:8px;background:#f9fafb;color:#61666b;font-size:11.5px;line-height:1.65;max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-word;}' +
    '.aa-tline.open .aa-tline-detail{display:block;}' +
    '.aa-tend{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;color:#c0c4cc;padding:2px 0;}' +
    '.aa-tline-detail .aa-titem{margin-top:4px;font-size:11px;color:#61666b;}.aa-tline-detail .aa-titem b{color:#0f1115;}' +
    '.aa-tline-detail pre{margin:3px 0 0;white-space:pre-wrap;word-break:break-all;background:#fff;padding:6px;border-radius:6px;max-height:160px;overflow:auto;font-size:11px;}' +
    '.aa-tline-detail .aa-shot{display:block;max-width:100%;max-height:220px;object-fit:contain;margin:6px 0 2px;border-radius:8px;border:1px solid rgba(0,0,0,.08);background:#fff;}' +
    '.aa-tomb{color:#9aa0a6;font-style:italic;}.aa-tomb .aa-ti{color:#e0703a;font-style:normal;font-weight:600;}' +
    '.aa-sumcard{background:linear-gradient(135deg,rgba(var(--aa-c1-rgb),.08),rgba(var(--aa-c2-rgb),.08));border:1px dashed rgba(var(--aa-c1-rgb),.4);border-radius:10px;padding:8px 10px;font-size:12px;}' +
    '.aa-sumcard .aa-sumhead{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:600;color:var(--aa-c2-dark);font-size:12px;margin-bottom:4px;}' +
    '.aa-sumcard .aa-sumtext{color:var(--aa-muted,#6b7280);font-size:12px;white-space:pre-wrap;max-height:140px;overflow:auto;overscroll-behavior:contain;}' +
    '.aa-summore{border:0;background:transparent;color:var(--aa-c1);font-size:12px;font-weight:600;cursor:pointer;padding:2px 4px;font-family:inherit;flex:none;}' +
    '.aa-sumarchive{display:none;margin-top:8px;padding-top:8px;border-top:1px solid rgba(var(--aa-c1-rgb),.22);max-height:320px;overflow:auto;overscroll-behavior:contain;}' +
    '.aa-sumarchive.open{display:block;}' +
    '.aa-arow{font-size:12px;line-height:1.6;padding:6px 0;border-bottom:1px solid rgba(0,0,0,.05);white-space:pre-wrap;word-break:break-word;color:#374151;}' +
    '.aa-arow b{display:block;color:var(--aa-c1);font-weight:600;font-size:11px;margin-bottom:2px;}' +
    '.aa-cutdiv{display:flex;align-items:center;gap:10px;margin:14px 2px;color:var(--aa-muted,#9aa0a6);font-size:11px;}' +
    '.aa-cutdiv::before,.aa-cutdiv::after{content:"";flex:1;height:1px;background:rgba(0,0,0,.09);}' +
    '.aa-cutdiv span{white-space:nowrap;letter-spacing:.05em;}' +
    '.aa-typing{display:inline-flex;gap:4px;}.aa-typing i{width:6px;height:6px;border-radius:50%;background:var(--aa-c1-light);animation:aa-blink 1s infinite;}.aa-typing i:nth-child(2){animation-delay:.2s;}.aa-typing i:nth-child(3){animation-delay:.4s;}' +
    '@keyframes aa-blink{0%,60%,100%{opacity:.3}30%{opacity:1}}' +
    /* 底部输入框：模仿 aichat 一体化圆角卡片（细边框 + 上方输入 + 下方圆形工具行） */
    '#aa-inputbar{border-top:0;background:#fff;padding:8px 12px 12px;}' +
    '.aa-composer{border:1px solid rgba(0,0,0,.1);border-radius:20px;background:#fff;padding:10px 10px 8px;display:flex;flex-direction:column;gap:6px;box-shadow:0 2px 10px rgba(15,23,42,.04);}' +
    '#aa-input{width:100%;resize:none;border:0;outline:none;background:transparent;padding:4px 6px;font-size:15px;line-height:1.5;max-height:110px;min-height:38px;font-family:inherit;color:#0f1115;}' +
    '#aa-input::placeholder{color:#9ca3af;}' +
    '.aa-combar{display:flex;align-items:center;justify-content:space-between;gap:6px;}' +
    '.aa-comleft{display:flex;align-items:center;gap:5px;flex-wrap:nowrap;flex:1;min-width:0;}' +
    '.aa-comright{display:flex;align-items:center;gap:6px;flex:none;}' +
    '.aa-pill,.aa-toggle{height:30px;border:1px solid rgba(0,0,0,.1);border-radius:999px;background:#fff;color:#61666b;display:inline-flex;align-items:center;gap:5px;padding:0 10px;font-size:12px;cursor:pointer;flex:none;font-family:inherit;white-space:nowrap;}' +
    '.aa-pill svg,.aa-toggle svg{width:14px;height:14px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}' +
    '.aa-toggle.on{color:var(--aa-c1);border-color:rgba(var(--aa-c1-rgb),.4);background:rgba(var(--aa-c1-rgb),.08);}' +
    /* 窄屏自适应：放不下时除模型选择外的按钮收成仅图标圆形，始终一排 */
    '#aa-inputbar.measure .aa-comleft{flex:none;}' +
    '#aa-inputbar.compact .aa-toggle{width:30px;height:30px;padding:0;justify-content:center;border-radius:50%;}' +
    '#aa-inputbar.compact .aa-toggle .aa-tlabel{display:none;}' +
    '#aa-inputbar.compact #aa-depthbox .aa-ddbtn-sm{width:30px;height:30px;padding:0;justify-content:center;border-radius:50%;}' +
    '#aa-inputbar.compact #aa-depthbox .aa-ddcaret,#aa-inputbar.compact #aa-depthbox .aa-ddlabel{display:none;}' +
    '#aa-inputbar.compact .aa-ddico{display:flex;}' +
    '#aa-inputbar.compact .aa-modelbtn{max-width:148px;}' +
    '.aa-sel{border:0;border-radius:8px;padding:5px 8px;font-size:12px;background:#f1f3f5;color:#374151;max-width:46%;font-family:inherit;}' +
    '#aa-send{width:32px;height:32px;flex:none;border:0;border-radius:50%;background:rgba(var(--aa-c1-rgb),.18);color:var(--aa-c1);display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
    '#aa-send:disabled{opacity:.45;}#aa-send svg{width:17px;height:17px;fill:currentColor;}' +
    '#aa-drawer{position:absolute;inset:0;z-index:5;display:flex;transform:translateX(-100%);transition:transform .32s cubic-bezier(.34,1.3,.5,1);}' +
    '#aa-drawer.open{transform:translateX(0);}#aa-drawer .aa-mask{position:absolute;inset:0;background:rgba(15,23,42,.32);}' +
    '#aa-drawer .aa-side{position:relative;width:82%;max-width:320px;height:100%;background:#fff;display:flex;flex-direction:column;}' +
    '.aa-side-head{padding:14px 16px;display:flex;align-items:center;gap:8px;border-bottom:1px solid rgba(0,0,0,.06);}.aa-side-head b{font-size:15px;flex:1;color:#0f1115;}' +
    '.aa-new{border:0;background:#f1f3f5;color:#0f1115;border-radius:16px;padding:7px 12px;font-size:13px;cursor:pointer;font-family:inherit;}' +
    '#aa-convlist{flex:1;overflow-y:auto;padding:8px;}' +
    '.aa-conv{display:flex;align-items:center;gap:8px;padding:11px 12px;border-radius:10px;cursor:pointer;margin-bottom:2px;}.aa-conv.active{background:#f1f3f5;}' +
    '.aa-conv .aa-ct{font-size:14px;color:#0f1115;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.aa-conv .aa-cd{font-size:11px;color:#adb2b8;}.aa-conv .aa-del{border:0;background:transparent;color:#adb2b8;font-size:15px;padding:2px 6px;cursor:pointer;}' +
    /* 设置弹窗：固定尺寸白色弹层 + 左侧导航 + 行式布局 + 药丸开关（风格对齐 aichat） */
    '#aa-setmask{position:absolute;inset:0;z-index:9;background:rgba(0,0,0,.36);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);opacity:0;visibility:hidden;transition:opacity .24s ease,visibility .24s;display:flex;align-items:center;justify-content:center;padding:14px;}' +
    '#aa-setmask.open{opacity:1;visibility:visible;}#aa-setmask.open .aa-set{transform:none;}' +
    '.aa-set{width:340px;height:470px;max-width:calc(100vw - 28px);max-height:88%;background:#fff;border-radius:20px;box-shadow:0 18px 56px rgba(15,23,42,.22);display:flex;flex-direction:column;overflow:hidden;transform:scale(.95);transition:transform .3s cubic-bezier(.34,1.3,.5,1);}' +
    '@media (max-width:600px){.aa-set{width:100%;max-width:none;height:78%;max-height:none;border-radius:20px 20px 0 0;align-self:flex-end;transform:translateY(100%);transition:transform .34s cubic-bezier(.34,1.25,.5,1);}#aa-setmask{padding:0;align-items:flex-end;}}' +
    '.aa-set h3{margin:0;font-size:16px;font-weight:600;color:#0f1115;}.aa-set-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 10px;flex-shrink:0;}' +
    '.aa-setmain{flex:1;display:flex;min-height:0;}' +
    '.aa-nav{width:86px;flex:none;display:flex;flex-direction:column;gap:4px;padding:2px 0 0 12px;}' +
    '.aa-navitem{padding:9px 10px;font-size:13px;color:#4b5563;border-radius:10px;cursor:pointer;user-select:none;}' +
    '.aa-navitem.active{background:rgba(15,23,42,.06);color:#0f1115;font-weight:600;}' +
    '.aa-navitem[data-tab^="ext-"]{font-size:12px;padding:9px 6px;}' +
    '.aa-panewrap{flex:1;min-width:0;overflow-y:auto;padding:2px 16px 14px 14px;position:relative;}' +
    '.aa-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid rgba(0,0,0,.06);font-size:14px;color:#0f1115;}.aa-row>span{flex:1;min-width:0;}' +
    '.aa-switch{flex:none;width:36px;height:20px;border-radius:10px;border:0;padding:0;background:#d5d8e0;position:relative;cursor:pointer;transition:background 180ms cubic-bezier(.16,1,.3,1);}' +
    '.aa-switch .aa-knob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18);transition:transform 180ms cubic-bezier(.16,1,.3,1);}' +
    '.aa-switch.on{background:var(--aa-c1);}.aa-switch.on .aa-knob{transform:translateX(16px);}' +
    '.aa-x{width:30px;height:30px;flex:none;border:0;border-radius:9px;background:#f1f3f5;color:#4b5563;display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
    '.aa-x svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;}' +
    '.aa-field{margin-bottom:12px;}.aa-field label{display:block;font-size:13px;color:#0f1115;margin-bottom:6px;}' +
    '.aa-field input,.aa-field select{width:100%;border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:9px 11px;font-size:14px;outline:none;font-family:inherit;background:#fff;color:#0f1115;}' +
    '.aa-field input:focus,.aa-field select:focus{border-color:var(--aa-c1);}.aa-sub{font-size:13px;font-weight:600;color:#0f1115;margin:14px 0 8px;border-top:1px solid rgba(0,0,0,.06);padding-top:12px;}' +
    '.aa-chips{display:flex;flex-wrap:wrap;gap:6px;}.aa-chip{font-size:12px;background:#f1f3f5;border-radius:16px;padding:5px 9px;display:inline-flex;align-items:center;gap:5px;color:#374151;}.aa-chip .x{cursor:pointer;color:#9ca3af;}' +
    '.aa-btnline{display:flex;gap:8px;margin-top:10px;}.aa-btnline button{flex:1;padding:9px;border-radius:10px;border:1px solid rgba(0,0,0,.1);background:#fff;font-size:13px;cursor:pointer;color:#374151;}.aa-btnline button.primary{background:var(--aa-c1);color:#fff;border-color:var(--aa-c1);}' +
    '.aa-field.ctxnum{display:flex;gap:8px;}.aa-field.ctxnum label{flex:1;display:block;font-size:13px;color:#0f1115;margin-bottom:0;}.aa-field.ctxnum input{margin-top:5px;font-size:13px;padding:8px 10px;}' +
    '.aa-chip.on{background:rgba(var(--aa-c1-rgb),.12);color:var(--aa-c1);border:1px solid rgba(var(--aa-c1-rgb),.35);}' +
    '.aa-ce-add{display:flex;gap:6px;margin-top:8px;}.aa-ce-add input{width:100%;min-width:0;border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:8px 9px;font-size:12px;outline:none;font-family:inherit;background:#fff;color:#0f1115;}.aa-ce-add input:focus{border-color:var(--aa-c1);}.aa-ce-add button{flex:none;border:0;border-radius:10px;padding:0 12px;background:var(--aa-c1);color:#fff;font-size:12px;cursor:pointer;font-family:inherit;}' +
    '.aa-note{font-size:12px;color:#9ca3af;line-height:1.5;margin-top:4px;}' +
    '.aa-extrow{display:flex;align-items:center;gap:6px;padding:10px 0;border-bottom:1px solid rgba(0,0,0,.06);font-size:13px;color:#0f1115;}' +
    '.aa-extrow .aa-extname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.aa-extrow button{border:1px solid rgba(0,0,0,.1);background:#fff;border-radius:8px;color:#4b5563;font-size:12px;padding:5px 8px;cursor:pointer;font-family:inherit;flex:none;}' +
    '.aa-extrow button.on{background:var(--aa-c1);color:#fff;border-color:var(--aa-c1);}' +
    '.aa-extrow button.danger{color:#ef4444;}' +
    /* 拓展抽屉嵌入设置标签页时铺满内容区 */
    '.aa-tabpane[data-pane^="ext-"]{position:absolute;inset:0;overflow:hidden;padding:0;z-index:1;}' +
    '#aa-setmask .aa-tabpane .aa-ext-embed{position:absolute;inset:0;z-index:1;padding:0;align-items:stretch;justify-content:stretch;}' +
    '#aa-setmask .aa-tabpane .aa-ext-embed .aa-ws-mask,#aa-setmask .aa-tabpane .aa-ext-embed .aa-sc-mask,#aa-setmask .aa-tabpane .aa-ext-embed .aa-ct-mask{display:none;}' +
    '#aa-setmask .aa-tabpane .aa-ext-embed .aa-ws-card,#aa-setmask .aa-tabpane .aa-ext-embed .aa-sc-card,#aa-setmask .aa-tabpane .aa-ext-embed .aa-ct-card{width:100%;height:100%;max-width:100%;max-height:100%;border-radius:0;box-shadow:none;}' +
    '#aa-setmask .aa-tabpane .aa-ext-embed #aa-ws-x,#aa-setmask .aa-tabpane .aa-ext-embed #aa-sc-x,#aa-setmask .aa-tabpane .aa-ext-embed #aa-ct-x{display:none;}' +
    /* 搜索渠道 / 引擎多选优先级行 */
    '.aa-chanrow{display:flex;align-items:center;gap:6px;padding:7px 0;border-bottom:1px solid rgba(0,0,0,.05);font-size:13px;color:#0f1115;}' +
    '.aa-chanrow .aa-chk{width:16px;height:16px;flex:none;border:1px solid #cbd5e1;border-radius:5px;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:11px;color:#fff;}' +
    '.aa-chanrow.on .aa-chk{background:var(--aa-c1);border-color:var(--aa-c1);}' +
    '.aa-chanrow .aa-chname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;}' +
    '.aa-chanrow .aa-rank{color:var(--aa-c1);font-weight:600;margin-right:5px;}' +
    '.aa-chanrow button{border:1px solid rgba(0,0,0,.1);background:#fff;border-radius:7px;color:#6b7280;font-size:11px;line-height:1;padding:5px 7px;cursor:pointer;font-family:inherit;flex:none;}' +
    '.aa-chanrow button:disabled{opacity:.3;}' +
    '.aa-chanrow button.danger{color:#ef4444;}' +
    '#aa-newtop.disabled{opacity:.35;}' +
    '.aa-tabpane{display:none;}.aa-tabpane.active{display:block;animation:aaFadeIn .22s ease;}' +
    '@keyframes aaFadeIn{from{opacity:0;transform:translateY(6px);}to{opacity:1;transform:none;}}' +
    '#aa-toast{position:absolute;left:50%;bottom:76px;transform:translateX(-50%);background:rgba(17,24,39,.9);color:#fff;font-size:13px;padding:8px 14px;border-radius:20px;opacity:0;transform:translateX(-50%) translateY(8px);transition:opacity .24s ease,transform .3s cubic-bezier(.34,1.3,.5,1);pointer-events:none;z-index:20;white-space:nowrap;max-width:90%;overflow:hidden;text-overflow:ellipsis;}' +
    '#aa-toast.show{opacity:1;transform:translateX(-50%) translateY(0);}' +
    /* 滚动穿透防护：面板内滚动容器隔离滚动链 */
    '#aa-msgs,#aa-convlist,.aa-set,.aa-tline-detail,.aa-bubble pre,.aa-bubble .katex-display{overscroll-behavior:contain;-webkit-overflow-scrolling:touch;}' +
    /* 自定义模型下拉菜单（模仿 aichat 胶囊按钮，替代原生 select） */
    '.aa-modelbox{position:relative;display:inline-flex;max-width:60%;}' +
    '.aa-modelbtn{height:30px;border:1px solid rgba(0,0,0,.1);border-radius:999px;background:#fff;color:var(--aa-c1);display:inline-flex;align-items:center;gap:5px;padding:0 10px;cursor:pointer;font-family:inherit;font-size:12px;max-width:190px;}' +
    '.aa-modelbtn .aa-mico{flex:none;width:14px;height:14px;display:flex;align-items:center;justify-content:center;}' +
    '.aa-modelbtn .aa-mico svg{width:14px;height:14px;}' +
    '.aa-modelbtn .aa-mname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.aa-modelbtn .aa-mcaret{display:none;}' +
    '.aa-modelbtn .aa-mcaret{font-size:10px;color:var(--aa-c1);transition:transform .2s;flex:none;}.aa-btnline button,.aa-switch,.aa-new,#aa-send,.aa-ib,.aa-modelbtn{transition:transform .18s cubic-bezier(.34,1.5,.55,1),background .2s,box-shadow .2s;}.aa-btnline button:active,.aa-switch:active,.aa-new:active,.aa-ib:active,.aa-modelbtn:active{transform:scale(.92);}' +
    '.aa-modelbox.open .aa-mcaret{transform:rotate(180deg);}' +
    '.aa-modelmenu{position:absolute;left:0;bottom:calc(100% + 6px);opacity:0;visibility:hidden;transform:translateY(8px) scale(.96);transform-origin:bottom left;transition:transform .28s cubic-bezier(.34,1.3,.5,1),opacity .2s ease,visibility .28s;min-width:190px;max-width:78vw;max-height:260px;overflow-y:auto;background:#fff;border:1px solid rgba(0,0,0,.08);box-shadow:0 10px 32px rgba(15,23,42,.18);border-radius:14px;padding:5px;z-index:40;}' +
    '.aa-modelbox.open .aa-modelmenu{opacity:1;visibility:visible;transform:none;}' +
    '.aa-modelmenu .aa-mopt,.aa-ddmenu .aa-mopt,.aa-plusmenu .aa-mopt{display:flex;align-items:center;gap:8px;padding:8px 9px;border-radius:9px;font-size:13px;color:#374151;cursor:pointer;}' +
    '.aa-modelmenu .aa-mopt:hover,.aa-ddmenu .aa-mopt:hover,.aa-plusmenu .aa-mopt:hover{background:rgba(var(--aa-soft-rgb),.9);}' +
    '.aa-modelmenu .aa-mopt.active,.aa-ddmenu .aa-mopt.active{color:var(--aa-c1);font-weight:600;background:rgba(var(--aa-c1-rgb),.1);}' +
    '.aa-modelmenu .aa-mopt .aa-mo-ico,.aa-ddmenu .aa-mopt .aa-mo-ico,.aa-plusmenu .aa-mopt .aa-mo-ico{width:16px;height:16px;flex:none;display:flex;align-items:center;justify-content:center;color:var(--aa-c1);}' +
    '.aa-modelmenu .aa-mopt .aa-mo-ico svg,.aa-ddmenu .aa-mopt .aa-mo-ico svg,.aa-plusmenu .aa-mopt .aa-mo-ico svg{width:15px;height:15px;}' +
    '.aa-modelmenu .aa-mopt .aa-mo-name,.aa-ddmenu .aa-mopt .aa-mo-name,.aa-plusmenu .aa-mopt .aa-mo-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.aa-modelmenu .aa-mopt .aa-mo-check,.aa-ddmenu .aa-mopt .aa-mo-check{color:var(--aa-c1);font-weight:700;flex:none;}' +
    /* 通用自写下拉菜单（替换全部原生 select） */
    '.aa-dd{position:relative;display:inline-flex;}' +
    '.aa-ddbtn{display:inline-flex;align-items:center;justify-content:space-between;gap:8px;min-width:130px;border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:8px 11px;font-size:13px;background:#fff;color:#0f1115;cursor:pointer;font-family:inherit;}' +
    '.aa-ddbtn:focus{outline:none;border-color:var(--aa-c1);}' +
    '.aa-ddbtn .aa-ddcaret{font-size:10px;color:#9ca3af;transition:transform .2s;flex:none;}' +
    '.aa-dd.open .aa-ddcaret{transform:rotate(180deg);}' +
    '.aa-ddbtn-sm{height:30px;border:1px solid rgba(0,0,0,.1);background:#fff;border-radius:999px;padding:0 10px;font-size:12px;color:#61666b;min-width:0;gap:5px;}' +
    '.aa-ddico{display:none;width:14px;height:14px;flex:none;}.aa-ddico svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;}' +
    '.aa-field .aa-dd{width:100%;display:flex;}.aa-field .aa-ddbtn{flex:1;width:100%;}' +
    '.aa-ddmenu{position:absolute;left:0;top:calc(100% + 6px);min-width:100%;max-height:240px;overflow-y:auto;background:#fff;border:1px solid rgba(0,0,0,.08);box-shadow:0 10px 32px rgba(15,23,42,.18);border-radius:12px;padding:5px;z-index:50;opacity:0;visibility:hidden;transform:translateY(-6px);transform-origin:top left;transition:transform .28s cubic-bezier(.34,1.3,.5,1),opacity .2s ease,visibility .28s;}' +
    '.aa-dd.open .aa-ddmenu{opacity:1;visibility:visible;transform:none;}' +
    '.aa-dd.up .aa-ddmenu{top:auto;bottom:calc(100% + 6px);transform:translateY(6px);transform-origin:bottom left;}' +
    '.aa-dd.up.open .aa-ddmenu{transform:none;}' +
    /* 输入区「+」按钮与附件菜单 */
    '.aa-plusbox{position:relative;display:inline-flex;flex:none;}' +
    '.aa-plus{width:32px;height:32px;flex:none;border:1px solid rgba(0,0,0,.1);background:#fff;border-radius:50%;color:#61666b;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}' +
    '.aa-plus svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;}' +
    '.aa-plus:active{transform:scale(.92);}' +
    '.aa-plusmenu{position:absolute;left:0;bottom:calc(100% + 8px);min-width:150px;background:#fff;border:1px solid rgba(0,0,0,.08);box-shadow:0 10px 32px rgba(15,23,42,.18);border-radius:12px;padding:5px;z-index:50;opacity:0;visibility:hidden;transform:translateY(6px);transform-origin:bottom left;transition:transform .28s cubic-bezier(.34,1.3,.5,1),opacity .2s ease,visibility .28s;}' +
    '.aa-plusbox.open .aa-plusmenu{opacity:1;visibility:visible;transform:none;}' +
    /* 附件条 */
    '.aa-attline{display:flex;gap:6px;flex-wrap:wrap;}' +
    '.aa-attchip{display:inline-flex;align-items:center;gap:5px;background:#f1f3f5;border-radius:10px;padding:4px 8px;font-size:12px;color:#374151;max-width:200px;}' +
    '.aa-attchip .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.aa-attchip img{width:28px;height:28px;object-fit:cover;border-radius:6px;display:block;}' +
    '.aa-attchip .x{cursor:pointer;color:#9ca3af;flex:none;}' +
    /* 用户消息附图 */
    '.aa-uimgs{display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px;}' +
    '.aa-uimg{max-width:100%;max-height:120px;border-radius:8px;display:block;}' +
    /* 设置→工具 行说明 */
    '.aa-toolinfo{flex:1;min-width:0;}' +
    '.aa-desc{font-size:11px;color:#9ca3af;margin-top:2px;}' +
    /* 主题配色圆点 */
    '.aa-themes{display:flex;gap:9px;flex-wrap:wrap;align-items:center;}' +
    '.aa-theme-dot{width:26px;height:26px;border-radius:50%;cursor:pointer;border:2px solid #fff;box-shadow:0 1px 5px rgba(15,23,42,.18);transition:transform .22s cubic-bezier(.34,1.6,.55,1),box-shadow .2s;}.aa-theme-dot:hover{transform:scale(1.18);}.aa-theme-dot:active{transform:scale(.9);}' +
    '.aa-theme-dot:hover{transform:scale(1.12);}' +
    '.aa-theme-dot.active{outline:2px solid var(--aa-c2);outline-offset:2px;}' +
    /* 全屏遮罩阻止滚动穿透（面板打开时锁定背景） */
    'body.aa-lock,html.aa-lock{overflow:hidden!important;touch-action:none;}';

  function injectStyle() {
    var style = document.createElement('style');
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
    // 修复：不再在页面加载时预热 KaTeX——此前无条件注入 jsdelivr 的 script/link，
    // 大陆访问该 CDN 会长时间挂起并推迟页面 load 事件，导致整页"一直加载中"。
    // 现改为仅在回答真正包含公式时按需加载（见 renderMarkdown → loadKatex）。
  }

  var ICON_MENU = '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  var ICON_GEAR = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.14.4.5.7.94.72H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.03z"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICON_SEND = '<svg viewBox="0 0 24 24"><path d="M3 20l18-8L3 4v6l12 2-12 2z"/></svg>';
  var ICON_STOP = '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  var ICON_BOT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4M9 4h6"/><circle cx="9" cy="14" r="1" fill="currentColor"/><circle cx="15" cy="14" r="1" fill="currentColor"/></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
  var ICON_PLUS = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
  var ICON_NEW = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
  var ICON_IMG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 3 3 4-4 4 4"/></svg>';
  var ICON_FILE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  var ICON_THINK = '<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.6 1 1.4 1 2.5h6c0-1.1.3-1.9 1-2.5A6 6 0 0 0 12 3z"/></svg>';
  var ICON_WEB = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>';
  var ICON_DEPTH = '<svg viewBox="0 0 24 24"><path d="M4 7h10M4 12h16M4 17h7"/><circle cx="17" cy="7" r="2"/><circle cx="14" cy="17" r="2"/></svg>';

  /* ============ 构建 UI ============ */
  function buildUI() {
    var wrap = document.createElement('div');
    wrap.id = 'aa-wrap';
    wrap.innerHTML = '' +
      '<div id="aa-stage">' +
        '<div id="aa-panel" class="hidden">' +
          '<div id="aa-head">' +
            '<button class="aa-ib" id="aa-menu">' + ICON_MENU + '</button>' +
            '<div class="aa-title">AI 助手</div>' +
            '<span id="aa-ctx" title="本次请求的上下文用量（估算）"></span>' +
            '<button class="aa-ib" id="aa-newtop" title="新对话">' + ICON_NEW + '</button>' +
            '<button class="aa-ib" id="aa-setting">' + ICON_GEAR + '</button>' +
            '<button class="aa-ib" id="aa-close">' + ICON_CLOSE + '</button>' +
          '</div>' +
          '<div id="aa-msgs"></div>' +
          '<div id="aa-inputbar">' +
            '<div class="aa-composer">' +
              '<textarea id="aa-input" rows="1" placeholder="给 AI 发送消息"></textarea>' +
              '<div class="aa-attline" id="aa-attach" style="display:none"></div>' +
              '<div class="aa-combar">' +
                '<div class="aa-comleft">' +
                  '<div class="aa-modelbox" id="aa-modelbox">' +
                    '<button class="aa-modelbtn" id="aa-modelbtn" type="button" title="选择对话模型">' +
                      '<span class="aa-mico">' + ICON_BOT + '</span>' +
                      '<span class="aa-mname" id="aa-mname">选择模型</span>' +
                      '<span class="aa-mcaret">▾</span>' +
                    '</button>' +
                    '<div class="aa-modelmenu" id="aa-modelmenu"></div>' +
                  '</div>' +
                  '<span class="aa-toggle on" id="aa-think" title="深度思考">' + ICON_THINK + '<span class="aa-tlabel">思考</span></span>' +
                  '<span class="aa-toggle" id="aa-autoread" title="提问前与换页续接后自动读取当前网页">' + ICON_WEB + '<span class="aa-tlabel">读取网页</span></span>' +
                  '<span id="aa-depthbox"></span>' +
                '</div>' +
                '<div class="aa-comright">' +
                  '<div class="aa-plusbox" id="aa-plusbox">' +
                    '<button class="aa-plus" id="aa-plus" type="button" title="添加图片 / 文件">' + ICON_PLUS + '</button>' +
                    '<div class="aa-plusmenu" id="aa-plusmenu">' +
                      '<div class="aa-mopt" data-act="image"><span class="aa-mo-ico">' + ICON_IMG + '</span><span class="aa-mo-name">图片</span></div>' +
                      '<div class="aa-mopt" data-act="file"><span class="aa-mo-ico">' + ICON_FILE + '</span><span class="aa-mo-name">文件</span></div>' +
                    '</div>' +
                  '</div>' +
                  '<button id="aa-send">' + ICON_SEND + '</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div id="aa-drawer"><div class="aa-mask" id="aa-mask"></div><div class="aa-side">' +
            '<div class="aa-side-head"><b>对话列表</b></div>' +
            '<div id="aa-convlist"></div>' +
          '</div></div>' +
          '<div id="aa-setmask"><div class="aa-set">' +
            '<div class="aa-set-head"><h3>设置</h3><button class="aa-x" id="s-x" title="保存并关闭">' + ICON_CLOSE + '</button></div>' +
            '<div class="aa-setmain">' +
              '<div class="aa-nav" id="s-tabs">' +
                '<div class="aa-navitem active" data-tab="basic">基础</div>' +
                '<div class="aa-navitem" data-tab="tools">工具</div>' +
                '<div class="aa-navitem" data-tab="model">模型</div>' +
                '<div class="aa-navitem" data-tab="search">搜索</div>' +
                '<div class="aa-navitem" data-tab="context">上下文</div>' +
                '<div class="aa-navitem" data-tab="extmgr">拓展管理</div>' +
              '</div>' +
              '<div class="aa-panewrap">' +
                '<div class="aa-tabpane active" data-pane="basic">' +
                  '<div class="aa-row"><span>自动注入网页内容</span><button class="aa-switch" id="s-inject"><span class="aa-knob"></span></button></div>' +
                  '<div class="aa-row"><span>流式输出</span><button class="aa-switch" id="s-stream"><span class="aa-knob"></span></button></div>' +
                  '<div class="aa-field" style="margin-top:12px"><label>主题配色</label><div class="aa-themes" id="s-themes"></div></div>' +
                  '<div class="aa-btnline"><button id="s-resetpos">重置悬浮球位置</button></div>' +
                '</div>' +
                '<div class="aa-tabpane" data-pane="tools"><div id="s-tools"></div></div>' +
                '<div class="aa-tabpane" data-pane="model">' +
                  '<div class="aa-field"><label>服务商预设</label><div id="s-presetbox"></div></div>' +
                  '<div class="aa-field"><label>baseURL（OpenAI 兼容）</label><input id="s-base" placeholder="https://…/v1"></div>' +
                  '<div class="aa-field"><label>API Key</label><input id="s-key" type="password" placeholder="sk-..."></div>' +
                  '<div class="aa-sub">模型管理</div>' +
                  '<div class="aa-chips" id="s-models"></div>' +
                  '<div class="aa-btnline"><input id="s-newmodel" placeholder="添加模型 ID" style="flex:1;min-width:0;border:1px solid rgba(0,0,0,.12);border-radius:10px;padding:8px 10px;font-size:13px;outline:none;font-family:inherit"><button id="s-addmodel">添加</button><button id="s-fetchmodels">拉取</button></div>' +
                  '<div class="aa-field"><label>默认模型</label><input id="s-model" placeholder="用于新对话"></div>' +
                '</div>' +
                '<div class="aa-tabpane" data-pane="search">' +
                  '<div class="aa-row"><span>启用网页搜索工具</span><button class="aa-switch" id="s-websearch"><span class="aa-knob"></span></button></div>' +
                  '<div class="aa-sub" style="margin-top:10px">搜索渠道（多选，↑↓ 调优先级）</div>' +
                  '<div id="s-channels"></div>' +
                  '<div class="aa-field" id="s-exa-wrap" style="display:none;margin-top:10px"><label>Exa API Key</label><input id="s-exa" type="password" placeholder="可选"></div>' +
                  '<div class="aa-field" id="s-any-wrap" style="display:none"><label>AnySearch API Key</label><input id="s-anykey" type="password" placeholder="可选，留空按匿名免费额度"></div>' +
                  '<div id="s-webengines" style="display:none">' +
                    '<div class="aa-sub">搜索引擎（多选，↑↓ 调优先级）</div>' +
                    '<div id="s-engines"></div>' +
                    '<div class="aa-field" style="margin-top:10px"><label>自定义搜索引擎</label>' +
                      '<div class="aa-ce-add"><input id="s-ce-name" placeholder="名称"><input id="s-ce-url" placeholder="https://…/s?q={q}"><button id="s-ce-add">添加</button></div>' +
                    '</div>' +
                    '<div class="aa-note">通过网页获取搜索结果，可多选添加；AI 可用 source 指定任意已启用的搜索渠道或引擎</div>' +
                  '</div>' +
                '</div>' +
                '<div class="aa-tabpane" data-pane="context">' +
                  '<div class="aa-row"><span>上下文压缩</span><button class="aa-switch" id="s-compact"><span class="aa-knob"></span></button></div>' +
                  '<div class="aa-field ctxnum"><label>上下文硬预算（token）<input id="s-budget" type="text" inputmode="numeric" placeholder="如 201000 或 201k"></label><label>压缩触发阈值（token）<input id="s-compactat" type="text" inputmode="numeric" placeholder="如 161000 或 161k"></label></div>' +
                  '<div class="aa-field"><label>最近多少 % 上下文不压缩<input id="s-keeppct" type="text" inputmode="numeric" placeholder="如 30"></label></div>' +
                  '<div class="aa-row" style="border-bottom:0"><span>记忆焚化工</span><button class="aa-switch" id="s-cremator"><span class="aa-knob"></span></button></div>' +
                '</div>' +
                '<div class="aa-tabpane" data-pane="extmgr"><div id="s-extmgr"></div></div>' +
              '</div>' +
            '</div>' +
          '</div></div>' +
          '<div id="aa-toast"></div>' +
        '</div>' +
        '<div id="aa-fab" title="AI 助手 · 拖动可移动"></div>' +
      '</div>';
    (document.body || document.documentElement).appendChild(wrap);

    var $ = function (s) { return wrap.querySelector(s); };
    var stage = $('#aa-stage'), fab = $('#aa-fab'), panel = $('#aa-panel'), msgs = $('#aa-msgs');
    var input = $('#aa-input'), sendBtn = $('#aa-send');
    var drawer = $('#aa-drawer'), convlist = $('#aa-convlist');
    var setmask = $('#aa-setmask'), toast = $('#aa-toast');
    var modelBox = $('#aa-modelbox'), modelBtn = $('#aa-modelbtn'), modelMenu = $('#aa-modelmenu'), modelName = $('#aa-mname');
    var thinkBtn = $('#aa-think');
    var plusBox = $('#aa-plusbox'), plusBtn = $('#aa-plus'), plusMenu = $('#aa-plusmenu'), attachHost = $('#aa-attach');
    /* 思考深度自写下拉（替代原生 select） */
    var depthDD = buildDropdown($('#aa-depthbox'), {
      small: true, up: true, icon: ICON_DEPTH,
      items: [{ v: 'low', label: '低' }, { v: 'medium', label: '中' }, { v: 'high', label: '高' }],
      get: function () { return getConfig().thinkDepth || 'medium'; },
      set: function (v) { var cfg = getConfig(); cfg.thinkDepth = v; saveConfig(cfg); }
    });

    /* 顶栏显示本次请求上下文 token 用量（估算）+ 当前生效的压缩触发阈值 */
    function updateCtxDisplay(tokens) {
      var el = $('#aa-ctx');
      if (!el || !tokens) return;
      function fmt(n) { return n >= 1000 ? (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k' : String(n); }
      var cp = ctxParams(getConfig());
      el.textContent = '≈' + fmt(tokens) + '/' + fmt(cp.compactAt);
      el.title = '本次请求上下文用量（估算）/ 压缩触发阈值（设置→上下文可修改）';
    }

    function toastMsg(t) {
      toast.textContent = t; toast.classList.add('show');
      clearTimeout(toastMsg._t);
      toastMsg._t = setTimeout(function () { toast.classList.remove('show'); }, 1800);
    }

    /* ============ 悬浮球拖拽（对齐 hxtx-hi/Genshin-Wiki-Beautify） ============ */
    var isDragging = false, hasMoved = false;
    var startX, startY, origX, origY, currentX = 0, currentY = 0;

    function setPos(x, y) {
      stage.style.setProperty('left', x + 'px', 'important');
      stage.style.setProperty('top', y + 'px', 'important');
      stage.style.setProperty('right', 'auto', 'important');
      stage.style.setProperty('bottom', 'auto', 'important');
    }
    function resetPos() {
      var w = fab.offsetWidth || 52, h = fab.offsetHeight || 52;
      var isMobile = window.innerWidth <= 768;
      var defRight = isMobile ? 14 : 18, defBottom = isMobile ? 24 : 60;
      currentX = Math.max(0, window.innerWidth - defRight - w);
      currentY = Math.max(0, window.innerHeight - defBottom - h);
      setPos(currentX, currentY);
      Store.set('pos', '');
    }
    /* 出格自动回归：把悬浮球夹回最近的屏幕边缘内部（留 8px 安全边距）并写回坐标 */
    function clampFabInView() {
      var r = fab.getBoundingClientRect();
      var w = r.width || fab.offsetWidth || 52, h = r.height || fab.offsetHeight || 52;
      var pad = 8;
      var vw = window.innerWidth, vh = window.innerHeight;
      var tx = Math.min(Math.max(r.left, pad), Math.max(pad, vw - w - pad));
      var ty = Math.min(Math.max(r.top, pad), Math.max(pad, vh - h - pad));
      if (Math.abs(tx - r.left) < 1 && Math.abs(ty - r.top) < 1) return false;
      var nx = currentX + (tx - r.left), ny = currentY + (ty - r.top);
      setPos(nx, ny);
      currentX = nx; currentY = ny;
      Store.set('pos', Math.round(nx) + ',' + Math.round(ny));
      return true;
    }
    var savedPos = Store.get('pos', '');
    if (savedPos) {
      var parts = String(savedPos).split(',');
      if (parts.length === 2) {
        currentX = parseFloat(parts[0]) || 0; currentY = parseFloat(parts[1]) || 0;
        setPos(currentX, currentY);
      }
    }
    requestAnimationFrame(function () {
      if (!savedPos) resetPos();
      else clampFabInView();
    });
    var _clampT = null;
    window.addEventListener('resize', function () {
      if (_clampT) clearTimeout(_clampT);
      _clampT = setTimeout(clampFabInView, 120);
    });

    function onDown(e) {
      isDragging = true; hasMoved = false;
      var touch = e.touches ? e.touches[0] : e;
      startX = touch.clientX; startY = touch.clientY;
      var rect = stage.getBoundingClientRect();
      origX = rect.left; origY = rect.top;
      currentX = origX; currentY = origY;
      e.stopPropagation();
    }
    function onMove(e) {
      if (!isDragging) return;
      var touch = e.touches ? e.touches[0] : e;
      var dx = touch.clientX - startX, dy = touch.clientY - startY;
      var threshold = e.touches ? 8 : 3;
      if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) hasMoved = true;
      var newX = Math.max(0, Math.min(origX + dx, window.innerWidth - stage.offsetWidth));
      var newY = Math.max(0, Math.min(origY + dy, window.innerHeight - stage.offsetHeight));
      setPos(newX, newY);
      currentX = newX; currentY = newY;
      if (e.touches) e.preventDefault();
    }
    function onUp() {
      if (!isDragging) return;
      isDragging = false;
      if (hasMoved) Store.set('pos', currentX + ',' + currentY);
    }
    fab.addEventListener('mousedown', onDown);
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    fab.addEventListener('touchstart', onDown, { passive: false });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onUp);

    /* 滚动穿透兜底：面板内滚到边界时阻止事件传到背景网页（iOS/WebKit） */
    function guardScroll(el) {
      if (!el) return;
      var sy = 0;
      el.addEventListener('touchstart', function (e) { sy = e.touches[0].clientY; }, { passive: true });
      el.addEventListener('touchmove', function (e) {
        var dy = e.touches[0].clientY - sy;
        var atTop = el.scrollTop <= 0;
        var atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
        if ((dy > 0 && atTop) || (dy < 0 && atBottom)) {
          e.preventDefault();
        } else {
          e.stopPropagation();
        }
      }, { passive: false });
    }
    guardScroll(msgs);
    guardScroll(convlist);
    guardScroll($('.aa-panewrap'));
    guardScroll(modelMenu);

    /* ============ 面板控制 ============ */
    // 底部工具行强制一排：先按药丸(图标+文本)测宽，放不下则把除模型选择外的按钮收成圆形仅图标
    function fitCombar() {
      var bar = $('#aa-inputbar');
      if (!bar) return;
      bar.classList.remove('compact');
      bar.classList.add('measure');
      var row = bar.querySelector('.aa-combar');
      var left = bar.querySelector('.aa-comleft');
      var right = bar.querySelector('.aa-comright');
      var need = (left ? left.offsetWidth : 0) + (right ? right.offsetWidth : 0) + 12;
      var avail = row ? row.clientWidth : bar.clientWidth;
      bar.classList.remove('measure');
      if (need > avail) bar.classList.add('compact');
    }
    window.addEventListener('resize', fitCombar);

    /* 竖屏布局模式（≤600px，面板全屏）：临时禁用双指缩放；关闭后恢复原网页状态 */
    var _vpMeta = null, _vpOrig = null, _vpCreated = false, _vpLocked = false;
    function lockViewportZoom() {
      if (_vpLocked) return;
      _vpMeta = document.querySelector('meta[name="viewport"]');
      if (_vpMeta) { _vpOrig = _vpMeta.getAttribute('content'); _vpCreated = false; }
      else {
        _vpMeta = document.createElement('meta'); _vpMeta.setAttribute('name', 'viewport');
        (document.head || document.documentElement).appendChild(_vpMeta);
        _vpOrig = null; _vpCreated = true;
      }
      var base = (_vpOrig || 'width=device-width,initial-scale=1')
        .replace(/[;,]?\s*(user-scalable|maximum-scale|minimum-scale)\s*=\s*[^,;]*/gi, '')
        .replace(/,+/g, ',').replace(/^,+|,+$/g, '');
      _vpMeta.setAttribute('content', (base ? base + ',' : '') + 'user-scalable=no,maximum-scale=1,minimum-scale=1');
      _vpLocked = true;
      document.addEventListener('gesturestart', preventPinch, false);
    }
    function preventPinch(e) { if (e && e.preventDefault) e.preventDefault(); }
    function unlockViewportZoom() {
      if (!_vpLocked) return;
      document.removeEventListener('gesturestart', preventPinch, false);
      if (_vpMeta) {
        if (_vpCreated) { if (_vpMeta.parentNode) _vpMeta.parentNode.removeChild(_vpMeta); }
        else if (_vpOrig !== null) _vpMeta.setAttribute('content', _vpOrig);
      }
      _vpMeta = null; _vpOrig = null; _vpCreated = false; _vpLocked = false;
    }
    function isPortraitLayout() { return window.innerWidth <= 600; }
    /* 分屏夹逼：缩小 html 宽度后，页面里用 100vw / position:fixed 铺满视口的元素仍按原视口宽布局，
       会伸到右侧 AI 面板下面（Bing/MSN 等站点），看起来「没被挤到左屏」。
       打开分屏时把超出左屏宽度的元素临时限宽到 calc(100vw - var(--aa-split-w))，关闭时完整还原。 */
    var _clamped = [];
    function unclampPage() {
      for (var i = 0; i < _clamped.length; i++) {
        var c = _clamped[i], st = c.el.style;
        if (c.mw !== null) st.setProperty('max-width', c.mw, c.mwPri); else st.removeProperty('max-width');
        if (c.mnw !== null) st.setProperty('min-width', c.mnw, c.mnwPri); else st.removeProperty('min-width');
        if (c.rt !== null) st.setProperty('right', c.rt, c.rtPri); else st.removeProperty('right');
        if (c.ml !== null) st.setProperty('margin-left', c.ml, c.mlPri); else st.removeProperty('margin-left');
      }
      _clamped = [];
    }
    function clampPageForSplit() {
      unclampPage();
      if (!document.documentElement.classList.contains('aa-split')) return;
      var vw = window.innerWidth, splitW = Math.min(420, vw - 360), leftW = vw - splitW;
      var cap = 'calc(100vw - var(--aa-split-w))';
      var nodes = document.body ? document.body.querySelectorAll('*') : [];
      var hits = [];
      // 先统一快照测量，避免边改样式边测量造成连锁误判
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.id === 'aa-wrap' || (el.closest && el.closest('#aa-wrap'))) continue;
        var r = el.getBoundingClientRect();
        if (r.width <= 0) continue;
        if (r.width > leftW + 4 || r.right > leftW + 4) hits.push({ el: el, w: r.width, right: r.right });
      }
      for (var j = 0; j < hits.length; j++) {
        var h = hits[j], st = h.el.style, cs = getComputedStyle(h.el);
        _clamped.push({ el: h.el, mw: st.getPropertyValue('max-width'), mwPri: st.getPropertyPriority('max-width'),
                        mnw: st.getPropertyValue('min-width'), mnwPri: st.getPropertyPriority('min-width'),
                        rt: st.getPropertyValue('right'), rtPri: st.getPropertyPriority('right'),
                        ml: st.getPropertyValue('margin-left'), mlPri: st.getPropertyPriority('margin-left') });
        if (h.w > leftW + 4) {
          st.setProperty('max-width', cap, 'important');
          if (parseFloat(cs.minWidth) > leftW) st.setProperty('min-width', '0px', 'important');
        }
        // 部分站点（如 Bing 页脚）为滚动条预留负的 right 偏移，会越过左屏伸到面板下，归零
        if ((cs.position === 'absolute' || cs.position === 'fixed') && cs.right && parseFloat(cs.right) < 0) {
          st.setProperty('right', '0px', 'important');
        }
        // 静态/相对定位元素若靠固定 margin-left 按初始视口定位而右边缘越界（如 Bing 搜索框），归零
        if (h.right > leftW + 4 && cs.position !== 'fixed' && parseFloat(cs.marginLeft) > 0) {
          st.setProperty('margin-left', '0px', 'important');
        }
      }
    }
    function applyLayoutMode() {
      var portrait = isPortraitLayout();
      document.documentElement.classList.toggle('aa-split', !portrait);
      document.documentElement.classList.toggle('aa-lock', portrait);
      document.body.classList.toggle('aa-lock', portrait);
      if (portrait) { unclampPage(); lockViewportZoom(); }
      else { unlockViewportZoom(); clampPageForSplit(); }
    }
    function restoreLayoutMode() {
      document.documentElement.classList.remove('aa-split', 'aa-lock');
      document.body.classList.remove('aa-lock');
      unclampPage();
      unlockViewportZoom();
    }

    function openPanel() {
      panel.classList.remove('hidden'); fab.classList.add('hidden');
      applyLayoutMode();
      renderMessages(); renderConvList(); refreshControls(); applyTheme(); fitCombar();
    }
    function closePanel() {
      panel.classList.add('hidden'); fab.classList.remove('hidden');
      restoreLayoutMode();
      closeModelMenu();
    }
    // 窗口尺寸/横竖屏变化时，若面板处于展开态则同步切换竖屏全屏 / 桌面分屏
    var _lastPortrait = isPortraitLayout(), _clampTimer = null;
    window.addEventListener('resize', function () {
      if (panel.classList.contains('hidden')) return;
      var p = isPortraitLayout();
      if (p !== _lastPortrait) { _lastPortrait = p; applyLayoutMode(); }
      else if (!p) { clearTimeout(_clampTimer); _clampTimer = setTimeout(clampPageForSplit, 140); }
    });
    window.addEventListener('pagehide', unlockViewportZoom);

    // 点击球体展开（拖拽时不触发，对齐原项目 hasMoved 判断）
    fab.addEventListener('click', function (e) {
      if (hasMoved) { e.stopPropagation(); hasMoved = false; return; }
      e.stopPropagation();
      openPanel();
    });

    // 仅用于显示：把 "deepseek-ai/DeepSeek-V4-Flash-0731" 规范为 "DeepSeek V4 Flash 0731"
    function prettyModelName(id) {
      var s = String(id || '').trim();
      var slash = s.lastIndexOf('/');
      if (slash >= 0) s = s.slice(slash + 1);
      s = s.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
      return s || String(id || '');
    }
    function renderModelOptions(current, models) {
      var list = models.slice();
      if (list.indexOf(current) === -1) list.unshift(current);
      modelName.textContent = prettyModelName(current);
      if (input) input.placeholder = '给 ' + prettyModelName(current) + ' 发送消息';
      modelMenu.innerHTML = list.map(function (m) {
        var active = m === current;
        return '<div class="aa-mopt' + (active ? ' active' : '') + '" data-model="' + esc(m) + '">' +
          '<span class="aa-mo-ico">' + ICON_BOT + '</span>' +
          '<span class="aa-mo-name">' + esc(prettyModelName(m)) + '</span>' +
          (active ? '<span class="aa-mo-check">' + ICON_CHECK + '</span>' : '') +
          '</div>';
      }).join('');
    }
    function toggleModelMenu(e) {
      if (e) e.stopPropagation();
      modelBox.classList.toggle('open');
    }
    function closeModelMenu() { modelBox.classList.remove('open'); }

    function updateNewBtn() {
      var btn = $('#aa-newtop');
      if (!btn) return;
      var cv = currentConv();
      var empty = !cv || !cv.messages || !cv.messages.length;
      btn.classList.toggle('disabled', empty);
      btn.title = empty ? '当前已是空对话' : '新对话';
    }
    function refreshControls() {
      var cfg = getConfig();
      updateNewBtn();
      renderModelOptions(cfg.model, (cfg.models && cfg.models.length) ? cfg.models : [cfg.model]);
      thinkBtn.className = 'aa-toggle' + (cfg.thinking ? ' on' : '');
      $('#aa-autoread').className = 'aa-toggle' + (cfg.injectPage ? ' on' : '');
      depthDD.refresh();
      $('#aa-depthbox').style.display = cfg.thinking ? '' : 'none';
      fitCombar();
    }

    // 分组渲染：同一 turnId 的多条 assistant（中间工具轮 + 最终回答）合并为一个回答框
    // tool 消息不参与渲染（工具结果由 assistant 的 tools 副本展示）
    function buildGroups(conv) {
      var groups = [];
      var cut = Math.max(0, +conv.compactCut || 0);
      conv.messages.forEach(function (m, mi) {
        // 压缩边界插一条细线，原文消息照常显示（与未压缩时完全一致）
        if (cut > 0 && mi === cut) groups.push({ type: 'divider', cut: cut });
        if (m.role === 'tool') return;
        if (m.role === 'assistant') {
          var last = groups[groups.length - 1];
          if (m.turnId && last && last.type === 'asst' && last.turnId === m.turnId) {
            last.parts.push(m);
          } else {
            groups.push({ type: 'asst', turnId: m.turnId || 'solo-' + mi, parts: [m] });
          }
        } else {
          groups.push({ type: m.role, m: m });
        }
      });
      return groups;
    }
    // tool_call_id -> 截图 data URL 映射（图片只存一份在 tool 消息，UI 展开时取来显示缩略图）
    var _shotMapCache = { len: -1, map: {} };
    function buildShotMap(conv) {
      if (_shotMapCache.len === conv.messages.length) return _shotMapCache.map;
      var shotMap = {};
      conv.messages.forEach(function (m) {
        if (m.role === 'tool' && m.tool_call_id) {
          var im = m.images ? m.images[0] : m.image;
          if (im) shotMap[m.tool_call_id] = im;
        }
      });
      _shotMapCache = { len: conv.messages.length, map: shotMap };
      return shotMap;
    }
    // 工具详情数据按需渲染：折叠状态下不再把整段网页正文 JSON 与截图 base64 塞进 innerHTML
    var _barSeq = 0, _toolData = {}, _renderEpoch = 1;
    function renderToolRows(tools, shotMap) {
      return tools.map(function (t) {
        var body = t.content || '';
        var tomb = null;
        try { var pj = JSON.parse(body); if (pj && pj.tombstone) tomb = pj; } catch (e) {}
        if (tomb) {
          return '<div class="aa-titem aa-tomb"><b><span class="aa-ti">已焚化</span> ' + esc(toolLabelOf(tomb.tool) || tomb.tool || t.name || '') + '</b> ' +
            esc(tomb.reason || '') + ' · 召回ID <code>' + esc(tomb.recallId || '') + '</code>（可凭 necromancy 取回原文，原 ' + (tomb.chars || 0) + ' 字符）</div>';
        }
        // 附属脚本文件卡片：工具结果含 wsFile 字段时渲染可下载/预览的文件卡（由附属脚本提供 fileCard 渲染器）
        try {
          var pj2 = JSON.parse(body);
          if (pj2 && pj2.wsFile && W.AIWorkspace && typeof W.AIWorkspace.fileCard === 'function') {
            return '<div class="aa-titem"><b>' + esc(toolLabelOf(t.name)) + '</b>' + W.AIWorkspace.fileCard(pj2.wsFile.name) + '</div>';
          }
        } catch (e) {}
        try { body = JSON.stringify(JSON.parse(body), null, 2); } catch (e) {}
        var shot = shotMap[t.toolCallId];
        var shotHtml = shot ? '<img class="aa-shot" src="' + shot + '" alt="网页长截图" loading="lazy">' : '';
        return '<div class="aa-titem"><b>' + esc(toolLabelOf(t.name)) + '</b><pre>' + esc(body) + '</pre>' + shotHtml + '</div>';
      }).join('');
    }
    function fmtBytes(n) {
      n = n || 0;
      if (n < 1024) return Math.max(1, n) + 'b';
      return (Math.round(n / 1024 * 10) / 10) + 'kb';
    }
    function fillToolDetail(line) {
      if (!line || line.getAttribute('data-filled') === '1') return;
      var slot = line.querySelector('.aa-tline-detail');
      var d = _toolData[line.getAttribute('data-tid')];
      if (slot && d) slot.innerHTML = renderToolRows(d.tools, d.shotMap);
      line.setAttribute('data-filled', '1');
    }
    function renderAssistantBody(g, conv, shotMap) {
      var parts = g.parts;
      var anchor = parts[0];
      var barId = anchor._barId || (anchor._barId = 'tb' + (++_barSeq));
      // 时间线：每个 part 是一次 LLM 调用 → thinking 行 + 该轮工具调用行，按发生顺序排列
      var lines = [], tools = [];
      for (var pi = 0; pi < parts.length; pi++) {
        var p = parts[pi];
        if (p.think) {
          var rc = p.reasoning || '';
          var tDur = p.thinkDur ? ' ' + p.thinkDur + 's' : (p.thinking ? ' …' : '');
          lines.push({
            id: barId + '_th' + pi, kind: 'think',
            label: 'thinking ' + rc.length + '字' + tDur,
            detail: rc ? esc(rc) : (p.thinking ? '正在分析…' : '（无思考过程记录）'),
            thinking: !!p.thinking
          });
        }
        var ts = p.tools || [];
        for (var ti = 0; ti < ts.length; ti++) {
          var t = ts[ti];
          tools.push(t);
          var lid = t.toolCallId || (barId + '_t' + pi + '_' + ti);
          _toolData[lid] = { tools: [t], shotMap: shotMap };
          var sz = t.content ? fmtBytes(t.content.length) : '';
          var tdur = t.running ? '…' : (t.dur != null ? t.dur + 's' : '');
          var meta = [sz, tdur].filter(Boolean).join(' ');
          var burned = /"tombstone"\s*:\s*true/.test(t.content || '');
          lines.push({
            id: lid, kind: 'tool', running: !!t.running,
            label: (burned ? '已焚化·' : '') + toolLabelOf(t.name) + (meta ? ' ' + meta : ''),
            detail: ''
          });
        }
      }
      // 折叠态只显示第一次 LLM 调用的思考摘要；展开后为完整 thinking/工具轨迹 + --end--
      var thinkHtml = '';
      if (lines.length) {
        var first = lines[0];
        thinkHtml = '<div class="aa-think' + (first.thinking ? ' thinking' : '') + '" data-think-id="' + esc(barId) + '">' +
          '<div class="aa-think-row" data-think-toggle><span class="aa-tlabel">' + esc(first.label) + '</span><span class="aa-topen">展开</span></div>' +
          '<div class="aa-think-detail">';
        for (var li = 0; li < lines.length; li++) {
          var ln = lines[li];
          var detailHtml = ln.kind === 'think'
            ? '<div class="aa-tline-detail">' + ln.detail + '</div>'
            : '<div class="aa-tline-detail"></div>';
          thinkHtml += '<div class="aa-tline" data-line-toggle data-tid="' + esc(ln.id) + '">' +
            '<div class="aa-tline-h"><span>' + esc(ln.label) + '</span>' +
            '<span class="aa-tl-more">' + (ln.running ? '执行中' : '展开') + '</span></div>' + detailHtml + '</div>';
        }
        thinkHtml += '<div class="aa-tend">--end--</div></div></div>';
      }
      // 正文：取组内最后一个非空 content（最终回答）
      var bodyText = '';
      for (var bi = parts.length - 1; bi >= 0; bi--) {
        if (parts[bi].content && parts[bi].content.trim()) { bodyText = parts[bi].content; break; }
      }
      var bodyHtml = bodyText ? renderMarkdown(bodyText) : '';
      // 回复末尾文件大卡片：工具结果含 wsFile（工作区拓展「展示文件」）时，按聊天软件风格渲染在正文之后
      var fcardHtml = '';
      var seenCards = {};
      for (var fi = 0; fi < tools.length; fi++) {
        try {
          var fpj = JSON.parse(tools[fi].content);
          if (fpj && fpj.wsFile && fpj.wsFile.name && !seenCards[fpj.wsFile.name]) {
            seenCards[fpj.wsFile.name] = 1;
            if (W.AIWorkspace && typeof W.AIWorkspace.bigCard === 'function') fcardHtml += W.AIWorkspace.bigCard(fpj.wsFile.name);
          }
        } catch (e) {}
      }
      var lastPart = parts[parts.length - 1];
      var typing = (W.AIAssistant && W.AIAssistant._typing && lastPart === conv.messages[conv.messages.length - 1])
        ? '<span class="aa-typing"><i></i><i></i><i></i></span>' : '';
      return thinkHtml + bodyHtml + fcardHtml + typing;
    }
    // 已定稿的历史组 HTML 缓存：上下文长时避免每次全量渲染都重复做 Markdown / JSON 解析
    var _openThinkIds = {}, _openLineIds = {}, _openArcIds = {};
    function groupSig(g) {
      var s = _renderEpoch + '|' + g.type + '|';
      if (g.type === 'asst') {
        for (var i = 0; i < g.parts.length; i++) {
          var p = g.parts[i];
          s += (p.content ? p.content.length + ':' + p.content.slice(0, 32) : '') + '~' +
               (p.reasoning ? p.reasoning.length : 0) + '~' + (p.thinking ? 1 : 0) + '~' + (p.thinkDur || 0) + '~';
          if (p.tools) for (var j = 0; j < p.tools.length; j++) {
            s += (p.tools[j].content ? p.tools[j].content.length : 0) + (p.tools[j].running ? 'R' : '') + (p.tools[j].dur || 0) + ';';
          }
        }
      } else if (g.m) {
        s += (g.m.content ? g.m.content.length + ':' + g.m.content.slice(0, 32) : '') + '~' + (g.m.text ? g.m.text.length : 0) + '~' + (g.m.images ? g.m.images.length : 0);
        if (g.m.archiveId) s += '~arc:' + g.m.archiveId + ':' + (_openArcIds[g.m.archiveId] ? 1 : 0);
      }
      return s;
    }
    function renderArchiveHtml(conv, sm) {
      var arc = null;
      if (sm && sm.archiveId && conv && conv.archive) {
        for (var i = 0; i < conv.archive.length; i++) if (conv.archive[i].id === sm.archiveId) { arc = conv.archive[i]; break; }
      }
      var rows = '', toggle = '';
      if (arc && arc.messages && arc.messages.length) {
        rows = arc.messages.map(function (am) {
          var who = am.role === 'user' ? '用户' : am.role === 'tool' ? ('工具·' + toolLabelOf(am.name)) : am.role === 'summary' ? '早期摘要' : '助手';
          var txt = Array.isArray(am.content)
            ? am.content.map(function (p) { return (p && p.type === 'text') ? p.text : (p && p.type === 'image_url' ? '[图片]' : ''); }).join('\n')
            : String(am.content || am.text || '');
          if (!txt.trim()) return '';
          return '<div class="aa-arow"><b>' + esc(who) + '</b>' + esc(txt.slice(0, 6000)) + '</div>';
        }).join('');
        var open = !!_openArcIds[sm.archiveId];
        toggle = '<button type="button" class="aa-summore" data-arc-toggle>' + (open ? '收起原文' : '查看原文') + '</button>';
      }
      return '<div class="aa-sumhead"><span>上下文压缩摘要 · 已压缩 ' + (sm.count || '?') + ' 条旧消息</span>' + toggle + '</div>' +
        '<div class="aa-sumtext">' + esc(sm.text || '') + '</div>' +
        (rows ? '<div class="aa-sumarchive' + (_openArcIds[sm.archiveId] ? ' open' : '') + '">' + rows + '</div>' : '');
    }
    function renderGroupHtml(g, conv, shotMap, cacheable) {
      if (g.type === 'divider') {
        var dsig = _renderEpoch + '|divider|' + g.cut;
        return { sig: dsig, html: '<div class="aa-cutdiv" data-gsig="' + esc(dsig) + '"><span>已压缩上下文</span></div>' };
      }
      var anchor = g.type === 'asst' ? g.parts[0] : g.m;
      var sig = cacheable && anchor ? groupSig(g) : '';
      if (sig && anchor._gsig === sig && anchor._ghtml != null) return { sig: sig, html: anchor._ghtml };
      var inner;
      var attr = sig ? ' data-gsig="' + esc(sig) + '"' : '';
      if (g.type === 'user') {
        var uimgs = (g.m.images && g.m.images.length)
          ? '<div class="aa-uimgs">' + g.m.images.map(function (src) { return '<img class="aa-uimg" src="' + src + '">'; }).join('') + '</div>' : '';
        inner = '<div class="aa-msg user"' + attr + '><div class="aa-bubble">' + uimgs + esc(g.m.content) + '</div></div>';
      }
      else if (g.type === 'summary') {
        inner = '<div class="aa-msg assistant"' + attr + '><div class="aa-bubble"><div class="aa-sumcard"' +
          (g.m.archiveId ? ' data-arc-id="' + esc(g.m.archiveId) + '"' : '') + '>' + renderArchiveHtml(conv, g.m) + '</div></div></div>';
      } else inner = '<div class="aa-msg assistant"' + attr + '><div class="aa-bubble">' + renderAssistantBody(g, conv, shotMap) + '</div></div>';
      if (sig && anchor) { anchor._gsig = sig; anchor._ghtml = inner; }
      return { sig: sig, html: inner };
    }
    // 流式增量节流：同一帧内多个 chunk 合并为一次 DOM 更新
    var _fastQueued = false, _fastPending = false;
    function queueFastRender() {
      if (_fastQueued) { _fastPending = true; return; }
      _fastQueued = true;
      requestAnimationFrame(function () {
        _fastQueued = false;
        renderMessages(true);
        if (_fastPending) { _fastPending = false; queueFastRender(); }
      });
    }
    function renderMessages(fast) {
      var conv = currentConv();
      var groups = buildGroups(conv);
      // 流式增量：每个 token 只更新最后一个回答框，不重建整段历史
      if (fast) {
        var lastBubble = msgs.querySelector('.aa-msg.assistant:last-child .aa-bubble');
        var lastG = groups[groups.length - 1];
        if (lastBubble && lastG && lastG.type === 'asst') {
          var openThink = !!lastBubble.querySelector('.aa-think.open');
          var openLids = [];
          lastBubble.querySelectorAll('.aa-tline.open').forEach(function (l) { openLids.push(l.getAttribute('data-tid')); });
          lastBubble.innerHTML = renderAssistantBody(lastG, conv, buildShotMap(conv));
          if (openThink) { var th = lastBubble.querySelector('.aa-think'); if (th) th.classList.add('open'); }
          openLids.forEach(function (lid) {
            var l = lastBubble.querySelector('.aa-tline[data-tid="' + String(lid).replace(/"/g, '') + '"]');
            if (l) { l.classList.add('open'); fillToolDetail(l); _openLineIds[lid] = true; }
          });
          msgs.scrollTop = msgs.scrollHeight;
          if (_needsKatex) { _needsKatex = false; loadKatex(function (ok) { if (ok) { _renderEpoch++; renderMessages(); } }); }
          return;
        }
      }
      var shotMap = buildShotMap(conv);
      var typingOn = !!(W.AIAssistant && W.AIAssistant._typing);
      var items = [];
      if (!conv.messages.length) {
        items.push({ sig: 'welcome', html: '<div class="aa-welcome" data-gsig="welcome">有什么可以帮你？</div>' });
      } else {
        for (var gi = 0; gi < groups.length; gi++) {
          var g = groups[gi];
          // 最后一组在生成中可能变化，不缓存；其余已定稿组命中缓存直接拼接
          var cacheable = gi < groups.length - 1 || !typingOn;
          items.push(renderGroupHtml(g, conv, shotMap, cacheable));
        }
      }
      // 前缀 DOM 复用：与现有节点逐项比对 data-gsig，只重建从首个变化处开始的部分，
      // 上下文长时无需每次都销毁重建整棵消息树（避免上千 DOM 节点与滚动位置抖动）
      var oldNodes = msgs.children, prefix = 0;
      while (prefix < items.length && prefix < oldNodes.length &&
             items[prefix].sig && oldNodes[prefix].getAttribute('data-gsig') === items[prefix].sig) prefix++;
      if (prefix !== oldNodes.length || prefix !== items.length) {
        while (msgs.children.length > prefix) msgs.removeChild(msgs.lastChild);
        var tail = '';
        for (var ti = prefix; ti < items.length; ti++) tail += items[ti].html;
        if (tail) msgs.insertAdjacentHTML('beforeend', tail);
      }
      // 恢复当前已展开的思考轨迹与行详情（按需生成）
      msgs.querySelectorAll('.aa-think').forEach(function (th) {
        if (_openThinkIds[th.getAttribute('data-think-id')]) th.classList.add('open');
      });
      msgs.querySelectorAll('.aa-tline').forEach(function (l) {
        var lid = l.getAttribute('data-tid');
        if (_openLineIds[lid]) { l.classList.add('open'); fillToolDetail(l); }
      });
      msgs.scrollTop = msgs.scrollHeight;
      updateNewBtn();
      // 懒加载公式引擎：仅在真的渲染到了公式且 KaTeX 未就绪时触发，加载成功后重渲染一次
      if (_needsKatex) {
        _needsKatex = false;
        loadKatex(function (ok) { if (ok) { _renderEpoch++; renderMessages(); } });
      }
    }

    // 思考轨迹展开 / 单行详情展开 / 压缩原文展开（事件委托）
    msgs.addEventListener('click', function (e) {
      var ab = e.target.closest('[data-arc-toggle]');
      if (ab) {
        var card = ab.closest('.aa-sumcard');
        var box = card && card.querySelector('.aa-sumarchive');
        // 从摘要卡文本无法直接拿 archiveId，改为按卡片在消息列表中的序号定位当前会话的 summary 消息
        if (box && card && card.getAttribute('data-arc-id')) {
          var aid = card.getAttribute('data-arc-id');
          _openArcIds[aid] = !_openArcIds[aid];
          ab.textContent = _openArcIds[aid] ? '收起原文' : '查看原文';
          box.classList.toggle('open', _openArcIds[aid]);
        }
        return;
      }
      var th = e.target.closest('[data-think-toggle]');
      if (th) {
        var box = th.parentNode, bid = box.getAttribute('data-think-id');
        box.classList.toggle('open');
        _openThinkIds[bid] = box.classList.contains('open');
        return;
      }
      var t = e.target.closest('[data-line-toggle]');
      if (t) {
        var lid = t.getAttribute('data-tid');
        fillToolDetail(t); t.classList.toggle('open');
        _openLineIds[lid] = t.classList.contains('open');
        return;
      }
    });

    function renderConvList() {
      convlist.innerHTML = conversations.map(function (c) {
        var last = c.messages.length ? (c.messages[c.messages.length - 1].content || '工具调用') : '暂无消息';
        return '<div class="aa-conv ' + (c.id === currentId ? 'active' : '') + '" data-id="' + c.id + '">' +
          '<span class="aa-ct">' + esc(c.title || '新对话') + '</span>' +
          '<span class="aa-cd">' + esc(String(last).slice(0, 10)) + '</span>' +
          '<button class="aa-del" data-del="' + c.id + '">✕</button></div>';
      }).join('');
    }

    function setTyping(on) {
      if (!W.AIAssistant) return;
      W.AIAssistant._typing = !!on;
      // 生成中发送按钮变为「停止」按钮（点击中断输出，防止 AI 反复错误调用工具浪费 token）
      sendBtn.disabled = false;
      sendBtn.innerHTML = on ? ICON_STOP : ICON_SEND;
      sendBtn.title = on ? '停止输出' : '发送';
      renderMessages();
    }

    /* 停止输出：中断当前流式请求并终止后续工具轮次，保留已生成内容 */
    function stopGenerate() {
      GEN.aborted = true;
      try { if (GEN.ctrl) GEN.ctrl.abort(); } catch (e) {}
      flushPersist();
      toastMsg('已停止输出');
    }

    /* 粗估 token 数：中英混合按 字符数/1.8 估算 */
    function estimateTk(s) { return Math.ceil((s || '').length / 1.8); }
    /* 单条消息 token 估算：只统计实际会发往 API 的字段，与 buildMessages 的投影保持一致。
       关键：assistant.tools 是工具结果的 UI 显示副本（同一份 content 已在 tool 消息里存过一遍），
       若按整条消息 JSON.stringify 会把每份工具结果重复计入，使估算翻倍，出现「顶栏显示 55k/120k
       却触发压缩」的错判；另外图片 base64 不计入字符数，按每张固定 ~1200 tk 估。 */
    function estimMsgTk(m) {
      if (!m) return 0;
      var c = { role: m.role === 'summary' ? 'system' : m.role };
      var imgs = 0;
      if (m.role === 'tool') c.tool_call_id = m.tool_call_id;
      if (m.role === 'summary') {
        c.content = '【此前对话的压缩摘要（原文已归档，可召回）】\n' + (m.text || '');
      } else if (Array.isArray(m.content)) {
        imgs = m.content.filter(function (p) { return p && p.type === 'image_url'; }).length;
        c.content = m.content.map(function (p) {
          return (p && p.type === 'image_url') ? { type: 'image_url', image_url: { url: '' } } : p;
        });
      } else {
        c.content = m.content || '';
        var extra = (m.images && m.images.length) ? m.images : (m.image ? [m.image] : null);
        if (extra) {
          imgs = extra.length;
          c.content = [{ type: 'text', text: c.content }].concat(extra.map(function () {
            return { type: 'image_url', image_url: { url: '' } };
          }));
        }
      }
      if (m.role === 'assistant' && m.apiToolCalls && m.apiToolCalls.length) c.tool_calls = m.apiToolCalls;
      return estimateTk(JSON.stringify(c)) + 1200 * imgs;
    }

    function buildMessages(conv, cfg) {
      var sys = '你是一个运行在用户浏览器中的 AI 助手，默认用中文简洁清晰地回答，支持 Markdown 与 LaTeX 公式。' +
                 '你可以使用工具读取当前网页、点击元素、跳转网页、联网搜索。与网页相关的问题优先调用 read_page。' +
                 '重要：你拥有完整的对话历史。开启「自动注入网页内容」时，每次提问前与每次换页续接后，系统都会先自动调用一次 read_page 并把当前网页内容作为工具结果永久记录在历史中；' +
                 '需要跨页面总结时，回顾历史中每一次 read_page 结果，不要遗漏任何一页，也不要把旧页内容误当成新页。' +
                 '关于工具失败：调用失败有可能是正常现象（例如站点拦截跨域请求、元素不存在、页面无此功能、网络受限等），此时直接用自然语言如实告诉用户即可，不必反复用相同或其他方法调用工具重试，也不要为此消耗额外轮次。' +
                 (cfg.cremator ? '若看到标记为「已焚化」的记忆墓碑且其内容对当前任务重新重要，可用 necromancy 工具凭墓碑中的召回 ID 取回原文。' : '') +
                 (cfg.autoCompact !== false && conv.archive && conv.archive.length ? '较早的对话已压缩为摘要，但原文仍完整保留；若摘要缺少某项原始细节，可调用 recall_archive 工具按关键词召回原文。' : '');
      var tt = cfg.toolToggles || {};
      for (var hi = 0; hi < EXT_TOOLS.length; hi++) {
        var het = EXT_TOOLS[hi];
        if (het.meta && het.meta.systemHint && het.def && het.def.function &&
            tt[het.def.function.name] !== false) sys += '\n' + het.meta.systemHint;
      }
      // 每次构建消息都取实时本地时间，便于 AI 正确理解「今天/昨天/今年」等相对时间与时效性内容
      var now = new Date();
      var pad2 = function (n) { return n < 10 ? '0' + n : String(n); };
      var off = -now.getTimezoneOffset();
      var tz = 'UTC' + (off >= 0 ? '+' : '-') + pad2(Math.floor(Math.abs(off) / 60)) + ':' + pad2(Math.abs(off) % 60);
      var wk = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][now.getDay()];
      var nowStr = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()) + ' ' +
                   pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds()) +
                   '（' + wk + '，' + tz + '）';
      sys += '如果服务支持思考，请展示你的思考过程（reasoning_content）。当前实时时间：' + nowStr +
             '（每次提问时实时刷新，涉及今天/昨天/本周/今年等相对时间或时效性信息时以此为准，不要凭训练记忆猜测日期）。当前页面：' + location.href + '，标题：' + document.title;
      var out = [{ role: 'system', content: sys }];
      // 压缩边界：conv.messages 中 index < compactCut 的旧消息仅在界面保留，不进入 API；
      // 以一条 system 摘要替代它们，从而真正减少 token，同时界面原文照常显示、只多一条细线
      var cut = Math.max(0, +conv.compactCut || 0);
      if (cut > 0 && conv.compactSummary) {
        out.push({ role: 'system', content: '【此前对话的压缩摘要（原文已在对话中保留，必要时可凭 recall_archive 召回）】\n' + conv.compactSummary });
      }
      conv.messages.forEach(function (m, mi) {
        if (cut > 0 && mi < cut) return; // 已被摘要替代的旧消息不进 API
        if (m.role === 'summary') {
          // 兼容历史会话里的旧摘要卡
          out.push({ role: 'system', content: '【此前对话的压缩摘要（原文已归档，可召回）】\n' + (m.text || '') });
        }
        else if (m.role === 'user') {
          // 用户附图：多模态 content 数组发给模型（图片仅在内存，不落盘）
          if (m.images && m.images.length) {
            var uparts = [{ type: 'text', text: m.content || '' }];
            for (var ui = 0; ui < m.images.length; ui++) {
              uparts.push({ type: 'image_url', image_url: { url: m.images[ui] } });
            }
            out.push({ role: 'user', content: uparts });
          } else out.push({ role: 'user', content: m.content || '' });
        }
        else if (m.role === 'assistant') {
          // 多轮工具调用（含多次跳转换页续接）必须回传 tool_calls，否则 API 报 tool_call_id 匹配错误
          var am = { role: 'assistant', content: m.content || '' };
          if (m.apiToolCalls && m.apiToolCalls.length) am.tool_calls = m.apiToolCalls;
          out.push(am);
        }
        else if (m.role === 'tool') {
          var tm = { role: 'tool', tool_call_id: m.tool_call_id, content: m.content || '' };
          // 多模态：分段截图作为多个 image_url 附在 tool 消息 content 数组中，供支持视觉的模型直接查看
          var imgs = m.images || (m.image ? [m.image] : null);
          if (imgs && imgs.length) {
            var parts = [{ type: 'text', text: m.content || '' }];
            for (var ii = 0; ii < imgs.length; ii++) {
              parts.push({ type: 'image_url', image_url: { url: imgs[ii] } });
            }
            tm.content = parts;
          }
          out.push(tm);
        }
      });

      // —— 上下文预算管理：多次跳转后历史工具结果会快速膨胀，超预算时从最旧的开始截断（预算可在设置中自定义） ——
      var KEEP_TAIL = 6, total = 0;
      var BUDGET = ctxParams(cfg).budget;
      var costs = out.map(function (m) { var c = estimMsgTk(m); total += c; return c; });
      if (total > BUDGET) {
        for (var i = 1; i < out.length - KEEP_TAIL && total > BUDGET; i++) {
          var m2 = out[i];
          if (m2.role === 'tool' && typeof m2.content === 'string' && m2.content.length > 2000) {
            total -= costs[i];
            m2.content = m2.content.slice(0, 1500) + '\n…（早期工具结果已截断以控制上下文长度）';
            costs[i] = estimMsgTk(m2); total += costs[i];
          } else if (m2.role === 'assistant' && !m2.tool_calls && m2.content && m2.content.length > 2000) {
            total -= costs[i];
            m2.content = m2.content.slice(0, 1500) + '\n…（早期回答已截断）';
            costs[i] = estimMsgTk(m2); total += costs[i];
          }
        }
      }
      return { messages: out, tokens: total };
    }

    /* ============ 上下文管理：压缩（默认开）+ 记忆焚化工 CREMATOR（默认关） ============ */
    var PROTECT_TAIL = 6;     // 最近 N 条消息永远不动

    /* 内部用的非流式请求（压缩摘要 / 焚化判定），不影响主对话的流式设置 */
    function simpleChat(messages, cfg) {
      var payload = { model: cfg.model, messages: messages, stream: false };
      return httpRequest({
        method: 'POST',
        url: normalizeBase(cfg.baseURL) + '/chat/completions',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
        data: JSON.stringify(payload), timeout: 120000
      }).then(function (r) {
        var j;
        try { j = JSON.parse(r.text); } catch (e) { throw new Error('接口返回非 JSON'); }
        if (j.error) throw new Error(j.error.message || '接口错误');
        var msg = (j.choices && j.choices[0] && j.choices[0].message) || {};
        return msg.content || '';
      });
    }

    /* 压缩判定口径与顶栏显示完全统一：直接取 buildMessages 构造出的实际 API 上下文估算值，
       避免「顶栏显示未超阈值、却因另一套估算触发压缩」的错位 */
    function estimateConvTk(conv, cfg) {
      return buildMessages(conv, cfg).tokens;
    }

    function msgBrief(m) {
      var c = (m.content || '').replace(/\s+/g, ' ').trim();
      return c.length > 120 ? c.slice(0, 60) + ' … ' + c.slice(-40) : c;
    }

    /* —— 上下文压缩：把较早的消息用 AI 摘要替代进 API，对话界面原文照常显示，只在压缩边界插一条细线 ——
       与主生成请求并发：本函数不阻塞 roundInner，摘要返回后仅更新 conv.compactCut / conv.compactSummary，
       不动 conv.messages 顺序与内容，因此不会与正在进行的流式生成冲突。 */
    function compactContext(conv, cfg) {
      if (GEN.compacting) return Promise.resolve(false);
      var msgs = conv.messages, n = msgs.length;
      var prevCut = Math.max(0, +conv.compactCut || 0);
      var u = -1;
      for (var i = n - 1; i >= 0; i--) { if (msgs[i].role === 'user') { u = i; break; } }
      // 边界1：从最后一条 user 消息开始的内容原样保留（避免切断 assistant/tool_calls 配对）
      var cut = u > PROTECT_TAIL ? u : PROTECT_TAIL;
      // 边界2：设置「最近 X% 上下文不压缩」——按 token 占比从末尾往前算，保护尾部不被压
      var keepPct = Math.max(0, Math.min(90, +cfg.compactKeepPct || 0));
      if (keepPct > 0) {
        var totalTk = 0;
        for (var t = 0; t < n; t++) totalTk += estimMsgTk(msgs[t]);
        var keepTk = totalTk * keepPct / 100, acc = 0, protectFrom = n;
        for (var j = n - 1; j >= 0; j--) {
          acc += estimMsgTk(msgs[j]);
          if (acc >= keepTk) { protectFrom = j; break; }
        }
        if (cut > protectFrom) cut = protectFrom;
      }
      if (cut < 4 || cut > n) return Promise.resolve(false);
      if (cut <= prevCut) return Promise.resolve(false); // 没有新的可压缩内容
      var olds = msgs.slice(prevCut, cut);
      var oldTk = olds.reduce(function (s, m) { return s + estimMsgTk(m); }, 0);
      if (oldTk < 2000) return Promise.resolve(false); // 可压缩量太小，不值得

      var lines = prevCut > 0 && conv.compactSummary ? ['[早期摘要] ' + conv.compactSummary] : [];
      olds.forEach(function (m) {
        if (m.role === 'user') lines.push('[用户] ' + (m.content || ''));
        else if (m.role === 'summary') lines.push('[早期摘要] ' + (m.text || ''));
        else if (m.role === 'assistant') {
          var tt = m.tools && m.tools.length ? '（调用了工具：' + m.tools.map(function (x) { return toolLabelOf(x.name); }).join('、') + '）' : '';
          lines.push('[助手' + tt + '] ' + msgBrief(m));
        } else if (m.role === 'tool') {
          lines.push('[工具结果·' + toolLabelOf(m.name) + '] ' + msgBrief(m));
        }
      });
      var body = lines.filter(Boolean).join('\n');
      GEN.compacting = true;
      toastMsg('上下文较长，正在后台压缩旧消息…');
      return simpleChat([
        { role: 'system', content: '你是对话上下文压缩器。把下面的对话历史压缩成一份高密度中文摘要，供 AI 继续此任务时使用。必须保留：用户的目标与所有要求、已完成的关键步骤与结论、工具结果中的重要信息（网页要点、搜索结果、跳转过的页面及各页关键内容）、待办事项。直接输出摘要正文，不要任何开场白。' },
        { role: 'user', content: '对话历史：\n' + body }
      ], cfg).then(function (sum) {
        if (!sum || !sum.trim()) throw new Error('空摘要');
        // 原文归档到会话级账本（不进 API 上下文 / token 估算）：AI 可凭 recall_archive 召回；
        // 对话界面原文始终完整保留，压缩边界插入细线
        var arcId = 'arc-' + Math.random().toString(36).slice(2, 8);
        if (!conv.archive) conv.archive = [];
        conv.archive.push({ id: arcId, count: olds.length, ts: Date.now(), messages: olds });
        if (conv.archive.length > 20) conv.archive = conv.archive.slice(-20);
        conv.compactCut = cut;
        conv.compactSummary = sum.trim();
        persist(); renderMessages();
        toastMsg('已压缩 ' + olds.length + ' 条旧消息，原文仍完整显示');
        return true;
      }).catch(function () { return false; }).then(function (ok) { GEN.compacting = false; return ok; });
    }

    /* —— 记忆焚化工 CREMATOR：确定性焚化 + T1 模型判定轮次，被焚化结果替换为墓碑（可凭召回ID还原） —— */
    function makeRecallId() { return 'mem-' + Math.random().toString(36).slice(2, 8); }

    function tombstoneOf(m) {
      try { var j = JSON.parse(m.content); return j && j.tombstone ? j : null; } catch (e) { return null; }
    }

    function burnMessage(conv, m, reason) {
      var recallId = makeRecallId();
      if (!conv.crematorium) conv.crematorium = [];
      conv.crematorium.push({ recallId: recallId, name: m.name, content: m.content, ts: Date.now() });
      m.content = JSON.stringify({ tombstone: true, recallId: recallId, tool: m.name, reason: reason, chars: (m.content || '').length });
      m.tombstone = true;
      delete m.image; delete m.images; // 焚化时一并释放截图 base64，避免墓碑仍携带大图
      // 同步更新所属 assistant 消息的 tools 显示副本，保持界面一致
      conv.messages.forEach(function (am) {
        if (am.role !== 'assistant' || !am.tools) return;
        am.tools.forEach(function (t) {
          if (t.toolCallId === m.tool_call_id) t.content = m.content;
        });
      });
      return recallId;
    }

    function cremate(conv, cfg) {
      // 候选：较早的、尚未焚化的真实工具结果（最近 PROTECT_TAIL 条受保护）
      var candidates = conv.messages.slice(0, Math.max(0, conv.messages.length - PROTECT_TAIL))
        .filter(function (m) { return m.role === 'tool' && m.name && !m.tombstone; });
      if (!candidates.length) return Promise.resolve(false);

      /* 第一层：确定性焚化——字节级重复的结果、明确失败的结果，无需询问模型 */
      var seen = {}, autoBurn = 0;
      candidates.forEach(function (m) {
        if (m.tombstone) return;
        var ok = null;
        try { ok = JSON.parse(m.content); } catch (e) {}
        if (ok && ok.success === false) { burnMessage(conv, m, '失败结果（负面事实已留档）'); autoBurn++; m.tombstone = true; return; }
        if (ok && ok.tombstone) return;
        var key = m.name + '|' + (m.content || '');
        if (seen[key]) { burnMessage(conv, m, '与此前结果完全重复'); autoBurn++; m.tombstone = true; }
        else seen[key] = true;
      });

      /* 第二层 T1：候选表交给模型判定哪些可以安全遗忘 */
      var rest = candidates.filter(function (m) { return !m.tombstone; });
      if (!rest.length) {
        persist(); renderMessages();
        if (autoBurn) toastMsg('焚化完成：' + autoBurn + ' 条死记忆');
        return Promise.resolve(autoBurn > 0);
      }
      var table = rest.map(function (m, i) {
        return (i + 1) + '. [' + (toolLabelOf(m.name)) + '] ' + estimateTk(m.content) + 'tk · 开头: ' + (m.content || '').slice(0, 80).replace(/\s+/g, ' ') + ' · 结尾: ' + (m.content || '').slice(-60).replace(/\s+/g, ' ');
      }).join('\n');
      toastMsg('记忆焚化工判定中…');
      return simpleChat([
        { role: 'system', content: '你是记忆焚化工。下面是当前对话历史中较早的工具结果清单（每行一条，带序号）。请判断哪些行对完成用户当前任务已经无用（例如：已被更新的读取取代、与任务无关、内容已在后续步骤中消化）。只输出一个 JSON 数组，元素为可焚化行的序号，如 [1,3]，没有可焚化的输出 []。不要输出其他内容。' },
        { role: 'user', content: '工具结果清单：\n' + table + '\n\n当前用户任务：' + conv.messages.filter(function (m) { return m.role === 'user'; }).slice(-2).map(function (m) { return (m.content || '').slice(0, 200); }).join(' / ') }
      ], cfg).then(function (ans) {
        var ids = [];
        try {
          var m3 = String(ans).match(/\[[\s\S]*?\]/);
          ids = m3 ? JSON.parse(m3[0]) : [];
        } catch (e) {}
        var burned = autoBurn;
        ids.forEach(function (n) {
          var idx = Number(n) - 1;
          if (idx >= 0 && idx < rest.length && !rest[idx].tombstone) {
            burnMessage(conv, rest[idx], '模型判定：对当前任务已无用'); burned++;
          }
        });
        persist(); renderMessages();
        if (burned) toastMsg('焚化完成：' + burned + ' 条记忆（可凭召回ID还原）');
        return burned > 0;
      });
    }

    /* 发送前统一入口：先焚化（若开启）再压缩（若开启），全部后台并发执行，不阻塞主生成。
       压缩摘要请求与「继续生成」请求同时发给 LLM，省去等待压缩完成的耗时；压缩结果服务于后续轮次。
       判定前同步顶栏读数，保证「右上角显示的用量」与「压缩判定用的用量」是同一个值。 */
    function prepareContext(conv, cfg) {
      var est = estimateConvTk(conv, cfg);
      updateCtxDisplay(est);
      if (est <= ctxParams(cfg).compactAt || GEN.compacting) return;
      var chain = Promise.resolve();
      if (cfg.cremator) chain = chain.then(function () { return cremate(conv, cfg); });
      if (cfg.autoCompact !== false) chain = chain.then(function () { return compactContext(conv, cfg); });
      chain.catch(function () { /* 管理失败不影响正常对话 */ });
    }

    function pushMessage(conv, m) {
      conv.messages.push(m);
      conv.updatedAt = Date.now();
      persist();
      renderMessages();
    }

    /* ============ 附件（+ 按钮）：图片走多模态、文本文件内容并入提问 ============ */
    var pendingAttach = [];
    var imgInput = document.createElement('input');
    imgInput.type = 'file'; imgInput.accept = 'image/*'; imgInput.multiple = true; imgInput.style.display = 'none';
    var fileInput = document.createElement('input');
    fileInput.type = 'file'; fileInput.style.display = 'none';
    wrap.appendChild(imgInput); wrap.appendChild(fileInput);
    function readFile(file, as) {
      return new Promise(function (resolve, reject) {
        var r = new FileReader();
        r.onload = function () { resolve(r.result); };
        r.onerror = function () { reject(new Error('读取失败')); };
        if (as === 'dataurl') r.readAsDataURL(file); else r.readAsText(file);
      });
    }
    function renderAttach() {
      if (!pendingAttach.length) { attachHost.style.display = 'none'; attachHost.innerHTML = ''; return; }
      attachHost.style.display = 'flex';
      attachHost.innerHTML = pendingAttach.map(function (a, i) {
        if (a.type === 'image') return '<span class="aa-attchip"><img src="' + a.dataUrl + '" alt=""><span class="x" data-rmatt="' + i + '">✕</span></span>';
        return '<span class="aa-attchip"><span class="nm">' + esc(a.name) + '</span><span class="x" data-rmatt="' + i + '">✕</span></span>';
      }).join('');
    }
    imgInput.addEventListener('change', function () {
      var files = Array.prototype.slice.call(this.files || []);
      this.value = '';
      files.forEach(function (f) {
        if (!/^image\//.test(f.type)) { toastMsg('不支持的文件类型：' + f.name); return; }
        if (f.size > 5 * 1024 * 1024) { toastMsg('图片过大（>5MB）：' + f.name); return; }
        readFile(f, 'dataurl').then(function (d) {
          pendingAttach.push({ type: 'image', name: f.name, dataUrl: d });
          renderAttach();
        }).catch(function () { toastMsg('图片读取失败'); });
      });
    });
    fileInput.addEventListener('change', function () {
      var files = Array.prototype.slice.call(this.files || []);
      this.value = '';
      files.forEach(function (f) {
        if (f.size > 512 * 1024) { toastMsg('文件过大（>512KB）：' + f.name); return; }
        readFile(f, 'text').then(function (t) {
          if (/\u0000/.test(String(t).slice(0, 1000))) { toastMsg('暂不支持二进制文件：' + f.name); return; }
          t = String(t);
          if (t.length > 12000) t = t.slice(0, 12000) + '\n…（内容过长已截断）';
          pendingAttach.push({ type: 'file', name: f.name, text: t });
          renderAttach();
        }).catch(function () { toastMsg('文件读取失败'); });
      });
    });
    plusBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      plusBox.classList.toggle('open');
      if (plusBox.classList.contains('open')) closeAllDropdowns();
    });
    plusMenu.addEventListener('click', function (e) {
      var opt = e.target.closest('[data-act]');
      if (!opt) return;
      e.stopPropagation();
      plusBox.classList.remove('open');
      if (opt.getAttribute('data-act') === 'image') imgInput.click(); else fileInput.click();
    });
    attachHost.addEventListener('click', function (e) {
      var rm = e.target.getAttribute('data-rmatt');
      if (rm != null) { pendingAttach.splice(+rm, 1); renderAttach(); }
    });

    function doSend() {
      if (W.AIAssistant._typing) return; // 生成中 Enter/点发送不重复提交（停止请点停止按钮）
      var text = input.value.trim();
      var hasAtt = pendingAttach.length > 0;
      if ((!text && !hasAtt) || (W.AIAssistant && W.AIAssistant._typing)) return;
      input.value = '';
      var imgs = [], fileBlocks = [];
      pendingAttach.forEach(function (a) {
        if (a.type === 'image') imgs.push(a.dataUrl);
        else fileBlocks.push('【附件：' + a.name + '】\n' + a.text);
      });
      var fullText = text;
      if (fileBlocks.length) fullText = (fullText ? fullText + '\n\n' : '') + fileBlocks.join('\n\n');
      if (!fullText) fullText = imgs.length ? '（图片）' : '（附件）';
      pendingAttach = []; renderAttach();
      var conv = currentConv();
      if (!conv.messages.length) conv.title = makeTitle(fullText);
      var cfg = getConfig();
      saveConfig(cfg);
      var umsg = { role: 'user', content: fullText };
      if (imgs.length) umsg.images = imgs;
      pushMessage(conv, umsg);
      renderConvList();
      setTyping(true);

      if (!cfg.apiKey) {
        setTyping(false);
        pushMessage(conv, { role: 'assistant', content: '请先在设置中填写 API Key 与 baseURL。' });
        openSettings();
        return;
      }

      runRound(conv, cfg, 0);
    }

    /* 清除会话的续接标记（AI 产出最终回答后调用） */
    function clearResumeMarks(conv) {
      var changed = false;
      conv.messages.forEach(function (m) {
        if (m.awaitingResume) { delete m.awaitingResume; changed = true; }
      });
      var mark = Store.get('resume', null);
      if (mark && mark.convId === conv.id) Store.set('resume', null);
      if (changed) flushPersist();
    }

    /* 自动注入网页内容（新机制）：先真实 tool call 一次 read_page，把网页内容作为标准
       assistant(tool_calls) + tool 消息永久落盘，随后才请求 LLM。
       提问前与每次换页续接后各执行一次（两者共用 runRound），因此无需 pageSnapshot，
       每页内容都在对话历史里，也不会被下一次 system 注入覆盖。 */
    function preReadPage(conv, cfg, turnId) {
      if (!cfg.injectPage) return Promise.resolve();
      var callId = 'call_readpage_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      var tc = { id: callId, type: 'function', function: { name: 'read_page', arguments: '{"maxChars":8000}' } };
      return executeTool('read_page', { maxChars: 8000 }).then(function (result) {
        if (GEN.aborted) return;
        conv.messages.push({
          role: 'assistant', content: '', apiToolCalls: [tc],
          tools: [{ name: 'read_page', toolCallId: callId, content: result, args: '{"maxChars":8000}', dur: null }],
          turnId: turnId, think: false, thinking: false
        });
        conv.messages.push({ role: 'tool', name: 'read_page', tool_call_id: callId, content: result });
        persist(); renderMessages();
      }).catch(function () {});
    }

    /* 通用对话轮次（doSend 与新页面续接共用）：工具循环 + 导航续接打标 */
    function runRound(conv, cfg, startRounds) {
      var rounds = startRounds || 0, MAX = 30;
      // 新任务开始：重置停止标志（上一轮的停止不应影响本次提问）
      GEN.aborted = false; GEN.ctrl = null;
      // 本次提问的轮次组 ID：同一提问下的所有中间轮与最终回答合并渲染为一个回答框
      var turnId = 'turn-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
      function round() {
        // 用户已停止：终止工具循环，保留已生成内容
        if (GEN.aborted) {
          setTyping(false);
          clearResumeMarks(conv);
          persist(); renderMessages();
          return;
        }
        if (rounds >= MAX) {
          setTyping(false);
          pushMessage(conv, { role: 'assistant', content: '（已达到工具调用次数上限）' });
          clearResumeMarks(conv);
          return;
        }
        // 发送前上下文管理：后台并发发起焚化/压缩（不等待），主生成立即继续
        prepareContext(conv, cfg);
        roundInner();
      }
      function roundInner() {
        var built = buildMessages(conv, cfg);
        var payload = {
          model: cfg.model,
          messages: built.messages,
          tools: activeTools(cfg),
          tool_choice: 'auto',
          stream: !!cfg.useStream
        };
        if (cfg.thinking) payload.reasoning_effort = cfg.thinkDepth || 'medium';
        updateCtxDisplay(built.tokens);

        var placeholder = { role: 'assistant', content: '', tools: [], think: cfg.thinking, thinking: cfg.thinking, thinkDepth: cfg.thinkDepth, reasoning: '', turnId: turnId, _thinkStart: Date.now() };
        conv.messages.push(placeholder);
        persist(); renderMessages();

        streamChat(payload, cfg,
          function (partial) { placeholder.content = partial; queueFastRender(); },
          function (r) { placeholder.reasoning = r; queueFastRender(); }
        ).then(function (res) {
          placeholder.content = res.content || placeholder.content;
          placeholder.reasoning = res.reasoning || placeholder.reasoning;
          placeholder.thinking = false; // 思考完成 → 显示「已深度思考（用时 X 秒）」
          if (placeholder.think && (res.reasoning || placeholder.reasoning)) {
            placeholder.thinkDur = Math.max(1, Math.round((Date.now() - placeholder._thinkStart) / 1000));
          }
          if (res.aborted) {
            // 用户停止：记录已生成内容并收尾，不再进入工具轮次
            if (placeholder.content) placeholder.content += '\n\n_（已手动停止）_';
            setTyping(false);
            clearResumeMarks(conv);
            persist(); renderMessages();
            return;
          }
          if (res.toolCalls && res.toolCalls.length) {
            rounds++;
            // 保存原始 tool_calls：多轮/多页续接时重建上下文需要，否则 API 无法匹配 tool_call_id
            placeholder.apiToolCalls = res.toolCalls;
            // 导航类工具（跳转 / 模拟点击）可能导致换页：持久化标记以便新页面续接
            var hasNavTool = res.toolCalls.some(function (tc) {
              var n = tc.function && tc.function.name;
              return n === 'navigate' || n === 'click_element';
            });
            if (hasNavTool) {
              placeholder.awaitingResume = true;
              // 记录本次导航期望到达的页面：新页 tryResume 校验是否真的到达目标页。
              // 若用户手动返回原页（或去了别的页），标记即失效，避免再跳一次循环。
              var expectUrl = '';
              for (var ni = 0; ni < res.toolCalls.length; ni++) {
                var nfn = res.toolCalls[ni].function;
                if (nfn && (nfn.name === 'navigate' || nfn.name === 'click_element')) {
                  var na = {};
                  try { na = JSON.parse(nfn.arguments || '{}'); } catch (e) {}
                  if (na.url) expectUrl = fixUrl(String(na.url));
                  break;
                }
              }
              flushPersist(); // 换页前确保对话历史已落盘，供新页续接读取
              Store.set('resume', {
                convId: conv.id,
                panelOpen: !panel.classList.contains('hidden'),
                rounds: rounds,
                expectUrl: expectUrl,
                fromUrl: location.href,
                ts: Date.now()
              });
              persist();
            }
            var chain = Promise.resolve();
            res.toolCalls.forEach(function (tc) {
              chain = chain.then(function () {
                if (GEN.aborted) return; // 停止后不再执行剩余工具
                var args = {};
                try { args = JSON.parse(tc.function.arguments || '{}'); } catch (e) {}
                toastMsg('正在执行：' + (toolLabelOf(tc.function.name)));
                // 先推送「执行中」条目：工具卡片行显示旋转状态点（DeepSeek Harness 风格）
                var disp = { name: tc.function.name, toolCallId: tc.id, content: '', args: tc.function.arguments, running: true };
                placeholder.tools.push(disp);
                persist(); renderMessages();
                var t0 = Date.now();
                return executeTool(tc.function.name, args).then(function (result) {
                  disp.running = false;
                  disp.dur = Math.max(0.1, Math.round((Date.now() - t0) / 100) / 10);
                  // 长截图：把 base64 图片拆到独立 images 字段，content 只留纯文本，避免污染 UI / token 估算
                  var imgData = null, imgList = null;
                  try {
                    var jo = JSON.parse(result);
                    if (jo && jo.images) {
                      imgList = jo.images;
                      imgData = jo.images[0];
                      delete jo.images; delete jo.image;
                      jo.imageAttached = true;
                      result = JSON.stringify(jo);
                    }
                    // 失败软引导：不剥夺工具调用权，只在失败结果里温和提示「可能是正常现象，告知用户即可」
                    if (jo && jo.success === false) {
                      jo.hint = '调用失败有可能是正常现象（如站点拦截、元素不存在、网络受限等），如实告诉用户即可，无需再调用工具重试。';
                      result = JSON.stringify(jo);
                    }
                  } catch (e2) {}
                  var tm = { role: 'tool', name: tc.function.name, tool_call_id: tc.id, content: result };
                  if (imgList) tm.images = imgList;
                  conv.messages.push(tm);
                  // tools 显示副本不重复存 base64，UI 渲染截图缩略图时按 tool_call_id 从 tool 消息取
                  disp.content = result;
                  persist(); renderMessages();
                });
              });
            });
            chain.then(function () {
              if (LEAVING) return; // 页面已离开/进入 bfcache，禁止旧上下文继续调度
              if (hasNavTool) {
                // 给页面导航留时间；若真正换页，本上下文销毁，由新页面 tryResume 接管
                setTimeout(function () { if (!LEAVING) round(); }, 1200);
              } else {
                round();
              }
            }).catch(function (e) {
              setTyping(false);
              placeholder.content += '\n\n工具执行出错：' + e.message;
              clearResumeMarks(conv);
              persist(); renderMessages();
            });
          } else {
            // 最终回答：清除续接标记
            clearResumeMarks(conv);
            setTyping(false);
            persist(); renderMessages();
          }
        }).catch(function (e) {
          setTyping(false);
          placeholder.thinking = false;
          placeholder.content = '请求失败：' + e.message;
          clearResumeMarks(conv);
          persist(); renderMessages();
        });
      }
      // 先 tool call 一次 read_page（提问前 / 换页续接后），再请求 LLM
      preReadPage(conv, cfg, turnId).then(function () { round(); });
    }

    /* 新页面加载后：检测续接标记 → 恢复面板状态 → 让 AI 接着回答 → 清除标记 */
    /* 规范化页面地址用于比较（忽略 hash 与末尾斜杠差异） */
    function pageKey(u) {
      try {
        var a = document.createElement('a'); a.href = u;
        return (a.host + a.pathname + a.search).replace(/\/+$/, '');
      } catch (e) { return String(u || ''); }
    }
    function tryResume() {
      var mark = Store.get('resume', null);
      if (!mark || !mark.convId || !mark.ts) return false;
      // 过期标记（超过 10 分钟）直接丢弃，避免陈旧续接
      if (Date.now() - mark.ts > 10 * 60 * 1000) { Store.set('resume', null); return false; }
      var conv = null;
      for (var i = 0; i < conversations.length; i++) {
        if (conversations[i].id === mark.convId) { conv = conversations[i]; break; }
      }
      if (!conv) { Store.set('resume', null); return false; }
      // 关键：用户手动返回原页（或 bfcache 恢复旧页）时，当前页就是发起跳转的页面，
      // 说明用户主动中断了自动跳转任务，必须清除标记且不续接，否则会「再跳一次」。
      var curKey = pageKey(location.href);
      if (mark.fromUrl && curKey === pageKey(mark.fromUrl)) {
        Store.set('resume', null);
        conv.messages.forEach(function (m) { if (m.awaitingResume) delete m.awaitingResume; });
        persist();
        return false;
      }
      var hasPending = conv.messages.some(function (m) {
        return m.role === 'assistant' && m.awaitingResume;
      });
      if (!hasPending) { Store.set('resume', null); return false; }

      // 恢复面板展开状态（跳转前是展开的，就重新展开）
      if (mark.panelOpen && panel.classList.contains('hidden')) openPanel();
      // 标记已消费，立即清除；续接由本页接管
      Store.set('resume', null);
      conv.messages.forEach(function (m) { if (m.awaitingResume) delete m.awaitingResume; });
      persist();

      var cfg = getConfig();
      if (!cfg.apiKey) { toastMsg('续接暂停：请先在设置中填写 API Key'); renderMessages(); return false; }
      setTyping(true);
      toastMsg('已恢复页面，AI 继续回答…');
      renderMessages();
      // runRound 入口会在网页注入开启时先自动 tool call 一次 read_page 读取新页内容，再请求 LLM
      // 继承上一页的轮次计数，保证多次跳转时上限保护跨页生效
      runRound(conv, cfg, mark.rounds || 0);
      return true;
    }

    function makeTitle(text) {
      var t = (text || '').replace(/\s+/g, ' ').trim();
      return t.length > 16 ? t.slice(0, 16) + '…' : (t || '新对话');
    }

    /* ============ 设置 ============ */
    var pendingCfg = null;
    /* 服务商预设 / 搜索服务：自写下拉（替代原生 select） */
    var presetDD = buildDropdown($('#s-presetbox'), {
      block: true,
      items: PRESETS.map(function (p) { return { v: p.id, label: p.name }; }),
      get: function () { return pendingCfg ? pendingCfg.preset : ''; },
      set: function (v) { pendingCfg.preset = v; },
      onPick: function (v) {
        var p = null;
        for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === v) p = PRESETS[i];
        if (p && p.id !== 'custom') {
          $('#s-base').value = p.baseURL;
          if (p.models && p.models.length) { pendingCfg.models = p.models.slice(); renderModelChips(pendingCfg.models); $('#s-model').value = p.models[0]; }
        }
      }
    });
    function moveInList(arr, id, dir) {
      var idx = arr.indexOf(id), ni = idx + dir;
      if (idx < 0 || ni < 0 || ni >= arr.length) return;
      var t = arr[idx]; arr[idx] = arr[ni]; arr[ni] = t;
    }
    function renderChannelRows() {
      var sel = pendingCfg.searchChannels || [];
      var ordered = sel.map(function (id) {
        for (var i = 0; i < CHANNEL_DEFS.length; i++) if (CHANNEL_DEFS[i].id === id) return CHANNEL_DEFS[i];
        return { id: id, label: id };
      }).concat(CHANNEL_DEFS.filter(function (c) { return sel.indexOf(c.id) === -1; }));
      $('#s-channels').innerHTML = ordered.map(function (c) {
        var rank = sel.indexOf(c.id), on = rank !== -1;
        return '<div class="aa-chanrow' + (on ? ' on' : '') + '" data-ch="' + c.id + '">' +
          '<span class="aa-chk">' + (on ? '✓' : '') + '</span>' +
          '<span class="aa-chname">' + (on ? '<span class="aa-rank">' + (rank + 1) + '</span>' : '') + esc(c.label) + '</span>' +
          '<button data-chup="' + c.id + '"' + (!on || rank === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button data-chdown="' + c.id + '"' + (!on || rank === sel.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '</div>';
      }).join('');
    }
    function allEngineDefs(cfg) {
      var list = SEARCH_ENGINES.slice();
      (cfg.customEngines || []).forEach(function (c) {
        if (c && c.name && c.url) list.push({ id: c.id, name: c.name, url: c.url, custom: true });
      });
      return list;
    }
    function renderEngineRows() {
      var sel = pendingCfg.selectedEngines || [], defs = allEngineDefs(pendingCfg);
      var ordered = sel.map(function (id) {
        for (var i = 0; i < defs.length; i++) if (defs[i].id === id) return defs[i];
        return { id: id, name: id };
      }).concat(defs.filter(function (e) { return sel.indexOf(e.id) === -1; }));
      $('#s-engines').innerHTML = ordered.map(function (e) {
        var rank = sel.indexOf(e.id), on = rank !== -1;
        return '<div class="aa-chanrow' + (on ? ' on' : '') + '" data-eng="' + esc(e.id) + '">' +
          '<span class="aa-chk">' + (on ? '✓' : '') + '</span>' +
          '<span class="aa-chname">' + (on ? '<span class="aa-rank">' + (rank + 1) + '</span>' : '') + esc(e.name) + '</span>' +
          '<button data-eup="' + esc(e.id) + '"' + (!on || rank === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button data-edown="' + esc(e.id) + '"' + (!on || rank === sel.length - 1 ? ' disabled' : '') + '>↓</button>' +
          (e.custom ? '<button data-erm="' + esc(e.id) + '" class="danger">✕</button>' : '') +
        '</div>';
      }).join('');
    }
    function updateSearchChannelUI() {
      if (!pendingCfg) return;
      var sel = pendingCfg.searchChannels || [];
      $('#s-exa-wrap').style.display = sel.indexOf('exa-key') !== -1 ? '' : 'none';
      $('#s-any-wrap').style.display = sel.indexOf('anysearch-key') !== -1 ? '' : 'none';
      $('#s-webengines').style.display = sel.indexOf('web-engines') !== -1 ? '' : 'none';
      renderChannelRows();
      renderEngineRows();
    }
    /* ============ 拓展管理 ============ */
    var OWN_HEAD_BTNS = ['aa-menu', 'aa-newtop', 'aa-setting', 'aa-close'];
    var KNOWN_EXTS = [
      { id: 'ws', name: '文件与工作区', btn: 'aa-wsbtn', root: 'aa-ws', dataKeys: ['aiwebassist_ws_files'] },
      { id: 'sc', name: 'AI 写脚本',   btn: 'aa-scbtn', root: 'aa-sc', dataKeys: ['aiwebassist_sc_scripts'] },
      { id: 'ct', name: '自定义工具',  btn: 'aa-ctbtn', root: 'aa-ct', dataKeys: ['aiwebassist_ct_tools'] }
    ];
    var _extLayoutBusy = false, _headIds = '', _clearArm = null;
    function headIds() {
      return Array.prototype.map.call($('#aa-head').querySelectorAll('.aa-ib'), function (b) { return b.id; }).join(',');
    }
    function discoverExts() {
      var head = $('#aa-head'), res = [];
      for (var i = 0; i < KNOWN_EXTS.length; i++) {
        var k = KNOWN_EXTS[i];
        if ($('#' + k.btn) || $('#' + k.root)) res.push(Object.assign({}, k));
      }
      var btns = head.querySelectorAll('.aa-ib');
      for (var j = 0; j < btns.length; j++) {
        var b = btns[j];
        if (!b.id || OWN_HEAD_BTNS.indexOf(b.id) !== -1) continue;
        var known = false;
        for (var m = 0; m < res.length; m++) if (res[m].btn === b.id) { known = true; break; }
        if (!known) res.push({ id: b.id, name: b.title || b.id, btn: b.id, root: '', dataKeys: [] });
      }
      return res;
    }
    function extMgrCfg() {
      var cfg = getConfig();
      if (!cfg.extMgr || typeof cfg.extMgr !== 'object') cfg.extMgr = { order: [], placement: {} };
      if (!Array.isArray(cfg.extMgr.order)) cfg.extMgr.order = [];
      if (!cfg.extMgr.placement || typeof cfg.extMgr.placement !== 'object') cfg.extMgr.placement = {};
      return cfg;
    }
    function sortedExts() {
      var em = extMgrCfg().extMgr, exts = discoverExts();
      exts.sort(function (a, b) {
        var ia = em.order.indexOf(a.id), ib = em.order.indexOf(b.id);
        if (ia === -1) ia = 999; if (ib === -1) ib = 999;
        return ia - ib;
      });
      return exts;
    }
    function applyExtLayout() {
      if (_extLayoutBusy) return;
      _extLayoutBusy = true;
      try {
        var em = extMgrCfg().extMgr, exts = sortedExts();
        var head = $('#aa-head'), anchorBtn = $('#aa-newtop') || $('#aa-setting'), panel = $('#aa-panel');
        var panewrap = setmask.querySelector('.aa-panewrap'), tabs = $('#s-tabs');
        var activeTab = tabs.querySelector('.aa-navitem.active');
        var activeKey = activeTab ? activeTab.getAttribute('data-tab') : '';
        var oldTabs = setmask.querySelectorAll('[data-tab^="ext-"]');
        for (var t = 0; t < oldTabs.length; t++) oldTabs[t].remove();
        var oldPanes = setmask.querySelectorAll('[data-pane^="ext-"]');
        for (var p = 0; p < oldPanes.length; p++) {
          var op = oldPanes[p], er = op.querySelector('.aa-ext-embed');
          if (er && panel) { er.classList.remove('open'); er.classList.remove('aa-ext-embed'); panel.appendChild(er); }
          op.remove();
        }
        for (var i = 0; i < exts.length; i++) {
          var e = exts[i], btn = $('#' + e.btn), root = e.root ? $('#' + e.root) : null;
          var isTab = em.placement[e.id] === 'tab';
          if (btn) {
            btn.style.display = isTab ? 'none' : '';
            if (!isTab) head.insertBefore(btn, anchorBtn);
          }
          if (isTab && root && panewrap) {
            var tab = document.createElement('div');
            tab.className = 'aa-navitem' + ('ext-' + e.id === activeKey ? ' active' : '');
            tab.setAttribute('data-tab', 'ext-' + e.id);
            tab.textContent = e.name;
            tabs.appendChild(tab);
            var pane = document.createElement('div');
            pane.className = 'aa-tabpane' + ('ext-' + e.id === activeKey ? ' active' : '');
            pane.setAttribute('data-pane', 'ext-' + e.id);
            panewrap.appendChild(pane);
            root.classList.add('aa-ext-embed');
            root.classList.remove('open');
            pane.appendChild(root);
            if ('ext-' + e.id === activeKey) root.classList.add('open');
          } else if (root && root.classList.contains('aa-ext-embed')) {
            root.classList.remove('open'); root.classList.remove('aa-ext-embed');
            panel.appendChild(root);
          }
        }
        _headIds = headIds();
      } finally { _extLayoutBusy = false; }
    }
    function renderExtMgr() {
      var host = $('#s-extmgr');
      if (!host) return;
      var em = extMgrCfg().extMgr, exts = sortedExts();
      if (!exts.length) { host.innerHTML = '<div class="aa-note" style="padding:12px 0">未检测到已安装的拓展</div>'; return; }
      host.innerHTML = exts.map(function (e, i) {
        var isTab = em.placement[e.id] === 'tab';
        return '<div class="aa-extrow">' +
          '<span class="aa-extname">' + esc(e.name) + '</span>' +
          '<button data-act="pos" data-id="' + esc(e.id) + '" class="' + (isTab ? 'on' : '') + '">' + (isTab ? '设置标签' : '主界面') + '</button>' +
          '<button data-act="up" data-id="' + esc(e.id) + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button data-act="down" data-id="' + esc(e.id) + '"' + (i === exts.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button data-act="clear" data-id="' + esc(e.id) + '" class="danger">清空</button>' +
        '</div>';
      }).join('') + '<div class="aa-note" style="margin-top:10px">顺序与位置即时生效；清空后刷新页面彻底生效</div>';
    }
    /* 设置→工具：内置工具 + 附属脚本注册的外部工具，每个独立开关（关闭后不再注入给 AI） */
    function renderToolSwitches() {
      var tt = (pendingCfg && pendingCfg.toolToggles) || {};
      var html = Object.keys(TOOL_DESC).map(function (k) {
        var on = tt[k] !== false;
        return '<div class="aa-row"><div class="aa-toolinfo"><div>' + TOOL_DESC[k].name + '</div><div class="aa-desc">' + TOOL_DESC[k].d + '</div></div>' +
          '<button class="aa-switch' + (on ? ' on' : '') + '" data-tool="' + k + '"><span class="aa-knob"></span></button></div>';
      }).join('');
      EXT_TOOLS.forEach(function (et) {
        var f = et.def && et.def.function;
        if (!f) return;
        var on = tt[f.name] !== false;
        html += '<div class="aa-row"><div class="aa-toolinfo"><div>' + esc((et.meta && et.meta.label) || f.name) + '</div>' +
          ((et.meta && et.meta.desc) ? '<div class="aa-desc">' + esc(et.meta.desc) + '</div>' : '') + '</div>' +
          '<button class="aa-switch' + (on ? ' on' : '') + '" data-tool="' + esc(f.name) + '"><span class="aa-knob"></span></button></div>';
      });
      $('#s-tools').innerHTML = html;
    }
    try { W.addEventListener('aa-tools-updated', function () {
      if (setmask && setmask.classList.contains('open')) renderToolSwitches();
    }); } catch (e) {}
    function renderModelChips(models) {
      $('#s-models').innerHTML = models.map(function (m, i) {
        return '<span class="aa-chip">' + esc(m) + '<span class="x" data-rm="' + i + '">✕</span></span>';
      }).join('') || '<span style="font-size:12px;color:#9ca3af">暂无模型，请添加或拉取</span>';
    }
    function renderThemes() {
      var host = $('#s-themes');
      host.innerHTML = Object.keys(THEMES).map(function (key) {
        var t = THEMES[key];
        var active = key === pendingCfg.theme;
        return '<div class="aa-theme-dot' + (active ? ' active' : '') + '" data-theme="' + key + '" title="' + t.name + '"' +
          ' style="background:linear-gradient(135deg,' + t.c1 + ',' + t.c2 + ')"></div>';
      }).join('');
    }
    function openSettings() {
      pendingCfg = getConfig();
      renderThemes();
      presetDD.refresh();
      renderToolSwitches();
      $('#s-base').value = pendingCfg.baseURL;
      $('#s-key').value = pendingCfg.apiKey;
      $('#s-model').value = pendingCfg.model;
      $('#s-exa').value = pendingCfg.exaKey;
      $('#s-anykey').value = pendingCfg.anysearchKey || '';
      updateSearchChannelUI();
      renderModelChips(pendingCfg.models || []);
      $('#s-inject').className = 'aa-switch' + (pendingCfg.injectPage ? ' on' : '');
      $('#s-stream').className = 'aa-switch' + (pendingCfg.useStream ? ' on' : '');
      $('#s-websearch').className = 'aa-switch' + (pendingCfg.enableWebSearch !== false ? ' on' : '');
      $('#s-compact').className = 'aa-switch' + (pendingCfg.autoCompact !== false ? ' on' : '');
      $('#s-budget').value = ctxParams(pendingCfg).budget;
      $('#s-compactat').value = ctxParams(pendingCfg).compactAt;
      $('#s-keeppct').value = (pendingCfg.compactKeepPct != null ? pendingCfg.compactKeepPct : 20);
      $('#s-cremator').className = 'aa-switch' + (pendingCfg.cremator ? ' on' : '');
      applyExtLayout();
      renderExtMgr();
      setmask.classList.add('open');
    }
    function closeSettings() {
      var embeds = setmask.querySelectorAll('.aa-ext-embed');
      for (var i = 0; i < embeds.length; i++) embeds[i].classList.remove('open');
      setmask.classList.remove('open');
    }
    function saveSettings() {
      var budgetIn = parseTkInput($('#s-budget').value), compactIn = parseTkInput($('#s-compactat').value);
      if (isNaN(compactIn)) {
        toastMsg('压缩触发阈值格式无效，可填 161000 或 161k');
        return;
      }
      if (isNaN(budgetIn)) budgetIn = Math.ceil(compactIn / 0.8); // 预算留空则按阈值自动推导
      var keepIn = parseFloat(String($('#s-keeppct').value).trim());
      if (isNaN(keepIn) || keepIn < 0) keepIn = 20;
      keepIn = Math.max(0, Math.min(90, Math.round(keepIn)));
      var cfg = {
        preset: pendingCfg.preset || 'deepseek',
        baseURL: $('#s-base').value.trim() || DEFAULT_CONFIG.baseURL,
        apiKey: $('#s-key').value.trim(),
        model: $('#s-model').value.trim() || DEFAULT_CONFIG.model,
        models: pendingCfg.models || [],
        thinking: pendingCfg.thinking,
        thinkDepth: pendingCfg.thinkDepth || 'medium',
        injectPage: $('#s-inject').classList.contains('on'),
        searchProvider: (pendingCfg.searchChannels && pendingCfg.searchChannels[0]) || 'exa-free',
        searchChannels: pendingCfg.searchChannels || ['exa-free'],
        exaKey: $('#s-exa').value.trim(),
        anysearchKey: $('#s-anykey').value.trim(),
        selectedEngines: pendingCfg.selectedEngines || ['baidu'],
        customEngines: pendingCfg.customEngines || [],
        extMgr: extMgrCfg().extMgr,
        useStream: $('#s-stream').classList.contains('on'),
        enableWebSearch: $('#s-websearch').classList.contains('on'),
        autoCompact: $('#s-compact').classList.contains('on'),
        ctxBudget: parseTkInput($('#s-budget').value),
        compactAt: parseTkInput($('#s-compactat').value),
        compactKeepPct: keepIn,
        cremator: $('#s-cremator').classList.contains('on'),
        toolToggles: pendingCfg.toolToggles || {},
        theme: pendingCfg.theme || 'teyvat'
      };
      // 以压缩阈值为准规范化硬预算，并回写真实生效值，避免下次打开设置看到被钳位的旧预算
      var cp = ctxParams(cfg);
      cfg.ctxBudget = cp.budget;
      cfg.compactAt = cp.compactAt;
      if (!cfg.models.length) cfg.models = [cfg.model];
      if (cfg.models.indexOf(cfg.model) === -1) cfg.models.unshift(cfg.model);
      saveConfig(cfg);
      applyTheme();
      closeSettings(); refreshControls(); toastMsg('设置已保存');
    }

    $('#s-themes').addEventListener('click', function (e) {
      var dot = e.target.closest('[data-theme]');
      if (!dot) return;
      pendingCfg.theme = dot.getAttribute('data-theme');
      Array.prototype.forEach.call($('#s-themes').children, function (c) { c.classList.remove('active'); });
      dot.classList.add('active');
      var cfg = getConfig(); cfg.theme = pendingCfg.theme; saveConfig(cfg); applyTheme();
    });
    $('#s-addmodel').addEventListener('click', function () {
      var v = $('#s-newmodel').value.trim();
      if (!v) return;
      if (!pendingCfg.models) pendingCfg.models = [];
      if (pendingCfg.models.indexOf(v) === -1) pendingCfg.models.push(v);
      $('#s-newmodel').value = '';
      renderModelChips(pendingCfg.models);
    });
    $('#s-models').addEventListener('click', function (e) {
      var rm = e.target.getAttribute('data-rm');
      if (rm != null) { pendingCfg.models.splice(+rm, 1); renderModelChips(pendingCfg.models); }
    });
    $('#s-fetchmodels').addEventListener('click', function () {
      var base = $('#s-base').value.trim(), key = $('#s-key').value.trim();
      if (!base || !key) { toastMsg('请先填写 baseURL 与 API Key'); return; }
      toastMsg('正在拉取模型…');
      httpRequest({ method: 'GET', url: normalizeBase(base) + '/models', headers: { 'Authorization': 'Bearer ' + key } })
        .then(function (r) {
          var d = JSON.parse(r.text);
          var ids = (d.data || []).map(function (m) { return m.id; }).filter(Boolean);
          if (!ids.length) throw new Error('未返回模型');
          pendingCfg.models = ids; renderModelChips(ids); $('#s-model').value = ids[0];
          toastMsg('拉取到 ' + ids.length + ' 个模型');
        }).catch(function (e) { toastMsg('拉取失败：' + e.message); });
    });
    $('#s-inject').addEventListener('click', function () {
      this.classList.toggle('on');
      $('#aa-autoread').className = 'aa-toggle' + (this.classList.contains('on') ? ' on' : '');
    });
    // 底部「读网页」快捷开关：与设置页双向同步，点击立即生效并持久化
    $('#aa-autoread').addEventListener('click', function () {
      this.classList.toggle('on');
      var on = this.classList.contains('on');
      $('#s-inject').className = 'aa-switch' + (on ? ' on' : '');
      var cfg = getConfig(); cfg.injectPage = on; saveConfig(cfg);
      toastMsg(on ? '已开启自动注入网页内容' : '已关闭自动注入网页内容');
    });
    $('#s-stream').addEventListener('click', function () { this.classList.toggle('on'); });
    $('#s-websearch').addEventListener('click', function () { this.classList.toggle('on'); });
    $('#s-compact').addEventListener('click', function () { this.classList.toggle('on'); });
    $('#s-cremator').addEventListener('click', function () { this.classList.toggle('on'); });
    // 设置→工具：逐项开关（立即写入 pendingCfg，保存时落盘）
    $('#s-tools').addEventListener('click', function (e) {
      var sw = e.target.closest('.aa-switch');
      if (!sw) return;
      sw.classList.toggle('on');
      var k = sw.getAttribute('data-tool');
      if (!pendingCfg.toolToggles) pendingCfg.toolToggles = {};
      pendingCfg.toolToggles[k] = sw.classList.contains('on');
    });
    // 设置分板块标签切换（含嵌入的拓展标签页）
    $('#s-tabs').addEventListener('click', function (e) {
      var tab = e.target.closest('[data-tab]');
      if (!tab) return;
      var key = tab.getAttribute('data-tab');
      var embeds0 = setmask.querySelectorAll('.aa-ext-embed');
      for (var ei = 0; ei < embeds0.length; ei++) embeds0[ei].classList.remove('open');
      Array.prototype.forEach.call(this.children, function (c) { c.classList.toggle('active', c === tab); });
      Array.prototype.forEach.call(setmask.querySelectorAll('.aa-tabpane'), function (p) {
        var active = p.getAttribute('data-pane') === key;
        p.classList.toggle('active', active);
        if (active) {
          var er = p.querySelector('.aa-ext-embed');
          if (er) er.classList.add('open');
        }
      });
    });
    // 搜索渠道：多选 + 优先级调整
    $('#s-channels').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) {
        var up = b.getAttribute('data-chup'), down = b.getAttribute('data-chdown');
        if (up) moveInList(pendingCfg.searchChannels, up, -1);
        else if (down) moveInList(pendingCfg.searchChannels, down, 1);
        updateSearchChannelUI();
        return;
      }
      var row = e.target.closest('[data-ch]');
      if (!row) return;
      var id = row.getAttribute('data-ch');
      if (!pendingCfg.searchChannels) pendingCfg.searchChannels = [];
      var idx = pendingCfg.searchChannels.indexOf(id);
      if (idx === -1) pendingCfg.searchChannels.push(id); else pendingCfg.searchChannels.splice(idx, 1);
      updateSearchChannelUI();
    });
    // 搜索引擎：多选 + 优先级调整 + 自定义删除
    $('#s-engines').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) {
        var up = b.getAttribute('data-eup'), down = b.getAttribute('data-edown'), rm = b.getAttribute('data-erm');
        if (up) moveInList(pendingCfg.selectedEngines, up, -1);
        else if (down) moveInList(pendingCfg.selectedEngines, down, 1);
        else if (rm) {
          pendingCfg.customEngines = (pendingCfg.customEngines || []).filter(function (c) { return c.id !== rm; });
          pendingCfg.selectedEngines = (pendingCfg.selectedEngines || []).filter(function (id) { return id !== rm; });
        }
        updateSearchChannelUI();
        return;
      }
      var row = e.target.closest('[data-eng]');
      if (!row) return;
      var id = row.getAttribute('data-eng');
      if (!pendingCfg.selectedEngines) pendingCfg.selectedEngines = [];
      var idx = pendingCfg.selectedEngines.indexOf(id);
      if (idx === -1) pendingCfg.selectedEngines.push(id); else pendingCfg.selectedEngines.splice(idx, 1);
      renderEngineRows();
    });
    $('#s-ce-add').addEventListener('click', function () {
      var name = $('#s-ce-name').value.trim(), url = $('#s-ce-url').value.trim();
      if (!name || !url || !/^https?:\/\//i.test(url)) { toastMsg('请填写引擎名称与以 http(s):// 开头的地址'); return; }
      if (!pendingCfg.customEngines) pendingCfg.customEngines = [];
      if (!pendingCfg.selectedEngines) pendingCfg.selectedEngines = [];
      var id = 'ce_' + Date.now().toString(36);
      pendingCfg.customEngines.push({ id: id, name: name, url: url });
      pendingCfg.selectedEngines.push(id);
      $('#s-ce-name').value = ''; $('#s-ce-url').value = '';
      renderEngineRows();
      toastMsg('已添加自定义搜索引擎：' + name);
    });
    // 拓展管理：位置切换、顺序调整、清空数据（二次确认）
    $('#s-extmgr').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act]');
      if (!b || b.disabled) return;
      var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
      var cfg = extMgrCfg(), em = cfg.extMgr, exts = sortedExts();
      var idx = -1;
      for (var i = 0; i < exts.length; i++) if (exts[i].id === id) idx = i;
      if (idx < 0) return;
      if (act === 'pos') {
        em.placement[id] = em.placement[id] === 'tab' ? 'head' : 'tab';
      } else if (act === 'up' || act === 'down') {
        var ni = idx + (act === 'up' ? -1 : 1);
        if (ni < 0 || ni >= exts.length) return;
        var order = exts.map(function (x) { return x.id; });
        var tmp = order[idx]; order[idx] = order[ni]; order[ni] = tmp;
        em.order = order;
      } else if (act === 'clear') {
        if (_clearArm !== id) {
          _clearArm = id;
          b.textContent = '确认清空'; b.classList.add('on');
          setTimeout(function () { _clearArm = null; renderExtMgr(); }, 3000);
          return;
        }
        _clearArm = null;
        var keys = exts[idx].dataKeys || [];
        for (var k = 0; k < keys.length; k++) {
          try { if (typeof GM_deleteValue === 'function') GM_deleteValue(keys[k]); } catch (e1) {}
          try { if (typeof GM_getValue === 'function' && GM_getValue(keys[k], null) !== null && typeof GM_setValue === 'function') GM_setValue(keys[k], null); } catch (e2) {}
          try { W.localStorage.removeItem(keys[k]); } catch (e3) {}
        }
        toastMsg('已清空「' + exts[idx].name + '」数据，刷新页面后生效');
        return;
      }
      saveConfig(cfg);
      applyExtLayout();
      renderExtMgr();
    });
    // 附属脚本注入按钮后自动应用拓展布局
    _headIds = headIds();
    try {
      new MutationObserver(function () {
        var ids = headIds();
        if (ids === _headIds) return;
        _headIds = ids;
        applyExtLayout();
        if (setmask.classList.contains('open')) renderExtMgr();
      }).observe($('#aa-head'), { childList: true });
    } catch (e) {}
    $('#s-resetpos').addEventListener('click', function () { resetPos(); toastMsg('悬浮球位置已重置'); });

    /* ============ 其余事件 ============ */
    $('#aa-close').addEventListener('click', closePanel);
    $('#aa-menu').addEventListener('click', function () { drawer.classList.add('open'); renderConvList(); });
    $('#aa-mask').addEventListener('click', function () { drawer.classList.remove('open'); });
    $('#aa-setting').addEventListener('click', openSettings);
    $('#s-x').addEventListener('click', saveSettings); // 右上角叉：保存并关闭
    sendBtn.addEventListener('click', function () {
      // 生成中点发送按钮 = 停止输出；空闲时 = 发送
      if (W.AIAssistant._typing) stopGenerate(); else doSend();
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
    thinkBtn.addEventListener('click', function () { var cfg = getConfig(); cfg.thinking = !cfg.thinking; saveConfig(cfg); refreshControls(); });
    modelBtn.addEventListener('click', toggleModelMenu);
    modelMenu.addEventListener('click', function (e) {
      var opt = e.target.closest('[data-model]');
      if (!opt) return;
      e.stopPropagation();
      var cfg = getConfig();
      cfg.model = opt.getAttribute('data-model');
      saveConfig(cfg);
      closeModelMenu();
      refreshControls();
      toastMsg('已切换模型：' + prettyModelName(cfg.model));
    });
    document.addEventListener('click', function (e) {
      if (!modelBox.contains(e.target)) closeModelMenu();
      if (!plusBox.contains(e.target)) plusBox.classList.remove('open');
      closeAllDropdowns();
    });
    $('#aa-newtop').addEventListener('click', function () {
      var cur = currentConv();
      if (cur && cur.messages && cur.messages.length) {
        var c = newConversation();
        conversations.unshift(c); currentId = c.id; persist();
        renderMessages(); renderConvList(); drawer.classList.remove('open');
        toastMsg('已创建新对话');
      } else toastMsg('当前已是空对话');
    });
    convlist.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation();
        var id = del.getAttribute('data-del');
        conversations = conversations.filter(function (c) { return c.id !== id; });
        if (!conversations.length) conversations = [newConversation()];
        if (currentId === id) currentId = conversations[0].id;
        persist(); renderConvList(); renderMessages(); return;
      }
      var item = e.target.closest('.aa-conv');
      if (item) { currentId = item.getAttribute('data-id'); persist(); renderMessages(); renderConvList(); drawer.classList.remove('open'); }
    });

    /* ============ 对外接口 ============ */
    W.AIAssistant = {
      open: openPanel, close: closePanel, openSettings: openSettings,
      registerTool: registerTool, unregisterTool: unregisterTool,
      execTool: executeTool,
      captureScreenshot: captureLongScreenshot,
      toast: toastMsg,
      send: function (t) { input.value = t; doSend(); },
      getState: function () { return { conversations: conversations, currentId: currentId, config: getConfig() }; },
      seedDemo: function () { seedDemo(); },
      resume: tryResume,
      _typing: false
    };
    // 通知附属脚本：主脚本 UI 与注册接口就绪（加载顺序无关的握手）
    try { W.dispatchEvent(new CustomEvent('aa:ready', { detail: { api: W.AIAssistant } })); } catch (e) {}
    // 页面加载后自动检测续接标记（AI 跳转 / 点击换页场景）
    tryResume();
  }

  /* ============ 演示数据（仅预览） ============ */
  function seedDemo() {
    Store.set('pos', '');
    Store.set('resume', null);
    saveConfig({
      preset: 'deepseek', baseURL: 'https://api.deepseek.com', apiKey: 'sk-demo••••••••••••',
      model: 'deepseek-reasoner', models: ['deepseek-reasoner', 'deepseek-chat', 'qwen-plus'],
      thinking: true, thinkDepth: 'high', injectPage: false, searchProvider: 'exa-free', exaKey: '', useStream: true, theme: 'teyvat', autoCompact: true, cremator: false
    });
    conversations = [
      { id: 'demo1', title: '网页总结 + 公式', createdAt: Date.now() - 3600000, updatedAt: Date.now() - 3500000, messages: [
        { role: 'user', content: '总结这个网页，并用公式说明它的核心算法复杂度 $O(n\\log n)$' },
        { role: 'assistant', think: true, thinking: false, thinkDepth: 'high',
          reasoning: '用户想让我总结网页内容并解释算法复杂度。我需要先调用 read_page 工具读取当前页面正文，提取关键点（Via 安装脚本、GM_setValue 持久化、工具注入），然后用 LaTeX 写出复杂度递推式。',
          tools: [ { name: 'read_page', content: JSON.stringify({ success: true, title: '2026 移动端浏览器脚本开发指南', url: 'https://example.com/guide', content: '本文介绍了在移动端 Via 浏览器中使用用户脚本的方法……', truncated: false }, null, 2) } ],
          content: '已读取当前网页，核心内容如下：\n\n### 一、Via 中运行脚本\n移动端 Via 浏览器可加载油猴脚本实现页面增强。\n\n### 二、关键能力\n- 使用 `GM_setValue` 做**跨页面持久化**\n- 工具注入：读网页、点击、跳转、搜索\n\n排序算法的复杂度为 $O(n\\log n)$，其递推式：\n\n$$T(n) = 2T(n/2) + O(n)$$\n\n需要我展开讲解吗？' }
      ] },
      { id: 'demo2', title: 'Exa 免费搜索', createdAt: Date.now() - 7200000, updatedAt: Date.now() - 7100000, messages: [
        { role: 'user', content: '用 Exa 免费搜索油猴脚本教程' },
        { role: 'assistant', think: true, thinking: true, thinkDepth: 'medium',
          reasoning: '用户要找油猴脚本教程，我应该调用联网搜索工具。当前配置为 Exa 免费无密钥模式，先搜索「油猴脚本 教程」，再整理出最相关的结果。',
          tools: [ { name: 'web_search', content: JSON.stringify({ success: true, provider: 'Exa（免费无密钥）', results: 'Title: via浏览器怎么装油猴\nURL: https://www.bilibili.com/read/cv15087166/\nHighlights: 介绍 Via 安装油猴脚本的方法…' }, null, 2) } ],
          content: '正在搜索并整理结果…' }
      ] },
      { id: 'demo4', title: '跨页续接 · 跳转后继续', createdAt: Date.now() - 1800000, updatedAt: Date.now() - 1700000, messages: [
        { role: 'user', content: '打开 Via 教程的下一页，然后总结新页面讲了什么' },
        { role: 'assistant', think: true, thinking: false, thinkDepth: 'high',
          reasoning: '用户希望我跳转到下一页并继续总结。我先调用 navigate 工具打开新页面；工具执行后页面会刷新，我已持久化标记悬浮球展开状态与会话上下文，新页面会自动恢复并让我接着回答。到达新页面后我读取了正文，整理出下面的要点。',
          tools: [ { name: 'navigate', content: JSON.stringify({ success: true, url: 'https://example.com/guide?page=2', resumed: true }, null, 2) } ],
          content: '### 新页面要点\n- 介绍 Via 的多标签与脚本管理\n- 演示 `GM_setValue` 在换页后的状态恢复' }
      ] },
      { id: 'demo5', title: '上下文管理 · 压缩与焚化', createdAt: Date.now() - 900000, updatedAt: Date.now() - 800000, crematorium: [
        { recallId: 'mem-d7f2a1', name: 'web_search', content: '{"success":false,"error":"无结果"}', ts: Date.now() - 600000 },
        { recallId: 'mem-3e9b04', name: 'read_page', content: '{"success":true,"title":"早期重复读取","content":"…"}', ts: Date.now() - 500000 }
      ], messages: [
        { role: 'summary', text: '【压缩摘要】用户要求调研某主题并输出报告。此前已完成：搜索（一次无结果已焚化）、读取 3 个页面（其中 1 个重复读取已焚化），关键信息已提取完毕。待办：输出最终报告。', ts: Date.now() - 400000, count: 14 },
        { role: 'user', content: '基于刚才的调研继续，输出最终结论' },
        { role: 'assistant', think: true, thinking: false, thinkDepth: 'high',
          reasoning: '旧消息已压缩成摘要卡，无用的工具结果（重复读取、失败搜索）被记忆焚化工烧掉并留下墓碑，需要时可用 necromancy 凭召回 ID 取回。现在基于摘要与剩余记忆直接输出结论。',
          tools: [
            { name: 'read_page', content: JSON.stringify({ success: true, title: '核心资料页', content: '本页保留的关键内容：结论所需的三组数据与来源链接。' }, null, 2) },
            { name: 'web_search', content: JSON.stringify({ tombstone: true, recallId: 'mem-d7f2a1', tool: 'web_search', reason: '失败结果（负面事实已留档）', chars: 34 } ) },
            { name: 'read_page', content: JSON.stringify({ tombstone: true, recallId: 'mem-3e9b04', tool: 'read_page', reason: '与此前结果完全重复', chars: 12080 } ) }
          ],
          content: '### 最终结论\n调研完成。**上下文管理已生效**：\n- 旧消息压缩为上方摘要卡，token 占用大幅下降\n- 无用工具结果已焚化，墓碑可凭召回 ID 还原\n- 保留的核心记忆见下方工具卡片' }
      ] },
      { id: 'demo3', title: '新对话', createdAt: Date.now() - 86400000, updatedAt: Date.now() - 86400000, messages: [] }
    ];
    currentId = 'demo1';
    persist();
  }

  /* ============ 初始化 ============ */
  injectStyle();
  buildUI();
  applyTheme();
})();
