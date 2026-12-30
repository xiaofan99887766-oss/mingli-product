/* 天机 · 注册门禁（第三十一节立墙，第三十二节改链接式）
 * 定版规格（用户拍板）：打开必须注册、注册必须凭邀请码、注册后盘存进本人账号。
 * 本模块是站点入口的唯一闸门，独立成文件，不改 app.js / auth.js / invite.js：
 *
 *   登录走「链接式」（免费计划改不了邮件模板，默认邮件发的是登录链接，
 *   不是 6 位验证码）：
 *     填邮箱＋邀请码 → 先调 check_invite_code 验码，无码/错码在发邮件前
 *     就拦下 → 验过把码暂存本机（tianji_reg_pending）→ signInWithOtp 发
 *     登录邮件 → 用户点邮件里的链接回站，Supabase 客户端自动拾取会话 →
 *     本模块随即用暂存的码调 claim_invite 完成认领（用户码记 invites、
 *     种子码扣名额，都写 user_access 准入）→ 摘锁进主流程。
 *   已注册过的老用户：邀请码留空，只填邮箱发链接，回来查到准入直接进。
 *   已登录但没准入（比如在别的设备上登过）：停在邀请码步，填码直接认领。
 *
 *   状态机（body.gate-on = 已上锁；主流程 section 全部被 CSS 藏起）：
 *   - 后端起不来（config 空/客户端失败） → 「注册通道准备中」占位＋产品
 *     介绍，不白屏、不露主流程；
 *   - 未登录 → 注册/登录门（邮箱＋邀请码）；发过邮件未点 → 「邮件已发」页；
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
    var cfg = window.TIANJI_BACKEND || {};
    var sb = null;
    if (cfg.url && cfg.anonKey && window.supabase) {
      try { sb = window.supabase.createClient(cfg.url, cfg.anonKey); } catch (e) { sb = null; }
    }
    var PENDING_KEY = 'tianji_reg_pending';
    var mode = 'checking'; // soon | auth | sent | invite | checking | open
    var session = null;
    var claimBusy = false;

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 存不了不挡流程 */ } }
    function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* 同上 */ } }
    function loadPending() {
      try {
        var p = JSON.parse(lsGet(PENDING_KEY) || 'null');
        if (p && p.code && p.at && (Date.now() - p.at) < 60 * 60 * 1000) return p;
      } catch (e) { /* 坏数据当没有 */ }
      return null;
    }
    function capturedCode() { return (lsGet('tianji_invited_by') || '').trim().toUpperCase(); }

    function show(id) {
      ['gate-soon', 'gate-auth', 'gate-sent', 'gate-invite', 'gate-checking'].forEach(function (x) {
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
    function toSent(email) {
      var el = $('gate-sent-to');
      if (el && email) el.textContent = email;
      lock('sent', 'gate-sent');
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
    // 验码：'user' / 'seed' / 'bad'；函数还没跑出来（补充脚本未执行）时回 'missing'
    function checkInvite(code) {
      return sb.rpc('check_invite_code', { p_code: code }).then(function (r) {
        if (r.error) return 'missing';
        return r.data || 'bad';
      }).catch(function () { return 'missing'; });
    }
    function afterClaim(res, kind) {
      if (res === 'ok' || res === 'already') {
        lsDel(PENDING_KEY);
        checkAccess().then(function (ok) {
          if (ok) { unlock(); return; }
          toInvite('码认领了，但准入还没落上，刷新一下再试。');
        });
        return;
      }
      if (res === 'self') {
        lsDel(PENDING_KEY);
        checkAccess().then(function (ok) {
          if (ok) { unlock(); return; }
          toInvite('这是你自己的邀请码，不能给自己用。换一个别人给你的码。');
        });
        return;
      }
      lsDel(PENDING_KEY);
      if (res === 'used_up') { toInvite('这个种子码的名额已经用完了，换一个码。'); return; }
      // bad_code：种子码多半是认领函数还没补跑（seed_codes.sql 未执行）
      toInvite(kind === 'seed'
        ? '种子码的认领还没开通（后台补充脚本待执行），先找已注册的朋友要个邀请码。'
        : '邀请码认领没成，核对一下再试。');
    }
    function claimPending(p) {
      if (claimBusy) return;
      claimBusy = true;
      lock('checking', 'gate-checking');
      sb.rpc('claim_invite', { p_code: p.code }).then(function (r) {
        claimBusy = false;
        if (r.error) { toInvite('认领时网络出了问题，填码再试一次。'); return; }
        afterClaim(r.data, p.kind);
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
        if (p) toSent(p.email); else toAuth();
        return;
      }
      var pend = loadPending();
      if (pend) { claimPending(pend); return; }
      lock('checking', 'gate-checking');
      checkAccess().then(function (ok) {
        if (ok) unlock(); else toInvite();
      });
    }

    /* ---------- 未配置/起不来：占位页 ---------- */
    if (!sb) { lock('soon', 'gate-soon'); wireGateApi(); return; }

    /* ---------- 注册/登录：验码 → 发登录邮件 ---------- */
    $('gate-send').addEventListener('click', function () {
      var email = $('gate-email').value.trim();
      var code = $('gate-reg-code').value.trim().toUpperCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg('先把邮箱填对。'); return; }
      var btn = $('gate-send'); btn.disabled = true;
      function sendLink(kind) {
        if (code) {
          lsSet(PENDING_KEY, JSON.stringify({ email: email, code: code, kind: kind || '', at: Date.now() }));
        } else {
          lsDel(PENDING_KEY);
        }
        msg('正在发邮件……');
        sb.auth.signInWithOtp({
          email: email,
          options: {
            shouldCreateUser: true,
            emailRedirectTo: location.origin + location.pathname
          }
        }).then(function (r) {
          btn.disabled = false;
          if (r.error) { msg('邮件没发出去：' + r.error.message); return; }
          msg('');
          toSent(email);
        });
      }
      if (!code) { sendLink(''); return; } // 老用户只登录：不验码，回来查准入
      msg('正在验邀请码……');
      checkInvite(code).then(function (kind) {
        if (kind === 'bad') {
          btn.disabled = false;
          msg('邀请码不对，或者已经用完/停用了。核对一下再试——没验过码，邮件不会发。');
          return;
        }
        if (kind === 'missing') {
          btn.disabled = false;
          msg('邀请码校验还没开通（后台补充脚本待执行），暂时注册不了。');
          return;
        }
        sendLink(kind);
      });
    });
    $('gate-resend').addEventListener('click', function () { msg(''); toAuth(); });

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
