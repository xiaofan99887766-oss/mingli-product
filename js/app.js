/* 命书 · 页面逻辑：表单 -> 浏览器端排盘 -> 四柱/大运/旺衰/报告渲染。
 * 全部计算在本机浏览器完成，不发送任何数据。
 */
(function () {
  'use strict';
  var E = window.MingliEngine, R = window.MingliRules, REP = window.MingliReport;

  var CITIES = [
    ['北京', 116.40], ['上海', 121.47], ['天津', 117.20], ['重庆', 106.55],
    ['广州', 113.26], ['深圳', 114.06], ['东营', 118.67], ['石家庄', 114.51],
    ['太原', 112.55], ['呼和浩特', 111.75], ['沈阳', 123.43], ['大连', 121.61],
    ['长春', 125.32], ['哈尔滨', 126.53], ['南京', 118.80], ['杭州', 120.21],
    ['宁波', 121.55], ['合肥', 117.28], ['福州', 119.30], ['厦门', 118.09],
    ['南昌', 115.86], ['济南', 117.12], ['青岛', 120.38], ['郑州', 113.67],
    ['武汉', 114.30], ['长沙', 112.94], ['成都', 104.07], ['贵阳', 106.63],
    ['昆明', 102.71], ['西安', 108.94], ['兰州', 103.83], ['西宁', 101.78],
    ['银川', 106.27], ['乌鲁木齐', 87.62], ['拉萨', 91.10], ['南宁', 108.37],
    ['海口', 110.32], ['香港', 114.17], ['澳门', 113.55], ['台北', 121.56]
  ];
  var COLS = [['year', '年柱'], ['month', '月柱'], ['day', '日柱'], ['hour', '时柱']];
  var currentMd = '';
  var currentPan = null, currentCodename = '', currentBook = 'full';

  function $(id) { return document.getElementById(id); }

  // ---------- 产品名（一处定版，换名只改 index.html 里 h1 的 data-name） ----------
  (function applyProductName() {
    var h1 = $('site-name');
    if (!h1) return;
    var name = h1.getAttribute('data-name') || '命书';
    h1.textContent = name.split('').join(' ');
    var seal = $('site-seal');
    if (seal) seal.textContent = name;
    var foot = $('foot-name');
    if (foot) foot.textContent = name;
    document.title = name + ' · 八字排盘与命书生成（测试期间免费）';
  })();

  // ---------- 十二时辰联动（只管输入区标注与点选，排盘口径仍走引擎） ----------
  var SHICHEN = [
    { zhi: '子', range: '23:00–01:00', mid: '00:00' },
    { zhi: '丑', range: '01:00–03:00', mid: '02:00' },
    { zhi: '寅', range: '03:00–05:00', mid: '04:00' },
    { zhi: '卯', range: '05:00–07:00', mid: '06:00' },
    { zhi: '辰', range: '07:00–09:00', mid: '08:00' },
    { zhi: '巳', range: '09:00–11:00', mid: '10:00' },
    { zhi: '午', range: '11:00–13:00', mid: '12:00' },
    { zhi: '未', range: '13:00–15:00', mid: '14:00' },
    { zhi: '申', range: '15:00–17:00', mid: '16:00' },
    { zhi: '酉', range: '17:00–19:00', mid: '18:00' },
    { zhi: '戌', range: '19:00–21:00', mid: '20:00' },
    { zhi: '亥', range: '21:00–23:00', mid: '22:00' }
  ];
  function shichenIndexOf(hh) { return Math.floor(((hh + 1) % 24) / 2); }
  var scChips = [];
  (function buildShichenBar() {
    var bar = $('shichen-bar');
    if (!bar) return;
    SHICHEN.forEach(function (sc, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'sc-chip';
      b.setAttribute('aria-label', sc.zhi + '时 ' + sc.range);
      b.innerHTML = '<span class="sc-name">' + sc.zhi + '时</span><span class="sc-range">' + sc.range + '</span>';
      b.addEventListener('click', function () {
        $('f-time').value = sc.mid;
        updateShichen();
      });
      bar.appendChild(b);
      scChips.push(b);
    });
  })();
  function updateShichen() {
    var tv = $('f-time').value;
    var now = $('shichen-now');
    if (!tv) {
      if (now) now.textContent = '选好时间，这里会标出所属时辰';
      scChips.forEach(function (c) { c.classList.remove('active'); });
      return;
    }
    var hh = parseInt(tv.split(':')[0], 10);
    if (isNaN(hh)) return;
    var idx = shichenIndexOf(hh);
    var sc = SHICHEN[idx];
    if (now) now.innerHTML = '钟表时属 <b>' + sc.zhi + '时</b> · ' + sc.range;
    scChips.forEach(function (c, i) { c.classList.toggle('active', i === idx); });
  }
  $('f-time').addEventListener('input', updateShichen);
  $('f-time').addEventListener('change', updateShichen);
  updateShichen();
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ---------- 表单初始化 ----------
  var citySel = $('f-city');
  CITIES.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c[1]; o.textContent = c[0] + '（东经 ' + c[1].toFixed(2) + '）';
    if (c[0] === '北京') o.selected = true;
    citySel.appendChild(o);
  });
  var om = document.createElement('option');
  om.value = 'manual'; om.textContent = '手动输入经度';
  citySel.appendChild(om);
  citySel.addEventListener('change', function () {
    $('lon-field').hidden = citySel.value !== 'manual';
  });

  function calType() {
    return document.querySelector('input[name="caltype"]:checked').value;
  }
  document.querySelectorAll('input[name="caltype"]').forEach(function (r) {
    r.addEventListener('change', function () {
      var lunar = calType() === 'lunar';
      $('solar-fields').hidden = lunar;
      $('lunar-fields').hidden = !lunar;
      $('f-date').required = !lunar;
      if (lunar) updateLeapHint();
    });
  });

  function updateLeapHint() {
    var y = parseInt($('f-ly').value, 10);
    var m = parseInt($('f-lm').value, 10);
    var leapBox = $('f-leap'), hint = $('leap-hint');
    if (!y || y < 1900 || y > 2100) { hint.textContent = ''; leapBox.disabled = true; return; }
    var lm = E.leapMonthOf(y);
    if (lm === 0) {
      hint.textContent = '该年（农历 ' + y + ' 年）无闰月。';
      leapBox.disabled = true; leapBox.checked = false;
    } else if (lm === m) {
      hint.textContent = '该年闰' + m + '月：若出生在闰月，请勾选「闰月」。';
      leapBox.disabled = false;
    } else {
      hint.textContent = '该年闰' + lm + '月，与所选月份无关，无需勾选。';
      leapBox.disabled = true; leapBox.checked = false;
    }
  }
  $('f-ly').addEventListener('change', updateLeapHint);
  $('f-lm').addEventListener('change', updateLeapHint);

  // ---------- 渲染 ----------
  function renderFlags(pan) {
    var box = $('flags-box');
    if (!pan.flags.length) {
      box.innerHTML = '<div class="ok-card">排盘层无存疑提示：双口径一致，未临节气与时辰边界。</div>';
      return;
    }
    var html = '<div class="flags-card"><h2>先核对：本盘有存疑提示</h2>' +
      '<p>下面几处数据落在容易排错的位置。时柱一字之差，后面的断语全变，请先向家人核实再往下看。</p><ul>';
    pan.flags.forEach(function (f) {
      html += '<li><b>' + esc(f.type) + '</b>：' + esc(f.detail) + '</li>';
    });
    html += '</ul>';
    var hasDual = pan.flags.some(function (f) { return f.type === '双口径时柱不一致'; });
    if (hasDual) {
      html += '<p>钟表时口径四柱：<b>' + esc([pan.clock_pillars.year, pan.clock_pillars.month, pan.clock_pillars.day, pan.clock_pillars.hour].join(' ')) +
        '</b>；真太阳时口径四柱：<b>' + esc([pan.pillars.year, pan.pillars.month, pan.pillars.day, pan.pillars.hour].join(' ')) +
        '</b>。本页按真太阳时口径排（默认），如需按钟表时口径，可调整出生地经度或在此核对后重排。</p>';
    }
    html += '</div>';
    box.innerHTML = html;
  }

  function renderPillars(pan) {
    var ann = R.annotateColumns(pan.day_master, pan.columns);
    var kwY = pan.kongwang.by_year_pillar, kwD = pan.kongwang.by_day_pillar;
    var html = '';
    COLS.forEach(function (pair) {
      var key = pair[0], col = pan.columns[key];
      var stems = ann[key];
      html += '<div class="pillar' + (key === 'day' ? ' day' : '') + '">';
      html += '<div class="p-name">' + pair[1] + '</div>';
      html += '<div class="p-gan">' + esc(col.gan) + '</div>';
      html += '<div class="p-ss">' + esc(stems[0].shishen) + '</div>';
      html += '<div class="p-zhi">' + esc(col.zhi) + '</div>';
      html += '<div class="p-cg">';
      col.canggan.forEach(function (cg, i) {
        html += '<div>' + esc(cg.gan) + ' ' + esc(stems[i + 1].shishen) + ' <span class="qi">（' + esc(cg.qi) + '）</span></div>';
      });
      html += '</div>';
      html += '<div class="p-extra">纳音 ' + esc(col.nayin) + '<br>长生 ' + esc(col.changsheng_by_day) + '</div>';
      var kw = [];
      if (kwY.indexOf(col.zhi) >= 0) kw.push('年旬空亡');
      if (kwD.indexOf(col.zhi) >= 0) kw.push('日旬空亡');
      if (kw.length) html += '<span class="kw-badge">' + esc(kw.join(' · ')) + '</span>';
      html += '</div>';
    });
    $('pillars').innerHTML = html;
    $('kw-line').innerHTML = '空亡：按年柱旬空为 <b>' + esc(kwY.join('、')) + '</b>，按日柱旬空为 <b>' + esc(kwD.join('、')) + '</b>。';
  }

  function renderDayun(pan) {
    var info = pan.dayun.info;
    $('dayun-info').innerHTML = '大运<b>' + esc(info.direction) + '</b>，<b>' + info.qiyun_age_years + ' 岁 ' + info.qiyun_age_months +
      ' 个月</b>起运（' + esc(info.start_date) + ' 起，交节距离 ' + info.jie_distance_days + ' 天，三天折一岁）。';
    var html = '';
    pan.dayun.steps.forEach(function (s, i, arr) {
      var end = (i + 1 < arr.length) ? arr[i + 1].start_year - 1 : s.start_year + 9;
      html += '<div class="step"><div class="dy-pillar">' + esc(s.pillar) + '</div>' +
        '<div class="dy-years">' + s.start_year + '–' + end + ' 年</div>' +
        '<div class="dy-age">' + s.start_age + ' 岁起</div></div>';
    });
    $('dayun').innerHTML = html;
  }

  function renderWangshai(pan) {
    var ws = R.scoreWangshai(pan.pillars);
    var ratioPct = (ws.same_party_ratio * 100).toFixed(1);
    $('ws-summary').innerHTML = '帮身（同党）<b>' + ws.totals['同党'].toFixed(1) + ' 分</b>，耗身（异党）<b>' +
      ws.totals['异党'].toFixed(1) + ' 分</b>，同党占比 <b>' + ratioPct + '%</b>，定档 <b>「' + esc(ws.band) +
      '」</b>，判定 <b>' + esc(ws.verdict) + '</b>。权重：' + esc(ws.weights_version) + '，藏干全算，一个不落。';
    $('ratio-fill').style.width = ratioPct + '%';
    var tb = $('ledger').querySelector('tbody');
    var html = '';
    ws.ledger.forEach(function (e) {
      html += '<tr><td>' + esc(e['来源']) + '</td><td>' + esc(e['干']) + '</td><td>' + esc(e['十神']) +
        '</td><td class="' + (e['党'] === '同党' ? 'same' : '') + '">' + esc(e['党']) + '</td><td>' +
        e['基础分'].toFixed(1) + '</td><td>×' + e['位置倍率'] + '</td><td>' + e['得分'].toFixed(1) +
        '</td><td>' + esc(e['备注']) + '</td></tr>';
    });
    tb.innerHTML = html;
    var intent = R.step2DayGanIntent(pan.pillars).result;
    $('intent-line').innerHTML = '第二步 · 日干意向：日主 ' + esc(intent.day_gan) + ' 为' + esc(intent.day_gan_yinyang) +
      '，意向<b>' + esc(intent.intent) + '</b>，合的对象是 ' + esc(intent.he_partner) + '（' + esc(intent.partner_shishen) + '），' +
      (intent.he_to ? '天干已合到。' : '天干未见合到，只在结构上有这个意向。') +
      (intent.contended_by.length ? '注意：对象同时被 ' + intent.contended_by.map(function (c) { return esc(c.gan); }).join('、') + ' 争合。' : '');
    return ws;
  }

  function mdToHtml(md) {
    var lines = md.split('\n'), html = '', inList = false;
    function closeList() { if (inList) { html += '</ul>'; inList = false; } }
    lines.forEach(function (line) {
      if (/^# /.test(line)) { closeList(); html += '<p class="meta-line">' + esc(line.slice(2)) + '</p>'; }
      else if (/^## /.test(line)) { closeList(); html += '<h3>' + esc(line.slice(3)) + '</h3>'; }
      else if (/^- /.test(line)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + esc(line.slice(2)) + '</li>';
      } else if (line.trim() === '') { closeList(); }
      else { closeList(); html += '<p>' + esc(line) + '</p>'; }
    });
    closeList();
    return html;
  }

  function renderBook(bookId) {
    currentBook = bookId;
    document.querySelectorAll('.book-tab').forEach(function (t) {
      var on = t.getAttribute('data-book') === bookId;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    var book = REP.BOOKS[bookId];
    if (book.pending) {
      currentMd = '';
      $('report-check').innerHTML = '合盘册：规则待补，本期不开放生成。';
      $('report').innerHTML = '<p class="pending-note">合盘册（规则待补）：合盘要看两个人的盘如何互动，双人合盘规则尚未定版。' +
        '本期只留入口，不出报告——宁可空着，也不编。</p>';
      $('btn-print').disabled = true;
      $('btn-md').disabled = true;
      return;
    }
    $('btn-print').disabled = false;
    $('btn-md').disabled = false;
    var md = REP.generateBook(currentPan, currentCodename, bookId, { sampleTag: '' });
    currentMd = md;
    var v = REP.validateBook(md, currentPan, bookId);
    $('report-check').innerHTML = v.ok
      ? '本册（' + esc(book.title) + '）已过自动校验：年份与大运逐字对应、流年干支复算无误、无禁忌表述、健康声明齐全。'
      : '校验未过：' + v.violations.map(esc).join('；');
    $('report').innerHTML = mdToHtml(md);
  }

  function renderReport(pan, codename) {
    currentPan = pan;
    currentCodename = codename;
    renderBook('full');
  }

  var bookTabs = Array.prototype.slice.call(document.querySelectorAll('.book-tab'));
  function activateTab(t, scroll) {
    if (!currentPan) return;
    renderBook(t.getAttribute('data-book'));
    if (scroll) $('report-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  bookTabs.forEach(function (t) {
    t.setAttribute('aria-selected', t.getAttribute('data-book') === currentBook ? 'true' : 'false');
    t.tabIndex = t.getAttribute('data-book') === currentBook ? 0 : -1;
    t.addEventListener('click', function () { activateTab(t, true); });
  });
  // 页签键盘模式（role=tablist 应有之义）：方向键移动焦点并激活，Home/End 跳首尾。
  // 此前只有 click 监听，方向键按了焦点不动——与「方向键无焦点移动」的报告症状一致。
  document.querySelector('.book-tabs').addEventListener('keydown', function (ev) {
    var idx = bookTabs.indexOf(document.activeElement);
    if (idx < 0) return;
    var next = -1;
    if (ev.key === 'ArrowRight') next = (idx + 1) % bookTabs.length;
    else if (ev.key === 'ArrowLeft') next = (idx - 1 + bookTabs.length) % bookTabs.length;
    else if (ev.key === 'Home') next = 0;
    else if (ev.key === 'End') next = bookTabs.length - 1;
    if (next < 0) return;
    ev.preventDefault();
    bookTabs[next].focus();
    activateTab(bookTabs[next], false);
  });

  // ---------- 提交 ----------
  $('pan-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    try {
      var y, mo, d;
      if (calType() === 'lunar') {
        var ly = parseInt($('f-ly').value, 10), lm = parseInt($('f-lm').value, 10), ld = parseInt($('f-ld').value, 10);
        if (!ly || !lm || !ld) throw new Error('农历年月日没有填全。');
        var conv = E.lunarToSolar(ly, lm, ld, $('f-leap').checked && !$('f-leap').disabled);
        y = conv.year; mo = conv.month; d = conv.day;
      } else {
        var dv = $('f-date').value;
        if (!dv) throw new Error('出生日期没有填。');
        var p = dv.split('-'); y = +p[0]; mo = +p[1]; d = +p[2];
      }
      var tv = $('f-time').value;
      if (!tv) throw new Error('出生时间没有填。');
      var tp = tv.split(':'); var hh = +tp[0], mi = +tp[1];
      var gender = document.querySelector('input[name="gender"]:checked').value;
      var lon;
      if (citySel.value === 'manual') {
        lon = parseFloat($('f-lon').value);
        if (isNaN(lon)) throw new Error('选了手动经度但没填数值。');
      } else { lon = parseFloat(citySel.value); }
      var codename = $('f-name').value.trim() || '命主';
      var pan = E.paipan(y, mo, d, hh, mi, gender, lon, true, $('f-zi').value);

      // 纪年标注：年柱与时柱全用引擎实算结果（含立春界、真太阳时），不自算。
      var calYearIdx = ((y - 4) % 60 + 60) % 60;
      var calYearPillar = E.GAN[calYearIdx % 10] + E.ZHI[calYearIdx % 12];
      var hourZhi = pan.pillars.hour.charAt(1);
      var eraHtml = '干支纪年 <b>' + esc(pan.pillars.year) + '年</b><span class="era-sep">◆</span>' +
        '时柱 <b>' + esc(pan.pillars.hour) + '</b> · <b>' + esc(hourZhi) + '时</b>（真太阳时）';
      if (calYearPillar !== pan.pillars.year) {
        eraHtml += '<span class="era-note">出生在立春之前，年柱以立春为界，按上一干支年计（公历 ' + y + ' 年年初）</span>';
      }
      $('era-line').innerHTML = eraHtml;

      var lunar = E.solarToLunar(y, mo, d);
      $('meta-line').innerHTML = '钟表时间 <b>' + esc(pan.input.clock_time) + '</b>（农历 ' + lunar.year + ' 年' +
        (lunar.isLeap ? '闰' : '') + lunar.month + '月' + lunar.day + '日）→ 真太阳时 <b>' + esc(pan.solar_time) +
        '</b>（校正 ' + (pan.solar_correction_minutes >= 0 ? '+' : '') + pan.solar_correction_minutes + ' 分钟，经度 ' +
        pan.input.longitude + '）。日主 <b>' + esc(pan.day_master) + '</b>，子时口径：' +
        (pan.input.zi_rule === 'late_advance' ? '晚子时换日' : '全子时不换日') + '。';

      renderFlags(pan);
      renderPillars(pan);
      renderDayun(pan);
      renderWangshai(pan);
      renderReport(pan, codename);
      $('result').hidden = false;
      $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      $('result').hidden = false;
      $('flags-box').innerHTML = '<div class="flags-card"><h2>先停一下</h2><p>' + esc(err.message || err) + '</p></div>';
      $('flags-box').scrollIntoView({ behavior: 'smooth' });
    }
  });

  $('btn-print').addEventListener('click', function () {
    if (!currentMd) return;
    document.body.classList.add('printing-book');
    window.print();
    setTimeout(function () { document.body.classList.remove('printing-book'); }, 500);
  });
  $('btn-md').addEventListener('click', function () {
    if (!currentMd) return;
    var blob = new Blob([currentMd], { type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (($('site-name').getAttribute('data-name') || '命书')) + '-' + REP.BOOKS[currentBook].title + '.md';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  });
})();
