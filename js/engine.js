/* 命理产品 · 排盘引擎（JS 移植版）
 * 与 Python 版（src/paipan/）逐项同口径：节气到分定月柱、真太阳时（经度+NOAA均时差）、
 * 子时换日（晚子时进位/可切换不进位）、五虎遁五鼠遁、大运三天折一岁、藏干/空亡/纳音/十二长生。
 * 节气时刻与日柱、农历换算由 lunar-javascript（MIT，寿星历算法系）提供；
 * 其余推排逻辑与 Python 版逐行对应，复验见 VALIDATION3.md。
 * 时间内部表示：北京时间墙钟的 UTC 毫秒（用 getUTC* 读写，避免运行环境时区干扰）。
 */
;(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./lunar.js'));
  } else {
    root.MingliEngine = factory({ Solar: root.Solar, Lunar: root.Lunar, LunarYear: root.LunarYear });
  }
})(typeof self !== 'undefined' ? self : this, function (LUNAR) {
  'use strict';
  var Solar = LUNAR.Solar, Lunar = LUNAR.Lunar, LunarYear = LUNAR.LunarYear;

  // ---------------- 定版数据表（与 Python tables.py 逐字一致） ----------------
  var GAN = '甲乙丙丁戊己庚辛壬癸';
  var ZHI = '子丑寅卯辰巳午未申酉戌亥';
  var GAN_WUXING = ['木', '木', '火', '火', '土', '土', '金', '金', '水', '水'];
  var GAN_YINYANG = ['阳', '阴', '阳', '阴', '阳', '阴', '阳', '阴', '阳', '阴'];
  var CANGGAN = {
    '子': [['癸', '本气']],
    '丑': [['己', '本气'], ['癸', '中气'], ['辛', '余气']],
    '寅': [['甲', '本气'], ['丙', '中气'], ['戊', '余气']],
    '卯': [['乙', '本气']],
    '辰': [['戊', '本气'], ['乙', '中气'], ['癸', '余气']],
    '巳': [['丙', '本气'], ['庚', '中气'], ['戊', '余气']],
    '午': [['丁', '本气'], ['己', '中气']],
    '未': [['己', '本气'], ['丁', '中气'], ['乙', '余气']],
    '申': [['庚', '本气'], ['壬', '中气'], ['戊', '余气']],
    '酉': [['辛', '本气']],
    '戌': [['戊', '本气'], ['辛', '中气'], ['丁', '余气']],
    '亥': [['壬', '本气'], ['甲', '中气']]
  };
  var NAYIN_PAIRS = [
    '海中金', '炉中火', '大林木', '路旁土', '剑锋金', '山头火',
    '涧下水', '城头土', '白蜡金', '杨柳木', '泉中水', '屋上土',
    '霹雳火', '松柏木', '长流水', '沙中金', '山下火', '平地木',
    '壁上土', '金箔金', '覆灯火', '天河水', '大驿土', '钗钏金',
    '桑柘木', '大溪水', '沙中土', '天上火', '石榴木', '大海水'
  ];
  var CHANGSHENG_STAGES = ['长生', '沐浴', '冠带', '临官', '帝旺', '衰', '病', '死', '墓', '绝', '胎', '养'];
  var CHANGSHENG_START = { '甲': '亥', '乙': '午', '丙': '寅', '丁': '酉', '戊': '寅', '己': '酉', '庚': '巳', '辛': '子', '壬': '申', '癸': '卯' };
  var YANG_GAN = { '甲': 1, '丙': 1, '戊': 1, '庚': 1, '壬': 1 };

  function jiaziIndex(gan, zhi) {
    var g = GAN.indexOf(gan), z = ZHI.indexOf(zhi);
    for (var i = 0; i < 60; i++) { if (i % 10 === g && i % 12 === z) return i; }
    throw new Error('非法干支组合: ' + gan + zhi);
  }
  function pillarByIndex(i) { return GAN[i % 10] + ZHI[i % 12]; }
  function nayin(gan, zhi) { return NAYIN_PAIRS[Math.floor(jiaziIndex(gan, zhi) / 2)]; }
  function changsheng(dayGan, zhi) {
    var start = ZHI.indexOf(CHANGSHENG_START[dayGan]);
    var zi = ZHI.indexOf(zhi);
    var off = YANG_GAN[dayGan] ? ((zi - start) % 12 + 12) % 12 : ((start - zi) % 12 + 12) % 12;
    return CHANGSHENG_STAGES[off];
  }
  function kongwangOfPillar(gan, zhi) {
    var idx = jiaziIndex(gan, zhi);
    var xunStart = Math.floor(idx / 10) * 10;
    var branches = {};
    for (var k = 0; k < 10; k++) { branches[ZHI[(xunStart + k) % 12]] = 1; }
    var out = [];
    for (var i = 0; i < 12; i++) { if (!branches[ZHI[i]]) out.push(ZHI[i]); }
    return out;
  }

  // ---------------- 墙钟时间工具 ----------------
  function wallMs(y, mo, d, h, mi, s) { return Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0); }
  function parts(ms) {
    var d = new Date(ms);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(),
             hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() };
  }
  function fmtDateTime(ms) {
    var p = parts(ms);
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return p.year + '-' + p2(p.month) + '-' + p2(p.day) + ' ' + p2(p.hour) + ':' + p2(p.minute);
  }
  function fmtYearMonth(ms) {
    var p = parts(ms);
    return p.year + '-' + (p.month < 10 ? '0' : '') + p.month;
  }
  // Python round() 的半偶舍入（银行家舍入），与 Python 版逐项对齐用
  function pyRound(x) {
    var f = Math.floor(x), diff = x - f;
    if (diff > 0.5) return f + 1;
    if (diff < 0.5) return f;
    return (Math.abs(f) % 2 === 0) ? f : f + 1;
  }
  function pyRoundTo(x, digits) {
    var m = Math.pow(10, digits);
    return pyRound(x * m) / m;
  }
  function fmt0(x) { return String(pyRound(x)); } // 对应 Python "%.0f"

  // ---------------- 节气（lunar-javascript，寿星历算法系） ----------------
  // sxtwl jqIndex 顺序：0冬至 1小寒 2大寒 3立春 ... 23大雪
  var JIEQI_NAMES = ['冬至', '小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏',
    '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露',
    '霜降', '立冬', '小雪', '大雪'];
  // 12 个「节」jqIndex -> 该节之后月份的地支（与 Python JIE_TO_MONTH_ZHI 一致）
  var JIE_TO_MONTH_ZHI = { 3: '寅', 5: '卯', 7: '辰', 9: '巳', 11: '午', 13: '未', 15: '申', 17: '酉', 19: '戌', 21: '亥', 23: '子', 1: '丑' };

  var _jqCache = {};
  function jieqiMoments(year) {
    if (_jqCache[year]) return _jqCache[year];
    var seen = {}, out = [];
    [year - 1, year, year + 1].forEach(function (baseYear) {
      var table = Solar.fromYmd(baseYear, 7, 1).getLunar().getJieQiTable();
      JIEQI_NAMES.forEach(function (name, idx) {
        var s = table[name];
        if (!s) return;
        var ms = wallMs(s.getYear(), s.getMonth(), s.getDay(), s.getHour(), s.getMinute(), s.getSecond());
        var key = idx + '@' + ms;
        if (!seen[key]) { seen[key] = 1; out.push({ ms: ms, idx: idx }); }
      });
    });
    out.sort(function (a, b) { return a.ms - b.ms; });
    // 去重（同一时刻重复出现时保留先者，与 Python 版一致）
    var dedup = [];
    out.forEach(function (it) { if (!dedup.length || dedup[dedup.length - 1].ms !== it.ms) dedup.push(it); });
    _jqCache[year] = dedup;
    return dedup;
  }

  // 某公历日期（正午口径）的日柱，与 Python sxtwl getDayGZ 比对一致（见 VALIDATION3）
  function dayPillarOf(y, m, d) {
    var gz = Solar.fromYmdHms(y, m, d, 12, 0, 0).getLunar().getDayInGanZhiExact();
    return { gan: gz.charAt(0), zhi: gz.charAt(1) };
  }

  // ---------------- 真太阳时（与 Python 同公式） ----------------
  function equationOfTimeMinutes(y, mo, d) {
    var start = Date.UTC(y, 0, 1), cur = Date.UTC(y, mo - 1, d);
    var n = Math.round((cur - start) / 86400000) + 1; // tm_yday
    var b = 2 * Math.PI * (n - 1) / 365.0;
    return 229.18 * (0.000075 + 0.001868 * Math.cos(b) - 0.032077 * Math.sin(b)
      - 0.014615 * Math.cos(2 * b) - 0.040849 * Math.sin(2 * b));
  }
  function toSolarTime(clockMs, longitude, stdMeridian) {
    var p = parts(clockMs);
    if (stdMeridian === undefined || stdMeridian === null) stdMeridian = 120.0;
    var corr = (longitude - stdMeridian) * 4.0 + equationOfTimeMinutes(p.year, p.month, p.day);
    return { ms: clockMs + corr * 60000, corr: corr };
  }

  // 五虎遁 / 五鼠遁（与 Python 版一致）
  var WUHU = { '甲': '丙', '己': '丙', '乙': '戊', '庚': '戊', '丙': '庚', '辛': '庚', '丁': '壬', '壬': '壬', '戊': '甲', '癸': '甲' };
  var WUSHU = { '甲': '甲', '己': '甲', '乙': '丙', '庚': '丙', '丙': '戊', '辛': '戊', '丁': '庚', '壬': '庚', '戊': '壬', '癸': '壬' };

  function pillarsAt(effMs, ziRule) {
    var ep = parts(effMs);
    var moments = jieqiMoments(ep.year);
    var lichun = null, i, t;
    for (i = 0; i < moments.length; i++) {
      if (moments[i].idx === 3 && parts(moments[i].ms).year === ep.year) { lichun = moments[i].ms; break; }
    }
    var gzYear = (lichun === null || effMs >= lichun) ? ep.year : ep.year - 1;
    var yearIdx = ((gzYear - 4) % 60 + 60) % 60;
    var yearGan = GAN[yearIdx % 10], yearZhi = ZHI[yearIdx % 12];

    var pastJie = null, nextJie = null;
    for (i = 0; i < moments.length; i++) {
      t = moments[i];
      if (JIE_TO_MONTH_ZHI.hasOwnProperty(t.idx)) {
        if (t.ms <= effMs) { pastJie = t; }
        else if (nextJie === null) { nextJie = t; }
      }
    }
    var monthZhi = JIE_TO_MONTH_ZHI[pastJie.idx];
    var yinGan = WUHU[yearGan];
    var monthOffset = ((ZHI.indexOf(monthZhi) - ZHI.indexOf('寅')) % 12 + 12) % 12;
    var monthGan = GAN[(GAN.indexOf(yinGan) + monthOffset) % 10];

    var dayMs = wallMs(ep.year, ep.month, ep.day);
    var advanced = false;
    if (ziRule === 'late_advance' && ep.hour >= 23) { dayMs += 86400000; advanced = true; }
    var dp = parts(dayMs);
    var dg = dayPillarOf(dp.year, dp.month, dp.day);
    var dayGan = dg.gan, dayZhi = dg.zhi;

    var hourZhi = ZHI[Math.floor((ep.hour + 1) / 2) % 12];
    var ziGan = WUSHU[dayGan];
    var hourGan = GAN[(GAN.indexOf(ziGan) + ZHI.indexOf(hourZhi)) % 10];

    return {
      year: yearGan + yearZhi, month: monthGan + monthZhi,
      day: dayGan + dayZhi, hour: hourGan + hourZhi,
      day_advanced_by_zi: advanced, _past_jie: pastJie, _next_jie: nextJie
    };
  }

  function addMonths(ms, months) {
    var p = parts(ms);
    var total = (p.year * 12 + (p.month - 1)) + months;
    var y = Math.floor(total / 12), m = total % 12 + 1;
    var leap = (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0));
    var dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
    var d = Math.min(p.day, dim);
    return wallMs(y, m, d, p.hour, p.minute, p.second) + (ms % 1000);
  }

  function computeDayun(effMs, pillars, gender) {
    var yearGan = pillars.year.charAt(0);
    var yang = GAN.indexOf(yearGan) % 2 === 0;
    var forward = (yang && gender === 'M') || (!yang && gender === 'F');
    var pastJie = pillars._past_jie, nextJie = pillars._next_jie;
    var deltaDays = forward ? (nextJie.ms - effMs) / 86400000.0 : (effMs - pastJie.ms) / 86400000.0;
    var ageYears = deltaDays / 3.0;
    var ageY = Math.trunc(ageYears);
    var ageM = pyRound((ageYears - ageY) * 12);
    if (ageM === 12) { ageY += 1; ageM = 0; }
    var startMs = addMonths(effMs, pyRound(ageYears * 12));
    var monthIdx = jiaziIndex(pillars.month.charAt(0), pillars.month.charAt(1));
    var steps = [];
    for (var k = 1; k <= 10; k++) {
      var idx = forward ? (monthIdx + k) % 60 : ((monthIdx - k) % 60 + 60) % 60;
      var sMs = addMonths(startMs, (k - 1) * 120);
      steps.push({
        pillar: pillarByIndex(idx),
        start_year: parts(sMs).year,
        start_age: ageY + (k - 1) * 10,
        start_date: fmtYearMonth(sMs)
      });
    }
    var info = {
      direction: forward ? '顺行' : '逆行',
      qiyun_age_years: ageY,
      qiyun_age_months: ageM,
      qiyun_age_decimal: pyRoundTo(ageYears, 2),
      start_date: fmtYearMonth(startMs),
      jie_distance_days: pyRoundTo(deltaDays, 2)
    };
    return { info: info, steps: steps };
  }

  // ---------------- 排盘主入口（与 Python paipan() 同签名/同输出结构） ----------------
  function paipan(year, month, day, hour, minute, gender, longitude, useSolarTime, ziRule, stdMeridian) {
    if (longitude === undefined || longitude === null) longitude = 120.0;
    if (useSolarTime === undefined) useSolarTime = true;
    if (!ziRule) ziRule = 'late_advance';
    var clockMs = wallMs(year, month, day, hour, minute);
    var sol = toSolarTime(clockMs, longitude, stdMeridian);
    var effMs = useSolarTime ? sol.ms : clockMs;

    var p = pillarsAt(effMs, ziRule);
    var pClock = pillarsAt(clockMs, ziRule);
    var dayGan = p.day.charAt(0);

    var cols = {};
    ['year', 'month', 'day', 'hour'].forEach(function (name) {
      var gz = p[name], g = gz.charAt(0), z = gz.charAt(1);
      cols[name] = {
        pillar: gz, gan: g, zhi: z,
        canggan: CANGGAN[z].map(function (cg) { return { gan: cg[0], qi: cg[1] }; }),
        nayin: nayin(g, z),
        changsheng_by_day: changsheng(dayGan, z)
      };
    });
    var kwYear = kongwangOfPillar(p.year.charAt(0), p.year.charAt(1));
    var kwDay = kongwangOfPillar(p.day.charAt(0), p.day.charAt(1));
    var dy = computeDayun(effMs, p, gender);
    var ep = parts(effMs);

    var flags = [];
    if (pClock.hour !== p.hour) {
      flags.push({ type: '双口径时柱不一致',
        detail: '钟表时口径时柱为 ' + pClock.hour + '，真太阳时口径时柱为 ' + p.hour + '，须由用户确认口径' });
    }
    var minsInto = ep.hour * 60 + ep.minute;
    var boundaryDist = Infinity;
    [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23].forEach(function (h) {
      var b = h * 60, dd = Math.abs(minsInto - b);
      var ring = Math.min(dd, 24 * 60 - dd);
      if (ring < boundaryDist) boundaryDist = ring;
    });
    if (boundaryDist <= 30) {
      flags.push({ type: '时辰边界存疑',
        detail: '出生（真太阳时）距最近时辰分界 ' + boundaryDist + ' 分钟（<=30），时柱建议向家人核实' });
    }
    [['上一个节', p._past_jie], ['下一个节', p._next_jie]].forEach(function (pair) {
      if (pair[1]) {
        var dmin = Math.abs(effMs - pair[1].ms) / 60000.0;
        if (dmin <= 30) {
          flags.push({ type: '节气交界存疑',
            detail: '出生距' + pair[0] + '交接仅 ' + fmt0(dmin) + ' 分钟（<=30），月柱/年柱须复核' });
        }
      }
    });
    if (ep.hour >= 23) {
      flags.push({ type: '晚子时', detail: '按定版口径晚子时日柱进一位（当前 zi_rule=' + ziRule + '）' });
    }

    return {
      input: { clock_time: fmtDateTime(clockMs), gender: gender, longitude: longitude,
               std_meridian: (stdMeridian === undefined || stdMeridian === null) ? 120.0 : stdMeridian,
               use_solar_time: useSolarTime, zi_rule: ziRule },
      solar_time: fmtDateTime(sol.ms),
      solar_correction_minutes: pyRoundTo(sol.corr, 1),
      pillars: { year: cols.year.pillar, month: cols.month.pillar, day: cols.day.pillar, hour: cols.hour.pillar },
      columns: cols,
      day_master: dayGan,
      kongwang: { by_year_pillar: kwYear, by_day_pillar: kwDay },
      dayun: dy,
      clock_pillars: { year: pClock.year, month: pClock.month, day: pClock.day, hour: pClock.hour },
      flags: flags
    };
  }

  // ---------------- 农历换算（界面层） ----------------
  function lunarToSolar(y, m, d, isLeap) {
    var s = Lunar.fromYmd(y, isLeap ? -m : m, d).getSolar();
    return { year: s.getYear(), month: s.getMonth(), day: s.getDay() };
  }
  function solarToLunar(y, m, d) {
    var l = Solar.fromYmd(y, m, d).getLunar();
    var lm = l.getMonth();
    return { year: l.getYear(), month: Math.abs(lm), day: l.getDay(), isLeap: lm < 0,
             leapMonth: LunarYear.fromYear(l.getYear()).getLeapMonth() };
  }
  function leapMonthOf(year) { return LunarYear.fromYear(year).getLeapMonth(); }

  return {
    GAN: GAN, ZHI: ZHI, GAN_WUXING: GAN_WUXING, GAN_YINYANG: GAN_YINYANG, CANGGAN: CANGGAN,
    jiaziIndex: jiaziIndex, pillarByIndex: pillarByIndex, nayin: nayin, changsheng: changsheng,
    kongwangOfPillar: kongwangOfPillar, jieqiMoments: jieqiMoments, JIEQI_NAMES: JIEQI_NAMES,
    paipan: paipan, lunarToSolar: lunarToSolar, solarToLunar: solarToLunar, leapMonthOf: leapMonthOf,
    _pyRound: pyRound
  };
});
