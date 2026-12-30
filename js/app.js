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
        var p = sc.mid.split(':');
        $('f-th').value = p[0];
        $('f-tm').value = p[1];
        updateShichen();
      });
      bar.appendChild(b);
      scChips.push(b);
    });
  })();
  function timeValue() {
    var h = $('f-th').value, m = $('f-tm').value;
    if (h === '' || m === '') return '';
    return h + ':' + m;
  }
  function updateShichen() {
    var tv = timeValue();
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
  $('f-th').addEventListener('change', updateShichen);
  $('f-tm').addEventListener('change', updateShichen);
  updateShichen();
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ---------- 表单初始化 ----------
  function fillSelect(sel, from, to, labelFn, keep) {
    var prev = keep ? sel.value : '';
    while (sel.options.length > 1) sel.remove(1);
    for (var v = from; v <= to; v++) {
      var o = document.createElement('option');
      o.value = (v < 10 ? '0' : '') + v;
      o.textContent = labelFn(v);
      sel.appendChild(o);
    }
    if (prev) sel.value = prev;
  }
  fillSelect($('f-sy'), 1900, 2100, function (v) { return v + ' 年'; });
  fillSelect($('f-ly'), 1900, 2100, function (v) { return v + ' 年'; });
  fillSelect($('f-sm'), 1, 12, function (v) { return v + ' 月'; });
  fillSelect($('f-ld'), 1, 30, function (v) { return v + ' 日'; });
  fillSelect($('f-th'), 0, 23, function (v) { return v + ' 时'; });
  fillSelect($('f-tm'), 0, 59, function (v) { return (v < 10 ? '0' : '') + v + ' 分'; });
  function rebuildSolarDays() {
    var y = parseInt($('f-sy').value, 10), m = parseInt($('f-sm').value, 10);
    var days = (y && m) ? new Date(y, m, 0).getDate() : 31;
    fillSelect($('f-sd'), 1, days, function (v) { return v + ' 日'; }, true);
  }
  rebuildSolarDays();
  $('f-sy').addEventListener('change', rebuildSolarDays);
  $('f-sm').addEventListener('change', rebuildSolarDays);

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
    var manual = citySel.value === 'manual';
    $('lon-field').hidden = !manual;
    if (manual) $('adv-box').open = true;
  });

  function calType() {
    return document.querySelector('input[name="caltype"]:checked').value;
  }
  document.querySelectorAll('input[name="caltype"]').forEach(function (r) {
    r.addEventListener('change', function () {
      var lunar = calType() === 'lunar';
      $('solar-fields').hidden = lunar;
      $('lunar-fields').hidden = !lunar;
      $('f-sy').required = !lunar;
      $('f-sm').required = !lunar;
      $('f-sd').required = !lunar;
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
      hint.textContent = '这一年没有闰月。';
      leapBox.disabled = true; leapBox.checked = false;
    } else if (lm === m) {
      hint.textContent = '这一年闰' + m + '月：生在闰月就把上面勾上。';
      leapBox.disabled = false;
    } else {
      hint.textContent = '这一年闰' + lm + '月，跟你选的月份无关，不用勾。';
      leapBox.disabled = true; leapBox.checked = false;
    }
  }
  $('f-ly').addEventListener('change', updateLeapHint);
  $('f-lm').addEventListener('change', updateLeapHint);

  // ---------- 渲染 ----------
  function renderFlags(pan) {
    var box = $('flags-box');
    if (!pan.flags.length) { box.innerHTML = ''; return; }
    var html = '<div class="flags-card"><h2>先核对一件事</h2>' +
      '<p>你填的出生时间正好在交界上，差一点就是另一个盘。先跟家里核对准了，再往下看。</p>';
    var hasDual = pan.flags.some(function (f) { return f.type === '双口径时柱不一致'; });
    if (hasDual) {
      html += '<p>按钟表时排：<b>' + esc([pan.clock_pillars.year, pan.clock_pillars.month, pan.clock_pillars.day, pan.clock_pillars.hour].join(' ')) +
        '</b>；按真太阳时排：<b>' + esc([pan.pillars.year, pan.pillars.month, pan.pillars.day, pan.pillars.hour].join(' ')) +
        '</b>。下面漫画讲的是真太阳时这一盘。</p>';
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
      '」</b>，判定 <b>' + esc(ws.verdict) + '</b>。';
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

  // ---------- 漫画（结果首屏：小衡讲盘 · 动态版） ----------
  // 母版为无字底图（assets/comic/），全部文字由本层按 compose.py 标定坐标以 HTML 叠加；
  // 数字与结论取规则引擎真实输出；定性/看财/姻缘格的台词取引擎断事模块的大白话断语原文
  // （整句取舍、逐字不改），其余格为结构叙述。动画全部由代码驱动（逐格推进、镜头推拉、
  // 卷轴展开、秤梁旋转、路线点亮、气泡打字机、小衡眨眼/呼吸/说话），零 per-user 图片生成。
  var EL_OF = { '甲': '木', '乙': '木', '丙': '火', '丁': '火', '戊': '土', '己': '土', '庚': '金', '辛': '金', '壬': '水', '癸': '水' };
  var LU_OF = { '甲': '寅', '乙': '卯', '丙': '巳', '丁': '午', '戊': '巳', '己': '午', '庚': '申', '辛': '酉', '壬': '亥', '癸': '子' };
  var CP_H = { p01: 578, p02: 569, p03: 578, p04: 459, p05: 402, p06: 420, p07: 429, p08: 561, p09: 565, p10: 565, p11: 512, p12: 512, p13: 512, p14: 512 };
  var CP_BUB = {
    p01: [831, 69, 1059, 183], p02: [828, 63, 1059, 180], p03: [192, 78, 369, 165],
    p04: [969, 57, 1125, 159], p06: [144, 51, 309, 150], p07: [98, 24, 302, 144],
    p08: [1020, 63, 1248, 198], p10: [1002, 39, 1251, 186],
    p11: [380, 16, 592, 136], p12: [828, 36, 1064, 172], p13: [128, 20, 356, 140], p14: [924, 40, 1128, 156]
  };
  // 打字机文本登记表：cpBub/cpNarr 每登记一段，renderComic 末尾按序号回填
  var CP_TEXTS = [];
  // 格记录表：strip 与电影模式共用同一批格内 HTML，各自包一层 figure
  var CP_PANELS = [];
  function fs(x) { var s = (Math.round(x * 100) / 100).toFixed(2); return s.slice(-1) === '0' ? s.slice(0, -1) : s; }
  function cpFigure(id, inner, attrs, extraCls) {
    return '<figure class="cp' + (extraCls ? ' ' + extraCls : '') + '" data-pid="' + id + '"' + (attrs ? ' ' + attrs : '') +
      ' style="aspect-ratio:1408/' + CP_H[id] + '">' +
      '<img class="base" src="assets/comic/' + id + '.png" alt="" loading="lazy">' + inner + '</figure>';
  }
  function cpPanel(id, inner, attrs) {
    CP_PANELS.push({ pid: id, inner: inner, attrs: attrs || '' });
    return cpFigure(id, inner, attrs, '');
  }
  function cpBub(id, lines) {
    var b = CP_BUB[id], H = CP_H[id], t = CP_TEXTS.length;
    CP_TEXTS.push({ lines: lines });
    return '<div class="cp-bub" style="left:' + (b[0] / 1408 * 100) + '%;top:' + (b[1] / H * 100) +
      '%;width:' + ((b[2] - b[0]) / 1408 * 100) + '%;height:' + ((b[3] - b[1]) / H * 100) + '%"><span data-t="' + t + '">' +
      lines.map(esc).join('<br>') + '</span></div>';
  }
  function cpNarr(id, lines, y, sub) {
    var t = CP_TEXTS.length;
    CP_TEXTS.push({ lines: lines });
    return '<div class="cp-narr" style="top:' + (y / CP_H[id] * 100) + '%"><span class="cp-narr-main" data-t="' + t + '">' +
      lines.map(esc).join('<br>') + '</span>' +
      (sub ? '<span class="cp-narr-sub">' + esc(sub) + '</span>' : '') + '</div>';
  }
  // 断语原文分行：只在标点处断行、整句取舍，逐字不改（打字机与成稿都用同一份）
  function splitLines(text, maxLen) {
    var lines = [], cur = '';
    for (var i = 0; i < text.length; i++) {
      cur += text[i];
      if (cur.length >= maxLen && '。；，、：—'.indexOf(text[i]) >= 0) { lines.push(cur); cur = ''; }
      else if (cur.length >= maxLen + 7) { lines.push(cur); cur = ''; }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function splitSentences(text) { return text.match(/[^。]+。?/g) || [text]; }
  function pickBubbleLines(texts, maxLines, maxLen) {
    var out = [];
    for (var i = 0; i < texts.length; i++) {
      if (!texts[i]) continue;
      var sents = splitSentences(texts[i]);
      for (var j = 0; j < sents.length; j++) {
        var ls = splitLines(sents[j], maxLen);
        if (out.length && out.length + ls.length > maxLines) return out;
        out = out.concat(ls);
        if (out.length >= maxLines) return out;
      }
    }
    return out;
  }
  function cpChip(x, y, id, text) {
    return '<div class="cp-chip" style="left:' + (x / 1408 * 100) + '%;top:' + (y / CP_H[id] * 100) + '%">' + esc(text) + '</div>';
  }
  function ledgerFind(ws, srcPrefix, note) {
    for (var i = 0; i < ws.ledger.length; i++) {
      var e = ws.ledger[i];
      if (e['来源'].indexOf(srcPrefix) === 0 && e['备注'] === note) return e;
    }
    return null;
  }
  function partyGroups(ws, party) {
    var groups = {}, order = [];
    ws.ledger.forEach(function (e) {
      if (e['党'] !== party) return;
      var g = groups[e['十神']];
      if (!g) { g = groups[e['十神']] = { ss: e['十神'], gans: [], score: 0 }; order.push(g); }
      if (g.gans.indexOf(e['干']) < 0) g.gans.push(e['干']);
      g.score += e['得分'];
    });
    return order.sort(function (a, b) { return b.score - a.score; });
  }
  function fitComicText(root) {
    root.querySelectorAll('.cp-bub').forEach(function (b) {
      var span = b.firstElementChild, size = 2.9, guard = 0;
      b.style.fontSize = size + 'cqw';
      while (guard++ < 18 && size > 1.3 &&
             (span.scrollWidth > b.clientWidth * 0.94 || span.scrollHeight > b.clientHeight * 0.92)) {
        size = Math.round((size - 0.1) * 10) / 10;
        b.style.fontSize = size + 'cqw';
      }
    });
  }

  function renderComic(pan, codename) {
    mvStopClock();
    CP_TEXTS = [];
    CP_PANELS = [];
    var steps = R.runSteps(pan.pillars);
    var ws = steps[0].result, intent = steps[1].result;
    var ds = R.runDuanshi(pan);
    var dm = pan.day_master;
    var ratio = ws.same_party_ratio;
    var pct = (Math.round(ratio * 1000) / 10).toString();
    var diffPct = (Math.round((1 - ratio) * 1000) / 10).toString();
    var out = [];

    // 1 迎客
    out.push(cpPanel('p01',
      cpNarr('p01', ['第一集　' + (dm === '甲' ? '一棵大树的账' : dm + '的账')], 22, codename) +
      cpBub('p01', ['客官里面请，', '我是小衡。'])));
    // 2 四柱卷轴（贴字坐标沿 compose.py 标定：字牌中心与柱名落点）
    var centers = [[1005, 392], [872, 424], [738, 455], [600, 468]];
    var labelXY = [[1062, 452], [928, 476], [793, 498], [660, 518]];
    var scrollHtml = '';
    COLS.forEach(function (pair, i) {
      var col = pan.columns[pair[0]];
      scrollHtml += '<div class="cp-tile' + (pair[0] === 'day' ? ' day' : '') + '" style="--i:' + i + ';left:' +
        ((centers[i][0] - 90) / 1408 * 100) + '%;top:' + ((centers[i][1] - 112) / 569 * 100) + '%">' +
        esc(col.gan) + '<br>' + esc(col.zhi) + '</div>';
      scrollHtml += '<div class="cp-plab" style="--i:' + i + ';left:' + (labelXY[i][0] / 1408 * 100) + '%;top:' +
        (labelXY[i][1] / 569 * 100) + '%">' + pair[1] + '</div>';
    });
    out.push(cpPanel('p02', scrollHtml +
      cpBub('p02', ['四柱摆开——', '日主' + dm + '，', dm === '甲' ? '就是树本人。' : '先认准本人。'])));
    // 3 日主定性（p11）：台词取断事·日主定性大白话首段（整句取舍）
    out.push(cpPanel('p11',
      cpNarr('p11', ['先看日主'], 18) +
      cpBub('p11', pickBubbleLines([ds.rizhu.plain[0]], 5, 12))));
    // 甲木象（现成母版仅甲木可用）
    if (dm === '甲') out.push(cpPanel('p03', cpBub('p03', ['甲木，就是', '一棵大树。'])));
    // 4 旺衰开题＋同党/异党比例条（按占比重绘）
    var bar = '<div class="cp-bar"><div class="cp-bar-fill same" style="width:' + (ratio * 100) + '%"></div>' +
      '<div class="cp-bar-fill diff" style="width:' + ((1 - ratio) * 100) + '%"></div>' +
      '<span class="cp-bar-lab l">同党 ' + pct + '%</span><span class="cp-bar-lab r">异党 ' + diffPct + '%</span></div>';
    out.push(cpPanel('p04',
      cpNarr('p04', ['第一步　看旺衰'], 20) +
      cpBub('p04', ['旺不旺，', '看两队人马。']) + bar));
    // 5 同党队（木牌写同党最重的两组：左印星、右比劫，缺位按得分补）
    var same = partyGroups(ws, '同党');
    var yin = null, bijie = null, rest = [];
    same.forEach(function (g) {
      if ((g.ss === '正印' || g.ss === '偏印') && !yin) yin = g;
      else if ((g.ss === '比肩' || g.ss === '劫财') && !bijie) bijie = g;
      else rest.push(g);
    });
    var leftG = yin || rest.shift() || null;
    var rightG = bijie || rest.shift() || null;
    function sign(g, cx) {
      if (!g) return '';
      var cat = (g.ss === '正印' || g.ss === '偏印') ? '印星' : g.ss;
      return '<div class="cp-sign" style="left:' + (cx / 1408 * 100) + '%;top:' + (272 / 402 * 100) + '%">' +
        esc(cat + ' · ' + g.gans.join('') + EL_OF[g.gans[0]]) + '</div>';
    }
    out.push(cpPanel('p05',
      cpNarr('p05', ['同党：生身的、帮身的'], 18) + sign(leftG, 792) + sign(rightG, 1225)));
    // 6 月令
    var mz = pan.pillars.month.charAt(1);
    var mBenqi = ledgerFind(ws, '月支', mz + '本气');
    out.push(cpPanel('p06',
      cpBub('p06', [mz + '月出生，', '月令分量翻倍。']) +
      (mBenqi ? cpChip(24, 352, 'p06', '月令' + mz + '中' + mBenqi['干'] + EL_OF[mBenqi['干']] + ' · ' + fs(mBenqi['得分']) + ' 分') : '')));
    // 7 坐下（是禄地才落「禄」字与禄台词）
    var dz = pan.pillars.day.charAt(1);
    var dBenqi = ledgerFind(ws, '日支', dz + '本气');
    var isLu = LU_OF[dm] === dz;
    var sitLines = isLu
      ? ['坐下是' + dz + '，', '日主的禄地，', '根扎得深。']
      : ['坐下是' + dz + '，', (dBenqi ? dBenqi['十神'] : '') + '坐镇，', '分量仅次于月令。'];
    out.push(cpPanel('p07',
      cpBub('p07', sitLines) +
      (isLu ? '<div class="cp-lu">禄</div>' : '') +
      (dBenqi ? cpChip(600, 368, 'p07', '坐下' + dz + '中' + dBenqi['干'] + EL_OF[dBenqi['干']] + ' · ' + fs(dBenqi['得分']) + ' 分') : '')));
    // 8 异党（账本得分最重的两位，台词按十神定义）
    var diffTop = [], seenGan = {};
    ws.ledger.filter(function (e) { return e['党'] === '异党'; })
      .slice().sort(function (a, b) { return b['得分'] - a['得分']; })
      .forEach(function (e) {
        if (diffTop.length < 2 && !seenGan[e['干']]) { seenGan[e['干']] = 1; diffTop.push(e); }
      });
    var ACT = { '食神': '泄气', '伤官': '泄气', '正财': '是财', '偏财': '是财', '正官': '压身', '偏官': '压身' };
    var diffLines = ['对面这队人马：'];
    diffTop.forEach(function (e, i) {
      diffLines.push(e['干'] + EL_OF[e['干']] + (ACT[e['十神']] || '') + (i === diffTop.length - 1 ? '。' : '，'));
    });
    out.push(cpPanel('p08', cpBub('p08', diffLines)));
    // 9 秤定格：母版原图三层切片（梁/左盘/右盘）按引擎占比动起来——
    // 梁绕支点（57.3%, 9.8%）旋转 ang，两盘竖移同量（链长不变、盘面不倾），
    // ang 与 dy 全部由 ratio 现算，动画终点就是引擎占比，不演假数。
    var beamAng = Math.max(-9, Math.min(9, (0.5 - ratio) * 24));
    var beamDy = -Math.sin(beamAng * Math.PI / 180) * 68.0; // 左盘竖移（%格高），右盘取反
    var beamFx =
      '<img class="cp-fx cp-fx-pan cp-fx-panl" src="assets/comic/p09.png" alt="" aria-hidden="true" style="--dy:' + beamDy.toFixed(2) + '%">' +
      '<img class="cp-fx cp-fx-pan cp-fx-panr" src="assets/comic/p09.png" alt="" aria-hidden="true" style="--dy:' + (-beamDy).toFixed(2) + '%">' +
      '<img class="cp-fx cp-fx-beam" src="assets/comic/p09.png" alt="" aria-hidden="true" style="--ang:' + beamAng.toFixed(2) + 'deg">';
    out.push(cpPanel('p09', beamFx +
      '<div class="cp-banner"><div class="cp-banner-1">同党 ' + fs(ws.totals['同党']) + ' 分 对 异党 ' + fs(ws.totals['异党']) + ' 分</div>' +
      '<div class="cp-banner-2">同党占比 ' + pct + '% —— 定档 · ' + esc(ws.band) + '</div></div>',
      'data-beam-deg="' + beamAng.toFixed(2) + '" data-beam-ratio="' + ratio + '"'));
    // 10 看财（p12）：台词取断事·看财大白话（整句取舍），第二步意向降为数据牌
    out.push(cpPanel('p12',
      cpNarr('p12', ['看财'], 20) +
      cpBub('p12', pickBubbleLines([ds.wealth.plain[0], ds.wealth.plain[1]], 6, 12)) +
      cpChip(24, 452, 'p12', '意向' + intent.intent + ' · 找' + intent.he_partner + '（' + intent.partner_shishen + '）' +
        (intent.he_to ? ' · 已合到' : ' · 未合到'))));
    // 11 姻缘（p13）：台词取断事·姻缘大白话——早晚断与五种情况对号（整句取舍），校准句作旁白小字
    var mCase = null, mZaowan = null;
    ds.marriage.plain.forEach(function (s) {
      if (!mZaowan && s.indexOf('早晚给你钉死') === 0) mZaowan = s;
      if (!mCase && s.indexOf('五种情况给你对号') === 0) mCase = s;
    });
    out.push(cpPanel('p13',
      cpNarr('p13', ['姻缘这一章'], 20, '以上全是盘面。盘面如此，实情待校准。') +
      cpBub('p13', pickBubbleLines([mZaowan, mCase], 6, 12))));
    // 12 大运路线（新母版 p14）
    var info = pan.dayun.info;
    var nowYear = new Date().getFullYear(), curStep = null;
    pan.dayun.steps.forEach(function (s, i, arr) {
      var end = (i + 1 < arr.length) ? arr[i + 1].start_year - 1 : s.start_year + 9;
      if (nowYear >= s.start_year && nowYear <= end) curStep = s;
    });
    var dyLines = ['大运' + info.direction + '，',
      info.qiyun_age_years + ' 岁 ' + info.qiyun_age_months + ' 个月起运，',
      curStep ? '现在走' + curStep.pillar + '运。'
        : (nowYear < pan.dayun.steps[0].start_year ? '现在还没起运。'
          : '现在走' + pan.dayun.steps[pan.dayun.steps.length - 1].pillar + '运。')];
    // 路线站点条：前五步逐站亮起（--d 按站序递增），当前步金标
    var stations = pan.dayun.steps.slice(0, 5).map(function (s, i) {
      var isNow = curStep === s;
      return '<div class="cp-station' + (isNow ? ' now' : '') + '"><span class="dot" style="--d:' + (0.4 + i * 0.5).toFixed(1) + 's"></span>' +
        '<span class="st-lab">' + esc(s.pillar) + (isNow ? ' · 现在' : '') + '</span>' +
        '<span class="st-yrs">' + s.start_year + ' 年起 · ' + s.start_age + ' 岁</span></div>';
    }).join('');
    out.push(cpPanel('p14',
      cpNarr('p14', ['大运路线'], 20) + cpBub('p14', dyLines) +
      '<div class="cp-route">' + stations + '</div>'));
    // 13 收尾
    out.push(cpPanel('p10',
      cpBub('p10', ['先把定档记住：', ws.band + '。', '细账往下翻。']) +
      '<div class="cp-end">本集完</div><div class="cp-free">测试期间免费</div>'));

    $('comic').innerHTML = out.join('');
    fitComicText($('comic'));
    buildMovieScenes();
    initComicReader();
    initMoviePlayer();
    applyMode();
  }

  // ---------- 动态漫画阅读器：逐格推进 / 全集长条 / 减动效 ----------
  var comicAnim = {
    mode: 'movie', reduced: false, panels: [], active: -1,
    typing: false, typeTimer: null, typeTarget: null, observer: null
  };
  function guideEl() { return $('guide'); }
  function guideTalk(on) {
    var g = guideEl();
    if (g) g.classList.toggle('talking', !!on && !comicAnim.reduced);
  }
  function setFullText(el, lines) {
    el.innerHTML = lines.map(esc).join('<br>');
  }
  function stashPanelTexts() {
    document.querySelectorAll('#comic [data-t]').forEach(function (el) {
      el.textContent = '';
    });
  }
  function restorePanelTexts(panel) {
    panel.querySelectorAll('[data-t]').forEach(function (el) {
      setFullText(el, CP_TEXTS[+el.getAttribute('data-t')].lines);
    });
  }
  function updateProgress() {
    var n = comicAnim.panels.length, a = comicAnim.active;
    var txt, btn = $('btn-next');
    if (comicAnim.mode === 'movie') {
      $('comic-progress').textContent = '电影模式 · 全长约 ' + Math.round(MV.total) + ' 秒';
      if (btn) btn.hidden = true;
      return;
    }
    if (comicAnim.mode === 'strip' || comicAnim.reduced) {
      txt = '全集 · 共 ' + n + ' 格';
    } else {
      txt = '逐格阅读 · 第 ' + Math.max(1, a + 1) + ' / ' + n + ' 格';
    }
    $('comic-progress').textContent = txt;
    if (btn) {
      $('next-count').textContent = a >= 0 && a < n - 1 ? ' · ' + (a + 2) + ' / ' + n : '';
      btn.hidden = comicAnim.mode !== 'step' || comicAnim.reduced || a >= n - 1;
    }
  }
  function finishTyping() {
    if (!comicAnim.typing) return;
    clearInterval(comicAnim.typeTimer);
    comicAnim.typing = false;
    guideTalk(false);
    if (comicAnim.typeTarget) restorePanelTexts(comicAnim.typeTarget);
    comicAnim.typeTarget = null;
  }
  // 自动推进的闸门：一格没讲完（打字中）不进下一格；上一格被滚过半屏才放行。
  function maybeAutoAdvance() {
    if (comicAnim.mode !== 'step' || comicAnim.reduced || comicAnim.typing) return;
    var next = comicAnim.active + 1;
    if (next < 1 || next >= comicAnim.panels.length) return;
    var prev = comicAnim.panels[comicAnim.active], nxt = comicAnim.panels[next];
    if (!prev || !nxt) return;
    var pr = prev.getBoundingClientRect(), nr = nxt.getBoundingClientRect();
    var vh = window.innerHeight || 800;
    if (pr.bottom < vh * 0.5 && nr.top < vh * 0.95) activatePanel(next, false);
  }
  function typePanelTexts(panel, idx) {
    var els = Array.prototype.slice.call(panel.querySelectorAll('[data-t]'));
    if (!els.length) { setTimeout(maybeAutoAdvance, 350); return; }
    var qi = 0;
    comicAnim.typing = true;
    guideTalk(true);
    function next() {
      if (qi >= els.length) { comicAnim.typing = false; guideTalk(false); maybeAutoAdvance(); return; }
      var el = els[qi++], lines = CP_TEXTS[+el.getAttribute('data-t')].lines;
      var full = lines.join('\n'), i = 0;
      comicAnim.typeTarget = panel;
      clearInterval(comicAnim.typeTimer);
      comicAnim.typeTimer = setInterval(function () {
        i += 3;
        el.innerHTML = full.slice(0, i).split('\n').map(esc).join('<br>');
        if (i >= full.length) { clearInterval(comicAnim.typeTimer); next(); }
      }, 24);
    }
    next();
  }
  function activatePanel(idx, scroll) {
    if (idx <= comicAnim.active || idx >= comicAnim.panels.length) return;
    finishTyping();
    for (var k = comicAnim.active + 1; k <= idx; k++) {
      comicAnim.panels[k].classList.add('live');
      if (k < idx) restorePanelTexts(comicAnim.panels[k]);
    }
    comicAnim.active = idx;
    var panel = comicAnim.panels[idx];
    if (scroll) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    typePanelTexts(panel, idx);
    updateProgress();
  }
  function showAllPanels() {
    finishTyping();
    comicAnim.panels.forEach(function (p) {
      p.classList.add('live');
      restorePanelTexts(p);
    });
    comicAnim.active = comicAnim.panels.length - 1;
    updateProgress();
  }
  function applyReaderMode() {
    var sec = $('comic-sec');
    finishTyping();
    comicAnim.active = -1;
    comicAnim.panels.forEach(function (p) { p.classList.remove('live'); });
    if (comicAnim.reduced) {
      sec.classList.remove('gated');
      sec.classList.add('instant');
      guideEl().classList.add('still');
      showAllPanels();
      return;
    }
    guideEl().classList.remove('still');
    sec.classList.remove('instant');
    if (comicAnim.mode === 'strip') {
      sec.classList.remove('gated');
      showAllPanels();
      return;
    }
    sec.classList.add('gated');
    stashPanelTexts();
    updateProgress();
    activatePanel(0, false);
  }
  function initComicReader() {
    comicAnim.panels = Array.prototype.slice.call(document.querySelectorAll('#comic .cp'));
    comicAnim.active = -1;
    $('comic-tools').hidden = false;
    guideEl().classList.remove('talking');
    comicAnim.panels.forEach(function (p, i) {
      p.addEventListener('click', function () {
        if (comicAnim.typing && comicAnim.typeTarget === p) finishTyping();
      });
    });
    // 具体进哪种阅读模式由 applyMode 按 comicAnim.mode 分发（默认电影模式）
  }
  // 工具栏与悬浮件（一次性绑定，作用于最近一次渲染）
  (function bindComicTools() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      comicAnim.reduced = true;
      $('opt-reduce').checked = true;
      comicAnim.mode = 'step'; // 减动效用户默认自己看，不自动播电影
    }
    $('mode-movie').disabled = comicAnim.reduced;
    $('mode-movie').addEventListener('click', function () { setMode('movie'); });
    $('mode-step').addEventListener('click', function () { setMode('step'); });
    $('mode-strip').addEventListener('click', function () { setMode('strip'); });
    $('opt-reduce').addEventListener('change', function () {
      comicAnim.reduced = this.checked;
      $('mode-movie').disabled = comicAnim.reduced;
      if (comicAnim.reduced && comicAnim.mode === 'movie') { setMode('step'); return; }
      if (comicAnim.panels.length && comicAnim.mode !== 'movie') applyReaderMode();
      else if (comicAnim.reduced) guideEl().classList.add('still');
      else guideEl().classList.remove('still');
    });
    $('btn-next').addEventListener('click', function () {
      if (comicAnim.typing) { finishTyping(); return; }
      activatePanel(comicAnim.active + 1, true);
    });
    // 滚动驱动自动推进（rAF 节流，闸门在 maybeAutoAdvance 里）
    var scrollTick = false;
    window.addEventListener('scroll', function () {
      if (scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(function () { scrollTick = false; maybeAutoAdvance(); });
    }, { passive: true });
    // 小衡眨眼：间隔随机 2.6–4.8 秒，闭眼 150 毫秒（减动效时停）；电影徽章与逐格徽章共用
    (function blinkLoop() {
      setTimeout(function () {
        [guideEl(), $('mv-guide')].forEach(function (g) {
          if (g && !g.hidden && !g.classList.contains('still')) {
            g.classList.add('blink');
            setTimeout(function () { g.classList.remove('blink'); }, 150);
          }
        });
        blinkLoop();
      }, 2600 + Math.random() * 2200);
    })();
  })();

  // ---------- 电影模式（第十五节）：点开始自动播放，全程在动 ----------
  // 单一时钟驱动：场景/镜头/台词/秤/路线全部是影片时间 t 的函数，
  // 暂停、拖进度、重播都只是改 t，不依赖观察器、不依赖 hover，
  // 由「开始」按钮的手势启动（移动端自动播放策略只管媒体元素，DOM 动画不受限）。
  var MV = {
    scenes: [], total: 0, t: 0, playing: false, ended: false,
    raf: 0, lastTs: 0, cur: -1, subShown: null, built: false
  };
  var MV_NAMES = {
    p01: '迎客', p02: '四柱摆开', p11: '日主定性', p03: '甲木象', p04: '看旺衰',
    p05: '同党', p06: '月令', p07: '坐下', p08: '异党', p09: '秤定格',
    p12: '看财', p13: '姻缘', p14: '大运路线', p10: '收尾'
  };
  // 她本人在画里的场次，陪读徽章收小；其余场次她是主讲，徽章放大
  var MV_GUIDE_MIN = { p01: 1, p11: 1, p12: 1, p13: 1 };
  // 镜头预设：from -> to（scale / x% / y%），全程缓推拉＋横移。
  // 幅度经实测截图校准：旁白框贴左缘（left 1.85%），缩放过头会把首字推出画外，
  // 故旁白场次缩放封顶 1.12 并配合 CSS 里电影旁白右移 4.6%，横移方向避开贴边文本。
  var MV_CAM = {
    p01: [1.05, 1.12, 0.8, -0.8, 0.2, -1.0],
    p02: [1.07, 1.14, 1.8, -1.6, 0, -0.5],
    p11: [1.05, 1.12, 1.2, -0.8, -0.3, -1.2],
    p03: [1.05, 1.12, 1.0, -0.4, 0, -0.8],
    p04: [1.04, 1.11, 0.8, -0.8, 0.4, -0.8],
    p05: [1.06, 1.13, 1.6, -1.2, 0, -0.4],
    p06: [1.05, 1.12, 1.2, -0.2, 0, -1.0],
    p07: [1.05, 1.12, 1.2, -0.4, 0, -0.8],
    p08: [1.06, 1.13, -1.6, 0.4, 0, -0.5],
    p09: [1.04, 1.12, 0.4, -1.2, 0.5, -0.7],
    p12: [1.05, 1.12, 0.6, -1.0, 0, -1.0],
    p13: [1.05, 1.12, 1.4, 0.0, 0, -1.0],
    p14: [1.05, 1.12, 1.2, -1.0, 0, -0.6],
    p10: [1.05, 1.12, -0.8, 0.8, 0, -0.8]
  };
  function mvCamFor(pid, idx) {
    if (MV_CAM[pid]) return MV_CAM[pid];
    return idx % 2 ? [1.05, 1.12, 1.4, -1.0, 0, -0.8] : [1.05, 1.12, -1.0, 1.0, 0, -0.8];
  }
  function mvClamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mvSmooth(p) { return p * p * (3 - 2 * p); }
  // 回摆缓动：冲过头再回稳，p=1 时精确等于 1（秤的终点必须是引擎现算值）
  function mvBackOut(p) {
    var c = 1.35, q = p - 1;
    return 1 + (c + 1) * q * q * q + c * q * q;
  }
  function mvFmt(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }

  function buildMovieScenes() {
    var wrap = $('mv-scenes');
    wrap.innerHTML = CP_PANELS.map(function (rec) {
      return '<div class="mv-scene" data-pid="' + rec.pid + '">' +
        cpFigure(rec.pid, rec.inner, rec.attrs, 'mv-fig') + '</div>';
    }).join('');
    // 路线格加一颗沿线旅行的光点（只长在电影树上，不动长条版）
    var route = wrap.querySelector('[data-pid="p14"] .cp-route');
    if (route) {
      var l = document.createElement('span');
      l.className = 'cp-route-light';
      route.appendChild(l);
    }
    // 卷轴格加左右两扇揭盖（开场横向揭开，只长在电影树上）
    var fig2 = wrap.querySelector('[data-pid="p02"] .mv-fig');
    if (fig2) fig2.insertAdjacentHTML('beforeend', '<div class="mv-wipe l"></div><div class="mv-wipe r"></div>');
    fitComicText(wrap);
    buildMovieTimeline();
  }

  function buildMovieTimeline() {
    MV.scenes = []; MV.total = 0; MV.t = 0; MV.ended = false; MV.cur = -1; MV.subShown = null;
    document.querySelectorAll('#mv-scenes .mv-scene').forEach(function (sc) {
      var pid = sc.getAttribute('data-pid');
      var fig = sc.querySelector('.mv-fig');
      var cues = [];
      fig.querySelectorAll('[data-t]').forEach(function (el) {
        var txt = CP_TEXTS[+el.getAttribute('data-t')].lines.join('');
        cues.push({ text: txt, target: el.closest('.cp-bub, .cp-narr') || el, start: 0, dur: 0 });
      });
      if (!cues.length) { // 秤格没有气泡登记，台词取横幅原文
        var b = fig.querySelector('.cp-banner') || fig.querySelector('.cp-end');
        if (b) cues.push({ text: b.textContent.replace(/\s+/g, ' ').trim(), target: b, start: 0, dur: 0, banner: true });
      }
      var sum = 0;
      cues.forEach(function (c) {
        c.dur = mvClamp(1.1 + c.text.length * 0.14, 1.9, 6.5);
        sum += c.dur;
      });
      var dur = mvClamp(sum + 1.2, 5.6, 10.5); // 每场至少 5.6 秒，帧差取样 1/3/5 秒都落在场内
      var acc = 0.35;
      cues.forEach(function (c) { c.start = acc; acc += c.dur + 0.15; });
      var beam = null;
      if (pid === 'p09') {
        var ang = parseFloat(fig.getAttribute('data-beam-deg') || '0');
        beam = {
          ang: ang,
          dy: -Math.sin(ang * Math.PI / 180) * 68.0, // 与长条版同公式：左盘竖移 %格高，右盘取反
          beamEl: fig.querySelector('.cp-fx-beam'),
          panL: fig.querySelector('.cp-fx-panl'),
          panR: fig.querySelector('.cp-fx-panr')
        };
      }
      MV.scenes.push({
        pid: pid, el: sc, fig: fig, start: MV.total, dur: dur, cues: cues,
        cam: mvCamFor(pid, MV.scenes.length), beam: beam,
        barFills: Array.prototype.slice.call(fig.querySelectorAll('.cp-bar-fill')),
        tiles: Array.prototype.slice.call(fig.querySelectorAll('.cp-tile')),
        plabs: Array.prototype.slice.call(fig.querySelectorAll('.cp-plab')),
        chips: Array.prototype.slice.call(fig.querySelectorAll('.cp-chip')),
        signs: Array.prototype.slice.call(fig.querySelectorAll('.cp-sign, .cp-lu')),
        banner: fig.querySelector('.cp-banner'),
        ends: Array.prototype.slice.call(fig.querySelectorAll('.cp-end, .cp-free')),
        stations: Array.prototype.slice.call(fig.querySelectorAll('.cp-station')),
        routeLight: fig.querySelector('.cp-route-light'),
        wipes: Array.prototype.slice.call(fig.querySelectorAll('.mv-wipe'))
      });
      MV.total += dur;
    });
    MV.built = true;
    $('mv-time').textContent = '0:00 / ' + mvFmt(MV.total);
  }

  // 单场内部动效：全部由场内本地时间 lt 决定（无状态，暂停/拖进度都准）
  function mvSceneFx(s, lt) {
    s.cues.forEach(function (c) {
      if (c.banner) return;
      c.target.classList.toggle('pop', lt >= c.start);
    });
    if (s.banner) s.banner.classList.toggle('on', lt >= 0.5);
    s.tiles.forEach(function (el, i) { el.classList.toggle('on', lt >= 0.3 + i * 0.35); });
    s.plabs.forEach(function (el, i) { el.classList.toggle('on', lt >= 0.55 + i * 0.35); });
    s.chips.forEach(function (el) { el.classList.toggle('on', lt >= 0.6); });
    s.signs.forEach(function (el) { el.classList.toggle('on', lt >= 0.6); });
    s.ends.forEach(function (el) { el.classList.toggle('on', lt >= 0.9); });
    if (s.barFills.length) {
      var bp = mvSmooth(mvClamp((lt - 0.4) / 1.7, 0, 1));
      s.barFills.forEach(function (f) { f.style.transform = 'scaleX(' + bp.toFixed(4) + ')'; });
    }
    if (s.beam) {
      var p = mvClamp((lt - 0.5) / 2.3, 0, 1);
      var k = mvBackOut(p); // p=1 时 k 恒为 1：终点角度/竖移与引擎现算值分毫不差
      if (s.beam.beamEl) s.beam.beamEl.style.transform = 'rotate(' + (s.beam.ang * k).toFixed(3) + 'deg)';
      if (s.beam.panL) s.beam.panL.style.transform = 'translateY(' + (s.beam.dy * k).toFixed(3) + '%)';
      if (s.beam.panR) s.beam.panR.style.transform = 'translateY(' + (-s.beam.dy * k).toFixed(3) + '%)';
    }
    if (s.stations.length) {
      s.stations.forEach(function (st, i) { st.classList.toggle('on', lt >= 0.5 + i * 0.55); });
      if (s.routeLight) {
        var rp = mvClamp((lt - 0.5) / 2.9, 0, 1);
        s.routeLight.style.left = (7 + 86 * rp).toFixed(2) + '%';
        s.routeLight.style.opacity = rp > 0 && rp < 1 ? '1' : '0';
      }
    }
    if (s.wipes.length) {
      var w = mvClamp(lt / 0.95, 0, 1), we = 1 - Math.pow(1 - w, 3);
      s.wipes[0].style.transform = 'translateX(' + (-we * 106).toFixed(2) + '%)';
      if (s.wipes[1]) s.wipes[1].style.transform = 'translateX(' + (we * 106).toFixed(2) + '%)';
    }
  }

  function mvRender(t) {
    if (!MV.scenes.length) return;
    var i = MV.scenes.length - 1;
    while (i > 0 && MV.scenes[i].start > t) i--;
    MV.scenes.forEach(function (s, k) {
      var lt = t - s.start;
      var fadeIn = (k > 0 && lt > -0.55 && lt < 0) ? (lt + 0.55) / 0.55 : 0;
      var active = lt >= 0 && lt <= s.dur;
      var vis = active || fadeIn > 0;
      s.el.style.display = vis ? 'flex' : 'none';
      if (!vis) return;
      s.el.style.opacity = active ? '1' : fadeIn.toFixed(3);
      s.el.style.zIndex = k + 1;
      var p = mvClamp(lt / s.dur, 0, 1), e = mvSmooth(p), c = s.cam;
      var sx = c[2] + (c[3] - c[2]) * e + Math.sin(t * 0.6 + k * 1.3) * 0.28;
      var sy = c[4] + (c[5] - c[4]) * e + Math.cos(t * 0.5 + k * 1.7) * 0.22;
      var ss = c[0] + (c[1] - c[0]) * e;
      s.fig.style.transform = 'translate(' + sx.toFixed(2) + '%, ' + sy.toFixed(2) + '%) scale(' + ss.toFixed(3) + ')';
      if (lt >= -0.55) mvSceneFx(s, Math.max(0, lt));
    });
    // 场名牌
    if (i !== MV.cur) {
      MV.cur = i;
      var curPid = MV.scenes[i].pid;
      $('mv-title').textContent = '第 ' + (i + 1) + ' 场 · ' + (MV_NAMES[curPid] || '');
      var gEl = $('mv-guide');
      gEl.classList.toggle('min', !!MV_GUIDE_MIN[curPid] || curPid === 'p09');
      // 秤格横幅横贯右半幅，陪读徽章在该场半透明让位，横幅原文另有字幕条全量给出
      gEl.style.opacity = curPid === 'p09' ? '0.45' : '';
    }
    // 字幕：当前场当前句，逐字上屏；说话时小衡嘴动
    var s = MV.scenes[i], lt = t - s.start, cue = null;
    s.cues.forEach(function (c) { if (lt >= c.start && lt < c.start + c.dur) cue = c; });
    var talking = false, txt = '';
    if (cue) {
      var typeDur = Math.min(cue.dur * 0.62, 0.3 + cue.text.length * 0.05);
      var n = Math.floor(cue.text.length * mvClamp((lt - cue.start) / typeDur, 0, 1));
      txt = cue.text.slice(0, n);
      talking = n < cue.text.length;
    }
    if (txt !== MV.subShown) {
      MV.subShown = txt;
      $('mv-sub-text').textContent = txt;
    }
    $('mv-guide').classList.toggle('talking', talking);
    // 进度与金线生长（金线总长随全片进度描完）
    $('mv-progress-fill').style.width = (MV.total ? (t / MV.total * 100) : 0).toFixed(2) + '%';
    $('mv-time').textContent = mvFmt(t) + ' / ' + mvFmt(MV.total);
    var gp = $('mv-goldpath');
    if (gp) gp.style.strokeDashoffset = (100 * (1 - (MV.total ? t / MV.total : 0))).toFixed(2);
  }

  function mvLoop(ts) {
    if (!MV.playing) return;
    var dt = Math.min(0.1, (ts - MV.lastTs) / 1000);
    MV.lastTs = ts;
    MV.t += dt;
    if (MV.t >= MV.total) {
      MV.t = MV.total;
      mvRender(MV.t);
      mvFinish();
      return;
    }
    mvRender(MV.t);
    MV.raf = requestAnimationFrame(mvLoop);
  }
  function mvPlay() {
    if (!MV.built) return;
    if (MV.ended || MV.t >= MV.total) {
      MV.t = 0; MV.ended = false;
      $('mv-endcard').hidden = true;
    }
    MV.playing = true;
    $('mv-stage').classList.remove('mv-paused');
    $('mv-play').textContent = '暂停';
    var g = $('mv-guide');
    g.classList.remove('enter');
    if (MV.t === 0) { void g.offsetWidth; g.classList.add('enter'); } // 开场入场走位
    MV.lastTs = performance.now();
    cancelAnimationFrame(MV.raf);
    MV.raf = requestAnimationFrame(mvLoop);
  }
  function mvPause() {
    MV.playing = false;
    cancelAnimationFrame(MV.raf);
    $('mv-stage').classList.add('mv-paused');
    $('mv-guide').classList.remove('talking');
    if (!MV.ended) $('mv-play').textContent = '继续';
  }
  function mvFinish() {
    MV.playing = false;
    MV.ended = true;
    cancelAnimationFrame(MV.raf);
    $('mv-guide').classList.remove('talking');
    $('mv-endcard').hidden = false;
    $('mv-play').textContent = '重播';
  }
  function mvStopClock() {
    MV.playing = false;
    cancelAnimationFrame(MV.raf);
  }
  function mvSeek(t) {
    MV.t = mvClamp(t, 0, MV.total);
    if (MV.t < MV.total) {
      MV.ended = false;
      $('mv-endcard').hidden = true;
      if (!MV.playing) $('mv-play').textContent = '继续';
    }
    mvRender(MV.t);
  }
  function initMoviePlayer() {
    mvRender(0);
    $('mv-play').textContent = '暂停';
    $('mv-endcard').hidden = true;
  }
  (function bindMovieControls() {
    $('mv-play').addEventListener('click', function () {
      if (MV.playing) mvPause(); else mvPlay();
    });
    $('mv-replay').addEventListener('click', function () {
      MV.t = 0; MV.ended = false;
      $('mv-endcard').hidden = true;
      mvPlay();
    });
    $('mv-replay2').addEventListener('click', function () {
      MV.t = 0; MV.ended = false;
      $('mv-endcard').hidden = true;
      mvPlay();
    });
    $('mv-open-detail').addEventListener('click', function () {
      $('detail-fold').open = true;
      $('detail-fold').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('mv-progress').addEventListener('click', function (ev) {
      var r = this.getBoundingClientRect();
      if (r.width > 0) mvSeek((ev.clientX - r.left) / r.width * MV.total);
    });
  })();
  // 测试钩子：供 tools/test_movie.py 定位每场与逐帧取样（对用户不可见，无行为影响）
  window.__movie = {
    get t() { return MV.t; },
    get total() { return MV.total; },
    get playing() { return MV.playing; },
    get ended() { return MV.ended; },
    scenes: function () { return MV.scenes.map(function (s) { return { pid: s.pid, start: s.start, dur: s.dur }; }); },
    seek: function (t) { mvSeek(t); },
    play: function () { mvPlay(); },
    pause: function () { mvPause(); }
  };

  // 阅读模式分发：电影（默认自动播） / 逐格 / 长条
  function setMode(m) {
    if (m === 'movie' && comicAnim.reduced) m = 'step';
    comicAnim.mode = m;
    ['movie', 'step', 'strip'].forEach(function (k) {
      $('mode-' + k).classList.toggle('active', k === m);
    });
    var movie = m === 'movie';
    $('movie-sec').hidden = !movie || !CP_PANELS.length;
    $('comic').style.display = movie ? 'none' : '';
    guideEl().hidden = movie || !comicAnim.panels.length;
    if (movie) {
      mvStopClock();
      MV.t = 0; MV.ended = false;
      $('mv-endcard').hidden = true;
      fitComicText($('mv-scenes'));
      mvRender(0);
      if (!comicAnim.reduced) mvPlay();
      else $('mv-play').textContent = '播放';
      $('comic-progress').textContent = '电影模式 · 全长约 ' + Math.round(MV.total) + ' 秒';
    } else {
      mvPause();
      guideEl().hidden = !comicAnim.panels.length;
      if (comicAnim.panels.length) applyReaderMode();
    }
    updateProgress();
  }
  function applyMode() {
    if (!CP_PANELS.length) return;
    setMode(comicAnim.mode);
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
        if (!ly || !lm || !ld) throw new Error('农历年月日没有选全。');
        var conv = E.lunarToSolar(ly, lm, ld, $('f-leap').checked && !$('f-leap').disabled);
        y = conv.year; mo = conv.month; d = conv.day;
      } else {
        y = parseInt($('f-sy').value, 10); mo = parseInt($('f-sm').value, 10); d = parseInt($('f-sd').value, 10);
        if (!y || !mo || !d) throw new Error('出生年月日没有选全。');
      }
      var tv = timeValue();
      if (!tv) throw new Error('出生时间没有选全。');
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
        '</b>（校正 ' + (pan.solar_correction_minutes >= 0 ? '+' : '') + pan.solar_correction_minutes + ' 分钟）。日主 <b>' + esc(pan.day_master) + '</b>。';

      $('result').hidden = false;
      renderFlags(pan);
      renderComic(pan, codename);
      renderPillars(pan);
      renderDayun(pan);
      renderWangshai(pan);
      renderReport(pan, codename);
      $('detail-fold').open = false;
      $('result').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      $('result').hidden = false;
      $('flags-box').innerHTML = '<div class="flags-card"><h2>先停一下</h2><p>' + esc(err.message || err) + '</p></div>';
      $('flags-box').scrollIntoView({ behavior: 'smooth' });
    }
  });

  $('btn-print').addEventListener('click', function () {
    if (!currentMd) return;
    $('detail-fold').open = true;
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
