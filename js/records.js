/* 天机 · 我的记录（2026-12-31 用户定版：本地保存＋独立页）
 * 排过的盘自动存本机，名单单独成页（records.html），主页只留入口、点开才显示。
 * 名单按姓氏首字母分组、能搜姓名，每行是姓名性别、公历生日、四柱（五行色）
 * 和生肖，点一行跳回主页把那一盘调出来重排。不注册、不登录、不上云，
 * 数据只在 localStorage 的 tianji_pending_charts 队列里（auth.js 写入），
 * 本模块只读它呈现，删除时回写队列。主页加载本模块只为接 ?open= 回填。
 */
(function () {
  'use strict';
  var LS_KEY = 'tianji_pending_charts';
  var $ = function (id) { return document.getElementById(id); };

  var GAN_WX = { '甲': 'wx-mu', '乙': 'wx-mu', '丙': 'wx-huo', '丁': 'wx-huo', '戊': 'wx-tu', '己': 'wx-tu', '庚': 'wx-jin', '辛': 'wx-jin', '壬': 'wx-shui', '癸': 'wx-shui' };
  var ZHI_WX = { '子': 'wx-shui', '丑': 'wx-tu', '寅': 'wx-mu', '卯': 'wx-mu', '辰': 'wx-tu', '巳': 'wx-huo', '午': 'wx-huo', '未': 'wx-tu', '申': 'wx-jin', '酉': 'wx-jin', '戌': 'wx-tu', '亥': 'wx-shui' };
  var ZODIAC = { '子': '鼠', '丑': '牛', '寅': '虎', '卯': '兔', '辰': '龙', '巳': '蛇', '午': '马', '未': '羊', '申': '猴', '酉': '鸡', '戌': '狗', '亥': '猪' };
  var ZHI_ORDER = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

  /* 常见姓氏拼音首字母（单姓按首字，复姓先查两字） */
  var COMPOUND = { '欧阳': 'O', '司马': 'S', '上官': 'S', '诸葛': 'Z', '东方': 'D', '皇甫': 'H', '令狐': 'L', '公孙': 'G', '慕容': 'M', '尉迟': 'Y', '长孙': 'Z', '宇文': 'Y', '司徒': 'S', '鲜于': 'X', '端木': 'D', '西门': 'X', '独孤': 'D', '南宫': 'N', '夏侯': 'X', '澹台': 'T', '赫连': 'H', '宗政': 'Z', '濮阳': 'P', '万俟': 'W', '闻人': 'W', '公羊': 'G', '公冶': 'G', '仲孙': 'Z', '钟离': 'Z', '太史': 'T', '东郭': 'D', '南门': 'N', '羊舌': 'Y', '微生': 'W', '梁丘': 'L', '左丘': 'Z', '东门': 'D', '乐正': 'L' };
  var SURNAME = {};
  ('赵Z 钱Q 孙S 李L 周Z 吴W 郑Z 王W 冯F 陈C 褚C 卫W 蒋J 沈S 韩H 杨Y 朱Z 秦Q 尤Y 许X 何H 吕L 施S 张Z 孔K 曹C 严Y 华H 金J 魏W 陶T 姜J 戚Q 谢X 邹Z 喻Y 柏B 水S 窦D 章Z 云Y 苏S 潘P 葛G 奚X 范F 彭P 郎L 鲁L 韦W 昌C 马M 苗M 凤F 花H 方F 俞Y 任R 袁Y 柳L 酆F 鲍B 史S 唐T 费F 廉L 岑C 薛X 雷L 贺H 倪N 汤T 滕T 殷Y 罗L 毕B 郝H 邬W 安A 常C 乐L 于Y 时S 傅F 皮P 卞B 齐Q 康K 伍W 余Y 元Y 卜B 顾G 孟M 平H 黄H 和H 穆M 萧X 尹Y 姚Y 邵S 湛Z 汪W 祁Q 毛M 禹Y 狄M 米M 贝B 明M 臧Z 计J 伏F 成C 戴D 谈T 宋S 茅M 庞P 熊X 纪J 舒S 屈Q 项X 祝Z 董L 梁L 杜D 阮L 蓝L 闵M 席X 季J 麻M 强J 贾J 路L 娄L 危W 江J 童T 颜Y 郭G 梅M 盛S 林L 刁D 钟Z 徐X 邱Q 骆L 高G 夏X 蔡C 田T 樊F 胡H 凌L 霍H 虞W 万W 支Z 柯K 昝Z 管G 卢L 莫M 经J 房F 裘Q 缪M 干G 解X 应Y 宗Z 丁D 宣X 贲B 邓D 郁Y 单S 杭H 洪H 包B 诸Z 左Z 石S 崔C 吉J 钮N 龚G 程C 嵇J 邢X 滑H 裴P 陆L 荣R 翁W 荀X 羊Y 於Y 惠H 甄Z 曲Q 家J 封F 芮R 羿Y 储C 靳J 汲J 邴B 糜M 松S 井J 段D 富F 巫W 乌W 焦J 巴B 弓G 牧M 隗K 山S 谷G 车C 侯H 宓M 蓬P 全Q 郗X 班B 仰Y 秋Q 仲Z 伊Y 宫G 宁N 仇C 栾L 暴B 甘G 钭T 厉L 戎R 祖Z 武W 符L 刘L 景J 詹Z 束S 龙L 叶Y 幸X 司S 韶S 郜G 黎L 蓟J 薄B 印Y 宿S 白B 怀H 蒲P 邰T 从C 鄂E 索S 咸X 籍J 赖L 卓Z 蔺L 屠T 蒙M 池C 乔Q 阴Y 郁Y 胥X 能N 苍C 双S 闻W 莘S 党D 翟Z 谭T 贡G 劳L 逄P 姬J 申S 扶F 堵D 冉R 宰L 郦L 雍Y 郤X 璩Q 桑S 桂G 濮P 牛N 寿S 通T 边B 扈H 燕Y 冀J 郏J 浦P 尚S 农W 温W 别B 庄Z 晏Y 柴C 瞿Q 阎Y 充M 慕M 连L 茹R 习X 宦H 艾A 鱼Y 容R 向G 古G 易Y 慎S 戈G 廖L 庾Y 终Z 暨J 居J 衡H 步B 都G 耿G 满M 弘H 匡G 国G 文W 寇G 广G 禄L 阙Q 东D 欧O 殳S 沃W 利L 蔚W 越Y 夔K 隆L 师S 巩G 厍S 聂N 晁C 勾G 敖A 融R 冷L 訾Z 辛X 阚K 那N 简J 饶R 空K 曾Z 毋W 沙S 乜N 养Y 鞠J 须X 丰F 巢C 关G 蒯K 相C 查Z 後H 荆J 红H 游Y 竺Z 权Q 逯L 盖G 益Y 桓H 公G 仉Z 督D 晋J 楚C 阏F 法F 汝R 鄢Y 涂T 钦Q 段D 归H 岳Y 帅S 缑G 亢K 况K 有Y 琴Q 商S 佘S 佴N 伯B 赏S 墨M 哈H 谯Q 年N 爱A 阳Y 佟T 言Y 福F 柯K 隋S 隋S 隋S').split(' ').forEach(function (p) {
    SURNAME[p.charAt(0)] = p.charAt(1);
  });
  /* 只填了名字没填姓时，按常用名字用字的拼音首字母兜底分组 */
  var NAMECHAR = {};
  ('清Q 岚L 子Z 涵H 轩X 梓Z 雨Y 欣X 若R 汐X 沐M 辰C 泽Z 宇Y 浩H 然R 一Y 诺N 安A 宁N 思S 源Y 嘉J 俊J 博B 文W 天T 心X 悦Y 乐L 晨C 曦X 阳Y 光G 明M 亮L 伟W 芳F 娜N 敏M 静J 丽L 强Q 洋Y 艳Y 杰J 涛T 鹏P 超C 雪X 梅M 晨C 琳L 婷T 怡Y 雯W 萱X 瑶Y 璐L 颖Y 莹Y 晶J 倩Q 倩Q 冉R 彤T 桐T 枫F 楠N 楷K 霖L 润R 涵H 淼M 鑫X 森S 焱Y 垚Y 犇B 骉B 麒Q 麟L 龙L 凤F 鸣M 鸿H 煜Y 炜W 烨Y 熠Y 璨C 琛C 琪Q 琳L 珊S 珍Z 真Z 玉Y 玲L 琴Q 瑾J 瑞R 祥X 禧X 福F 禄L 寿S 喜X 康K 健J 宁N 平P 和H 睿R 智Z 慧H 敏M 捷J 毅Y 恒H 诚C 信X 修X 远Y 达D 通T 进J 荣R 华H 富F 贵G 春C 夏X 秋Q 冬D 山S 川C 海H 江J 河H 湖H 波B 涛T 浪L 潮C 渊Y 洲Z 岛D 岩Y 峰F 岭L 岳Y 崇C 峻J 巍W 岑C 岚L 岫X 岷M 岐Q 岗G 岸A 峡X 峦L').split(' ').forEach(function (p) {
    NAMECHAR[p.charAt(0)] = p.charAt(1);
  });
  function initialOf(name) {
    if (!name) return '#';
    var two = name.slice(0, 2);
    if (COMPOUND[two]) return COMPOUND[two];
    return SURNAME[name.charAt(0)] || NAMECHAR[name.charAt(0)] || '#';
  }

  function pad2(v) { return (v < 10 ? '0' : '') + v; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loadQueue() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveQueue(q) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(q)); } catch (e) { /* 存满不挡使用 */ }
  }
  function personSig(st) {
    return [st.name || '', st.gender || '', st.calType || '', st.year || '', st.month || '',
            st.day || '', st.hour || '', st.minute || ''].join('|');
  }
  /* 早期合盘对方存的是 h2-* 原始字段表，转统一 state 形（与 auth.js 同口径） */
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
  function solarOf(st) {
    var y = parseInt(st.year, 10), m = parseInt(st.month, 10), d = parseInt(st.day, 10);
    if (!y || !m || !d) return null;
    if (st.calType === 'lunar') {
      try {
        var s = window.MingliEngine.lunarToSolar(y, m, d, !!st.leap);
        return { y: s.year, m: s.month, d: s.day, lunar: true };
      } catch (e) { return null; }
    }
    return { y: y, m: m, d: d, lunar: false };
  }
  function computePillars(st) {
    try {
      var sol = solarOf(st);
      if (!sol || !window.MingliEngine) return null;
      var lon = st.cityValue === 'manual' ? (parseFloat(st.lon) || 120) : (parseFloat(st.cityValue) || 120);
      var merParts = String(st.cityValue || '').split('|');
      var mer = merParts.length > 1 ? parseFloat(merParts[1]) : 120;
      var pan = window.MingliEngine.paipan(sol.y, sol.m, sol.d,
        parseInt(st.hour, 10) || 0, parseInt(st.minute, 10) || 0,
        st.gender || 'M', lon, true, st.zi || 'late_advance', isNaN(mer) ? 120 : mer);
      return pan && pan.pillars ? pan.pillars : null;
    } catch (e) { return null; }
  }

  function collectPeople() {
    var byKey = {}, order = [];
    loadQueue().forEach(function (e) {
      var items = [];
      if (e.kind === 'hepan' && e.birth_info) {
        if (e.birth_info.self) items.push({ st: e.birth_info.self, pillars: null });
        var pst = legacyPartnerToState(e.birth_info.partner);
        if (pst) items.push({ st: pst, pillars: null });
      } else if (e.birth_info) {
        items.push({ st: e.birth_info, pillars: e.pillars || null });
      }
      items.forEach(function (it) {
        var st = it.st;
        if (!st || !st.year || !st.month || !st.day || st.hour === '' || st.hour === undefined) return;
        var key = personSig(st);
        if (!byKey[key]) order.push(key);
        byKey[key] = { key: key, st: st, pillars: it.pillars || (byKey[key] && byKey[key].pillars) || null, at: e.saved_at || '' };
      });
    });
    var out = order.map(function (k) { return byKey[k]; });
    out.forEach(function (p) { if (!p.pillars) p.pillars = computePillars(p.st); });
    return out;
  }

  function deletePerson(key) {
    var q = loadQueue().filter(function (e) {
      var sigs = [];
      if (e.kind === 'hepan' && e.birth_info) {
        if (e.birth_info.self) sigs.push(personSig(e.birth_info.self));
        var pst = legacyPartnerToState(e.birth_info.partner);
        if (pst) sigs.push(personSig(pst));
      } else if (e.birth_info) sigs.push(personSig(e.birth_info));
      return sigs.indexOf(key) < 0;
    });
    saveQueue(q);
  }

  function pillarHTML(pillars) {
    if (!pillars) return '';
    var cols = ['year', 'month', 'day', 'hour'].map(function (k) {
      var gz = pillars[k] || '';
      if (gz.length < 2) return '';
      var g = gz.charAt(0), z = gz.charAt(1);
      return '<span class="rec-pcol"><span class="' + (GAN_WX[g] || '') + '">' + g + '</span>' +
             '<span class="' + (ZHI_WX[z] || '') + '">' + z + '</span></span>';
    }).join('');
    return cols ? '<span class="rec-pillars">' + cols + '</span>' : '';
  }

  function render() {
    var sec = $('records-sec'), list = $('records-list');
    if (!sec || !list) return;
    var people = collectPeople();
    var q = ($('records-q').value || '').trim();
    if (q) people = people.filter(function (p) { return (p.st.name || '').indexOf(q) >= 0; });
    if (!people.length) {
      if (q) { list.innerHTML = '<p class="records-empty">没找到这个名字。</p>'; }
      else { list.innerHTML = '<p class="records-empty">还没有排过盘。回主页排一盘，记录会自动存到这儿。</p>'; }
      sec.hidden = false;
      $('records-count').textContent = '';
      return;
    }
    sec.hidden = false;
    $('records-count').textContent = '共 ' + people.length + ' 人';
    var groups = {};
    people.forEach(function (p) {
      var ini = initialOf(p.st.name || '');
      (groups[ini] = groups[ini] || []).push(p);
    });
    var letters = Object.keys(groups).sort(function (a, b) {
      if (a === '#') return 1; if (b === '#') return -1; return a < b ? -1 : 1;
    });
    list.innerHTML = '';
    letters.forEach(function (ini) {
      var head = document.createElement('div');
      head.className = 'rec-group'; head.textContent = ini;
      list.appendChild(head);
      groups[ini].forEach(function (p) {
        var st = p.st;
        var sol = solarOf(st);
        var dateTxt = sol ? sol.y + '-' + pad2(sol.m) + '-' + pad2(sol.d) : '';
        var timeTxt = pad2(parseInt(st.hour, 10) || 0) + ':' + pad2(parseInt(st.minute, 10) || 0);
        var zhi = p.pillars && p.pillars.year ? p.pillars.year.charAt(1)
          : (sol ? ZHI_ORDER[((sol.y - 4) % 12 + 12) % 12] : '');
        var row = document.createElement('div');
        row.className = 'rec-row';
        row.innerHTML =
          '<button type="button" class="rec-main">' +
            '<span class="rec-name">' + esc(st.name || '未命名') +
              '<span class="rec-gender">' + (st.gender === 'F' ? '女' : '男') + '</span></span>' +
            '<span class="rec-date">公历 ' + dateTxt + ' ' + timeTxt + '</span>' +
          '</button>' +
          pillarHTML(p.pillars) +
          (zhi ? '<span class="rec-zodiac">' + (ZODIAC[zhi] || '') + '</span>' : '') +
          '<button type="button" class="rec-del" aria-label="删除这条记录">删</button>';
        row.querySelector('.rec-main').addEventListener('click', function () {
          if (window.TianjiHistory && window.TianjiHistory.applyState) {
            window.TianjiHistory.applyState(st);
            window.TianjiHistory.rerun();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            /* 独立记录页上没有表单：跳回主页，靠 ?open= 回填并直接重排 */
            location.href = 'index.html?open=' + encodeURIComponent(JSON.stringify(st));
          }
        });
        row.querySelector('.rec-del').addEventListener('click', function () {
          if (window.confirm('删掉「' + (st.name || '未命名') + '」这条记录？')) {
            deletePerson(p.key);
            render();
          }
        });
        list.appendChild(row);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var q = $('records-q');
    if (q) q.addEventListener('input', render);
    render();
    // 管理员页「看这个盘」跳回：?open=<表单状态> → 回填并直接重排
    try {
      var m = /[?&]open=([^&]+)/.exec(location.search || '');
      if (m && window.TianjiHistory && window.TianjiHistory.applyState) {
        var st = JSON.parse(decodeURIComponent(m[1]));
        history.replaceState(null, '', location.pathname);
        setTimeout(function () {
          window.TianjiHistory.applyState(st);
          window.TianjiHistory.rerun();
        }, 350);
      }
    } catch (e) { /* 参数坏了就当没这回事，正常打开首页 */ }
  });
  window.addEventListener('tianji-record', function () { setTimeout(render, 60); });
  window.TianjiRecords = { refresh: render };
})();
