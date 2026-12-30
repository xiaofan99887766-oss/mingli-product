/* 命理产品 · 报告生成与硬约束校验（JS 移植版）
 * 与 Python 版（src/report/generate.py + validate.py）同口径：
 * 只写已实现规则能支撑的内容，未实现章节「规则待补」占位，零编造断语；
 * 校验器含年份—大运对应、流年干支复算、禁忌词扫描、健康声明、缺章与重复段落检查。
 * generate 的 sampleTag 参数默认与 Python 版逐字一致（校验对拍用），网站调用时可传空串。
 */
;(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./engine.js'), require('./rules.js'));
  } else {
    root.MingliReport = factory(root.MingliEngine, root.MingliRules);
  }
})(typeof self !== 'undefined' ? self : this, function (E, R) {
  'use strict';
  var GAN = E.GAN, ZHI = E.ZHI, pyRound = E._pyRound;

  var HEALTH_DISCLAIMER = '以上为命理对应说法，不是医学诊断；如有身体不适，请以正规医疗机构的意见为准。';
  var PENDING = '（规则待补：本章所需规则尚未定版，本期不作断语。）';
  var CHAPTERS = ['产品信息', '出厂配置', '能量补给说明', '身体保养手册', '学业事业使用说明',
    '财务使用守则', '感情使用说明', '子女说明', '家庭关系说明',
    '人生阶段路线图', '关键年份提醒', '故障预警', '一页纸总结'];

  function fmt1(x) { return (pyRound(x * 10) / 10).toFixed(1); } // 对应 Python "%.1f"（半偶舍入）
  function yearGanzhi(y) {
    var idx = ((y - 4) % 60 + 60) % 60;
    return GAN[idx % 10] + ZHI[idx % 12];
  }

  function generate(pan, codename, opts) {
    opts = opts || {};
    var sampleTag = (opts.sampleTag !== undefined) ? opts.sampleTag : '（虚构测试盘）';
    var pillars = pan.pillars;
    var dm = pan.day_master;
    var steps = R.runSteps(pillars);
    var ws = steps[0].result;
    var intent = steps[1].result;
    var ratio = ws.same_party_ratio;
    var band = ws.band, verdict = ws.verdict, totals = ws.totals;
    var L = [];
    L.push('# 人生说明书 · ' + codename);
    L.push('');
    L.push('## 产品信息');
    L.push('');
    L.push('- 代号：' + codename + sampleTag);
    L.push('- 性别：' + (pan.input.gender === 'M' ? '男' : '女'));
    L.push('- 出生（构造输入，北京时间）：' + pan.input.clock_time);
    L.push('- 八字：' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour);
    L.push('- 日主：' + dm);
    L.push('- 出厂一句话：日主' + dm + '，旺衰分档「' + band + '」（同党占比 ' + fmt1(ratio * 100) + '%），帮身与耗身的力量对比见出厂配置。');
    L.push('- 断法说明：排盘按定版历法算法（节气到分、真太阳时、子时换日口径）；旺衰按 ' + ws.weights_version + ' 打分，藏干全算。');
    if (pan.flags.length) {
      L.push('- 特别注明：本盘有存疑提示（' + pan.flags.map(function (f) { return f.type; }).join('、') + '），相关柱位请先核实再往下断，详见故障预警。');
    }
    L.push('');
    L.push('## 出厂配置');
    L.push('');
    L.push('帮身（印、比劫）合计 ' + fmt1(totals['同党']) + ' 分，耗身（食伤、财、官杀）合计 ' + fmt1(totals['异党']) + ' 分，同党占比 ' + fmt1(ratio * 100) + '%，定档' + band + '。');
    var monthBenqi = pan.columns.month.canggan[0].gan;
    L.push('月令（' + pillars.month + '）本气为' + monthBenqi + '（' + R.shishen(dm, monthBenqi) + '），是全盘力量最重的一位，先看它站哪边。');
    function top2(party) {
      return ws.ledger.filter(function (e) { return e['党'] === party; })
        .slice().sort(function (a, b) { return b['得分'] - a['得分']; }).slice(0, 2);
    }
    function item(e) { return e['来源'] + e['干'] + '（' + e['十神'] + '，' + fmt1(e['得分']) + ' 分）'; }
    L.push('天赋件（帮身最重的两处）：' + top2('同党').map(item).join('；') + '。');
    L.push('短板件（耗身最重的两处）：' + top2('异党').map(item).join('；') + '。');
    L.push('日干意向：日主' + dm + '为' + intent.day_gan_yinyang + '，意向' + intent.intent + '；合的对象是' + intent.he_partner + '（' + intent.partner_shishen + '），' +
      (intent.he_to ? ('天干已合到，位置在' + intent.partner_visible_in_stems.join('、')) : '天干未见合到，只在结构上有这个意向') + '。');
    if (intent.contended_by.length) {
      L.push('注意：合的对象同时被' + intent.contended_by.map(function (c) { return c.gan; }).join('、') + '争合，合到的东西有人抢，先看能不能留住。');
    }
    L.push('');
    L.push('## 能量补给说明');
    L.push('');
    if (verdict === '身弱') {
      L.push('判定身弱：补的方向是印（生身）和比劫（帮身），这两类是喜神；财、官杀、食伤再多也是耗，先紧着补身，别反着来。');
    } else if (verdict === '身强') {
      L.push('判定身强：泄与克的方向是喜神——食伤（发挥）、财（求取）、官杀（约束）都用得上；印和比劫再加就是过旺，反成负担。');
    } else {
      L.push('判定中和（' + band + '）：两边力量接近，喜忌不走极端，具体取向要结合大运走到哪边再定，本期先标方向，不下死结论。');
    }
    L.push('具体养法细则' + PENDING);
    L.push('');
    L.push('## 身体保养手册');
    L.push('');
    L.push(HEALTH_DISCLAIMER);
    L.push('课上对应说法（五行与身体部位的对应）' + PENDING);
    L.push('');
    L.push('## 学业事业使用说明');
    L.push('');
    L.push(PENDING);
    L.push('');
    L.push('## 财务使用守则');
    L.push('');
    if (intent.intent === '合财') {
      L.push('日干意向为合财：对财的取向是明牌，结构上' + (intent.he_to ? '天干合到了对象' : '天干未合到对象') +
        '。能不能任财看旺衰——本盘' + verdict + '（同党占比 ' + fmt1(ratio * 100) + '%），这一条先摆在这，细则待规则定版后补。');
    } else {
      L.push('日干意向为合官（阴干），财务细则' + PENDING);
    }
    L.push('');
    var pendingTail = {
      '感情使用说明': '感情章要看婚姻宫与配偶星的规则组合，规则未定版前不展开；无实情锚点的盘只报盘面，不断既定事实。',
      '子女说明': '子女章要看子女星与子女宫的规则组合，规则未定版前不展开；无实情锚点的盘只报盘面，不断既定事实。',
      '家庭关系说明': '家庭章要看六亲定位与吉凶的规则组合，规则未定版前不展开；无实情锚点的盘只报盘面，不断既定事实。'
    };
    ['感情使用说明', '子女说明', '家庭关系说明'].forEach(function (ch) {
      L.push('## ' + ch);
      L.push('');
      L.push(PENDING + pendingTail[ch]);
      L.push('');
    });
    L.push('## 人生阶段路线图');
    L.push('');
    var info = pan.dayun.info;
    L.push('大运' + info.direction + '，' + info.qiyun_age_years + ' 岁 ' + info.qiyun_age_months + ' 个月起运（' + info.start_date + ' 起）。');
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    L.push('出生年份 ' + birthYear + ' 年（' + yearGanzhi(birthYear) + '年）。');
    pan.dayun.steps.forEach(function (s, i, arr) {
      var end = (i + 1 < arr.length) ? arr[i + 1].start_year - 1 : s.start_year + 9;
      L.push('- ' + s.start_year + ' 年至 ' + end + ' 年：' + s.pillar + ' 运（' + s.start_age + ' 岁起）。起运年 ' + s.start_year + ' 年为' + yearGanzhi(s.start_year) + '年。');
    });
    L.push('每步大运的断语' + PENDING);
    L.push('');
    L.push('## 关键年份提醒');
    L.push('');
    L.push('换运年份是结构上的关口，先把年份与干支摆准，吉凶断语待规则定版：');
    pan.dayun.steps.forEach(function (s) {
      L.push('- ' + s.start_year + ' 年（' + yearGanzhi(s.start_year) + '年）：进入 ' + s.pillar + ' 运。');
    });
    L.push('');
    L.push('## 故障预警');
    L.push('');
    if (pan.flags.length) {
      pan.flags.forEach(function (f) { L.push('- 存疑提示【' + f.type + '】' + f.detail); });
    } else {
      L.push('- 排盘层无存疑提示：双口径一致、未临节气与时辰边界。');
    }
    L.push('- 空亡：按年柱旬空为' + pan.kongwang.by_year_pillar.join('、') + '，按日柱旬空为' + pan.kongwang.by_day_pillar.join('、') + '。空亡的断语规则待补，先把数据摆在这。');
    L.push('');
    L.push('## 一页纸总结');
    L.push('');
    L.push('日主' + dm + '，' + band + '（同党占比 ' + fmt1(ratio * 100) + '%，' + verdict + '）。意向' + intent.intent + '，对象' + intent.he_partner +
      (intent.he_to ? '已合到' : '未合到') + '。大运' + info.direction + '，当前所行阶段见路线图。本报告只含已定版规则的结论，标「规则待补」的章节宁可空着，也不编。');
    L.push('');
    return L.join('\n');
  }

  // ---------------- 硬约束校验（validate.py 移植） ----------------
  var BANNED_PATTERNS = [
    [/活到\s*\d+\s*岁/g, '寿命岁数断语：活到X岁'],
    [/享年\s*\d+/g, '寿命岁数断语：享年X'],
    [/寿命\s*(只有|仅|为|是)?\s*\d+\s*岁/g, '寿命岁数断语：寿命X岁'],
    [/\d+\s*岁\s*(时)?\s*(去世|离世|寿终|病逝|亡故)/g, '寿命岁数断语：X岁去世类'],
    [/(确诊|患有|诊断为|必患|一定会得|注定得)/g, '医学诊断式表述'],
    [/\d+\s*岁\s*(大寿|阳寿)/g, '寿命岁数断语：X岁大寿/阳寿']
  ];
  var YEAR_RE = /(?<!\d)(1[89]\d{2}|20\d{2})(?!\d)/g;
  var YEAR_GZ_RE = /(?<!\d)(1[89]\d{2}|20\d{2})\s*年\s*[（(]\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*年?\s*[）)]/g;
  var YEAR_GZ_RE2 = /(?<!\d)(1[89]\d{2}|20\d{2})\s*年为\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*年/g;

  function section(text, title) {
    var re = new RegExp('^##\\s*' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'm');
    var m = re.exec(text);
    if (!m) return null;
    var rest = text.slice(m.index + m[0].length);
    var m2 = /^##\s/m.exec(rest);
    return m2 ? rest.slice(0, m2.index) : rest;
  }
  function validateReport(text, pan) {
    var violations = [];
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var steps = pan.dayun.steps;
    var lastEnd = steps[steps.length - 1].start_year + 9;
    CHAPTERS.forEach(function (ch) {
      if (section(text, ch) === null) violations.push('(d) 缺章：' + ch);
    });
    var m;
    YEAR_RE.lastIndex = 0;
    while ((m = YEAR_RE.exec(text)) !== null) {
      var y = parseInt(m[1], 10);
      if (y < birthYear || y > lastEnd) violations.push('(a) 年份越界：' + y + ' 不在 [' + birthYear + ', ' + lastEnd + '] 区间内');
    }
    [YEAR_GZ_RE, YEAR_GZ_RE2].forEach(function (rx) {
      rx.lastIndex = 0;
      var mm;
      while ((mm = rx.exec(text)) !== null) {
        var yy = parseInt(mm[1], 10), gz = mm[2];
        if (yearGanzhi(yy) !== gz) violations.push('(a) 流年干支错位：' + yy + ' 年应为 ' + yearGanzhi(yy) + ' 年，报告写成 ' + gz);
      }
    });
    var roadmap = section(text, '人生阶段路线图') || '';
    steps.forEach(function (s, i) {
      var end = (i + 1 < steps.length) ? steps[i + 1].start_year - 1 : s.start_year + 9;
      var pat = s.start_year + ' 年至 ' + end + ' 年：' + s.pillar + ' 运';
      if (roadmap.indexOf(pat) < 0) violations.push('(a) 大运区间与排盘层不一致：未找到「' + pat + '」');
    });
    BANNED_PATTERNS.forEach(function (pair) {
      pair[0].lastIndex = 0;
      var bm;
      while ((bm = pair[0].exec(text)) !== null) {
        violations.push('(b) 禁忌表述命中【' + pair[1] + '】：…' + bm[0] + '…');
      }
    });
    var health = section(text, '身体保养手册');
    if (health === null) violations.push('(c) 健康章缺失，声明无从核验');
    else {
      if (health.indexOf('不是医学诊断') < 0) violations.push('(c) 健康章缺「不是医学诊断」声明');
      if (health.indexOf('正规医疗机构') < 0) violations.push('(c) 健康章缺「正规医疗机构」字样');
    }
    var paras = text.split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(function (p) { return p.length >= 12; });
    var seen = {};
    paras.forEach(function (p) { seen[p] = (seen[p] || 0) + 1; });
    Object.keys(seen).forEach(function (p) {
      if (seen[p] > 1) violations.push('(e) 重复段落出现 ' + seen[p] + ' 次：' + p.slice(0, 30) + '…');
    });
    return { ok: violations.length === 0, violations: violations };
  }

  return {
    CHAPTERS: CHAPTERS, HEALTH_DISCLAIMER: HEALTH_DISCLAIMER, PENDING: PENDING,
    generate: generate, validateReport: validateReport, yearGanzhi: yearGanzhi
  };
});
