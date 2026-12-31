/* 天机 · 注册门禁（第三十一节立墙，第三十二节链接式，第三十三节改验证码式）
 * 定版规格（用户拍板）：打开必须注册、注册必须凭邀请码、注册后盘存进本人账号。
 * 本模块是站点入口的唯一闸门，独立成文件，不改 app.js / auth.js / invite.js：
 *
 *   登录走「验证码式」（2026-12-31 用户定版：发验证码、页面输码进站，
 *   不再点邮件链接来回跳；邮件模板经自定义 SMTP 改成验证码样式）：
 *     填邮箱＋邀请码 → 先调 check_invite_code 验码，无码/错码在发码前
 *     就拦下 → 验过把码暂存本机（tianji_reg_pending）→ signInWithOtp 发
 *     6 位验证码 → 页面输码 verifyOtp，会话当场确立 → 随即用暂存的码调
 *     claim_invite 完成认领（用户码记 invites、种子码扣名额，都写
 *     user_access 准入）→ 摘锁进主流程。认领只在会话确立之后发生，
 *     不再有链接式时代「会话未稳先认领被拒」的竞态。
 *   已注册过的老用户：邀请码留空，只填邮箱发码，输码后查到准入直接进。
 *   已登录但没准入（比如在别的设备上登过）：停在邀请码步，填码直接认领。
 *
 *   状态机（body.gate-on = 已上锁；主流程 section 全部被 CSS 藏起）：
 *   - 后端起不来（config 空/客户端失败） → 「注册通道准备中」占位＋产品
 *     介绍，不白屏、不露主流程；
 *   - 未登录 → 注册/登录门（邮箱＋邀请码）；发过码未输 → 验证码页
 *     （刷新页面也回验证码页，暂存还在）；
 *   - 已登录未准入 → 邀请码步；已准入 → 摘锁，主流程全开（存盘/历史/
 *     打分/邀请走 auth.js 与 invite.js 的账号口径）；退出登录 → 重新上锁。
 *
 *   准入认定：user_access 有我的行，或 invites 里有我作被邀人的行
 *   （任一成立即算已注册；两张表都只按 RLS 本人可读查，查不到/表未建
 *   按无准入处理）。带 ?inv= 落地时 invite.js 已把码存进本机
 *   （tianji_invited_by），注册表单与邀请码步都自动预填。
 *
 * 本文件在 <body> 后第一行加载：顶层先给 body 上锁防主流程闪现，
 * 主逻辑等 DOMContentLoaded（此时 config.js 与 supabase 客户端已就绪）。
 */
(function () {
  'use strict';
  if (document.body) document.body.classList.add('gate-on');

  function init() {
    var $ = function (id) { return document.getElementById(id); };
    var sec = $('gate-sec');
    if (!sec) return;
    if (window.TIANJI_LOCAL_MODE) {
      // 本地保存模式（2026-12-31 定版）：没有门禁，摘锁进站，永不上锁。
      document.body.classList.remove('gate-on');
      sec.hidden = true;
      return;
    }
    var sb = window.tianjiSb ? window.tianjiSb() : null;
    if (!sb) { // config.js 还是旧版缓存时兜底：按老办法自建（不整站瘫痪）
      var cfg = window.TIANJI_BACKEND || {};
      if (cfg.url && cfg.anonKey && window.supabase) {
        try { sb = window.supabase.createClient(cfg.url, cfg.anonKey); } catch (e) { sb = null; }
      }
    }
    var PENDING_KEY = 'tianji_reg_pending';
    var mode = 'checking'; // soon | auth | code | invite | checking | open
    var session = null;
    var claimBusy = false;

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 存不了不挡流程 */ } }
    function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* 同上 */ } }
    function loadPending() {
      try {
        var p = JSON.parse(lsGet(PENDING_KEY) || 'null');
        if (p && p.email && p.at && (Date.now() - p.at) < 60 * 60 * 1000) return p;
      } catch (e) { /* 坏数据当没有 */ }
      return null;
    }
    function capturedCode() { return (lsGet('tianji_invited_by') || '').trim().toUpperCase(); }

    function show(id) {
      ['gate-soon', 'gate-auth', 'gate-code', 'gate-invite', 'gate-checking'].forEach(function (x) {
        var el = $(x);
        if (el) el.hidden = (x !== id);
      });
    }
    function msg(text, ok) {
      var el = $('gate-msg');
      if (!el) return;
      el.hidden = !text;
      el.textContent = text || '';
      el.className = 'gate-msg' + (text ? (ok ? ' ok' : ' err') : '');
    }
    function lock(m, panel) {
      mode = m;
      document.body.classList.add('gate-on');
      sec.hidden = false;
      show(panel);
    }
    function unlock() {
      mode = 'open';
      document.body.classList.remove('gate-on');
      sec.hidden = true;
      msg('');
    }
    function toAuth() {
      var pre = capturedCode();
      var inp = $('gate-reg-code');
      if (inp && pre && !inp.value) inp.value = pre;
      lock('auth', 'gate-auth');
    }
    function toCode(email) {
      var el = $('gate-sent-to');
      if (el && email) el.textContent = email;
      lock('code', 'gate-code');
      var inp = $('gate-code-inp');
      if (inp) { inp.value = ''; setTimeout(function () { inp.focus(); }, 50); }
    }
    function toInvite(note) {
      var pre = capturedCode();
      var inp = $('gate-inv');
      if (inp && pre && !inp.value) inp.value = pre;
      lock('invite', 'gate-invite');
      if (note) msg(note);
    }

    /* ---------- 准入与认领 ---------- */
    function checkAccess() {
      if (!sb || !session) return Promise.resolve(false);
      var byAccess = sb.from('user_access').select('user_id').maybeSingle()
        .then(function (r) { return !!(r && r.data); })
        .catch(function () { return false; });
      var byInvite = sb.from('invites').select('id')
        .eq('invitee_id', session.user.id).limit(1)
        .then(function (r) { return !!(r && r.data && r.data.length); })
        .catch(function () { return false; });
      return Promise.all([byAccess, byInvite]).then(function (a) { return a[0] || a[1]; });
    }
    // 认领刚写完/会话刚建立时，第一次查准入可能撞上会话传播的空窗，
    // 查不到不等于没准入：刷新会话后重试几次再下结论（2026-12-31 事故根因之一）。
    function checkAccessRetry(left) {
      return checkAccess().then(function (ok) {
        if (ok || left <= 0) return ok;
        return sb.auth.getSession().then(function (r) {
          if (r && r.data && r.data.session) session = r.data.session;
        }).catch(function () { /* 刷新失败也继续重试 */ }).then(function () {
          return new Promise(function (res) { setTimeout(res, 700); });
        }).then(function () { return checkAccessRetry(left - 1); });
      });
    }
    // 验码：'user' / 'seed' / 'bad'；函数还没跑出来（补充脚本未执行）时回 'missing'
    function checkInvite(code) {
      return sb.rpc('check_invite_code', { p_code: code }).then(function (r) {
        if (r.error) return 'missing';
        return r.data || 'bad';
      }).catch(function () { return 'missing'; });
    }
    function afterClaim(res) {
      if (res === 'ok' || res === 'already') {
        lsDel(PENDING_KEY);
        lock('checking', 'gate-checking');
        checkAccessRetry(6).then(function (ok) {
          if (ok) { unlock(); return; }
          toInvite('码认领了，但准入还没落上，刷新一下再试。');
        });
        return;
      }
      if (res === 'self') {
        lsDel(PENDING_KEY);
        checkAccessRetry(3).then(function (ok) {
          if (ok) { unlock(); return; }
          toInvite('这是你自己的邀请码，不能给自己用。换一个别人给你的码。');
        });
        return;
      }
      lsDel(PENDING_KEY);
      if (res === 'used_up') { toInvite('这个种子码的名额已经用完了，换一个码。'); return; }
      if (res === 'anon') { toInvite('登录状态还没稳住，稍等一下再点一次。'); return; }
      toInvite('邀请码不对，或者已经用完/停用了。核对一下再试。');
    }
    function claimPending(p) {
      if (claimBusy || !session) return;
      claimBusy = true;
      lock('checking', 'gate-checking');
      sb.rpc('claim_invite', { p_code: p.code }).then(function (r) {
        claimBusy = false;
        if (r.error) { toInvite('认领时网络出了问题，填码再试一次。'); return; }
        afterClaim(r.data);
      }).catch(function () {
        claimBusy = false;
        toInvite('认领时网络出了问题，填码再试一次。');
      });
    }
    function applySession(s) {
      session = s;
      if (!sb) { lock('soon', 'gate-soon'); return; }
      if (!s) {
        var p = loadPending();
        if (p) toCode(p.email); else toAuth();
        return;
      }
      var pend = loadPending();
      if (pend && pend.code) { claimPending(pend); return; }
      lock('checking', 'gate-checking');
      checkAccessRetry(4).then(function (ok) {
        if (ok) unlock(); else toInvite();
      });
    }

    /* ---------- 未配置/起不来：占位页 ---------- */
    if (!sb) { lock('soon', 'gate-soon'); wireGateApi(); return; }

    /* ---------- 注册/登录第一步：验邀请码 → 发验证码 ---------- */
    function sendOtp(email, code, kind, btn) {
      if (code) {
        lsSet(PENDING_KEY, JSON.stringify({ email: email, code: code, kind: kind || '', at: Date.now() }));
      } else {
        lsSet(PENDING_KEY, JSON.stringify({ email: email, code: '', kind: '', at: Date.now() }));
      }
      msg('正在发验证码……');
      sb.auth.signInWithOtp({
        email: email,
        options: { shouldCreateUser: true }
      }).then(function (r) {
        if (btn) btn.disabled = false;
        if (r.error) { msg('验证码没发出去：' + r.error.message); return; }
        msg('');
        toCode(email);
      });
    }
    $('gate-send').addEventListener('click', function () {
      var email = $('gate-email').value.trim();
      var code = $('gate-reg-code').value.trim().toUpperCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg('先把邮箱填对。'); return; }
      var btn = $('gate-send'); btn.disabled = true;
      if (!code) { sendOtp(email, '', '', btn); return; } // 老用户只登录：不验码，输码后查准入
      msg('正在验邀请码……');
      checkInvite(code).then(function (kind) {
        if (kind === 'bad') {
          btn.disabled = false;
          msg('邀请码不对，或者已经用完/停用了。核对一下再试——没验过码，验证码不会发。');
          return;
        }
        if (kind === 'missing') {
          btn.disabled = false;
          msg('邀请码校验还没开通（后台补充脚本待执行），暂时注册不了。');
          return;
        }
        sendOtp(email, code, kind, btn);
      });
    });

    /* ---------- 第二步：输码进站 → 会话确立 → 认领/查准入 ---------- */
    $('gate-verify').addEventListener('click', function () {
      var p = loadPending();
      if (!p) { toAuth(); msg('先填邮箱发验证码。'); return; }
      var token = $('gate-code-inp').value.trim();
      if (!/^\d{6}$/.test(token)) { msg('验证码是 6 位数字，去邮箱里看。'); return; }
      var btn = $('gate-verify'); btn.disabled = true; msg('正在登录……');
      // 新注册走的是「确认注册」码（signup 型），老用户登录走的是
      // 「登录」码（email 型）：按 pending 的 kind 先试对型，报错再换
      // 另一型重试一次（错型校验不消耗验证码），两型都不过才报失败。
      var types = p.kind ? ['signup', 'email'] : ['email', 'signup'];
      (function attempt(i) {
        sb.auth.verifyOtp({ email: p.email, token: token, type: types[i] }).then(function (r) {
          if (r.error && i + 1 < types.length) { attempt(i + 1); return; }
          btn.disabled = false;
          if (r.error) { msg('没登上：' + r.error.message + '。核对验证码再试，过期了就重新发送。'); return; }
          msg('');
          // 会话已确立：onAuthStateChange 也会走同一条 applySession，
          // claimBusy 挡重复认领，这里直接推进一次保证即时。
          applySession(r.data.session || session);
        });
      })(0);
    });
    $('gate-resend').addEventListener('click', function () { msg(''); toAuth(); });
    $('gate-resend-code').addEventListener('click', function () {
      var p = loadPending();
      if (!p) { toAuth(); return; }
      sendOtp(p.email, p.code, p.kind, null);
    });

    /* ---------- 已登录未准入：填码直接认领 ---------- */
    $('gate-redeem').addEventListener('click', function () {
      var code = $('gate-inv').value.trim().toUpperCase();
      if (!code) { msg('先填邀请码。没有码，找已经注册的朋友要一个。'); return; }
      var btn = $('gate-redeem'); btn.disabled = true; msg('正在验码……');
      checkInvite(code).then(function (kind) {
        if (kind === 'bad') {
          btn.disabled = false;
          msg('邀请码不对，或者已经用完/停用了。核对一下再试。');
          return;
        }
        if (kind === 'missing') {
          btn.disabled = false;
          msg('邀请码校验还没开通（后台补充脚本待执行），暂时注册不了。');
          return;
        }
        lsSet(PENDING_KEY, JSON.stringify({
          email: session ? (session.user.email || '') : '',
          code: code, kind: kind, at: Date.now()
        }));
        btn.disabled = false;
        msg('');
        claimPending(loadPending());
      });
    });

    /* ---------- 会话 ---------- */
    sb.auth.getSession().then(function (r) { applySession(r.data.session); },
      function () { lock('auth', 'gate-auth'); msg('后端暂时连不上，刷新一下再试。'); });
    sb.auth.onAuthStateChange(function (_ev, s) { applySession(s); });

    function wireGateApi() {
      window.TianjiGate = {
        mode: function () { return mode; },
        locked: function () { return mode !== 'open'; }
      };
    }
    wireGateApi();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
