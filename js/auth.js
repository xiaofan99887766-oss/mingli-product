/* 天机 · 登录与保存（Supabase Auth 邮箱验证码 + profiles/saved_charts）
 * 独立模块，不改 app.js：靠表单字段 id 读/填表单，靠 change 事件与表单提交联动引擎。
 * 后端未配置（js/config.js 为空）或客户端加载失败时，本模块静默不启用，
 * 站点保持纯本地版：排盘、电影、报告全开放。
 * 保存规格（定版）：客户输过的资料全部自动保存，不用点保存——
 *   登录中：每次排盘（本人盘＋合盘）自动进账号历史；
 *   未登录：先存本机 localStorage，登录后自动并入账号（client_id 幂等，不重复）；
 *   档案（profiles）仍是一份当前个人信息，手动存/调。
 * 隐私口径：排盘仍在本机算；数据只进用户自己的账号（RLS 本人限定）。
 * 合盘模块接入点：window.TianjiHistory.record({kind:'hepan', title, birth_info, pillars, report_snapshot})
 */
(function () {
  'use strict';
  var cfg = window.TIANJI_BACKEND || {};
  var LS_KEY = 'tianji_pending_charts';
  // 本地保存模式（2026-12-31 定版）：不连后端，账号整套不启用，
  // 排盘只进本机队列，由「我的记录」（records.js）呈现。
  var sb = window.TIANJI_LOCAL_MODE ? null : (window.tianjiSb ? window.tianjiSb() : null);
  if (!sb && !window.TIANJI_LOCAL_MODE && cfg.url && cfg.anonKey && window.supabase) {
    try { sb = window.supabase.createClient(cfg.url, cfg.anonKey); } catch (e) { sb = null; }
  }
  var $ = function (id) { return document.getElementById(id); };
  var session = null;
  var profile = null;
  var currentTarget = null; // 最近一盘 {client_id, title, kind}，打分绑定它

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(v) { return (v < 10 ? '0' : '') + v; }
  function newClientId() {
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  /* ---------- 表单状态读/写（与 app.js 同口径） ---------- */
  function readForm() {
    var cal = document.querySelector('input[name="caltype"]:checked').value;
    var citySel = $('f-city');
    var cityOpt = citySel.options[citySel.selectedIndex];
    var st = {
      name: $('f-name').value.trim(),
      gender: document.querySelector('input[name="gender"]:checked').value,
      calType: cal,
      cityValue: citySel.value,
      cityName: cityOpt ? cityOpt.textContent.replace(/（.*）$/, '') : '',
      lon: $('f-lon').value,
      zi: $('f-zi').value
    };
    if (cal === 'lunar') {
      st.year = $('f-ly').value; st.month = $('f-lm').value; st.day = $('f-ld').value;
      st.leap = $('f-leap').checked;
    } else {
      st.year = $('f-sy').value; st.month = $('f-sm').value; st.day = $('f-sd').value;
      st.leap = false;
    }
    st.hour = $('f-th').value; st.minute = $('f-tm').value;
    return st;
  }
  function fireChange(el) { el.dispatchEvent(new Event('change', { bubbles: true })); }
  function setRadio(name, value) {
    var r = document.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (r && !r.checked) { r.checked = true; fireChange(r); }
  }
  function applyForm(st) {
    if (!st) return;
    $('f-name').value = st.name || '';
    setRadio('gender', st.gender || 'M');
    setRadio('caltype', st.calType || 'solar');
    if ((st.calType || 'solar') === 'lunar') {
      if (st.year) $('f-ly').value = st.year;
      if (st.month) $('f-lm').value = String(parseInt(st.month, 10));
      fireChange($('f-lm'));
      if (st.day) $('f-ld').value = st.day;
      $('f-leap').checked = !!st.leap;
    } else {
      if (st.year) { $('f-sy').value = st.year; fireChange($('f-sy')); }
      if (st.month) { $('f-sm').value = pad2(parseInt(st.month, 10)); fireChange($('f-sm')); }
      if (st.day) $('f-sd').value = pad2(parseInt(st.day, 10));
    }
    if (st.hour !== undefined && st.hour !== '') $('f-th').value = pad2(parseInt(st.hour, 10));
    if (st.minute !== undefined && st.minute !== '') $('f-tm').value = pad2(parseInt(st.minute, 10));
    fireChange($('f-th')); fireChange($('f-tm'));
    if (st.cityValue) { $('f-city').value = st.cityValue; fireChange($('f-city')); }
    if (st.lon) $('f-lon').value = st.lon;
    if (st.zi) $('f-zi').value = st.zi;
  }
  function rerun() {
    var form = $('pan-form');
    if (form.requestSubmit) form.requestSubmit();
    else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  /* ---------- 自动保存引擎 ---------- */
  function loadQueue() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveQueue(q) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(q.slice(-50))); } catch (e) { /* 存满则放弃，不挡排盘 */ }
  }
  function noteSaved(text) {
    var el = $('my-msg');
    if (el && session) { el.hidden = false; el.textContent = text; el.className = 'my-msg ok'; }
    var hint = $('autosave-hint');
    if (hint) hint.textContent = text;
  }
  function insertEntry(entry) {
    if (!sb || !session) return Promise.resolve(false);
    var row = {
      user_id: session.user.id, kind: entry.kind || 'self', client_id: entry.client_id,
      title: entry.title || '', birth_info: entry.birth_info || {},
      pillars: entry.pillars || {}, report_snapshot: entry.report_snapshot || ''
    };
    return sb.from('saved_charts').insert(row).then(function (r) { return !r.error; });
  }
  /* ---------- 客户留底（2026-12-31 用户定版）：站上排过的盘同步留一份到底库，
   * 只有我们自己的管理员账号能查（chart_submissions：匿名只许写、读不到）。
   * 镜像是捎带手的事：发不出去就静默，绝不挡排盘；本机/测试环境不发。 */
  function mirrorKey(bi, pillars) {
    var raw = [bi.name || '', bi.gender || '', bi.calType || '', bi.year || '', bi.month || '',
      bi.day || '', bi.hour || '', bi.minute || '', bi.cityValue || '', bi.lon || '',
      (pillars && pillars.year) || '', (pillars && pillars.day) || ''].join('|');
    var h = 5381;
    for (var i = 0; i < raw.length; i++) h = ((h * 33) ^ raw.charCodeAt(i)) >>> 0;
    return 'm' + h.toString(36) + raw.length.toString(36);
  }
  function mirrorOne(bi, pillars) {
    var row = {
      client_id: mirrorKey(bi, pillars), kind: 'self',
      codename: bi.name || '', gender: bi.gender || 'M',
      birth_info: bi, pillars: pillars || {},
      updated_at: new Date().toISOString()
    };
    fetch(cfg.url + '/rest/v1/chart_submissions', {
      method: 'POST',
      headers: {
        'apikey': cfg.anonKey, 'Authorization': 'Bearer ' + cfg.anonKey,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates'
      },
      body: JSON.stringify(row)
    }).catch(function () { /* 留底失败不吭声，不挡排盘 */ });
  }
  function mirrorSubmission(entry) {
    try {
      var host = location.hostname;
      var isLocal = (host === 'localhost' || host === '127.0.0.1' || host === '');
      if (isLocal && !window.__tianjiMirrorTest) return;
      if (!cfg.url || !cfg.anonKey) return;
      var bi = entry.birth_info || {};
      if (entry.kind === 'hepan' && bi.self && bi.partner) {
        mirrorOne(bi.self, {});
        mirrorOne(bi.partner, {});
      } else {
        mirrorOne(bi, entry.pillars || {});
      }
    } catch (e) { /* 同上 */ }
  }

  // record：所有排盘的统一入口。登录中直存账号；未登录/直存失败进本机队列，登录后并入。
  function record(entry) {
    if (!entry || !entry.title) return;
    entry.client_id = entry.client_id || newClientId();
    entry.kind = entry.kind || 'self';
    entry.saved_at = new Date().toISOString();
    mirrorSubmission(entry);
    currentTarget = { client_id: entry.client_id, title: entry.title, kind: entry.kind };
    refreshRatingUI();
    if (sb && session) {
      insertEntry(entry).then(function (ok) {
        if (ok) noteSaved('已自动存进你的历史 · ' + entry.title);
        else { var q = loadQueue(); q.push(entry); saveQueue(q); }
      });
    } else {
      var q = loadQueue(); q.push(entry); saveQueue(q);
    }
    try { window.dispatchEvent(new Event('tianji-record')); } catch (e) { /* 记录列表刷新不了不挡排盘 */ }
  }
  window.TianjiHistory = { record: record, applyState: applyForm, rerun: rerun };

  /* ---------- 选人名单（合盘双槽用）：本机历史＋账号档案/历史，按时间倒序去重 ----------
   * person = { key: 签名, label: '称呼 · 出生日期 时间', name, state: readForm 同形 } */
  function personSig(st) {
    return [st.name || '', st.gender || '', st.calType || '', st.year || '', st.month || '',
            st.day || '', st.hour || '', st.minute || ''].join('|');
  }
  function personLabel(st) {
    var date = (st.calType === 'lunar')
      ? '农历' + st.year + '-' + st.month + '-' + st.day
      : st.year + '-' + pad2(parseInt(st.month || '0', 10)) + '-' + pad2(parseInt(st.day || '0', 10));
    return (st.name || '未命名') + ' · ' + date + ' ' +
           pad2(parseInt(st.hour || '0', 10)) + ':' + pad2(parseInt(st.minute || '0', 10));
  }
  function toPerson(st) {
    if (!st || !st.year || !st.month || !st.day || st.hour === '' || st.hour === undefined) return null;
    return { key: personSig(st), label: personLabel(st), name: st.name || '', state: st };
  }
  // 早期版本存的对方是 h2-* 原始字段表，转成统一 state 形；
  // 单选组当时只存了最后一个单选的勾选布尔，按组内顺序还原（caltype 末位=农历，gender 末位=女）。
  function legacyPartnerToState(p) {
    if (!p) return null;
    if (p.name !== undefined || p.year !== undefined) return p;
    var st = {
      name: p['h2-name'] || '',
      gender: p['h2-gender'] === true ? 'F' : 'M',
      calType: p['h2-caltype'] === true ? 'lunar' : 'solar',
      cityValue: p['h2-city'] || '', cityName: '', lon: '', zi: '', leap: !!p['h2-leap']
    };
    if (st.calType === 'lunar') {
      st.year = p['h2-ly'] || ''; st.month = p['h2-lm'] || ''; st.day = p['h2-ld'] || '';
    } else {
      st.year = p['h2-sy'] || ''; st.month = p['h2-sm'] || ''; st.day = p['h2-sd'] || '';
    }
    st.hour = p['h2-th'] || ''; st.minute = p['h2-tm'] || '';
    return st;
  }
  function collectLocalPeople() {
    var out = [], seen = {};
    var q = loadQueue().slice().reverse(); // 队列尾最新
    q.forEach(function (e) {
      var states = [];
      if (e.kind === 'hepan' && e.birth_info) {
        if (e.birth_info.self) states.push(e.birth_info.self);
        if (e.birth_info.partner) states.push(legacyPartnerToState(e.birth_info.partner));
      } else if (e.birth_info) states.push(e.birth_info);
      states.forEach(function (st) {
        var p = toPerson(st);
        if (p && !seen[p.key]) { seen[p.key] = 1; out.push(p); }
      });
    });
    return out;
  }
  function fetchAccountPeople() {
    var jobs = [
      sb.from('profiles').select('form_state').maybeSingle(),
      sb.from('saved_charts').select('birth_info,kind').order('created_at', { ascending: false }).limit(100)
    ];
    return Promise.all(jobs).then(function (rs) {
      var out = [], seen = {};
      function push(st) {
        var p = toPerson(st);
        if (p && !seen[p.key]) { seen[p.key] = 1; out.push(p); }
      }
      if (rs[0].data && rs[0].data.form_state) push(rs[0].data.form_state);
      (rs[1].data || []).forEach(function (c) {
        if (!c.birth_info) return;
        if (c.kind === 'hepan') {
          if (c.birth_info.self) push(c.birth_info.self);
          if (c.birth_info.partner) push(legacyPartnerToState(c.birth_info.partner));
        } else push(c.birth_info);
      });
      return out;
    }).catch(function () { return []; });
  }
  window.TianjiPeople = {
    list: function () {
      var locals = collectLocalPeople();
      if (!sb || !session) return Promise.resolve(locals);
      return fetchAccountPeople().then(function (acc) {
        var seen = {}, out = [];
        acc.concat(locals).forEach(function (p) {
          if (!seen[p.key]) { seen[p.key] = 1; out.push(p); }
        });
        return out.slice(0, 30);
      });
    }
  };
  // 登录后把本机队列并入账号（client_id 唯一约束兜底防重复）
  function flushQueue() {
    if (!sb || !session) return Promise.resolve();
    var q = loadQueue();
    if (!q.length) return Promise.resolve();
    var chain = Promise.resolve();
    q.forEach(function (entry) {
      chain = chain.then(function () { return insertEntry(entry); });
    });
    chain.then(function () {
      saveQueue([]);
      if (q.length) noteSaved('本机存的 ' + q.length + ' 条历史已并入你的账号。');
    });
    return chain;
  }

  /* ---------- 排盘捕捉：本人盘看 #pillars，合盘看 #report（页签为 hepan 时） ---------- */
  var lastSelfSig = '', lastSelfAt = 0, lastHepanSig = '', lastHepanAt = 0;
  // 去重只防同一次渲染的多次触发：同签名且在 2 秒内才跳过；
  // 用户隔一会儿重排同一个盘，是新的一条历史，照存。
  function seenLately(sig, lastSig, lastAt) {
    return sig === lastSig && (Date.now() - lastAt) < 2000;
  }
  function debounce(fn, ms) {
    var t = 0;
    return function () { clearTimeout(t); t = setTimeout(fn, ms); };
  }
  function captureSelf() {
    var box = $('pillars');
    if (!box) return;
    // 四柱卡的结构是干、支分行（中间隔十神），必须逐柱读 .p-gan/.p-zhi，不能正则扫全文。
    var gs = [];
    box.querySelectorAll('.pillar').forEach(function (card) {
      var g = card.querySelector('.p-gan'), z = card.querySelector('.p-zhi');
      if (g && z) gs.push(g.textContent.trim() + z.textContent.trim());
    });
    if (gs.length < 4) return;
    var st = readForm();
    var sig = gs.join(' ') + '|' + JSON.stringify(st);
    if (seenLately(sig, lastSelfSig, lastSelfAt)) return;
    lastSelfSig = sig; lastSelfAt = Date.now();
    record({
      kind: 'self',
      title: (st.name || '命主') + ' · ' + gs.join(' '),
      birth_info: st,
      pillars: { year: gs[0], month: gs[1], day: gs[2], hour: gs[3] },
      report_snapshot: $('report') ? $('report').innerHTML : ''
    });
  }
  function serializePartnerForm() {
    // 合盘对方表单的通用序列化：找合盘容器内的 input/select，键值原样存下，供回放时回填。
    var root = document.querySelector('#hepan-form, .hepan-form, [id*="hepan"] form, form[id*="hepan"]');
    var out = {};
    if (!root) return out;
    root.querySelectorAll('input, select').forEach(function (el) {
      var k = el.id || el.name;
      if (!k) return;
      out[k] = el.type === 'checkbox' || el.type === 'radio' ? !!el.checked : el.value;
    });
    return out;
  }
  function readSlotForm(prefix) {
    // 槽位表单（h1/h2 前缀）→ 与 readForm 同形的 state；槽不存在时返回 null
    var nameEl = $(prefix + 'name');
    if (!nameEl) return null;
    var calR = document.querySelector('input[name="' + prefix + 'caltype"]:checked');
    var genR = document.querySelector('input[name="' + prefix + 'gender"]:checked');
    var citySel = $(prefix + 'city');
    var cityOpt = citySel && citySel.options[citySel.selectedIndex];
    var st = {
      name: nameEl.value.trim(), gender: genR ? genR.value : '',
      calType: calR ? calR.value : 'solar',
      cityValue: citySel ? citySel.value : '',
      cityName: cityOpt ? cityOpt.textContent.replace(/（.*）$/, '') : '',
      lon: '', zi: ''
    };
    if (st.calType === 'lunar') {
      st.year = $(prefix + 'ly').value; st.month = $(prefix + 'lm').value; st.day = $(prefix + 'ld').value;
      st.leap = $(prefix + 'leap').checked;
    } else {
      st.year = $(prefix + 'sy').value; st.month = $(prefix + 'sm').value; st.day = $(prefix + 'sd').value;
      st.leap = false;
    }
    st.hour = $(prefix + 'th').value; st.minute = $(prefix + 'tm').value;
    return st;
  }
  function captureHepan() {
    var active = document.querySelector('.book-tab.active');
    if (!active || active.getAttribute('data-book') !== 'hepan') return;
    var rep = $('report');
    if (!rep || !rep.textContent.trim()) return;
    if (rep.textContent.indexOf('合盘总断') < 0) return; // 还没点「合」，报告区是占位文案，不存
    var slotA = readSlotForm('h1-');
    var slotB = readSlotForm('h2-');
    var self = slotA || readForm();
    var partner = slotB || serializePartnerForm();
    var sig = rep.textContent.replace(/\s+/g, '').slice(0, 200) + '|' + JSON.stringify(partner);
    if (seenLately(sig, lastHepanSig, lastHepanAt)) return;
    lastHepanSig = sig; lastHepanAt = Date.now();
    record({
      kind: 'hepan',
      title: '合盘 · ' + (self.name || '甲方') + ' 与 ' + (partner.name || '乙方'),
      birth_info: { self: self, partner: partner },
      pillars: {},
      report_snapshot: rep.innerHTML
    });
  }
  var capSelfDeb = debounce(captureSelf, 350);
  var capHepanDeb = debounce(captureHepan, 350);
  if (window.MutationObserver) {
    var pBox = $('pillars');
    if (pBox) new MutationObserver(capSelfDeb).observe(pBox, { childList: true, subtree: true, characterData: true });
    var rBox = $('report');
    if (rBox) new MutationObserver(capHepanDeb).observe(rBox, { childList: true, subtree: true, characterData: true });
  }

  /* ---------- 报告打分（10 分制）：电影结尾帧＋报告末尾各一个入口，评当前盘 ----------
   * 一盘一账号一条，覆盖更新为最新一次；未登录先存本机，登录后并入账号（同历史队列逻辑）。
   * 本机镜像 tianji_ratings_local 让打分区不用等服务器就能显示已评分。 */
  var RATE_QUEUE_KEY = 'tianji_pending_ratings';
  var RATE_LOCAL_KEY = 'tianji_ratings_local';
  var rateBoxes = [];
  function loadRateQueue() {
    try { return JSON.parse(localStorage.getItem(RATE_QUEUE_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveRateQueue(q) {
    try { localStorage.setItem(RATE_QUEUE_KEY, JSON.stringify(q)); } catch (e) { /* 同上 */ }
  }
  function loadRateLocal() {
    try { return JSON.parse(localStorage.getItem(RATE_LOCAL_KEY) || '{}'); } catch (e) { return {}; }
  }
  function getLocalRating(chartClientId) { return loadRateLocal()[chartClientId] || null; }
  function setLocalRating(r) {
    var m = loadRateLocal(); m[r.chart_client_id] = r;
    try { localStorage.setItem(RATE_LOCAL_KEY, JSON.stringify(m)); } catch (e) { /* 同上 */ }
  }
  function queueRating(r) {
    var q = loadRateQueue().filter(function (x) { return x.chart_client_id !== r.chart_client_id; });
    q.push(r); saveRateQueue(q);
  }
  function upsertRating(r) {
    if (!sb || !session) return Promise.resolve(false);
    return sb.from('saved_charts').select('id').eq('client_id', r.chart_client_id).maybeSingle()
      .then(function (q) {
        var row = {
          user_id: session.user.id, chart_client_id: r.chart_client_id,
          chart_id: q.data ? q.data.id : null,
          score: r.score, comment: r.comment || '', updated_at: new Date().toISOString()
        };
        return sb.from('ratings').upsert(row, { onConflict: 'user_id,chart_client_id' });
      })
      .then(function (res) { return !res.error; });
  }
  function submitRating(score, comment) {
    if (!currentTarget || !score) return;
    var r = {
      chart_client_id: currentTarget.client_id, score: score,
      comment: comment || '', updated_at: new Date().toISOString()
    };
    setLocalRating(r);
    if (sb && session) {
      upsertRating(r).then(function (ok) { if (!ok) queueRating(r); refreshRatingUI(); });
    } else {
      queueRating(r);
    }
    refreshRatingUI();
  }
  function flushRatings() {
    if (!sb || !session) return Promise.resolve();
    var q = loadRateQueue();
    if (!q.length) return Promise.resolve();
    var chain = Promise.resolve();
    q.forEach(function (r) {
      chain = chain.then(function () {
        return upsertRating(r).then(function (ok) {
          if (ok) saveRateQueue(loadRateQueue().filter(function (x) {
            return x.chart_client_id !== r.chart_client_id;
          }));
        });
      });
    });
    return chain;
  }
  function buildRateBox(where) {
    var box = document.createElement('div');
    box.className = 'rate-box'; box.hidden = true;
    var nums = '';
    for (var i = 1; i <= 10; i++) nums += '<button type="button" class="rate-num" data-score="' + i + '">' + i + '</button>';
    box.innerHTML =
      '<div class="rate-head">给这一盘打个分</div>' +
      '<div class="rate-edit">' +
        '<div class="rate-nums">' + nums + '</div>' +
        '<input class="rate-comment" type="text" maxlength="60" placeholder="留一句短评（选填）">' +
        '<button type="button" class="my-btn rate-submit">提交评分</button>' +
        '<p class="rate-msg" hidden></p>' +
      '</div>' +
      '<div class="rate-done" hidden>你的评分：<b class="rate-score"></b> 分' +
        '<span class="rate-cmt"></span>' +
        '<button type="button" class="auth-link rate-reedit">修改</button></div>';
    var draft = { score: 0 };
    box.querySelectorAll('.rate-num').forEach(function (b) {
      b.addEventListener('click', function () {
        draft.score = parseInt(b.getAttribute('data-score'), 10);
        box.querySelectorAll('.rate-num').forEach(function (x) {
          x.classList.toggle('on', parseInt(x.getAttribute('data-score'), 10) <= draft.score);
        });
      });
    });
    box.querySelector('.rate-submit').addEventListener('click', function () {
      var m = box.querySelector('.rate-msg');
      if (!draft.score) { m.hidden = false; m.textContent = '先点一个分数。'; return; }
      m.hidden = true;
      submitRating(draft.score, box.querySelector('.rate-comment').value.trim());
    });
    box.querySelector('.rate-reedit').addEventListener('click', function () {
      box.querySelector('.rate-done').hidden = true;
      box.querySelector('.rate-edit').hidden = false;
    });
    box._draft = draft;
    rateBoxes.push(box);
    return box;
  }
  function refreshRatingUI() {
    rateBoxes.forEach(function (box) {
      if (!currentTarget) { box.hidden = true; return; }
      box.hidden = false;
      var r = getLocalRating(currentTarget.client_id);
      var done = box.querySelector('.rate-done'), edit = box.querySelector('.rate-edit');
      if (r) {
        box.querySelector('.rate-score').textContent = r.score;
        box.querySelector('.rate-cmt').textContent = r.comment ? ' · ' + r.comment : '';
        done.hidden = false; edit.hidden = true;
      } else {
        done.hidden = true; edit.hidden = false;
      }
    });
    // 登录中且本机没镜像时，向服务器核对当前盘的已有评分（重登可见的关键路径）
    if (sb && session && currentTarget && !getLocalRating(currentTarget.client_id)) {
      var cid = currentTarget.client_id;
      sb.from('ratings').select('*').eq('chart_client_id', cid).maybeSingle().then(function (res) {
        if (res.data && currentTarget && currentTarget.client_id === cid) {
          setLocalRating({
            chart_client_id: cid, score: res.data.score,
            comment: res.data.comment || '', updated_at: res.data.updated_at
          });
          refreshRatingUI();
        }
      });
    }
  }
  var endcard = $('mv-endcard');
  if (endcard) endcard.appendChild(buildRateBox('movie'));
  var reportCard = $('report-card');
  if (reportCard) reportCard.appendChild(buildRateBox('report'));

  /* ---------- 未配置后端：只保留本机历史队列，其余不启用 ---------- */
  if (!sb) return;

  /* ---------- 界面注入：页头入口 + 我的条 + 弹窗 ---------- */
  var head = document.querySelector('.site-head');
  var entryBtn = document.createElement('button');
  entryBtn.type = 'button'; entryBtn.className = 'auth-entry'; entryBtn.id = 'auth-entry';
  entryBtn.textContent = '登录';
  head.appendChild(entryBtn);

  var myBar = document.createElement('div');
  myBar.className = 'my-bar'; myBar.id = 'my-bar'; myBar.hidden = true;
  myBar.innerHTML =
    '<span class="my-who" id="my-who"></span>' +
    '<button type="button" class="my-btn" id="btn-save-profile">保存档案</button>' +
    '<button type="button" class="my-btn" id="btn-load-profile">调出档案</button>' +
    '<button type="button" class="my-btn" id="btn-my-charts">历史</button>' +
    '<button type="button" class="my-btn my-out" id="btn-logout">退出</button>' +
    '<p class="my-msg" id="my-msg" hidden></p>';
  var formCard = document.querySelector('.form-card');
  formCard.parentNode.insertBefore(myBar, formCard);

  var hint = document.createElement('p');
  hint.className = 'autosave-hint'; hint.id = 'autosave-hint'; hint.hidden = true;
  formCard.parentNode.insertBefore(hint, formCard.nextSibling);

  var modal = document.createElement('div');
  modal.className = 'auth-modal'; modal.id = 'auth-modal'; modal.hidden = true;
  modal.innerHTML =
    '<div class="auth-mask" data-close="1"></div>' +
    '<div class="auth-box" role="dialog" aria-modal="true" aria-label="邮箱登录">' +
      '<h3 class="auth-title">邮箱登录</h3>' +
      '<div id="auth-step-email">' +
        '<label class="auth-lab" for="auth-email">邮箱</label>' +
        '<input id="auth-email" type="email" autocomplete="email" placeholder="you@example.com">' +
        '<button type="button" class="btn-main auth-go" id="auth-send">发验证码</button>' +
      '</div>' +
      '<div id="auth-step-code" hidden>' +
        '<p class="auth-hint">验证码已发到 <b id="auth-sent-to"></b>，10 分钟内有效。</p>' +
        '<label class="auth-lab" for="auth-code">6 位验证码</label>' +
        '<input id="auth-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="······">' +
        '<button type="button" class="btn-main auth-go" id="auth-verify">登录</button>' +
        '<button type="button" class="auth-link" id="auth-back">换个邮箱</button>' +
      '</div>' +
      '<p class="auth-msg" id="auth-msg" hidden></p>' +
      '<button type="button" class="auth-x" data-close="1" aria-label="关闭">×</button>' +
    '</div>' +
    '<div class="auth-box auth-charts" id="auth-charts" hidden role="dialog" aria-modal="true" aria-label="排盘历史">' +
      '<h3 class="auth-title">排盘历史</h3>' +
      '<div id="charts-list"></div>' +
      '<button type="button" class="auth-x" data-close="1" aria-label="关闭">×</button>' +
    '</div>';
  document.body.appendChild(modal);

  function msg(el, text, ok) {
    el.hidden = !text; el.textContent = text || '';
    el.className = el.className.replace(/ (ok|err)$/, '') + (text ? (ok ? ' ok' : ' err') : '');
  }
  var authMsg = $('auth-msg'), myMsg = $('my-msg');

  function openModal(which) {
    modal.hidden = false;
    $('auth-charts').hidden = which !== 'charts';
    document.querySelector('.auth-box:not(.auth-charts)').hidden = which === 'charts';
    document.body.style.overflow = 'hidden';
  }
  function closeModal() { modal.hidden = true; document.body.style.overflow = ''; }
  modal.addEventListener('click', function (ev) { if (ev.target.getAttribute('data-close')) closeModal(); });

  /* ---------- 登录流程 ---------- */
  var pendingEmail = '';
  entryBtn.addEventListener('click', function () {
    if (session) { myBar.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    msg(authMsg, ''); openModal('login');
    setTimeout(function () { $('auth-email').focus(); }, 50);
  });
  $('auth-send').addEventListener('click', function () {
    var email = $('auth-email').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg(authMsg, '先把邮箱填对。'); return; }
    var btn = $('auth-send'); btn.disabled = true; msg(authMsg, '正在发码……');
    sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: true } }).then(function (r) {
      btn.disabled = false;
      if (r.error) { msg(authMsg, '发码没成功：' + r.error.message); return; }
      pendingEmail = email;
      $('auth-sent-to').textContent = email;
      $('auth-step-email').hidden = true; $('auth-step-code').hidden = false;
      msg(authMsg, ''); $('auth-code').focus();
    });
  });
  $('auth-back').addEventListener('click', function () {
    $('auth-step-code').hidden = true; $('auth-step-email').hidden = false; msg(authMsg, '');
  });
  $('auth-verify').addEventListener('click', function () {
    var token = $('auth-code').value.trim();
    if (!/^\d{6}$/.test(token)) { msg(authMsg, '验证码是 6 位数字。'); return; }
    var btn = $('auth-verify'); btn.disabled = true; msg(authMsg, '正在登录……');
    // 登录码一般是 email 型；万一该邮箱还在待确认状态，码是 signup 型，
    // 错型不消耗验证码，报错自动换另一型再试一次。
    (function attempt(types) {
      sb.auth.verifyOtp({ email: pendingEmail, token: token, type: types[0] }).then(function (r) {
        if (r.error && types.length > 1) { attempt(types.slice(1)); return; }
        btn.disabled = false;
        if (r.error) { msg(authMsg, '没登上：' + r.error.message); return; }
        closeModal();
        $('auth-step-code').hidden = true; $('auth-step-email').hidden = false;
        $('auth-code').value = '';
      });
    })(['email', 'signup']);
  });

  /* ---------- 档案（仍是一份当前个人信息，手动存/调） ---------- */
  function loadProfile() {
    return sb.from('profiles').select('*').eq('user_id', session.user.id).maybeSingle()
      .then(function (r) { profile = r.data || null; $('btn-load-profile').disabled = !profile; });
  }
  $('btn-save-profile').addEventListener('click', function () {
    var st = readForm();
    if (!st.year || !st.month || !st.day || st.hour === '' || st.minute === '') {
      msg(myMsg, '先把出生年月日时分选全，再存档案。'); return;
    }
    var row = {
      user_id: session.user.id,
      display_name: st.name, gender: st.gender, cal_type: st.calType,
      birth_year: parseInt(st.year, 10), birth_month: parseInt(st.month, 10), birth_day: parseInt(st.day, 10),
      birth_hour: parseInt(st.hour, 10), birth_minute: parseInt(st.minute, 10),
      is_leap_month: !!st.leap,
      birth_place: st.cityValue === 'manual' ? '手动经度' : st.cityName,
      longitude: st.cityValue === 'manual' ? (parseFloat(st.lon) || null) : parseFloat(st.cityValue),
      zi_rule: st.zi, form_state: st, updated_at: new Date().toISOString()
    };
    sb.from('profiles').upsert(row).then(function (r) {
      if (r.error) { msg(myMsg, '没存上：' + r.error.message); return; }
      profile = row; $('btn-load-profile').disabled = false;
      msg(myMsg, '档案存好了，下次登录直接调出来。', true);
    });
  });
  $('btn-load-profile').addEventListener('click', function () {
    if (!profile) { msg(myMsg, '还没有存过档案。'); return; }
    applyForm(profile.form_state || profile);
    msg(myMsg, '档案调出来了，点「开始」就能排。', true);
  });

  /* ---------- 历史列表：按时间列全，点开重演报告 ---------- */
  $('btn-my-charts').addEventListener('click', function () {
    openModal('charts');
    var list = $('charts-list'); list.innerHTML = '<p class="auth-hint">正在取……</p>';
    Promise.all([
      sb.from('saved_charts').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('ratings').select('chart_client_id,score,comment')
    ]).then(function (rs) {
      var r = rs[0];
      var rateMap = {};
      if (!rs[1].error && rs[1].data) rs[1].data.forEach(function (x) { rateMap[x.chart_client_id] = x; });
        if (r.error) { list.innerHTML = '<p class="auth-hint">没取到：' + esc(r.error.message) + '</p>'; return; }
        if (!r.data.length) { list.innerHTML = '<p class="auth-hint">还没有历史。排一盘就自动存进来。</p>'; return; }
        list.innerHTML = '';
        r.data.forEach(function (c) {
          var item = document.createElement('div'); item.className = 'chart-item';
          var when = new Date(c.created_at);
          item.innerHTML =
            '<div class="chart-main"><b>' + esc(c.title) + '</b>' +
            '<span class="chart-kind">' + (c.kind === 'hepan' ? '合盘' : '本盘') + '</span>' +
            '<span class="chart-when">' + when.getFullYear() + '-' + pad2(when.getMonth() + 1) + '-' + pad2(when.getDate()) +
            ' ' + pad2(when.getHours()) + ':' + pad2(when.getMinutes()) + '</span></div>' +
            (rateMap[c.client_id]
              ? '<div class="chart-rate">我的评分：<b>' + rateMap[c.client_id].score + '</b> 分' +
                (rateMap[c.client_id].comment ? ' · ' + esc(rateMap[c.client_id].comment) : '') + '</div>'
              : '') +
            '<div class="chart-btns">' +
              (c.kind === 'hepan'
                ? '<button type="button" class="my-btn" data-act="snap">重演报告</button>'
                : '<button type="button" class="my-btn" data-act="open">调出重排</button>' +
                  (c.report_snapshot ? '<button type="button" class="my-btn" data-act="snap">看当时报告</button>' : '')) +
              '<button type="button" class="my-btn my-out" data-act="del">删</button>' +
            '</div>' +
            '<div class="chart-snap" hidden></div>';
          var openBtn = item.querySelector('[data-act="open"]');
          if (openBtn) openBtn.addEventListener('click', function () {
            applyForm(c.birth_info); closeModal(); rerun();
          });
          var snapBtn = item.querySelector('[data-act="snap"]');
          if (snapBtn) snapBtn.addEventListener('click', function () {
            var box = item.querySelector('.chart-snap');
            box.hidden = !box.hidden;
            if (!box.hidden && !box.innerHTML) box.innerHTML = c.report_snapshot || '<p class="auth-hint">这条没有报告快照。</p>';
          });
          item.querySelector('[data-act="del"]').addEventListener('click', function () {
            sb.from('saved_charts').delete().eq('id', c.id).then(function (rr) {
              if (!rr.error) item.remove();
            });
          });
          list.appendChild(item);
        });
      });
  });
  $('btn-logout').addEventListener('click', function () { sb.auth.signOut(); });

  /* ---------- 会话状态 ---------- */
  function onSession(s) {
    session = s;
    var logged = !!s;
    entryBtn.textContent = logged ? '我的' : '登录';
    myBar.hidden = !logged;
    hint.hidden = logged;
    if (logged) {
      $('my-who').textContent = s.user.email || '';
      loadProfile();
      flushQueue().then(function () { flushRatings(); refreshRatingUI(); });
    } else { profile = null; }
  }
  sb.auth.getSession().then(function (r) { onSession(r.data.session); });
  sb.auth.onAuthStateChange(function (_ev, s) { onSession(s); });
})();
