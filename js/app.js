/* 命书 · 页面逻辑：表单 -> 浏览器端排盘 -> 四柱/大运/旺衰/报告渲染。
 * 全部计算在本机浏览器完成，不发送任何数据。
 */
(function () {
  'use strict';
  var E = window.MingliEngine, R = window.MingliRules, REP = window.MingliReport, S2 = window.MingliSections2;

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
  var currentHepan = null; // {panB, codeB, md} 合盘结果缓存，主盘变更即失效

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

  function lonLabel(lon) { return (lon < 0 ? '西经 ' : '东经 ') + Math.abs(lon).toFixed(2); }
  // 出生地选项：隐藏的原生 select 装全量选项，存档/回填/引擎都走它；
  // 数据来自 cities.js：中国三级树（TIANJI_CITY_TREE）按省拍平＋海外分组（TIANJI_CITIES）。
  // 选项值 = 「经度|标准时区中央经线」，parseFloat 取经度仍兼容旧存档。
  function buildCityOptions(sel, withManual) {
    var flats = window.TIANJI_CITIES, tree = window.TIANJI_CITY_TREE;
    function addGroup(label, leaves) {
      var og = document.createElement('optgroup');
      og.label = label;
      leaves.forEach(function (c) {
        var o = document.createElement('option');
        o.value = c[1] + '|' + c[2];
        o.textContent = c[0] + '（' + lonLabel(c[1]) + '）';
        o.setAttribute('data-g', label);
        if (label === '常用城市' && c[0] === '北京') o.selected = true;
        og.appendChild(o);
      });
      sel.appendChild(og);
    }
    if ((flats && flats.length) || (tree && tree.length)) {
      (flats || []).forEach(function (g) { if (g[0] === '常用城市') addGroup(g[0], g[1]); });
      (tree || []).forEach(function (p) {
        var leaves = [];
        p[1].forEach(function (ct) { ct[1].forEach(function (l) { leaves.push(l); }); });
        addGroup(p[0], leaves);
      });
      (flats || []).forEach(function (g) { if (g[0] !== '常用城市') addGroup(g[0], g[1]); });
    } else {
      CITIES.forEach(function (c) {
        var o = document.createElement('option');
        o.value = c[1] + '|120'; o.textContent = c[0] + '（' + lonLabel(c[1]) + '）';
        if (c[0] === '北京') o.selected = true;
        sel.appendChild(o);
      });
    }
    if (withManual) {
      var om = document.createElement('option');
      om.value = 'manual'; om.textContent = '手动输入经度';
      sel.appendChild(om);
    }
  }
  function meridianOf(sel) {
    var p = String(sel && sel.value || '').split('|');
    var mer = p.length > 1 ? parseFloat(p[1]) : NaN;
    return isNaN(mer) ? 120 : mer;
  }

  // ---------- 出生地下钻选择器：省 → 市 → 县 三级点选（海外：国家 → 城市） ----------
  // 点省只出市，点市才出县/区；顶部可返回上一级；搜索直达（带完整路径）。
  // 选中后把隐藏 select 的 selectedIndex 指到对应 option 并派发 change，
  // 引擎拿到的经度/中央经线与旧版逐字一致。
  var citySearchIndex = null;
  function buildCitySearchIndex() {
    if (citySearchIndex) return citySearchIndex;
    var idx = [];
    (window.TIANJI_CITY_TREE || []).forEach(function (p) {
      p[1].forEach(function (ct) {
        ct[1].forEach(function (l) {
          idx.push({ name: l[0], lng: l[1], mer: l[2], group: p[0],
                     path: p[0] + ' › ' + ct[0] + ' › ' + l[0] });
        });
      });
    });
    (window.TIANJI_CITIES || []).forEach(function (g) {
      if (g[0] === '常用城市') return;
      var zh = g[0].split(' ')[0];
      g[1].forEach(function (l) {
        idx.push({ name: l[0], lng: l[1], mer: l[2], group: g[0],
                   path: zh + ' › ' + l[0] });
      });
    });
    citySearchIndex = idx;
    return idx;
  }
  function cityProperTag(cityName, leafName) {
    var c = String(cityName).replace(/自治州$|地区$|盟$|市$/, '')
      .replace(/(土家族|布依族|苗族|侗族|藏族|羌族|朝鲜族|哈尼族|彝族|傣族|景颇族|蒙古族|回族|白族|柯尔克孜族|傈僳族)+$/, '');
    return leafName === c || leafName === cityName;
  }
  function attachCityPicker(sel, withManual) {
    if (!sel || sel.getAttribute('data-picker')) return;
    sel.setAttribute('data-picker', '1');
    sel.classList.add('city-native');
    var wrap = document.createElement('div');
    wrap.className = 'city-picker';
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'city-btn';
    btn.innerHTML = '<span class="city-btn-name"></span><span class="city-btn-arrow">▾</span>';
    var panel = document.createElement('div');
    panel.className = 'city-panel'; panel.hidden = true;
    panel.innerHTML =
      '<div class="city-p-head">' +
        '<button type="button" class="city-back" hidden>‹ 返回</button>' +
        '<span class="city-crumb"></span>' +
        '<button type="button" class="city-x" aria-label="关闭">✕</button>' +
      '</div>' +
      '<input type="text" class="city-search" placeholder="搜地名，如 阳新" autocomplete="off">' +
      '<div class="city-list"></div>';
    wrap.appendChild(btn);
    wrap.appendChild(panel);
    var listEl = panel.querySelector('.city-list');
    var crumbEl = panel.querySelector('.city-crumb');
    var backBtn = panel.querySelector('.city-back');
    var searchEl = panel.querySelector('.city-search');
    var stack = [];

    function syncBtn() {
      var o = sel.options[sel.selectedIndex];
      var t = '选择出生地';
      if (sel.value === 'manual') t = '手动输入经度';
      else if (o) t = o.textContent.replace(/（.*）$/, '');
      btn.querySelector('.city-btn-name').textContent = t;
    }
    sel.addEventListener('change', syncBtn);
    syncBtn();

    function close() { panel.hidden = true; }
    function open() {
      document.querySelectorAll('.city-panel').forEach(function (p) { p.hidden = true; });
      stack = [];
      searchEl.value = '';
      panel.hidden = false;
      renderRoot();
    }
    btn.addEventListener('click', function () {
      if (panel.hidden) open(); else close();
    });
    panel.querySelector('.city-x').addEventListener('click', close);
    document.addEventListener('mousedown', function (ev) {
      if (!panel.hidden && !wrap.contains(ev.target)) close();
    });
    panel.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') close();
      if (ev.key === 'Enter' && ev.target === searchEl) ev.preventDefault();
    });
    backBtn.addEventListener('click', function () {
      stack.pop();
      searchEl.value = '';
      var top = stack[stack.length - 1];
      if (!top) renderRoot();
      else if (top.kind === 'prov') renderProv(top.prov, true);
    });

    function row(name, sub, drill, tag, onClick) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'city-row';
      b.innerHTML = '<span class="cr-name"></span>' +
        (tag ? '<span class="city-tag">' + esc(tag) + '</span>' : '') +
        (sub ? '<span class="cr-sub"></span>' : '') +
        (drill ? '<span class="cr-go">›</span>' : '');
      b.querySelector('.cr-name').textContent = name;
      if (sub) b.querySelector('.cr-sub').textContent = sub;
      b.addEventListener('click', onClick);
      listEl.appendChild(b);
    }
    function sec(label) {
      var d = document.createElement('div');
      d.className = 'city-sec'; d.textContent = label;
      listEl.appendChild(d);
    }
    function renderRoot() {
      stack = [];
      backBtn.hidden = true;
      crumbEl.textContent = '出生地';
      listEl.innerHTML = '';
      sec('中国');
      (window.TIANJI_CITY_TREE || []).forEach(function (p) {
        row(p[0], '', true, '', function () { renderProv(p, false); });
      });
      sec('海外');
      (window.TIANJI_CITIES || []).forEach(function (g) {
        if (g[0] === '常用城市') return;
        row(g[0].split(' ')[0], '', true, '', function () { renderCountry(g); });
      });
      if (withManual) {
        sec('其他');
        row('手动输入经度', '', false, '', function () { chooseValue('manual'); });
      }
    }
    function renderProv(p, keepStack) {
      if (!keepStack) stack = [{ kind: 'prov', prov: p }];
      backBtn.hidden = false;
      crumbEl.textContent = p[0];
      listEl.innerHTML = '';
      p[1].forEach(function (ct) {
        row(ct[0], '', true, '', function () { renderCity(p, ct); });
      });
    }
    function renderCity(p, ct) {
      stack = [{ kind: 'prov', prov: p }, { kind: 'city', prov: p, city: ct }];
      backBtn.hidden = false;
      crumbEl.textContent = p[0] + ' › ' + ct[0];
      listEl.innerHTML = '';
      ct[1].forEach(function (l) {
        row(l[0], lonLabel(l[1]), false,
            cityProperTag(ct[0], l[0]) ? '市区' : '',
            function () { chooseLeaf(p[0], l); });
      });
    }
    function renderCountry(g) {
      stack = [{ kind: 'country', g: g }];
      backBtn.hidden = false;
      crumbEl.textContent = g[0].split(' ')[0];
      listEl.innerHTML = '';
      g[1].forEach(function (l) {
        row(l[0], lonLabel(l[1]), false, '', function () { chooseLeaf(g[0], l); });
      });
    }
    function chooseLeaf(group, l) {
      var want = l[1] + '|' + l[2];
      for (var i = 0; i < sel.options.length; i++) {
        var o = sel.options[i];
        if (o.getAttribute('data-g') === group && o.value === want &&
            o.textContent.indexOf(l[0] + '（') === 0) {
          sel.selectedIndex = i;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          close();
          return;
        }
      }
    }
    function chooseValue(v) {
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === v) {
          sel.selectedIndex = i;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          close();
          return;
        }
      }
    }
    searchEl.addEventListener('input', function () {
      var q = searchEl.value.trim();
      if (!q) {
        var top = stack[stack.length - 1];
        if (!top) renderRoot();
        else if (top.kind === 'prov') renderProv(top.prov, true);
        else if (top.kind === 'city') renderCity(top.prov, top.city);
        else renderCountry(top.g);
        return;
      }
      backBtn.hidden = stack.length === 0;
      crumbEl.textContent = '搜索：' + q;
      listEl.innerHTML = '';
      var hits = buildCitySearchIndex().filter(function (e) {
        return e.name.indexOf(q) >= 0;
      }).slice(0, 60);
      if (!hits.length) {
        var d = document.createElement('div');
        d.className = 'city-empty'; d.textContent = '没找到这个地名，换个试试。';
        listEl.appendChild(d);
        return;
      }
      hits.forEach(function (e) {
        row(e.name, e.path, false, '', function () {
          chooseLeaf(e.group, [e.name, e.lng, e.mer]);
        });
      });
    });
  }

  var citySel = $('f-city');
  buildCityOptions(citySel, true);
  attachCityPicker(citySel, true);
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
    var shaByCol = S2.runSections2(pan).shensha.by_col || {};
    var html = '';
    COLS.forEach(function (pair) {
      var key = pair[0], col = pan.columns[key];
      var stems = ann[key];
      html += '<div class="pillar' + (key === 'day' ? ' day' : '') + '">';
      html += '<div class="p-name">' + pair[1] + '</div>';
      html += '<div class="p-gan">' + wxSpan(col.gan, ganCls(col.gan)) + '</div>';
      html += '<div class="p-ss">' + esc(stems[0].shishen) + '</div>';
      html += '<div class="p-zhi">' + wxSpan(col.zhi, zhiCls(col)) + '</div>';
      html += '<div class="p-cg">';
      col.canggan.forEach(function (cg, i) {
        html += '<div>' + wxSpan(cg.gan, ganCls(cg.gan)) + ' ' + esc(stems[i + 1].shishen) + ' <span class="qi">（' + esc(cg.qi) + '）</span></div>';
      });
      html += '</div>';
      html += '<div class="p-extra">纳音 ' + esc(col.nayin) + '<br>长生 ' + esc(col.changsheng_by_day) + '</div>';
      var shaNames = shaByCol[key] || [];
      html += '<div class="p-sha"><div class="p-sha-title">神煞</div>' +
        (shaNames.length
          ? shaNames.map(function (n) { return '<div class="sha-item">' + esc(n) + '</div>'; }).join('')
          : '<div class="sha-none">—</div>') +
        '</div>';
      var kw = [];
      if (kwY.indexOf(col.zhi) >= 0) kw.push('年旬空亡');
      if (kwD.indexOf(col.zhi) >= 0) kw.push('日旬空亡');
      if (kw.length) html += '<span class="kw-badge">' + esc(kw.join(' · ')) + '</span>';
      html += '</div>';
    });
    $('pillars').innerHTML = html;
    $('kw-line').innerHTML = '空亡：按年柱旬空为 <b>' + esc(kwY.join('、')) + '</b>，按日柱旬空为 <b>' + esc(kwD.join('、')) + '</b>。';
  }

  // 神煞行展开/收起（照赛博盘面形态：默认展开，点一下收起）
  (function bindShaToggle() {
    var btn = $('sha-toggle');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var grid = $('pillars');
      var off = grid.classList.toggle('sha-off');
      btn.textContent = off ? '神煞 · 展开' : '神煞 · 收起';
      btn.setAttribute('aria-expanded', off ? 'false' : 'true');
    });
  })();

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

  // ---------- 漫画（结果首屏：星衡讲盘 · 动态版） ----------
  // 母版为无字底图（assets/comic/），全部文字由本层按 compose.py 标定坐标以 HTML 叠加；
  // 数字与结论取规则引擎真实输出；定性/看财/姻缘格的台词取引擎断事模块的大白话断语原文
  // （整句取舍、逐字不改），其余格为结构叙述。动画全部由代码驱动（逐格推进、镜头推拉、
  // 卷轴展开、秤梁旋转、路线点亮、气泡打字机、星衡眨眼/呼吸/说话），零 per-user 图片生成。
  var EL_OF = { '甲': '木', '乙': '木', '丙': '火', '丁': '火', '戊': '土', '己': '土', '庚': '金', '辛': '金', '壬': '水', '癸': '水' };
  // 干支五行色（第二十节定版）：木青绿 / 火朱红 / 土赭黄 / 金亮金 / 水湛蓝，只改字色
  var WX_CLS = { '木': 'wx-mu', '火': 'wx-huo', '土': 'wx-tu', '金': 'wx-jin', '水': 'wx-shui' };
  function ganCls(gan) { return WX_CLS[EL_OF[gan]] || ''; }
  function zhiCls(col) { // 地支按本气五行：取藏干里本气那一位的天干五行
    var ben = null;
    (col.canggan || []).forEach(function (cg) { if (cg.qi === '本气') ben = cg; });
    ben = ben || (col.canggan || [])[0];
    return ben ? (WX_CLS[EL_OF[ben.gan]] || '') : '';
  }
  function wxSpan(txt, cls) { return '<span class="' + cls + '">' + esc(txt) + '</span>'; }
  var LU_OF = { '甲': '寅', '乙': '卯', '丙': '巳', '丁': '午', '戊': '巳', '己': '午', '庚': '申', '辛': '酉', '壬': '亥', '癸': '子' };
  var CP_H = { p01: 578, p02: 569, p03: 578, p04: 459, p05: 402, p06: 420, p07: 429, p08: 561, p09: 565, p10: 565, p11: 512, p12: 512, p13: 512, p14: 512, p11b: 512, p15: 512, p16: 512 };
  var CP_BUB = {
    p01: [831, 69, 1059, 183], p02: [828, 63, 1059, 180], p03: [192, 78, 369, 165],
    p04: [969, 57, 1125, 159], p06: [144, 51, 309, 150], p07: [98, 24, 302, 144],
    p08: [1020, 63, 1248, 198], p10: [1002, 39, 1251, 186],
    p11: [380, 16, 592, 136], p12: [828, 36, 1064, 172], p13: [128, 20, 356, 140], p14: [924, 40, 1128, 156],
    p11b: [380, 16, 592, 136], p15: [380, 16, 592, 136], p16: [828, 36, 1064, 172]
  };
  // 气泡尾巴横向落点（%）：按母版白色连通域实测的原尾巴位置标定，指向画里说话的星衡
  var CP_TAIL = { p01: 17, p02: 14, p03: 83, p04: 12, p06: 80, p07: 22, p08: 18, p10: 17, p11: 77, p11b: 77, p12: 17, p13: 84, p14: 16, p15: 77, p16: 17 };
  // 打字机文本登记表：cpBub/cpNarr 每登记一段，renderComic 末尾按序号回填
  var CP_TEXTS = [];
  // 格记录表：strip 与电影模式共用同一批格内 HTML，各自包一层 figure
  var CP_PANELS = [];
  function fs(x) { var s = (Math.round(x * 100) / 100).toFixed(2); return s.slice(-1) === '0' ? s.slice(0, -1) : s; }
  function cpFigure(id, inner, attrs, extraCls, imgId) {
    return '<figure class="cp' + (extraCls ? ' ' + extraCls : '') + '" data-pid="' + id + '"' + (attrs ? ' ' + attrs : '') +
      ' style="aspect-ratio:1408/' + CP_H[id] + '">' +
      '<img class="base" src="assets/comic/' + (imgId || id) + '.png" alt="" loading="lazy">' + inner + '</figure>';
  }
  function cpPanel(id, inner, attrs) {
    CP_PANELS.push({ pid: id, inner: inner, attrs: attrs || '' });
    return cpFigure(id, inner, attrs, '');
  }
  // 同一张母版再演一场（性格场借 p11 母版，pid 独立、底图共用）
  function cpPanelImg(pid, imgId, inner, attrs) {
    CP_PANELS.push({ pid: pid, img: imgId, inner: inner, attrs: attrs || '' });
    return cpFigure(pid, inner, attrs, '', imgId);
  }
  // 牌高可生长倍率：长断语格（新母版四格）给到 2.8 倍，其余 2.0 倍封顶，牌子向下长、不许文字溢出牌外
  var CP_GROW = { p11: 2.8, p11b: 2.8, p12: 2.8, p13: 2.8, p15: 2.8, p16: 2.8 };
  function cpBub(id, lines) {
    var b = CP_BUB[id], H = CP_H[id], t = CP_TEXTS.length;
    CP_TEXTS.push({ lines: lines });
    var hFrac = (b[3] - b[1]) / H;
    // 牌面比母版白椭圆外扩一圈（宽 +1.8%、高 +3.2%），把椭圆弧边盖严，圆角处不露白
    return '<div class="cp-bub" data-cap="' + (hFrac * (CP_GROW[id] || 2.0)).toFixed(3) +
      '" style="--tail:' + (CP_TAIL[id] || 20) + '%;left:' + (b[0] / 1408 * 100 - 0.9) + '%;top:' + (b[1] / H * 100 - 1.6) +
      '%;width:' + ((b[2] - b[0]) / 1408 * 100 + 1.8) + '%;min-height:' + (hFrac * 100 + 3.2) + '%"><span data-t="' + t + '">' +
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
      var fig = b.closest('.cp');
      if (!fig || !fig.clientHeight) return; // 隐藏中的格量不到尺寸，跳过，别把已拟合字号冲回默认
      var capH = fig.clientHeight * (parseFloat(b.getAttribute('data-cap')) || 0);
      b.style.fontSize = size + 'cqw';
      while (guard++ < 22 && size > 1.15 &&
             (span.scrollWidth > b.clientWidth * 0.92 || (capH > 0 && span.scrollHeight > capH))) {
        size = Math.round((size - 0.1) * 10) / 10;
        b.style.fontSize = size + 'cqw';
      }
    });
  }

  // 电影四柱大图拟合：任一柱内容比柱身高就整图等比收一档，藏干末行不许被裁
  function fitBigChart(fig) {
    var bc = fig.querySelector('.mv-bigchart');
    if (!bc) return;
    var worst = 1;
    bc.querySelectorAll('.bc-col').forEach(function (col) {
      if (col.clientHeight) worst = Math.max(worst, col.scrollHeight / col.clientHeight);
    });
    if (worst > 1.005) {
      bc.style.transformOrigin = 'center center';
      bc.style.transform = 'scale(' + (0.995 / worst).toFixed(3) + ')';
    }
  }

  // 四板块最重一条：按 meta 印证环数取最重（非 weak 优先、同环取先），台词用断语原文
  function s2Heaviest(mod) {
    if (!mod || !mod.plain || !mod.plain.length) return null;
    var best = -1, bestKey = -1;
    for (var i = 0; i < mod.plain.length; i++) {
      var m = (mod.meta && mod.meta[i]) || {};
      var key = (m.weak ? 0 : 100) + (m.rings || 0);
      if (key > bestKey) { bestKey = key; best = i; }
    }
    return best >= 0 ? mod.plain[best] : null;
  }

  function renderComic(pan, codename) {
    mvStopClock();
    CP_TEXTS = [];
    CP_PANELS = [];
    // 点名与配音都认这一把钥匙：钟表时间＋性别＋称呼，换称呼即换一套旁白，不许串音
    MV.codename = codename;
    MV.pan = pan; // 电影四柱场大图按本人盘面现画（buildMovieScenes 取用）
    MV.voiceKey = (pan.input ? pan.input.clock_time : '') + '|' +
      (pan.input ? pan.input.gender : '') + '|' + codename;
    MV.voice = (VOICE_MANIFEST && VOICE_MANIFEST.charts && VOICE_MANIFEST.charts[MV.voiceKey]) || null;
    MV.audioPid = null; MV.audioDone = false;
    if (MV.audioEl && !MV.audioEl.paused) MV.audioEl.pause();
    var steps = R.runSteps(pan.pillars);
    var ws = steps[0].result, intent = steps[1].result;
    var ds = R.runDuanshi(pan);
    var dm = pan.day_master;
    var ratio = ws.same_party_ratio;
    var pct = (Math.round(ratio * 1000) / 10).toString();
    var diffPct = (Math.round((1 - ratio) * 1000) / 10).toString();
    var out = [];

    // 1 迎客（点名迎客：开口先喊称呼，既有台词逐字不动，只在最前面添一句）
    out.push(cpPanel('p01',
      cpNarr('p01', ['第一集　' + (dm === '甲' ? '一棵大树的账' : dm + '的账')], 22, codename) +
      cpBub('p01', [codename + '，请进。', '客官里面请，', '我是星衡。'])));
    // 2 日主先行（顺序定版：迎客之后第一句正断先报日主）——
    // 台词取断事·日主定性首段：略去开场白首句（与迎客重复），首句即「X日主，课上叫「称号」。」，原文逐字不改
    var rzSents = splitSentences(ds.rizhu.plain[0]);
    var rzLead = rzSents.length > 1 ? rzSents.slice(1).join('') : ds.rizhu.plain[0];
    out.push(cpPanel('p11',
      cpNarr('p11', ['先看日主'], 18) +
      cpBub('p11', pickBubbleLines([rzLead], 5, 12))));
    // 3 性格紧随日主（借 p11 母版再演一场）：台词取断事·性格首要一条（主调钉死），原文逐字不改
    out.push(cpPanelImg('p11b', 'p11',
      cpNarr('p11b', ['再看性格'], 18) +
      cpBub('p11b', pickBubbleLines([ds.xingge.plain[0]], 5, 12))));
    // 4 四柱卷轴（贴字坐标沿 compose.py 标定：字牌中心与柱名落点）
    var centers = [[1005, 392], [872, 424], [738, 455], [600, 468]];
    var labelXY = [[1062, 452], [928, 476], [793, 498], [660, 518]];
    var scrollHtml = '';
    COLS.forEach(function (pair, i) {
      var col = pan.columns[pair[0]];
      scrollHtml += '<div class="cp-tile' + (pair[0] === 'day' ? ' day' : '') + '" style="--i:' + i + ';left:' +
        ((centers[i][0] - 90) / 1408 * 100) + '%;top:' + ((centers[i][1] - 112) / 569 * 100) + '%">' +
        wxSpan(col.gan, ganCls(col.gan)) + '<br>' + wxSpan(col.zhi, zhiCls(col)) + '</div>';
      scrollHtml += '<div class="cp-plab" style="--i:' + i + ';left:' + (labelXY[i][0] / 1408 * 100) + '%;top:' +
        (labelXY[i][1] / 569 * 100) + '%">' + pair[1] + '</div>';
    });
    out.push(cpPanel('p02', scrollHtml +
      cpBub('p02', ['四柱摆开——', '日主' + dm + '，', dm === '甲' ? '就是树本人。' : '先认准本人。'])));
    // 甲木象（现成母版仅甲木可用，衔接在四柱之后、旺衰之前）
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
      '<div class="cp-banner-2">同党占比 ' + pct + '% —— 定档 · ' + esc(ws.band) + '</div></div>' +
      '<div class="mv-stamp" style="right:5%;bottom:12%">定档</div>',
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
      cpBub('p13', pickBubbleLines([mZaowan, mCase], 6, 12)) +
      '<div class="mv-stamp" style="right:5%;bottom:10%">钉死</div>'));
    // 12 子女（四板块·法门五定版断语取本盘最重一条，原文不改；借 p11 母版再演一场）
    var s2 = S2.runSections2(pan);
    var childLine = s2Heaviest(s2.children);
    if (childLine) out.push(cpPanelImg('p15', 'p11',
      cpNarr('p15', ['子女这一章'], 20) +
      cpBub('p15', pickBubbleLines([childLine], 6, 12))));
    // 13 健康（四板块·法门二定版断语取本盘最重一条，原文不改——断语自带部位提示与
    // 「命理对应说法，不是诊断」尾注，不断病名不断寿命；借 p12 母版再演一场）
    var healthLine = s2Heaviest(s2.health);
    if (healthLine) out.push(cpPanelImg('p16', 'p12',
      cpNarr('p16', ['健康这一章'], 20, '以上全是盘面对应说法，不是诊断。') +
      cpBub('p16', pickBubbleLines([healthLine], 6, 12))));
    // 14 大运路线（新母版 p14）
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
    // 15 收尾（点题：末句按本盘最重一条断语取词——财/事业/姻缘/子女/身子骨，
    // 取各模块 meta 里非弱断的最高印证环数，换盘必换词，不写死；既有三句逐字不动）
    var topicWord = '', topicBest = -1;
    function scanTopic(mod, word) {
      if (!mod || !mod.meta) return;
      mod.meta.forEach(function (m) {
        if (m && !m.weak && (m.rings || 0) > topicBest) { topicBest = m.rings || 0; topicWord = word; }
      });
    }
    scanTopic(ds.wealth, '财');
    scanTopic(ds.career, '事业');
    scanTopic(ds.marriage, '姻缘');
    scanTopic(s2.children, '子女');
    scanTopic(s2.health, '身子骨');
    var topicLine = codename + '，记住——你这盘，先守' + (topicWord || '根基') + '。';
    out.push(cpPanel('p10',
      cpBub('p10', ['先把定档记住：', ws.band + '。', '细账往下翻。', topicLine]) +
      '<div class="cp-end">本集完</div><div class="cp-free">测试期间免费</div>'));

    // 落版收尾断语：与收尾格同一句登记原文（定档句），逐字不改
    var endLine = $('mv-end-line');
    if (endLine) endLine.textContent = '先把定档记住：' + ws.band + '。';

    $('comic').innerHTML = out.join('');
    fitComicText($('comic'));
    buildMovieScenes();
    initComicReader();
    initMoviePlayer();
    applyMode();
    maybeRequestLiveVoice();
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
    // 星衡眨眼：间隔随机 2.6–4.8 秒，闭眼 150 毫秒（减动效时停）；只剩逐格/长条徽章
    (function blinkLoop() {
      setTimeout(function () {
        [guideEl()].forEach(function (g) {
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
    raf: 0, lastTs: 0, cur: -1, subShown: null, built: false,
    codename: '', voice: null, voiceKey: '', audioEl: null, audioPid: null, audioDone: false,
    bgmEl: null, bgmVol: 0, bgmTrack: null, bgmPre: [], muted: false
  };
  try { MV.muted = window.localStorage.getItem('tianjiMvMuted') === '1'; } catch (e) {}
  // 配音清单（第二十八节）：后端按盘生成、缓存好的旁白放 assets/voice/ 下，
  // 清单把「钟表时间|性别|称呼」映射到逐场音频。清单不存在（404）时电影维持无声版，不报错。
  var VOICE_MANIFEST = null, VOICE_READY = false;
  (function loadVoiceManifest() {
    try {
      fetch('assets/voice/manifest.json').then(function (r) {
        return r.ok ? r.json() : null;
      }).then(function (j) {
        VOICE_MANIFEST = j; VOICE_READY = true;
      }).catch(function () { VOICE_READY = true; });
    } catch (e) { VOICE_READY = true; }
  })();
  // 在线配音（2026-12-31）：清单里没有的盘，排盘后把逐场旁白稿发给配音服务
  // 现合成（御用声音 B），回传后挂进本盘，电影开播前（含重播）自动带上。
  // 服务不可用/超时就静默维持音乐版，绝不挡排盘和电影。
  var VOICE_LIVE = {}, VOICE_PENDING = {};
  function maybeRequestLiveVoice() {
    var api = window.TIANJI_VOICE_API;
    if (!api || !MV.voiceKey) return;
    var key = MV.voiceKey;
    if (VOICE_LIVE[key]) {
      if (!MV.voice) { MV.voice = VOICE_LIVE[key]; buildMovieTimeline(); }
      return;
    }
    if (MV.voice || VOICE_PENDING[key]) return;
    var scenes = {};
    MV.scenes.forEach(function (s) {
      var text = s.cues.reduce(function (acc, c) {
        if (!acc) return c.text;
        return acc + (/[。！？；]$/.test(acc) ? '' : '。') + c.text;
      }, '');
      if (text) scenes[s.pid] = text;
    });
    if (!Object.keys(scenes).length) return;
    VOICE_PENDING[key] = true;
    try {
      fetch(api + '/narrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Tianji-Token': window.TIANJI_VOICE_TOKEN || '' },
        body: JSON.stringify({ key: key, scenes: scenes })
      }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
        delete VOICE_PENDING[key];
        if (!j || !j.scenes) return;
        var fixed = {};
        Object.keys(j.scenes).forEach(function (pid) {
          fixed[pid] = { src: api + j.scenes[pid].src, dur: j.scenes[pid].dur };
        });
        VOICE_LIVE[key] = { scenes: fixed };
        if (MV.voiceKey === key && !MV.voice && !MV.playing) {
          MV.voice = VOICE_LIVE[key];
          buildMovieTimeline();
        }
      }).catch(function () { delete VOICE_PENDING[key]; });
    } catch (e) { delete VOICE_PENDING[key]; }
  }
  var MV_NAMES = {
    title: '片头', p01: '迎客', p02: '四柱摆开', p11: '日主定性', p11b: '性格', p03: '甲木象', p04: '看旺衰',
    p05: '同党', p06: '月令', p07: '坐下', p08: '异党', p09: '秤定格',
    p12: '看财', p13: '姻缘', p15: '子女', p16: '健康', p14: '大运路线', p10: '收尾'
  };
  // 她本人在画里的场次，陪读徽章收小；其余场次她是主讲，徽章放大
  var MV_GUIDE_MIN = { p01: 1, p11: 1, p11b: 1, p12: 1, p13: 1, p15: 1, p16: 1 };
  // 镜头预设：2026-12-31 用户拍板——画面不许晃，推拉横移全停，镜头全程静止，
  // 只留场次切换本身。旧推拉预设撤下（数值全归静止位），要恢复先问用户。
  var MV_CAM = {};
  function mvCamFor(pid, idx) { return [1, 1, 0, 0, 0, 0]; }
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
    // 片头场（第二十节）：天机亮相——云雾分开、金粉飘落、朱砂印盖定，全片从这里起势
    var tsDust = '';
    for (var di = 0; di < 12; di++) {
      tsDust += '<span style="left:' + (4 + (di * 37) % 92) + '%;width:' + (5 + (di * 13) % 7) + 'px;height:' +
        (5 + (di * 13) % 7) + 'px;animation-duration:' + (2.4 + (di % 5) * 0.5) + 's;animation-delay:-' + (di * 0.37).toFixed(2) + 's"></span>';
    }
    var titleScene = '<div class="mv-scene" data-pid="title"><figure class="cp mv-fig mv-ts-fig" data-pid="title" style="aspect-ratio:1408/620">' +
      '<div class="mv-ts-cloud l"></div><div class="mv-ts-cloud r"></div>' +
      '<div class="mv-ts-dust" aria-hidden="true">' + tsDust + '</div>' +
      '<div class="mv-ts-word">天机</div><div class="mv-ts-ring" aria-hidden="true"></div><div class="mv-ts-seal">天机</div>' +
      '<div class="mv-ts-slogan">一人一盘，讲透一生</div></figure></div>';
    wrap.innerHTML = titleScene + CP_PANELS.map(function (rec) {
      return '<div class="mv-scene" data-pid="' + rec.pid + '">' +
        cpFigure(rec.pid, rec.inner, rec.attrs, 'mv-fig', rec.img) + '</div>';
    }).join('');
    // 每场加一层前景云（纵深视差：底图慢、文字中、前景快）
    wrap.querySelectorAll('.mv-scene:not([data-pid="title"]) .mv-fig').forEach(function (fig) {
      fig.insertAdjacentHTML('beforeend', '<div class="mv-fgcloud" aria-hidden="true"></div>');
    });
    // 环境光随段落（第二十八节）：看财暖金、姻缘柔红、定档与健康偏冷青——
    // 只在电影树上加一层低强度色洗，压在画面与人物之上、数据层之下，不动母版图
    var MV_TINT = { p12: 'warm', p13: 'rose', p09: 'cool', p16: 'cool' };
    wrap.querySelectorAll('.mv-scene').forEach(function (sc) {
      var pid = sc.getAttribute('data-pid');
      var fig = sc.querySelector('.mv-fig');
      if (!fig) return;
      if (MV_TINT[pid]) fig.insertAdjacentHTML('beforeend',
        '<div class="mv-tint ' + MV_TINT[pid] + '" aria-hidden="true"></div>');
      // 收尾合卷：末场最后 0.9 秒两扇卷面自两侧缓合（仪式节拍，只长在电影树）
      if (pid === 'p10') fig.insertAdjacentHTML('beforeend',
        '<div class="mv-close l" aria-hidden="true"></div><div class="mv-close r" aria-hidden="true"></div>');
    });
    // 星衡动漫表演层（第三十一节定版）：人物只许在片头迎客（p01）与收尾送客（p10）两处露脸，
    // 中间各场一律不放人物——画面主角是盘面、卷轴、秤、大运路线等物件与字。
    // 旧版讲述 talk-a/b、指卷轴 point-scroll、严肃特写 serious 三类片段全部退场，不再注入；
    // 右侧常驻主讲人小窗（mv-guide）已整列取消。只长在电影树上，长条/逐格版不受影响。
    wrap.querySelectorAll('.mv-scene').forEach(function (sc) {
      var pid = sc.getAttribute('data-pid');
      var fig = sc.querySelector('.mv-fig');
      if (!fig) return;
      var spec = null;
      if (pid === 'p01') spec = { n: 'xh-welcome', cls: 'welcome', kind: 'once', dur: 4.0 };
      else if (pid === 'p10') spec = { n: 'xh-farewell', cls: 'farewell', kind: 'once', dur: 4.0 };
      if (!spec) return;
      fig.insertAdjacentHTML('beforeend',
        '<video class="mv-vid ' + spec.cls + '" data-kind="' + spec.kind + '" data-vdur="' + spec.dur + '"' +
        ' src="assets/comic/anime/' + spec.n + '.mp4" poster="assets/comic/anime/' + spec.n + '.jpg"' +
        ' muted playsinline preload="none"' + (spec.kind === 'loop' ? ' loop' : '') + ' aria-hidden="true"></video>');
    });
    // 电影气泡字号与长条版同源：长条版已实测拟合（cqw 比例与容器宽无关），按 data-t 对位抄过来，
    // 免得电影场景 display:none 时量不到尺寸、拟合失效
    var stripBubs = {};
    document.querySelectorAll('#comic .cp-bub').forEach(function (b) {
      var s = b.querySelector('[data-t]');
      if (s && b.style.fontSize) stripBubs[s.getAttribute('data-t')] = b.style.fontSize;
    });
    wrap.querySelectorAll('.cp-bub').forEach(function (b) {
      var s = b.querySelector('[data-t]');
      if (s && stripBubs[s.getAttribute('data-t')]) b.style.fontSize = stripBubs[s.getAttribute('data-t')];
    });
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
    // 四柱场大图（第三十一节定版）：电影里讲四柱这一场，画面给观众一张本人盘的大图——
    // 用本人数据现画（四柱干支五行上色、日主标出、藏干小字），占满主画面整场停留，
    // 不是素材图、不是别人的盘；母版卷轴图与字牌只留在长条/逐格版。大图盖住本场
    // 母版与气泡（台词仍走字幕条＋旁白，字幕条在舞台下方，与大图文字互不压）。
    if (fig2 && MV.pan) fig2.insertAdjacentHTML('beforeend', mvBigChartHTML(MV.pan));
    fitComicText(wrap);
    buildMovieTimeline();
  }

  // 本人四柱大图（电影 p02 专用）：数据与原盘卡同源（annotateColumns 同一份标注），
  // 版式按大图重排——柱名在上、十神小字、天干大字、地支大字、藏干小字逐行；
  // 日柱整柱描金＋日主印，日干另挂「日主」标。五行色走全站定版 wx-* 类。
  function mvBigChartHTML(pan) {
    var ann = R.annotateColumns(pan.day_master, pan.columns);
    var cols = COLS.map(function (pair) {
      var key = pair[0], col = pan.columns[key], stems = ann[key];
      var cg = col.canggan.map(function (c, i) {
        return '<div class="bc-cg-row">' + wxSpan(c.gan, ganCls(c.gan)) +
          '<span class="bc-cg-ss">' + esc(stems[i + 1].shishen) + '</span></div>';
      }).join('');
      return '<div class="bc-col' + (key === 'day' ? ' day' : '') + '">' +
        '<div class="bc-name">' + pair[1] + (key === 'day' ? '<span class="bc-daymark">日主</span>' : '') + '</div>' +
        '<div class="bc-ss">' + esc(stems[0].shishen) + '</div>' +
        '<div class="bc-gan">' + wxSpan(col.gan, ganCls(col.gan)) + '</div>' +
        '<div class="bc-zhi">' + wxSpan(col.zhi, zhiCls(col)) + '</div>' +
        '<div class="bc-cg">' + cg + '</div></div>';
    }).join('');
    return '<div class="mv-bigchart" aria-hidden="true">' + cols + '</div>';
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
      // 重锤场带称呼（点名第二、第三处）：秤定格与姻缘钉死的字幕/旁白在句首带上称呼，
      // 气泡与横幅原文一字不动，只动字幕这一层
      if (MV.codename && pid === 'p09' && cues.length) {
        cues[0].text = MV.codename + '，' + cues[0].text;
      }
      if (MV.codename && pid === 'p13') {
        var named13 = false;
        cues.forEach(function (c) {
          if (!named13 && c.text.indexOf('钉死') >= 0) { c.text = MV.codename + '，' + c.text; named13 = true; }
        });
      }
      var sum = 0;
      cues.forEach(function (c) {
        c.dur = mvClamp(0.95 + c.text.length * 0.10, 1.7, 5.6);
        sum += c.dur;
      });
      var dur = mvClamp(sum + 0.7, 5.0, 10); // 场长下限 5.0 秒（加片头与性格两场后全长仍压回 90 秒内）
      if (pid === 'title') dur = 3.4; // 片头定长：起势即走，不拖
      // 配音接管场长：本场有旁白时整场以音频为准（见下方 cues 赋值后的同比例收放），
      // 音频起止跟场切换对齐（见 mvSyncAudio）
      var vsc = MV.voice && MV.voice.scenes[pid];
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
      // 重锤印落点：秤格在横幅亮起时、姻缘格在「钉死」那句开口时
      var stampEl = fig.querySelector('.mv-stamp'), stampAt = null;
      if (stampEl) {
        if (pid === 'p09') stampAt = 0.55;
        else {
          cues.forEach(function (c) { if (stampAt == null && c.text.indexOf('钉死') >= 0) stampAt = c.start; });
          if (stampAt == null) stampAt = cues.length ? cues[cues.length - 1].start : 0.6;
        }
      }
      var vidEl = fig.querySelector('.mv-vid');
      var vidKind = vidEl ? vidEl.getAttribute('data-kind') : null;
      // 严肃特写落点：p09 等秤梁回稳（0.5 起、2.3 秒走完）后的定格拍切入；p13 用「钉死」印的落点
      var vidStart = vidKind === 'serious' ? (pid === 'p09' ? 2.85 : (stampAt != null ? stampAt : 0.6)) : 0;
      // 配音场长定版：场长 = 音频时长＋0.6 秒收尾气口（片头保 3.4 秒起势、其余场下限 3.2 秒），
      // 字幕时间轴、重锤落点、特写落点按同一比例收放，音画始终同一步调
      if (vsc) {
        var nd = pid === 'title' ? Math.max(3.4, vsc.dur + 0.6) : Math.max(3.2, vsc.dur + 0.6);
        var kk = nd / dur;
        dur = nd;
        cues.forEach(function (c) { c.start *= kk; c.dur *= kk; });
        if (stampAt != null) stampAt *= kk;
        if (vidStart) vidStart = Math.min(vidStart * kk, dur - 0.3);
        // 字幕贴着开口走（第三十节）：把字幕时间轴整段映射到发声窗
        // [0.12, 0.12＋音频时长]——第一句在开口那一刻起字、末句收在收声那一刻，
        // 声画同一步调，不许字幕先跑或声音先跑。气口＝场长比音频多出的 0.6 秒：
        // 场首 0.12 秒先见人后闻声，场尾余下约 0.48 秒留白收势。
        if (cues.length) {
          var c0 = cues[0].start;
          var cspan = cues[cues.length - 1].start + cues[cues.length - 1].dur - c0;
          if (cspan > 0) {
            cues.forEach(function (c) {
              var ns = 0.12 + ((c.start - c0) / cspan) * vsc.dur;
              c.dur = (c.dur / cspan) * vsc.dur;
              c.start = ns;
            });
            // 姻缘重锤印跟着「钉死」那句走：句挪了，印随句重定位
            if (pid === 'p13' && stampAt != null) {
              cues.forEach(function (c) { if (c.text.indexOf('钉死') >= 0) stampAt = c.start; });
            }
          }
        }
      }
      MV.scenes.push({
        pid: pid, el: sc, fig: fig, start: MV.total, dur: dur, cues: cues,
        // 四柱大图场镜头定住：占满主画面停留展示，不推不移（第三十一节）
        cam: pid === 'p02' ? [1, 1, 0, 0, 0, 0] : mvCamFor(pid, MV.scenes.length), beam: beam,
        imgEl: fig.querySelector('img.base'), fgEl: fig.querySelector('.mv-fgcloud'),
        stamp: stampEl ? { el: stampEl, at: stampAt } : null, punchAt: stampAt,
        vidEl: vidEl, vidKind: vidKind,
        vidDur: vidEl ? parseFloat(vidEl.getAttribute('data-vdur')) : 0, vidStart: vidStart,
        ts: pid === 'title' ? {
          cl: fig.querySelector('.mv-ts-cloud.l'), cr: fig.querySelector('.mv-ts-cloud.r'),
          seal: fig.querySelector('.mv-ts-seal'), word: fig.querySelector('.mv-ts-word'),
          ring: fig.querySelector('.mv-ts-ring'), slogan: fig.querySelector('.mv-ts-slogan')
        } : null,
        closes: Array.prototype.slice.call(fig.querySelectorAll('.mv-close')),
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
    if (s.ts) { // 片头：云分、字亮、印落，全是场内时间的函数
      var cp = mvSmooth(mvClamp(lt / 1.3, 0, 1));
      if (s.ts.cl) s.ts.cl.style.transform = 'translateX(' + (-cp * 58).toFixed(2) + '%)';
      if (s.ts.cr) s.ts.cr.style.transform = 'translateX(' + (cp * 58).toFixed(2) + '%)';
      var wp = mvClamp((lt - 0.25) / 0.7, 0, 1);
      if (s.ts.word) {
        s.ts.word.style.opacity = wp.toFixed(3);
        s.ts.word.style.transform = 'scale(' + (1.07 - 0.07 * mvSmooth(wp)).toFixed(3) + ')';
      }
      // 落印前短拍：印落（1.35s）之前先起一圈金环收光，0.95–1.35 秒走完，印到环散
      var rk = mvClamp((lt - 0.95) / 0.4, 0, 1);
      if (s.ts.ring) {
        s.ts.ring.style.opacity = rk <= 0 ? '0' : (Math.sin(Math.PI * rk) * 0.85).toFixed(3);
        s.ts.ring.style.transform = 'translate(-50%, -50%) scale(' + (0.55 + 0.8 * rk).toFixed(3) + ')';
      }
      var sk = mvClamp((lt - 1.35) / 0.38, 0, 1), sb = mvBackOut(sk);
      if (s.ts.seal) {
        s.ts.seal.style.opacity = sk <= 0 ? '0' : '1';
        s.ts.seal.style.transform = 'translateY(' + (-150 * (1 - sb)).toFixed(1) + '%) scale(' + (2.3 - 1.3 * sb).toFixed(3) + ') rotate(-6deg)';
      }
      // slogan（定版「一人一盘，讲透一生」）：印落定格之后，浅色牌自下轻浮现，不抢大字
      var sg = mvClamp((lt - 1.9) / 0.6, 0, 1);
      if (s.ts.slogan) {
        s.ts.slogan.style.opacity = sg.toFixed(3);
        s.ts.slogan.style.transform = 'translate(-50%, ' + (7 * (1 - mvSmooth(sg))).toFixed(2) + 'px)';
      }
    }
    if (s.closes && s.closes.length) { // 收尾合卷：最后 0.9 秒两扇卷面自两侧缓合到近六成
      var cq = mvSmooth(mvClamp((lt - (s.dur - 0.9)) / 0.9, 0, 1));
      s.closes[0].style.transform = 'translateX(' + (-106 + 58 * cq).toFixed(2) + '%)';
      if (s.closes[1]) s.closes[1].style.transform = 'translateX(' + (106 - 58 * cq).toFixed(2) + '%)';
      s.closes.forEach(function (el) { el.style.opacity = (0.92 * cq).toFixed(3); });
    }
    if (s.stamp) { // 重锤印：冲过头再回稳，盖下就不再动
      var gk = mvClamp((lt - s.stamp.at) / 0.3, 0, 1), gb = mvBackOut(gk);
      s.stamp.el.style.opacity = gk <= 0 ? '0' : '1';
      s.stamp.el.style.transform = 'rotate(-7deg) scale(' + (2.25 - 1.25 * gb).toFixed(3) + ')';
    }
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

  // 表演层同步：与全片同一时钟——当前场该演才演，暂停即停，拖进度按期望时刻对位（无状态、可复现）。
  // 只预加载当前场与下一场；减动效时不播，只停在期望时刻的画面（元素 poster 即同名海报帧）。
  function mvSyncVideos(t, curIdx) {
    MV.scenes.forEach(function (s, k) {
      var v = s.vidEl;
      if (!v) return;
      if ((k === curIdx || k === curIdx + 1) && !v.dataset.pre) {
        v.dataset.pre = '1';
        v.preload = 'auto';
        try { v.load(); } catch (e) {}
      }
      var lt = t - s.start;
      var on = k === curIdx && lt >= s.vidStart && lt <= s.dur;
      if (s.vidKind === 'serious') {
        v.classList.toggle('on', !!on);
        s.fig.classList.toggle('mv-serious-on', !!on);
      }
      if (!on) { if (!v.paused) v.pause(); return; }
      var exp = s.vidKind === 'loop' ? (lt % s.vidDur) : mvClamp(lt - s.vidStart, 0, s.vidDur);
      if (s.vidKind !== 'loop' && exp >= s.vidDur - 0.03) {
        // 一次性片段演完就停在末帧（迎客站姿/卷轴呈示/严肃点头定住/送客微笑），不许被 play() 拉回重播
        if (!v.paused) v.pause();
        if (v.readyState >= 1 && !v.seeking && Math.abs(v.currentTime - s.vidDur) > 0.3) {
          try { v.currentTime = s.vidDur; } catch (e) {}
        }
        return;
      }
      if (MV.playing && !comicAnim.reduced) {
        if (v.paused) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
        // 数据未到（readyState<2）或正 seek 中不做漂移校正：反复写 currentTime 会把待定的 seek 一直顶掉、片子永远起不来
        if (s.vidKind !== 'loop' && v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - exp) > 0.45) {
          try { v.currentTime = exp; } catch (e) {}
        }
      } else {
        if (!v.paused) v.pause();
        if (!v.seeking && Math.abs(v.currentTime - exp) > 0.3) {
          try { v.currentTime = exp; } catch (e) {}
        }
      }
    });
  }
  function mvPauseAllVideos() {
    MV.scenes.forEach(function (s) { if (s.vidEl && !s.vidEl.paused) s.vidEl.pause(); });
  }

  // 旁白同步（第二十八节）：与表演层同一套无状态口径——当前场才出声，暂停即停，
  // 拖进度按期望时刻对位。音频在场切换后 0.12 秒起声（先见人、再闻声），
  // 播完本场就停在末尾，不许被 play() 拉回重播。减动效时永不出声。
  function mvSyncAudio(t, curIdx) {
    if (!MV.audioEl) {
      MV.audioEl = new Audio();
      MV.audioEl.preload = 'auto';
    }
    var el = MV.audioEl;
    el.muted = !!MV.muted;
    if (!MV.voice) { if (!el.paused) el.pause(); return; }
    var s = MV.scenes[curIdx];
    var info = s && MV.voice.scenes[s.pid];
    if (!info) { if (!el.paused) el.pause(); MV.audioPid = null; return; }
    if (MV.audioPid !== s.pid) {
      MV.audioPid = s.pid;
      MV.audioDone = false;
      el.src = info.src;
      try { el.load(); } catch (e) {}
    }
    var lt = t - s.start;
    var exp = lt - 0.12;
    if (exp < 0 || exp > info.dur + 0.3) { if (!el.paused) el.pause(); return; }
    if (MV.audioDone) { if (!el.paused) el.pause(); return; }
    if (MV.playing && !comicAnim.reduced) {
      if (el.paused && !el.ended) { var pr = el.play(); if (pr && pr.catch) pr.catch(function () {}); }
      if (el.readyState >= 2 && Math.abs(el.currentTime - exp) > 0.5) {
        try { el.currentTime = exp; } catch (e) {}
      }
      if (el.ended || el.currentTime >= info.dur - 0.03) MV.audioDone = true;
    } else {
      if (!el.paused) el.pause();
      if (el.readyState >= 1 && Math.abs(el.currentTime - exp) > 0.4) {
        try { el.currentTime = exp; } catch (e) {}
      }
    }
  }
  function mvPauseAudio() {
    if (MV.audioEl && !MV.audioEl.paused) MV.audioEl.pause();
  }

  // 背景音乐（第三十节立项，第三十三节补量到四首）：通用底乐四首，全是程序化
  // 合成的古筝/琵琶风拨弦（assets/audio/bgm-*.mp3，32 秒无缝循环，来源与授权
  // 口径见 tools/make_bgm.py）。用户定版：音乐做几个通用的就行，不必一人一版。
  // 按段落选曲：片头与平述（旺衰逐项）用疏朗款、看财/姻缘等正文用流水款、
  // 收尾用沉稳款，未列名的场次回落原曲（默认轮换）；带重锤印的场（秤定格、
  // 姻缘钉死）音乐再压低一档，给落印让出声场。与旁白同一时钟口径：电影在播
  // 才响、暂停即停、拖进度不断裂（同段内换场不换曲、曲子自顾自走；跨段换曲
  // 时旧曲收、新曲自 0 起）；旁白出声时自动让位低一档，无配音的盘也照样有乐；
  // 片头 1.6 秒渐入、收尾 2.5 秒渐出；减动效不出声（与旁白同规矩）；
  // 静音开关一并管旁白与音乐，状态存本机。
  var BGM_BASE = 0.40, BGM_DUCK = 0.14, BGM_PUNCH = 0.7;
  var BGM_TRACKS = {
    sparse: 'assets/audio/bgm-sparse.mp3',
    flow: 'assets/audio/bgm-flow.mp3',
    calm: 'assets/audio/bgm-calm.mp3',
    main: 'assets/audio/bgm-zheng.mp3'
  };
  var BGM_SEG = {
    title: 'sparse', p01: 'sparse',
    p11: 'sparse', p11b: 'sparse', p03: 'sparse', p04: 'sparse', p05: 'sparse',
    p06: 'sparse', p07: 'sparse', p08: 'sparse', p09: 'sparse',
    p12: 'flow', p13: 'flow', p15: 'flow', p16: 'flow', p14: 'flow',
    p10: 'calm'
  };
  function mvBgmTrackFor(pid) { return BGM_SEG[pid] || 'main'; }
  function mvBgmSceneAt(t) {
    if (!MV.scenes.length) return null;
    var i = MV.scenes.length - 1;
    while (i > 0 && MV.scenes[i].start > t) i--;
    return MV.scenes[i];
  }
  function mvBgmEnsure() {
    if (!MV.bgmEl) {
      MV.bgmEl = new Audio();
      MV.bgmEl.loop = true;
      MV.bgmEl.preload = 'auto';
      // 其余三首先预加载，跨段换曲时不等网络
      Object.keys(BGM_TRACKS).forEach(function (k) {
        var a = new Audio();
        a.preload = 'auto';
        a.src = BGM_TRACKS[k];
        MV.bgmPre.push(a);
      });
    }
    return MV.bgmEl;
  }
  function mvBgmTarget(t) {
    if (!MV.playing || comicAnim.reduced || MV.muted) return 0;
    var duck = !!(MV.voice && MV.audioEl && !MV.audioEl.paused && MV.audioPid);
    var v = duck ? BGM_DUCK : BGM_BASE;
    var sc = mvBgmSceneAt(t);
    if (sc && sc.punchAt != null) v *= BGM_PUNCH; // 重锤场再压一档
    v *= mvClamp(t / 1.6, 0, 1);
    v *= mvClamp((MV.total - t) / 2.5, 0, 1);
    return v;
  }
  function mvSyncBgm(t) {
    var el = mvBgmEnsure();
    var target = mvBgmTarget(t);
    // 按段落选曲：当前场所属段落变了就换曲（新曲自 0 起、音量先沉下去再爬回，
    // 听感是旧曲收新曲起）；同段内换场不换曲，乐曲自顾自循环不被进度打断
    var sc = mvBgmSceneAt(t);
    var want = mvBgmTrackFor(sc ? sc.pid : null);
    if (want !== MV.bgmTrack) {
      MV.bgmTrack = want;
      MV.bgmVol = Math.min(MV.bgmVol, 0.04);
      el.src = BGM_TRACKS[want];
      try { el.currentTime = 0; } catch (e) {}
    }
    if (target > 0 && el.paused) { var pr = el.play(); if (pr && pr.catch) pr.catch(function () {}); }
    // 音量爬升按真实时间走（时间常数约 0.12 秒），不绑帧率——慢设备上让位/回升也不拖
    var now = performance.now();
    var dt = MV.bgmLastTs ? Math.min(0.25, (now - MV.bgmLastTs) / 1000) : 0.016;
    MV.bgmLastTs = now;
    var k = 1 - Math.exp(-dt / 0.12);
    MV.bgmVol += (target - MV.bgmVol) * k;
    if (Math.abs(target - MV.bgmVol) < 0.003) MV.bgmVol = target;
    el.volume = mvClamp(MV.bgmVol, 0, 1);
    if (target === 0 && MV.bgmVol <= 0.003 && !el.paused) el.pause();
  }
  function mvPauseBgm() {
    if (MV.bgmEl && !MV.bgmEl.paused) MV.bgmEl.pause();
    MV.bgmVol = 0;
    if (MV.bgmEl) MV.bgmEl.volume = 0;
  }
  function mvSetMuted(m) {
    MV.muted = !!m;
    try { window.localStorage.setItem('tianjiMvMuted', MV.muted ? '1' : '0'); } catch (e) {}
    var btn = $('mv-mute');
    if (btn) {
      btn.textContent = MV.muted ? '开声' : '静音';
      btn.setAttribute('aria-pressed', MV.muted ? 'true' : 'false');
    }
    if (MV.audioEl) MV.audioEl.muted = MV.muted;
    if (MV.muted) mvPauseBgm();
    else if (MV.playing) mvSyncBgm(MV.t);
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
      var sx = c[2] + (c[3] - c[2]) * e;
      var sy = c[4] + (c[5] - c[4]) * e;
      var ss = c[0] + (c[1] - c[0]) * e;
      // 镜头静止（2026-12-31 定版）：正弦晃动、重锤猛推、纵深视差全撤，画面钉死
      s.fig.style.transform = (ss === 1 && sx === 0 && sy === 0) ? '' :
        'translate(' + sx.toFixed(2) + '%, ' + sy.toFixed(2) + '%) scale(' + ss.toFixed(3) + ')';
      // 本场头一回露面时按电影里的真实尺寸再拟合一遍字号与四柱大图：
      // 建场时场景还藏着量不到尺寸，长条版的字号搬过来会溢出（牌子末行被裁）
      if (!s.fitted) {
        s.fitted = true;
        fitComicText(s.fig);
        fitBigChart(s.fig);
      }
      if (lt >= -0.55) mvSceneFx(s, Math.max(0, lt));
    });
    // 转场：云雾掩映 / 金光扫过 / 卷轴收展 按场轮换（卷轴场 p02 固定卷轴），只在入场 0.7 秒内演
    if (!MV.fxEls) {
      MV.fxEls = {
        cloud: document.querySelector('.mv-fx-cloud'),
        gold: document.querySelector('.mv-fx-gold'),
        scroll: document.querySelector('.mv-fx-scroll'),
        sl: document.querySelector('.mv-fx-scroll i.l'),
        sr: document.querySelector('.mv-fx-scroll i.r')
      };
    }
    var fx = MV.fxEls, fsc = MV.scenes[i], flt = t - fsc.start;
    var ftype = fsc.pid === 'p02' ? 2 : (i % 3);
    var fph = mvClamp(flt / 0.7, 0, 1), fshow = i > 0 && flt >= 0 && flt < 0.7;
    if (fx.cloud) {
      fx.cloud.style.opacity = fshow && ftype === 0 ? (Math.sin(Math.PI * fph) * 0.95).toFixed(3) : '0';
      if (ftype === 0) fx.cloud.style.transform = 'scale(' + (1.12 - 0.12 * fph).toFixed(3) + ') translateX(' + ((fph - 0.5) * 6).toFixed(2) + '%)';
    }
    if (fx.gold) {
      fx.gold.style.opacity = fshow && ftype === 1 ? (Math.sin(Math.PI * fph) * 0.9).toFixed(3) : '0';
      if (ftype === 1) fx.gold.style.transform = 'translateX(' + (-60 + fph * 330).toFixed(1) + '%) skewX(-12deg)';
    }
    if (fx.scroll) {
      fx.scroll.style.opacity = fshow && ftype === 2 ? '1' : '0';
      if (ftype === 2) {
        var foff = (mvSmooth(fph) * 108).toFixed(2);
        if (fx.sl) fx.sl.style.transform = 'translateX(-' + foff + '%)';
        if (fx.sr) fx.sr.style.transform = 'translateX(' + foff + '%)';
      }
    }
    // 场名牌
    if (i !== MV.cur) {
      MV.cur = i;
      var curPid = MV.scenes[i].pid;
      $('mv-title').textContent = '第 ' + (i + 1) + ' 场 · ' + (MV_NAMES[curPid] || '');
      // 片头场无牌；四柱大图场牌子会压住年柱柱名，一并让位（第三十一节：字不许互相压）
      $('mv-title').style.opacity = (curPid === 'title' || curPid === 'p02') ? '0' : '';
    }
    // 字幕：当前场当前句，逐字上屏（主讲人小窗已取消，talking 只留给重断留白判定）
    var s = MV.scenes[i], lt = t - s.start, cue = null;
    s.cues.forEach(function (c) { if (lt >= c.start && lt < c.start + c.dur) cue = c; });
    var talking = false, txt = '';
    if (cue) {
      var typeDur = Math.min(cue.dur * 0.62, 0.3 + cue.text.length * 0.05);
      var n = Math.floor(cue.text.length * mvClamp((lt - cue.start) / typeDur, 0, 1));
      txt = cue.text.slice(0, n);
      talking = n < cue.text.length;
    }
    // 重断前留白：重锤落点前 0.4 秒字幕清空、嘴停——先静一拍，断语再落
    if (s.punchAt != null && lt >= s.punchAt - 0.4 && lt < s.punchAt) { txt = ''; talking = false; }
    if (txt !== MV.subShown) {
      MV.subShown = txt;
      $('mv-sub-text').textContent = txt;
    }
    mvSyncVideos(t, i);
    mvSyncAudio(t, i);
    mvSyncBgm(t);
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
    // 在线配音若在建电影之后才到，开播前补挂并按音频重排场长
    if (!MV.voice && VOICE_LIVE[MV.voiceKey]) {
      MV.voice = VOICE_LIVE[MV.voiceKey];
      buildMovieTimeline();
    }
    if (MV.ended || MV.t >= MV.total) {
      MV.t = 0; MV.ended = false;
      $('mv-endcard').hidden = true;
    }
    MV.playing = true;
    $('mv-stage').classList.remove('mv-paused');
    $('mv-play').textContent = '暂停';
    MV.lastTs = performance.now();
    cancelAnimationFrame(MV.raf);
    MV.raf = requestAnimationFrame(mvLoop);
  }
  function mvPause() {
    MV.playing = false;
    cancelAnimationFrame(MV.raf);
    mvPauseAllVideos();
    mvPauseAudio();
    mvPauseBgm();
    $('mv-stage').classList.add('mv-paused');
    if (!MV.ended) $('mv-play').textContent = '继续';
  }
  function mvFinish() {
    MV.playing = false;
    MV.ended = true;
    cancelAnimationFrame(MV.raf);
    mvPauseAllVideos();
    mvPauseAudio();
    mvPauseBgm();
    $('mv-endcard').hidden = false;
    $('mv-play').textContent = '重播';
  }
  function mvStopClock() {
    MV.playing = false;
    cancelAnimationFrame(MV.raf);
    mvPauseAudio();
    mvPauseBgm();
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
    // 全程金粉微粒（16 颗，CSS 动画驱动，暂停随全场冻结）
    var dust = $('mv-dust');
    if (dust && !dust.childElementCount) {
      var dh = '';
      for (var di = 0; di < 16; di++) {
        var dsz = 5 + (di * 7) % 7;
        dh += '<span style="left:' + (2 + (di * 53) % 95) + '%;top:' + (4 + (di * 29) % 90) + '%;width:' + dsz + 'px;height:' + dsz +
          'px;animation-duration:' + (5 + (di % 6)) + 's;animation-delay:-' + (di * 0.7).toFixed(1) + 's"></span>';
      }
      dust.innerHTML = dh;
    }
    mvRender(0);
    $('mv-play').textContent = '暂停';
    $('mv-endcard').hidden = true;
  }
  (function bindMovieControls() {
    $('mv-play').addEventListener('click', function () {
      if (MV.playing) mvPause(); else mvPlay();
    });
    $('mv-mute').addEventListener('click', function () { mvSetMuted(!MV.muted); });
    if (MV.muted) { $('mv-mute').textContent = '开声'; $('mv-mute').setAttribute('aria-pressed', 'true'); }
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
    // 点页头「天机」直接回首页（2026-12-31 用户定）：停电影、收起结果、回到顶部
    var siteHead = document.querySelector('.site-head');
    if (siteHead) {
      siteHead.style.cursor = 'pointer';
      siteHead.title = '回首页';
      siteHead.addEventListener('click', function () {
        if (MV.playing) mvPause();
        var r = $('result'); if (r) r.hidden = true;
        var df = $('detail-fold'); if (df) df.open = false;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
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
    videos: function () {
      return MV.scenes.filter(function (s) { return !!s.vidEl; }).map(function (s) {
        return { pid: s.pid, kind: s.vidKind, start: s.vidStart, ct: s.vidEl.currentTime, paused: s.vidEl.paused, on: s.vidEl.classList.contains('on') };
      });
    },
    seek: function (t) { mvSeek(t); },
    play: function () { mvPlay(); },
    pause: function () { mvPause(); },
    // 配音自验钩子：逐场旁白稿（字幕句拼接）、配音钥匙、清单命中与音轨状态
    get voiceReady() { return VOICE_READY; },
    voiceKey: function () { return MV.voiceKey || null; },
    voice: function () {
      return MV.voice ? { key: MV.voiceKey, pids: Object.keys(MV.voice.scenes) } : null;
    },
    liveVoice: function () {
      return MV.voiceKey && VOICE_LIVE[MV.voiceKey]
        ? Object.keys(VOICE_LIVE[MV.voiceKey].scenes) : null;
    },
    voicePending: function () { return !!(MV.voiceKey && VOICE_PENDING[MV.voiceKey]); },
    script: function () {
      return MV.scenes.map(function (s) {
        // 逐句拼接：上一句没收尾标点就补一个句号，免得旁白在句间粘连
        var text = s.cues.reduce(function (acc, c) {
          if (!acc) return c.text;
          return acc + (/[。！？；]$/.test(acc) ? '' : '。') + c.text;
        }, '');
        return { pid: s.pid, name: MV_NAMES[s.pid] || '', start: s.start, dur: s.dur, text: text };
      });
    },
    audio: function () {
      var el = MV.audioEl;
      return el ? { pid: MV.audioPid, ct: el.currentTime, paused: el.paused, muted: el.muted, src: el.getAttribute('src') || '' } : null;
    },
    // 背景音乐自验钩子（第三十节，第三十三节加当前曲目）：元素状态、实时音量（含让位/重锤档位）、静音态、段落选曲
    bgm: function () {
      var el = MV.bgmEl;
      return el ? { paused: el.paused, ct: el.currentTime, vol: el.volume, muted: MV.muted, src: el.getAttribute('src') || '', track: MV.bgmTrack } : null;
    },
    setMuted: function (m) { mvSetMuted(!!m); },
    // 字幕时间轴（第三十节声画对位自验用）：逐场逐句起止（影片时间）
    cues: function () {
      var out = [];
      MV.scenes.forEach(function (s) {
        s.cues.forEach(function (c, ci) {
          out.push({ pid: s.pid, idx: ci, start: s.start + c.start, dur: c.dur, text: c.text });
        });
      });
      return out;
    }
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

  // ---------- 类目核心图＋官话/大白话分层（2026-12-31 用户定版） ----------
  // 每章顺序：核心图（canvas 画成图片）→ 官话（原文层）→ 大白话（断语＋依据层）。
  // 图数据只读 report.js 的 coreCards（模块现成定档结果），这里只负责画与排版。
  var WX_COLOR = { '木': '#3eb06f', '火': '#e2483d', '土': '#c9852f', '金': '#e6c34d', '水': '#4390dc' };
  var coreImgJobs = [];

  function wrapLines(ctx, text, maxW) {
    var lines = [], cur = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (cur && ctx.measureText(cur + ch).width > maxW) { lines.push(cur); cur = ch; }
      else cur += ch;
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }
  function fitLines(ctx, text, base, min, weight, family, maxW, maxLines) {
    var size = base, lines = [];
    while (size > min) {
      ctx.font = weight + ' ' + size + 'px ' + family;
      lines = wrapLines(ctx, text, maxW);
      if (lines.length <= maxLines) break;
      size -= 2;
    }
    ctx.font = weight + ' ' + size + 'px ' + family;
    return { size: size, lines: wrapLines(ctx, text, maxW) };
  }

  function drawCoreCanvas(data, codeLabel) {
    var W = 1080, MX = 64, CW = W - MX * 2;
    var scratch = document.createElement('canvas').getContext('2d');
    var SANS = '"Noto Sans CJK SC", "PingFang SC", sans-serif';
    var SERIF = 'MaShanZheng, "Kaiti SC", "STKaiti", KaiTi, serif';
    // ---- 量尺寸 ----
    var head = fitLines(scratch, data.headline, 56, 36, '600', SANS, CW, 2);
    var rows = data.rows.map(function (r) {
      var v = fitLines(scratch, String(r[1]), 34, 28, '400', SANS, CW - 190, 2);
      return { k: r[0], lines: v.lines, size: v.size };
    });
    var y = 48;                       // 顶栏（品牌＋印）
    y += 118;                         // 顶栏块
    y += 88;                          // 类目名块
    var headH = head.lines.length * Math.round(head.size * 1.32);
    y += headH + 24;                  // 结论大字
    y += 34;                          // 朱砂线
    rows.forEach(function (r) { y += r.lines.length * 48 + 30; });
    y += 8;
    var quads = data.quads || [];
    y += quads.length * 118;          // 四柱条
    y += 62;                          // 页脚
    var H = y + 10;
    // ---- 正式画 ----
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#FCF8EE'); grad.addColorStop(0.55, '#F9F3E4'); grad.addColorStop(1, '#F6EFDD');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#E2D5B8'; ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, W - 28, H - 28);
    var cy = 48;
    // 顶栏：品牌名（左）＋朱砂印（右，印文＝类目单字）
    ctx.fillStyle = '#2E3B33';
    ctx.font = '46px ' + SERIF; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    var brand = (($('site-name') && $('site-name').getAttribute('data-name')) || '天机');
    ctx.fillText(brand.split('').join(' '), MX, cy + 42);
    var sealTxt = data.seal || '衡';
    ctx.fillStyle = '#B03A30';
    var sx = W - MX - 62, sy = cy - 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(sx, sy, 62, 62, 10); else ctx.rect(sx, sy, 62, 62);
    ctx.fill();
    ctx.fillStyle = '#FBF6E9'; ctx.font = '38px ' + SERIF; ctx.textAlign = 'center';
    ctx.fillText(sealTxt, sx + 31, sy + 45);
    ctx.textAlign = 'left';
    cy += 118;
    // 类目名
    ctx.fillStyle = '#2E3B33'; ctx.font = '64px ' + SERIF; ctx.textAlign = 'center';
    ctx.fillText(data.module.split('').join(' '), W / 2, cy + 58);
    ctx.textAlign = 'left';
    cy += 88;
    // 结论大字
    ctx.fillStyle = '#2E3B33';
    ctx.font = '600 ' + head.size + 'px ' + SANS; ctx.textAlign = 'center';
    head.lines.forEach(function (ln, i) { ctx.fillText(ln, W / 2, cy + head.size + i * Math.round(head.size * 1.32)); });
    ctx.textAlign = 'left';
    cy += headH + 24;
    // 朱砂线
    ctx.fillStyle = '#B03A30';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(W / 2 - 60, cy, 120, 5, 3); else ctx.fillRect(W / 2 - 60, cy, 120, 5);
    ctx.fill();
    cy += 34;
    // 条目行
    rows.forEach(function (r, ri) {
      ctx.fillStyle = '#9A8757'; ctx.font = '30px ' + SANS;
      ctx.fillText(r.k, MX, cy + 36);
      ctx.fillStyle = '#3D3A31'; ctx.font = r.size + 'px ' + SANS;
      r.lines.forEach(function (ln, i) { ctx.fillText(ln, MX + 190, cy + 36 + i * 48); });
      cy += r.lines.length * 48 + 30;
      if (ri < rows.length - 1) {
        ctx.strokeStyle = '#DCCFA9'; ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath(); ctx.moveTo(MX, cy - 16); ctx.lineTo(W - MX, cy - 16); ctx.stroke();
        ctx.setLineDash([]);
      }
    });
    cy += 8;
    // 四柱条：干支按五行上色
    var CAPS = ['年柱', '月柱', '日柱', '时柱'];
    quads.forEach(function (q) {
      var cellW = 76, totalW = cellW * 8, x0 = (W - totalW) / 2;
      if (q.label) {
        ctx.fillStyle = '#B03A30'; ctx.font = '28px ' + SANS; ctx.textAlign = 'center';
        ctx.fillText(q.label, x0 - 44, cy + 78);
        ctx.textAlign = 'left';
      }
      ctx.font = '20px ' + SANS; ctx.fillStyle = '#8B8574'; ctx.textAlign = 'center';
      for (var p = 0; p < 4; p++) ctx.fillText(CAPS[p], x0 + cellW * (p * 2 + 1), cy + 24);
      ctx.font = '700 48px ' + SANS;
      q.chars.forEach(function (c, i) {
        ctx.fillStyle = WX_COLOR[c.wx] || '#2E3B33';
        ctx.fillText(c.ch, x0 + cellW * i + cellW / 2, cy + 82);
      });
      ctx.textAlign = 'left';
      cy += 118;
    });
    // 页脚
    ctx.strokeStyle = '#DCCFA9'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(MX, cy + 6); ctx.lineTo(W - MX, cy + 6); ctx.stroke();
    ctx.fillStyle = '#9A8757'; ctx.font = '24px ' + SANS;
    ctx.fillText(brand + ' · 一人一盘，讲透一生', MX, cy + 44);
    if (codeLabel) {
      ctx.textAlign = 'right';
      ctx.fillText(codeLabel, W - MX, cy + 44);
      ctx.textAlign = 'left';
    }
    return cv;
  }

  function makeCoreImg(data, codeLabel) {
    var img = document.createElement('img');
    img.className = 'core-img';
    img.alt = data.module + '核心图：' + data.headline;
    img.src = drawCoreCanvas(data, codeLabel).toDataURL('image/png');
    coreImgJobs.push({ img: img, data: data, code: codeLabel });
    return img;
  }

  function decorateReport() {
    var rep = $('report');
    if (!rep) return;
    coreImgJobs = [];
    var cards = null;
    try {
      if (currentBook === 'hepan') {
        if (currentHepan) cards = REP.coreCardHepan(currentHepan.panA, currentHepan.codeA, currentHepan.panB, currentHepan.codeB);
      } else if (currentPan) cards = REP.coreCards(currentPan);
    } catch (e) { cards = null; }
    var codeLabel = ''; // 核心图不写客户名字（2026-12-31 用户定：名字只在最开始排盘出现一次）
    rep.querySelectorAll('h3').forEach(function (h3) {
      var sibs = [], n = h3.nextSibling;
      while (n && !(n.nodeType === 1 && n.tagName === 'H3')) { var nx = n.nextSibling; sibs.push(n); n = nx; }
      var markIdx = -1;
      sibs.forEach(function (s, i) {
        if (s.nodeType === 1 && s.tagName === 'P' && s.textContent.trim() === REP.PLAIN_MARK) markIdx = i;
      });
      var title = h3.textContent.trim();
      var anchor = h3;
      if (cards && cards[title]) {
        var img = makeCoreImg(cards[title], codeLabel);
        h3.parentNode.insertBefore(img, h3.nextSibling);
        anchor = img;
      }
      if (markIdx >= 0) {
        var tech = document.createElement('div'); tech.className = 'layer layer-tech';
        var ttag = document.createElement('p'); ttag.className = 'layer-tag'; ttag.textContent = '官话';
        tech.appendChild(ttag);
        var plain = document.createElement('div'); plain.className = 'layer layer-plain';
        var ptag = document.createElement('p'); ptag.className = 'layer-tag'; ptag.textContent = '大白话';
        plain.appendChild(ptag);
        anchor.parentNode.insertBefore(tech, anchor.nextSibling);
        sibs.slice(0, markIdx).forEach(function (s) { tech.appendChild(s); });
        tech.parentNode.insertBefore(plain, tech.nextSibling);
        sibs.slice(markIdx + 1).forEach(function (s) { plain.appendChild(s); });
        var mark = sibs[markIdx];
        if (mark.parentNode) mark.parentNode.removeChild(mark);
      }
    });
    // 书法字体晚到时重画一遍核心图（字体没就位先用衬线兜底，不阻塞正文）
    if (document.fonts && document.fonts.ready) {
      var jobs = coreImgJobs;
      document.fonts.ready.then(function () {
        jobs.forEach(function (j) {
          if (j.img.isConnected) j.img.src = drawCoreCanvas(j.data, j.code).toDataURL('image/png');
        });
      });
    }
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
    if (book.dual) {
      $('hepan-box').hidden = false;
      refreshHepanPickers();
      prefillSlotA();
      if (currentHepan) {
        currentMd = currentHepan.md;
        var hv = REP.validateHepan(currentHepan.md, currentHepan.panA || currentPan, currentHepan.panB);
        $('report-check').innerHTML = hv.ok
          ? '本册（' + esc(book.title) + '）已过自动校验：双盘数据完整、每章断语非空、无禁忌表述、无 hedging 词。'
          : '校验未过：' + hv.violations.map(esc).join('；');
        $('report').innerHTML = mdToHtml(currentHepan.md);
        decorateReport();
        $('btn-print').disabled = false;
        $('btn-md').disabled = false;
      } else {
        currentMd = '';
        $('report-check').innerHTML = '合盘册：填好第二个人，点「合」，先给总断，再逐项展开。';
        $('report').innerHTML = '<p class="pending-note">合盘看两个人怎么互动：日干合不合、婚姻宫撞不撞、' +
          '配偶星对不对号、喜用补不补、桃花涉不涉。填好对方，点「合」就出结果。</p>';
        $('btn-print').disabled = true;
        $('btn-md').disabled = true;
      }
      return;
    }
    $('hepan-box').hidden = true;
    $('btn-print').disabled = false;
    $('btn-md').disabled = false;
    var gen = REP.generateBookWithMeta(currentPan, currentCodename, bookId, { sampleTag: '' });
    var md = gen.text;
    currentMd = md;
    var v = REP.validateBook(md, currentPan, bookId, gen.meta);
    $('report-check').innerHTML = v.ok
      ? '本册（' + esc(book.title) + '）已过自动校验：年份与大运逐字对应、流年干支复算无误、无禁忌表述、健康声明齐全。'
      : '校验未过：' + v.violations.map(esc).join('；');
    $('report').innerHTML = mdToHtml(md);
    decorateReport();
  }

  function renderReport(pan, codename) {
    currentPan = pan;
    currentCodename = codename;
    currentHepan = null;
    slotADirty = false; // 主盘换人，甲方槽重新默认跟随
    renderBook('full');
    buildWenda();
    $('wenda-answer').hidden = true;
    document.querySelectorAll('.wenda-btn').forEach(function (x) { x.classList.remove('active'); });
  }

  // ---------- 点选问答「问星衡」：点题即用本盘＋规则本地算断，过校验才上屏 ----------
  var wendaBuilt = false;
  function buildWenda() {
    if (wendaBuilt) return;
    wendaBuilt = true;
    var groups = {};
    R.QUESTIONS_WENDA.forEach(function (q) {
      if (!groups[q.group]) {
        var gh = document.createElement('div');
        gh.className = 'wenda-group';
        gh.innerHTML = '<p class="wenda-group-name">' + esc(q.group) + '</p>';
        var list = document.createElement('div');
        list.className = 'wenda-list';
        gh.appendChild(list);
        $('wenda-groups').appendChild(gh);
        groups[q.group] = list;
      }
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'wenda-btn';
      b.textContent = q.text;
      b.setAttribute('data-qid', q.id);
      b.addEventListener('click', function () { askWenda(q.id, b); });
      groups[q.group].appendChild(b);
    });
  }
  function askWenda(qid, btn) {
    if (!currentPan) return;
    var ans = R.runWenda(currentPan, qid, new Date().getFullYear());
    var v = REP.validateWenda(ans, currentPan);
    document.querySelectorAll('.wenda-btn').forEach(function (x) {
      x.classList.toggle('active', x === btn);
    });
    $('wenda-q').textContent = ans.question;
    $('wenda-verdict').textContent = ans.verdict;
    var basisEl = $('wenda-basis');
    if (ans.basis) {
      basisEl.hidden = false;
      basisEl.textContent = ans.basis;
    } else {
      basisEl.hidden = true;
      basisEl.textContent = '';
    }
    $('wenda-check').textContent = v.ok
      ? '这条答案已过自动校验：断语肯定、依据完整、无 hedging 词、无禁忌表述。'
      : '校验未过：' + v.violations.join('；');
    $('wenda-answer').hidden = false;
    $('wenda-answer').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  // 测试钩子：供 tools/test_wenda.py 驱动问答（对用户不可见，无行为影响）
  window.__wenda = {
    ask: function (qid) {
      var btn = document.querySelector('.wenda-btn[data-qid="' + qid + '"]');
      if (btn) btn.click();
    },
    state: function () {
      return {
        built: wendaBuilt,
        buttons: document.querySelectorAll('.wenda-btn').length,
        answerHidden: $('wenda-answer').hidden,
        q: $('wenda-q').textContent,
        verdict: $('wenda-verdict').textContent,
        basis: $('wenda-basis').textContent,
        check: $('wenda-check').textContent
      };
    }
  };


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

  // ---------- 合盘第二人表单（与主表单同款紧凑下拉，字段前缀 h2-） ----------
  fillSelect($('h2-sy'), 1900, 2100, function (v) { return v + ' 年'; });
  fillSelect($('h2-ly'), 1900, 2100, function (v) { return v + ' 年'; });
  fillSelect($('h2-sm'), 1, 12, function (v) { return v + ' 月'; });
  fillSelect($('h2-ld'), 1, 30, function (v) { return v + ' 日'; });
  fillSelect($('h2-th'), 0, 23, function (v) { return v + ' 时'; });
  fillSelect($('h2-tm'), 0, 59, function (v) { return (v < 10 ? '0' : '') + v + ' 分'; });
  function rebuildH2SolarDays() {
    var y = parseInt($('h2-sy').value, 10), m = parseInt($('h2-sm').value, 10);
    var days = (y && m) ? new Date(y, m, 0).getDate() : 31;
    fillSelect($('h2-sd'), 1, days, function (v) { return v + ' 日'; }, true);
  }
  rebuildH2SolarDays();
  $('h2-sy').addEventListener('change', rebuildH2SolarDays);
  $('h2-sm').addEventListener('change', rebuildH2SolarDays);
  buildCityOptions($('h2-city'), false);
  attachCityPicker($('h2-city'), false);
  var h2ScChips = [];
  SHICHEN.forEach(function (sc, i) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sc-chip';
    b.setAttribute('aria-label', sc.zhi + '时 ' + sc.range);
    b.innerHTML = '<span class="sc-name">' + sc.zhi + '时</span><span class="sc-range">' + sc.range + '</span>';
    b.addEventListener('click', function () {
      var p = sc.mid.split(':');
      $('h2-th').value = p[0];
      $('h2-tm').value = p[1];
      updateH2Shichen();
    });
    $('h2-shichen-bar').appendChild(b);
    h2ScChips.push(b);
  });
  function updateH2Shichen() {
    var h = $('h2-th').value, m = $('h2-tm').value;
    var now = $('h2-shichen-now');
    if (h === '' || m === '') {
      if (now) now.textContent = '选好时间，这里会标出所属时辰';
      h2ScChips.forEach(function (c) { c.classList.remove('active'); });
      return;
    }
    var hh = parseInt(h, 10);
    if (isNaN(hh)) return;
    var sc = SHICHEN[shichenIndexOf(hh)];
    if (now) now.innerHTML = '钟表时属 <b>' + sc.zhi + '时</b> · ' + sc.range;
    h2ScChips.forEach(function (c, i) { c.classList.toggle('active', i === shichenIndexOf(hh)); });
  }
  $('h2-th').addEventListener('change', updateH2Shichen);
  $('h2-tm').addEventListener('change', updateH2Shichen);
  function h2CalType() {
    return document.querySelector('input[name="h2-caltype"]:checked').value;
  }
  document.querySelectorAll('input[name="h2-caltype"]').forEach(function (r) {
    r.addEventListener('change', function () {
      var lunar = h2CalType() === 'lunar';
      $('h2-solar-fields').hidden = lunar;
      $('h2-lunar-fields').hidden = !lunar;
      if (lunar) updateH2LeapHint();
    });
  });
  function updateH2LeapHint() {
    var y = parseInt($('h2-ly').value, 10);
    var m = parseInt($('h2-lm').value, 10);
    var leapBox = $('h2-leap'), hint = $('h2-leap-hint');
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
  $('h2-ly').addEventListener('change', updateH2LeapHint);
  $('h2-lm').addEventListener('change', updateH2LeapHint);

  // ---------- 合盘甲方表单（字段前缀 h1-，与 h2 同款紧凑下拉） ----------
  fillSelect($('h1-sy'), 1900, 2100, function (v) { return v + ' 年'; });
  fillSelect($('h1-ly'), 1900, 2100, function (v) { return v + ' 年'; });
  fillSelect($('h1-sm'), 1, 12, function (v) { return v + ' 月'; });
  fillSelect($('h1-ld'), 1, 30, function (v) { return v + ' 日'; });
  fillSelect($('h1-th'), 0, 23, function (v) { return v + ' 时'; });
  fillSelect($('h1-tm'), 0, 59, function (v) { return (v < 10 ? '0' : '') + v + ' 分'; });
  function rebuildH1SolarDays() {
    var y = parseInt($('h1-sy').value, 10), m = parseInt($('h1-sm').value, 10);
    var days = (y && m) ? new Date(y, m, 0).getDate() : 31;
    fillSelect($('h1-sd'), 1, days, function (v) { return v + ' 日'; }, true);
  }
  rebuildH1SolarDays();
  $('h1-sy').addEventListener('change', rebuildH1SolarDays);
  $('h1-sm').addEventListener('change', rebuildH1SolarDays);
  buildCityOptions($('h1-city'), false);
  attachCityPicker($('h1-city'), false);
  var h1ScChips = [];
  SHICHEN.forEach(function (sc, i) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sc-chip';
    b.setAttribute('aria-label', sc.zhi + '时 ' + sc.range);
    b.innerHTML = '<span class="sc-name">' + sc.zhi + '时</span><span class="sc-range">' + sc.range + '</span>';
    b.addEventListener('click', function () {
      var p = sc.mid.split(':');
      $('h1-th').value = p[0];
      $('h1-tm').value = p[1];
      updateH1Shichen();
    });
    $('h1-shichen-bar').appendChild(b);
    h1ScChips.push(b);
  });
  function updateH1Shichen() {
    var h = $('h1-th').value, m = $('h1-tm').value;
    var now = $('h1-shichen-now');
    if (h === '' || m === '') {
      if (now) now.textContent = '选好时间，这里会标出所属时辰';
      h1ScChips.forEach(function (c) { c.classList.remove('active'); });
      return;
    }
    var hh = parseInt(h, 10);
    if (isNaN(hh)) return;
    var sc = SHICHEN[shichenIndexOf(hh)];
    if (now) now.innerHTML = '钟表时属 <b>' + sc.zhi + '时</b> · ' + sc.range;
    h1ScChips.forEach(function (c, i) { c.classList.toggle('active', i === shichenIndexOf(hh)); });
  }
  $('h1-th').addEventListener('change', updateH1Shichen);
  $('h1-tm').addEventListener('change', updateH1Shichen);
  function h1CalType() {
    return document.querySelector('input[name="h1-caltype"]:checked').value;
  }
  document.querySelectorAll('input[name="h1-caltype"]').forEach(function (r) {
    r.addEventListener('change', function () {
      var lunar = h1CalType() === 'lunar';
      $('h1-solar-fields').hidden = lunar;
      $('h1-lunar-fields').hidden = !lunar;
      if (lunar) updateH1LeapHint();
    });
  });
  function updateH1LeapHint() {
    var y = parseInt($('h1-ly').value, 10);
    var m = parseInt($('h1-lm').value, 10);
    var leapBox = $('h1-leap'), hint = $('h1-leap-hint');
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
  $('h1-ly').addEventListener('change', updateH1LeapHint);
  $('h1-lm').addEventListener('change', updateH1LeapHint);

  // ---------- 合盘双槽：选人填充＋甲方默认当前主盘 ----------
  var slotADirty = false, prefilling = false, lastPeople = [];
  function hp2(v) { return (v < 10 ? '0' : '') + v; }
  function fireEv(el) { el.dispatchEvent(new Event('change', { bubbles: true })); }
  function setSlotRadio(name, value) {
    var r = document.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (r && !r.checked) { r.checked = true; fireEv(r); }
  }
  function applySlotForm(prefix, st) {
    if (!st) return;
    $(prefix + 'name').value = st.name || '';
    setSlotRadio(prefix + 'caltype', st.calType || 'solar');
    setSlotRadio(prefix + 'gender', st.gender || (prefix === 'h1-' ? 'M' : 'F'));
    if ((st.calType || 'solar') === 'lunar') {
      if (st.year) $(prefix + 'ly').value = st.year;
      if (st.month) $(prefix + 'lm').value = String(parseInt(st.month, 10));
      fireEv($(prefix + 'lm'));
      if (st.day) $(prefix + 'ld').value = st.day;
      $(prefix + 'leap').checked = !!st.leap;
    } else {
      if (st.year) { $(prefix + 'sy').value = st.year; fireEv($(prefix + 'sy')); }
      if (st.month) { $(prefix + 'sm').value = hp2(parseInt(st.month, 10)); fireEv($(prefix + 'sm')); }
      if (st.day) $(prefix + 'sd').value = hp2(parseInt(st.day, 10));
    }
    if (st.hour !== undefined && st.hour !== '') $(prefix + 'th').value = hp2(parseInt(st.hour, 10));
    if (st.minute !== undefined && st.minute !== '') $(prefix + 'tm').value = hp2(parseInt(st.minute, 10));
    fireEv($(prefix + 'th')); fireEv($(prefix + 'tm'));
    if (st.cityValue && st.cityValue !== 'manual') $(prefix + 'city').value = st.cityValue;
  }
  function clearSlotForm(prefix) {
    $(prefix + 'name').value = '';
    setSlotRadio(prefix + 'caltype', 'solar');
    setSlotRadio(prefix + 'gender', prefix === 'h1-' ? 'M' : 'F');
    $(prefix + 'sy').value = ''; $(prefix + 'sm').value = ''; $(prefix + 'sd').value = '';
    $(prefix + 'ly').value = ''; $(prefix + 'lm').value = '1'; $(prefix + 'ld').value = '';
    $(prefix + 'leap').checked = false;
    $(prefix + 'th').value = ''; $(prefix + 'tm').value = '';
    fireEv($(prefix + 'th'));
    var city = $(prefix + 'city');
    for (var i = 0; i < city.options.length; i++) {
      if (city.options[i].textContent.indexOf('北京') === 0) { city.selectedIndex = i; break; }
    }
  }
  function readMainState() {
    var cal = calType();
    var citySel = $('f-city');
    var opt = citySel.options[citySel.selectedIndex];
    var st = {
      name: $('f-name').value.trim(),
      gender: document.querySelector('input[name="gender"]:checked').value,
      calType: cal, cityValue: citySel.value,
      cityName: opt ? opt.textContent.replace(/（.*）$/, '') : '',
      lon: $('f-lon').value, zi: $('f-zi').value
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
  function stateSig(st) {
    return [st.name || '', st.gender || '', st.calType || '', st.year || '', st.month || '',
            st.day || '', st.hour || '', st.minute || ''].join('|');
  }
  function prefillSlotA() {
    if (slotADirty || !currentPan) return;
    var st = readMainState();
    prefilling = true;
    applySlotForm('h1-', st);
    prefilling = false;
    var sig = stateSig(st), pick = $('ha-pick'), found = '__new__';
    lastPeople.forEach(function (p) { if (p.key === sig) found = p.key; });
    pick.value = found;
    if (pick.value !== found) pick.value = '__new__';
  }
  function refreshHepanPickers() {
    if (!window.TianjiPeople || !TianjiPeople.list) { prefillSlotA(); return; }
    TianjiPeople.list().then(function (persons) {
      lastPeople = persons || [];
      ['ha-pick', 'hb-pick'].forEach(function (id) {
        var sel = $(id);
        if (!sel) return;
        var cur = sel.value;
        sel.innerHTML = '';
        var o0 = document.createElement('option');
        o0.value = '__new__'; o0.textContent = '新输入';
        sel.appendChild(o0);
        lastPeople.forEach(function (p) {
          var o = document.createElement('option');
          o.value = p.key; o.textContent = p.label;
          sel.appendChild(o);
        });
        sel.value = cur;
        if (sel.value !== cur) sel.value = '__new__';
      });
      prefillSlotA();
    });
  }
  function bindPicker(pickId, prefix, isA) {
    $(pickId).addEventListener('change', function () {
      var v = $(pickId).value;
      if (isA) slotADirty = true;
      if (v === '__new__') { clearSlotForm(prefix); return; }
      var found = null;
      lastPeople.forEach(function (p) { if (p.key === v) found = p; });
      if (found) applySlotForm(prefix, found.state);
    });
  }
  bindPicker('ha-pick', 'h1-', true);
  bindPicker('hb-pick', 'h2-', false);
  $('hepan-form-a').addEventListener('change', function () { if (!prefilling) slotADirty = true; });
  $('hepan-form-a').addEventListener('input', function () { if (!prefilling) slotADirty = true; });

  function computeSlotPan(prefix, who) {
    var y, mo, d;
    var cal = document.querySelector('input[name="' + prefix + 'caltype"]:checked').value;
    if (cal === 'lunar') {
      var ly = parseInt($(prefix + 'ly').value, 10), lm = parseInt($(prefix + 'lm').value, 10),
          ld = parseInt($(prefix + 'ld').value, 10);
      if (!ly || !lm || !ld) throw new Error(who + '农历年月日没有选全。');
      var conv = E.lunarToSolar(ly, lm, ld, $(prefix + 'leap').checked && !$(prefix + 'leap').disabled);
      y = conv.year; mo = conv.month; d = conv.day;
    } else {
      y = parseInt($(prefix + 'sy').value, 10); mo = parseInt($(prefix + 'sm').value, 10);
      d = parseInt($(prefix + 'sd').value, 10);
      if (!y || !mo || !d) throw new Error(who + '出生年月日没有选全。');
    }
    var h = $(prefix + 'th').value, m = $(prefix + 'tm').value;
    if (h === '' || m === '') throw new Error(who + '出生时间没有选全。');
    var gender = document.querySelector('input[name="' + prefix + 'gender"]:checked').value;
    var lon = parseFloat($(prefix + 'city').value);
    var code = $(prefix + 'name').value.trim() || who;
    var pan = E.paipan(y, mo, d, parseInt(h, 10), parseInt(m, 10), gender, lon, true, $('f-zi').value,
      meridianOf($(prefix + 'city')));
    return { pan: pan, code: code };
  }
  function runHepanDual() {
    try {
      var a = computeSlotPan('h1-', '甲方');
      var b = computeSlotPan('h2-', '乙方');
      var md = REP.generateHepan(a.pan, a.code, b.pan, b.code);
      currentHepan = { panA: a.pan, codeA: a.code, panB: b.pan, codeB: b.code, md: md };
      renderBook('hepan');
      $('report-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      $('report-check').innerHTML = '先停一下：' + esc(err.message || err);
    }
  }
  $('btn-hepan-go').addEventListener('click', runHepanDual);
  $('hepan-form-a').addEventListener('submit', function (ev) { ev.preventDefault(); runHepanDual(); });

  $('hepan-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    runHepanDual();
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
      var pan = E.paipan(y, mo, d, hh, mi, gender, lon, true, $('f-zi').value, meridianOf(citySel));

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
