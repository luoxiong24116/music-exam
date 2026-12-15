/* =============================================================================
   分享凭证自愈（必须最先加载）

   平台对已发布应用要求 URL 带 sharecode：凭证缺失或过期时，js 静态资源与
   /.cloud/ 云接口都会返回 403 HTML，页面不会报错、只会静默显示空名单，
   看起来就像「学生都没有了」。本脚本做两件事：
     1) 地址没带 sharecode 时自动补齐并重载，让平台重新下发凭证 cookie；
     2) 云接口返回 401/403/HTML 时自动重建凭证并重载一次（30 秒内不重复）。
   源码随网页走，因此凭证写在这里，不需要用户记住长参数，也不依赖账号。
   ========================================================================== */
(function () {
  var SC = 'YMYVR7BGKZ';
  var KEY = '_mzzk_reauth_at';

  /* 只在 http(s) 下生效：本地 file:// 打开、或自动化测试环境不应被强行改写地址 */
  var PROTO = (typeof location !== 'undefined' && location.protocol) || '';
  if (PROTO !== 'http:' && PROTO !== 'https:') return;

  function urlWithCode(force) {
    try {
      var u = new URL(location.href);
      if (!force && u.searchParams.get('sharecode')) return null;
      u.searchParams.set('sharecode', SC);
      return (u.toString() === location.href) ? null : u.toString();
    } catch (e) { return null; }
  }

  function reauth() {
    try {
      var last = Number(sessionStorage.getItem(KEY) || 0);
      if (Date.now() - last < 30000) return;   /* 30 秒内最多一次，防止循环 */
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch (e) { return; }
    var url = urlWithCode(true);
    if (url) location.replace(url); else location.reload();
  }

  /* 供页面上的「重新连接」按钮调用 */
  window.wbReconnect = function () {
    try { sessionStorage.removeItem(KEY); } catch (e) {}
    var url = urlWithCode(true);
    if (url) location.href = url; else location.reload();
  };

  /* 1) 缺参数：立即补齐 */
  var fixed = urlWithCode(false);
  if (fixed) { location.replace(fixed); return; }

  /* 2) 云接口被拒：自动重建凭证 */
  var raw = window.fetch;
  if (typeof raw !== 'function') return;
  window.fetch = function (input, init) {
    var url = (typeof input === 'string') ? input : ((input && input.url) || '');
    var p = raw.apply(this, arguments);
    if (url.indexOf('/.cloud/') < 0) return p;
    return p.then(function (resp) {
      var ct = (resp.headers && resp.headers.get && resp.headers.get('content-type')) || '';
      if (resp.status === 401 || resp.status === 403 || ct.indexOf('text/html') >= 0) reauth();
      return resp;
    });
  };
})();
