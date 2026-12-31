/* 天机 · 邀请（第二十九节）
 * 独立模块，不改 app.js / auth.js：自己按 config.js 建 Supabase 客户端（与 auth.js
 * 共用同一份本地会话存储），后端未配置时整套降级为本机模式，不报错。
 * 口径（定版）：
 *   免费期只拉人攒量，不挂任何奖励；页面上奖励只有一行占位「奖励即将上线」。
 *   邀请码 = 随机串（8 位，去易混字符），不含任何个人信息；本机生成一份，
 *   登录后与 profiles.invite_code 对齐（服务端有码听服务端的，没有就把本机码写上去）。
 *   落地捕获：带 ?inv= 打开站点 → 码先存本机（tianji_invited_by，先到为准不覆盖）；
 *   自己点自己的链接不算（捕获与认领两道都拦）。首次排盘或登录时认领：
 *   登录了走服务端 claim_invite 函数记到本人名下（同一人只记一次，函数＋唯一约束兜底）；
 *   没登录先留在本机，登录后自动补认领。
 *   已邀人数：登录时以服务端 invites 计数为准；其余时候显示本机记着的数并注明本机口径。
 * 入口：首页入口排下方一条邀请条＋账号条「我的邀请」按钮，都进独立的邀请页面；
 * 报告卡末尾一行小字分享（复制链接），不弹窗。
 */
(function () {
  'use strict';
  // 本地保存模式（2026-12-31 定版）：无注册无账号，邀请整套不启用。
  if (window.TIANJI_LOCAL_MODE) return;
  var cfg = window.TIANJI_BACKEND || {};
  var sb = window.tianjiSb ? window.tianjiSb() : null;
  if (!sb && cfg.url && cfg.anonKey && window.supabase) {
    try { sb = window.supabase.createClient(cfg.url, cfg.anonKey); } catch (e) { sb = null; }
  }
  var $ = function (id) { return document.getElementById(id); };
  var CODE_KEY = 'tianji_invite_code';        // 我的邀请码（本机生成/与服务端对齐后）
  var PENDING_KEY = 'tianji_invited_by';      // 捕获到的邀请码（待认领）
  var CLAIMED_KEY = 'tianji_invite_claimed';  // 已在服务端了结的码
  var LOCAL_CLAIM_KEY = 'tianji_invite_claimed_local'; // 未配置后端时本机先记下的认领
  var COUNT_KEY = 'tianji_invite_count';      // 本机记着的已邀人数（服务端计数缓存）
  var session = null;
  var claimBusy = false;

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 存不了不挡功能 */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* 同上 */ } }

  /* ---------- 我的邀请码 ---------- */
  var ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 去掉 I/L/O/0/1，防看错
  function genCode() {
    var s = '';
    for (var i = 0; i < 8; i++) s += ALPHABET.charAt(Math.floor(Math.random() * ALPHABET.length));
    return s;
  }
  var myCode = lsGet(CODE_KEY) || '';
  if (!/^[A-Z0-9]{8}$/.test(myCode)) { myCode = genCode(); lsSet(CODE_KEY, myCode); }
  function setMyCode(code) {
    if (!code || code === myCode) return;
    myCode = code; lsSet(CODE_KEY, code); renderInvite();
  }
  function inviteLink() {
    return location.origin + location.pathname + '?inv=' + myCode;
  }

  /* ---------- 落地捕获：?inv= 先存本机，先到为准；自己的码不收 ---------- */
  (function capture() {
    var inv = null;
    try { inv = new URLSearchParams(location.search).get('inv'); } catch (e) { inv = null; }
    if (inv) {
      inv = inv.trim().toUpperCase();
      if (/^[A-Z0-9]{4,16}$/.test(inv) && inv !== myCode && !lsGet(PENDING_KEY) && !lsGet(CLAIMED_KEY)) {
        lsSet(PENDING_KEY, inv);
      }
      // 地址栏把 inv 参数摘掉，避免刷新/分享时反复捕获
      try {
        var u = new URL(location.href);
        u.searchParams.delete('inv');
        history.replaceState(null, '', u.pathname + u.search + u.hash);
      } catch (e) { /* 摘不掉也不影响功能 */ }
    }
  })();
  function pendingCode() {
    var p = lsGet(PENDING_KEY);
    if (!p || lsGet(CLAIMED_KEY) === p) return '';
    return p;
  }

  /* ---------- 界面注入：首页邀请条 + 独立邀请页面 + 报告分享行 ---------- */
  var strip = document.createElement('div');
  strip.className = 'inv-strip'; strip.id = 'inv-strip';
  strip.innerHTML =
    '<span class="inv-strip-t">邀请朋友</span>' +
    '<span class="inv-strip-s">把天机分享给朋友，朋友来了记在你名下</span>' +
    '<button type="button" class="my-btn" id="inv-open-home">我的邀请</button>';
  var entrySec = document.querySelector('.entry-sec');
  if (entrySec && entrySec.parentNode) entrySec.parentNode.insertBefore(strip, entrySec.nextSibling);

  var page = document.createElement('div');
  page.className = 'inv-page'; page.id = 'inv-page'; page.hidden = true;
  page.setAttribute('role', 'dialog'); page.setAttribute('aria-modal', 'true');
  page.setAttribute('aria-label', '邀请朋友');
  page.innerHTML =
    '<div class="inv-page-in">' +
      '<button type="button" class="auth-x inv-x" id="inv-close" aria-label="关闭">×</button>' +
      '<div class="inv-seal" aria-hidden="true">天机</div>' +
      '<div class="inv-head">' +
        '<div class="inv-head-tx">' +
          '<h3 class="inv-title">邀请朋友</h3>' +
          '<p class="inv-slogan">一人一盘，讲透一生</p>' +
        '</div>' +
        '<img class="inv-portrait" src="assets/comic/xiaoheng-face-bright.webp" ' +
          'alt="星衡" width="72" height="90">' +
      '</div>' +
      '<p class="inv-sub">把你的专属链接发给朋友，朋友点进来排盘，' +
        '就记在你的名下。人来得越多，说明你的盘越多人信。</p>' +
      '<div class="inv-code-lab">我的邀请码</div>' +
      '<div class="inv-code-frame"><div class="inv-code" id="inv-code"></div></div>' +
      '<div class="inv-link-lab">专属邀请链接</div>' +
      '<div class="inv-link" id="inv-link"></div>' +
      '<div class="inv-qr-wrap">' +
        '<div class="inv-qr" id="inv-qr" aria-label="邀请链接二维码"></div>' +
        '<p class="inv-qr-cap">扫码看盘</p>' +
      '</div>' +
      '<button type="button" class="btn-main inv-copy" id="inv-copy">复制邀请链接</button>' +
      '<p class="inv-copied" id="inv-copied" hidden>已复制，去发给朋友吧。</p>' +
      '<div class="inv-count-row"><span class="inv-count-n" id="inv-count">0</span>' +
        '<span class="inv-count-t">已邀人数</span></div>' +
      '<p class="inv-count-note" id="inv-count-note"></p>' +
      '<p class="inv-reward">奖励即将上线</p>' +
    '</div>';
  document.body.appendChild(page);

  var share = document.createElement('div');
  share.className = 'inv-share'; share.id = 'inv-share';
  share.innerHTML =
    '<span>把天机分享给朋友 · 一人一盘，讲透一生</span>' +
    '<button type="button" class="auth-link" id="inv-share-copy">复制我的邀请链接</button>' +
    '<span class="inv-share-msg" id="inv-share-msg" hidden>已复制</span>';
  var reportCard = $('report-card');
  if (reportCard) reportCard.appendChild(share);

  function localCount() {
    var n = parseInt(lsGet(COUNT_KEY) || '0', 10);
    return isNaN(n) || n < 0 ? 0 : n;
  }
  /* 二维码：内容就是本人的专属邀请链接，前端本地生成（vendor/qrcode.js），码变跟着变 */
  function renderQr() {
    var box = $('inv-qr');
    if (!box || typeof window.qrcode !== 'function') return;
    try {
      var qr = window.qrcode(0, 'M');
      qr.addData(inviteLink());
      qr.make();
      box.innerHTML = qr.createSvgTag(4, 0);
    } catch (e) { /* 生成失败不挡页面其余功能 */ }
  }
  function renderInvite() {
    var codeEl = $('inv-code'), linkEl = $('inv-link');
    if (codeEl) codeEl.textContent = myCode;
    if (linkEl) linkEl.textContent = inviteLink();
    renderQr();
    var cnt = $('inv-count'), note = $('inv-count-note');
    if (cnt) cnt.textContent = String(localCount());
    if (note) {
      note.textContent = (sb && session)
        ? '按你的账号记录统计。'
        : (sb ? '本机记录，登录后以账号记录为准。' : '本机记录（本站暂未开通账号统计）。');
    }
  }
  function openInvite() {
    renderInvite();
    page.hidden = false;
    document.body.style.overflow = 'hidden';
    if (sb && session) { syncProfileCode(); refreshCount(); }
  }
  function closeInvite() {
    page.hidden = true;
    document.body.style.overflow = '';
  }
  $('inv-open-home').addEventListener('click', openInvite);
  $('inv-close').addEventListener('click', closeInvite);

  function copyText(text, done) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      done(ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else fallback();
  }
  $('inv-copy').addEventListener('click', function () {
    copyText(inviteLink(), function (ok) {
      var m = $('inv-copied');
      if (m) { m.hidden = false; m.textContent = ok ? '已复制，去发给朋友吧。' : '复制没成，长按链接手动复制。'; }
    });
  });
  $('inv-share-copy').addEventListener('click', function () {
    copyText(inviteLink(), function (ok) {
      var m = $('inv-share-msg');
      if (m) { m.hidden = false; m.textContent = ok ? '已复制' : '复制没成'; }
    });
  });

  /* ---------- 账号条入口：auth.js 注入 #my-bar 后补一颗「我的邀请」 ---------- */
  function hookMyBar() {
    var bar = $('my-bar');
    if (!bar || $('btn-my-invite')) return;
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'my-btn'; btn.id = 'btn-my-invite';
    btn.textContent = '我的邀请';
    btn.addEventListener('click', openInvite);
    var out = $('btn-logout');
    if (out) bar.insertBefore(btn, out); else bar.appendChild(btn);
  }
  if (window.MutationObserver) {
    new MutationObserver(hookMyBar).observe(document.body, { childList: true, subtree: true });
  }
  hookMyBar();

  /* ---------- 服务端对齐：邀请码 + 认领 + 人数 ---------- */
  function syncProfileCode() {
    if (!sb || !session) return;
    sb.from('profiles').select('invite_code').eq('user_id', session.user.id).maybeSingle()
      .then(function (r) {
        if (!r || r.error || !r.data) return; // 还没存过档案：等档案建好后下次登录再对齐
        if (r.data.invite_code) { setMyCode(r.data.invite_code); return; }
        sb.from('profiles').update({ invite_code: myCode }).eq('user_id', session.user.id)
          .then(function (u) {
            if (u.error) { // 极小概率撞码：换一串再写一次
              setMyCode(genCode());
              sb.from('profiles').update({ invite_code: myCode }).eq('user_id', session.user.id);
            }
          });
      });
  }
  function refreshCount() {
    if (!sb || !session) { renderInvite(); return; }
    // 只取 id 一列＋精确计数（RLS 只放行自己的邀请行）；count 读不到时以行数兜底。
    sb.from('invites').select('id', { count: 'exact' })
      .then(function (r) {
        if (r && !r.error) {
          var n = (typeof r.count === 'number') ? r.count
            : (Array.isArray(r.data) ? r.data.length : null);
          if (n !== null) lsSet(COUNT_KEY, String(n));
        }
        renderInvite();
      });
  }
  function resolveClaim(code) {
    lsDel(PENDING_KEY);
    lsSet(CLAIMED_KEY, code);
    lsDel(LOCAL_CLAIM_KEY);
  }
  function claimIfPending() {
    var code = pendingCode();
    if (!code) return;
    if (code === myCode) { resolveClaim(code); return; } // 自邀不计数，本地直接了结
    if (!sb || !session) {
      lsSet(LOCAL_CLAIM_KEY, code); // 没登录/没后端：先记在本机，登录后补认领
      return;
    }
    if (claimBusy) return;
    claimBusy = true;
    sb.rpc('claim_invite', { p_code: code }).then(function (r) {
      claimBusy = false;
      if (r.error) return; // 网络或后端问题：留着下次登录/排盘再试
      resolveClaim(code);   // ok / already / self / bad_code 都是了结，不重复认领
      refreshCount();
    });
  }

  /* ---------- 首次排盘触发认领（与 auth.js 同口径盯 #pillars） ---------- */
  var chartSeen = false;
  function onChart() {
    if (chartSeen) return;
    chartSeen = true;
    claimIfPending();
    if (sb && session) syncProfileCode();
  }
  var pBox = $('pillars');
  if (pBox && window.MutationObserver) {
    new MutationObserver(function () {
      if (pBox.textContent.replace(/\s+/g, '').length >= 8) onChart();
    }).observe(pBox, { childList: true, subtree: true, characterData: true });
  }

  /* ---------- 会话状态 ---------- */
  function onSession(s) {
    session = s;
    if (session) {
      syncProfileCode();
      claimIfPending();
      refreshCount();
    } else {
      renderInvite();
    }
  }
  if (sb) {
    sb.auth.getSession().then(function (r) { onSession(r.data.session); });
    sb.auth.onAuthStateChange(function (_ev, s) { onSession(s); });
  }
  renderInvite();

  /* 给门面与测试留的口子 */
  window.TianjiInvite = {
    open: openInvite,
    close: closeInvite,
    getCode: function () { return myCode; },
    getLink: inviteLink,
    getPending: pendingCode,
    getCount: localCount
  };
})();
