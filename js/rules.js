/* 命理产品 · 规则引擎（JS 移植版）
 * 十神标注、旺衰打分（v2 定版权重，v1 保留可复算）、十八步第一/二步结构化命中。
 * 与 Python 版（src/rules/）逐项同口径，复验见 VALIDATION3.md。
 */
;(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./engine.js'));
  } else {
    root.MingliRules = factory(root.MingliEngine);
  }
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  var GAN = E.GAN, CANGGAN = E.CANGGAN, GAN_WUXING = E.GAN_WUXING, GAN_YINYANG = E.GAN_YINYANG;

  // ---------------- 十神 ----------------
  var SHENG = { '木': '火', '火': '土', '土': '金', '金': '水', '水': '木' }; // 我生者
  var KE = { '木': '土', '土': '水', '水': '火', '火': '金', '金': '木' };    // 我克者

  function shishen(dayGan, otherGan) {
    var dw = GAN_WUXING[GAN.indexOf(dayGan)];
    var ow = GAN_WUXING[GAN.indexOf(otherGan)];
    var same = GAN_YINYANG[GAN.indexOf(dayGan)] === GAN_YINYANG[GAN.indexOf(otherGan)];
    if (ow === dw) return same ? '比肩' : '劫财';
    if (SHENG[dw] === ow) return same ? '食神' : '伤官';
    if (KE[dw] === ow) return same ? '偏财' : '正财';
    if (SHENG[ow] === dw) return same ? '偏印' : '正印';
    return same ? '偏官' : '正官';
  }
  function partyOf(name) {
    return (name === '正印' || name === '偏印' || name === '比肩' || name === '劫财') ? '同党' : '异党';
  }
  function annotateColumns(dayMaster, columns) {
    var out = {};
    Object.keys(columns).forEach(function (name) {
      var col = columns[name], stems = [];
      if (name === 'day') stems.push({ gan: col.gan, shishen: '日主', where: '天干' });
      else stems.push({ gan: col.gan, shishen: shishen(dayMaster, col.gan), where: '天干' });
      col.canggan.forEach(function (cg) {
        stems.push({ gan: cg.gan, shishen: shishen(dayMaster, cg.gan), where: '藏干', qi: cg.qi });
      });
      out[name] = stems;
    });
    return out;
  }

  // ---------------- 旺衰打分 ----------------
  var POS_LABEL = { year: '年支', month: '月支(月令)', day: '日支(坐下)', hour: '时支' };
  var WEIGHTS_V1 = {
    version: 'v1-暂定（藏干3/2/1，天干2+通根1，月令x2.0/坐下x1.5，阈值0.55/0.45，极弱线0.32）',
    qi_weight: { '本气': 3.0, '中气': 2.0, '余气': 1.0 },
    pos_mult: { month: 2.0, day: 1.5, year: 1.0, hour: 1.0 },
    stem_base: 2.0, stem_root_bonus: 1.0, weak_edge: 0.32
  };
  var WEIGHTS_V2 = {
    version: 'v2-定版（藏干3/2/1，天干2+通根1，月令x2.0/坐下x1.75，阈值0.55/0.45，极弱线0.25）',
    qi_weight: { '本气': 3.0, '中气': 2.0, '余气': 1.0 },
    pos_mult: { month: 2.0, day: 1.75, year: 1.0, hour: 1.0 },
    stem_base: 2.0, stem_root_bonus: 1.0, weak_edge: 0.25
  };
  var BAND_EDGES = [[0.68, '极强'], [0.55, '偏强'], [0.50, '中和偏强'], [0.45, '中和偏弱']];
  function bandOf(ratio, weakEdge) {
    if (weakEdge === undefined) weakEdge = 0.25;
    for (var i = 0; i < BAND_EDGES.length; i++) { if (ratio >= BAND_EDGES[i][0]) return BAND_EDGES[i][1]; }
    return ratio >= weakEdge ? '偏弱' : '极弱';
  }
  function scoreWangshai(pillars, weights) {
    var w = weights || WEIGHTS_V2;
    var dayMaster = pillars.day.charAt(0);
    var rooted = {};
    ['year', 'month', 'day', 'hour'].forEach(function (col) {
      CANGGAN[pillars[col].charAt(1)].forEach(function (cg) { rooted[cg[0]] = 1; });
    });
    var ledger = [], totals = { '同党': 0.0, '异党': 0.0 };
    function add(source, gan, base, mult, note) {
      var ss = shishen(dayMaster, gan);
      var party = partyOf(ss);
      var pts = base * mult;
      totals[party] += pts;
      ledger.push({ '来源': source, '干': gan, '十神': ss, '党': party, '基础分': base, '位置倍率': mult, '得分': pts, '备注': note });
    }
    ['year', 'month', 'day', 'hour'].forEach(function (col) {
      var g = pillars[col].charAt(0), z = pillars[col].charAt(1);
      CANGGAN[z].forEach(function (cg) {
        add(POS_LABEL[col] + '·藏干', cg[0], w.qi_weight[cg[1]], w.pos_mult[col], z + cg[1]);
      });
      if (col !== 'day') {
        var bonus = rooted[g] ? w.stem_root_bonus : 0.0;
        add(POS_LABEL[col].split('(')[0].replace('支', '柱') + '·天干', g, w.stem_base + bonus, 1.0,
            '透干，' + (bonus ? ('通根+' + bonus.toFixed(1)) : '无根'));
      }
    });
    var total = totals['同党'] + totals['异党'];
    var ratio = total ? totals['同党'] / total : 0.0;
    var verdict = ratio >= 0.55 ? '身强' : (ratio <= 0.45 ? '身弱' : '中和');
    return {
      day_master: dayMaster, ledger: ledger, totals: totals,
      same_party_ratio: Math.round(ratio * 1000) / 1000,
      verdict: verdict, band: bandOf(ratio, w.weak_edge !== undefined ? w.weak_edge : 0.25),
      weights_version: w.version
    };
  }

  // ---------------- 十八步骨架（第一、二步已实现，余占位） ----------------
  var HE_PAIR = { '甲': '己', '己': '甲', '乙': '庚', '庚': '乙', '丙': '辛', '辛': '丙', '丁': '壬', '壬': '丁', '戊': '癸', '癸': '戊' };
  function step1Wangshai(pillars) {
    return { step: 1, name: '看旺衰', status: 'done', result: scoreWangshai(pillars) };
  }
  function step2DayGanIntent(pillars) {
    var dayGan = pillars.day.charAt(0);
    var yang = GAN.indexOf(dayGan) % 2 === 0;
    var partner = HE_PAIR[dayGan];
    var partnerSs = shishen(dayGan, partner);
    var expected = yang ? '正财' : '正官';
    var visible = [], contenders = [];
    ['year', 'month', 'hour'].forEach(function (col) {
      var g = pillars[col].charAt(0);
      if (g === partner) visible.push(col);
      if (HE_PAIR[g] === partner && g !== dayGan) contenders.push({ column: col, gan: g });
    });
    var ws = scoreWangshai(pillars);
    return {
      step: 2, name: '看日干意向', status: 'done',
      result: {
        day_gan: dayGan, day_gan_yinyang: yang ? '阳干' : '阴干',
        intent: yang ? '合财' : '合官', he_partner: partner, partner_shishen: partnerSs,
        rule_consistency_check: partnerSs === expected,
        partner_visible_in_stems: visible, he_to: visible.length > 0, contended_by: contenders,
        body_strength_ref: { verdict: ws.verdict, same_party_ratio: ws.same_party_ratio },
        note: '合到只是入口；能否任、能否留住须结合旺衰与被劫破情况，此步只报结构化命中，不下断语。'
      }
    };
  }
  function pending(step, name, note) { return { step: step, name: name, status: 'pending', result: null, note: note }; }
  function runSteps(pillars) {
    return [
      step1Wangshai(pillars), step2DayGanIntent(pillars),
      pending(3, '看坐支意向', '课程已讲，规则登记（成立/失效条件）未完成，一期不实现'),
      pending(4, '看阴阳制法', '课程已讲，八种制法判定细则未定版，一期不实现'),
      pending(5, '辨别主体客体', '课程已讲，归属判定表未登记完成，一期不实现'),
      pending(6, '看四柱空亡', '空亡数据已由排盘层输出，步骤断语规则未登记，一期不实现'),
      pending(7, '看食伤', '课程已讲，五种食伤分类已录，断语规则未登记完成，一期不实现'),
      pending('8-18', '第八至第十八步', '课程未讲，按开发文档由地基轨补位并逐项标注来源，骨架占位')
    ];
  }

  return {
    shishen: shishen, partyOf: partyOf, annotateColumns: annotateColumns,
    WEIGHTS_V1: WEIGHTS_V1, WEIGHTS_V2: WEIGHTS_V2, bandOf: bandOf,
    scoreWangshai: scoreWangshai, step1Wangshai: step1Wangshai,
    step2DayGanIntent: step2DayGanIntent, runSteps: runSteps, HE_PAIR: HE_PAIR
  };
});
