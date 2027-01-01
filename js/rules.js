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
    var colCn = { year: '年柱', month: '月柱', day: '日柱', hour: '时柱' };
    ['year', 'month', 'hour'].forEach(function (col) {
      var g = pillars[col].charAt(0);
      if (g === partner) visible.push(colCn[col]);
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

  // ================= 断事引擎（与 Python src/rules/duanshi.py 逐条镜像） =================
  // 只用三天课程已学且有笔记出处的规则；出处张号只进 meta（内部元数据），
  // 报告文本不带出处标注（渲染层口径）；没学到的规则不编，照旧「规则待补」。
  // 全盘印证（用户死规矩）：meta 每条断语带 rings（星/宫/喜忌/运年占面数），
  // rings≥2 才许下死断；rings=1 必须标 weak，只许象级弱断。与 Python 同口径。
  var COLS = ['year', 'month', 'day', 'hour'];
  var POS_CN = { year: '年柱', month: '月柱', day: '日柱', hour: '时柱' };
  var TEN_GODS = ['比肩', '劫财', '食神', '伤官', '偏财', '正财', '偏印', '正印', '偏官', '正官'];
  var ZHI = E.ZHI;
  var ZHI_WUXING = ['水', '土', '木', '木', '土', '火', '火', '土', '金', '金', '土', '水']; // 同 Python tables.ZHI_WUXING
  var HE_PAIR_DS = HE_PAIR;

  function fmt1(x) { // 与 Python "%.1f" 对齐（半偶舍入）
    var n = E._pyRound(x * 10);
    return (n / 10).toFixed(1);
  }
  function dsSet(arr) { var o = {}; arr.forEach(function (x) { o[x] = 1; }); return o; }
  function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  function pairSet(pairs) { var o = {}; pairs.forEach(function (p) { o[pairKey(p[0], p[1])] = 1; }); return o; }

  function dsPositions(pillars) {
    var dm = pillars.day.charAt(0), out = [];
    COLS.forEach(function (col) {
      var g = pillars[col].charAt(0), z = pillars[col].charAt(1);
      if (col !== 'day') out.push({ where: col, kind: '天干', gan: g, zhi: z, shishen: shishen(dm, g) });
      E.CANGGAN[z].forEach(function (cg) {
        out.push({ where: col, kind: '藏干', gan: cg[0], qi: cg[1], zhi: z, shishen: shishen(dm, cg[0]) });
      });
    });
    return out;
  }
  function dsGodCounts(pillars) {
    var counts = {};
    TEN_GODS.forEach(function (n) { counts[n] = { stem: 0, branch: 0, places: [] }; });
    dsPositions(pillars).forEach(function (p) {
      var c = counts[p.shishen];
      if (p.kind === '天干') { c.stem += 1; c.places.push(POS_CN[p.where] + '天干' + p.gan); }
      else { c.branch += 1; c.places.push(POS_CN[p.where] + p.zhi + '藏' + p.gan); }
    });
    return counts;
  }
  function dsGodScores(pillars) {
    var ws = scoreWangshai(pillars), scores = {};
    TEN_GODS.forEach(function (n) { scores[n] = 0.0; });
    ws.ledger.forEach(function (e) { scores[e['十神']] += e['得分']; });
    return [scores, ws];
  }
  function dsIsDuo(c) { return (c.stem >= 2 && c.branch >= 1) || (c.stem >= 1 && c.branch >= 2); }
  function dsFavor(pillars) {
    var gs = dsGodScores(pillars), scores = gs[0], ws = gs[1];
    var strong = ['极强', '偏强', '中和偏强'].indexOf(ws.band) >= 0;
    var xi = strong ? dsSet(['食神', '伤官', '正财', '偏财', '正官', '偏官'])
                    : dsSet(['正印', '偏印', '比肩', '劫财']);
    var ji = {};
    TEN_GODS.forEach(function (g) { if (!xi[g]) ji[g] = 1; });
    return { strong: strong, xi: xi, ji: ji, ws: ws, scores: scores };
  }
  function dsGanOfGod(dm, god) {
    for (var i = 0; i < E.GAN.length; i++) { if (shishen(dm, E.GAN.charAt(i)) === god) return E.GAN.charAt(i); }
    return null;
  }
  function dsBenqiShishen(dm, zhi) { return shishen(dm, E.CANGGAN[zhi][0][0]); }
  function dsGodPresent(counts) {
    var gods = Array.prototype.slice.call(arguments, 1);
    if (gods.length === 1 && Array.isArray(gods[0])) gods = gods[0];
    return gods.some(function (g) { return counts[g].stem + counts[g].branch > 0; });
  }
  function yearGanzhi(y) {
    var idx = ((y - 4) % 60 + 60) % 60;
    return E.GAN.charAt(idx % 10) + E.ZHI.charAt(idx % 12);
  }
  function stepsRange(dayunSteps) {
    if (!dayunSteps || !dayunSteps.length) return [0, -1];
    return [dayunSteps[0].start_year, dayunSteps[dayunSteps.length - 1].start_year + 9];
  }

  // ---- 地支关系表（第 53、60、63、64 张） ----
  var CHUAN = pairSet([['子', '未'], ['丑', '午'], ['寅', '巳'], ['卯', '辰'], ['申', '亥'], ['酉', '戌']]);
  var PO = pairSet([['子', '酉'], ['卯', '午'], ['丑', '辰'], ['未', '戌'], ['寅', '亥'], ['巳', '申']]);
  var JUE = pairSet([['寅', '酉'], ['申', '卯'], ['子', '巳'], ['午', '亥']]);
  var XING_TRIPLE = [['寅', '巳', '申'], ['丑', '未', '戌']];
  var XING_SELF = dsSet(['辰', '午', '酉', '亥']);
  var CHONG_ZHI = [['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']];
  var CHONG_GAN = [['甲', '庚'], ['乙', '辛'], ['丙', '壬'], ['丁', '癸']];
  var HE_GAN = [['甲', '己'], ['乙', '庚'], ['丙', '辛'], ['丁', '壬'], ['戊', '癸']];
  var LIUHE_ZHI = [['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']];
  var SANHE_ZHI = [['申', '子', '辰'], ['寅', '午', '戌'], ['巳', '酉', '丑'], ['亥', '卯', '未']];
  var ANHE_ZHI = [['寅', '丑'], ['亥', '午'], ['卯', '申']];
  var BAD_TYPES = ['穿', '刑', '绝'];

  function pairIn(list, a, b) {
    return list.some(function (pr) { return (pr[0] === a && pr[1] === b) || (pr[0] === b && pr[1] === a); });
  }
  function dsDamageBetween(a, b) {
    var out = [];
    if (a === b) { if (XING_SELF[a]) out.push('刑'); return out; }
    var k = pairKey(a, b);
    if (CHUAN[k]) out.push('穿');
    if (PO[k]) out.push('破');
    if (JUE[k]) out.push('绝');
    if (k === pairKey('子', '卯')) out.push('刑');
    XING_TRIPLE.forEach(function (grp) { if (grp.indexOf(a) >= 0 && grp.indexOf(b) >= 0) out.push('刑'); });
    return out;
  }
  function dsBadBetween(a, b) {
    return dsDamageBetween(a, b).filter(function (t) { return BAD_TYPES.indexOf(t) >= 0; });
  }
  function dsZhiHasGan(zhi, gan) { return E.CANGGAN[zhi].some(function (cg) { return cg[0] === gan; }); }
  function dsHePairsZhi(a, b) {
    var hit = false;
    LIUHE_ZHI.concat(ANHE_ZHI).forEach(function (pr) {
      if ((pr[0] === a && pr[1] === b) || (pr[0] === b && pr[1] === a)) hit = true;
    });
    if (hit) return true;
    return SANHE_ZHI.some(function (grp) { return grp.indexOf(a) >= 0 && grp.indexOf(b) >= 0; });
  }
  function dsChongPair(a, b) {
    return CHONG_ZHI.some(function (pr) { return (pr[0] === a && pr[1] === b) || (pr[0] === b && pr[1] === a); });
  }
  function dsLiuhePair(a, b) {
    return LIUHE_ZHI.some(function (pr) { return (pr[0] === a && pr[1] === b) || (pr[0] === b && pr[1] === a); });
  }

  var LU = { '甲': '寅', '乙': '卯', '丙': '巳', '丁': '午', '戊': '巳', '己': '午', '庚': '申', '辛': '酉', '壬': '亥', '癸': '子' };
  var REN = { '甲': '卯', '乙': '寅', '丙': '午', '丁': '巳', '戊': '午', '己': '巳', '庚': '酉', '辛': '申', '壬': '子', '癸': '亥' };

  function monthType(pillars) {
    var dm = pillars.day.charAt(0);
    var god = dsBenqiShishen(dm, pillars.month.charAt(1));
    var t;
    if (god === '正印' || god === '偏印') t = '印绶月';
    else if (god === '比肩' || god === '劫财') t = '比劫月';
    else if (god === '正官' || god === '偏官') t = '官杀月';
    else if (god === '正财' || god === '偏财') t = '财月';
    else t = '食伤月';
    return [t, god];
  }

  function qishaControl(pillars) {
    var dm = pillars.day.charAt(0);
    var counts = dsGodCounts(pillars);
    var scores = dsFavor(pillars).scores;
    var out = [];
    if (dsGodPresent(counts, '正印', '偏印')) out.push('印星化杀');
    var shaGan = dsGanOfGod(dm, '偏官');
    var ssOk = false;
    if (dsGodPresent(counts, '食神', '伤官')) {
      if (scores['食神'] + scores['伤官'] > scores['偏官']) ssOk = true;
      else {
        var stems = {};
        ['year', 'month', 'hour'].forEach(function (c) { stems[c] = pillars[c].charAt(0); });
        var stemVals = Object.keys(stems).map(function (k) { return stems[k]; });
        COLS.forEach(function (col) {
          var pair = {};
          if (col !== 'day') pair[shishen(dm, pillars[col].charAt(0))] = 1;
          pair[dsBenqiShishen(dm, pillars[col].charAt(1))] = 1;
          if ((pair['食神'] || pair['伤官']) && pair['偏官']) ssOk = true;
        });
        ['食神', '伤官'].forEach(function (g) {
          var gg = dsGanOfGod(dm, g);
          if (stemVals.indexOf(gg) >= 0 && stemVals.indexOf(shaGan) >= 0 && HE_PAIR[gg] === shaGan) ssOk = true;
        });
      }
    }
    if (ssOk) out.push('食伤制杀');
    var stems2 = {};
    ['year', 'month', 'hour'].forEach(function (c) { stems2[c] = pillars[c].charAt(0); });
    var stemVals2 = Object.keys(stems2).map(function (k) { return stems2[k]; });
    var heOk = false;
    ['比肩', '劫财'].forEach(function (g) {
      var gg = dsGanOfGod(dm, g);
      if (stemVals2.indexOf(gg) >= 0 && stemVals2.indexOf(shaGan) >= 0 && HE_PAIR[gg] === shaGan) heOk = true;
    });
    if (heOk) out.push('比劫合杀');
    else if (COLS.some(function (c) { return pillars[c].charAt(1) === REN[dm]; })) out.push('羊刃合杀');
    return out;
  }

  var RIZHU = {
    '甲': { '称号': '天生的实践者', '核心': '个性爽朗豪迈、刚直不屈，正直勤力、有骨气，责任感强、乐于助人，工作上全力以赴，是精力充沛的工作狂', '优势': '有恻隐之心、上进心，有情有义，处事负责，永不低头、不服输，可承担责任，懂得照顾别人，心地善良', '劣势': '缺乏应变能力，付出多回报少；嫉妒心较强，容易冲动，心肠软容易被利用，吃软不吃硬' },
    '乙': { '称号': '天生的给予者', '核心': '外表谦虚温柔、含蓄，内心占有欲极强；头脑发达、反应灵敏，善于随机应变，对环境适应力极强，重感情、重家庭', '优势': '性情和蔼、注重细节，善于参谋、谋略高，沉着顺势，有弹性，内在韧性极强，身处苦境也可以生存', '劣势': '多愁善感，表面柔弱、脸皮薄；事情没成功前默默进行，做错了会把责任推卸一旁' },
    '丙': { '称号': '天生的完美者', '核心': '个性正大光明，热情豪爽，急躁易怒而重权威，权力欲望强烈，喜欢发号施令，讲义气，是天生的组织人才与演讲者', '优势': '朝气蓬勃、热情开朗，喜欢社交，有主见，内心感情丰富且善于表达，积极主动', '劣势': '好大喜功，想法多但执行力要提升；脾气来得快去得也快，不善收敛收场；交友满天下，知心无几人' },
    '丁': { '称号': '天生的浪漫者', '核心': '有舍己为人的精神，艺术气质浓厚，和蔼多情，思维缜密、善于思考，直觉性强、细节式记忆，在人群中容易脱颖而出', '优势': '有礼貌、知礼敬长，疼惜晚辈，喜欢怀旧，热心公益，感觉敏锐，记忆力强', '劣势': '有主见但容易受外界影响，看别人很准却看不清自己；感情丰富不善表达，善忌妒，常被最亲近的人伤害' },
    '戊': { '称号': '天生的媒介者', '核心': '个性刚强、沉着、厚重，做事按部就班、一板一眼，平稳踏实，对自己要求严苛，遇困难坚持到底，对金钱并非十分看重', '优势': '踏实稳重、诚实憨厚，善照顾别人，适应力强、逆来顺受，外柔内刚，重诚信，承诺后守信到底', '劣势': '过于原则、缺乏变通，固执己见，默默耕耘却经常不受赏识，怀才不遇' },
    '己': { '称号': '天生的观察者', '核心': '时而温文尔雅、时而冷漠，有天生的使命感，重视私隐与观察胜于参与，热爱知识资讯，事业上有策划才华，灵感创意十足', '优势': '多才多艺、稳中取胜，重义气、善理事、好沟通，外表温和、包容性强，讲信用', '劣势': '保守多疑，缺乏安全感，怀才不遇；固执到宁愿将错就错，内心情绪易叛逆' },
    '庚': { '称号': '天生的支配者', '核心': '个性独断独行、争强好胜，不愿受别人指挥，是天生的领袖人才；脑筋灵活、勇于创新，重正义和公平，言行大胆直接，重权力、金钱与回报', '优势': '讲义气、性情刚烈，抗压能力强，人缘佳，果断强势，眼光犀利，气魄佳，外表粗枝大叶、内心细腻', '劣势': '过于好胜，为人直接，容易伤害他人而不自知；自我强势，吃软不吃硬，好权势斗争，不拘小节' },
    '辛': { '称号': '天生的享乐者', '核心': '个性纯良、善解人意，浪漫而情绪化，是很好的听众，创意方面有天分，温文儒雅、有贵气，口才佳', '优势': '比较讲义气，刚毅、耐力佳，行事循序渐进，追求理想不遗余力，眼光犀利，感觉敏锐', '劣势': '容易相信别人而受骗，容易堕入感情陷阱；过于理想化、不切实际，意志力薄弱，一生都为金钱烦恼，想得太多' },
    '壬': { '称号': '天生的理智者', '核心': '个性坦白直接，乐观精明，头脑灵活、善于把握机会，想象力与好奇心强，机智健谈，责任心强，博学多才', '优势': '才智高、理性佳，重责任，交际广、人缘佳，反应灵敏，圆滑不易得罪人，胆大心细，适应力及韧性皆强', '劣势': '易激动、定性差，不服输，只相信自己、不易相信别人，见风转舵，不容易接受别人的意见' },
    '癸': { '称号': '天生的疑问者', '核心': '个性温柔和谐、心地善良勇敢，直觉灵敏，感性多愁善感，自我保护力强，不喜欢权威，热爱助人，做事一心一意，忠诚而有承诺', '优势': '勤勉力行、亲和力强，注重原则、注重情调，巧于临机应变，有远见', '劣势': '不务实际、爱钻牛角尖，感情脆弱、有点神经质，平衡感差，需要安全感与呵护' }
  };
  var XINGREN = {
    '木': { '纲': '木主仁，其性直，其性和', '适中': '慷慨大方，仁慈忠厚', '太旺': '性情固执，嫉妒不仁', '太弱': '优柔寡断' },
    '火': { '纲': '火主礼，其性急，其情恭', '适中': '是非明辨，文武双全', '太旺': '性情暴躁，自高自大', '太弱': '胆小无谋，反复无常' },
    '土': { '纲': '土主信，其性重，其情厚', '适中': '忠诚至信，稳重无欺', '太旺': '顽固不化，迷蒙不开', '太弱': '不明事理，不讲信誉' },
    '金': { '纲': '金主义，其性刚，其性烈，做事果断，义重情深', '适中': '做事果断，义重情深', '太旺': '好勇好斗', '太弱': '有始无终，好事难成' },
    '水': { '纲': '水主智，其性聪，其情善', '适中': '秉性聪明，博学多才', '太旺': '荒唐淫乱，搬弄是非', '太弱': '言行不一，胆小怕事' }
  };

  function moduleRizhu(pillars) {
    var dm = pillars.day.charAt(0);
    var wx = E.GAN_WUXING[E.GAN.indexOf(dm)];
    var info = RIZHU[dm], xr = XINGREN[wx];
    var fv = dsFavor(pillars);
    var verdict = fv.ws.verdict, ratio = fv.ws.same_party_ratio;
    var face = fv.strong ? '太旺' : (verdict === '身弱' ? '太弱' : '适中');
    var meta = [
      { module: '日主定性', rule: '十天干日主详解', source: '第41–49张（辛金据君臣命理补遗）', basis: '日主' + dm + '：' + info['称号'], rings: 1, weak: true },
      { module: '日主定性', rule: '五行性人', source: '第34–38张', basis: wx + '性人取「' + face + '」面（旺衰判定' + verdict + '）', rings: 2 }
    ];
    var tech = [
      '日主定性：' + dm + '日主为「' + info['称号'] + '」——' + info['核心'] + '。（第41–49张）',
      wx + '性人总纲：' + xr['纲'] + '；本盘取「' + face + '」一面：' + xr[face] + '。（第34–38张）'
    ];
    var plain = [
      '先说你这个人。' + dm + wx + '日主，课上叫「' + info['称号'] + '」。' + info['核心'] + '。',
      '长处摆明：' + info['优势'] + '。',
      '短板也摆明：' + info['劣势'] + '。',
      wx + '性人的底色再补一刀：你这盘取「' + face + '」那一面——' + xr[face] + '。'
    ];
    var basis = [
      '因为你的日柱是' + pillars.day + '、日主天干是' + dm + '（' + wx + '行），定性就按日主干取，所以定成「' + info['称号'] + '」',
      '因为你的日柱是' + pillars.day + '、日主' + dm + '的长处就是这一条，所以长处照这个下',
      '因为你的日柱是' + pillars.day + '、日主' + dm + '的短板就是这一条，所以短板照这个下',
      wx + '行在本盘的旺衰判定是' + verdict + '（同党占比 ' + E._pyRound(ratio * 100) + '%），性人取「' + face + '」面'
    ];
    return { tech: tech, plain: plain, basis: basis, meta: meta, '称号': info['称号'], '核心': info['核心'], '优势': info['优势'], '劣势': info['劣势'] };
  }

  var LEIXIANG = {
    '正官': '主正规规范、名正言顺，道德感与正义感强；性情认真刻板、通融性差、严谨，重官位功名',
    '偏官': '主非传统、非正规、偏门一路；性情精干，但工于心计',
    '正印': '主智慧、聪明、贵人、福气、文化；责任感、使命感强，操心',
    '偏印': '主悟性、灵感、创造力、逆向思维，走偏门技术一路，有独特的研究成果与荣誉地位',
    '正财': '主正规工资收入、劳动所得，讲究合理支配人与物',
    '偏财': '主钱财、才艺，风流大方，主额外收入与投机之财；偏财旺的人比较大气'
  };
  var GONGJU = {
    '食神': '主才华、技术、口才、灵感、创意',
    '伤官': '主才华、技术、口才、灵感、创意',
    '比肩': '主团队、合作伙伴、股东之力',
    '劫财': '主团队、合作伙伴、股东之力'
  };

  function moduleXingge(pillars, gender) {
    gender = gender || 'M';
    var fv = dsFavor(pillars), scores = fv.scores, counts = dsGodCounts(pillars);
    var ranked = TEN_GODS.slice().sort(function (a, b) {
      var d = scores[b] - scores[a];
      return d !== 0 ? d : TEN_GODS.indexOf(a) - TEN_GODS.indexOf(b);
    });
    var top = ranked.filter(function (g) { return scores[g] > 0; }).slice(0, 2);
    var tech = [], plain = [], basis = [], meta = [];
    tech.push('十神力量排序（旺衰账汇总）：' + ranked.filter(function (g) { return scores[g] > 0; })
      .map(function (g) { return g + ' ' + fmt1(scores[g]) + ' 分'; }).join('、') + '。');
    var mainLines = [], mainBasis = [];
    top.forEach(function (g) {
      var src, txt;
      if (LEIXIANG[g]) { src = '第88–90张'; txt = LEIXIANG[g]; } else { src = '第121张'; txt = GONGJU[g]; }
      tech.push('主性格取向·' + g + '（' + src + '）：' + txt + '。');
      mainLines.push(g + '当道——' + txt);
      mainBasis.push(g + '旺衰账 ' + fmt1(scores[g]) + ' 分，落点在' + counts[g].places.join('、'));
      meta.push({ module: '性格断事', rule: '十神类象/工具功能·' + g, source: src,
                  basis: g + '旺衰账 ' + fmt1(scores[g]) + ' 分，居前', rings: 1, weak: true });
    });
    if (mainLines.length) {
      plain.push('性格的主调先摆明：' + mainLines.join('；') + '。');
      basis.push(mainBasis.join('；'));
    }
    plain.push('短板先认下来：' + RIZHU[pillars.day.charAt(0)]['劣势'] + '。');
    basis.push('因为你的日柱是' + pillars.day + '、日主天干是' + pillars.day.charAt(0) + '，这一条按' + pillars.day.charAt(0) + '日主的短板取，所以短板照这个下');
    meta.push({ module: '性格断事', rule: '日主详解劣势面', source: '第41–49张',
                basis: '日主' + pillars.day.charAt(0) + '劣势原文', rings: 1, weak: true });
    if (fv.ji['正官'] && counts['正官'].stem + counts['正官'].branch > 0) {
      var zgGan = dsGanOfGod(pillars.day.charAt(0), '正官');
      if (gender === 'M') plain.push('再点一条课上的：正官是你的忌神——正官为忌的男人，不宜生女儿。');
      else plain.push('再点一条课上的：正官是你的忌神——正官为忌的女人，容易遇到渣男，眼睛放亮。');
      basis.push('正官干是' + zgGan + '，本盘喜忌里正官归在忌神一边，落点' + (counts['正官'].places.join('、') || '不现'));
      meta.push({ module: '性格断事', rule: '正官为忌断语', source: '第88张',
                  basis: '正官为忌神且在盘现形，性别' + gender, rings: 2 });
    }
    return { tech: tech, plain: plain, basis: basis, meta: meta, top_gods: top };
  }

  var ZHIDUAN = [
    ['正官', '官多贱', '正官太多的人保守、谨慎、胆小怕事，容易贫困、卑贱、老实，循规蹈矩，按部就班，意志不坚，古板保守'],
    ['偏官', '杀多死', '偏官（七杀）太多的人胆怯懦弱，萎靡不振，容易犯凶、破财、有灾，严重容易死亡或六亲早逝'],
    ['正财', '财多恶', '正财太多的人容易反应迟钝、愚昧、愚钝，反应慢，做事举棋不定，为人吝啬，男命易为女人散财'],
    ['偏财', '才多劳', '偏财太多的人特别勤奋勤快，劳碌，奔波，行动力强，口才好，花心，苟且偷生，男命较易同女性接近'],
    ['伤官', '伤多害', '伤官太多容易骄傲无礼，目中无人，莫名其妙跟人发生口舌是非、官非、冲突等，女性容易怀孕，也容易堕胎、离婚'],
    ['食神', '食多愁', '食神太多为人固执，傲慢无礼，容易莫名其妙的忧愁，总是若有所思、多愁善感，焦虑，担心，压抑，举棋不定，犹豫徘徊，自我否定，容易得抑郁症，严重容易吸毒'],
    ['劫财', '劫多败', '劫财太多容易破财、合作失败或被人骗钱，留不住钱，做事不容易成，小人多，事业失败、起伏大，也代表容易有第三者插足婚姻'],
    ['正印', '印多孤', '正印太多的人比较清高、孤傲、孤独，自以为是，不喜社交，庸庸碌碌，平平淡淡'],
    ['偏印', '枭多凶', '偏印（枭神）太多容易有慢性病或隐性疾病，也代表孤僻、忧郁，容易郁闷，独来独往，喜欢独处，不喜欢麻烦别人，优柔寡断，孤独吝啬，女命克子']
  ];
  var YIMA_ZHI = dsSet(['寅', '申', '巳', '亥']);
  var YIMA_GAN = dsSet(['甲', '庚', '壬', '丙']);

  function moduleZhiduan(pillars) {
    var counts = dsGodCounts(pillars), fv = dsFavor(pillars);
    var monthGod = monthType(pillars)[1];
    var tech = [], plain = [], basis = [], meta = [], hits = [];
    ZHIDUAN.forEach(function (row) {
      var god = row[0], name = row[1], verdictText = row[2], c = counts[god];
      if (dsIsDuo(c)) hits.push([god, name, verdictText, c]);
    });
    var pos = dsPositions(pillars);
    var maS = pos.filter(function (p) { return p.kind === '天干' && YIMA_GAN[p.gan]; }).length;
    var zhis = COLS.map(function (c) { return pillars[c].charAt(1); });
    var maB = zhis.filter(function (z) { return YIMA_ZHI[z]; }).length;
    if ((maS >= 2 && maB >= 1) || (maS >= 1 && maB >= 2)) {
      hits.push(['驿马', '马多奔波', '驿马多之人一生奔波、劳碌、动快、好动、闲不住，喜欢到处跑，不怎么在家，也代表性子急，想干就干，比较冲动好动',
                 { stem: maS, branch: maB, places: [] }]);
    }
    var heGroups = 0, heDetail = [];
    LIUHE_ZHI.forEach(function (pr) {
      if (zhis.indexOf(pr[0]) >= 0 && zhis.indexOf(pr[1]) >= 0) { heGroups += 1; heDetail.push(pr[0] + pr[1] + '六合'); }
    });
    SANHE_ZHI.forEach(function (grp) {
      if (grp.every(function (z) { return zhis.indexOf(z) >= 0; })) { heGroups += 1; heDetail.push(grp.join('') + '三合'); }
    });
    if (heGroups >= 2) {
      hits.push(['合局', '合多热情', '合多之人内心热情，愿意帮助人，也代表呼朋结友，人际关系好、喜欢认识你的人多',
                 { stem: 0, branch: heGroups, places: heDetail }]);
    }
    var stems = COLS.map(function (c) { return pillars[c].charAt(0); });
    var chongGroups = 0, chongDetail = [];
    CHONG_ZHI.forEach(function (pr) {
      if (zhis.indexOf(pr[0]) >= 0 && zhis.indexOf(pr[1]) >= 0) { chongGroups += 1; chongDetail.push(pr[0] + pr[1] + '冲'); }
    });
    CHONG_GAN.forEach(function (pr) {
      if (stems.indexOf(pr[0]) >= 0 && stems.indexOf(pr[1]) >= 0) { chongGroups += 1; chongDetail.push(pr[0] + pr[1] + '干冲'); }
    });
    if (chongGroups >= 2) {
      hits.push(['冲局', '冲多不安', '冲多之人一生颠沛流离不安，背井离乡甚至迁居离祖，也代表容易有突发性的事件',
                 { stem: 0, branch: chongGroups, places: chongDetail }]);
    }
    if (!hits.length) {
      tech.push('直断门十二条逐条检测：没有一条过「多」的门槛，本盘不挂直断。（第52、53张）');
      plain.push('直断门十二条一条条数过：一条都没过线。这一门你不占。');
      basis.push('九个十神逐个点数，没有一个够上透二藏一或透一藏二；驿马、合、冲的关系组数也都没到两组');
      meta.push({ module: '直断门', rule: '十二条全检', source: '第52、53张', basis: '无一命中「多」门槛', rings: 1, weak: true });
      return { tech: tech, plain: plain, basis: basis, meta: meta, hits: [], weak_hits: [] };
    }
    var fullHits = [], weakHits = [];
    hits.forEach(function (h) {
      var god = h[0];
      if (god === '驿马' || god === '合局' || god === '冲局') fullHits.push([h, 2, '']);
      else if (fv.ji[god]) fullHits.push([h, 2, god + '为忌神']);
      else if (god === monthGod) fullHits.push([h, 2, god + '是月令' + pillars.month.charAt(1) + '的本气']);
      else weakHits.push(h);
    });
    tech.push('直断门检测（门槛：天干透两个且地支藏一个，或天干透一个且地支藏两个为「多」；再占喜忌或月令一面才下直断，只占星一面的记象）：直断 ' +
      fullHits.length + ' 条、记象 ' + weakHits.length + ' 条。（第52、53张）');
    fullHits.forEach(function (fh) {
      var h = fh[0], rings = fh[1], ring2 = fh[2];
      var god = h[0], name = h[1], verdictText = h[2], c = h[3], b;
      if (god === '驿马') b = '驿马干透 ' + c.stem + '、地支驿马位 ' + c.branch;
      else if (god === '合局' || god === '冲局') b = '关系成组 ' + c.branch + ' 组';
      else b = god + '天干透 ' + c.stem + ' 个、地支藏 ' + c.branch + ' 个';
      tech.push('- ' + name + '（' + b + '）：' + verdictText + '。');
      plain.push('「' + name + '」这一条你占上了。数得清清楚楚：' + b + '，过了课上「多」的门槛。' + verdictText + '。');
      if (god === '合局' || god === '冲局') basis.push('关系成组 ' + c.branch + ' 组：' + c.places.join('、'));
      else if (god === '驿马') basis.push('驿马干（甲庚壬丙）透 ' + c.stem + ' 个，地支驿马位（寅申巳亥）占 ' + c.branch + ' 个');
      else basis.push(b + '，落点在' + counts[god].places.join('、') + '；第二面印证：' + ring2);
      meta.push({ module: '直断门', rule: name, source: '第52、53张', basis: b, rings: rings });
    });
    weakHits.forEach(function (h) {
      var god = h[0], name = h[1], c = h[3];
      var b = god + '天干透 ' + c.stem + ' 个、地支藏 ' + c.branch + ' 个';
      tech.push('- ' + name + '（' + b + '）：只占星一面，记象不断。（第52、53张）');
      plain.push('「' + name + '」这一条先记象：' + b + '，过了「多」的门槛——但只有星这一面占上，喜忌不在忌的一边、也不是月令本气，第二面印证没占齐。这一门先记象，不断死。');
      basis.push(b + '，落点在' + counts[god].places.join('、') + '；喜忌里' + god + '归在喜的一边，月令本气是' + monthGod + '不是' + god + '，两面只占星一面，所以只记象');
      meta.push({ module: '直断门', rule: name, source: '第52、53张', basis: b, rings: 1, weak: true });
    });
    return { tech: tech, plain: plain, basis: basis, meta: meta,
             hits: fullHits.map(function (fh) { return fh[0][1]; }),
             weak_hits: weakHits.map(function (h) { return h[1]; }) };
  }

  var MONTH_FEATURES = {
    '官杀月': '一生压力大、从不停歇，突发的事多；自我约束强、好隐忍、城府深，发挥得好善于管理；兄弟姐妹这一块多平庸',
    '财月': '一生贪财、对财富渴望极大，勤劳闲不住；好享受、花钱大手大脚；桃花旺、异性缘旺',
    '食伤月': '好动好玩、喜新鲜，爱吃；开朗活泼、想得多，发挥得好是享受命，发挥不好就忧虑',
    '印绶月': '清高孤傲、不喜社交；善于学习、喜名声、重口碑；发挥得好贵人多、朋友多；自私、理智',
    '比劫月': '身体好、精气神旺、体能异于常人；个性刚烈强势、自以为是，男性霸道、女性婚姻不好；兄弟姐妹多、朋友多；容易被人借钱不还、被骗钱'
  };

  function moduleMonth(pillars) {
    var dm = pillars.day.charAt(0);
    var mt = monthType(pillars), t = mt[0], god = mt[1];
    var mz = pillars.month.charAt(1);
    var mgan = E.CANGGAN[mz][0][0];
    var tech = [], plain = [], basis = [], meta = [];
    tech.push('法门四月份类型：月令' + mz + '本气' + mgan + '为' + god + '，定为' + t + '。（第77–82张）');
    var feat = MONTH_FEATURES[t], extra = '';
    if (god === '偏官') extra = '你这一种是七杀月，还要再加一条：容易有凶灾意外，凡事留三分退路。';
    if (god === '伤官') extra = '你这一种是伤官月，课上把话说死：生伤官月，感情上容易出轨——这一条在感情章里还要单算。';
    plain.push('月份的底先定住：你生在' + t + '。' + feat + '。' + extra);
    basis.push('月柱是' + pillars.month + '，月支' + mz + '的本气是' + mgan + '，对日主' + dm + '是' + god + '，归' + t);
    var dirTxt = (t === '印绶月' || t === '比劫月')
      ? '这种月份是帮身月：身往强里走，喜官来克、食伤来泄、财来耗'
      : '这种月份是克泄耗的月：身往弱里走，喜印来帮、比劫来扶';
    plain.push('月份的总方向也钉死：' + dirTxt + '。这是月份这一层的看法，跟旺衰定档两条线并行看。');
    basis.push('月令' + mz + '本气' + mgan + '属' + god + '一类，帮身月与克泄耗月的分界就按月令本气十神走');
    meta.push({ module: '月令门', rule: '五种月份·' + t, source: '第77–82张',
                basis: '月支' + mz + '本气' + mgan + '为' + god, rings: 2 });
    return { tech: tech, plain: plain, basis: basis, meta: meta, type: t, month_god: god };
  }

// ================= 5. 禄位（第 125、143–145 张） =================
var LU_TEXT = {
  year: '年柱带禄（年禄）：祖上贫寒、少年困顿，出社会早，奔波劳碌从小开始，一生竞争压力大、没有停歇。年禄一般不代表自己，代表别人',
  month: '月柱带禄（建禄）：体力精力充沛，性格强势霸道、喜掌控；一般有兄弟姐妹；行动力极强、好争先、不服他人。课上还点了一条：女性容易离婚，男性容易犯桃花',
  day: '日柱坐禄：凡事亲力亲为、不想依赖别人，行动力强、一生奔波闲不住；说话一根筋、不太变通、没什么城府，容易得罪人，尤其是配偶；赚钱辛苦，没有意外之财或飞来横财，干得越多赚得越多、也越辛苦；跟另一半相处容易不和谐',
  hour: '时柱带禄（时禄）：日禄归时——能够安全到老，能生贵子或子嗣众多，跟子女关系好、子女优秀；勤劳勤俭、守得住财'
};

function moduleLu(pillars) {
  var dm = pillars.day[0];
  var lu = LU[dm];
  var tech = [], plain = [], basis = [], meta = [];
  var hitCols = COLS.filter(function (c) { return pillars[c][1] === lu; });
  if (!hitCols.length) {
    tech.push('禄位逐柱检测：四柱地支不见' + lu + '（' + dm + '之禄）。（第125、143–145张）');
    plain.push('禄位逐柱查过：年月日时四柱，都不见你的禄（' + lu + '）。禄是你自己的根气所在——这一格不占，根气要从别处看。');
    basis.push('因为你的禄在' + lu + '，逐柱对过：年柱' + pillars.year + '、月柱' + pillars.month + '、日柱' + pillars.day + '、时柱' + pillars.hour + '，四柱地支没有一个是' + lu + '，所以禄位下「不占」这一断');
    meta.push({ module: '禄位', rule: '禄位全检', source: '第125、143–145张', basis: '四柱不见禄' + lu, rings: 1, weak: true });
    return { tech: tech, plain: plain, basis: basis, meta: meta, hits: [] };
  }
  tech.push('禄位命中：' + hitCols.map(function (c) { return POS_CN[c] + pillars[c] + '见禄'; }).join('；') + '。（第125、143–145张）');
  hitCols.forEach(function (c) {
    plain.push(LU_TEXT[c] + '。');
    basis.push(POS_CN[c] + '是' + pillars[c] + '，地支' + lu + '正是' + dm + '的禄');
    meta.push({ module: '禄位', rule: POS_CN[c] + '带禄', source: '第143–145张', basis: POS_CN[c] + '地支' + lu + '为禄', rings: 2 });
  });
  if (hitCols.indexOf('day') >= 0) {
    var dz = pillars.day[1];
    var dmg = [];
    ['year', 'month', 'hour'].forEach(function (c) {
      dsBadBetween(dz, pillars[c][1]).forEach(function (t) { dmg.push([c, t]); });
    });
    if (dmg.length) {
      plain.push('坐禄受伤这一条你占上了：坐下的禄被' + dmg.map(function (ct) { return POS_CN[ct[0]] + pillars[ct[0]][1] + ct[1]; }).join('、') + '伤着——课上断语钉死：坐禄受伤则有大灾。这一位是你自己的根，必须护住。');
      basis.push('日支' + dz + '是禄，被' + dmg.map(function (ct) { return POS_CN[ct[0]] + pillars[ct[0]][1] + ct[1]; }).join('、'));
      meta.push({ module: '禄位', rule: '坐禄受伤', source: '第144、145张', basis: '坐禄受损 ' + pyReprPairs(dmg), rings: 3 });
    }
  }
  return { tech: tech, plain: plain, basis: basis, meta: meta, hits: hitCols };
}
function pyReprPairs(pairs) {
  return '[' + pairs.map(function (p) { return "('" + p[0] + "', '" + p[1] + "')"; }).join(', ') + ']';
}

// ---- 6b. 财富深解析（全盘组合深挖，实现口径；与 Python _wealth_deep 同口径） ----
var CAI_KU = { '土': '戌', '金': '丑', '水': '辰', '木': '未', '火': '戌' };
var DEEP_SRC = '实现口径（法门九全盘组合深挖）';

function godPlaces(counts) {
  var out = [];
  for (var i = 1; i < arguments.length; i++) out = out.concat(counts[arguments[i]].places);
  return out;
}

function wealthDeep(pillars, dayunSteps, fv, counts, scores, ctx) {
  var dm = pillars.day[0];
  var tech = [], plain = [], basis = [], meta = [];
  var caiN = ctx.cai_n, caiGans = ctx.cai_gans, caiZhis = ctx.cai_zhis, caiIsJi = ctx.cai_is_ji;
  var band = fv.ws.band, ratio = fv.ws.same_party_ratio;
  var nOf = function (g) { return counts[g].stem + counts[g].branch; };
  var shiN = nOf('食神') + nOf('伤官'), guanN = nOf('正官') + nOf('偏官');
  var yinN = nOf('正印') + nOf('偏印'), bijieN = nOf('比肩') + nOf('劫财');
  var shiPlaces = godPlaces(counts, '食神', '伤官'), caiPlaces = godPlaces(counts, '正财', '偏财');
  var guanPlaces = godPlaces(counts, '正官', '偏官'), yinPlaces = godPlaces(counts, '正印', '偏印');
  var bijiePlaces = godPlaces(counts, '比肩', '劫财');
  var deep = {}, uncovered = [];
  var J = function (arr) { return arr.join('、'); };

  // ---------- 深1. 格局成败 ----------
  var hurt = [];
  COLS.forEach(function (c) {
    var z = pillars[c][1];
    if (caiZhis.indexOf(z) < 0) return;
    COLS.forEach(function (c2) {
      if (c2 === c) return;
      var z2 = pillars[c2][1];
      if (z2 === z) return;
      var types = (dsChongPair(z, z2) ? ['冲'] : []).concat(dsBadBetween(z, z2));
      types.forEach(function (t) {
        hurt.push(POS_CN[c] + z + '（财星落点）被' + POS_CN[c2] + z2 + t);
      });
    });
  });
  hurt = Array.from(new Set(hurt)).sort();
  var breakers = [];
  if (caiN > 0 && (dsIsDuo(counts['比肩']) || dsIsDuo(counts['劫财']))) {
    breakers.push(['比劫夺财', '比劫落' + J(bijiePlaces) + '多现，财落' + J(caiPlaces) + '，夺财的手就压在财旁边']);
  }
  if (nOf('食神') > 0 && dsIsDuo(counts['偏印'])) {
    breakers.push(['枭印夺食', '偏印落' + J(counts['偏印'].places) + '多现，食神落' + J(counts['食神'].places) + '，源头被印掐住']);
  }
  if (hurt.length) breakers.push(['财根受伤', hurt.join('；')]);
  if (dsGodPresent(counts, '正官') && dsGodPresent(counts, '偏官') &&
      (dsIsDuo(counts['正官']) || dsIsDuo(counts['偏官']))) {
    breakers.push(['官杀混杂', '正官落' + J(counts['正官'].places) + '、偏官落' + J(counts['偏官'].places) + '，两路官杀同盘又有一路多现，财被官杀分着耗']);
  }
  var gejuName;
  if (band === '极弱' && caiN >= 3) {
    gejuName = '从财格';
    if (yinN + bijieN > 0) {
      breakers.push(['从势不纯', '印比落' + J(yinPlaces.concat(bijiePlaces)) + '还在盘里，从财的势被自家力量拽着']);
    }
  } else if (shiN > 0 && caiN > 0) gejuName = '食伤生财格';
  else if (caiN > 0 && guanN > 0) gejuName = '财官格';
  else if (guanN > 0 && yinN > 0) gejuName = '官印格';
  else if (caiN > 0) gejuName = '财格';
  else if (shiN > 0) gejuName = '食伤格';
  else gejuName = '印比格';
  if (band !== '极弱' && !fv.strong && caiN >= 3) {
    breakers.push(['财旺身弱', '财星共现 ' + caiN + ' 处，身定档' + band + '担不起，格被财压着']);
  }
  var gejuState = !breakers.length ? '成' : (breakers.length === 1 ? '带伤' : '破');
  var chainFact;
  if (gejuName === '食伤生财格') chainFact = '食伤落' + J(shiPlaces) + '、财星落' + J(caiPlaces) + '，源头生果子这一段接得上';
  else if (gejuName === '财官格') chainFact = '财星落' + J(caiPlaces) + '、官星落' + J(guanPlaces) + '，财生官这一段接得上';
  else if (gejuName === '官印格') chainFact = '官星落' + J(guanPlaces) + '、印星落' + J(yinPlaces) + '，官生印、印生身这一段接得上';
  else if (gejuName === '财格') chainFact = '财星落' + J(caiPlaces) + '，是盘里的主角，官印食伤都不抢戏';
  else if (gejuName === '食伤格') chainFact = '食伤落' + J(shiPlaces) + '，是盘里的主角，才华是你的本钱';
  else if (gejuName === '从财格') chainFact = '同党占比 ' + fmt1(ratio * 100) + '%、身极弱，财星 ' + caiN + ' 处成势，顺财而行';
  else chainFact = '印比落' + J(yinPlaces.concat(bijiePlaces)) + '，是盘里的主角，托举是你的本钱';
  if (gejuState === '成') {
    plain.push('格局给你钉死：你走的是「' + gejuName + '」。这一格成得干净——' + chainFact + '，中间没有夺财、夺食、伤根的手。格成了，往下就看运往哪边推你。');
  } else if (gejuState === '带伤') {
    plain.push('格局给你钉死：你走的是「' + gejuName + '」。格是成的，带一处伤——' + breakers[0][0] + '：' + breakers[0][1] + '。伤在哪儿，漏就在哪儿，后面逐条对。');
  } else {
    plain.push('格局给你钉死：你走的是「' + gejuName + '」的架子，这一格破了——' + breakers.map(function (x) { return x[0] + '（' + x[1] + '）'; }).join('；') + '。架子还在，钱要从破口处一条一条堵，堵法在漏财口子那一条里。');
  }
  var bGeju = '因为格局从全盘链条定：日主' + dm + '定档' + band + '，食伤 ' + shiN + ' 处、财星 ' + caiN + ' 处、官杀 ' + guanN + ' 处、印星 ' + yinN + ' 处、比劫 ' + bijieN + ' 处，链条对下来定格「' + gejuName + '」；破格因素逐项查过——比劫夺财、枭印夺食、财根受冲穿刑、官杀混杂、财旺身弱、从势不纯，占上的是' + (breakers.length ? breakers.map(function (x) { return x[0]; }).join('、') : '一条没占') + '，所以格局状态定在「' + gejuState + '」';
  basis.push(bGeju);
  tech.push('财富深解析·格局成败：定格「' + gejuName + '」，状态「' + gejuState + '」；链条事实：' + chainFact + '；破格因素：' + (breakers.length ? breakers.map(function (x) { return x[0]; }).join('；') : '无') + '。（实现口径）');
  meta.push({ module: '看财', rule: '财富深解析·格局成败', source: DEEP_SRC, basis: bGeju, rings: (caiN || shiN || guanN) ? 3 : 2 });
  deep.geju = { name: gejuName, state: gejuState, txt: gejuName + '·' + gejuState };

  // ---------- 深2. 食伤生财链（得财方式） ----------
  var xiao = nOf('食神') > 0 && dsIsDuo(counts['偏印']);
  var chainState, bChain, chainRings;
  if (caiN === 0 && shiN === 0) {
    chainState = '双断'; chainRings = 2;
    plain.push('得财方式给你钉死：食伤不现、财星也不现，生财这条链两头都空。你的钱不走本事变现这条路，走印比的路——靠资历、靠平台、靠人托举。得财方式照这个底色定，不硬套生财链。');
    bChain = '因为生财链就看两头：食伤是源头，逐柱对过落点是无；财星是果子，逐柱对过落点也是无。两头都空，链无从谈起，得财的路子只能落在印比托举上，所以这一条照「双断」下';
  } else if (caiN === 0) {
    chainState = '无果'; chainRings = 2;
    plain.push('得财方式给你钉死：你有源头没果子——食伤落在' + J(shiPlaces) + '，财星一位不现。本事和点子都攒在手里，变不成钱。得财的窗口在运年：大运流年把财星送进门的那几年，才是你把本事兑现的时候。');
    bChain = '因为食伤落' + J(shiPlaces) + '共 ' + shiN + ' 处是源头，正财偏财逐柱对过一位不现是果子缺位，源头在、果子不在，所以生财链定在「无果」，钱要等运年送财才兑现';
  } else if (shiN === 0) {
    chainState = '无源'; chainRings = 2;
    plain.push('得财方式给你钉死：你的财没有源头活水——财星落在' + J(caiPlaces) + '，食伤一位不现。钱不是从你手里生出来的，是靠平台、靠单位、靠运年送上门的。得财的路子钉死在借势上：选对平台，比埋头苦干重要。');
    bChain = '因为财星落' + J(caiPlaces) + '共 ' + caiN + ' 处是果子，食神伤官逐柱对过一位不现是源头缺位，果子在、源头不在，所以生财链定在「无源」，钱靠势送、不靠手生';
  } else if (xiao) {
    chainState = '被夺'; chainRings = 3;
    plain.push('得财方式给你钉死：食伤生财这条链本是通的，被偏印掐住了——偏印落在' + J(counts['偏印'].places) + '多现，食神落在' + J(counts['食神'].places) + '，枭印夺食。点子刚冒头，就被顾虑、被长辈意见、被反复琢磨掐灭。你的钱漏在想太多、动太慢上；先动手再完善，是你这条链唯一的解法。');
    bChain = '因为食神落' + J(counts['食神'].places) + '是源头、财星落' + J(caiPlaces) + '是果子，链本是通的；但偏印落' + J(counts['偏印'].places) + '到了多现的量，正压在食神头上夺食，源头被掐，所以生财链定在「被夺」';
  } else if (!fv.strong && (dsIsDuo(counts['食神']) || dsIsDuo(counts['伤官']))) {
    chainState = '泄身'; chainRings = 3;
    plain.push('得财方式给你钉死：食伤生财链是通的——食伤落在' + J(shiPlaces) + '、财星落在' + J(caiPlaces) + '——但你身定档' + band + '，食伤又多现，链通，人先泄空了。本事换钱这条路你能走，走法是细水长流：接得动多少接多少，贪多先垮身。先补身，再谈放大。');
    bChain = '因为食伤落' + J(shiPlaces) + '、财星落' + J(caiPlaces) + '，源头果子都在，链是通的；但旺衰定档' + band + '、身在弱的一边，食伤又到了多现的量，泄身的力大过担财的力，所以生财链定在「泄身」';
  } else {
    chainState = '通'; chainRings = 3;
    var shiTou = counts['食神'].stem + counts['伤官'].stem;
    var srcTxt = shiTou ? ('食伤透干在' + J(shiPlaces) + '，源头摆在明面上') : ('食伤藏在' + J(shiPlaces) + '，源头在暗处使劲');
    plain.push('得财方式给你钉死：靠本事换钱——食伤生财这条链在你盘里是通的。' + srcTxt + '；财星落在' + J(caiPlaces) + '，是果子。源头生果子，中间不断线，你的钱从手艺、口才、点子这一路生出来，不是等来的。');
    bChain = '因为食伤落' + J(shiPlaces) + '共 ' + shiN + ' 处是源头、财星落' + J(caiPlaces) + '共 ' + caiN + ' 处是果子，食伤的五行正生财星的五行，中间没有偏印夺食、身也没弱到泄不动，所以生财链定在「通」';
  }
  basis.push(bChain);
  tech.push('财富深解析·生财链：状态「' + chainState + '」；食伤落' + (J(shiPlaces) || '无') + '，财星落' + (J(caiPlaces) || '无') + '。（实现口径）');
  meta.push({ module: '看财', rule: '财富深解析·生财链', source: DEEP_SRC, basis: bChain, rings: chainRings });
  deep.chain = { state: chainState, txt: chainState };

  // ---------- 深3. 官印护财 / 官杀耗财 ----------
  var guardF = [], drainF = [];
  if (guanN > 0 && bijieN > 0) guardF.push('官星落' + J(guanPlaces) + '在盘、比劫落' + J(bijiePlaces) + '，官压着比劫，夺财的手被官管住');
  if (guanN > 0 && yinN > 0) guardF.push('官星落' + J(guanPlaces) + '、印星落' + J(yinPlaces) + '，官生印、印生身，护财又护身');
  if (yinN > 0 && caiN > 0 && guanN === 0) guardF.push('印星落' + J(yinPlaces) + '生身，身稳了，才担得住财星落' + J(caiPlaces) + '的财');
  if ((dsIsDuo(counts['正官']) || dsIsDuo(counts['偏官'])) && (fv.ji['正官'] || fv.ji['偏官'])) {
    drainF.push('官杀落' + J(guanPlaces) + '多现又归忌神，财去生杀、杀回头克身，钱花在扛压上');
  }
  if (caiIsJi) drainF.push('财星本身归忌神，财一多身先受累，越追大钱越耗');
  if (dsIsDuo(counts['比肩']) || dsIsDuo(counts['劫财'])) drainF.push('比劫落' + J(bijiePlaces) + '多现，分财的手一直在盘里');
  var guardState, guardTail;
  if (guardF.length && !drainF.length) { guardState = '护为主'; guardTail = '结论：你的财有护，挣钱之外不用分太多心防漏。'; }
  else if (drainF.length && !guardF.length) { guardState = '耗为主'; guardTail = '结论：你的财没护还有耗，挣钱之前先堵漏，堵法看漏财口子那一条。'; }
  else if (guardF.length && drainF.length) { guardState = '两面并见'; guardTail = '结论：护和耗都在盘里，哪边赢看运年——帮身帮官的运护占上风，比劫官杀的运耗占上风。'; }
  else { guardState = '两面不显'; guardTail = '结论：护耗都不显，你的财不靠护、也不被大耗，成败全在得财和运配两条上。'; }
  var gTxt = guardF.length ? guardF.join('；') : '官制比劫、官印相生、印星护身三样逐项查过，一样没占';
  var dTxt = drainF.length ? drainF.join('；') : '官杀耗财、财星为忌、比劫分财三样逐项查过，一样没占';
  plain.push('护财耗财给你钉死：定在「' + guardState + '」。护的一面：' + gTxt + '。耗的一面：' + dTxt + '。' + guardTail);
  var bGuard = '因为护财看三样：官星 ' + guanN + ' 处、印星 ' + yinN + ' 处、比劫 ' + bijieN + ' 处，各自落点和喜忌逐项对过——护的一面占上的是' +
    (guardF.length ? guardF.map(function (f) { return f.split('，')[0]; }).join('、') : '一样没占') +
    '；耗财看三样：官杀多现为忌、财星为忌、比劫多现，占上的是' +
    (drainF.length ? drainF.map(function (f) { return f.split('，')[0]; }).join('、') : '一样没占') +
    '，两边对下来，所以护财耗财定在「' + guardState + '」';
  basis.push(bGuard);
  tech.push('财富深解析·护财耗财：状态「' + guardState + '」；护：' + (guardF.join('；') || '无') + '；耗：' + (drainF.join('；') || '无') + '。（实现口径）');
  meta.push({ module: '看财', rule: '财富深解析·护财耗财', source: DEEP_SRC, basis: bGuard, rings: (guardF.length || drainF.length) ? 3 : 2 });
  deep.guard = { state: guardState };

  // ---------- 深4. 财库开合（守财方式） ----------
  var dmWx = GAN_WUXING[GAN.indexOf(dm)];
  var caiWx = KE[dmWx];
  var ku = CAI_KU[caiWx];
  var kuCols = COLS.filter(function (c) { return pillars[c][1] === ku; });
  var kuGansIn = kuCols.length ? caiGans.filter(function (g) { return dsZhiHasGan(ku, g); }) : [];
  var kuHasCai = kuGansIn.length > 0;
  var chongF = COLS.filter(function (c) { return pillars[c][1] !== ku && dsChongPair(pillars[c][1], ku); })
    .map(function (c) { return POS_CN[c] + pillars[c][1] + '冲' + ku; });
  var heF = COLS.filter(function (c) { return pillars[c][1] !== ku && dsLiuhePair(pillars[c][1], ku); })
    .map(function (c) { return POS_CN[c] + pillars[c][1] + '合' + ku; });
  var xingF = COLS.filter(function (c) { return pillars[c][1] !== ku && dsDamageBetween(ku, pillars[c][1]).indexOf('刑') >= 0; })
    .map(function (c) { return POS_CN[c] + pillars[c][1] + '与' + ku + '成刑'; });
  var rngK = stepsRange(dayunSteps), ky0 = rngK[0], ky1 = rngK[1];
  var kuYears = [];
  if (dayunSteps.length) for (var yy = ky0; yy <= ky1; yy++) if (dsChongPair(yearGanzhi(yy)[1], ku)) kuYears.push(yy);
  var kuSteps = dayunSteps.filter(function (s) { return dsChongPair(s.pillar[1], ku); });
  var kuPosTxt = kuCols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、');
  var kuCaiTxt = kuHasCai ? ('库里正藏着财星' + J(kuGansIn)) : '库里不藏财星，是个空库，守的是外来的钱';
  var kuYearsTxt = kuYears.slice(0, 3).map(function (y) { return y + '年（' + yearGanzhi(y) + '年）'; }).join('、');
  var kuState;
  if (!kuCols.length) {
    kuState = '不现';
    plain.push('守财方式给你钉死：你没有财库。财库按日主算：你' + dm + '日主，财是' + caiWx + '，' + caiWx + '的墓库在' + ku + '——你四柱' + COLS.map(function (c) { return pillars[c]; }).join(' ') + '里一个' + ku + '都没有。你坐下是' + pillars.day[1] + '，财星落在' + (J(caiPlaces) || '一位不现') + '，跟这个库都不挨着。你身定档' + band + '，钱在你手里是活钱，进出都快。守财不靠库，靠规矩：到手的钱先分账留底，剩下的才许花。');
  } else if (chongF.length) {
    kuState = '冲开';
    plain.push('守财方式给你钉死：你的财库开着口。财库' + ku + '落在' + kuPosTxt + '，' + kuCaiTxt + '。原局里' + J(chongF) + '，库门先天就是开的——钱存不住整，大进大出是常态。冲库的年份单子上还有' + (kuYearsTxt || '无') + '。守财的路子：钱分开放，大额进出避开冲库的年份和运。');
  } else if (kuSteps.length || kuYears.length) {
    kuState = '运年冲开';
    var win = [];
    if (kuSteps.length) win.push('大运先到的是' + kuSteps[0].pillar + '运（' + kuSteps[0].start_year + '年起）');
    if (kuYears.length) win.push('流年先到的是' + kuYearsTxt.split('、')[0]);
    plain.push('守财方式给你钉死：你' + dm + '日主、身定档' + band + '，你的财库原局是合着的，靠运年冲开。财库' + ku + '落在' + kuPosTxt + '，' + kuCaiTxt + '，财星总共落在' + (J(caiPlaces) || '一位不现') + '，原局不冲不合。冲库的窗口' + win.join('、') + '——那步运、那些年是钱出库的时候：置产、投入都行，借出去就是漏。');
  } else if (heF.length) {
    kuState = '合闭';
    plain.push('守财方式给你钉死：你的财库是闭库。财库' + ku + '落在' + kuPosTxt + '，' + kuCaiTxt + '，被' + J(heF) + '合住——钱进得去、出不来，守是守得住，毛病在太死。开库的钥匙是冲：' + (kuYearsTxt || '无') + '这类冲库的年份，钱才放得出来，该动的时候要舍得动。');
  } else if (xingF.length) {
    kuState = '刑动';
    plain.push('守财方式给你钉死：你的财库被刑动着。财库' + ku + '落在' + kuPosTxt + '，' + kuCaiTxt + '，' + J(xingF) + '——库不稳，钱在里面翻腾：存得下，时不时被家里的事、身体的事掏一笔。守财的路子：库里留一笔谁都不许动的底，刑动的年份提前备好现金。');
  } else {
    kuState = '静守';
    plain.push('守财方式给你钉死：你的财库是静库。财库' + ku + '落在' + kuPosTxt + '，' + kuCaiTxt + '，不冲、不合、不刑——钱存得住，也闷得住。守财你天生占便宜，差的是让库里的钱动起来：逢冲库的年份（' + (kuYearsTxt || '无') + '）是把钱放出去生息的窗口。');
  }
  var bKu = '因为财库按日主五行定：' + dm + '属' + dmWx + '，我克的' + caiWx + '是财，' + caiWx + '的墓库是' + ku + '；逐柱对过，库落在' + (kuPosTxt || '四柱不现') +
    '；藏财查过：' + (kuCols.length ? kuCaiTxt : '库不现，无从藏财') +
    '；冲合刑查过：冲（' + (J(chongF) || '无') + '）、合（' + (J(heF) || '无') + '）、刑（' + (J(xingF) || '无') + '）；运年冲库查过：' +
    (dayunSteps.length ? ('大运' + (kuSteps.map(function (s) { return s.pillar + '运'; }).join('、') || '无') + '、流年' + (kuYearsTxt || '无')) : '未带大运数据未验') +
    '，所以守财照「' + kuState + '」下';
  basis.push(bKu);
  tech.push('财富深解析·财库开合：财库' + ku + '，状态「' + kuState + '」；落点' + (kuPosTxt || '不现') + '；藏财：' + (kuHasCai ? '有' : '无') + '；冲' + (J(chongF) || '无') + '、合' + (J(heF) || '无') + '、刑' + (J(xingF) || '无') + '。（实现口径）');
  meta.push({ module: '看财', rule: '财富深解析·财库开合', source: DEEP_SRC, basis: bKu, rings: kuCols.length ? 3 : 2 });
  deep.ku = { zhi: ku, state: kuState, has_cai: kuHasCai, txt: kuState === '不现' ? ('财库不现（' + ku + '）') : (ku + '库·' + kuState) };

  // ---------- 深5. 用神得力 ----------
  var xiScore = 0, jiScore = 0;
  TEN_GODS.forEach(function (g) { if (fv.xi[g]) xiScore += scores[g]; else jiScore += scores[g]; });
  var topXi = null;
  TEN_GODS.forEach(function (g) { if (fv.xi[g] && (topXi === null || scores[g] > scores[topXi])) topXi = g; });
  var yongState, yongTail;
  if (xiScore >= jiScore * 1.2) { yongState = '得力'; yongTail = '喜神压着忌神，盘里的好牌有人打，财路走得顺。'; }
  else if (jiScore >= xiScore * 1.2) { yongState = '不得力'; yongTail = '忌神压着喜神，好牌没人打——你的财要靠运年把喜神送上位才发得出来，运配那一条就是你的发力表。'; }
  else { yongState = '平'; yongTail = '两边接近，谁赢看运：走喜神的运就发力，走忌神的运就收着。'; }
  var caiXi = !!fv.xi['正财'];
  var topXiPlaces = J(counts[topXi].places) || '不现';
  plain.push('用神得力给你钉死：定在「' + yongState + '」。帮你的喜神账上 ' + fmt1(xiScore) + ' 分，压你的忌神 ' + fmt1(jiScore) + ' 分。最得力的一位是' + topXi + '，落在' + topXiPlaces + '。财星在你盘里归' + (caiXi ? '喜' : '忌') + '神。' + yongTail);
  var bYong = '因为用神得力就看喜忌两边的账：喜神（' + TEN_GODS.filter(function (g) { return fv.xi[g]; }).join('、') + '）合计 ' + fmt1(xiScore) + ' 分、忌神合计 ' + fmt1(jiScore) + ' 分，喜神里分量最重的是' + topXi + '（' + fmt1(scores[topXi]) + ' 分，落' + topXiPlaces + '），财星归' + (caiXi ? '喜' : '忌') + '神，两边对下来，所以用神得力定在「' + yongState + '」';
  basis.push(bYong);
  tech.push('财富深解析·用神得力：状态「' + yongState + '」；喜神合计 ' + fmt1(xiScore) + ' 分、忌神合计 ' + fmt1(jiScore) + ' 分，最重喜神' + topXi + '。（实现口径）');
  meta.push({ module: '看财', rule: '财富深解析·用神得力', source: DEEP_SRC, basis: bYong, rings: 2 });
  deep.yong = { state: yongState };

  // ---------- 深6. 财星与日主合冲 ----------
  var partner = HE_PAIR[dm];
  var partnerSs = shishen(dm, partner);
  var stemsWo = ['year', 'month', 'hour'].map(function (c) { return pillars[c][0]; });
  var stemsAll = COLS.map(function (c) { return pillars[c][0]; });
  var hcFacts = [];
  if (partnerSs === '正财' || partnerSs === '偏财') {
    if (stemsWo.indexOf(partner) >= 0) {
      var partnerCols = ['year', 'month', 'hour'].filter(function (c) { return pillars[c][0] === partner; }).map(function (c) { return POS_CN[c]; });
      var contenders = ['year', 'month', 'hour'].filter(function (c) { return pillars[c][0] === dm; }).map(function (c) { return POS_CN[c]; });
      if (contenders.length) {
        hcFacts.push('日主' + dm + '合财星' + partner + '，在' + J(partnerCols) + '合到了，但' + J(contenders) + '另有' + dm + '同合这个' + partner + '——合到的财有人争，留住要靠坐下和运年');
      } else {
        hcFacts.push('日主' + dm + '合财星' + partner + '，在' + J(partnerCols) + '实实在在合到了——财跟你有贴身的缘分，拿财不用绕路');
      }
    } else {
      hcFacts.push('日主' + dm + '合的对象是财星' + partner + '，但' + partner + '在天干里不现形——有合财的意向，没有合财的实象，财要靠根、靠运年拿到手');
    }
  }
  caiGans.forEach(function (cg) {
    var hp = HE_PAIR[cg];
    if (stemsWo.indexOf(cg) >= 0 && hp !== dm && stemsAll.indexOf(hp) >= 0) {
      var cgCols = ['year', 'month', 'hour'].filter(function (c) { return pillars[c][0] === cg; }).map(function (c) { return POS_CN[c]; });
      hcFacts.push('财星' + cg + '透在' + J(cgCols) + '，被' + hp + '合走——钱到了台面上，先被别人截一道');
    }
  });
  caiGans.forEach(function (cg) {
    CHONG_GAN.forEach(function (pr) {
      if (cg === pr[0] || cg === pr[1]) {
        var other = cg === pr[0] ? pr[1] : pr[0];
        if (stemsWo.indexOf(cg) >= 0 && stemsWo.indexOf(other) >= 0) {
          hcFacts.push('财星' + cg + '透干，跟天干里的' + other + '成相冲——财在明面上被冲，聚不住');
        }
      }
    });
  });
  var rootChongSet = {};
  COLS.forEach(function (c) {
    if (caiZhis.indexOf(pillars[c][1]) < 0) return;
    COLS.forEach(function (c2) {
      if (c2 !== c && pillars[c2][1] !== pillars[c][1] && dsChongPair(pillars[c][1], pillars[c2][1])) {
        rootChongSet[POS_CN[c] + pillars[c][1] + '被' + POS_CN[c2] + pillars[c2][1] + '冲'] = 1;
      }
    });
  });
  var rootChong = Object.keys(rootChongSet).sort();
  if (rootChong.length) hcFacts.push('财星的根被冲：' + rootChong.join('；') + '——存量财的根基被摇');
  var bHc;
  if (!hcFacts.length) {
    plain.push('财星跟你的关系给你钉死：不合不冲。日主' + dm + '合的对象是' + partner + '（' + partnerSs + '），不是财星，合财这条路你不走；财星干' + J(caiGans) + '不透冲、根落' + (J(caiZhis) || '无根') + '不逢冲。财跟你保持距离，来去走正道——该挣的挣，偏门的钱沾不上，你也别惦记。');
    bHc = '因为财星与日主的关系就看合冲两样：日主' + dm + '的合对象是' + partner + '（' + partnerSs + '），不是财星，合财不成立；财星' + J(caiGans) + '逐个对过，没有被合走、没有透干逢冲；财星的根落' + (J(caiZhis) || '无') + '，跟四柱地支逐个对过没有冲，所以这一条定在「不合不冲」';
  } else {
    plain.push('财星跟你的关系给你钉死：' + hcFacts.join('；') + '。合冲都摆在明面上，拿财、守财的动作照这个来。');
    bHc = '因为财星与日主的关系逐项对过：合——日主合' + partner + '（' + partnerSs + '）' + (stemsWo.indexOf(partner) >= 0 ? '且合到' : '未合到') +
      '；被合走——' + (hcFacts.some(function (f) { return f.indexOf('合走') >= 0; }) ? '有' : '无') +
      '；干冲——' + (hcFacts.some(function (f) { return f.indexOf('相冲') >= 0; }) ? '有' : '无') +
      '；根冲——' + (rootChong.length ? '有' : '无') + '，占上的就是上面这些，所以财星合冲照这个下';
  }
  basis.push(bHc);
  tech.push('财富深解析·财星合冲：' + (hcFacts.length ? hcFacts.join('；') : '不合不冲') + '。（实现口径）');
  meta.push({ module: '看财', rule: '财富深解析·财星合冲', source: DEEP_SRC, basis: bHc, rings: hcFacts.length >= 2 ? 3 : 2 });
  deep.hechong = { facts: hcFacts.length };

  // ---------- 深7. 运配深读（大运帮财 / 漏财） ----------
  if (!dayunSteps.length) {
    uncovered.push('运配');
    meta.push({ module: '看财', rule: '财富深解析·运配深读', source: DEEP_SRC, basis: '本盘未带大运数据，运配无从判，标未覆盖', rings: 0, weak: true, uncovered: true });
    tech.push('财富深解析·运配深读：未带大运数据，本项未覆盖。（实现口径）');
    plain.push('运配这一项先空着：这一盘没带大运数据，哪步运帮财、哪步运漏财，无从对起。等大运数据补上再判，一个字不编。');
    basis.push('因为这一盘没有大运步数据，运配的帮漏没有盘面可对，所以这一项标未覆盖，不下断');
    deep.yun = null;
  } else {
    var marks = ctx.marks;
    var helpS = [], leakS = [], bothS = [];
    dayunSteps.forEach(function (s, i) {
      var m = marks[i], tags = m.tags;
      var isHelp = tags.indexOf('财运高点') >= 0 || tags.indexOf('补身蓄力') >= 0;
      var isLeak = tags.indexOf('财来压身') >= 0 || tags.indexOf('防比劫分财') >= 0;
      var extra = '';
      if (fv.strong && caiN > 0 && !isHelp && (['食神', '伤官'].indexOf(m.stem_god) >= 0 || ['食神', '伤官'].indexOf(m.branch_god) >= 0)) { isHelp = true; extra = '食伤生财步'; }
      if (!fv.strong && !isLeak && (['正官', '偏官'].indexOf(m.stem_god) >= 0 || ['正官', '偏官'].indexOf(m.branch_god) >= 0)) { isLeak = true; extra = '官杀克身步'; }
      var entry = [s, m, extra];
      if (isHelp && isLeak) bothS.push(entry);
      else if (isHelp) helpS.push(entry);
      else if (isLeak) leakS.push(entry);
    });
    var fmtSteps = function (entries) {
      return entries.map(function (e) {
        return e[0].pillar + '运（' + e[0].start_year + '–' + (e[0].start_year + 9) + '年，' + e[1].tags.concat(e[2] ? [e[2]] : []).join('、') + '）';
      }).join('、');
    };
    if (helpS.length || leakS.length || bothS.length) {
      var bothTxt = bothS.length ? ('两面都占的运：' + fmtSteps(bothS) + '——这步运进账和出账都大，净剩多少看当年的账。') : '';
      plain.push('运配给你钉死：大运逐个对过——帮财的运：' + (fmtSteps(helpS) || '一步没占') + '。漏财的运：' + (fmtSteps(leakS) || '一步没占') + '。' + bothTxt + '帮财的运里使劲，漏财的运里收手，节奏照这个走。');
    } else {
      plain.push('运配给你钉死：十步大运逐个对过，没有一步带上财运标记——帮财的步、漏财的步都没单独占上。你的财不靠运推，靠原局的底子磨：哪步运都照常过，不用挑年份发力。');
    }
    var bYun = '因为运配逐运对标记：' + dayunSteps.map(function (s, i) {
      return s.pillar + '运天干' + marks[i].stem_god + '、地支本气' + marks[i].branch_god + '、标记' + (marks[i].tags.join('、') || '无');
    }).join('；') + '，帮财的步是' + (helpS.map(function (e) { return e[0].pillar + '运'; }).join('、') || '无') +
      '，漏财的步是' + (leakS.map(function (e) { return e[0].pillar + '运'; }).join('、') || '无') +
      '，两面都占的是' + (bothS.map(function (e) { return e[0].pillar + '运'; }).join('、') || '无') + '，所以运配照这个节奏下';
    basis.push(bYun);
    tech.push('财富深解析·运配深读：帮财步' + (helpS.map(function (e) { return e[0].pillar; }).join('、') || '无') + '；漏财步' + (leakS.map(function (e) { return e[0].pillar; }).join('、') || '无') + '；两面步' + (bothS.map(function (e) { return e[0].pillar; }).join('、') || '无') + '。（实现口径）');
    meta.push({ module: '看财', rule: '财富深解析·运配深读', source: DEEP_SRC, basis: bYun, rings: 3 });
    deep.yun = { help: helpS.map(function (e) { return e[0].pillar; }), leak: leakS.map(function (e) { return e[0].pillar; }), both: bothS.map(function (e) { return e[0].pillar; }) };
  }

  // ---------- 深8. 漏财口子 ----------
  var leaks = [];
  if (dsIsDuo(counts['比肩']) || dsIsDuo(counts['劫财'])) {
    leaks.push('头号口子是比劫：比劫落' + J(bijiePlaces) + '多现——合伙不分账、借钱不写条、人情往来不设限，这三件事在你这儿都是往外漏的');
  } else if (bijieN > 0) {
    leaks.push('比劫落' + J(bijiePlaces) + '，不成多现——小口子：小额借出、顺手帮衬，漏得慢，架不住次数多');
  }
  if (hurt.length) leaks.push('财根受伤是一个口子：' + hurt.join('；') + '——根一动，存量就跟着晃');
  if (caiIsJi) leaks.push('财星为忌是一个口子：钱越大身越累，漏在贪大单、重投入、替人兜底上');
  if ((dsIsDuo(counts['正官']) || dsIsDuo(counts['偏官'])) && (fv.ji['正官'] || fv.ji['偏官'])) {
    leaks.push('官杀耗财是一个口子：官杀落' + J(guanPlaces) + '多现又为忌，财去生杀——钱花在扛压、善后、替人担责上');
  }
  if (!fv.strong && (dsIsDuo(counts['食神']) || dsIsDuo(counts['伤官']))) {
    leaks.push('食伤泄身是一个口子：身弱食伤又多现（落' + J(shiPlaces) + '），接活超过身子能扛的量，钱没挣到先把人耗空');
  }
  if (kuState === '冲开') leaks.push('财库冲开是一个口子：库门开着，漏在存不住整——到手就分掉、花掉、借掉');
  var bLeak, leakRings;
  if (!leaks.length) {
    plain.push('漏财口子给你钉死：逐项查过，一个没开。比劫落' + (J(bijiePlaces) || '无') + '不成夺势；财星落' + (J(caiPlaces) || '无') + '，根无冲穿刑；官杀落' + (J(guanPlaces) || '无') + '不走耗财那一路；财库是' + kuState + '。盘里的漏口堵着，你的钱要漏，只会漏在盘外的人情上——规矩立住，就不漏。');
    bLeak = '因为漏财口子逐项查过：比劫 ' + bijieN + ' 处不成多现、财星的根跟四柱地支对过无冲穿刑、官杀 ' + guanN + ' 处不构成多现为忌、财星不归忌、财库状态是' + kuState + '，五路全堵，所以漏财口子定在「一个没开」';
    leakRings = 2;
  } else {
    plain.push('漏财口子给你钉死：你盘里开着 ' + leaks.length + ' 个口子。' + leaks.join('；') + '。堵口的顺序照大小排：先堵排第一的那个。');
    bLeak = '因为漏财口子逐路查过：比劫夺势、财根受伤、财星为忌、官杀耗财、食伤泄身、财库冲开六路，占上的是 ' + leaks.length + ' 路——' + leaks.map(function (l) { return l.split('：')[0]; }).join('；') + '，每一路的落点和量都摆在断语里，所以口子照这个单子下';
    leakRings = 3;
  }
  basis.push(bLeak);
  tech.push('财富深解析·漏财口子：' + (leaks.length ? leaks.join('；') : '逐项查过，一个没开') + '。（实现口径）');
  meta.push({ module: '看财', rule: '财富深解析·漏财口子', source: DEEP_SRC, basis: bLeak, rings: leakRings });
  deep.leak = { n: leaks.length };
  return { tech: tech, plain: plain, basis: basis, meta: meta, summary: deep, uncovered: uncovered };
}

var TIER = { year: 3, month: 3, day: 2, hour: 1 };
var TIER_ORDER = ['year', 'month', 'day', 'hour'];

// ---- 七档阶梯（2026-12-30 用户定版）：负债 → 工薪级 → 金领级 → 百万级财富
//      → 千万级财富 → 亿级 → 十亿级。与 Python _seven_tier_name 同口径。
var LV7_BASE = { 0: '工薪级', 1: '百万级财富', 2: '千万级财富', 3: '亿级' };

function sevenTierName(finalLv, gejuState, chainState, starScore, wsVerdict, yunOk, scores) {
  var name = LV7_BASE[finalLv], extra = [], gate = '';
  if (finalLv === 0) {
    gate = '量级落在最底一档，七档定「工薪级」——收入靠出卖时间换、财气薄';
  } else if (finalLv === 1) {
    if (chainState !== '通' && scores['正财'] >= scores['偏财']) {
      name = '金领级';
      extra.push('得财方式这一环：正财 ' + fmt1(scores['正财']) + ' 分不输偏财 ' + fmt1(scores['偏财']) + ' 分、生财链定在「' + chainState + '」不自通，钱是靠职位薪资、替人打工蓄出来的——量级虽到百万级财富，定档按金领级算');
      gate = '量级第二档，但正财 ' + fmt1(scores['正财']) + ' 分不输偏财 ' + fmt1(scores['偏财']) + ' 分、生财链「' + chainState + '」不自通，得财靠职位薪资，七档按打工蓄财的高阶定「金领级」';
    } else {
      gate = '量级第二档，得财有自己的路，七档定「百万级财富」';
    }
  } else if (finalLv === 2) {
    gate = '量级第三档，七档定「千万级财富」';
  } else {
    var gates = [['格局成', gejuState === '成'], ['财气满格', starScore >= 16], ['身强担得起', wsVerdict === '身强'], ['运配齐', yunOk === true]];
    var missing = gates.filter(function (g) { return !g[1]; }).map(function (g) { return g[0]; });
    if (!missing.length) {
      name = '十亿级';
      gate = '量级最高档，十亿级四样（格局成、财官合分满格、身强担得起、大运有补运步）全齐，七档定「十亿级」';
    } else {
      extra.push('十亿级这一环：四样里还差' + missing.join('、') + '，缺一不给，定档停在「亿级」');
      gate = '量级最高档，七档先定「亿级」；十亿级四样（格局成、财官合分满格、身强担得起、大运有补运步）还差' + missing.join('、') + '，缺一不给，不抬十亿级';
    }
  }
  return { name: name, extra: extra, gate: gate };
}

function moduleWealth(pillars, dayunSteps, gender) {
  gender = gender || 'M';
  var dm = pillars.day[0];
  var fv = dsFavor(pillars);
  var counts = dsGodCounts(pillars);
  var scores = fv.scores;
  var tech = [], plain = [], basis = [], meta = [];
  var zc = counts['正财'], pc = counts['偏财'];
  var zcN = zc.stem + zc.branch, pcN = pc.stem + pc.branch;
  var caiN = zcN + pcN;
  var forms = [];
  if (zcN) forms.push('正财');
  if (pcN) forms.push('偏财');
  var form, caseName = null, casePlain = null;
  if (!forms.length) {
    tech.push('财星形态：原局正财、偏财都不现，财星无根无透，看财先看大运补不补财。（第114张）');
    plain.push('先说财的路子：你原局里正财偏财都不露头。财这一块，原局是空的，全看大运往里送不送财。');
    basis.push('因为正财、偏财在年、月、时三位天干上一个不透，在年月日时四支的藏干里也一个不藏，原局压根没有财星落脚，所以财这一块先天是空的，只能等大运把财送进门');
    meta.push({ module: '看财', rule: '财星形态', source: '第114张', basis: '正偏财计数均为 0', rings: 1, weak: true });
    form = '无财星';
  } else {
    var dom = scores['正财'] >= scores['偏财'] ? '正财' : '偏财';
    if (zcN && pcN) {
      tech.push('财星形态：正财（透 ' + zc.stem + ' 藏 ' + zc.branch + '）、偏财（透 ' + pc.stem + ' 藏 ' + pc.branch + '）两现，以' + dom + '分量重。正偏财都现，一般层次不高。（第112、114张）');
      plain.push('先说财的路子：正财偏财你都占上了，以' + dom + '为主。两条财路都占着的象是这样：两边都想要，两边都抓不实。');
    } else if (dom === '正财') {
      tech.push('财星形态：正财当道（透 ' + zc.stem + ' 藏 ' + zc.branch + '）。正财为劳动型、稳定型、固定型、常规型、持续型收入，量小；开工厂的老板、上班族、开店的小老板居多。（第112、114张）');
      plain.push('先说财的路子：你走正财的路。劳动型、稳定型、常规型的收入，一分一分挣，量不大，胜在稳。这条路不适合赌博、股票、期货那类高风险的事。');
    } else {
      tech.push('财星形态：偏财当道（透 ' + pc.stem + ' 藏 ' + pc.branch + '）。偏财为爆炸型、短暂型、偏门型、突发性、不稳定型收入，量大；财星起伏大，花钱大手大脚。（第112、114张）');
      plain.push('先说财的路子：你走偏财的路。爆炸型、突发型的收入，来得猛，量也大。这一路的象是起伏大、花钱大手大脚，理财这一课躲不过去。');
    }
    basis.push('因为正财落在' + (zc.places.join('、') || '无') + '、偏财落在' + (pc.places.join('、') || '无') + '，两个财星在盘里都有落点，旺衰账上正财 ' + fmt1(scores['正财']) + ' 分、偏财 ' + fmt1(scores['偏财']) + ' 分，' + dom + '这一边重，所以你的财路定在' + dom + '上');
    meta.push({ module: '看财', rule: '财星形态', source: '第112、114张',
      basis: '正财透' + zc.stem + '藏' + zc.branch + '、偏财透' + pc.stem + '藏' + pc.branch + '，得分正财' + fmt1(scores['正财']) + '/偏财' + fmt1(scores['偏财']), rings: 1, weak: true });
    form = forms.length === 1 ? forms[0] : '正偏财两现';
  }
  if (!fv.strong && caiN >= 3) {
    caseName = '身弱财旺';
    casePlain = '情况对上「身弱财旺」。财在那儿摆着，你这身板担不动。课上断语钉死：身弱无以担大财，财星就是忌神——很难赚到钱，赚了也不稳定、留不住。';
  } else if (fv.strong && caiN >= 2 && fv.xi['正财']) {
    caseName = '身强财旺';
    casePlain = '情况对上「身强财旺」，就是课上说的身财两停。身够硬，财够旺，财星还是喜神。课上把话放这儿了：这种格，80% 都会有钱。';
  } else if (fv.strong && caiN <= 1) {
    caseName = '身强财弱';
    casePlain = '情况对上「身强财弱」。你一身劲，财星单薄。课上断语：比劫多而财太弱，不容易有钱，容易被骗、被借钱不还；就算有钱也辛苦，付出多回报少。';
  }
  var caiPlaces = zc.places.concat(pc.places).join('、') || '无';
  if (caseName) {
    tech.push('财富三情况：命中「' + caseName + '」（身' + (fv.strong ? '强' : '弱') + '，财星共现 ' + caiN + ' 处）。（第114张）');
    plain.push(casePlain);
    basis.push('因为你这盘旺衰定档' + fv.ws.verdict + '、身在' + (fv.strong ? '强' : '弱') + '的一边，财星又一共现了 ' + caiN + ' 处（落点：' + caiPlaces + '），身和财这两头的分量对下来，正好对上「' + caseName + '」这一格，所以担财的结论照这一格下');
    meta.push({ module: '看财', rule: '三情况·' + caseName, source: '第114张', basis: '旺衰' + (fv.strong ? '强向' : '弱向') + '，财星计数 ' + caiN, rings: 2 });
  } else {
    tech.push('财富三情况：身' + (fv.strong ? '强' : '弱') + '、财星共现 ' + caiN + ' 处，三种典型情况都不完全对上，按财根与得道往下看。（第114张）');
    plain.push('三种典型情况你都不完全对上：不是担不动的大财局，也不是身财两停的富格。往下看根和得道，那才是你的实数。');
    basis.push('因为你身在' + (fv.strong ? '强' : '弱') + '的一边、财星共现 ' + caiN + ' 处（落点：' + caiPlaces + '），跟身弱财旺、身强财旺、身强财弱三种典型情况逐个对下来都不完全合，所以这一格不硬套，往下看根和得道定实数');
    meta.push({ module: '看财', rule: '三情况未命中', source: '第114张', basis: '旺衰' + (fv.strong ? '强向' : '弱向') + '，财星计数 ' + caiN, rings: 1, weak: true });
  }
  var yinDuo = dsIsDuo(counts['正印']) || dsIsDuo(counts['偏印']);
  var yinHeavy = (scores['正印'] + scores['偏印']) >= 12.0;
  var yinJi = !!fv.ji['正印'] || !!fv.ji['偏印'];
  if (caiN > 0 && (yinDuo || yinHeavy) && yinJi) {
    tech.push('有钱特征②：印星重（正印 ' + fmt1(scores['正印']) + ' 分、偏印 ' + fmt1(scores['偏印']) + ' 分）且为忌，财星在盘——财去制忌印，财反为喜。（第112张）');
    plain.push('有钱的特征你还占一条：印太重，财去制它。印重的人想得多、动得少，你盘里有财星去压这股重印——想通了就动手挣钱，这是你破局的路。');
    var bYin = '因为印星在你盘里又重又归在忌神一边（正印 ' + fmt1(scores['正印']) + ' 分、偏印 ' + fmt1(scores['偏印']) + ' 分，落点' + counts['正印'].places.concat(counts['偏印'].places).join('、') + '），财星 ' + caiN + ' 处正好压得住这股重印，忌印被制住，财星反倒成了喜神，所以这条有钱的特征你占上了';
    basis.push(bYin);
    meta.push({ module: '看财', rule: '有钱特征·印重财制忌印', source: '第112张', basis: bYin, rings: 3 });
  }
  var starGods = ['正财', '偏财', '正官', '偏官'];
  var starGan = {};
  starGods.forEach(function (g) { starGan[g] = dsGanOfGod(dm, g); });
  var dedao = [];
  var partner = HE_PAIR[dm];
  var partnerSs = shishen(dm, partner);
  var stemsWoDay = ['year', 'month', 'hour'].map(function (c) { return pillars[c][0]; });
  if ((partnerSs === '正财' || partnerSs === '偏财') && stemsWoDay.indexOf(partner) >= 0) dedao.push('日干');
  var caiGans = [starGan['正财'], starGan['偏财']];
  var caiZhis = [];
  COLS.forEach(function (c) {
    var z = pillars[c][1];
    if (caiGans.some(function (g) { return dsZhiHasGan(z, g); }) && caiZhis.indexOf(z) < 0) caiZhis.push(z);
  });
  var dayZhi = pillars.day[1];
  if (caiGans.some(function (g) { return dsZhiHasGan(dayZhi, g); }) ||
      caiZhis.some(function (z) { return z !== dayZhi && dsHePairsZhi(dayZhi, z); })) dedao.push('坐下');
  var luRen = [LU[dm], REN[dm]];
  if (luRen.some(function (z) { return caiGans.some(function (g) { return dsZhiHasGan(z, g); }); }) ||
      luRen.some(function (z) { return caiZhis.some(function (cz) { return z !== cz && dsHePairsZhi(z, cz); }); })) dedao.push('禄刃');

  var rootHits = [];
  COLS.forEach(function (col) {
    var z = pillars[col][1];
    starGods.forEach(function (g) { if (dsZhiHasGan(z, starGan[g])) rootHits.push([col, g]); });
  });
  var topTier = null;
  for (var ti = 0; ti < TIER_ORDER.length; ti++) {
    var gs = rootHits.filter(function (rh) { return rh[0] === TIER_ORDER[ti]; }).map(function (rh) { return rh[1]; });
    if (gs.length) { topTier = [TIER_ORDER[ti], gs]; break; }
  }
  var caiIsJi = !!fv.ji['正财'];
  var marks0 = dayunWealthMarks(pillars, dayunSteps);
  var yunOk;
  if (!dayunSteps.length) yunOk = null;
  else if (fv.strong) yunOk = marks0.some(function (m) { return m.tags.indexOf('财运高点') >= 0; });
  else yunOk = marks0.some(function (m) { return m.tags.indexOf('补身蓄力') >= 0; });
  var LV_TXT = LV7_BASE;
  var LV_OF_COL = { year: 3, month: 3, day: 2, hour: 1 }; // 2026-12-31 对齐课件《君臣命理·财富门》根位量级表：时支根封顶百万级、坐下根封顶千万级、月令根与年支根封顶亿级
  var starScore = starGods.reduce(function (s, g) { return s + scores[g]; }, 0);
  var deling = Object.keys(starGan).map(function (k) { return starGan[k]; }).indexOf(pillars.month[0]) >= 0 ||
    Object.keys(starGan).some(function (k) { return dsZhiHasGan(pillars.month[1], starGan[k]); });
  var tier = null, tierCol = topTier ? topTier[0] : null, tierGate = '';
  var tierDefer = null, tierIdx = null, tierLv = null;
  var wealthTopFlag = false;
  if (topTier) {
    var tcol = topTier[0], tgs = topTier[1];
    var baseLv = LV_OF_COL[tcol];
    {
      // 2026-12-31 用户拍板改口径：财官为忌不再单信号砸到负债——
      // 一律先走四环定档，忌神只在结尾降一档；负债必须四样齐坏
      // （忌神＋身弱担不起＋四环本就落最底档＋财官合分不到 8 分）才判。
      var cap = 3, caps = [];
      var c1 = starScore < 5 ? 0 : (starScore < 10 ? 1 : (starScore < 16 ? 2 : 3));
      if (c1 < 3) { cap = Math.min(cap, c1); caps.push('透藏这一环：财官四星合分只有 ' + fmt1(starScore) + ' 分，财的力量本身就薄，撑不起大财'); }
      var wsVerdict = fv.ws.verdict;
      var c4 = wsVerdict === '身强' ? 3 : (wsVerdict === '中和' ? 2 : (dedao.length >= 2 ? 1 : 0));
      if (c4 < 3) { cap = Math.min(cap, c4); caps.push('担财这一环：旺衰定档' + fv.ws.band + '、身在' + (fv.strong ? '强' : '弱') + '的一边，钱多了先压身，担不到顶'); }
      if (dedao.length === 0) { cap = Math.min(cap, 1); caps.push('得道这一环：三条道一条没占，钱到手边也留不住'); }
      if (yunOk === false) { cap = Math.min(cap, 1); caps.push('运配这一环：大运里没有补运的步，财全靠原局硬撑'); }
      if (yunOk === null) { cap = Math.min(cap, 2); caps.push('运配这一环：本盘未带大运数据、未验，运这一层先空着'); }
      if (baseLv === 3 && caseName !== '身强财旺') { cap = Math.min(cap, 2); caps.push('格这一环：不是身强财旺格，最大的财格不开'); }
      var finalLv = Math.min(baseLv, cap);
      if (!deling && finalLv > 1) { finalLv -= 1; caps.push('得令这一环：财官不在月柱透干、也不在月柱落根，不得令，根基浅，大财要降一等看'); }
      tierDefer = { finalLv: finalLv, baseLv: baseLv, caps: caps, starScore: starScore, caiIsJi: caiIsJi,
        deling: deling, yunOk: yunOk, tcol: tcol, tgs: tgs, rootHits: rootHits, dedaoN: dedao.length, dedao: dedao.slice() };
      tierIdx = plain.length;
      tier = LV7_BASE[finalLv];
      tierLv = finalLv;
    }
  } else {
    tech.push('财官根：正偏财、正偏官四星在四支藏干中均无根，财官在盘里扎不下根。（第112、114张）');
    plain.push('钱这一块先看根：你' + dm + '日主、身定档' + fv.ws.band + '，财星看' + starGan['正财'] + starGan['偏财'] + '、官星看' + starGan['正官'] + starGan['偏官'] + '——这四个星在你四个地支里一个根都没有。无根的财就是浮财，来得快、走得也快，落袋难，收入主要靠出卖时间和工夫换，财气薄。等运年把根送进门，钱才留得住。');
    basis.push('因为正财' + starGan['正财'] + '、偏财' + starGan['偏财'] + '、正官' + starGan['正官'] + '、偏官' + starGan['偏官'] + '四个星干，在年月日时四支的藏干里逐个对过，一个都找不着落点，财官在盘里扎不下根——无根之财就是浮财，收入靠出卖时间、财气薄，所以你的钱先天留不住，要等运年送根');
    meta.push({ module: '看财', rule: '财官根定量级', source: '第112、114张', basis: '四星均无藏干根', rings: 1, weak: true });
    tier = '工薪级';
    tierLv = 0;
  }
  tech.push('三得道（禄刃、日干、坐下）：占 ' + dedao.length + ' 条' + (dedao.length ? '——' + dedao.join('、') : '，一条未占') + '。（第113、114、124张）');
  if (dedao.length === 0) plain.push('财要算你的，得被你得到。课上三条道——日干合到、坐下得到、禄刃得到——你一条都没占上。结论钉死：盘里的财摆在那儿，不是你的。');
  else if (dedao.length === 1) plain.push('财要算你的，得被你得到。三条道你只占上「' + dedao[0] + '」一条。抓到一条，抓得不全——钱到手还要防漏。');
  else if (dedao.length === 2) plain.push('财要算你的，得被你得到。三条道你占上 2 条（' + dedao.join('、') + '）。得道这一关，你占了大半。');
  else plain.push('财要算你的，得被你得到。三条道——日干、坐下、禄刃——你全占上了。得道这一关，满格。');
  basis.push('因为得道就看财星跟你贴不贴身：日干' + dm + '合的对象是' + partner + '（' + partnerSs + '），' + (stemsWoDay.indexOf(partner) >= 0 ? '天干里现了形，合得到' : '天干里没现形，合不到') + '；坐下' + dayZhi + (caiGans.some(function (g) { return dsZhiHasGan(dayZhi, g); }) ? '藏着财星' : '不藏财星') + '；你的禄' + LU[dm] + '、刃' + REN[dm] + '跟财星落点' + (caiZhis.join('、') || '无') + '对下来，' + (dedao.length ? '占上的道是' + dedao.join('、') : '三条道一条没对上') + '，所以得道的账这么结');
  meta.push({ module: '看财', rule: '三得道', source: '第113、114、124张', basis: '占 ' + (dedao.length ? dedao.join('、') : '无'), rings: 2 });
  var deepR = wealthDeep(pillars, dayunSteps, fv, counts, scores,
    { cai_n: caiN, cai_gans: caiGans, cai_zhis: caiZhis, cai_is_ji: caiIsJi, marks: marks0 });
  tech = tech.concat(deepR.tech); plain = plain.concat(deepR.plain);
  basis = basis.concat(deepR.basis); meta = meta.concat(deepR.meta);
  if (tierDefer) {
    var d7 = tierDefer;
    var shiScore = scores['食神'] + scores['伤官'];
    var caiScore = scores['正财'] + scores['偏财'];
    // 成格通道（2026-12-31 晚实证补漏，与 PY module_wealth 逐字同口径）：定档层原先
    // 完全不认格局——深解析自判「食伤生财格·成、破格因素无、生财链通、根位上限
    // 亿级、得道 2 条」的盘，仍被担财环封顶＋财为忌 −1 压到工薪级；做功保底通道
    // 也接不住它：卡在「食伤合分 ≥8 且 ≥财星合分」——财星坐月令＋坐下双高位带
    // 倍率时，食伤双透的平面分反被财星分量反超（实测食伤 7.0 分对财星 11.25 分）。
    // 按《十神做功与宾主》口径：生财类格局成格（state=成即破格因素为空）＋生财链
    // 通＝有效做功已经成立，不再回头用静态担财口径压量级。两处联动：①忌神 −1
    // 与负债判定对成格生财盘不触发——忌神口径是给静态担财盘的，成格盘里财是做功
    // 的果子，护财段自有官压比劫、官印护身的制衡；其他情形照旧，不动忌神总口径。
    // ②成格保底：定档下限按根位上限走——根位上限亿级且得道 ≥2 条保底千万级
    // （LV2），根位上限亿级得道不足保底百万级（LV1），根位上限千万级保底百万级
    // （LV1）；与四环、做功保底三路取高。食伤成势在成格情形下放宽为「透干 ≥2
    // 处，或合分 ≥8」，不许再被财星的月令/坐下倍率反超卡死。
    var gejuS = deepR.summary.geju;
    var chainS = deepR.summary.chain;
    var shiTou = counts['食神'].stem + counts['伤官'].stem;
    var geAlive = gejuS.name.indexOf('生财') >= 0 && gejuS.state === '成' && chainS.state === '通';
    var geFloor = 0;
    if (geAlive && (shiTou >= 2 || shiScore >= 8)) {
      if (d7.baseLv >= 3) geFloor = d7.dedaoN >= 2 ? 2 : 1;
      else if (d7.baseLv === 2) geFloor = 1;
    }
    // 忌神处理（2026-12-31 新口径）：四样齐坏（忌神＋身弱＋四环最底＋财官合分<8）才判负债，否则只降一档；成格生财盘不走忌神口径（见上成格通道）
    var jiDebt = !!(d7.caiIsJi && !fv.strong && d7.finalLv === 0 && d7.starScore < 8 && !geAlive);
    if (d7.caiIsJi && !jiDebt) {
      if (geAlive) {
        d7.caps = d7.caps.concat(['忌神这一环：生财格已成、生财链已通，财是做功生出来的果子，不按静态担财的忌神口径降档']);
      } else {
        if (d7.finalLv > 0) d7.finalLv -= 1;
        d7.caps = d7.caps.concat(['忌神这一环：财官在你盘里归忌神，钱来得费劲、留不住，先守后攻']);
      }
    }
    // 做功保底通道（2026-12-31 业务型盘专项审计，与 PY module_wealth 逐字同口径）：
    // 四环是静态担财口径，身弱/中和先被担财环封顶、再叠忌神降档，食伤生财做功盘被
    // 系统性压到工薪级。按《十神做功与宾主》课件口径单开做功通道与四环取高：生财链
    // 真通、食伤合分 ≥8 且不弱于财星合分、财官合分 ≥10、财有根且得道 ≥1 条才成立，
    // 保底 LV1；食伤 ≥12、财官 ≥16、得道 ≥2 保底 LV2；不得令 LV2 不开；根位照封。
    // （shiScore/caiScore 已在成格通道处算好）
    var caiRooted = d7.rootHits.some(function (rh) { return rh[1] === '正财' || rh[1] === '偏财'; });
    var gongFloor = 0;
    if (deepR.summary.chain.state === '通' && shiScore >= 8 && shiScore >= caiScore &&
        d7.starScore >= 10 && d7.dedaoN >= 1 && caiRooted) {
      gongFloor = 1;
      if (shiScore >= 12 && d7.starScore >= 16 && d7.dedaoN >= 2) gongFloor = 2;
      if (gongFloor === 2 && !d7.deling) gongFloor = 1;
      gongFloor = Math.min(gongFloor, d7.baseLv);
    }
    if (gongFloor > d7.finalLv) {
      d7.finalLv = gongFloor;
      d7.caps = d7.caps.concat(['做功这一环：食伤生财链通，食伤合分 ' + fmt1(shiScore) + ' 分、生得动财星合分 ' + fmt1(caiScore) + ' 分，财有根、得道占 ' + d7.dedaoN + ' 条——这盘的财是靠本事生出来的，不按身弱担财一刀切']);
    }
    if (geFloor > d7.finalLv) {
      d7.finalLv = geFloor;
      d7.caps = d7.caps.concat(['成格这一环：' + gejuS.name + '已成、破格因素一条没占，生财链又通，食伤' + (shiTou >= 2 ? '透干 ' + shiTou + ' 处成势' : '合分 ' + fmt1(shiScore) + ' 分成势') + '——格成的财不按静态担财压，根扎得深、得道占 ' + d7.dedaoN + ' 条，财是格里生出来的']);
    }
    if (jiDebt) {
      var caiPlacesTxt = zc.places.concat(pc.places).join('、') || '一位不现';
      tier = '负债';
      tierLv = -1;
      tierGate = '根位上限' + LV7_BASE[d7.baseLv] + '；财官合分' + fmt1(d7.starScore) + '；财官为忌，身弱担不起，四环落最底档，定负债';
      tech.splice(tierIdx, 0, '财官根：根落' + POS_CN[d7.tcol] + '（' + pillars[d7.tcol] + '），对应星' + d7.tgs.join('、') + '；财官为忌、身弱担不起、财官力量薄——欠债的险四样占全。（第112、114张）');
      plain.splice(tierIdx, 0, '钱这一块先说最重的一句：你有欠债的险。不是见忌神就下这个断——是你这盘几样坏事占全了：财官在你盘里是忌神，钱进门就变成压力；身又在弱的一边，担不起；四环逐环判下来，财官四星合分只有 ' + fmt1(d7.starScore) + ' 分，财星落点只有' + caiPlacesTxt + '。这种底子，钱一紧就容易靠借贷撑场面，窟窿越撑越大。最险的是破财年份单子上的那些年，这一章后面逐年摆着，到年提前把钱包看死。守法就一条：不借钱、不担保、不重仓，先守后攻，先把窟窿堵上再谈挣钱。');
      basis.splice(tierIdx, 0, '因为欠债这个断要四样齐坏才下：财官归忌神（正财' + starGan['正财'] + '在你盘里是忌）；旺衰定档' + fv.ws.band + '、身在弱的一边担不起财；四环逐环对下来财官的根基落到最底一层、财官四星合分 ' + fmt1(d7.starScore) + ' 分不到 8 分，力量薄。四样对齐了，才照欠债的险断');
      meta.splice(tierIdx, 0, { module: '看财', rule: '财官根定量级', source: '第112、114张', basis: '根落点 ' + pyReprPairs(d7.rootHits) + '；财官为忌，身弱担不起，四环落最底档、财官合分 ' + fmt1(d7.starScore) + '，定负债', rings: 4 });
    }
    var s7 = jiDebt ? { name: '负债', extra: [], gate: '三样齐坏定负债' } : sevenTierName(d7.finalLv, deepR.summary.geju.state, deepR.summary.chain.state,
      d7.starScore, fv.ws.verdict, d7.yunOk, scores);
    if (!jiDebt) {
      tier = s7.name;
      tierLv = d7.finalLv;
    }
    if (!jiDebt) {
    var reasons7 = d7.caps.slice();
    tierGate = '根位上限' + LV7_BASE[d7.baseLv] + '；财官合分' + fmt1(d7.starScore) + '；得令=' + (d7.deling ? 'True' : 'False') + '；封顶因素：' + (d7.caps.length ? d7.caps.join('；') : '无') + '；七档映射：' + s7.gate;
    // 财富呈现口径（2027-01-01 改版，用户亲定）：终身档位全撤，正文改断事体；
    // 唯一例外是顶配盘（内部档位到亿级/十亿级）：直讲财运很大、量级看到亿级。
    var tTech = '财官根：根落' + POS_CN[d7.tcol] + '（' + pillars[d7.tcol] + '），对应星' + d7.tgs.join('、') + '；四环逐环对——透藏、根气、得令、担财，短板在' + (reasons7.length ? reasons7.join('；') : '无，四环全过') + '。（第112、114张）';
    var tPlain;
    var formPhrase = caiIsJi ? '财官是忌神，钱来得费劲、留不住，先守后攻'
      : (form === '正财' ? '财走正财的路，靠工夫和本事一分分挣，胜在稳'
      : (form === '偏财' ? '财走偏财的路，来得猛、去得快，守得住才是真本事'
      : (form === '正偏财两现' ? '正偏财两条路都占，抓钱的口子多，漏钱的口子也多'
      : '原局财星不现，钱这一块全看大运流年往里送')));
    // 顶配门槛（2027-01-01 校对关补，与 PY module_wealth 同口径）：内部档位
    // 到亿级/十亿级，或结构四样齐（生财格成＋链通＋根位上限亿级＋得道 ≥2）。
    var topDisk = (tier === '亿级' || tier === '十亿级') ||
      (geAlive && d7.baseLv >= 3 && d7.dedaoN >= 2 && d7.starScore >= 16);
    wealthTopFlag = topDisk;
    var caiPlacesAll = zc.places.concat(pc.places).join('、') || '一位不现';
    if (topDisk) {
      tPlain = '钱这一块先把最大的实话给你：你这盘的财运是真大。不是捧你——格局、财气、根位、担财四样占全了才敢这么断：财官合分 ' + fmt1(d7.starScore) + ' 分满格，根落在' + POS_CN[d7.tcol] + '、坐的是' + d7.tgs.join('、') + '，扎的是最深的那一层根；得令，财官在月柱有透有根；担财，身强担得起；得道又占上' + d7.dedaoN + '条（' + (d7.dedao.length ? d7.dedao.join('、') : '一条未占') + '）。这种盘的财运，量级看到亿级——钱在你这儿不是小打小闹的进出，是成规模地来。往下看哪年是峰值年、钱靠什么事进来，后面逐年摆着。';
    } else if (reasons7.length) {
      tPlain = '担财的底给你交清：你的财根落在' + POS_CN[d7.tcol] + '、坐的是' + d7.tgs.join('、') + '，根先天能扎到深处——但四环逐环对下来，短板摆着：' + reasons7.join('；') + '。得道这一关占上' + d7.dedaoN + '条（' + (d7.dedao.length ? d7.dedao.join('、') : '一条未占') + '）。格局定在「' + deepR.summary.geju.name + '」、生财链定在「' + deepR.summary.chain.state + '」，财星落在' + caiPlacesAll + '。结论照实说：' + formPhrase + '。钱接得住多少，全看这几环的短板，进财的年份和量级后面逐年摆着，不在这儿给你贴标签。';
    } else {
      tPlain = '担财的底给你交清：四环逐环对过，没有一环短——透藏，财官合分 ' + fmt1(d7.starScore) + ' 分，力量够；根气，根落' + POS_CN[d7.tcol] + '、坐的是' + d7.tgs.join('、') + '，根扎得深；得令，财官在月柱有透有根；担财，身担得起。得道占上' + d7.dedaoN + '条（' + (d7.dedao.length ? d7.dedao.join('、') : '一条未占') + '）。格局定在「' + deepR.summary.geju.name + '」、生财链定在「' + deepR.summary.chain.state + '」，财星落在' + caiPlacesAll + '。结论照实说：' + formPhrase + '。你的钱是接得住的盘，往上走靠运年把峰值年送到。';
    }
    var tBasis = '因为担财四环逐环对过：透藏——财官四星合分 ' + fmt1(d7.starScore) + ' 分（正财 ' + fmt1(scores['正财']) + '、偏财 ' + fmt1(scores['偏财']) + '、正官 ' + fmt1(scores['正官']) + '、偏官 ' + fmt1(scores['偏官']) + '）；根气——最高的根落在' + POS_CN[d7.tcol] + '（' + pillars[d7.tcol] + '藏' + d7.tgs.join('、') + '），根扎在高位；得令——财官' + (d7.deling ? '有' : '没') + '在月柱透干落根；担财——旺衰定档' + fv.ws.band + '、得道 ' + d7.dedaoN + ' 条；运配——' + (d7.yunOk ? '大运里有补运的步' : (d7.yunOk === false ? '大运里没有补运的步' : '未带大运数据未验')) + '。四环对完，短板是' + (reasons7.length ? reasons7.join('；') : '无，四环没一环短') + '，所以担财照这个下';
    var tMeta = { module: '看财', rule: '财官根定量级', source: '第112、114张', basis: '根落点 ' + pyReprPairs(d7.rootHits) + '；' + tierGate, rings: 4 };
    tech.splice(tierIdx, 0, tTech); plain.splice(tierIdx, 0, tPlain);
    basis.splice(tierIdx, 0, tBasis); meta.splice(tierIdx, 0, tMeta);
    }
  }
  var rp = liunianWealth(pillars, dayunSteps, fv, counts);
  var rich = rp[0], poor = rp[1];
  var leak = liunianLeak(pillars, dayunSteps, fv, counts, rich, poor);
  var rng = stepsRange(dayunSteps), y0 = rng[0], y1 = rng[1];
  var tier7 = bandTier(tier);
  function stepOf(y) {
    for (var si = 0; si < dayunSteps.length; si++) {
      if (dayunSteps[si].start_year <= y && y <= dayunSteps[si].start_year + 9) return [dayunSteps[si], marks0[si]];
    }
    return [null, null];
  }
  function richStrength(y, rooted) {
    var s = 1 + (rooted ? 1 : 0);
    var mk = stepOf(y)[1];
    if (mk && mk.tags.indexOf('财运高点') >= 0) s += 1;
    return Math.min(3, s);
  }
  function strengthWord(s) { return s === 3 ? '三面叠满' : (s === 2 ? '两面叠上' : '单面引动'); }
  function richKind(y, gz, rooted) {
    var mk = stepOf(y)[1];
    var tags = mk ? mk.tags : [];
    var gy = gz[0], yz = gz[1];
    var benqiCai = ['正财', '偏财'].indexOf(dsBenqiShishen(dm, yz)) >= 0 || ['正财', '偏财'].indexOf(shishen(dm, gy)) >= 0;
    var topCang = E.CANGGAN[yz].slice(0, 2);
    var hiddenCai = !benqiCai && topCang.some(function (cg) { return ['正财', '偏财'].indexOf(shishen(dm, cg[0])) >= 0; });
    if (tags.indexOf('财运高点') >= 0 && rooted) return ['运里带财、财又在流年落了根，靠的是生意盘子放大、项目单子落袋', '大运标记财运高点，流年财星落根'];
    if (hiddenCai) return ['财藏在流年地支里、被食伤引动，靠的是本事和资源变现——手艺、点子、人脉兑现成钱', '流年支藏财逢食伤引动'];
    if (rooted) return ['财在流年落了根，靠的是手里攒下的项目和单子实打实落袋', '流年财星落根'];
    if (tags.indexOf('财运高点') >= 0) return ['运里带财推着走，靠的是生意扩张、盘子放大', '大运标记财运高点'];
    return ['财星透在流年明面上，靠的是一笔明面上的单子、外快进账', '流年财星透干'];
  }
  function peakSentence(y, gz, rooted, whenTxt) {
    var s = richStrength(y, rooted);
    var mg = yearMagnitude(tier7, s);
    var kind = richKind(y, gz, rooted)[0];
    if (mg[1] >= 2) return whenTxt + '是' + y + '年（' + gz + '年）——那一年的进账是' + mg[0] + '，' + kind + '。';
    return whenTxt + '是' + y + '年（' + gz + '年）——那一年的进账是小进小出的量，' + kind + '。';
  }
  // --- 求财方式定断（2027-01-01 新增，与 PY module_wealth 逐字同口径） ---
  var chainState = deepR.summary.chain.state;
  var wayPlain, wayWhy;
  if (chainState === '通') {
    wayPlain = '求财方式给你钉死：适合靠本事挣钱——技术、手艺、口才、点子变现，自己做生意、跑业务都对路；不适合死守一份固定工资熬年头，你的钱是生出来的，不是熬出来的。';
    wayWhy = '食伤生财链通，本事能直接变现';
  } else if (chainState === '泄身') {
    wayPlain = '求财方式给你钉死：适合靠本事挣钱，但只能细水长流——接得动多少接多少；不适合一上来就铺大摊子、自己全扛，身先垮，钱随后散。';
    wayWhy = '食伤生财链通但泄身，本事变现要限量';
  } else if (chainState === '被夺') {
    wayPlain = '求财方式给你钉死：适合靠本事挣钱，卡点在想太多、动太慢；不适合在合伙里当只出钱不出面的人，钱出了手就由不得你。';
    wayWhy = '生财链被偏印夺食，变现卡在动手与出资方式上';
  } else if (chainState === '无源') {
    wayPlain = '求财方式给你钉死：适合靠平台和单位挣钱——大机构、好平台、稳定职位的稳收是你的路；不适合自己白手起家硬创，源头活水不在你手里，创出来的多半是给别人做嫁衣。';
    wayWhy = '财星有果无源，钱靠势送不靠手生';
  } else if (chainState === '无果') {
    wayPlain = '求财方式给你钉死：适合先靠资历和平台稳收，本事攒着，等运年把财星送进门再变现；不适合现在就辞职下海赌变现，果子没到，赌的是本钱。';
    wayWhy = '食伤有源无果，变现窗口在运年';
  } else {
    wayPlain = '求财方式给你钉死：适合靠资历、靠平台、靠人托举挣钱，稳收是你的路；不适合靠手艺点子变现，盘里没这条链，硬走是白费劲。';
    wayWhy = '食伤财星双断，得财走印比托举';
  }
  if (form === '正财' && ['通', '泄身', '被夺'].indexOf(chainState) < 0) {
    wayPlain += '财又走正财的路：劳动型、稳定型的收入是正道，赌博、股票、期货那类高风险的事不适合你。';
  }
  tech.push('求财方式定断：生财链「' + chainState + '」、财星形态「' + form + '」。（实现口径）');
  plain.push(wayPlain);
  var bWay = '因为求财方式看生财链和财星形态两样：生财链定在「' + chainState + '」（' + wayWhy + '），财星形态是「' + form + '」，两样对下来，适合与不适合照这个下';
  basis.push(bWay);
  meta.push({ module: '看财', rule: '求财方式定断', source: '实现口径', basis: bWay, rings: 2 });
  // --- 破财形式定断（2027-01-01 新增） ---
  var rsAll = {};
  poor.forEach(function (pr) { pr[2].forEach(function (r) { rsAll[r] = (rsAll[r] || 0) + 1; }); });
  var formsArr = [
    ['合伙分账、借钱不还', (rsAll['比劫夺财'] || 0) * 2 + ((dsIsDuo(counts['比肩']) || dsIsDuo(counts['劫财'])) ? 2 : 0), '破财年里占的是比劫夺财这一路，比劫就是盘里别人伸手的位子'],
    ['投资被套、存量动荡', (rsAll['财星逢冲'] || 0) * 2, '破财年里占的是财星逢冲这一路，财的根被流年冲动，存量先晃'],
    ['贪大扩张、周转压身', (rsAll['财来压身'] || 0) * 2, '破财年里占的是财来压身这一路，钱压在担不动的身子上'],
    ['为人担保、替人兜底', caiIsJi ? 2 : 0, '财星归忌神，钱一多就变成替人扛的担子']
  ];
  var formsSorted = formsArr.slice().sort(function (a, b) { return b[1] - a[1]; });
  var topForm = formsSorted[0][0], topScore = formsSorted[0][1], topWhy = formsSorted[0][2];
  var restForms = formsSorted.slice(1).filter(function (f) { return f[1] > 0; }).map(function (f) { return f[0]; });
  tech.push('破财形式定断：' + (topScore > 0 ? '头号是「' + topForm + '」' : '无命门形式') + '。（实现口径：破财年原因计数＋漏财口子信号）');
  var bForm;
  if (topScore > 0) {
    plain.push('破财形式给你钉死：你最容易栽的是「' + topForm + '」。' + topWhy + '。这一路在你的破财年份单子里反复出现，钱出事就出在这上头。' + (restForms.length ? '排在后面的还有：' + restForms.map(function (f) { return '「' + f + '」'; }).join('、') + '。' : '') + '钱出门之前，先过这一关。');
    bForm = '因为破财形式按破财年的原因计数和漏财口子两边对：比劫夺财 ' + (rsAll['比劫夺财'] || 0) + ' 次、财星逢冲 ' + (rsAll['财星逢冲'] || 0) + ' 次、财来压身 ' + (rsAll['财来压身'] || 0) + ' 次，比劫多现' + ((dsIsDuo(counts['比肩']) || dsIsDuo(counts['劫财'])) ? '占上' : '不占') + '、财星为忌' + (caiIsJi ? '占上' : '不占') + '——加权对下来「' + topForm + '」占第一，所以破财形式照这个下';
  } else {
    plain.push('破财形式给你钉死：逐项查过，你没有哪一种破财形式是命门——流年破财年一个没扫出来，漏财口子也堵着。真要破，只会破在盘外的人情面子上，规矩立住就不破。');
    bForm = '因为破财形式四路逐项对过：比劫夺财、财星逢冲、财来压身在破财年里一次没占，比劫不成多现、财星不归忌，四路全空，所以没有命门形式可点';
  }
  basis.push(bForm);
  meta.push({ module: '看财', rule: '破财形式定断', source: '实现口径', basis: bForm, rings: topScore > 0 ? 3 : 2 });
  // --- 守财断语（2027-01-01 新增） ---
  var kuState2 = deepR.summary.ku.state;
  var guardTxt, guardWhy;
  if (caiIsJi && !fv.strong) {
    guardTxt = '守法钉死：不借钱、不担保、不重仓——先把窟窿堵上，再谈挣钱。';
    guardWhy = '财星为忌又身弱，钱进门先成压力';
  } else if (topScore > 0 && topForm === '合伙分账、借钱不还') {
    guardTxt = '守法钉死：钱过手先分账，合伙先写条，借钱先立据——亲兄弟，明算账。';
    guardWhy = '头号破财形式是合伙分账、借钱不还';
  } else if (kuState2 === '冲开') {
    guardTxt = '守法钉死：钱到手先落袋锁底，留一笔谁都不许动的底，其余的才许动。';
    guardWhy = '财库冲开，库门先天开着，存不住整';
  } else if (!fv.strong) {
    guardTxt = '守法钉死：不扩张、不担保、不重仓——机会再大，接不住的一律放过。';
    guardWhy = '身在弱的一边，担财先看接不接得住';
  } else {
    guardTxt = '守法钉死：到手的钱先留底再花，规矩立在钱前面。';
    guardWhy = '护财耗财两面不显，守靠规矩';
  }
  tech.push('守财断语：' + guardWhy + '（实现口径）');
  plain.push(guardTxt);
  var bGuard = '因为守法按本盘的头号漏点下：' + guardWhy + '；盘面事实摆着——财库是' + deepR.summary.ku.zhi + '、定在「' + kuState2 + '」，旺衰定档' + fv.ws.band + '，财星归' + (caiIsJi ? '忌' : '喜') + '神，破财形式头号是「' + (topScore > 0 ? topForm : '无命门') + '」，所以守财照这一句下';
  basis.push(bGuard);
  meta.push({ module: '看财', rule: '守财断语', source: '实现口径', basis: bGuard, rings: 2 });
  if (rich.length) {
    var lst = rich.slice(0, 10).map(function (r) { return r[0] + '年（' + r[1] + '年）'; }).join('、');
    var rooted = rich.filter(function (r) { return r[2]; }).map(function (r) { return r[0]; });
    var tail = rooted.length ? '其中' + rooted[0] + '年财星在流年落了根，是最实的一年。' : '';
    tech.push('流年发财年扫描（' + y0 + '–' + y1 + '年）：' + rich.map(function (r) { return r[0] + '年' + r[1] + (r[2] ? '·得地' : ''); }).join('、') + '。（实现口径：流年干或支本气为财星、或支藏财（中气以上）逢食伤引动，且身担得起）');
    var yFirst = rich[0][0], gzFirst = rich[0][1], rootedFirst = rich[0][2];
    var stepFirst = null, markFirst = null;
    for (var fi = 0; fi < dayunSteps.length; fi++) {
      if (dayunSteps[fi].start_year <= yFirst && yFirst <= dayunSteps[fi].start_year + 9) { stepFirst = dayunSteps[fi]; markFirst = marks0[fi]; break; }
    }
    var tagTxt = (markFirst && markFirst.tags.length) ? ('这步运的标记是' + markFirst.tags.join('、')) : '这步运没有单独的财运标记，靠流年自己发力';
    function caiFace(gz) {
      return E.CANGGAN[gz[1]].slice(0, 2).some(function (cg) { return ['正财', '偏财'].indexOf(shishen(dm, cg[0])) >= 0; }) ? 1 : 0;
    }
    var scored = rich.slice().sort(function (a, b) {
      var sa = richStrength(a[0], a[2]) + caiFace(a[1]);
      var sb = richStrength(b[0], b[2]) + caiFace(b[1]);
      return sb !== sa ? sb - sa : a[0] - b[0];
    });
    function peakScore(t) { return richStrength(t[0], t[2]) + caiFace(t[1]); }
    function peakTies(items) {
      if (!items.length) return [];
      var t0 = items[0];
      var s0 = richStrength(t0[0], t0[2]);
      var m0 = yearMagnitude(tier7, s0)[1];
      var sc0 = peakScore(t0);
      return items.filter(function (t) {
        var s = richStrength(t[0], t[2]);
        return peakScore(t) === sc0 && s === s0 && yearMagnitude(tier7, s)[1] === m0;
      });
    }
    function peakNames(items) {
      var ns = items.map(function (t) { return t[0] + '年（' + t[1] + '年）'; });
      if (ns.length === 2) return ns.join('和');
      return ns.slice(0, -1).join('、') + '和' + ns[ns.length - 1];
    }
    function peakBlock(items, whenTxt) {
      var ties = peakTies(items);
      if (ties.length === 1) {
        var t = ties[0];
        var s1 = richStrength(t[0], t[2]);
        return [peakSentence(t[0], t[1], t[2], whenTxt),
          t[0] + ' 年引动强度 ' + s1 + '、量级阶 ' + yearMagnitude(tier7, s1)[1] + '（' + richKind(t[0], t[1], t[2])[1] + '）'];
      }
      var shown = ties;
      var s0 = richStrength(shown[0][0], shown[0][2]);
      var mg = yearMagnitude(tier7, s0);
      var kindGroups = [];
      shown.forEach(function (t) {
        var k = richKind(t[0], t[1], t[2])[0];
        var g = null;
        for (var gi = 0; gi < kindGroups.length; gi++) if (kindGroups[gi][0] === k) { g = kindGroups[gi]; break; }
        if (g) g[1].push(t[0]); else kindGroups.push([k, [t[0]]]);
      });
      function kindPhrase(ys, k) {
        if (ys.length === 1) return ys[0] + '年这一笔，' + k;
        return ys.map(function (y) { return y + '年'; }).join('、') + '这几笔，' + k;
      }
      var kindTxt = kindGroups.length === 1 ? kindGroups[0][0] : kindGroups.map(function (g) { return kindPhrase(g[1], g[0]); }).join('；');
      var amt = mg[1] >= 2 ? ('进账量级都在' + mg[0]) : '进账都是小进小出的量';
      var txt = whenTxt + '是' + peakNames(shown) + '——这' + ties.length + '年同分并列、都是峰值年，' + amt + '。' + kindTxt + '。';
      var facts = shown.map(function (t) { return t[0] + ' 年'; }).join('、');
      var factSet = [], seenF = {};
      shown.forEach(function (t) { var f = richKind(t[0], t[1], t[2])[1]; if (!seenF[f]) { seenF[f] = 1; factSet.push(f); } });
      factSet.sort();
      var fact = facts + '并列峰值，引动强度 ' + s0 + '、量级阶 ' + mg[1] + '（' + factSet.join('；') + '）';
      return [txt, fact];
    }
    var nowYear = new Date().getFullYear();
    var birthYear = null;
    if (dayunSteps.length && dayunSteps[0].start_age != null) birthYear = dayunSteps[0].start_year - dayunSteps[0].start_age;
    var pastAll = scored.filter(function (t) { return t[0] < nowYear; });
    var pastL = pastAll.filter(function (t) { return birthYear === null || t[0] - birthYear >= 18; });
    if (!pastL.length) pastL = pastAll;
    var futureL = scored.filter(function (t) { return t[0] >= nowYear; });
    var peakTxt = '', peakFacts = [];
    if (pastL.length) {
      var pb = peakBlock(pastL, '过去赚过大钱的年份');
      peakTxt += pb[0];
      peakFacts.push('过去峰值年 ' + pb[1]);
    }
    if (futureL.length) {
      var fb = peakBlock(futureL, '往后能赚大钱的年份');
      peakTxt += fb[0];
      peakFacts.push('未来峰值年 ' + fb[1]);
    }
    plain.push('发财的年份给你钉死：' + lst + '。打头阵的是' + yFirst + '年（' + gzFirst + '年）：流年天干' + gzFirst[0] + '是你的' + shishen(dm, gzFirst[0]) + '，' + (rootedFirst ? '财星在流年地支里落了根，根气实' : '财星在流年地支里不落根，靠天干透出来发力') + '，正落在' + (stepFirst ? stepFirst.pillar : '起运前') + '运里，' + tagTxt + '。这些年财星到、身又担得起——你身定档' + fv.ws.band + '、财星落在' + caiPlaces + '，钱是往你兜里走的。' + tail + peakTxt + '年份提前摆明，到点把劲使足。');
    var bRich = '因为从' + y0 + '年逐年扫到' + y1 + '年，逐年看流年的干、支本气与支藏干（中气以上）是不是财星、藏财有没有被食伤引动，身担不担得起：你身在' + (fv.strong ? '强' : '弱') + '的一边，财星到、又担得起的年份一共扫出 ' + rich.length + ' 个，最靠前的就是上面点名的这些年，所以发财年照这个单子下；关键年份的量级按同一套峰值年口径推（内部量级底＋该年引动强度，过去回推、未来前推）：' + (peakFacts.length ? peakFacts.join('；') : '无峰值年可推');
    basis.push(bRich);
    meta.push({ module: '看财', rule: '发财年份（必出）', source: '实现口径（法门九大运口径下推流年）', basis: bRich, must_out: true, rings: 3 });
  } else {
    tech.push('流年发财年扫描（' + y0 + '–' + y1 + '年）：无一年同时占齐财星到与身担得起。（实现口径）');
    var helpIdx = -1;
    for (var hi2 = 0; hi2 < marks0.length; hi2++) {
      if (marks0[hi2].tags.indexOf('财运高点') >= 0 || marks0[hi2].tags.indexOf('补身蓄力') >= 0) { helpIdx = hi2; break; }
    }
    var botTxt = helpIdx >= 0 ? ('大运的底里，最近的帮手是' + marks0[helpIdx].pillar + '运（' + dayunSteps[helpIdx].start_year + '年起，标记' + marks0[helpIdx].tags.join('、') + '），照那个节奏走') : '大运十步里没有一步带财运标记，底就是原局这个底，照原局的节奏走';
    plain.push('发财的年份给你钉死：从' + y0 + '年逐年扫到' + y1 + '年，没有一年同时占齐「财星到、身担得起」这两条。原因摆明：你的财星落在' + caiPlaces + '，身定档' + fv.ws.band + '，财年单到的时候身先担不住。你的钱不靠流年硬撞，靠的是大运的底——' + botTxt + '。');
    var bRich2 = '因为从' + y0 + '年逐年扫到' + y1 + '年，财星到的年份不是身担不起、就是财星压根没到，两条占齐的年份是零个，所以发财年不硬点，改看大运的财运高点';
    basis.push(bRich2);
    meta.push({ module: '看财', rule: '发财年份（必出）', source: '实现口径（法门九大运口径下推流年）', basis: bRich2, must_out: true, rings: 3 });
  }
  if (poor.length) {
    var lstP = poor.slice(0, 10).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、');
    tech.push('流年破财年扫描（' + y0 + '–' + y1 + '年）：' + poor.map(function (r) { return r[0] + '年' + r[1] + '（' + r[2].join('、') + '）'; }).join('、') + '。（实现口径：比劫夺财/财星逢冲/财来压身）');
    function poorStrength(item) {
      var s = item[2].length;
      var mk = stepOf(item[0])[1];
      if (mk && (mk.tags.indexOf('防比劫分财') >= 0 || mk.tags.indexOf('财来压身') >= 0)) s += 1;
      return Math.min(3, s);
    }
    var worst = poor.slice().sort(function (a, b) {
      var d = poorStrength(b) - poorStrength(a);
      return d !== 0 ? d : a[0] - b[0];
    })[0];
    var sWorst = poorStrength(worst);
    var RS_KIND = { '比劫夺财': '栽在合伙分账、借钱不还上', '财星逢冲': '栽在投资被套、存量资产动荡上', '财来压身': '栽在贪大扩张、周转压身上' };
    var worstKind = worst[2].filter(function (r) { return RS_KIND[r]; }).map(function (r) { return RS_KIND[r]; }).join('、');
    var worstGrade = sWorst >= 3 ? '伤筋动骨的破财年' : (sWorst === 2 ? '破得不轻的破财年' : '破财年');
    plain.push('破财的年份给你钉死：' + lstP + '。这些年提前把钱包看住：不借钱、不担保、不冲动投资——破财年破的从来不是行情，是人情和冲动。最重的是' + worst[0] + '年（' + worst[1] + '年），' + worst[2].join('、') + '——这一年是' + worstGrade + '，' + worstKind + '。其余年份引动轻些，照这个轻重往下排。');
    var bPoor = '因为破财就三条路：流年带比劫来夺财、流年地支冲掉财星落脚的地支、身弱又逢财年压身上。从' + y0 + '年逐年扫到' + y1 + '年，这三条占上的年份一共 ' + poor.length + ' 个，所以破财年照这个单子下，跟发财年分开算；轻重按引动面数分：最重的 ' + worst[0] + ' 年占了 ' + worst[2].length + ' 条破财路、大运标记又同向叠上，强度 ' + sWorst + '，定在「' + worstGrade + '」';
    basis.push(bPoor);
    meta.push({ module: '看财', rule: '破财年份（必出）', source: '实现口径（法门九大运口径下推流年）', basis: bPoor, must_out: true, rings: 3 });
  } else {
    tech.push('流年破财年扫描（' + y0 + '–' + y1 + '年）：三种破财年均未扫出。（实现口径）');
    plain.push('破财的年份给你钉死：从' + y0 + '年逐年扫到' + y1 + '年，比劫夺财、财星逢冲、财来压身，三种破财年一种都没扫出来。流年这一层你的钱包是稳的，要防的是大运换挡那几年。');
    var bPoor2 = '因为从' + y0 + '年逐年扫到' + y1 + '年，比劫夺财、财星逢冲、财来压身三条逐年对过，占上的年份是零个，所以流年这一层没有破财年可点';
    basis.push(bPoor2);
    meta.push({ module: '看财', rule: '破财年份（必出）', source: '实现口径（法门九大运口径下推流年）', basis: bPoor2, must_out: true, rings: 3 });
  }
  if (leak.length) {
    var lstL = leak.slice(0, 10).map(function (r) { return r[0] + '年（' + r[1] + '年）'; }).join('、');
    tech.push('流年漏财年扫描（' + y0 + '–' + y1 + '年）：' + leak.map(function (r) { return r[0] + '年' + r[1]; }).join('、') + '。（实现口径：流年合财——干合财星/支合财位，钱被牵走的小口子）');
    var lkWorst = leak.slice().sort(function (a, b) {
      var d = b[2] - a[2];
      return d !== 0 ? d : a[0] - b[0];
    })[0];
    plain.push('漏财的年份给你点名：' + lstL + '。这些年不是大破财，是小口子漏：钱被合作、人情牵着走，借出去难回、垫出去难收。漏得最明显的是' + lkWorst[0] + '年（' + lkWorst[1] + '年）——小钱慢慢漏，比一次大破更磨人，这些年借钱、垫资、合伙分账先把规矩立在前头。');
    var bLeak = '因为漏财跟破财分开算：破财是冲、夺、压的重口子，漏财是流年天干合住财星、或流年地支合住财星落脚的地支，钱被牵走的小口子。从' + y0 + '年逐年扫到' + y1 + '年，合财的年份一共 ' + leak.length + ' 个（已在发财、破财名单里的不重复计）；最重的 ' + lkWorst[0] + ' 年合的面数最多、强度 ' + lkWorst[2] + '，所以漏得最明显';
    basis.push(bLeak);
    meta.push({ module: '看财', rule: '漏财年份', source: '实现口径（法门九大运口径下推流年）', basis: bLeak, rings: 3 });
  } else {
    tech.push('流年漏财年扫描（' + y0 + '–' + y1 + '年）：流年合财的年份未扫出。（实现口径）');
    plain.push('漏财的年份给你点名：从' + y0 + '年逐年扫到' + y1 + '年，流年合住财星、合住财位的小漏口子一个没扫出来。这一层不用另防，你的钱要么正经进、要么在破财年那种大口子上出，不走阴漏这条路。');
    var bLeak2 = '因为从' + y0 + '年逐年扫到' + y1 + '年，流年天干合财星、地支合财位的年份是零个，所以漏财年不单列，钱的出入只看发财年与破财年两个单子';
    basis.push(bLeak2);
    meta.push({ module: '看财', rule: '漏财年份', source: '实现口径（法门九大运口径下推流年）', basis: bLeak2, rings: 2 });
  }
  var mt = monthType(pillars), mtype = mt[0];
  if (mtype === '财月') {
    var ssSteps = dayunSteps.filter(function (s) {
      return ['食神', '伤官'].indexOf(shishen(dm, s.pillar[0])) >= 0 || ['食神', '伤官'].indexOf(dsBenqiShishen(dm, s.pillar[1])) >= 0;
    });
    if (ssSteps.length) {
      tech.push('法门四附带：生财月不走食伤——食伤大运为' + ssSteps.map(function (s) { return s.pillar + '（' + s.start_year + '–' + (s.start_year + 9) + '年）'; }).join('、') + '，属破财信号。（第77、78张）');
      plain.push('再补一条大运层的：你生在财月，课上钉死——生财月不走食伤，走食伤要破财。你盘里的食伤运是' + ssSteps.map(function (s) { return s.pillar + '运（' + s.start_year + '年起）'; }).join('、') + '，这步运里钱守得比挣得重要。');
      var bSs = '因为你月令是财月，财月的人最怕走食伤运泄财，你的大运里' + ssSteps.map(function (s) { return s.pillar + '（' + s.start_year + '年起）'; }).join('、') + '正是食伤当值的运，所以这步运单列出来当破财信号';
      basis.push(bSs);
      meta.push({ module: '看财', rule: '生财月走食伤运破财', source: '第77、78张', basis: bSs, rings: 2 });
    }
  }
  var gf = guanfei(pillars, dayunSteps, gender, fv, counts);
  tech = tech.concat(gf.tech); plain = plain.concat(gf.plain); basis = basis.concat(gf.basis); meta = meta.concat(gf.meta);
  var summary = { case: caseName, tier: tier, tier_col: tierCol, tier_lv: tierLv, cai_is_ji: caiIsJi, dedao: dedao, form: form, top_disk: wealthTopFlag,
    deep: deepR.summary, deep_uncovered: deepR.uncovered };
  return { tech: tech, plain: plain, basis: basis, meta: meta, summary: summary, form: form, tier: tier, dedao: dedao,
    rich_years: rich.map(function (r) { return r[0]; }), poor_years: poor.map(function (r) { return r[0]; }), guanfei: gf.hit };
}

function liunianWealth(pillars, dayunSteps, fv, counts) {
  var dm = pillars.day[0];
  var caiGans = dsSet([dsGanOfGod(dm, '正财'), dsGanOfGod(dm, '偏财')]);
  var caiZhis = COLS.map(function (c) { return pillars[c][1]; }).filter(function (z) {
    return E.CANGGAN[z].some(function (cg) { return caiGans[cg[0]]; });
  });
  var caiN = counts['正财'].stem + counts['正财'].branch + counts['偏财'].stem + counts['偏财'].branch;
  var strong = fv.strong;
  var rng = stepsRange(dayunSteps), y0 = rng[0], y1 = rng[1];
  var rich = [], poor = [];
  for (var y = y0; y <= y1; y++) {
    var gz = yearGanzhi(y);
    var gy = gz[0], yz = gz[1];
    var gGod = shishen(dm, gy);
    var zGod = dsBenqiShishen(dm, yz);
    var caiArrive = ['正财', '偏财'].indexOf(gGod) >= 0 || ['正财', '偏财'].indexOf(zGod) >= 0;
    // 藏干带财补漏（2026-12-31 晚实证，与 PY _liunian_wealth 逐字同口径）：旧口径
    // 只认流年干/支本气为财星，支藏干带财的年份整批漏掉——如己亥年，亥藏甲木
    // （中气）对庚金是偏财、本气壬水又是食神，食伤正好引动所藏之财，实证是大进
    // 财年却不在发财年名单里。补：流年支藏干本气/中气含财星、且当年有生财链引动
    // （流年干、支本气或支藏干本气/中气见食伤来生所藏之财）时，同样算财到，仍走
    // 身担得起的同一道门（担得起进发财单、担不起落财来压身，与明财年同规）。破财
    // 侧核查过无对称漏项：藏财未被食伤引动时，财不透明处，既不算财到、也不成财
    // 来压身；财星逢冲本就按支位判，不藏不漏。
    var topCang = E.CANGGAN[yz].slice(0, 2);
    var hiddenCai = topCang.some(function (cg) { return ['正财', '偏财'].indexOf(shishen(dm, cg[0])) >= 0; });
    var chainHit = ['食神', '伤官'].indexOf(gGod) >= 0 || ['食神', '伤官'].indexOf(zGod) >= 0 ||
      topCang.some(function (cg) { return ['食神', '伤官'].indexOf(shishen(dm, cg[0])) >= 0; });
    if (hiddenCai && chainHit) caiArrive = true;
    var support = ['正印', '偏印', '比肩', '劫财'].indexOf(gGod) >= 0 || ['正印', '偏印', '比肩', '劫财'].indexOf(zGod) >= 0;
    var bijieArrive = ['比肩', '劫财'].indexOf(gGod) >= 0 || ['比肩', '劫财'].indexOf(zGod) >= 0;
    if (caiArrive && (strong || support)) {
      rich.push([y, gz, E.CANGGAN[yz].some(function (cg) { return caiGans[cg[0]]; })]);
    }
    var reasons = [];
    if (bijieArrive && caiN > 0) reasons.push('比劫夺财');
    if (caiZhis.some(function (cz) { return dsChongPair(yz, cz); })) reasons.push('财星逢冲');
    if (caiArrive && !strong && !support) reasons.push('财来压身');
    if (reasons.length) poor.push([y, gz, reasons]);
  }
  return [rich, poor];
}

// 财富事件金额带宽（与 Python src/rules/money.py 同表同口径）：金额按本人
// 七档定带宽、按引动强度 1–3 分下/中/上三段；旧档名经别名归一。
var TIER_BANDS = {
  '负债': { '进账': ['几百到几千', '几千到一万', '一万到三万'], '破财': ['几千到一万', '一万到三万', '三万到八万'], '漏财': ['几百到几千', '几千到一万', '一万到两万'] },
  '工薪级': { '进账': ['三千到一万', '一万到三万', '三万到八万'], '破财': ['五千到两万', '两万到五万', '五万到十万'], '漏财': ['一千到五千', '五千到一万五', '一万五到三万'] },
  '金领级': { '进账': ['一万到五万', '五万到十五万', '十五万到四十万'], '破财': ['两万到八万', '八万到二十万', '二十万到五十万'], '漏财': ['五千到两万', '两万到五万', '五万到十万'] },
  '百万级财富': { '进账': ['五万到二十万', '二十万到六十万', '六十万到一百五十万'], '破财': ['五万到三十万', '三十万到八十万', '八十万到两百万'], '漏财': ['一万到五万', '五万到十五万', '十五万到四十万'] },
  '千万级财富': { '进账': ['三十万到一百万', '一百万到三百万', '三百万到一千万'], '破财': ['三十万到一百五十万', '一百五十万到五百万', '五百万到一千五百万'], '漏财': ['五万到二十万', '二十万到六十万', '六十万到一百五十万'] },
  '亿级': { '进账': ['三百万到一千万', '一千万到三千万', '三千万到一个亿'], '破财': ['两百万到一千万', '一千万到四千万', '四千万到一个亿'], '漏财': ['三十万到一百万', '一百万到三百万', '三百万到八百万'] },
  '十亿级': { '进账': ['两千万到八千万', '八千万到两亿', '两亿到五亿'], '破财': ['一千万到五千万', '五千万到两亿', '两亿到五亿'], '漏财': ['两百万到八百万', '八百万到两千万', '两千万到六千万'] }
};
var TIER_ALIAS = { '亿起步': '亿级', '千万到亿': '千万级财富', '百万到千万': '百万级财富', '几十万到百万': '工薪级', '无根': '工薪级' };
function bandTier(tier) {
  if (Object.prototype.hasOwnProperty.call(TIER_BANDS, tier)) return tier;
  return TIER_ALIAS[tier] || '工薪级';
}
function moneyBand(tier, kind, strength) {
  var s = Math.max(1, Math.min(3, parseInt(strength, 10) || 1));
  return TIER_BANDS[bandTier(tier)][kind][s - 1];
}

// 年份量级（2027-01-01 新口径，与 PY money.py year_magnitude 同表同口径）：
// 只给关键年份，不做终身标签。返回 [量级词, 阶数]。
var MAGNITUDE_LADDER = ['万量级', '十万量级', '百万量级', '千万量级', '亿量级', '十亿量级'];
var TIER_MAG_BASE = { '负债': 0, '工薪级': 1, '金领级': 2, '百万级财富': 2, '千万级财富': 3, '亿级': 4, '十亿级': 4 };
function yearMagnitude(tier, strength) {
  var t = bandTier(tier);
  var base = TIER_MAG_BASE[t];
  var s = Math.max(1, Math.min(3, parseInt(strength, 10) || 1));
  var idx = base + (s - 2);
  if (t !== '十亿级') idx = Math.min(idx, 4);
  idx = Math.max(0, Math.min(5, idx));
  return [MAGNITUDE_LADDER[idx], idx];
}

function liunianLeak(pillars, dayunSteps, fv, counts, rich, poor) {
  var dm = pillars.day[0];
  var caiN = counts['正财'].stem + counts['正财'].branch + counts['偏财'].stem + counts['偏财'].branch;
  if (caiN === 0) return [];
  var caiGans = dsSet([dsGanOfGod(dm, '正财'), dsGanOfGod(dm, '偏财')]);
  var caiZhis = COLS.map(function (c) { return pillars[c][1]; }).filter(function (z) {
    return E.CANGGAN[z].some(function (cg) { return caiGans[cg[0]]; });
  });
  var taken = {};
  rich.forEach(function (r) { taken[r[0]] = 1; });
  poor.forEach(function (r) { taken[r[0]] = 1; });
  var rng = stepsRange(dayunSteps), y0 = rng[0], y1 = rng[1];
  var out = [];
  for (var y = y0; y <= y1; y++) {
    if (taken[y]) continue;
    var gz = yearGanzhi(y);
    var gy = gz[0], yz = gz[1];
    var heGan = !caiGans[gy] && HE_PAIR[gy] && caiGans[HE_PAIR[gy]];
    var heZhi = caiZhis.some(function (cz) { return dsLiuhePair(yz, cz); });
    if (!heGan && !heZhi) continue;
    out.push([y, gz, (heGan && heZhi) ? 2 : 1]);
  }
  return out;
}

function liunianGuanfei(pillars, dayunSteps, fv, counts) {
  var dm = pillars.day[0];
  var guanGans = dsSet([dsGanOfGod(dm, '正官'), dsGanOfGod(dm, '偏官')]);
  var guanZhis = COLS.map(function (c) { return pillars[c][1]; }).filter(function (z) {
    return E.CANGGAN[z].some(function (cg) { return guanGans[cg[0]]; });
  });
  var guanPresent = (counts['正官'].stem + counts['正官'].branch + counts['偏官'].stem + counts['偏官'].branch) > 0;
  var sgPresent = (counts['伤官'].stem + counts['伤官'].branch) > 0;
  var rng = stepsRange(dayunSteps), y0 = rng[0], y1 = rng[1];
  var out = [];
  for (var y = y0; y <= y1; y++) {
    var gz = yearGanzhi(y);
    var gy = gz[0], yz = gz[1];
    var god = shishen(dm, gy);
    var rs = [];
    if (['正官', '偏官'].indexOf(god) >= 0 && !!fv.ji[god]) rs.push('官杀为忌到年');
    if (god === '伤官' && guanPresent) rs.push('伤官见官');
    if (['正官', '偏官'].indexOf(god) >= 0 && sgPresent) rs.push('官星撞伤官');
    if (guanZhis.length && guanZhis.some(function (gz2) { return dsChongPair(yz, gz2); })) rs.push('流年冲官星');
    if (rs.length) out.push([y, gz, rs]);
  }
  return out;
}

function guanfei(pillars, dayunSteps, gender, fv, counts) {
  var dm = pillars.day[0];
  var tech = [], plain = [], basis = [], meta = [];
  var signals = [], risk = [], sigFacts = [];
  ['正官', '偏官'].forEach(function (g) {
    if (dsIsDuo(counts[g]) && fv.ji[g]) {
      signals.push('官杀多现为忌：' + g + '透 ' + counts[g].stem + ' 藏 ' + counts[g].branch + ' 又是忌神——课上断语：为官者容易丢官罢职、有牢狱之灾');
      sigFacts.push(g + '落点' + counts[g].places.join('、') + '，透' + counts[g].stem + '藏' + counts[g].branch + '，归忌神');
      meta.push({ module: '看财', rule: '官非信号·官杀多现为忌', source: '第128张＋补一', basis: sigFacts[sigFacts.length - 1], rings: 2 });
    }
  });
  if (dsIsDuo(counts['伤官']) && (fv.ji['伤官'] || dsGodPresent(counts, '正官', '偏官'))) {
    signals.push('伤官多现：透 ' + counts['伤官'].stem + ' 藏 ' + counts['伤官'].branch + '——伤多害，口舌是非、官非、冲突都占');
    sigFacts.push('伤官落点' + counts['伤官'].places.join('、') + '，' + (fv.ji['伤官'] ? '伤官为忌' : '官星在盘成伤官见官'));
    meta.push({ module: '看财', rule: '官非信号·伤官多现', source: '第53张', basis: sigFacts[sigFacts.length - 1], rings: 2 });
  }
  var mt = monthType(pillars), mtype = mt[0];
  if (mtype === '官杀月') {
    var caiSteps = dayunSteps.filter(function (s) {
      return ['正财', '偏财'].indexOf(shishen(dm, s.pillar[0])) >= 0 || ['正财', '偏财'].indexOf(dsBenqiShishen(dm, s.pillar[1])) >= 0;
    });
    if (caiSteps.length) {
      signals.push('生在官杀月又走财运：' + caiSteps.map(function (s) { return s.pillar + '运（' + s.start_year + '–' + (s.start_year + 9) + '年）'; }).join('、') + '——课上钉死：生官月不走财，走财容易有官非');
      risk = risk.concat(caiSteps.map(function (s) { return s.pillar + '运（' + s.start_year + '–' + (s.start_year + 9) + '年）'; }));
      sigFacts.push('月令官杀月，财运步' + pyReprList(caiSteps.map(function (s) { return s.pillar; })));
      meta.push({ module: '看财', rule: '官非信号·官杀月走财运', source: '第77、78张', basis: sigFacts[sigFacts.length - 1], rings: 2 });
    }
  }
  if (gender === 'M' && GAN.indexOf(dm) % 2 === 1) {
    var zgGan = dsGanOfGod(dm, '正官');
    var partner2 = HE_PAIR[dm];
    if (partner2 === zgGan) {
      var zgZhis = COLS.map(function (c) { return pillars[c][1]; }).filter(function (z) { return dsZhiHasGan(z, zgGan); });
      var hurt = zgZhis.some(function (z) {
        return COLS.some(function (c) { return pillars[c][1] !== z && dsBadBetween(z, pillars[c][1]).length > 0; });
      }) || !!fv.ji['正官'];
      if (hurt && counts['正官'].stem + counts['正官'].branch > 0) {
        signals.push('阴干合官、官星带伤：你' + dm + '日主合的正是正官' + zgGan + '，正官又受伤——课上标准钉死：男命易有官非');
        sigFacts.push('日主' + dm + '（阴干）合正官' + zgGan + '，正官落点' + counts['正官'].places.join('、'));
        meta.push({ module: '看财', rule: '官非信号·阴干合官官受伤', source: '第135张', basis: sigFacts[sigFacts.length - 1], rings: 3 });
      }
    }
  }
  if (dsGodPresent(counts, '偏官') && !qishaControl(pillars).length) {
    signals.push('七杀无制：七杀在盘，没印化、没食伤制、没比劫合——课上口诀：七杀无制，不主灾来定主贫，官非牢狱这一路占着');
    var shaSteps = dayunSteps.filter(function (s) {
      return shishen(dm, s.pillar[0]) === '偏官' || dsBenqiShishen(dm, s.pillar[1]) === '偏官';
    });
    risk = risk.concat(shaSteps.map(function (s) { return s.pillar + '运（' + s.start_year + '–' + (s.start_year + 9) + '年）'; }));
    sigFacts.push('偏官落点' + counts['偏官'].places.join('、') + '，三制皆无');
    meta.push({ module: '看财', rule: '官非信号·七杀无制', source: '第129张＋补三', basis: sigFacts[sigFacts.length - 1], rings: 2 });
  }
  if (signals.length) {
    tech.push('官非破财定断：有官非信号——' + signals.join('；') + '。（第53、77、128、129、135张）');
    var riskTxt = '';
    if (risk.length) {
      var riskSet = Array.from(new Set(risk)).sort();
      riskTxt = '高风险的运给你点名：' + riskSet.join('、') + '——这几步运里，合同、签字、担保，一律慢三拍。';
    }
    var riskYears = liunianGuanfei(pillars, dayunSteps, fv, counts);
    var yearTxt;
    if (riskYears.length) {
      tech.push('官非风险年扫描（流年引动）：' + riskYears.map(function (r) { return r[0] + '年' + r[1] + '（' + r[2].join('、') + '）'; }).join('、') + '。（实现口径）');
      yearTxt = '风险的年份给你点名：' + riskYears.slice(0, 8).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') + '。这些年流年把官杀、伤官引到明处，签字、担保、跟公家打交道的事格外收着。';
    } else if (risk.length) {
      yearTxt = '流年这一层逐年扫过，没有单点爆发的年份——你的官非风险跟着大运走，上面点名的那几步运就是界限，运里的每一年都按这个标准防。';
    } else {
      yearTxt = '流年和大运逐层扫过，没有单点爆发的年份——这条信号是常年挂着的关口，不挑年份，年年都要在签字、表态、跟公家打交道上收着。';
    }
    plain.push('官非破财给你钉死：有官非信号。占上的摆在这儿：' + signals.join('；') + '。' + riskTxt + yearTxt + '这一条不是吓你——信号在盘里，话就说到这儿，提前防着走。');
    var bGf = '因为官非就看五条信号：官杀多现又为忌、伤官多现、官杀月走财运、阴干合官官受伤、七杀无制。你盘里占上的是：' + sigFacts.join('；') + '，所以官非这一格下「有」的断；风险年份再逐年扫流年引动：' + (riskYears.length ? ('扫出 ' + riskYears.length + ' 个引动年，最靠前的是 ' + riskYears[0][0] + ' 年（' + riskYears[0][2].join('、') + '）') : '流年单点引动为零，风险只随大运走');
    basis.push(bGf);
    meta.push({ module: '看财', rule: '官非破财定断（必出）', source: '第53、77、128、129、135张', basis: bGf, must_out: true, rings: 2 });
    if (riskYears.length) {
      meta.push({ module: '看财', rule: '官非风险年份', source: '实现口径（官非信号下推流年）', basis: bGf, rings: 3 });
    }
  } else {
    tech.push('官非破财定断：官杀多现为忌、伤官多现、官杀月走财运、阴干合官官受伤、七杀无制，五条信号全检，无一命中。（第53、77、128、129、135张）');
    plain.push('官非破财给你钉死：没有。官杀多现为忌、伤官多现、官杀月走财运、阴干合官官受伤、七杀无制——五条信号逐条检测，一条没占上。官非这一格，你是清白的。');
    var bGf2 = '因为官非的五条信号逐条对过：官杀没有多现为忌（官杀落点' + (counts['正官'].places.concat(counts['偏官'].places).join('、') || '不现') + '），伤官没到多现（伤官落点' + (counts['伤官'].places.join('、') || '不现') + '），月令是' + mtype + '不是官杀月走财的局，七杀要么不现、要么有制，占上的信号是零条，所以官非这一格下「没有」的断';
    basis.push(bGf2);
    meta.push({ module: '看财', rule: '官非破财定断（必出）', source: '第53、77、128、129、135张', basis: bGf2, must_out: true, rings: 2 });
  }
  return { tech: tech, plain: plain, basis: basis, meta: meta, hit: signals.length > 0 };
}
function pyReprList(items) {
  return '[' + items.map(function (s) { return "'" + s + "'"; }).join(', ') + ']';
}

function dayunWealthMarks(pillars, dayunSteps) {
  var dm = pillars.day[0];
  var fv = dsFavor(pillars);
  var out = [];
  dayunSteps.forEach(function (s) {
    var g = s.pillar[0], z = s.pillar[1];
    var ssG = shishen(dm, g), ssZ = dsBenqiShishen(dm, z);
    var tags = [];
    if (fv.strong) {
      if (['正财', '偏财'].indexOf(ssG) >= 0 || ['正财', '偏财'].indexOf(ssZ) >= 0) tags.push('财运高点');
      if (['比肩', '劫财'].indexOf(ssG) >= 0 || ['比肩', '劫财'].indexOf(ssZ) >= 0) tags.push('防比劫分财');
    } else {
      if (['正财', '偏财'].indexOf(ssG) >= 0 || ['正财', '偏财'].indexOf(ssZ) >= 0) tags.push('财来压身');
      if (['正印', '偏印', '比肩', '劫财'].indexOf(ssG) >= 0 || ['正印', '偏印', '比肩', '劫财'].indexOf(ssZ) >= 0) tags.push('补身蓄力');
    }
    out.push({ pillar: s.pillar, start_year: s.start_year, stem_god: ssG, branch_god: ssZ, tags: tags });
  });
  return out;
}

// ================= 7. 行业方向（三关门，第 91 张＋第 105、108、121、141、159 张） =================
function moduleCareer(pillars, gender) {
  gender = gender || 'M';
  var dm = pillars.day[0];
  var fv = dsFavor(pillars);
  var counts = dsGodCounts(pillars);
  var scores = fv.scores;
  function has() { return dsGodPresent(counts, Array.prototype.slice.call(arguments)); }
  var zhis = COLS.map(function (c) { return pillars[c][1]; });
  var stemsWoDay = ['year', 'month', 'hour'].map(function (c) { return pillars[c][0]; });
  var wxPresent = {};
  COLS.forEach(function (c) {
    wxPresent[GAN_WUXING[GAN.indexOf(pillars[c][0])]] = true;
    wxPresent[ZHI_WUXING[ZHI.indexOf(pillars[c][1])]] = true;
  });
  var xiElements = [];
  TEN_GODS.forEach(function (g) {
    if (fv.xi[g]) {
      var e = GAN_WUXING[GAN.indexOf(dsGanOfGod(dm, g))];
      if (xiElements.indexOf(e) < 0) xiElements.push(e);
    }
  });
  xiElements.sort(function (a, b) { return ['木', '火', '土', '金', '水'].indexOf(a) - ['木', '火', '土', '金', '水'].indexOf(b); });
  var hits = [], weakHits = [], avoid = [], meta = [];

  if (has('食神', '伤官') && has('正财', '偏财')) {
    if (fv.strong) hits.push(['靠技术、才华做生意当老板', '食伤生财且身强，食伤所生的财被自己控制——课上断语：做生意、当老板、做业务的，命带食伤之人一般不会干体力活', '第105、121张']);
    else hits.push(['靠技术、才华吃饭，先在平台里攒本事', '食伤生财但身弱，财控不住——课上断语：食伤所生的财被别人控制则是打工的', '第105、121张']);
    meta.push({ module: '行业', rule: '食伤生财', source: '第105、121张', basis: '食伤与财星同现，身' + (fv.strong ? '强' : '弱'), rings: 2 });
  }
  if (has('伤官') && has('正印', '偏印')) {
    hits.push(['靠才华立身的专业路线', '伤官配印主才华', '第91张']);
    meta.push({ module: '行业', rule: '伤官配印', source: '第91张', basis: '伤官与印星同现', rings: 2 });
  }
  if (has('正官', '偏官') && has('正印', '偏印')) {
    hits.push(['公门、体制、单位路线', '官印相生主公门', '第91张']);
    meta.push({ module: '行业', rule: '官印相生', source: '第91张', basis: '官杀与印星同现', rings: 2 });
  }
  var pcGan = dsGanOfGod(dm, '偏财');
  for (var yi = 0; yi < 2; yi++) {
    var ygName = ['正印', '偏印'][yi];
    var yg = dsGanOfGod(dm, ygName);
    if (stemsWoDay.indexOf(yg) >= 0 && stemsWoDay.indexOf(pcGan) >= 0 && HE_PAIR[yg] === pcGan) {
      hits.push(['靠贵人、房产、土地、工作得财的单位路线', '印星' + yg + '合住偏财' + pcGan + '——课上速断：印星合财主单位，主要靠贵人、房产、土地、工作来得到财富', '第91、108、121张']);
      meta.push({ module: '行业', rule: '印星合财', source: '第91、108、121张', basis: '印干' + yg + '与偏财干' + pcGan + '天干五合且双透', rings: 2 });
      break;
    }
  }
  if (has('食神', '伤官') && has('正官', '偏官')) {
    var core1 = scores['食神'] + scores['伤官'] > scores['正官'] + scores['偏官'];
    var core2How = null;
    COLS.forEach(function (col) {
      if (core2How) return;
      var pair = {};
      if (col !== 'day') pair[shishen(dm, pillars[col][0])] = true;
      pair[dsBenqiShishen(dm, pillars[col][1])] = true;
      if ((pair['食神'] || pair['伤官']) && (pair['正官'] || pair['偏官'])) core2How = pillars[col] + '同柱（干支一食伤一官杀）';
    });
    if (!core2How) {
      outer:
      for (var gi = 0; gi < 2; gi++) {
        var gg = dsGanOfGod(dm, ['食神', '伤官'][gi]);
        for (var oi = 0; oi < 2; oi++) {
          var ogGan = dsGanOfGod(dm, ['正官', '偏官'][oi]);
          if (stemsWoDay.indexOf(gg) >= 0 && stemsWoDay.indexOf(ogGan) >= 0 && HE_PAIR[gg] === ogGan) { core2How = gg + '与' + ogGan + '天干相合'; break outer; }
        }
      }
    }
    if (core1 && core2How) {
      hits.push(['技术管理路线', '食伤制官主技术管理（食伤力量大于官杀，又' + core2How + '）', '第91、105、111、121张']);
      meta.push({ module: '行业', rule: '食伤制官', source: '第91、105、111、121张',
        basis: '食伤账 ' + fmt1(scores['食神'] + scores['伤官']) + ' > 官杀账 ' + fmt1(scores['正官'] + scores['偏官']) + '，且' + core2How, rings: 2 });
    }
  }
  if (has('正财', '偏财') && has('正官', '偏官')) {
    hits.push(['走仕途或管理岗，财生官往上走', '财生官主当官', '第91张']);
    meta.push({ module: '行业', rule: '财生官', source: '第91张', basis: '财星与官星同现', rings: 2 });
  }
  if (has('正官', '偏官') && has('比肩', '劫财')) {
    hits.push(['带队伍的管理岗', '官制比劫主管理', '第91张']);
    meta.push({ module: '行业', rule: '官制比劫', source: '第91张', basis: '官杀与比劫同现', rings: 2 });
  }
  if (has('比肩', '劫财') && has('正财', '偏财')) {
    hits.push(['带团队、合伙赚钱的路子', '比劫制财——课上断语：带团队、合伙、凝聚人心、带团队赚钱', '第109、121张']);
    meta.push({ module: '行业', rule: '比劫制财', source: '第109、121张', basis: '比劫与财星同现', rings: 2 });
  }
  if ((dm === '庚' || dm === '辛') && has('食神', '伤官') && has('正财', '偏财', '正官', '偏官')) {
    hits.push(['金水食伤的路子：见财求财、见官求贵', '金日主见水食伤为金水食伤——课上断语：金水食伤喜财官，见财求财，见官制官求贵', '第159张']);
    meta.push({ module: '行业', rule: '金水食伤', source: '第159张', basis: dm + '日主见食伤，财官同现', rings: 2 });
  }
  var yimaZhis = zhis.filter(function (z) { return YIMA_ZHI[z]; });
  if (yimaZhis.length) {
    var yimaStar = yimaZhis.some(function (z) { return ['正财', '偏财', '食神', '伤官'].indexOf(dsBenqiShishen(dm, z)) >= 0; });
    if (yimaZhis.length >= 2 || yimaStar) {
      hits.push(['贸易、流通、跑动型行当', '盘带驿马——课上速断：无驿马不跳舞不贸易', '第91张']);
      meta.push({ module: '行业', rule: '驿马主贸易', source: '第91张',
        basis: '地支见驿马位 ' + pyReprList(yimaZhis) + '，' + (yimaZhis.length >= 2 ? '驿马两位同现' : '驿马本气带财星或食伤'), rings: 2 });
    } else {
      weakHits.push(['贸易、流通、跑动型行当', '盘带驿马有走动的象——课上速断：无驿马不跳舞不贸易；你这盘驿马只占一位、本气不带财星食伤，第二面没占齐', '第91张']);
      meta.push({ module: '行业', rule: '驿马主贸易', source: '第91张', basis: '地支见驿马位 ' + pyReprList(yimaZhis) + '，只占星一面', rings: 1, weak: true });
    }
  }
  if (has('偏印')) {
    if (dsIsDuo(counts['偏印']) || scores['偏印'] >= 5 || fv.xi['偏印']) {
      hits.push(['玄学、偏门技术、专门之学', '盘带偏印——课上速断：无偏印不玄学', '第91张']);
      meta.push({ module: '行业', rule: '偏印主玄学', source: '第91张',
        basis: '偏印现，' + (dsIsDuo(counts['偏印']) ? '过多现门槛' : (scores['偏印'] >= 5 ? '旺衰账 ' + fmt1(scores['偏印']) + ' 分得力' : '偏印为喜用')), rings: 2 });
    } else {
      weakHits.push(['玄学、偏门技术、专门之学', '盘带偏印有这一象——课上速断：无偏印不玄学；你这盘偏印分量轻、又不是喜用，第二面没占齐', '第91张']);
      meta.push({ module: '行业', rule: '偏印主玄学', source: '第91张', basis: '偏印现，旺衰账 ' + fmt1(scores['偏印']) + ' 分，只占星一面', rings: 1, weak: true });
    }
  }
  if (zhis.indexOf(REN[dm]) >= 0) {
    if (has('正官', '偏官')) {
      hits.push(['军警、执法、外科、竞技一类带刃的行当', '盘带羊刃且刃要制服才用正——课上列明：军人、警察、执法人员、外科大夫、运动员', '第91、126张']);
      meta.push({ module: '行业', rule: '羊刃主武职', source: '第91、126张', basis: '刃支 ' + REN[dm] + ' 现于盘中，官杀在盘制刃', rings: 2 });
    }
  }
  if (has('伤官')) {
    if (scores['伤官'] >= 4 || fv.xi['伤官']) {
      hits.push(['业务、销售、靠嘴和业绩吃饭的行当', '盘带伤官——课上速断：无伤官不业务', '第91张']);
      meta.push({ module: '行业', rule: '伤官主业务', source: '第91张',
        basis: '伤官现，' + (scores['伤官'] >= 4 ? '旺衰账 ' + fmt1(scores['伤官']) + ' 分得力' : '伤官为喜用'), rings: 2 });
    } else {
      weakHits.push(['业务、销售、靠嘴和业绩吃饭的行当', '盘带伤官有这一象——课上速断：无伤官不业务；你这盘伤官分量轻、又不是喜用，第二面没占齐', '第91张']);
      meta.push({ module: '行业', rule: '伤官主业务', source: '第91张', basis: '伤官现，旺衰账 ' + fmt1(scores['伤官']) + ' 分，只占星一面', rings: 1, weak: true });
    }
  }
  var wxCount = {};
  COLS.forEach(function (c) {
    [GAN_WUXING[GAN.indexOf(pillars[c][0])], ZHI_WUXING[ZHI.indexOf(pillars[c][1])]].forEach(function (w) {
      wxCount[w] = (wxCount[w] || 0) + 1;
    });
  });
  if (wxPresent['水']) {
    if (xiElements.indexOf('水') >= 0 || (wxCount['水'] || 0) >= 3) {
      hits.push(['金融方向', '盘中有水——课上速断：无水不金融，有水才进得了这一行', '第91张']);
      meta.push({ module: '行业', rule: '水主金融', source: '第91张',
        basis: '五行见水，' + (xiElements.indexOf('水') >= 0 ? '水为喜用五行' : '水占 ' + wxCount['水'] + ' 位成势'), rings: 2 });
    } else {
      weakHits.push(['金融方向', '盘中有水有这一象——课上速断：无水不金融；你这盘水只占 ' + (wxCount['水'] || 0) + ' 位、又不是喜用五行，第二面没占齐', '第91张']);
      meta.push({ module: '行业', rule: '水主金融', source: '第91张', basis: '五行见水 ' + (wxCount['水'] || 0) + ' 位，只占星一面', rings: 1, weak: true });
    }
  }
  if (wxPresent['火']) {
    if (xiElements.indexOf('火') >= 0 || (wxCount['火'] || 0) >= 3) {
      hits.push(['餐饮、吃食行当', '盘中有火——课上速断：无火不餐食', '第91张']);
      meta.push({ module: '行业', rule: '火主餐食', source: '第91张',
        basis: '五行见火，' + (xiElements.indexOf('火') >= 0 ? '火为喜用五行' : '火占 ' + wxCount['火'] + ' 位成势'), rings: 2 });
    } else {
      weakHits.push(['餐饮、吃食行当', '盘中有火有这一象——课上速断：无火不餐食；你这盘火只占 ' + (wxCount['火'] || 0) + ' 位、又不是喜用五行，第二面没占齐', '第91张']);
      meta.push({ module: '行业', rule: '火主餐食', source: '第91张', basis: '五行见火 ' + (wxCount['火'] || 0) + ' 位，只占星一面', rings: 1, weak: true });
    }
  }
  if (has('正印', '偏印') && (fv.xi['正印'] || fv.xi['偏印'])) {
    hits.push(['房产、土地、单位资产方向', '印为喜用主地富；印绶类象含房产、土地', '第91、108、121张']);
    meta.push({ module: '行业', rule: '印喜用主地富', source: '第91张', basis: '印星为喜用', rings: 2 });
  }
  if (!wxPresent['水']) {
    avoid.push(['金融别碰', '五行缺水不适合金融', '纪要补条（第91张同系）']);
    meta.push({ module: '行业', rule: '缺水忌金融', source: '纪要补条', basis: '五行无水', rings: 1, weak: true });
  }
  if (!has('偏财')) {
    avoid.push(['投机类事务别碰', '无偏财不适合投机类事务', '纪要补条（第91张同系）']);
    meta.push({ module: '行业', rule: '无偏财忌投机', source: '纪要补条', basis: '偏财不现', rings: 1, weak: true });
  }
  if (!has('正印', '偏印')) {
    avoid.push(['体制单位难进', '无印星难进体制', '纪要补条（第91张同系）']);
    meta.push({ module: '行业', rule: '无印难进体制', source: '纪要补条', basis: '印星不现', rings: 1, weak: true });
  }
  if (!has('劫财')) {
    avoid.push(['投机别沾', '无劫财不投机', '第91张']);
    meta.push({ module: '行业', rule: '无劫财不投机', source: '第91张', basis: '劫财不现', rings: 1, weak: true });
  }

  hits = hits.slice(0, 4);
  var tech = [], plain = [], basis = [];
  if (hits.length) {
    tech.push('职业速断命中 ' + hits.length + ' 条（三关门·十神关，第91张）：');
    hits.forEach(function (h) { tech.push('- 方向：' + h[0] + '。依据：' + h[1] + '。（' + h[2] + '）'); });
    plain.push('干活的路子给你钉死 ' + hits.length + ' 条：' + hits.map(function (h) { return h[0]; }).join('；') + '。');
    basis.push('因为速断逐条对下来，命中的是这 ' + hits.length + ' 条：' + hits.map(function (h) { return h[0]; }).join('、') + '——每条都是盘里现成的星和配置对上的，不是挑好听的说');
    plain.push('依据一条一条摆：' + hits.map(function (h) { return h[1]; }).join('；') + '。');
    basis.push('因为每条方向都对着盘里的具体配置：' + hits.map(function (h) { return h[1].split('——')[0]; }).join('；') + '，所以路子照这个单子下');
  } else {
    tech.push('职业速断：组合格与单项速断逐条检测，无一条命中，本期不给方向。（第91、105、121张）');
    plain.push('行业方向这一块，课上的速断条你一条都没对上。这一章不硬凑方向。');
    basis.push('因为速断和组合格逐条对过：食伤、财、官、印、比劫的组合在你盘里都凑不成格，单项的驿马、偏印、羊刃、伤官、水、火也都没对上，所以不硬给方向');
  }
  if (weakHits.length) {
    weakHits.forEach(function (h) { tech.push('- 记象：' + h[0] + '。依据：' + h[1] + '。（' + h[2] + '）'); });
    plain.push('再摆 ' + weakHits.length + ' 个象：' + weakHits.map(function (h) { return h[0]; }).join('；') + '——这几条只有星一面占上、第二面没占齐，只记象，不断死。');
    basis.push('记象逐条摆：' + weakHits.map(function (h) { return h[0] + '——' + h[1] + '（' + h[2] + '）'; }).join('；'));
  }
  if (avoid.length) {
    tech.push('避开项：' + avoid.map(function (a) { return a[0] + '（' + a[1] + '，' + a[2] + '）'; }).join('；') + '。');
    plain.push('反过来给你摆明：' + avoid.map(function (a) { return a[0] + '——' + a[1]; }).join('；') + '。这几条不是你行不行的问题，是盘里就没这个件，硬上就是拿短板去拼。');
    basis.push('因为这几条对着的星和五行在你盘里就是缺的：' + avoid.map(function (a) { return a[1]; }).join('；') + '，所以反着摆明，缺什么避什么');
  }
  var hitNames = hits.map(function (h) { return h[0]; });
  var useless = [];
  if (has('食神', '伤官') && !hitNames.some(function (n) { return ['当老板', '攒本事', '技术管理'].some(function (k) { return n.indexOf(k) >= 0; }); })) {
    useless.push('食伤无用：食伤既不生财又不制官杀——课上断语：为无用之食伤，才华找不到出口');
  }
  if (has('正印', '偏印') && !hitNames.some(function (n) { return ['单位路线', '公门', '专业路线', '得财'].some(function (k) { return n.indexOf(k) >= 0; }); })) {
    useless.push('印绶无用：印绶既不合财又不化官杀——课上断语：为无用之印绶，贵人和文凭都变不成钱和位置');
  }
  if (has('比肩', '劫财') && !has('正财', '偏财') && !has('正官', '偏官')) {
    useless.push('比劫无用：比劫既不制财又不抗官杀——课上断语：为无用之比劫，一帮人聚着只会耗你');
  }
  if (useless.length) {
    tech.push('- 工具无用态：' + useless.join('；') + '。（第121张）');
    plain.push('工具闲置给你点名：' + useless.join('；') + '。工具在盘里摆着不用，就是摆设——先给它找活干。');
    basis.push('因为这几样工具在盘里现了形，却找不到活干：' + useless.map(function (u) { return u.split('：')[0]; }).join('；') + '，所以单列出来点名');
    meta.push({ module: '行业', rule: '工具无用态', source: '第121张', basis: '闲置工具：' + useless.map(function (u) { return u.split('：')[0]; }).join('、'), rings: 2 });
  }
  if (zhis.indexOf(REN[dm]) >= 0 && !has('正官', '偏官')) {
    tech.push('- 羊刃无制：刃' + REN[dm] + '在盘、官杀不现。（第91张）');
    plain.push('羊刃这一位再单说：刃在' + REN[dm] + '，官杀不现，没人制服它——课上断语：羊刃无制服则用偏，容易往赌性、打架斗殴、偏门营生那边走。先给自己找规矩、找队伍，把这把刀管住。');
    basis.push('因为你的羊刃是' + REN[dm] + '，四柱地支' + zhis.join('、') + '里就有它，偏偏正官偏官一位不现，没人制得住这把刃，所以单列出来下这个断');
    meta.push({ module: '行业', rule: '羊刃无制', source: '第91张', basis: '刃支 ' + REN[dm] + ' 现于盘中，官杀不现', rings: 2 });
  }
  var now = careerNow(pillars, counts);
  tech.push('- 现在行当反推：' + now[1] + '。（第141、82张）');
  plain.push(now[0]);
  basis.push(now[1]);
  meta.push({ module: '行业', rule: '现在干的行当（必出）', source: '第141、82张', basis: now[1], must_out: true, rings: 3 });
  var xiTxt = xiElements.join('、');
  var notes = xiElements.filter(function (e) { return e === '水' || e === '火'; }).map(function (e) {
    return { '水': '水主金融与流通', '火': '火主餐食与能源' }[e];
  }).join('；');
  var head = hitNames.length ? '适合的行业给你钉死：路子就是本章钉死的这几条——' + hitNames.join('、') : '适合的行业给你钉死：速断没给具体路子，方向就一条';
  plain.push(head + '；方向往' + xiTxt + '行上靠，你的喜用五行是' + xiTxt + '。' + (notes ? notes + '。' : '') + '路对、方向也对，才算真对上，别在忌神的行当里耗。');
  var bFit = '因为你的喜用神是' + TEN_GODS.filter(function (g) { return fv.xi[g]; }).join('、') + '，这几位神对应的五行是' + xiTxt + '，干活的方向就得往这几行上靠，再跟速断钉死的路子对上，所以适合的行业照这个下';
  basis.push(bFit);
  tech.push('- 适合行业定断：喜用五行' + xiTxt + '。（第91张＋喜用口径）');
  meta.push({ module: '行业', rule: '适合的行业（必出）', source: '第91张＋喜用五行口径', basis: bFit, must_out: true, rings: 2 });
  return { tech: tech, plain: plain, basis: basis, meta: meta, hits: hits, avoid: avoid, weak_hits: weakHits };
}

var CAREER_NOW_CLASS = {
  '印': [['正印', '偏印'], { '自己': '印是自己的——当老板的底子在自己手里', '别人': '印是别人的——上班的路，靠单位和平台吃饭', '两边': '印两边都占——单位和自己的摊子都沾着' }],
  '食伤': [['食神', '伤官'], { '自己': '食伤是自己的——靠自己的手艺和口才当老板', '别人': '食伤是别人的——手艺是给别人使的，打工的路', '两边': '食伤两边都占——自己干和给人干都占着' }],
  '财': [['正财', '偏财'], { '自己': '财是自己的——钱抓在自己手里过', '别人': '财是别人的——钱从别人手里过，打工拿钱的路', '两边': '财两边都占——自己的钱和别人的钱都经手' }]
};
var MONTH_CAREER_FACE = {
  '官杀月': '在压力和管理里打转，管人、扛事是你的终生事业面',
  '财月': '围着钱和货打转，求财是你的终生事业面',
  '食伤月': '靠手艺、口才、流动吃饭，是你的终生事业面',
  '印绶月': '靠学问、名声、贵人和平台，是你的终生事业面',
  '比劫月': '靠体力、团队和兄弟朋友，是你的终生事业面'
};

function careerNow(pillars, counts) {
  var pos = dsPositions(pillars);
  var parts = [], facts = [], sides = {};
  Object.keys(CAREER_NOW_CLASS).forEach(function (cls) {
    var gods = CAREER_NOW_CLASS[cls][0], texts = CAREER_NOW_CLASS[cls][1];
    var mainN = pos.filter(function (p) { return gods.indexOf(p.shishen) >= 0 && (p.where === 'day' || p.where === 'hour'); }).length;
    var guestN = pos.filter(function (p) { return gods.indexOf(p.shishen) >= 0 && (p.where === 'year' || p.where === 'month'); }).length;
    if (mainN === 0 && guestN === 0) { sides[cls] = null; return; }
    var side = mainN > guestN ? '自己' : (guestN > mainN ? '别人' : '两边');
    sides[cls] = side;
    parts.push(texts[side]);
    facts.push(cls + '星在日时（自己的地盘）落 ' + mainN + ' 处、年月（别人的地盘）落 ' + guestN + ' 处，归' + side);
  });
  var head;
  if (sides['食伤'] === '自己' || sides['印'] === '自己') head = '自己当老板的路';
  else if (sides['食伤'] === '别人' || sides['印'] === '别人' || sides['财'] === '别人') head = '给别人干、上班的路';
  else if (sides['财'] === '自己') head = '自己抓财的路';
  else if (parts.length) head = '两边都占、自己和单位掺着干的路';
  else head = '归属信号不显，单看月令方向';
  var mt = monthType(pillars), mtype = mt[0];
  var line = '现在干的行当给你钉死：' + head + '。' + (parts.length ? parts.join('；') : '印、食伤、财三星的归属一位不显') + '。再对上月令：你生在' + mtype + '，月令代表终生事业方向——' + MONTH_CAREER_FACE[mtype] + '，眼下干的跟这两条对不上，就是干拧了。';
  var b = '因为干活的路看归属：年月是别人的地盘、日时是自己的地盘，' + (facts.length ? facts.join('；') : '印食伤财三星归属全不显') + '；再加上月令' + pillars.month[1] + '本气定的是' + mtype + '，终生事业方向摆在那儿，两下对齐，所以现在干的行当照这个下';
  return [line, b];
}

// ================= 8. 姻缘断事（法门三，第 59–69 张＋第 98、135、141、154 张） =================
var ZODIAC = { '子': '鼠', '丑': '牛', '寅': '虎', '卯': '兔', '辰': '龙', '巳': '蛇', '午': '马', '未': '羊', '申': '猴', '酉': '鸡', '戌': '狗', '亥': '猪' };
var PALACE_TYPE_TXT = {
  '穿': '经常吵吵闹闹，重者婚外情、吵架、离婚，严重配偶身体不好甚至早逝',
  '刑': '容易受伤、付出多得不到回报，严重被打，也代表配偶身体不好',
  '绝': '没有感情，磕磕碰碰，容易有肢体受伤、打架辱骂、绝情绝意，严重老死不相往来',
  '破': '吵吵闹闹、口舌不断，容易破婚、感情破裂，容易分手离异，容易有第三者插足'
};

function starCols(pillars, gan) {
  return COLS.filter(function (c) { return pillars[c][0] === gan || dsZhiHasGan(pillars[c][1], gan); });
}

function moduleMarriage(pillars, gender, dayunSteps, kongwang) {
  var dm = pillars.day[0];
  var fv = dsFavor(pillars);
  var counts = dsGodCounts(pillars);
  var dayZhi = pillars.day[1];
  var monthZhi = pillars.month[1];
  var zhis = {};
  COLS.forEach(function (c) { zhis[c] = pillars[c][1]; });
  var tech = [], plain = [], basis = [], meta = [];

  var palaceHits = [], palacePo = [];
  ['year', 'month', 'hour'].forEach(function (col) {
    dsDamageBetween(dayZhi, zhis[col]).forEach(function (t) {
      (BAD_TYPES.indexOf(t) >= 0 ? palaceHits : palacePo).push([col, t]);
    });
  });
  var palaceBenqi = dsBenqiShishen(dm, dayZhi);
  var palaceIsJi = !!fv.ji[palaceBenqi];
  var monthChuan = palaceHits.some(function (ct) { return ct[0] === 'month' && ct[1] === '穿'; });
  var palaceBad = palaceHits.length > 0 || palaceIsJi;
  tech.push('婚姻宫：日支' + dayZhi + '（本气' + palaceBenqi + '）。' +
    (palaceHits.length ? '受损：' + palaceHits.map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + ct[1]; }).join('；') : '未见穿刑绝') +
    (palacePo.length ? '；另见破：' + palacePo.map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + '破'; }).join('；') : '') +
    '。（第60、63、64张）' + (palaceIsJi ? '；宫本气为忌神' : ''));
  if (monthChuan) {
    plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。最重的一条先说：月令' + monthZhi + '穿你的婚姻宫。课上口诀钉死——八字月令若穿宫，不主破婚主偶终。配偶的身体和这段婚姻的根基，是你一辈子要盯紧的地方。');
  } else if (palaceHits.length) {
    plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。这个宫坐得不稳：' + palaceHits.map(function (ct) { return POS_CN[ct[0]] + '的' + zhis[ct[0]] + '跟它犯' + ct[1]; }).join('；') + '。宫一坏，家先受影响——吵、冷、散，都从这儿起。');
  } else if (palacePo.length) {
    plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。这个宫带破：' + palacePo.map(function (ct) { return POS_CN[ct[0]] + '的' + zhis[ct[0]] + '跟它犯破'; }).join('；') + '。破这一型主口舌不断、容易破婚、容易有第三者插足——跟穿刑绝分开算，轻重不一样，话说清。');
  } else if (palaceIsJi) {
    plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。宫本身没被穿刑绝破，坏在它是你的忌神——配偶这位，在你盘里是来耗你的。');
  } else {
    plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。这个宫坐得稳：没被穿、没被刑、没被绝、没被破，本气也不是忌神。家的底子是好的。');
  }
  var bPal = '因为婚姻宫就是日支' + dayZhi + '，它的本气' + palaceBenqi + '对你' + (palaceIsJi ? '是忌神' : '不是忌神') + '；再逐个对年、月、时三支：' + (palaceHits.concat(palacePo).map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + '跟它犯' + ct[1]; }).join('；') || '穿刑绝破一个没犯') + '，所以宫这一块的结论照这个下';
  basis.push(bPal);
  meta.push({ module: '姻缘', rule: '婚姻宫状态', source: '第60、63、64张',
    basis: '宫受损 ' + pyReprPairs(palaceHits.concat(palacePo)) + '；宫本气' + palaceBenqi + '为' + (palaceIsJi ? '忌神' : '非忌'), rings: 3 });

  var primary, fallback, starLabel, mainName;
  if (gender === 'M') { primary = ['正财', '偏财']; fallback = ['正官', '偏官']; starLabel = '财星'; mainName = '妻星'; }
  else { primary = ['正官', '偏官']; fallback = ['正财', '偏财']; starLabel = '官星'; mainName = '夫星'; }
  var use = primary, usedFallback = false;
  if (primary.every(function (g) { return counts[g].stem + counts[g].branch === 0; })) { use = fallback; usedFallback = true; }
  var mainGod = use[0], sideGod = use[1];
  var mainGan = dsGanOfGod(dm, mainGod), sideGan = dsGanOfGod(dm, sideGod);
  var starStemCols = ['year', 'month', 'hour'].filter(function (c) { return pillars[c][0] === mainGan || pillars[c][0] === sideGan; });
  var starZhis = [];
  COLS.forEach(function (c) {
    if ((dsZhiHasGan(zhis[c], mainGan) || dsZhiHasGan(zhis[c], sideGan)) && starZhis.indexOf(zhis[c]) < 0) starZhis.push(zhis[c]);
  });
  var starVisible = starStemCols.length > 0;
  var starCount = use.reduce(function (s, g) { return s + counts[g].stem + counts[g].branch; }, 0);
  var starIsJi = !!fv.ji[mainGod] || !!fv.ji[sideGod];
  var starColList = COLS.filter(function (c) { return dsZhiHasGan(zhis[c], mainGan) || dsZhiHasGan(zhis[c], sideGan); });
  var starDmg = [], starPo = [];
  starColList.forEach(function (c1) {
    COLS.forEach(function (c2) {
      if (c1 === c2) return;
      dsDamageBetween(zhis[c1], zhis[c2]).forEach(function (t) {
        (BAD_TYPES.indexOf(t) >= 0 ? starDmg : starPo).push([zhis[c1], c2, t]);
      });
    });
  });
  var starBad = starIsJi || starDmg.length > 0;
  tech.push('婚姻星：' + (gender === 'M' ? '男' : '女') + '命看' + starLabel +
    (usedFallback ? '（原类不现，改看' + (primary[0] === '正财' ? '官星' : '财星') + '）' : '') + '。' +
    mainGod + '、' + sideGod + '两星，透干' + (starVisible ? '见于' + starStemCols.map(function (c) { return POS_CN[c]; }).join('、') : '无') +
    '，藏于' + (starZhis.length ? starZhis.join('、') : '无') + '；星' +
    (starBad ? '坏（' + (starIsJi ? '为忌神' : '所在支受损') + '）' : '不坏') + '。（第59、61张）');
  if (starVisible) {
    plain.push('再看人。你的' + mainName + '是' + mainGod + '，副线是' + sideGod + '。星透出来了，落在' + starStemCols.map(function (c) { return POS_CN[c]; }).join('、') + '——缘分是明着来的，藏不住。');
  } else if (starZhis.length) {
    plain.push('再看人。你的' + mainName + '是' + mainGod + '，副线是' + sideGod + '。星只藏在地支里（' + starZhis.join('、') + '），一辈子不透干——缘分是暗着来的，来得慢，要等运把' + (gender === 'M' ? '她' : '他') + '送出来。');
  } else {
    plain.push('再看人。你的' + mainName + '本该是' + primary[0] + '，盘里不现，改看' + mainGod + '——星要借一层才看得见。缘分这一块，原局给的信号弱，全看大运补。');
  }
  basis.push('因为' + (gender === 'M' ? '男' : '女') + '命的配偶星先看' + starLabel + '：主星' + mainGod + '是' + mainGan + '、副星' + sideGod + '是' + sideGan + '。' + mainGod + '干' + mainGan + '在天干' + (starVisible ? '透在' + starStemCols.map(function (c) { return POS_CN[c]; }).join('、') : '不透干') + '，藏在' + (starZhis.length ? starZhis.join('、') : '无') + '里，所以缘分是' + (starVisible ? '明着' : '暗着') + '来的这一条照这个下');
  if (starBad) {
    plain.push('星这一块有坏：' + (starIsJi ? '星是你的忌神，配偶这位对你而言是消耗' : '星落的地支被穿刑绝伤着') + '。星主感情——感情这条线，你先天就不顺手。');
    var dmgZs = [];
    starDmg.forEach(function (t) { if (dmgZs.indexOf(t[0]) < 0) dmgZs.push(t[0]); });
    basis.push('因为配偶星' + mainGod + '落脚的地支' + (dmgZs.join('、') || '无') + '，被' + (starDmg.map(function (t) { return POS_CN[t[1]] + zhis[t[1]]; }).join('、') || '无') + '伤着' + (starIsJi ? '，再加上星本身是忌神' : '') + '，所以星这一块下「坏」的断');
  }
  if (starPo.length && !starDmg.length) {
    plain.push('星这一块还带破：星落的地支被破——感情里口舌不断、容易有第三者插足。这一型跟穿刑绝分开算。');
    basis.push('因为配偶星落脚的地支被' + starPo.map(function (t) { return POS_CN[t[1]] + zhis[t[1]]; }).join('、') + '破着，破主口舌和第三者，所以这一型单列出来说清');
  }
  meta.push({ module: '姻缘', rule: '婚姻星显隐与状态', source: '第59、61、67张',
    basis: '用' + mainGod + sideGod + '，透干' + pyReprList(starStemCols) + '，星坏=' + (starBad ? 'True' : 'False'), rings: 2 });

  var dayWx = ZHI_WUXING[ZHI.indexOf(dayZhi)];
  var vicePalaces = ['year', 'month', 'hour'].map(function (c) { return zhis[c]; }).filter(function (z) { return ZHI_WUXING[ZHI.indexOf(z)] === dayWx; });
  var viceSet = Array.from(new Set(vicePalaces));
  var starDuo = starCount >= 3 || viceSet.length >= 2;
  var case5, case5Plain;
  if (starDuo) { case5 = '星多宫多婚多情多'; case5Plain = '星多宫多，对上第五种：婚多情多。缘分不缺，缺的是定下来。'; }
  else if (palaceBad && starBad) { case5 = '星宫同坏，其婚必败'; case5Plain = '星宫同坏，对上第三种：其婚必败。课上把话说绝了——婚不离则偶必亡。这一条你必须当真。'; }
  else if (palaceBad) { case5 = '宫坏星不坏'; case5Plain = '宫坏星不坏，对上第一种：婚姻有问题，感情依然在。课上的断法是离婚不离家——名分出问题，人还绑在一起。'; }
  else if (starBad) { case5 = '星坏宫不坏'; case5Plain = '星坏宫不坏，对上第二种：感情有问题，婚姻依然在。课上的断法是离家不离婚——家还在，感情先凉。'; }
  else { case5 = '宫好星好，其婚定好'; case5Plain = '宫好星好，对上第四种：其婚定好。家稳，人对，这是婚姻这一块最好的盘面。'; }
  tech.push('婚姻五种情况：定为「' + case5 + '」。（第61、62张）');
  plain.push('五种情况给你对号：' + case5Plain + '落到你盘里是这样：婚姻宫' + dayZhi + ((palaceHits.length || palacePo.length) ? '带伤（' + palaceHits.concat(palacePo).map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + ct[1]; }).join('、') + '）' : '坐得稳') + '，配偶星' + mainGod + (starIsJi ? '是忌神' : (starDmg.length ? '落脚的地支带伤' : '不带伤')) + '——两头对下来，就是这一格。');
  basis.push('因为五种情况就看宫和星两头：你的婚姻宫' + dayZhi + (palaceHits.length ? '被' + palaceHits.map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + ct[1]; }).join('、') : '不见穿刑绝') + '，配偶星' + mainGod + (starIsJi ? '归忌神' : (starDmg.length ? '落脚地支受损' : '不坏')) + '，两头的好坏对下来落在「' + case5 + '」这一格，所以对号照这一格下');
  meta.push({ module: '姻缘', rule: '五种情况·' + case5, source: '第61、62张',
    basis: '宫坏=' + (palaceBad ? 'True' : 'False') + '，星坏=' + (starBad ? 'True' : 'False') + '，星多宫多=' + (starDuo ? 'True' : 'False'), rings: 2 });

  var palaceTypes = [];
  palaceHits.concat(palacePo).forEach(function (ct) { if (palaceTypes.indexOf(ct[1]) < 0) palaceTypes.push(ct[1]); });
  if (palaceTypes.length) {
    var partsP = ['穿', '刑', '绝', '破'].filter(function (t) { return palaceTypes.indexOf(t) >= 0; }).map(function (t) { return '婚姻宫' + dayZhi + '：' + PALACE_TYPE_TXT[t]; });
    plain.push('宫的伤一处一处说清：' + partsP.join('；') + '。伤在哪一型，话就断到哪一型，不含糊。');
    var bPt = '因为婚姻宫' + dayZhi + '的伤是逐个对出来的：' + palaceHits.concat(palacePo).map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + ct[1]; }).join('、') + '，伤的类型不同、断法不同，所以一型一条说清';
    basis.push(bPt);
    meta.push({ module: '姻缘', rule: '婚姻宫分型断语', source: '第63、64张', basis: bPt, rings: 2 });
  }
  var starTypes = [];
  starDmg.concat(starPo).forEach(function (t) { if (starTypes.indexOf(t[2]) < 0) starTypes.push(t[2]); });
  if (starTypes.length) {
    var partsS = ['穿', '刑', '绝', '破'].filter(function (t) { return starTypes.indexOf(t) >= 0; }).map(function (t) { return '配偶星' + mainGod + '：' + PALACE_TYPE_TXT[t]; });
    plain.push('星的伤也一处一处说清：' + partsS.join('；') + '。');
    var bSt = '因为配偶星落脚的地支被伤的类型是' + starDmg.concat(starPo).map(function (t) { return t[0] + '被' + POS_CN[t[1]] + zhis[t[1]] + t[2]; }).join('、') + '，伤在哪一型断哪一型，所以单列出来说清';
    basis.push(bSt);
    meta.push({ module: '姻缘', rule: '配偶星分型断语', source: '第63、64张', basis: bSt, rings: 2 });
  }

  var taohua, taohuaTxt;
  if (gender === 'M') { taohua = counts['正财'].stem > 0 && counts['偏财'].stem > 0; taohuaTxt = '男命正偏财两透'; }
  else { taohua = counts['正官'].stem > 0 && counts['偏官'].stem > 0; taohuaTxt = '女命官杀两透'; }
  var taohuaHard = !!(taohua && (starIsJi || palaceBad || starDuo));
  if (taohua && taohuaHard) {
    if (gender === 'M') plain.push('桃花这一条你占上了：男命正偏财两透。课上断语——容易犯桃花。异性缘不缺，缺的是管住自己。');
    else plain.push('桃花这一条你占上了，而且比桃花重：女命官杀两透。课上断语钉死——女命官杀两透，容易出轨。这一条不是桃花那么轻，话就说到这儿。');
    basis.push('因为' + taohuaTxt + '：正星' + mainGod + '透 ' + counts[mainGod].stem + ' 个、副星' + sideGod + '透 ' + counts[sideGod].stem + ' 个，两个配偶星同时在天干上现形；再加一面印证：' + (starIsJi ? '配偶星是忌神' : (palaceBad ? '婚姻宫是坏的' : '星多宫多')) + '，所以桃花这一条占上了');
    meta.push({ module: '姻缘', rule: '桃花·两透', source: '第67张', basis: taohuaTxt, rings: 2 });
  } else if (taohua) {
    plain.push('桃花这一块先记象：' + taohuaTxt + '——两个配偶星同时透干，桃花的象是有的。但配偶星不为忌、婚姻宫不坏、星也不多，只有星这一面占上，第二面印证没占齐。出轨这一断先不下，象先记在这儿。');
    basis.push('因为' + taohuaTxt + '：正星' + mainGod + '透 ' + counts[mainGod].stem + ' 个、副星' + sideGod + '透 ' + counts[sideGod].stem + ' 个，两个配偶星同时在天干上现形；但喜忌上配偶星不归忌的一边，婚姻宫' + dayZhi + '不见穿刑绝破、宫本气不是忌神，星的计数也没到星多宫多，两面只占星一面，所以只记象');
    meta.push({ module: '姻缘', rule: '桃花·两透', source: '第67张', basis: taohuaTxt, rings: 1, weak: true });
  } else if (starDuo) {
    plain.push('桃花不算泛滥，但缘分的口子多：星多宫多，找上门的机会比一般人多。');
    basis.push('因为配偶星一共现了 ' + starCount + ' 处、跟婚姻宫同五行的副宫有 ' + viceSet.length + ' 个，星多宫多，口子自然多，所以桃花这一条照「口子多」下');
    meta.push({ module: '姻缘', rule: '桃花·星多', source: '第61张', basis: '星多宫多', rings: 2 });
  } else {
    plain.push('桃花这一块干净：没有两透犯桃花的那一条，缘分的口子不多，来一个是一个。');
    basis.push('因为两个配偶星没有同时透干（' + mainGod + '透 ' + counts[mainGod].stem + '、' + sideGod + '透 ' + counts[sideGod].stem + '），星也不多，所以桃花这一条下「干净」的断');
    meta.push({ module: '姻缘', rule: '桃花未命中', source: '第67张', basis: '无两透', rings: 1, weak: true });
  }

  var firstStarStep = null;
  for (var si = 0; si < dayunSteps.length; si++) {
    var s = dayunSteps[si];
    if (s.start_age < 16) continue;
    if (s.pillar[0] === mainGan || s.pillar[0] === sideGan || dsZhiHasGan(s.pillar[1], mainGan) || dsZhiHasGan(s.pillar[1], sideGan)) { firstStarStep = s; break; }
  }
  var zaowan, zwB;
  if (starVisible && !palaceBad) {
    zaowan = '早';
    plain.push('早晚给你钉死：星透宫稳，缘分来得早，宜早定。拖着不定，好缘分会被拖凉。落到你盘里是这样：' + mainGod + '透在' + starStemCols.map(function (c) { return POS_CN[c]; }).join('、') + '，婚姻宫' + dayZhi + '不见穿刑绝、不是忌神——星明宫稳，所以主早定。');
    zwB = '因为配偶星' + mainGod + '透干现形（落在' + starStemCols.map(function (c) { return POS_CN[c]; }).join('、') + '），婚姻宫' + dayZhi + '又不见穿刑绝、本气' + palaceBenqi + '不是忌神，星明宫稳，所以早晚下「早」这一断';
  } else {
    zaowan = '晚';
    var reason = !starVisible ? '星不透干' : '婚姻宫带伤';
    plain.push('早晚给你钉死：' + reason + '，缘分来得晚，宜晚定。早定定不稳，先把自己立住，人到了运里自然出现。落到你盘里是这样：' + (!starVisible ? '配偶星' + mainGod + '只藏在' + (starZhis.join('、') || '无') + '里，天干上不现形' : '婚姻宫' + dayZhi + '被' + palaceHits.map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + ct[1]; }).join('、') + '伤着') + '。');
    zwB = '因为' + (!starVisible ? '配偶星' + mainGod + '不透干，只藏在' + (starZhis.join('、') || '地支') : '婚姻宫' + dayZhi + '被' + palaceHits.map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + ct[1]; }).join('、')) + '，所以早晚下「晚」这一断：星藏着不现形，人就晚出现；宫带伤，早结早出事';
  }
  basis.push(zwB);
  meta.push({ module: '姻缘', rule: '早晚定断（必出）', source: '实现口径（法门三显隐口径）',
    basis: '星透=' + (starVisible ? 'True' : 'False') + '，宫坏=' + (palaceBad ? 'True' : 'False') + '，定' + zaowan + '；显形运 ' + (firstStarStep ? firstStarStep.pillar : '无') + '（只在起运年龄≥16岁的大运里找，实现口径）', must_out: true, rings: 2 });
  if (firstStarStep) {
    plain.push('配偶星第一次在大运里露头，是' + firstStarStep.pillar + '运（' + firstStarStep.start_year + ' 年起，' + firstStarStep.start_age + ' 岁起）。缘分显形看这一步。');
    tech.push('配偶星显形运：' + firstStarStep.pillar + '运（' + firstStarStep.start_year + ' 年起）。（第59、61张）');
    basis.push('因为大运从起运年龄 16 岁那步起逐个对：' + firstStarStep.pillar + '运的' + firstStarStep.pillar + '里带上了配偶星' + (firstStarStep.pillar[0] === mainGan || firstStarStep.pillar[0] === sideGan ? mainGan : sideGan) + '，前面的运都没带，所以显形运点这一步');
    meta.push({ module: '姻缘', rule: '配偶星显形运', source: '实现口径（法门三显隐口径）', basis: basis[basis.length - 1], rings: 2 });
  }
  tech.push('婚姻早晚定断：' + (zaowan === '早' ? '早婚' : '晚婚') + '。（实现口径：配偶星透干/藏干显隐＋婚姻宫状态）');

  var taboos = [];
  for (var ci = 0; ci < 3; ci++) {
    var col = ['year', 'month', 'hour'][ci];
    var z = zhis[col];
    if (dsHePairsZhi(dayZhi, z) && (dsBenqiShishen(dm, z) === '劫财' || shishen(dm, pillars[col][0]) === '劫财')) {
      taboos.push(['劫财合宫', '有人跟配偶这一位纠缠不清——课上断法：要么有人勾搭命主，要么配偶出轨。这一条占上了，眼睛放亮。']);
      meta.push({ module: '姻缘', rule: '大忌·劫财合宫', source: '第65张', basis: POS_CN[col] + z + '合婚姻宫且带劫财', rings: 3 });
      break;
    }
  }
  if (monthChuan) {
    taboos.push(['月令穿宫', '月令是全盘最大的一股能量，它穿了婚姻宫——课上断法：配偶要么身体出问题，要么离婚，严重死亡。这条是四种大忌里最重的一条。']);
    meta.push({ module: '姻缘', rule: '大忌·月令穿宫', source: '第65张', basis: '月支' + monthZhi + '穿日支' + dayZhi, rings: 2 });
  }
  var hasCai = counts['正财'].stem + counts['正财'].branch + counts['偏财'].stem + counts['偏财'].branch > 0;
  var shaPresent = counts['偏官'].stem + counts['偏官'].branch > 0;
  var yinPresent = dsGodPresent(counts, '正印', '偏印');
  var shangguanPresent = dsGodPresent(counts, '伤官');
  var bijiePresent = dsGodPresent(counts, '比肩', '劫财');
  if (gender === 'M' && hasCai && shaPresent && fv.ji['偏官'] && !yinPresent && !shangguanPresent && !bijiePresent) {
    taboos.push(['财星生杀', '财生了七杀忌神，盘里又没印化、没伤官制、没比劫抗——课上断法：配偶会给命主带来巨大的破坏，婚姻不好、离婚，或配偶身体出问题。']);
    meta.push({ module: '姻缘', rule: '大忌·财星生杀', source: '第65张', basis: '财现、七杀为忌、印伤官比劫三样解救皆不现', rings: 3 });
  }
  if (gender === 'F') {
    for (var fi = 0; fi < COLS.length; fi++) {
      var fcol = COLS[fi];
      var fpair = {};
      if (fcol !== 'day') fpair[shishen(dm, pillars[fcol][0])] = true;
      fpair[dsBenqiShishen(dm, zhis[fcol])] = true;
      if (fpair['劫财'] && (fpair['正官'] || fpair['偏官'])) {
        taboos.push(['官劫同柱', '女命官星和劫财同柱——课上断法：老公要么之前离过婚，要么出轨，两样都不是，就往克夫上走，配偶重大疾病甚至夭亡。']);
        meta.push({ module: '姻缘', rule: '大忌·官劫同柱', source: '第65、66张', basis: POS_CN[fcol] + '官劫同柱', rings: 2 });
        break;
      }
    }
  }
  if (gender === 'M') {
    for (var mi = 0; mi < 2; mi++) {
      var mcol = ['year', 'month'][mi];
      var mpair = {};
      mpair[shishen(dm, pillars[mcol][0])] = true;
      mpair[dsBenqiShishen(dm, zhis[mcol])] = true;
      if (mpair['劫财'] && (mpair['正财'] || mpair['偏财'])) {
        taboos.push(['财劫同柱', '男命财星和劫财在年月同柱——课上断法：老婆要么离过婚，要么出轨，两样都不是，就往伤妻上走，配偶重大疾病甚至夭亡。']);
        meta.push({ module: '姻缘', rule: '大忌·财劫同柱', source: '第66张', basis: POS_CN[mcol] + '财劫同柱', rings: 2 });
        break;
      }
    }
  }
  var totalScore = TEN_GODS.reduce(function (s, g) { return s + fv.scores[g]; }, 0);
  var bijieShare = (fv.scores['比肩'] + fv.scores['劫财']) / Math.max(totalScore, 1e-9);
  if (bijieShare >= 1.0 / 3.0) {
    if (gender === 'M') taboos.push(['比劫旺', '男命比劫旺——课上口诀：强势霸道，容易有家暴、多婚的信息。脾气和手，先管住。']);
    else taboos.push(['比劫旺', '女命比劫旺——课上口诀：自以为是、强势有主见，严重的克夫，容易分手甚至无婚。']);
    meta.push({ module: '姻缘', rule: '口诀·比劫旺', source: '第67张', basis: '比劫账占比 ' + E._pyRound(bijieShare * 100) + '%', rings: 2 });
  }
  if (gender === 'F' && (dsIsDuo(counts['伤官']) || fv.scores['伤官'] >= 0.25 * totalScore)) {
    taboos.push(['伤官旺', '女命伤官旺——课上口诀：强势有主见、需求旺盛，喜欢骂老公。嘴上不饶人这一条，先认。']);
    meta.push({ module: '姻缘', rule: '口诀·伤官旺', source: '第67张', basis: '伤官过「多」门槛或账占比 ≥25%', rings: 2 });
  }
  var tabooNames = [];
  taboos.forEach(function (tb) {
    tabooNames.push(tb[0]);
    tech.push('- 大忌组合命中：' + tb[0] + '。（第65、66张）');
    plain.push('丑话说在前头：「' + tb[0] + '」你占上了。' + tb[1]);
    var mb = meta.filter(function (m) { return m.rule === '大忌·' + tb[0] || m.rule === '口诀·' + tb[0]; });
    var fact = mb.length ? mb[mb.length - 1].basis : tb[0];
    basis.push('因为这一条的盘面摆在这儿：' + fact + '，所以「' + tb[0] + '」占上了，丑话必须说在前头');
  });
  if (!taboos.length) {
    tech.push('大忌组合（劫财合宫、财星生杀、月令穿宫、官劫/财劫同柱）逐条检测：无命中。（第65、66张）');
    meta.push({ module: '姻缘', rule: '大忌组合全检', source: '第65、66张', basis: '无命中', rings: 1, weak: true });
  }

  if (gender === 'F' && palaceTypes.length) {
    plain.push('再补一条女命的：你的婚姻宫见' + palaceTypes.join('、') + '——课上口诀钉死：女命坐下婚姻宫出现刑穿破绝，容易出现小三、容易破婚分居离异、老公身体不好。这一条占上了，提前防着走。');
    var bKj5 = '因为女命最怕婚姻宫带伤，你的婚姻宫' + dayZhi + '正被' + palaceHits.concat(palacePo).map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]]; }).join('、') + '伤着，伤的类型占了' + palaceTypes.join('、') + '，所以这条女命口诀占上了';
    basis.push(bKj5);
    meta.push({ module: '姻缘', rule: '口诀五·女命宫见刑穿破绝', source: '第67张', basis: bKj5, rings: 2 });
  }
  var caiAllN = counts['正财'].stem + counts['正财'].branch + counts['偏财'].stem + counts['偏财'].branch;
  if (gender === 'M' && !fv.strong && caiAllN >= 3) {
    plain.push('再补一条男命的：你身弱、财星太旺，财星一共 ' + caiAllN + ' 处——课上口诀钉死：身弱无以担财，驾驭不了老婆、老婆不听自己的，严重戴绿帽。这一条占上了，先补身，再谈别的。');
    var bKj7 = '因为你旺衰定档' + fv.ws.verdict + '、身在弱的一边，财星却一共现了 ' + caiAllN + ' 处（正财 ' + (counts['正财'].stem + counts['正财'].branch) + '、偏财 ' + (counts['偏财'].stem + counts['偏财'].branch) + '），身弱担不动这么旺的财，所以这条男命口诀占上了';
    basis.push(bKj7);
    meta.push({ module: '姻缘', rule: '口诀七·男命身弱财旺', source: '第67张', basis: bKj7, rings: 2 });
  }

  var zuo = zuozhi(pillars, palaceBenqi, palaceHits);
  if (zuo) {
    tech.push('坐支意向：' + zuo[1] + '。（第135张）');
    plain.push(zuo[0]);
    basis.push(zuo[1]);
    meta.push({ module: '姻缘', rule: '坐支意向', source: '第135张', basis: zuo[1], rings: 2 });
  }

  var seg = marriageSegments(case5, starDuo, tabooNames, bijieShare, gender, counts, mainGod);
  tech.push('段数定断：' + seg[1] + '。（第61、62、67、68张）');
  plain.push(seg[0]);
  basis.push(seg[1]);
  meta.push({ module: '姻缘', rule: '几段婚姻（必出）', source: '第61、62、67、68张', basis: seg[1], must_out: true, rings: 2 });
  var cg = chugui(pillars, gender, tabooNames, taohua, palaceHits, palacePo, starDuo, kongwang, taohuaHard);
  tech.push('出轨定断：' + cg[1] + '。（第63–67、78、154张）');
  plain.push(cg[0]);
  basis.push(cg[1]);
  meta.push({ module: '姻缘', rule: '有没有出轨（必出）', source: '第63–67、78、154张', basis: cg[1], must_out: true, rings: 2 });
  var jw = jiawai(pillars, mainGod, mainGan, sideGod, sideGan);
  tech.push('家外有家定断：' + jw[1] + '。（第138、140、141张）');
  plain.push(jw[0]);
  basis.push(jw[1]);
  meta.push({ module: '姻缘', rule: '家外有家（必出）', source: '第138、140、141张', basis: jw[1], must_out: true, rings: 2 });
  var sx = shuxiang(dayZhi, pillars.day);
  tech.push('属相定断：' + sx[2] + '。（第57、98张）');
  plain.push(sx[0]);
  basis.push(sx[2]);
  meta.push({ module: '姻缘', rule: '适合属相（必出）', source: '第57、98张', basis: sx[2], must_out: true, rings: 2 });
  plain.push(sx[1]);
  basis.push(sx[3]);
  meta.push({ module: '姻缘', rule: '忌讳属相（必出）', source: '第57、98张', basis: sx[3], must_out: true, rings: 2 });
  var cy = liunianChugui(pillars, dayunSteps, mainGan, sideGan, starZhis, dayZhi);
  var rng2 = stepsRange(dayunSteps), y0 = rng2[0], y1 = rng2[1];
  if (cy.length) {
    var lstCy = cy.slice(0, 8).map(function (r) { return r[0] + '年（' + r[1] + '年：' + r[2].join('、') + '）'; }).join('、');
    tech.push('流年出轨风险年扫描（' + y0 + '–' + y1 + '年）：' + cy.map(function (r) { return r[0] + '年' + r[1] + '（' + r[2].join('、') + '）'; }).join('、') + '。（实现口径：宫逢冲合/星被合走/星逢冲；日年相并据君臣命理）');
    plain.push('出轨的年份给你钉死：' + lstCy + '。宫和星被流年引动的年份，外面的口子最容易在这些年出事——年份提前摆明，到点自己把界限划死。');
    var bCy = '因为出轨的年份就看流年怎么引动婚姻宫和配偶星：从' + y0 + '年逐年扫到' + y1 + '年，流年地支冲宫、合宫，流年天干合走配偶星干，流年地支冲配偶星落脚的地支，再加上流年跟日柱一模一样的年份，占上的合计 ' + cy.length + ' 个，所以年份照这个单子点';
    basis.push(bCy);
    meta.push({ module: '姻缘', rule: '出轨年份（必出）', source: '实现口径（法门三宫星合冲＋君臣命理日年相并）', basis: bCy, must_out: true, rings: 3 });
  } else {
    tech.push('流年出轨风险年扫描（' + y0 + '–' + y1 + '年）：无一年命中。（实现口径）');
    plain.push('出轨的年份给你钉死：从' + y0 + '年逐年扫到' + y1 + '年，婚姻宫逢冲逢合、配偶星被合走被冲——一个年份都没扫出来。流年这一层，感情的口子是关着的。');
    var bCy2 = '因为从' + y0 + '年逐年扫到' + y1 + '年，宫逢冲、宫逢合、星被合走、星逢冲四种引动逐年对过，占上的年份是零个，所以流年这一层没有出轨风险年可点';
    basis.push(bCy2);
    meta.push({ module: '姻缘', rule: '出轨年份（必出）', source: '实现口径（法门三宫星合冲）', basis: bCy2, must_out: true, rings: 3 });
  }

  var mw = liunianMarriage(pillars, dayunSteps, mainGan, sideGan, mainGod, sideGod, dayZhi);
  var wed = mw[0], wave = mw[1];
  if (wed.length) {
    var lstWed = wed.map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[3].join('、') + '）'; }).join('、');
    tech.push('成婚年扫描（适婚窗）：' + wed.map(function (r) { return r[0] + '年' + r[1] + '（' + r[3].join('、') + '）'; }).join('、') + '。（实现口径：流年透配偶星/合婚姻宫/红鸾天喜）');
    var zwTxt = zaowan === '早' ? '你宜早定，窗口里靠前的年份分量最重' : '你宜晚定，窗口里靠后的年份才是正缘落点';
    plain.push('成婚的年份给你点名：' + lstWed + '。配偶星和婚姻宫被流年引动的年份就这几个——' + zwTxt + '。成婚的窗口开在这些年，缘分到了别往外推，推过去就得等下一轮。');
    var bWed = '因为成婚的年份就看流年在适婚年纪里怎么引动配偶星和婚姻宫：流年天干透出' + mainGod + '或' + sideGod + '、流年地支合你的婚姻宫' + dayZhi + '、流年地支本气就是配偶星、再加上红鸾天喜到年，逐年打分，占上两面以上的年份一共 ' + wed.length + ' 个，所以成婚窗口照这个单子点';
    basis.push(bWed);
    meta.push({ module: '姻缘', rule: '成婚年份', source: '实现口径（法门三宫星合冲下推流年）', basis: bWed, rings: 3 });
  } else {
    tech.push('成婚年扫描（适婚窗）：无一年占上两面以上引动。（实现口径）');
    plain.push('成婚的年份给你点名：适婚的年纪里逐年扫过，配偶星透年、婚姻宫逢合的年份一个没占上两面——你的婚不靠流年硬撞，靠大运把配偶星送出来，上面显形运那一步起的十年就是窗口，年份到那步运里再细挑。');
    var bWed2 = '因为适婚年纪里逐年扫过，流年透配偶星、合婚姻宫、本气带星、红鸾天喜四种引动里占上两面以上的年份是零个，所以成婚年不硬点单个年份，改指大运的显形窗口';
    basis.push(bWed2);
    meta.push({ module: '姻缘', rule: '成婚年份', source: '实现口径（法门三宫星合冲下推流年）', basis: bWed2, rings: 2 });
  }
  if (wave.length) {
    var lstWave = wave.slice(0, 8).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、');
    tech.push('婚姻波动年扫描（' + y0 + '–' + y1 + '年）：' + wave.map(function (r) { return r[0] + '年' + r[1] + '（' + r[2].join('、') + '）'; }).join('、') + '。（实现口径：流年冲/穿/刑/绝婚姻宫）');
    plain.push('婚姻波动的年份给你点名：' + lstWave + '。这些年流年冲、穿、刑、绝你的婚姻宫，家里最容易起波澜——年份提前摆明，到点少做大决定、多让一步，波澜过去还是原来的日子。');
    var bWave = '因为婚姻的波动就看流年怎么动婚姻宫：从' + y0 + '年逐年扫到' + y1 + '年，流年地支冲、穿、刑、绝婚姻宫' + dayZhi + '的年份一共 ' + wave.length + ' 个，所以波动年照这个单子点';
    basis.push(bWave);
    meta.push({ module: '姻缘', rule: '婚姻波动年份', source: '实现口径（法门三宫坏下推流年）', basis: bWave, rings: 2 });
  } else {
    tech.push('婚姻波动年扫描（' + y0 + '–' + y1 + '年）：流年冲/穿/刑/绝婚姻宫的年份未扫出。（实现口径）');
    plain.push('婚姻波动的年份给你点名：从' + y0 + '年逐年扫到' + y1 + '年，流年冲、穿、刑、绝婚姻宫的年份一个没有。宫这一层稳，婚姻就算有摩擦也不走流年引动这条路。');
    var bWave2 = '因为从' + y0 + '年逐年扫到' + y1 + '年，流年地支跟婚姻宫' + dayZhi + '的冲、穿、刑、绝逐年对过，占上的年份是零个，所以流年这一层没有婚姻波动年可点';
    basis.push(bWave2);
    meta.push({ module: '姻缘', rule: '婚姻波动年份', source: '实现口径（法门三宫坏下推流年）', basis: bWave2, rings: 2 });
  }

  // ---- 深化·婚姻质量形态（宫/星/落点三面定形态） ----
  var starInHome = starColList.some(function (c) { return c === 'day' || c === 'hour'; });
  var starOnlyGuest = starColList.length > 0 && !starInHome;
  var quality, qualityPlain;
  if (starIsJi) {
    quality = '配偶拖累型';
    qualityPlain = '婚姻过起来是什么样，给你钉死：配偶拖累型。配偶星' + mainGod + '是你的忌神——这一位在你盘里是耗你的：钱、情绪、精力，样样往外抽。婚姻的质量坏在人上：选对人比经营重要十倍，选错了，后半生都在填坑。';
  } else if (palaceTypes.indexOf('绝') >= 0) {
    quality = '冷战型';
    qualityPlain = '婚姻过起来是什么样，给你钉死：冷战型。婚姻宫' + dayZhi + '带绝——绝主没有感情、绝情绝意。你的婚姻坏在冷上：不吵不闹，就是没话说，老死不相往来的冷法。防冷的办法只有一条：有事当天说开，绝不把话攒着过夜。';
  } else if (starOnlyGuest || YIMA_ZHI[dayZhi]) {
    quality = '聚少离多型';
    qualityPlain = '婚姻过起来是什么样，给你钉死：聚少离多型。' + (starOnlyGuest ? '配偶星' + mainGod + '只落在年月外柱（' + starColList.map(function (c) { return POS_CN[c]; }).join('、') + '），家里日时一位不见' : '婚姻宫' + dayZhi + '正坐驿马位') + '——人是往外跑的，家是聚少离多的。感情坏在距离上：一方常年在外，婚姻就靠自觉和规矩撑着。';
  } else if (!palaceBad && !starBad) {
    quality = '和睦助力型';
    qualityPlain = '婚姻过起来是什么样，给你钉死：和睦助力型。婚姻宫' + dayZhi + '坐得稳，配偶星' + mainGod + '不坏、又不是忌神——配偶这一位是帮你的：旺你、托你、关键时刻顶得上。婚姻的质量好在根上，剩下的看你自己珍惜不珍惜。';
  } else {
    quality = '磨合吵闹型';
    qualityPlain = '婚姻过起来是什么样，给你钉死：磨合吵闹型。对上「' + case5 + '」——' + (palaceBad && !starBad ? '宫坏星不坏，家里的硬件出问题，人和感情还在' : '星坏宫不坏，感情先出问题，家的架子还在') + '。日子是吵吵闹闹往前过的，吵的是事不是心，散不了，也消停不了。';
  }
  tech.push('婚姻质量形态：定为「' + quality + '」。（深化口径：宫状态＋星喜忌＋星落点）');
  plain.push(qualityPlain);
  var bQual = '因为婚姻的质量形态看三面：婚姻宫' + dayZhi + (palaceHits.length || palacePo.length ? '带伤（' + palaceHits.concat(palacePo).map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + ct[1]; }).join('、') + '）' : '坐得稳') + '，配偶星' + mainGod + (starIsJi ? '是忌神' : '不是忌神') + '、落点在' + (starColList.length ? starColList.map(function (c) { return POS_CN[c]; }).join('、') : '四柱不现') + '，三面合下来落在「' + quality + '」这一格，所以形态照这一格下';
  basis.push(bQual);
  meta.push({ module: '姻缘', rule: '婚姻质量形态·' + quality, source: '深化口径（法门三宫星三面）', basis: bQual, rings: 3 });

  // ---- 深化·离婚定断（宫星受损＋触发星，双环以上才下高危） ----
  var dvSignals = [];
  var palaceChongCols = ['year', 'month', 'hour'].filter(function (c) { return dsChongPair(zhis[c], dayZhi); });
  if (palaceChongCols.length) dvSignals.push(['夫妻宫逢冲', '婚姻宫' + dayZhi + '被' + palaceChongCols.map(function (c) { return POS_CN[c] + zhis[c]; }).join('、') + '正冲']);
  if (palaceHits.length) dvSignals.push(['夫妻宫带穿刑绝', '婚姻宫被' + palaceHits.map(function (ct) { return POS_CN[ct[0]] + zhis[ct[0]] + ct[1]; }).join('、')]);
  var starHeStems = ['year', 'month', 'hour'].filter(function (c) {
    return starStemCols.indexOf(c) < 0 && (HE_PAIR[pillars[c][0]] === mainGan || HE_PAIR[pillars[c][0]] === sideGan);
  });
  var starHeZhis = starZhis.filter(function (sz) {
    return COLS.some(function (c) { return starZhis.indexOf(zhis[c]) < 0 && dsLiuhePair(zhis[c], sz); });
  });
  if (starHeStems.length || starHeZhis.length) {
    dvSignals.push(['配偶星被合', (starHeStems.length ? '配偶星干被' + starHeStems.map(function (c) { return POS_CN[c] + pillars[c][0]; }).join('、') + '合住' : '') + (starHeZhis.length ? '配偶星落支' + starHeZhis.join('、') + '被他支合走' : '')]);
  }
  var caiPresentN = counts['正财'].stem + counts['正财'].branch + counts['偏财'].stem + counts['偏财'].branch;
  if (gender === 'M' && bijieShare >= 1.0 / 3.0 && caiPresentN > 0) dvSignals.push(['比劫夺财', '比劫账占比 ' + E._pyRound(bijieShare * 100) + '%，财星现 ' + caiPresentN + ' 处，比劫围着财星夺']);
  if (gender === 'F' && dsGodPresent(counts, '伤官') && dsGodPresent(counts, '正官', '偏官')) dvSignals.push(['伤官见官', '伤官与官星同现，伤官账 ' + fmt1(fv.scores['伤官']) + ' 分，官星账 ' + fmt1(fv.scores['正官'] + fv.scores['偏官']) + ' 分，伤官克着夫星']);
  if (case5 === '星宫同坏，其婚必败' || seg[2] !== '一段到底') dvSignals.push(['名分已带破局', '五种情况定在「' + case5 + '」、段数定在「' + seg[2] + '」']);
  if (tabooNames.indexOf('月令穿宫') >= 0 || tabooNames.indexOf('劫财合宫') >= 0) dvSignals.push(['婚姻大忌', '大忌占上：' + tabooNames.filter(function (n) { return n === '月令穿宫' || n === '劫财合宫'; }).join('、')]);
  var dvStructural = dvSignals.some(function (s) { return ['夫妻宫逢冲', '夫妻宫带穿刑绝', '配偶星被合'].indexOf(s[0]) >= 0; });
  var dvYears = [];
  var dvY0 = dayunSteps && dayunSteps.length ? Math.max(y0, dayunSteps[0].start_year - dayunSteps[0].start_age + 18) : y0;
  for (var dy = dvY0; dy <= y1; dy++) {
    var dgz = yearGanzhi(dy), dtrig = [];
    var dChong = dsChongPair(dgz[1], dayZhi);
    var dDmg = dsDamageBetween(dgz[1], dayZhi).filter(function (t) { return BAD_TYPES.indexOf(t) >= 0; });
    if (dChong) dtrig.push('流年冲夫妻宫');
    if (dDmg.length) dtrig.push('流年' + dDmg.join('、') + '夫妻宫');
    if (HE_PAIR[dgz[0]] === mainGan || HE_PAIR[dgz[0]] === sideGan) dtrig.push('流年合走配偶星');
    var dGodY = shishen(dm, dgz[0]);
    if (gender === 'M' && (dGodY === '比肩' || dGodY === '劫财')) dtrig.push('流年透' + dGodY + '夺财');
    if (gender === 'F' && dGodY === '伤官') dtrig.push('流年透伤官见官');
    if ((dChong || dDmg.length) && dtrig.length >= 2) dvYears.push([dy, dgz, dtrig]);
  }
  var divorceLevel, divorceYearsOut = dvYears.slice(0, 5).map(function (r) { return r[0]; });
  if (dvSignals.length >= 2 && dvStructural) {
    divorceLevel = '有高危';
    var dvWinTxt;
    if (dvYears.length) {
      dvWinTxt = '高危年份给你点名：' + dvYears.slice(0, 5).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') + '。这些年夫妻宫被流年冲穿、配偶星又被合走或触发星透年——宫和星在同一年里一起被引动，名分最容易在这些年断。';
    } else {
      var waveY = wave.slice(0, 3).map(function (r) { return r[0]; });
      divorceYearsOut = waveY;
      dvWinTxt = '高危年份先看婚姻波动年：' + wave.slice(0, 3).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') + '。宫被流年单点冲穿的年份就是窗口，触发星再透年的那一年最重。';
    }
    tech.push('离婚定断：有高危——信号 ' + dvSignals.length + ' 条（' + dvSignals.map(function (s) { return s[0]; }).join('、') + '），高危年 ' + (divorceYearsOut.join('、') || '无') + '。（深化口径）');
    plain.push('离婚这一条给你钉死：有离婚高危。占上的信号摆在这儿：' + dvSignals.map(function (s) { return s[0] + '（' + s[1] + '）'; }).join('；') + '。' + dvWinTxt + '话说死：这几关躲不过就要在名分上断一回，提前把财产、孩子、话都说清，比到时候撕破脸强。');
    var bDv = '因为离婚看宫和星两头加触发：你占上的信号是' + dvSignals.map(function (s) { return s[0] + '——' + s[1]; }).join('；') + '，宫星受损与触发两环都占齐了，所以下「有高危」这一断；年份是从' + dvY0 + '年（成年起）逐年扫到' + y1 + '年，夫妻宫逢冲穿、又叠上星被合走或触发星透年的年份才点名';
    basis.push(bDv);
    meta.push({ module: '姻缘', rule: '离婚定断·有高危', source: '深化口径（法门三宫星合冲＋触发星）', basis: bDv, rings: 3 });
  } else if (dvSignals.length) {
    divorceLevel = '有风险';
    var missRing = !dvStructural ? '宫和星本体没被冲、没被合走，差的是宫星受损这一环' : '信号只占一头，差的是' + (gender === 'M' ? '比劫夺财' : '伤官见官') + '这类触发星在原局成势这一环';
    var watchY = (dvYears.length ? dvYears : wave).slice(0, 3);
    divorceYearsOut = watchY.map(function (r) { return r[0]; });
    tech.push('离婚定断：有风险——信号 ' + dvSignals.length + ' 条（' + dvSignals.map(function (s) { return s[0]; }).join('、') + '），差一环：' + missRing + '。（深化口径）');
    plain.push('离婚这一条给你摆明：有风险，没到高危。占上的信号是：' + dvSignals.map(function (s) { return s[0] + '（' + s[1] + '）'; }).join('；') + '。差的那一环是：' + missRing + '——这一环没占齐，离婚先不下死断。' + (watchY.length ? '观察窗先点出来：' + watchY.map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') + '。这些年宫被流年引动，心先稳住，话别说绝。' : '流年这一层逐年扫过，宫被重引动的年份一个没有，风险只在原局这一层。'));
    var bDv2 = '因为离婚的信号逐条对过，你占上的是' + dvSignals.map(function (s) { return s[0] + '——' + s[1]; }).join('；') + '；但' + missRing + '，双环没占齐，所以只下「有风险」的提示，把差的那一环明说出来，不硬断离婚；盘面锚点：日柱' + pillars.day + '、配偶星' + mainGod + '、夫妻宫' + dayZhi;
    basis.push(bDv2);
    meta.push({ module: '姻缘', rule: '离婚定断·有风险', source: '深化口径（法门三宫星合冲＋触发星）', basis: bDv2, rings: 1, weak: true });
  } else {
    divorceLevel = '稳定';
    divorceYearsOut = [];
    tech.push('离婚定断：无信号——宫无冲穿刑绝、星不被合、无触发星成势、段数一段到底。（深化口径）');
    plain.push('离婚这一条给你钉死：没有离婚之忧，婚姻是稳的。夫妻宫' + dayZhi + '不见冲、不见穿刑绝，配偶星' + mainGod + '不被合走，' + (gender === 'M' ? '比劫不夺财' : '伤官不见官') + '，五种情况定在「' + case5 + '」、段数一段到底——离婚的信号逐条检测，一条没占上。这一格你放心。');
    var bDv3 = '因为离婚的信号逐条检测：夫妻宫' + dayZhi + '跟年、月、时三支对过，冲没有、穿刑绝没有；配偶星' + mainGod + '的干' + mainGan + '不被他干合住、落支不被合走；触发星' + (gender === 'M' ? '比劫夺财' : '伤官见官') + '不成势；段数定一段到底——四面全空，所以下「稳定、没有离婚之忧」这一断';
    basis.push(bDv3);
    meta.push({ module: '姻缘', rule: '离婚定断·稳定', source: '深化口径（法门三宫星合冲＋触发星）', basis: bDv3, rings: 2 });
  }

  plain.push('以上全是盘面。盘面如此，实情待校准。');
  basis.push('因为本章每一条断语都对着这张盘的具体配置下的：婚姻宫是' + dayZhi + '、主星' + mainGod + '是' + mainGan + '、副星' + sideGod + '是' + sideGan + '，合冲刑害逐条对过，所以最后收一句——全是盘面，实情还要跟本人对');
  var summary = { case5: case5, zaowan: zaowan, taohua: taohua, palace_bad: palaceBad, star_bad: starBad, taboos: tabooNames, segments: seg[2],
    quality: quality, divorce: divorceLevel, divorce_years: divorceYearsOut };
  return { tech: tech, plain: plain, basis: basis, meta: meta, summary: summary, case5: case5, zaowan: zaowan, taboos: tabooNames,
    show_step: firstStarStep ? firstStarStep.pillar : null, segments: seg[2], chugui_years: cy.map(function (r) { return r[0]; }) };
}

function zuozhi(pillars, dayGod, palaceHits) {
  var dm = pillars.day[0];
  var dayZhi = pillars.day[1];
  var monthZhi = pillars.month[1];
  var rel = dsBadBetween(monthZhi, dayZhi);
  var relTxt = rel.join('、');
  if (['正印', '偏印', '食神', '伤官', '比肩', '劫财'].indexOf(dayGod) >= 0) {
    if (rel.length) {
      return ['坐支意向再看一层：你坐下是' + dayGod + '，是连体，代表你自己。坐下被月令' + monthZhi + relTxt + '伤着——课上断语钉死：连体受伤，代表自己出问题。这一条占上了，自己的档次和身体都要留心。',
        '因为日支' + dayZhi + '的本气是' + dayGod + '，这一类坐支是连体、代表你自己；月支' + monthZhi + '正对它犯' + relTxt + '，连体被月令伤着，所以下「自己出问题」这一断'];
    }
    return ['坐支意向再看一层：你坐下是' + dayGod + '，是连体，代表你自己，没被月令穿刑绝伤着——自己的根是稳的。坐下的连体要去制年月的财官，制到手才是得到。',
      '因为日支' + dayZhi + '的本气是' + dayGod + '（连体，代表你自己），月支' + monthZhi + '对它没有穿刑绝，根没伤着，所以下「自己的根稳」这一断'];
  }
  if (['正财', '偏财', '正官'].indexOf(dayGod) >= 0) {
    if (palaceHits.length) {
      var types = Array.from(new Set(palaceHits.map(function (ct) { return ct[1]; }))).sort().join('、');
      return ['坐支意向再看一层：你坐下是' + dayGod + '，代表配偶。坐下的财官被' + types + '伤着——课上断语钉死：自己被骗、婚姻不好、配偶不好，三样里占上一样就是占。这一条你占上了。',
        '因为日支' + dayZhi + '的本气是' + dayGod + '，这一类坐支代表配偶；婚姻宫正被' + types + '伤着，财官坐宫受伤，所以下这一断'];
    }
    return ['坐支意向再看一层：你坐下是' + dayGod + '，代表配偶，没被穿刑绝伤着——配偶这一位在宫里坐得安稳。',
      '因为日支' + dayZhi + '的本气是' + dayGod + '（代表配偶），婚姻宫不见穿刑绝，配偶坐得稳，所以下这一断'];
  }
  if (dayGod === '偏官') {
    return ['坐支意向再看一层：你坐下是七杀。课上明说，坐下财官里七杀除外——杀坐宫另走七杀法那一路（故障预警章里单算），这一条不并进来。',
      '因为日支' + dayZhi + '的本气是偏官（七杀），坐支意向里七杀是除外的，所以这一条只摆事实、不并进财官那一路断'];
  }
  return null;
}

function marriageSegments(case5, starDuo, tabooNames, bijieShare, gender, counts, mainGod) {
  var placesN = counts[mainGod].places.length;
  var hardBreak = case5 === '星宫同坏，其婚必败' || tabooNames.indexOf('劫财合宫') >= 0 || tabooNames.indexOf('月令穿宫') >= 0;
  if (starDuo) {
    var line = '段数给你钉死：多段婚姻。星多宫多，婚多情多——主星' + mainGod + '在盘里落了 ' + placesN + ' 处，课上同型盘例三处落星断三段婚姻，你这盘的段数照落星处数对，往 ' + placesN + ' 段上走。定不下来是盘里写死的，别拿「缘分没到」骗自己。';
    return [line, '因为段数先看星多不多：你的主星' + mainGod + '在盘里落了 ' + placesN + ' 处（' + counts[mainGod].places.join('、') + '），星多宫多主婚多情多，课上的同型盘例就是三处落星断三段，所以你的段数照落星处数对，往 ' + placesN + ' 段上走', '多段'];
  }
  if (gender === 'M' && bijieShare >= 1.0 / 3.0) {
    return ['段数给你钉死：多段婚姻。比劫旺的男人，课上断语就是多婚——你的段数往二段以上走，一段走到底这四个字，你的盘里没有。',
      '因为段数再看比劫旺不旺：你比肩劫财的账占了全盘三成以上，男命比劫旺主多婚，所以段数往二段以上下', '多段'];
  }
  if (hardBreak) {
    var line2 = '段数给你钉死：一段走不到底。' + (case5 === '星宫同坏，其婚必败' ? '星宫同坏，其婚必败' : '大忌占着（' + tabooNames.join('、') + '）') + '——名分或感情中途必断一回，断了再续，段数往二段上走。第一段当功课，第二段才是正题。';
    return [line2, '因为段数看有没有必断的局：你盘里' + (case5 === '星宫同坏，其婚必败' ? case5 : '大忌占着：' + tabooNames.join('、')) + '，这种局名分或感情中途必断一回，所以段数往二段上下', '有破局'];
  }
  return ['段数给你钉死：一段到底。宫和星都没伤到必败那一步，星不杂、宫不破——婚姻就是一段走到底的格，中途的吵闹是吵闹，断不了。',
    '因为段数逐项对过：五种情况是' + case5 + '，主星' + mainGod + '只落 ' + placesN + ' 处、不杂不多，宫和星都没伤到必败那一步，也没有必断的大忌占着，所以段数下「一段到底」', '一段到底'];
}

function chugui(pillars, gender, tabooNames, taohua, palaceHits, palacePo, starDuo, kongwang, taohuaHard) {
  if (taohuaHard === undefined) taohuaHard = true;
  var hard = [], soft = [];
  tabooNames.forEach(function (n) { if (['劫财合宫', '官劫同柱', '财劫同柱'].indexOf(n) >= 0) hard.push(n); });
  if (taohua) (gender === 'F' && taohuaHard ? hard : soft).push(gender === 'F' ? '官杀两透' : '正偏财两透');
  var mt = monthType(pillars);
  if (mt[1] === '伤官') hard.push('生在伤官月');
  if (palaceHits.some(function (ct) { return ct[1] === '穿'; })) hard.push('婚姻宫被穿');
  if (palacePo.length) soft.push('婚姻宫被破');
  if (starDuo) soft.push('星多宫多');
  if (kongwang && (kongwang.by_day_pillar || []).indexOf(pillars.day[1]) >= 0) hard.push('日柱（婚姻宫）落空亡');
  if (hard.length) {
    return ['出轨这一条给你钉死：有。占上的信号摆在这儿：' + hard.join('、') + '。这一条不是吓你——盘里有，话就说到这儿。年份在下面单列，到点自己把界限划死。',
      '因为出轨的硬信号是逐条对出来的：劫财合宫、同柱大忌、两透、伤官月、宫穿、日柱空亡，你占上的是' + hard.join('、') + '，信号在盘里摆着，所以下「有」这一断'];
  }
  if (soft.length) {
    return ['出轨这一条给你钉死：出轨的硬信号没占上，桃花的口子开着：' + soft.join('、') + '。口子开着，人把持得住就不出事；把持不住，年份一冲就出事——年份在下面单列。',
      '因为出轨的硬信号逐条对过一条没占上，软信号占上的是' + soft.join('、') + '——口子开着没到出轨那一步，所以下「口子开着」这一断'];
  }
  return ['出轨这一条给你钉死：没有。劫财合宫、同柱大忌、两透、宫穿、伤官月、宫破——逐条检测，一条没占上。这一格是干净的。',
    '因为出轨的信号逐条检测：劫财合宫、同柱大忌、两透、伤官月、宫穿、宫破，硬的软的占上的都是零条，所以下「没有」这一断'];
}

function jiawai(pillars, mainGod, mainGan, sideGod, sideGan) {
  var pairs = [[mainGod, mainGan], [sideGod, sideGan]];
  for (var i = 0; i < pairs.length; i++) {
    var god = pairs[i][0], gan = pairs[i][1];
    var cols = starCols(pillars, gan);
    if (cols.length) {
      var guest = cols.filter(function (c) { return c === 'year' || c === 'month'; });
      var home = cols.filter(function (c) { return c === 'day' || c === 'hour'; });
      var pts = cols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、');
      if (guest.length && !home.length) {
        return ['家外有家这一条给你钉死：占上了。你的' + god + '星' + gan + '，只落在' + pts + '——年月为客、为家外，日时家里一位不见。星只在外面落脚，这就是家外有家的盘面，话说到这儿，不绕。',
          '因为家内家外就看配偶星落哪一柱：年月是家外、日时是家里，你的' + god + '星' + gan + '只落在' + pts + '，全在外柱、家里一位不见，星只在外面落脚，所以下「占上了」这一断'];
      }
      if (guest.length && home.length) {
        return ['家外有家这一条给你钉死：没占上。' + god + '星' + gan + '家里家外都落了点：' + pts + '。家里有星坐镇，外面那一点不算另起一个家。',
          '因为你的' + god + '星' + gan + '落点是' + pts + '，年月日时两边都有，家里有星坐镇，所以下「没占上」这一断'];
      }
      return ['家外有家这一条给你钉死：没占上。' + god + '星' + gan + '全落在' + pts + '——日时为主、为家内，星就守在家里，外头一位不落。',
        '因为你的' + god + '星' + gan + '只落在' + pts + '，全在日时家里这一边，外柱一位不落，所以下「没占上」这一断'];
    }
  }
  return ['家外有家这一条给你钉死：没占上。配偶星原局不现，星都没落点，家外有家无从谈起——全看大运把星送到哪一柱，星落外柱的运再单算。',
    '因为正副两个配偶星在四柱干支里一位都不现，星没有落点，家外有家就无从谈起，所以下「没占上」这一断'];
}

function shuxiang(dayZhi, dayPillar) {
  dayPillar = dayPillar || '';
  var heZhi = null;
  LIUHE_ZHI.forEach(function (pr) { if (pr[0] === dayZhi) heZhi = pr[1]; else if (pr[1] === dayZhi) heZhi = pr[0]; });
  var grp = null;
  SANHE_ZHI.forEach(function (g) { if (g.indexOf(dayZhi) >= 0) grp = g; });
  var others = grp.filter(function (z) { return z !== dayZhi; });
  var chongZhi = null;
  CHONG_ZHI.forEach(function (pr) { if (pr[0] === dayZhi) chongZhi = pr[1]; else if (pr[1] === dayZhi) chongZhi = pr[0]; });
  var chuanZhi = null;
  CHUAN_PAIRS.forEach(function (pr) { if (pr[0] === dayZhi) chuanZhi = pr[1]; else if (pr[1] === dayZhi) chuanZhi = pr[0]; });
  var fit = '属相给你钉死·适合：找属' + ZODIAC[heZhi] + '的——' + heZhi + '跟你的婚姻宫' + dayZhi + '是六合，课上定论六合适合婚姻；再就是属' + ZODIAC[others[0]] + '、属' + ZODIAC[others[1]] + '的，跟你同在' + grp.join('') + '三合局里，适合合作搭伙。合的属相，往一处过日子不别劲。';
  var avoid = '属相给你钉死·忌讳：属' + ZODIAC[chongZhi] + '的避开——' + chongZhi + '正冲你的婚姻宫，课上定论六冲不适合；属' + ZODIAC[chuanZhi] + '的也避开——' + chuanZhi + '穿你的婚姻宫，六害要远离。冲和穿都是往散里去的关系，别往枪口上撞。';
  var bFit = '因为适合的属相就从你的婚姻宫往外推：你的日柱是' + dayPillar + '、婚姻宫是' + dayZhi + '，跟它六合的是' + heZhi + '（属' + ZODIAC[heZhi] + '），合主亲近；跟它同在' + grp.join('') + '三合局里的还有' + others[0] + '、' + others[1] + '（属' + ZODIAC[others[0]] + '、属' + ZODIAC[others[1]] + '），同局主合拍，所以适合的照这个单子下';
  var bAvoid = '因为忌讳的属相也从婚姻宫往外推：你的日柱是' + dayPillar + '、婚姻宫是' + dayZhi + '，正冲它的是' + chongZhi + '（属' + ZODIAC[chongZhi] + '），冲主对立；穿它的是' + chuanZhi + '（属' + ZODIAC[chuanZhi] + '），穿主暗害，所以忌讳的照这个单子下';
  return [fit, avoid, bFit, bAvoid];
}

function liunianChugui(pillars, dayunSteps, mainGan, sideGan, starZhis, dayZhi) {
  var dayPillar = pillars.day;
  var rng = stepsRange(dayunSteps), y0 = rng[0], y1 = rng[1];
  var out = [];
  for (var y = y0; y <= y1; y++) {
    var gz = yearGanzhi(y);
    var gy = gz[0], yz = gz[1];
    var reasons = [];
    if (dsChongPair(yz, dayZhi)) reasons.push('婚姻宫逢冲');
    if (dsLiuhePair(yz, dayZhi)) reasons.push('婚姻宫逢合');
    if (HE_PAIR[mainGan] === gy || HE_PAIR[sideGan] === gy) reasons.push('配偶星被流年合走');
    if (starZhis.some(function (sz) { return dsChongPair(yz, sz); })) reasons.push('配偶星逢冲');
    if (gz === dayPillar) reasons.push('流年与日柱一模一样（伏吟）');
    if (reasons.length) out.push([y, gz, reasons]);
  }
  return out;
}

var HONGLUAN_M = { '子': '卯', '丑': '寅', '寅': '丑', '卯': '子', '辰': '亥', '巳': '戌', '午': '酉', '未': '申', '申': '未', '酉': '午', '戌': '巳', '亥': '辰' };
var TIANXI_M = { '子': '酉', '丑': '申', '寅': '未', '卯': '午', '辰': '巳', '巳': '辰', '午': '卯', '未': '寅', '申': '丑', '酉': '子', '戌': '亥', '亥': '戌' };

function liunianMarriage(pillars, dayunSteps, mainGan, sideGan, mainGod, sideGod, dayZhi) {
  var dm = pillars.day[0];
  if (!dayunSteps.length) return [[], []];
  var birthYear = dayunSteps[0].start_year - dayunSteps[0].start_age;
  var yearZhi = pillars.year[1];
  var hl = HONGLUAN_M[yearZhi], tx = TIANXI_M[yearZhi];
  var wed = [];
  for (var y = birthYear + 20; y <= birthYear + 42; y++) {
    var gz = yearGanzhi(y);
    var gy = gz[0], yz = gz[1];
    var score = 0, rs = [];
    if (gy === mainGan || gy === sideGan) { score += 2; rs.push('流年透' + shishen(dm, gy)); }
    if (dsLiuhePair(yz, dayZhi)) { score += 2; rs.push('流年合婚姻宫'); }
    var bg = dsBenqiShishen(dm, yz);
    if (bg === mainGod || bg === sideGod) { score += 1; rs.push('流年带' + bg); }
    if (yz === hl) { score += 1; rs.push('红鸾到年'); }
    if (yz === tx) { score += 1; rs.push('天喜到年'); }
    if (score >= 2) wed.push([y, gz, score, rs]);
  }
  wed.sort(function (a, b) { return b[2] !== a[2] ? b[2] - a[2] : a[0] - b[0]; });
  wed = wed.slice(0, 3);
  wed.sort(function (a, b) { return a[0] - b[0]; });
  var rng = stepsRange(dayunSteps), y0 = rng[0], y1 = rng[1];
  var wave = [];
  for (var y2 = y0; y2 <= y1; y2++) {
    var gz2 = yearGanzhi(y2);
    var dmg = dsDamageBetween(gz2[1], dayZhi);
    var rs2 = [];
    if (dsChongPair(gz2[1], dayZhi)) rs2.push('冲婚姻宫');
    dmg.forEach(function (t) { if (['穿', '刑', '绝'].indexOf(t) >= 0) rs2.push(t + '婚姻宫'); });
    if (rs2.length) wave.push([y2, gz2, rs2]);
  }
  return [wed, wave.slice(0, 8)];
}

// ================= 9. 六亲断事（法门五，第 115–120 张） =================
function moduleFamily(pillars, gender) {
  var dm = pillars.day[0];
  var counts = dsGodCounts(pillars);
  var pos = dsPositions(pillars);
  var tech = [], plain = [], basis = [], meta = [];
  function pick(gods, preferCols) {
    for (var i = 0; i < gods.length; i++) {
      var cs = pos.filter(function (p) { return p.shishen === gods[i]; });
      if (cs.length) {
        var decorated = cs.map(function (p, idx) {
          var k = preferCols && preferCols.indexOf(p.where) >= 0 ? preferCols.indexOf(p.where) : 9;
          return [k, idx, p];
        });
        decorated.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        return [gods[i], decorated[0][2]];
      }
    }
    return [null, null];
  }
  function fmtP(g, p) {
    if (!p) return '不现';
    return g + '（' + POS_CN[p.where] + '，' + (p.kind === '天干' ? p.gan : p.gan + '藏干') + '）';
  }
  var fa = pick(['偏财', '正财'], ['year', 'month']), faG = fa[0], faP = fa[1];
  var mo = pick(['正印', '偏印'], ['year', 'month']), moG = mo[0], moP = mo[1];
  var spMain = gender === 'M' ? '正财' : '正官';
  var sp = pick([spMain, gender === 'M' ? '偏财' : '偏官', gender === 'M' ? '正官' : '正财', gender === 'M' ? '偏官' : '偏财'], ['day', 'hour']), spG = sp[0], spP = sp[1];
  var spTurn = !!spG && (gender === 'M' ? (spG === '正官' || spG === '偏官') : (spG === '正财' || spG === '偏财'));
  var spNote = spTurn ? '（本命' + (gender === 'M' ? '财' : '官') + '星不现，按课件互补定位转看' + (gender === 'M' ? '官' : '财') + '星）' : '';
  var bj = pos.filter(function (p) { return p.shishen === '比肩'; });
  var jf = pos.filter(function (p) { return p.shishen === '劫财'; });
  tech.push('六亲定位：父亲看' + fmtP(faG, faP) + '；母亲看' + fmtP(moG, moP) + '；配偶看' + fmtP(spG, spP) + spNote + '；兄弟姐妹看比肩劫财（比肩 ' + bj.length + ' 处、劫财 ' + jf.length + ' 处）。（第115–117、119张）');
  plain.push('六亲先定位：看父亲——' + fmtP(faG, faP) + '；看母亲——' + fmtP(moG, moP) + '；看配偶——' + fmtP(spG, spP) + spNote + '；兄弟姐妹看比肩（同性）和劫财（异性），你盘里比肩 ' + bj.length + ' 处、劫财 ' + jf.length + ' 处。星落在哪一柱，就先从哪一柱读起。');
  var bLoc = '因为六亲各有定位：父亲先看偏财、没有看正财，你盘里定在' + fmtP(faG, faP) + '；母亲先看正印、没有看偏印，定在' + fmtP(moG, moP) + '；配偶看' + spMain + (spTurn ? '，本命' + (gender === 'M' ? '财' : '官') + '星不现、按互补定位转看' + (gender === 'M' ? '官' : '财') + '星' : '') + '，定在' + fmtP(spG, spP) + '；兄弟姐妹看比肩劫财。所以六亲这一章的读法照这个定位下';
  basis.push(bLoc);
  meta.push({ module: '六亲', rule: '六亲定位', source: '第115–117、119张', basis: bLoc, rings: 2 });

  var ke = [];
  var ymJfPos = pos.filter(function (p) { return p.shishen === '劫财' && (p.where === 'year' || p.where === 'month'); });
  if (ymJfPos.length) {
    var jfTxt = ymJfPos.map(function (p) { return POS_CN[p.where] + pillars[p.where] + '（' + (p.kind === '天干' ? p.gan : p.gan + '藏干') + '）'; }).join('、');
    ke.push(['克父', '父亲这一位有克：年月见劫财——劫财落在' + jfTxt + '。课上口诀：比劫在年月者主克父，父亲身体不好。这一条占上了，父亲的身体要上心。']);
    meta.push({ module: '六亲', rule: '克父', source: '第118张', basis: '年月见劫财：' + jfTxt, rings: 2 });
  }
  var ymCaiZhi = ['year', 'month'].filter(function (c) { return ['正财', '偏财'].indexOf(dsBenqiShishen(dm, pillars[c][1])) >= 0; }).length;
  var ymCaiGan = pos.some(function (p) { return ['正财', '偏财'].indexOf(p.shishen) >= 0 && (p.where === 'year' || p.where === 'month') && p.kind === '天干'; });
  if (ymCaiZhi >= 2 && ymCaiGan) {
    var caiTxt = ['year', 'month'].filter(function (c) { return ['正财', '偏财'].indexOf(dsBenqiShishen(dm, pillars[c][1])) >= 0; }).map(function (c) {
      return POS_CN[c] + pillars[c] + '本气' + dsBenqiShishen(dm, pillars[c][1]);
    }).join('、');
    ke.push(['克母', '母亲这一位有克：年月财星支里多藏——' + caiTxt + '，天干上又透出财星。课上口诀：年月财星支中藏，母不离异定早亡。支多、透干两件齐了才下这一断，你两件全占上了，母亲的身体要上心。']);
    meta.push({ module: '六亲', rule: '克母', source: '第118张', basis: '年月财星落点：' + caiTxt + '；年月干透财=' + (ymCaiGan ? 'True' : 'False'), rings: 2 });
  }
  var renAll = COLS.filter(function (c) { return pillars[c][1] === REN[dm]; });
  var renCols = renAll.filter(function (c) { return c !== 'day'; });
  if (renAll.indexOf('day') >= 0 && renCols.length) {
    var renTxt = renCols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、');
    ke.push(['克配偶', '配偶这一位有克：你日坐羊刃（日柱' + pillars.day + '就是刃' + REN[dm] + '），地支里' + renTxt + '还再见刃——课上口诀：日坐羊刃者主克配偶，配偶身体不好。这一条占上了。']);
    meta.push({ module: '六亲', rule: '克配偶', source: '第118张', basis: '日支' + pillars.day[1] + '为刃，他支再见刃：' + renTxt, rings: 2 });
  } else if (renAll.length >= 2) {
    var renTxt2 = renAll.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、');
    ke.push(['克配偶', '配偶这一位有克：地支双刃同现——' + renTxt2 + '，两处地支都是你的羊刃' + REN[dm] + '。课上口诀：不坐刃、双刃同现一样主克配偶，配偶身体不好。这一条占上了。']);
    meta.push({ module: '六亲', rule: '克配偶', source: '第118张', basis: '双刃同现（日支不在刃位）：' + renTxt2, rings: 2 });
  }
  var ymShaCang = pos.some(function (p) { return p.shishen === '偏官' && (p.where === 'year' || p.where === 'month') && p.kind === '藏干'; });
  var shaTou = counts['偏官'].stem > 0;
  var shaRoot = counts['偏官'].branch > 0;
  if (ymShaCang && shaTou && shaRoot) {
    ke.push(['克兄弟姐妹', '兄弟姐妹这一位有克：年月藏七杀、七杀又透干有根——课上口诀三件齐备才断克兄弟姐妹，你三件全占上了。']);
    meta.push({ module: '六亲', rule: '克兄弟姐妹', source: '第118张', basis: '年月藏杀＋杀透＋杀有根', rings: 3 });
  }
  var hourPy = pos.some(function (p) { return p.shishen === '偏印' && p.where === 'hour'; });
  if ((hourPy && counts['偏印'].stem + counts['偏印'].branch >= 2) || dsIsDuo(counts['偏印'])) {
    ke.push(['克子女', '子女这一位有克：时柱' + pillars.hour + '见偏印、偏印还重（落点' + counts['偏印'].places.join('、') + '）——课上口诀：时柱见偏印者主克子女。这一条占上了，子女缘要上心。']);
    meta.push({ module: '六亲', rule: '克子女', source: '第118张',
      basis: '时柱' + pillars.hour + '见偏印，偏印落点' + counts['偏印'].places.join('、') + '，计数透' + counts['偏印'].stem + '藏' + counts['偏印'].branch, rings: 2 });
  }
  if (ke.length) {
    tech.push('六亲克应：命中 ' + ke.map(function (k) { return k[0]; }).join('、') + '。（第118张）');
    ke.forEach(function (k) {
      plain.push(k[1]);
      var mb = meta.filter(function (m) { return m.rule === k[0]; });
      basis.push('因为这一条的盘面摆在这儿：' + mb[mb.length - 1].basis + '，所以「' + k[0] + '」占上了，话说在前头');
    });
  } else {
    tech.push('六亲五克（克父、克母、克配偶、克兄弟姐妹、克子女）逐条检测：无命中。（第118张）');
    var ymGods = ['year', 'month'].map(function (c) { return POS_CN[c] + pillars[c] + '是' + shishen(dm, pillars[c][0]); }).join('、');
    plain.push('六亲五克逐条检测：克父、克母、克配偶、克兄弟姐妹、克子女——一条没占上。摆明了看：年月两柱是' + ymGods + '，克父要年月见劫财、没有；克母要年月支里多藏财、天干又透财，两件没齐。六亲这一块，你盘里是干净的。');
    basis.push('因为五克逐条对过：年月是' + ymGods + '，不见劫财（克父不占）、财星没到克母的数（支多、透干两件没齐）、没日坐羊刃再见刃、也没双刃同现（克配偶不占）、年月藏杀三件不齐（克兄弟姐妹不占）、时柱偏印没到克子女的数，所以六亲五克下「全干净」这一断');
  }
  return { tech: tech, plain: plain, basis: basis, meta: meta, ke: ke.map(function (k) { return k[0]; }) };
}

function moduleChildren(pillars, gender, familyKe) {
  var dm = pillars.day[0];
  var counts = dsGodCounts(pillars);
  var pos = dsPositions(pillars);
  var tech = [], plain = [], basis = [], meta = [];
  var dGod, sGod, label;
  if (gender === 'M') { dGod = '正官'; sGod = '偏官'; label = '官杀'; }
  else { dGod = '食神'; sGod = '伤官'; label = '食伤'; }
  var dPos = pos.filter(function (p) { return p.shishen === dGod; });
  var sPos = pos.filter(function (p) { return p.shishen === sGod; });
  function loc(ps) {
    if (!ps.length) return '不现';
    var order = ['day', 'hour', 'year', 'month'];
    var decorated = ps.map(function (p, idx) { return [order.indexOf(p.where), idx, p]; });
    decorated.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    return decorated.slice(0, 3).map(function (d) { return POS_CN[d[2].where] + '（' + d[2].gan + '）'; }).join('、');
  }
  tech.push('子女星定位：' + (gender === 'M' ? '男' : '女') + '命看' + label + '——女儿看' + dGod + '，儿子看' + sGod + '。女儿星落点：' + loc(dPos) + '；儿子星落点：' + loc(sPos) + '。（第116、117张）');
  plain.push('子女先定位：' + (gender === 'M' ? '男' : '女') + '命看' + label + '。女儿看' + dGod + '，落在' + loc(dPos) + '；儿子看' + sGod + '，落在' + loc(sPos) + '。星先认清，子女缘从星和子女宫（时柱）两头读。');
  var b = '因为子女星的定位分男女：' + (gender === 'M' ? '男' : '女') + '命看' + label + '，女儿是' + dGod + '、儿子是' + sGod + '。你盘里女儿星落在' + loc(dPos) + '，儿子星落在' + loc(sPos) + '，所以子女这一章从这两个星和时柱往下读';
  basis.push(b);
  meta.push({ module: '子女', rule: '子女星定位', source: '第116、117张', basis: b, rings: 2 });
  if ((familyKe || []).indexOf('克子女') >= 0) {
    plain.push('子女这一块有一条重的：六亲章里「克子女」占上了——时柱见偏印、偏印还重。子女缘要上心，话说在前头。');
    basis.push('因为六亲五克里克子女这一条占上了：时柱见偏印、偏印计数又重，所以子女这一块单拎出来再说一遍');
    meta.push({ module: '子女', rule: '克子女呼应', source: '第118张', basis: '家庭章克子女命中', rings: 2 });
  } else {
    plain.push('子女缘的硬伤没有：克子女那一条没占上，子女星也都有落点。');
    basis.push('因为克子女那一条逐项对过没占上，女儿星' + dGod + '落在' + loc(dPos) + '、儿子星' + sGod + '落在' + loc(sPos) + '，两个子女星都有落点，所以子女缘下「没硬伤」这一断');
  }
  tech.push('（子女细断规则待补：子女个数、成就等细断课程未定版，本期不作断语。）');
  return { tech: tech, plain: plain, basis: basis, meta: meta };
}

function moduleQisha(pillars) {
  var dm = pillars.day[0];
  var counts = dsGodCounts(pillars);
  var tech = [], plain = [], basis = [], meta = [];
  if (!dsGodPresent(counts, '偏官')) {
    tech.push('七杀法：偏官（七杀）不现，本法不适用。（第129张）');
    plain.push('七杀这一法你用不上：盘里没有七杀。没有的件，不硬断。');
    basis.push('因为四柱干支逐个对过，偏官一位不现，七杀法没有对象，所以这一法下「不适用」的断');
    meta.push({ module: '七杀', rule: '七杀不现', source: '第129张', basis: '偏官不现', rings: 1, weak: true });
    return { tech: tech, plain: plain, basis: basis, meta: meta, controlled: null };
  }
  var ctrlList = qishaControl(pillars);
  var places = counts['偏官'].places.join('、');
  if (ctrlList.length) {
    var ctrl = ctrlList.join('、');
    var howMap = { '印星化杀': '印来化它——杀生印、印生身，压力变成资历和贵人',
      '食伤制杀': '食伤来制它——才华和手腕压得住这股冲劲',
      '比劫合杀': '比劫来合它——兄弟朋友替你分掉这股压',
      '羊刃合杀': '羊刃来合它——以刃合杀，冲劲有了去处' };
    var how = ctrlList.map(function (c) { return howMap[c]; }).join('；');
    tech.push('七杀法：七杀现（' + places + '），制法命中「' + ctrl + '」。（第129张）');
    plain.push('七杀在你盘里现了（' + places + '），但它有制：' + how + '。课上总纲——七杀有制化为权。有制的杀不是灾，是权柄和执行力。');
    var b = '因为七杀' + places + '在盘里现了形，再看制法：' + how + '，所以这口杀被制住了，断成权柄，不往灾上断';
    basis.push(b);
    meta.push({ module: '七杀', rule: '七杀有制·' + ctrl, source: '第129张＋补三', basis: b, rings: 2 });
    return { tech: tech, plain: plain, basis: basis, meta: meta, controlled: true };
  }
  tech.push('七杀法：七杀现（' + places + '），三制（印化、食伤制、比劫合）皆无。（第129张）');
  plain.push('七杀在你盘里现了（' + places + '），三样制法一样没有。课上口诀钉死：七杀无制，不主灾来定主贫，灾不应己应六亲。这一条占上了——压力、是非、破财，防的都是没制住的这口杀。');
  var b2 = '因为七杀' + places + '在盘里现了形，制法逐样对过：印不现（印化无）、食伤账压不过杀账又不同柱不相合（食伤制无）、比劫干跟杀干不成五合（比劫合无），三制皆无，所以下「七杀无制」这一断';
  basis.push(b2);
  meta.push({ module: '七杀', rule: '七杀无制', source: '第129张＋补三', basis: b2, rings: 2 });
  return { tech: tech, plain: plain, basis: basis, meta: meta, controlled: false };
}

var KONGWANG_TXT = {
  year: '年柱落空亡：不得祖荫、没有祖业可接，六亲缘分也薄——祖上这一份，你指望不上，全靠自己。',
  month: '月柱落空亡：父母手足的助力落空——手足缘分薄，家里帮不上忙，路要自己走。',
  day: '日柱落空亡：配偶无助、婚姻不稳定——婚姻这一块天生带空，配偶帮不上、关系稳不住，要多用心经营。',
  hour: '时柱落空亡：晚年不利、子女缘薄——老了指望子女要落空，晚景靠自己攒。'
};
var WUXING_KW_TXT = {
  '木': '木落空亡：主虚假、仁慈心打折，肝胆筋骨这一系要留心（课上对应说法）。',
  '火': '火落空亡：主虚假、礼数浮面，心与小肠、血脉这一系要留心（课上对应说法）。',
  '土': '土落空亡：主虚假，脾胃这一系要留心（课上对应说法）。',
  '金': '金落空亡：主义字打折，肺与大肠这一系要留心（课上对应说法）。',
  '水': '水落空亡：主虚假，肾与膀胱这一系要留心（课上对应说法）。'
};

function moduleKongwang(pillars, kongwang) {
  var tech = [], plain = [], basis = [], meta = [];
  if (!kongwang) return { tech: tech, plain: plain, basis: basis, meta: meta };
  var byDay = kongwang.by_day_pillar || [];
  var byYear = kongwang.by_year_pillar || [];
  var kwSet = Array.from(new Set(byDay.concat(byYear)));
  var kwSorted = kwSet.slice().sort().join('、');
  var hitCols = [];
  COLS.forEach(function (c) {
    var z = pillars[c][1];
    if (kwSet.indexOf(z) >= 0) {
      var srcs = [];
      if (byDay.indexOf(z) >= 0) srcs.push('按日柱查');
      if (byYear.indexOf(z) >= 0) srcs.push('按年柱查');
      hitCols.push([c, z, srcs.join('、')]);
    }
  });
  tech.push('空亡查法：按日柱查得空亡' + (byDay.join('、') || '无') + '，按年柱查得空亡' + (byYear.join('、') || '无') + '。（第137、154张）');
  if (hitCols.length) {
    hitCols.forEach(function (h) {
      plain.push(KONGWANG_TXT[h[0]]);
      var b = '因为' + POS_CN[h[0]] + '的' + h[1] + '正落在空亡位上（' + h[2] + '，空亡是' + kwSorted + '），落在哪一柱就断哪一宫的事，所以这一柱下这个断';
      basis.push(b);
      meta.push({ module: '空亡', rule: '空亡·' + POS_CN[h[0]], source: '第154张', basis: b, rings: 2 });
    });
    var wxSeen = [];
    byDay.forEach(function (z) {
      var w = ZHI_WUXING[ZHI.indexOf(z)];
      if (wxSeen.indexOf(w) < 0) wxSeen.push(w);
    });
    wxSeen.forEach(function (w) {
      plain.push(WUXING_KW_TXT[w]);
      var b = '因为按日柱查的空亡是' + byDay.join('、') + '，属' + w + '的空亡位占了，所以' + w + '这一行再补一条';
      basis.push(b);
      meta.push({ module: '空亡', rule: '五行空亡·' + w, source: '第158张', basis: b, rings: 2 });
    });
  } else {
    plain.push('空亡这一门全检：四柱地支逐个对过空亡位（' + kwSorted + '），一个没落上。空亡的虚和落空，你盘里没有。');
    basis.push('因为四柱地支' + COLS.map(function (c) { return pillars[c]; }).join('、') + '逐个对过空亡位' + kwSorted + '，一个没对上，所以空亡这一门下「全干净」');
    meta.push({ module: '空亡', rule: '空亡全检', source: '第154、158张', basis: '四柱无空亡', rings: 1, weak: true });
  }
  return { tech: tech, plain: plain, basis: basis, meta: meta };
}

var JISHEN_TXT = {
  '官杀': '官杀多现又为忌：课上断语——男人容易有是非官非、不顺；女人婚姻不顺、容易被家暴。这一类忌神成堆，是全盘最先要拆的雷。',
  '财星': '财星多现又为忌：课上断语——男命容易因女色破财、是非缠身；女命容易有是非、因色破财。钱和色这两样，离你远点。',
  '比劫': '比劫多现又为忌：课上断语——一生好耗、被欺骗，容易有自残行为，钱在手里存不住。合伙和借钱这两件事，你要格外狠得下心。',
  '食伤': '食伤多现又为忌：课上断语——男命容易有子女之灾、婚姻不顺；女命容易伤夫克夫，骂夫成性还克子女。嘴和情绪，是你要修的功课。',
  '印星': '印星多现又为忌：课上断语——女命容易婚姻不顺，克夫、克子女的信息都占。想得太多、管得太宽，就是这一类的病根。'
};
var JISHEN_CLASS = { '官杀': ['正官', '偏官'], '财星': ['正财', '偏财'], '比劫': ['比肩', '劫财'], '食伤': ['食神', '伤官'], '印星': ['正印', '偏印'] };

function moduleJishen(pillars) {
  var fv = dsFavor(pillars);
  var counts = dsGodCounts(pillars);
  var tech = [], plain = [], basis = [], meta = [];
  var hits = [];
  Object.keys(JISHEN_CLASS).forEach(function (cls) {
    var gods = JISHEN_CLASS[cls];
    var duoGods = gods.filter(function (g) { return dsIsDuo(counts[g]); });
    var jiGods = gods.filter(function (g) { return fv.ji[g]; });
    if (duoGods.length && jiGods.length) hits.push([cls, duoGods, jiGods]);
  });
  if (hits.length) {
    hits.forEach(function (h) {
      var cls = h[0], duoGods = h[1], jiGods = h[2];
      tech.push('- 多现为忌命中：' + cls + '类（' + duoGods.join('、') + '多现、' + jiGods.join('、') + '为忌）。（第128张）');
      var txt = JISHEN_TXT[cls];
      if (cls === '食伤' && duoGods.indexOf('伤官') >= 0) txt += '伤官多还主口舌是非、官非、冲突、车祸、手术。';
      if (cls === '食伤' && duoGods.indexOf('食神') >= 0) txt += '食神多还主多愁善感、悲伤抑郁、身带残疾。';
      plain.push(txt);
      var b = '因为多现为忌就看两条占齐没：' + cls + '里' + duoGods.join('、') + '过了「透二藏一或透一藏二」的多现门槛，' + jiGods.join('、') + '又归在忌神一边，两条占齐，所以这一类点名';
      basis.push(b);
      meta.push({ module: '忌神', rule: '多现为忌·' + cls, source: '第128张＋补一', basis: b, rings: 2 });
    });
  } else {
    tech.push('多现为忌（绝技一）全检：五类十神逐类检测，无「多现且为忌」者。（第128张）');
    plain.push('绝技一全检：官杀、财星、比劫、食伤、印星五类逐类对过——多现的没归忌、归忌的没多现，两条占齐的一类都没有。这一门，你干净。');
    basis.push('因为官杀、财星、比劫、食伤、印星五类十神逐类对过：多现要过门槛、为忌要归忌神一边，两条必须占齐，你盘里一类都没占齐，所以这一门下「干净」');
    meta.push({ module: '忌神', rule: '多现为忌全检', source: '第128张＋补一', basis: '无命中', rings: 1, weak: true });
  }
  return { tech: tech, plain: plain, basis: basis, meta: meta };
}

function moduleHanzao(pillars) {
  var mz = pillars.month[1];
  var present = {};
  COLS.forEach(function (c) {
    present[GAN_WUXING[GAN.indexOf(pillars[c][0])]] = true;
    var bg = dsBenqiShishen(pillars.day[0], pillars[c][1]);
    if (bg) present[GAN_WUXING[GAN.indexOf(dsGanOfGod(pillars.day[0], bg))]] = true;
  });
  var tech = [], plain = [], basis = [], meta = [];
  if (['亥', '子', '丑'].indexOf(mz) >= 0 && !present['木'] && !present['火']) {
    tech.push('寒命：生于' + mz + '月，干支本气五行不见木火。（第136、141张）');
    plain.push('你这是寒命：生在隆冬，满盘不见木火。课上特征：身体发凉、好幻想空想，男命事业起伏大、性子带倔，女命防小人、婚姻不利。补法一条：往木火上靠——暖色、阳光、动起来，别把自己冻在原地。');
    basis.push('因为你生在' + mz + '月（亥子丑为寒月），四柱干支本气五行逐个对过，木和火一个不见，寒气独大，所以下「寒命」这一断');
    meta.push({ module: '寒燥', rule: '寒命', source: '第136、141张', basis: basis[basis.length - 1], rings: 2 });
  } else if (['巳', '午', '未'].indexOf(mz) >= 0 && !present['金'] && !present['水']) {
    tech.push('燥命：生于' + mz + '月，干支本气五行不见金水。（第136、141张）');
    plain.push('你这是燥命：生在盛夏，满盘不见金水。课上特征：心浮气躁、急性子，男命易怒好斗、做事投机，女命这一类离婚率高。补法一条：往金水上靠——慢下来、冷静、近水，把火压下去再做决定。');
    basis.push('因为你生在' + mz + '月（巳午未为燥月），四柱干支本气五行逐个对过，金和水一个不见，燥气独大，所以下「燥命」这一断');
    meta.push({ module: '寒燥', rule: '燥命', source: '第136、141张', basis: basis[basis.length - 1], rings: 2 });
  }
  return { tech: tech, plain: plain, basis: basis, meta: meta };
}

function moduleZhifa(pillars) {
  var fv = dsFavor(pillars);
  var counts = dsGodCounts(pillars);
  var mz = pillars.month[1];
  var tech = [], plain = [], basis = [], meta = [];
  var duoRules = [
    [['正财', '偏财'], '财多用比劫：身弱财多者，多招兄弟朋友来帮身担财、一起发财'],
    [['正官', '偏官'], '官杀多用食伤：食伤来制官杀，压力才压得住'],
    [['食神', '伤官'], '食伤多用印绶：印来收食伤的锋芒'],
    [['正印', '偏印'], '印绶多用财星：财去制印，贵人才变现'],
    [['比肩', '劫财'], '比劫多用官杀：官杀来管比劫，人堆才不散']
  ];
  duoRules.forEach(function (rule) {
    var gods = rule[0], txt = rule[1];
    var dg = gods.filter(function (g) { return dsIsDuo(counts[g]); });
    if (dg.length) {
      plain.push('制法总诀对你这一条：' + txt + '。你盘里' + dg.join('、') + '过了多现门槛，这条制法就是你的解法。');
      var b = '因为制法看哪一类神多到压盘：你盘里' + dg.join('、') + '过了多现门槛（透二藏一或透一藏二），所以制法照「' + txt + '」这一条下';
      basis.push(b);
      tech.push('- 制法命中：' + dg.join('、') + '多现。（第111张）');
      meta.push({ module: '制法', rule: '制法总诀·' + dg[0] + '多', source: '第111张', basis: b, rings: 1, weak: true });
    }
  });
  if (['巳', '午', '未'].indexOf(mz) >= 0) {
    plain.push('点窍方向也给你：你生在夏月（' + mz + '月），课上口径——夏生人喜见金水，八字里有金有水就叫好八字的方向。补给往金水上靠。');
    basis.push('因为你的月柱是' + pillars.month + '、生在' + mz + '月属夏月，夏生人喜金水，所以补给方向照金水下');
    tech.push('- 夏月点窍方向：喜金水。（第28、130张）');
    meta.push({ module: '制法', rule: '夏月点窍方向', source: '第28、130张', basis: basis[basis.length - 1], rings: 1, weak: true });
  } else if (['亥', '子', '丑'].indexOf(mz) >= 0) {
    plain.push('点窍方向也给你：你生在冬月（' + mz + '月），课上口径——冬生人喜见木火，八字里有木有火就叫好八字的方向。补给往木火上靠。');
    basis.push('因为你的月柱是' + pillars.month + '、生在' + mz + '月属冬月，冬生人喜木火，所以补给方向照木火下');
    tech.push('- 冬月点窍方向：喜木火。（第28、130张）');
    meta.push({ module: '制法', rule: '冬月点窍方向', source: '第28、130张', basis: basis[basis.length - 1], rings: 1, weak: true });
  }
  return { tech: tech, plain: plain, basis: basis, meta: meta };
}

var CHUAN_PAIRS = [['子', '未'], ['丑', '午'], ['寅', '巳'], ['卯', '辰'], ['申', '亥'], ['酉', '戌']];

// ================= 10. 本人意外关口（深化：夭折之险正面定断） =================
function moduleLifeRisk(pillars, dayunSteps) {
  var dm = pillars.day[0];
  var fv = dsFavor(pillars);
  var counts = dsGodCounts(pillars);
  var zhis = {};
  COLS.forEach(function (c) { zhis[c] = pillars[c][1]; });
  var tech = [], plain = [], basis = [], meta = [];
  var renZhi = REN[dm], luZhi = LU[dm], monthZhi = pillars.month[1];
  var renCols = COLS.filter(function (c) { return zhis[c] === renZhi; });
  var renChongCols = COLS.filter(function (c) { return renCols.indexOf(c) < 0 && dsChongPair(zhis[c], renZhi); });
  var luCols = COLS.filter(function (c) { return zhis[c] === luZhi; });
  var luChongCols = COLS.filter(function (c) { return luCols.indexOf(c) < 0 && dsChongPair(zhis[c], luZhi); });
  var monthChongCols = ['year', 'day', 'hour'].filter(function (c) { return dsChongPair(zhis[c], monthZhi); });
  var shaPresent = counts['偏官'].stem + counts['偏官'].branch > 0;
  var shaCtrl = shaPresent ? qishaControl(pillars) : [];
  var signals = [];
  if (renCols.length && renChongCols.length) signals.push(['羊刃逢冲', '羊刃' + renZhi + '落在' + renCols.map(function (c) { return POS_CN[c]; }).join('、') + '，被' + renChongCols.map(function (c) { return POS_CN[c] + zhis[c]; }).join('、') + '正冲——刃是极刚之物，逢冲主血光意外']);
  if (shaPresent && !shaCtrl.length && !fv.strong) signals.push(['七杀攻身无制', '七杀现于' + counts['偏官'].places.join('、') + '，印化、食伤制、比劫合三制皆无，身又弱，杀直接攻身']);
  if (luCols.length && luChongCols.length) signals.push(['禄位逢冲（用神之根被拔）', '日主之禄' + luZhi + '落在' + luCols.map(function (c) { return POS_CN[c]; }).join('、') + '，被' + luChongCols.map(function (c) { return POS_CN[c] + zhis[c]; }).join('、') + '冲走——禄是养命之根，根被拔动']);
  if (monthChongCols.length) signals.push(['提纲逢冲', '月令提纲' + monthZhi + '被' + monthChongCols.map(function (c) { return POS_CN[c] + zhis[c]; }).join('、') + '正冲——提纲是全盘总纲，纲被冲动']);
  var binglinYears = [];
  (dayunSteps || []).forEach(function (s) {
    for (var yy = s.start_year; yy <= s.start_year + 9; yy++) {
      if (yearGanzhi(yy) === s.pillar && dsChongPair(yearGanzhi(yy)[1], monthZhi)) binglinYears.push(yy);
    }
  });
  if (binglinYears.length) signals.push(['岁运并临冲提纲', '岁运并临之年' + binglinYears.join('、') + '，流年与大运同柱，又正冲提纲' + monthZhi]);
  var rngR = stepsRange(dayunSteps || []), ry0 = rngR[0], ry1 = rngR[1];
  function stepPillarAt(y) {
    var found = null;
    (dayunSteps || []).forEach(function (s) { if (y >= s.start_year && y <= s.start_year + 9) found = s.pillar; });
    return found;
  }
  var winYears = [], singleYears = [];
  for (var y = ry0; y <= ry1; y++) {
    var gz = yearGanzhi(y), trig = [];
    if (renCols.length && dsChongPair(gz[1], renZhi)) trig.push('流年冲羊刃' + renZhi);
    if (luCols.length && dsChongPair(gz[1], luZhi)) trig.push('流年冲禄位' + luZhi);
    if (dsChongPair(gz[1], monthZhi)) trig.push('流年冲提纲' + monthZhi);
    if (stepPillarAt(y) === gz) trig.push('岁运并临');
    if (shaPresent && !shaCtrl.length && shishen(dm, gz[0]) === '偏官') trig.push('流年透七杀攻身');
    if (trig.length >= 2) winYears.push([y, gz, trig]);
    else if (trig.length === 1) singleYears.push([y, gz, trig]);
  }
  var level, yearsOut = [];
  if (signals.length >= 2) {
    level = '有此险';
    var winTxt;
    if (winYears.length) {
      yearsOut = winYears.slice(0, 6).map(function (r) { return r[0]; });
      winTxt = '高危年份给你点名：' + winYears.slice(0, 6).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') + '。这些年两样以上的引动撞在一起：冲刃、冲禄、冲提纲、岁运并临、杀透年——关口就在这些年。';
    } else if (singleYears.length) {
      yearsOut = singleYears.slice(0, 3).map(function (r) { return r[0]; });
      winTxt = '年份这一层逐年扫过，两样引动同年的年份没有，单点引动的年份先点出来：' + singleYears.slice(0, 3).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') + '。原局的险在，流年只单点引动，窗口就压在这几年。';
    } else {
      winTxt = '年份这一层从' + ry0 + '年逐年扫到' + ry1 + '年，冲刃冲禄冲提纲的年份一个没有——原局带险，流年不引动，险就压在原局这一层，换运交界的年份自己多留神。';
    }
    tech.push('本人意外关口定断：有此险——强信号 ' + signals.length + ' 条（' + signals.map(function (s) { return s[0]; }).join('、') + '）。（深化口径）');
    plain.push('本人意外夭折这一条给你钉死：有此险，正面回答你。占上的强信号摆在这儿：' + signals.map(function (s) { return s[0] + '（' + s[1] + '）'; }).join('；') + '。' + winTxt + '把话说清：这是高危窗口和命理依据，不是定数——窗口年不碰险事、不逞强、不疲劳驾驶、不做高危运动，关口就是关口，避得开。');
    var bRisk = '因为本人意外关口看五条强信号：羊刃逢冲、七杀攻身无制、禄位逢冲、提纲逢冲、岁运并临冲提纲，你占上的是' + signals.map(function (s) { return s[0] + '——' + s[1]; }).join('；') + '，两条以上占齐，双环印证成立，所以正面下「有此险」这一断；年份是从' + ry0 + '年逐年扫到' + ry1 + '年，两样引动同年的年份才点名';
    basis.push(bRisk);
    meta.push({ module: '故障', rule: '本人意外关口·有此险', source: '深化口径（子平羊刃/七杀/禄位/提纲）', basis: bRisk, rings: 3 });
  } else if (signals.length === 1) {
    level = '有风险提示';
    var missParts = [];
    if (!(renCols.length && renChongCols.length)) missParts.push('羊刃' + (renCols.length ? '在盘但不逢冲' : '不现'));
    if (!(shaPresent && !shaCtrl.length && !fv.strong)) missParts.push(shaPresent ? '七杀有制（' + shaCtrl.join('、') + '）攻不了身' : '七杀不现');
    if (!(luCols.length && luChongCols.length)) missParts.push('禄位' + (luCols.length ? '在盘不逢冲' : '不现'));
    if (!monthChongCols.length) missParts.push('提纲不逢冲');
    if (!binglinYears.length) missParts.push('无岁运并临冲提纲');
    var watchTxt = singleYears.length ? '单点引动的年份先点出来当观察窗：' + singleYears.slice(0, 3).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') + '。' : '流年这一层逐年扫过，单点引动的年份也没有。';
    yearsOut = singleYears.slice(0, 3).map(function (r) { return r[0]; });
    tech.push('本人意外关口定断：风险提示——强信号只占 1 条（' + signals[0][0] + '）。（深化口径）');
    plain.push('本人意外夭折这一条给你摆明：有风险提示，没到定断那一步。占上的只有一条：' + signals[0][0] + '（' + signals[0][1] + '）。差的那一环摆明：' + missParts.join('；') + '——第二条强信号没占上，双环不齐，夭折之险不下死断。' + watchTxt);
    var bRisk2 = '因为五条强信号逐条对过，只占上' + signals[0][0] + '一条：' + signals[0][1] + '；其余四条是' + missParts.join('；') + '，双环没占齐，所以只下风险提示、把差的那一环明说，不硬断夭折';
    basis.push(bRisk2);
    meta.push({ module: '故障', rule: '本人意外关口·风险提示', source: '深化口径（子平羊刃/七杀/禄位/提纲）', basis: bRisk2, rings: 1, weak: true });
  } else {
    level = '无此忧';
    var shaTxt0 = shaPresent ? '七杀有制（' + shaCtrl.join('、') + '），攻不了身' : '七杀不现，无杀攻身';
    tech.push('本人意外关口定断：无此忧——羊刃不见冲、' + shaTxt0 + '、禄位提纲皆稳、无岁运并临冲提纲。（深化口径）');
    plain.push('本人意外夭折这一条给你钉死：没有，一生无夭折之忧。羊刃' + renZhi + (renCols.length ? '在盘里，但没有一个地支冲它' : '不在盘里') + '；' + shaTxt0 + '；禄位' + luZhi + (luCols.length ? '坐得稳，不逢冲' : '不现，另走它路') + '；提纲' + monthZhi + '不被冲；大运流年同柱冲提纲的年份逐年扫过，一个没有。五条强信号全空，依据就是这五条。');
    var bRisk3 = '因为五条强信号逐条检测：羊刃' + renZhi + (renCols.length ? '落在' + renCols.map(function (c) { return POS_CN[c]; }).join('、') + '，冲它的地支一个没有' : '不现') + '；' + shaTxt0 + '；禄位' + luZhi + (luCols.length ? '落在' + luCols.map(function (c) { return POS_CN[c]; }).join('、') + '，不逢冲' : '不现') + '；提纲' + monthZhi + '跟年、日、时三支对过，冲它的一个没有；岁运并临又冲提纲的年份是零个——五条全空，所以下「无此忧」这一断';
    basis.push(bRisk3);
    meta.push({ module: '故障', rule: '本人意外关口·无此忧', source: '深化口径（子平羊刃/七杀/禄位/提纲）', basis: bRisk3, rings: 2 });
  }
  return { tech: tech, plain: plain, basis: basis, meta: meta,
    summary: { level: level, years: yearsOut, signals: signals.map(function (s) { return s[0]; }) } };
}

function runDuanshi(pan) {
  var pillars = pan.pillars;
  var gender = pan.input.gender;
  var steps = pan.dayun.steps;
  var steps1 = runSteps(pillars);
  var out = {};
  out.rizhu = moduleRizhu(pillars);
  out.xingge = moduleXingge(pillars, gender);
  out.zhiduan = moduleZhiduan(pillars);
  out.month = moduleMonth(pillars);
  out.lu = moduleLu(pillars);
  out.wealth = moduleWealth(pillars, steps, gender);
  out.dayun_marks = dayunWealthMarks(pillars, steps);
  out.career = moduleCareer(pillars, gender);
  out.marriage = moduleMarriage(pillars, gender, steps, pan.kongwang || null);
  var fam = moduleFamily(pillars, gender);
  out.family = fam;
  out.children = moduleChildren(pillars, gender, fam.ke);
  out.qisha = moduleQisha(pillars);
  out.kongwang = moduleKongwang(pillars, pan.kongwang || null);
  out.jishen = moduleJishen(pillars);
  out.hanzao = moduleHanzao(pillars);
  out.risk = moduleLifeRisk(pillars, steps);
  out.zhifa = moduleZhifa(pillars);
  out.steps1_result = steps1[0].result;
  out.steps2_result = steps1[1].result;
  return out;
}

  // ---------------- 合盘（双人互动断事，与 src/rules/hepan.py 逐项同口径） ----------------
  var HP_SHENG = { '木': '火', '火': '土', '土': '金', '金': '水', '水': '木' };
  var HP_KE = { '木': '土', '土': '水', '水': '火', '火': '金', '金': '木' };
  var HP_CHONG_GAN = [['甲', '庚'], ['乙', '辛'], ['丙', '壬'], ['丁', '癸']];
  var HP_TAOHUA = {};
  [[['申', '子', '辰'], '酉'], [['寅', '午', '戌'], '卯'],
   [['巳', '酉', '丑'], '午'], [['亥', '卯', '未'], '子']].forEach(function (pr) {
    pr[0].forEach(function (z) { HP_TAOHUA[z] = pr[1]; });
  });
  function hpWx(gan) { return E.GAN_WUXING[E.GAN.indexOf(gan)]; }
  function hpSigned(n) { return (n >= 0 ? '+' : '') + n; }
  function hpSpouseGods(pillars, gender) {
    var counts = dsGodCounts(pillars);
    var primary = gender === 'M' ? ['正财', '偏财'] : ['正官', '偏官'];
    var fallback = gender === 'M' ? ['正官', '偏官'] : ['正财', '偏财'];
    if (primary.every(function (g) { return counts[g].stem + counts[g].branch === 0; })) {
      return { main: fallback[0], side: fallback[1], fallback: true };
    }
    return { main: primary[0], side: primary[1], fallback: false };
  }
  function hpStarVisibility(pillars, starGan) {
    var stemCols = ['year', 'month', 'hour'].filter(function (c) { return pillars[c].charAt(0) === starGan; });
    var sit = E.CANGGAN[pillars.day.charAt(1)].some(function (cg) { return cg[0] === starGan; });
    var cang = [];
    COLS.forEach(function (c) {
      var z = pillars[c].charAt(1);
      if (cang.indexOf(z) < 0 && E.CANGGAN[z].some(function (cg) { return cg[0] === starGan; })) cang.push(z);
    });
    return { stemCols: stemCols, sit: sit, cang: cang };
  }
  function hpXiJiWuxing(pillars) {
    var dm = pillars.day.charAt(0), fv = dsFavor(pillars);
    var xiWx = {}, jiWx = {};
    Object.keys(fv.xi).forEach(function (g) { xiWx[hpWx(dsGanOfGod(dm, g))] = 1; });
    Object.keys(fv.ji).forEach(function (g) { jiWx[hpWx(dsGanOfGod(dm, g))] = 1; });
    return { xi: xiWx, ji: jiWx, fv: fv };
  }
  function hpTopWuxing(pillars) {
    var ws = scoreWangshai(pillars), sums = {}, order = [];
    ws.ledger.forEach(function (e) {
      var w = hpWx(e['干']);
      if (!(w in sums)) { sums[w] = 0; order.push(w); }
      sums[w] += e['得分'];
    });
    var top = order[0];
    order.forEach(function (w) { if (sums[w] > sums[top]) top = w; });
    var stemsWx = {};
    ['year', 'month', 'hour'].forEach(function (c) { stemsWx[hpWx(pillars[c].charAt(0))] = 1; });
    var monthBenqiWx = ZHI_WUXING[E.ZHI.indexOf(pillars.month.charAt(1))];
    return { top: top, score: sums[top], visible: !!stemsWx[top] || top === monthBenqiWx };
  }
  function hpSectionTiangan(pa, pb, codeA, codeB) {
    var da = pa.day.charAt(0), db = pb.day.charAt(0);
    var wa = hpWx(da), wb = hpWx(db);
    var tech = [], plain = [], meta = [], rel, score;
    if (HE_PAIR[da] === db) {
      rel = '天合'; score = 2;
      tech.push('日干关系：' + codeA + '与' + codeB + '天干五合（' + da + db + '合）。（第114、124张）');
      plain.push('日干这一层先钉死：' + codeA + '的' + da + '与' + codeB + '的' + db + '，天干五合。课上「得到」的四种形式，头一条就是天干五合。这是天生往一处凑的组合，两个人对上眼是盘里写好的。');
    } else if (HP_CHONG_GAN.some(function (pr) { return (pr[0] === da && pr[1] === db) || (pr[0] === db && pr[1] === da); })) {
      rel = '相冲'; score = -2;
      var crasher = HP_KE[wa] === wb ? da : db;
      tech.push('日干关系：' + codeA + '与' + codeB + '天干相冲（' + da + db + '相冲），' + crasher + '克' + (crasher === da ? db : da) + '。（第53、75张）');
      plain.push('日干这一层先钉死：' + da + '与' + db + '两个日主正面对冲。冲是明面上的顶牛——脾气、主意都往对立面站，谁也不服谁。这一层带硬刺。');
    } else if (wa === wb) {
      rel = '同气'; score = 1;
      tech.push('日干关系：' + da + '、' + db + '同属' + wa + '行，同气相比。（第75、97张）');
      plain.push('日干这一层：两个日主同属' + wa + '行，同气连枝。九大关系里这是「比」——脾气底色像，像同门同宗。好处是懂彼此，坏处是犟起来一个样，谁也不让谁。');
    } else if (HP_SHENG[wa] === wb) {
      rel = '相生'; score = 1;
      tech.push('日干关系：' + da + '（' + wa + '）生' + db + '（' + wb + '）。（第75、97张）');
      plain.push('日干这一层：' + da + '生' + db + '。总原则一句——八字喜生合。生的一方天然愿意付出、托着对方，受生的一方占便宜。这一层是顺的。');
    } else if (HP_SHENG[wb] === wa) {
      rel = '相生'; score = 1;
      tech.push('日干关系：' + db + '（' + wb + '）生' + da + '（' + wa + '）。（第75、97张）');
      plain.push('日干这一层：' + db + '生' + da + '。总原则一句——八字喜生合。生的一方天然愿意付出、托着对方，受生的一方占便宜。这一层是顺的。');
    } else if (HP_KE[wa] === wb) {
      rel = '相克'; score = -1;
      tech.push('日干关系：' + da + '（' + wa + '）克' + db + '（' + wb + '）。（第75、97张）');
      plain.push('日干这一层：' + da + '克' + db + '。课上核心一句——克者为病。克的一方管得紧、压得住，被克的一方受约束。这一层带刺。');
    } else {
      rel = '相克'; score = -1;
      tech.push('日干关系：' + db + '（' + wb + '）克' + da + '（' + wa + '）。（第75、97张）');
      plain.push('日干这一层：' + db + '克' + da + '。课上核心一句——克者为病。克的一方管得紧、压得住，被克的一方受约束。这一层带刺。');
    }
    meta.push({ module: '合盘·日干关系', rule: rel, source: '第53、75、97、114、124张',
                basis: '日干 ' + da + ' 与 ' + db + ' 判为' + rel + '，计分 ' + hpSigned(score) + '（实现口径）' });
    return { tech: tech, plain: plain, meta: meta, rel: rel, score: score };
  }
  var HP_GONG_BAD_PLAIN = {
    '穿': '犯穿。穿者为祸——课上断宫被穿：经常吵吵闹闹，重者婚外情、吵架、离婚。这一条占上了，话先放这儿。',
    '刑': '犯刑。刑者为灾——课上断宫被刑：容易受伤、付出多得不到回报。这一条占上了，委屈账会记在心里。',
    '破': '犯破。课上断宫被破：吵吵闹闹、口舌不断，容易破婚、容易有第三者插足。这一条占上了，外面的口子要堵死。',
    '绝': '犯绝。课上断宫被绝：没有感情、绝情绝意，严重老死不相往来。这一条占上了，冷起来比吵还伤。'
  };
  function hpSectionGong(pa, pb) {
    var za = pa.day.charAt(1), zb = pb.day.charAt(1);
    var tech = [], plain = [], meta = [], goods = [], bads = [];
    if (za === zb) {
      tech.push('婚姻宫对撞：两人日支同为' + za + '，相比同气。（第98张）');
      plain.push('婚姻宫这一层：两个人坐下同是' + za + '，相比同气。过的是一种日子，底色相同——这一层不帮忙也不使坏，定局看其余几层。');
      meta.push({ module: '合盘·婚姻宫', rule: '相比', source: '第98张', basis: '日支同为' + za + '，计分 0（实现口径）' });
      return { tech: tech, plain: plain, meta: meta, score: 0, goods: goods, bads: bads, rel: '相比' };
    }
    var goodPts = 0;
    var isLiuhe = pairIn(LIUHE_ZHI, za, zb);
    var ju = null;
    SANHE_ZHI.forEach(function (grp) { if (grp.indexOf(za) >= 0 && grp.indexOf(zb) >= 0) ju = grp.join(''); });
    if (isLiuhe) {
      goodPts = 2; goods.push('婚姻宫六合');
      tech.push('婚姻宫对撞：' + za + '与' + zb + '地支六合。（第98张）');
      plain.push('婚姻宫这一层钉死：' + za + '与' + zb + '六合。第98张那张图把话说明了——六合是适合婚姻的配对。两个人的家，先天就往一处合。');
      meta.push({ module: '合盘·婚姻宫', rule: '六合', source: '第98张', basis: za + zb + '六合，计分 +2（实现口径）' });
    } else if (ju) {
      goodPts = 1; goods.push('婚姻宫半合');
      tech.push('婚姻宫对撞：' + za + '与' + zb + '同属' + ju + '局，半合。（第98、114张）');
      plain.push('婚姻宫这一层：' + za + '与' + zb + '同在' + ju + '局里，半合。合的力量有，没满格——是往一处靠的局，靠得多紧，看后面几层。');
      meta.push({ module: '合盘·婚姻宫', rule: '半合', source: '第98、114张', basis: za + zb + '同局半合，计分 +1（实现口径）' });
    }
    var isChong = pairIn(CHONG_ZHI, za, zb);
    if (isChong) {
      bads.push('婚姻宫相冲');
      tech.push('婚姻宫对撞：' + za + '与' + zb + '地支六冲。（第98张）');
      plain.push('婚姻宫这一层钉死：' + za + '冲' + zb + '，正面对冲。第98张图把六冲列在不适合婚姻合作那一格。两个人的家往一处放，先天就带顶撞。');
      meta.push({ module: '合盘·婚姻宫', rule: '六冲', source: '第98张', basis: za + zb + '六冲，计分 -2（实现口径）' });
    }
    var dmg = dsDamageBetween(za, zb);
    dmg.forEach(function (t) {
      plain.push('婚姻宫还带一条：' + za + '与' + zb + HP_GONG_BAD_PLAIN[t]);
      tech.push('婚姻宫对撞附项：' + za + '与' + zb + '犯' + t + '。（第63、64张）');
      bads.push('婚姻宫犯' + t);
      meta.push({ module: '合盘·婚姻宫', rule: '犯' + t, source: '第63、64张', basis: za + zb + '犯' + t + '，计分 -1（实现口径）' });
    });
    var badPts = (isChong ? 2 : 0) + dmg.length;
    var score = goodPts - Math.min(badPts, 3);
    if (!isLiuhe && !ju && !isChong && !dmg.length) {
      tech.push('婚姻宫对撞：' + za + '与' + zb + '无合无冲、无穿刑破绝。（第63、64、98张）');
      plain.push('婚姻宫这一层干净：' + za + '与' + zb + '不合不冲，不穿不刑不破不绝。两个宫各坐各的，不帮忙也不使坏——这一层中性，定局看别的层。');
      meta.push({ module: '合盘·婚姻宫', rule: '无关系', source: '第63、64、98张', basis: za + zb + '无关系，计分 0' });
    }
    var rel = isLiuhe ? '六合' : (ju ? '半合' : (isChong ? '六冲' : (dmg.length ? '犯' + dmg.join('') : '无关系')));
    return { tech: tech, plain: plain, meta: meta, score: score, goods: goods, bads: bads, rel: rel };
  }
  function hpXingDir(px, py, xl, yl, gx) {
    var sg = hpSpouseGods(px, gx);
    var ss = shishen(px.day.charAt(0), py.day.charAt(0));
    var starName = gx === 'M' ? '妻星' : '夫星';
    var pos, score, plain1;
    if (ss === sg.main) {
      pos = '正位'; score = 1;
      plain1 = yl + '本人就是' + xl + '的' + starName + '本尊。' + xl + '盘里代表配偶的那个字，不藏不躲，就是' + yl + '的日主' + py.day.charAt(0) + '。星落到人身上，这一条满格。';
    } else if (ss === sg.side) {
      pos = '副位'; score = 0;
      plain1 = yl + '占的是' + xl + '的副星——' + sg.side + '（情人星）那一位。课上定版：正星是正配，偏星是情人位。落在这一位上，关系先天带一层不正，名分这一关要过硬。';
    } else {
      pos = '非配偶星'; score = 0;
      plain1 = yl + '对' + xl + '而言是' + ss + '，不是' + xl + '的配偶星。配偶这一格，' + yl + '本人没对上号——这一项不靠天生对位，靠后面几层凑。';
    }
    return { pos: pos, score: score, plain1: plain1, mainGod: sg.main, sideGod: sg.side, fallback: sg.fallback, ss: ss };
  }
  function hpSectionXing(pa, pb, genderA, genderB) {
    var tech = [], plain = [], meta = [], dirs = [];
    [{ px: pa, py: pb, gx: genderA, gy: genderB, xl: '你', yl: '对方' },
     { px: pb, py: pa, gx: genderB, gy: genderA, xl: '对方', yl: '你' }].forEach(function (cfg) {
      var d = hpXingDir(cfg.px, cfg.py, cfg.xl, cfg.yl, cfg.gx);
      dirs.push(d);
      var sgY = hpSpouseGods(cfg.py, cfg.gy);
      var pyMainGan = dsGanOfGod(cfg.py.day.charAt(0), sgY.main);
      var vis = hpStarVisibility(cfg.py, pyMainGan);
      var starNameY = cfg.gy === 'M' ? '妻星' : '夫星';
      var visTxt;
      if (vis.stemCols.length) visTxt = '透干在' + vis.stemCols.map(function (c) { return POS_CN[c]; }).join('、');
      else if (vis.sit) visTxt = '不透干，坐支' + cfg.py.day.charAt(1) + '里藏着';
      else if (vis.cang.length) visTxt = '不透干，只藏在' + vis.cang.join('、') + '里';
      else visTxt = '透干无、坐支无、四支藏干也无，星不现';
      tech.push('配偶星互照·' + cfg.xl + '看' + cfg.yl + '：' + cfg.py.day.charAt(0) + '日主对' + cfg.xl + '为' + d.ss +
        '（' + (cfg.gx === 'M' ? '男看财' : '女看官') + '主星' + d.mainGod + '）；' + cfg.yl + '盘里' + starNameY +
        '（' + sgY.main + '）' + visTxt + '。（第59、61张）');
      plain.push(cfg.xl + '看' + cfg.yl + '，先说人对不对号：' + d.plain1);
      if (vis.stemCols.length) {
        plain.push('再看' + cfg.yl + '盘里的配偶星：' + starNameY + '透出来了，落在' +
          vis.stemCols.map(function (c) { return POS_CN[c]; }).join('、') +
          '。星显形的人，缘分是明着来的——' + cfg.xl + '在' + cfg.yl + '那儿的位置，摆在明面上。');
      } else if (vis.sit) {
        plain.push('再看' + cfg.yl + '盘里的配偶星：' + starNameY + '不透干，藏在坐支' + cfg.py.day.charAt(1) +
          '里。星藏在宫里的人，缘分是贴身的——人就在身边这一格藏着。');
      } else if (vis.cang.length) {
        plain.push('再看' + cfg.yl + '盘里的配偶星：' + starNameY + '不透干，只藏在' + vis.cang.join('、') +
          '里。星藏着的人，缘分是暗着来的，要等运把星送出来。');
      } else {
        plain.push('再看' + cfg.yl + '盘里的配偶星：' + starNameY + '一个都不现。这一格在' + cfg.yl +
          '盘里是空的——缘分先天信号弱，全看大运往里送。');
      }
      meta.push({ module: '合盘·配偶星互照', rule: cfg.xl + '看' + cfg.yl + '·' + d.pos, source: '第59、61、67张',
                  basis: cfg.py.day.charAt(0) + '日主对' + cfg.xl + '十神为' + d.ss + '，主星' + d.mainGod + '判' + d.pos +
                    '，计分 ' + hpSigned(d.score) + '；' + cfg.yl + '配偶星' + sgY.main + '显隐：' + visTxt + '（实现口径）' });
    });
    var score = dirs.reduce(function (s, d) { return s + d.score; }, 0);
    var both = dirs.every(function (d) { return d.pos === '正位'; });
    if (both) score += 1;
    var goods = both ? ['配偶星双向对号'] : (dirs.some(function (d) { return d.pos === '正位'; }) ? ['配偶星对号一向'] : []);
    return { tech: tech, plain: plain, meta: meta, score: score, dirs: dirs, both_zheng: both, goods: goods };
  }
  function hpSectionXiyong(pa, pb) {
    var tech = [], plain = [], meta = [], goods = [], bads = [], score = 0;
    [{ px: pa, py: pb, xl: '你', yl: '对方' },
     { px: pb, py: pa, xl: '对方', yl: '你' }].forEach(function (cfg) {
      var xj = hpXiJiWuxing(cfg.px);
      var tw = hpTopWuxing(cfg.py);
      var xiList = Object.keys(xj.xi).sort().join('、');
      var jiList = Object.keys(xj.ji).sort().join('、');
      var verdict, dscore;
      if (!tw.visible) {
        verdict = '旺而不显'; dscore = 0;
        plain.push('补这一层看' + cfg.xl + '：' + cfg.yl + '盘里最旺的是' + tw.top + '行，旺而不显——没透干、没坐月令本气。这一层不作数，跳过。');
      } else if (xj.xi[tw.top]) {
        verdict = '互补'; dscore = 1; goods.push(cfg.yl + '补' + cfg.xl);
        plain.push('补这一层' + cfg.xl + '占上了：' + cfg.yl + '盘里最旺的' + tw.top + '行透干显形，正好是' + cfg.xl +
          '的喜用。' + cfg.yl + '旺的，就是' + cfg.xl + '缺的——在一块儿，' + cfg.xl + '借' + cfg.yl + '的势。');
      } else if (xj.ji[tw.top]) {
        verdict = '互耗'; dscore = -1; bads.push(cfg.yl + '耗' + cfg.xl);
        plain.push('耗这一层' + cfg.xl + '占上了：' + cfg.yl + '盘里最旺的' + tw.top + '行，落在' + cfg.xl +
          '的忌神里。' + cfg.yl + '越旺，' + cfg.xl + '越被耗——在一块儿，' + cfg.yl + '得势' + cfg.xl + '吃力。');
      } else {
        verdict = '不相干'; dscore = 0;
        plain.push('补这一层看' + cfg.xl + '：' + cfg.yl + '最旺的' + tw.top + '行，既不在' + cfg.xl + '的喜用里，也不在忌里。帮不上，也耗不着。');
      }
      score += dscore;
      tech.push('喜用互补·' + cfg.xl + '：' + cfg.xl + '喜用五行' + xiList + '、忌神五行' + jiList + '；' +
        cfg.yl + '最旺五行' + tw.top + '（' + (tw.visible ? '显' : '不显') + '），判' + verdict + '。（第72张）');
      meta.push({ module: '合盘·喜用互补', rule: cfg.xl + '向·' + verdict, source: '第72张',
                  basis: cfg.xl + '喜用' + xiList + '/忌' + jiList + '；' + cfg.yl + '最旺' + tw.top + '行显=' + tw.visible +
                    '，计分 ' + hpSigned(dscore) + '（实现口径）' });
    });
    return { tech: tech, plain: plain, meta: meta, score: score, goods: goods, bads: bads };
  }
  function hpSectionTaohua(pa, pb) {
    var tech = [], plain = [], meta = [];
    [{ px: pa, py: pb, xl: '你', yl: '对方' },
     { px: pb, py: pa, xl: '对方', yl: '你' }].forEach(function (cfg) {
      var thSet = {};
      thSet[HP_TAOHUA[cfg.px.year.charAt(1)]] = 1;
      thSet[HP_TAOHUA[cfg.px.day.charAt(1)]] = 1;
      var thList = Object.keys(thSet).sort().join('、');
      var hits = [];
      if (thSet[cfg.py.day.charAt(1)]) hits.push('日支' + cfg.py.day.charAt(1));
      if (thSet[cfg.py.year.charAt(1)]) hits.push('年支' + cfg.py.year.charAt(1));
      tech.push('桃花互涉·' + cfg.xl + '：' + cfg.xl + '桃花位' + thList + '；' + cfg.yl + '年支' +
        cfg.py.year.charAt(1) + '、日支' + cfg.py.day.charAt(1) + '，' +
        (hits.length ? '命中 ' + hits.join('、') : '未命中') + '。（三合局第114张，咸池位传统定版）');
      if (hits.length) {
        plain.push('桃花报盘面：' + cfg.xl + '的桃花位在' + thList + '。' + cfg.yl + '的' + hits.join('、') +
          '正好坐在这位上——' + cfg.yl + '本人就站在' + cfg.xl + '的桃花位上。这一条口子是开着的。');
      } else {
        plain.push('桃花报盘面：' + cfg.xl + '的桃花位在' + thList + '。' + cfg.yl + '的年支、日支都不沾这位。这一条口子是关着的。');
      }
      meta.push({ module: '合盘·桃花互涉', rule: cfg.xl + '向·' + (hits.length ? '命中' : '未命中'),
                  source: '第114张（三合局）＋咸池位传统定版',
                  basis: cfg.xl + '桃花位' + thList + '；' + cfg.yl + '命中 ' + (hits.length ? JSON.stringify(hits) : '无') +
                    '（实现口径：咸池位按三合局定版）' });
    });
    plain.push('桃花一项只报盘面。盘面如此，实情待校准。');
    return { tech: tech, plain: plain, meta: meta, score: 0 };
  }
  var HP_BANDS = [[5, '天作之合'], [3, '合'], [1, '合多于冲'], [0, '合冲参半'], [-2, '冲多于合'], [-99, '硬冲']];
  function hpBandOf(score) {
    for (var i = 0; i < HP_BANDS.length; i++) { if (score >= HP_BANDS[i][0]) return HP_BANDS[i][1]; }
    return '硬冲';
  }
  function runHepan(panA, panB) {
    var pa = panA.pillars, pb = panB.pillars;
    var codeA = panA._codename || '甲方', codeB = panB._codename || '乙方';
    var tg = hpSectionTiangan(pa, pb, codeA, codeB);
    var gg = hpSectionGong(pa, pb);
    var xx = hpSectionXing(pa, pb, panA.input.gender, panB.input.gender);
    var xy = hpSectionXiyong(pa, pb);
    var th = hpSectionTaohua(pa, pb);
    var score = tg.score + gg.score + xx.score + xy.score;
    var band = hpBandOf(score);
    var goods = (tg.score > 0 ? ['日干' + tg.rel] : []).concat(gg.goods, xx.goods, xy.goods);
    var bads = (tg.score < 0 ? ['日干' + tg.rel] : []).concat(gg.bads, xy.bads);
    if (xx.dirs.some(function (d) { return d.pos === '副位'; })) bads.push('配偶星占副位');
    var ga = panA.input.gender === 'M' ? '男' : '女';
    var gb = panB.input.gender === 'M' ? '男' : '女';
    var tech = [
      '合盘双方：' + codeA + '（' + ga + '）' + pa.year + ' ' + pa.month + ' ' + pa.day + ' ' + pa.hour +
        '，日主' + pa.day.charAt(0) + '；' + codeB + '（' + gb + '）' + pb.year + ' ' + pb.month + ' ' + pb.day + ' ' + pb.hour +
        '，日主' + pb.day.charAt(0) + '。',
      '总断计分：日干 ' + hpSigned(tg.score) + '、婚姻宫 ' + hpSigned(gg.score) + '、配偶星 ' + hpSigned(xx.score) +
        '、喜用 ' + hpSigned(xy.score) + '，合计 ' + hpSigned(score) + ' 分，定档「' + band + '」。（计分口径见元数据）'
    ];
    var plain = [
      '总断先钉死：这一对，定档「' + band + '」。合不合、冲不冲，五层全摆完再下这句话——日干' + tg.rel +
        '、婚姻宫' + gg.rel + '、配偶星' + (xx.both_zheng ? '双向对号' : '未双向对号') + '、喜用' +
        (xy.goods.length ? '有互补' : (xy.bads.length ? '有互耗' : '不相干')) + '，账就是这么算出来的。',
      '合在哪：' + (goods.length ? goods.join('；') : '五层逐层看完，硬合的点一个没占上') + '。',
      '冲在哪：' + (bads.length ? bads.join('；') : '五层逐层看完，硬冲的点一个没占上') + '。'
    ];
    var meta = [{ module: '合盘·总断', rule: band, source: '第53、59–69、72、75、97、98、114、124张',
                  basis: '计分：日干' + hpSigned(tg.score) + '＋婚姻宫' + hpSigned(gg.score) + '＋配偶星' + hpSigned(xx.score) +
                    '＋喜用' + hpSigned(xy.score) + '＝' + hpSigned(score) +
                    '；分档线 >=5 天作之合/3 合/1 合多于冲/0 合冲参半/-2 冲多于合/其余硬冲（实现口径）' }];
    var verdict = { tech: tech, plain: plain, meta: meta, score: score, band: band, goods: goods, bads: bads };
    return { verdict: verdict, tiangan: tg, gong: gg, xing: xx, xiyong: xy, taohua: th };
  }


  // ---------------- 点选问答「问星衡」（与 src/rules/wenda.py 逐条镜像） ----------------
  // 五源互参在规则层内部裁决完再出，对外一个声音、一条断语＋一段依据；
  // 出处与裁决只进 meta，不进页面。JS 侧 moduleWealth 不带流年扫描与官非命中，
  // 此处按 Python _liunian_wealth/_guanfei 同口径补齐 wdLiunianWealth/wdGuanfeiHit，
  // 供问答内部使用（不改既有 moduleWealth 输出）。婚姻显形运、五种情况、早晚、
  // 大忌名单取 moduleMarriage 的 summary 并在问答内按 Python 口径补算 show_step。
  var WD_NOT_LEARNED = '这题还没学会。规则没覆盖到的地方，一个字不编——等学会了再答你。';
  var WD_QUESTIONS = [
    { id: 'job_change', group: '事业', text: '今年能不能换工作' },
    { id: 'startup', group: '事业', text: '今年适不适合创业' },
    { id: 'partner', group: '事业', text: '能不能跟人合伙' },
    { id: 'direction', group: '事业', text: '适合去哪个方向发展' },
    { id: 'love_when', group: '感情', text: '对象什么时候出现' },
    { id: 'love_taohua', group: '感情', text: '今年桃花旺不旺' },
    { id: 'love_result', group: '感情', text: '这段感情能不能成' },
    { id: 'wealth_year', group: '财运', text: '今年财运怎么样' },
    { id: 'wealth_rich', group: '财运', text: '哪年发财' },
    { id: 'wealth_lose', group: '财运', text: '哪年会破财' },
    { id: 'lend', group: '财运', text: '今年能不能借钱给人' },
    { id: 'buyhouse', group: '财运', text: '今年适不适合买房' },
    { id: 'health', group: '安心', text: '身体今年要注意什么' },
    { id: 'lawsuit', group: '安心', text: '今年有没有官非麻烦' },
    { id: 'guanfei_rich', group: '安心', text: '这辈子有没有官非破财' }
  ];
  var WD_QMAP = {};
  WD_QUESTIONS.forEach(function (q) { WD_QMAP[q.id] = q; });
  var WD_DIR_OF_WX = { '木': '东边', '火': '南边', '土': '本地和中部', '金': '西边', '水': '北边' };
  var WD_AVOID_DIR = { '木': '正东', '火': '正南', '土': '东北、西南', '金': '正西', '水': '正北' };
  var WD_WX_ORGAN = {
    '木': '肝胆和免疫这一路（眼睛也算在里头）',
    '火': '心脏和血液这一路',
    '土': '脾胃和消化这一路',
    '金': '呼吸这一路（鼻子、喉咙、皮肤也算）',
    '水': '泌尿这一路'
  };
  var WD_HEALTH_COMBOS = [
    [['申', '亥'], '穿', '排泄系统、肝胆、腰上都容易出问题；亥要是落在时柱被穿，男的注意男科和腰，女的注意妇科'],
    [['子', '未'], '穿', '排泄、心脏、血液、子宫、脾胃都容易不好'],
    [['丑', '午'], '穿', '容易心慌、心悸，心脑血管这一路要留心，还有突发性的毛病'],
    [['酉', '戌'], '穿', '肺上、哮喘、呼吸系统、皮肤容易出问题，还有突发意外'],
    [['卯', '辰'], '穿', '胃上容易出问题，胃溃疡、胃炎这一路'],
    [['寅', '巳'], '穿', '呼吸系统容易出问题，也连着情绪、肝和视力'],
    [['寅', '亥'], '合', '神经系统、三高、风湿这一路；男的容易阳痿，女的容易宫寒'],
    [['辰', '酉'], '合', '胰腺、胆囊、胃粘膜、血管、肝上的慢性毛病'],
    [['寅', '酉'], '绝', '容易有血光，肝胆也容易有问题'],
    [['申', '卯'], '绝', '容易有车祸、意外，开刀动手术这一路，路上要当心'],
    [['子', '巳'], '绝', '身体内部的毛病、心脑血管这一路'],
    [['午', '亥'], '绝', '身体内部的毛病、心脑血管这一路']
  ];
  var WD_HEALTH_TAIL = '以上为命理对应说法，不是医学诊断；如有身体不适，请以正规医疗机构的意见为准。';
  var WD_CHONG_ZHI = CHONG_ZHI;

  function wdYearGanzhi(y) {
    var idx = ((y - 4) % 60 + 60) % 60;
    return E.GAN.charAt(idx % 10) + E.ZHI.charAt(idx % 12);
  }
  function wdChongPair(a, b) {
    return WD_CHONG_ZHI.some(function (pr) {
      return (pr[0] === a && pr[1] === b) || (pr[0] === b && pr[1] === a);
    });
  }
  function wdStepsRange(steps) {
    if (!steps.length) return [0, -1];
    return [steps[0].start_year, steps[steps.length - 1].start_year + 9];
  }
  function wdMonthType(pillars) {
    var dm = pillars.day.charAt(0);
    var god = dsBenqiShishen(dm, pillars.month.charAt(1));
    var t;
    if (god === '正印' || god === '偏印') t = '印绶月';
    else if (god === '比肩' || god === '劫财') t = '比劫月';
    else if (god === '正官' || god === '偏官') t = '官杀月';
    else if (god === '正财' || god === '偏财') t = '财月';
    else t = '食伤月';
    return [t, god];
  }
  function wdQishaControl(pillars) {
    var dm = pillars.day.charAt(0);
    var counts = dsGodCounts(pillars);
    var scores = dsFavor(pillars).scores;
    var out = [];
    function present() {
      for (var i = 0; i < arguments.length; i++) {
        var c = counts[arguments[i]];
        if (c.stem + c.branch > 0) return true;
      }
      return false;
    }
    if (present('正印', '偏印')) out.push('印星化杀');
    var shaGan = dsGanOfGod(dm, '偏官');
    var ssOk = false;
    if (present('食神', '伤官')) {
      if (scores['食神'] + scores['伤官'] > scores['偏官']) ssOk = true;
      else {
        var stems = {};
        ['year', 'month', 'hour'].forEach(function (c) { stems[c] = pillars[c].charAt(0); });
        COLS.forEach(function (col) {
          var pair = {};
          if (col !== 'day') pair[shishen(dm, pillars[col].charAt(0))] = 1;
          pair[dsBenqiShishen(dm, pillars[col].charAt(1))] = 1;
          if ((pair['食神'] || pair['伤官']) && pair['偏官']) ssOk = true;
        });
        ['食神', '伤官'].forEach(function (g) {
          var gg = dsGanOfGod(dm, g);
          var inStems = Object.keys(stems).some(function (k) { return stems[k] === gg; });
          var shaIn = Object.keys(stems).some(function (k) { return stems[k] === shaGan; });
          if (inStems && shaIn && HE_PAIR_DS[gg] === shaGan) ssOk = true;
        });
      }
    }
    if (ssOk) out.push('食伤制杀');
    var stems2 = {};
    ['year', 'month', 'hour'].forEach(function (c) { stems2[c] = pillars[c].charAt(0); });
    var heOk = false;
    ['比肩', '劫财'].forEach(function (g) {
      var gg = dsGanOfGod(dm, g);
      var inStems = Object.keys(stems2).some(function (k) { return stems2[k] === gg; });
      var shaIn = Object.keys(stems2).some(function (k) { return stems2[k] === shaGan; });
      if (inStems && shaIn && HE_PAIR_DS[gg] === shaGan) heOk = true;
    });
    if (heOk) out.push('比劫合杀');
    else if (COLS.some(function (c) { return pillars[c].charAt(1) === REN[dm]; })) out.push('羊刃合杀');
    return out;
  }
  function wdLiunianWealth(pillars, steps, fv, counts) {
    var dm = pillars.day.charAt(0);
    var caiGans = [dsGanOfGod(dm, '正财'), dsGanOfGod(dm, '偏财')];
    var caiZhis = COLS.map(function (c) { return pillars[c].charAt(1); })
      .filter(function (z) { return caiGans.some(function (g) { return dsZhiHasGan(z, g); }); });
    var caiN = counts['正财'].stem + counts['正财'].branch + counts['偏财'].stem + counts['偏财'].branch;
    var strong = fv.strong;
    var rng = wdStepsRange(steps), y0 = rng[0], y1 = rng[1];
    var rich = [], poor = [];
    for (var y = y0; y <= y1; y++) {
      var gz = wdYearGanzhi(y), gy = gz.charAt(0), yz = gz.charAt(1);
      var gGod = shishen(dm, gy), zGod = dsBenqiShishen(dm, yz);
      var caiArrive = gGod === '正财' || gGod === '偏财' || zGod === '正财' || zGod === '偏财';
      // 藏干带财补漏（2026-12-31 晚实证，与 PY _liunian_wealth 逐字同口径）：流年
      // 支藏干本气/中气含财星、且当年有生财链引动（流年干、支本气或支藏干本气/
      // 中气见食伤来生所藏之财）时，同样算财到，仍走身担得起的同一道门。
      var topCang = E.CANGGAN[yz].slice(0, 2);
      var hiddenCai = topCang.some(function (cg) { return ['正财', '偏财'].indexOf(shishen(dm, cg[0])) >= 0; });
      var chainHit = ['食神', '伤官'].indexOf(gGod) >= 0 || ['食神', '伤官'].indexOf(zGod) >= 0 ||
        topCang.some(function (cg) { return ['食神', '伤官'].indexOf(shishen(dm, cg[0])) >= 0; });
      if (hiddenCai && chainHit) caiArrive = true;
      var support = ['正印', '偏印', '比肩', '劫财'].indexOf(gGod) >= 0 || ['正印', '偏印', '比肩', '劫财'].indexOf(zGod) >= 0;
      var bijieArrive = gGod === '比肩' || gGod === '劫财' || zGod === '比肩' || zGod === '劫财';
      if (caiArrive && (strong || support)) {
        rich.push(y);
      }
      var reasons = [];
      if (bijieArrive && caiN > 0) reasons.push('比劫夺财');
      if (caiZhis.some(function (cz) { return wdChongPair(yz, cz); })) reasons.push('财星逢冲');
      if (caiArrive && !strong && !support) reasons.push('财来压身');
      if (reasons.length) poor.push(y);
    }
    return { rich: rich, poor: poor };
  }
  function wdBadBetween(a, b) {
    return dsDamageBetween(a, b).filter(function (t) { return t === '穿' || t === '刑' || t === '绝'; });
  }
  function wdGuanfeiHit(pillars, steps, gender, fv, counts) {
    var dm = pillars.day.charAt(0);
    var hit = false;
    ['正官', '偏官'].forEach(function (g) {
      if (dsIsDuo(counts[g]) && fv.ji[g]) hit = true;
    });
    if (dsIsDuo(counts['伤官'])) hit = true;
    var mt = wdMonthType(pillars)[0];
    if (mt === '官杀月') {
      var caiSteps = steps.filter(function (s) {
        return ['正财', '偏财'].indexOf(shishen(dm, s.pillar.charAt(0))) >= 0 ||
               ['正财', '偏财'].indexOf(dsBenqiShishen(dm, s.pillar.charAt(1))) >= 0;
      });
      if (caiSteps.length) hit = true;
    }
    if (gender === 'M' && E.GAN.indexOf(dm) % 2 === 1) {
      var zgGan = dsGanOfGod(dm, '正官');
      var partner = HE_PAIR_DS[dm];
      if (partner === zgGan) {
        var zgZhis = COLS.map(function (c) { return pillars[c].charAt(1); })
          .filter(function (z) { return dsZhiHasGan(z, zgGan); });
        var hurt = zgZhis.some(function (z) {
          return COLS.some(function (c) { return pillars[c].charAt(1) !== z && wdBadBetween(z, pillars[c].charAt(1)).length > 0; });
        }) || !!fv.ji['正官'];
        if (hurt && counts['正官'].stem + counts['正官'].branch > 0) hit = true;
      }
    }
    var pg = counts['偏官'];
    if (pg.stem + pg.branch > 0 && wdQishaControl(pillars).length === 0) hit = true;
    return hit;
  }
  function wdCurStep(steps, year) {
    for (var i = 0; i < steps.length; i++) {
      var s = steps[i];
      var end = (i + 1 < steps.length) ? steps[i + 1].start_year - 1 : s.start_year + 9;
      if (s.start_year <= year && year <= end) return s;
    }
    return null;
  }
  function wdStepDesc(s) { return s.pillar + '运（' + s.start_year + '到' + (s.start_year + 9) + '年）'; }
  function wdLn(pillars, year) {
    var gz = wdYearGanzhi(year), g = gz.charAt(0), z = gz.charAt(1);
    var dm = pillars.day.charAt(0);
    var chong = {};
    COLS.forEach(function (c) { chong[c] = wdChongPair(z, pillars[c].charAt(1)); });
    return { gz: gz, gan: g, zhi: z, gan_god: shishen(dm, g), zhi_god: dsBenqiShishen(dm, z), chong: chong };
  }
  function wdTagsOf(marks, step) {
    if (!step) return [];
    for (var i = 0; i < marks.length; i++) {
      if (marks[i].pillar === step.pillar && marks[i].start_year === step.start_year) return marks[i].tags;
    }
    return [];
  }
  function wdXiJiWx(fv, dm) {
    var xi = {}, ji = {};
    TEN_GODS.forEach(function (g) {
      var w = GAN_WUXING[E.GAN.indexOf(dsGanOfGod(dm, g))];
      if (fv.xi[g]) xi[w] = 1; else ji[w] = 1;
    });
    return [xi, ji];
  }
  function wdAns(qid, verdict, basis, rule, sources, ruling, conflict) {
    var q = WD_QMAP[qid];
    return { id: qid, question: q.text, group: q.group, status: '断语',
             verdict: verdict, basis: basis,
             meta: [{ module: '问答', rule: rule, sources: sources, ruling: ruling,
                      conflict: conflict || '', basis: basis }] };
  }
  function wdNotLearned(qid, why) {
    var q = WD_QMAP[qid] || { text: '', group: '' };
    return { id: qid, question: q.text, group: q.group, status: '没学会',
             verdict: WD_NOT_LEARNED, basis: '',
             meta: [{ module: '问答', rule: '无覆盖', sources: [], ruling: '',
                      conflict: '', basis: why || '五源无一覆盖' }] };
  }
  function wdShowStep(pillars, gender, steps) {
    var dm = pillars.day.charAt(0);
    var counts = dsGodCounts(pillars);
    var primary = gender === 'M' ? ['正财', '偏财'] : ['正官', '偏官'];
    var fallback = gender === 'M' ? ['正官', '偏官'] : ['正财', '偏财'];
    var use = primary;
    if (primary.every(function (g) { return counts[g].stem + counts[g].branch === 0; })) use = fallback;
    var mainGan = dsGanOfGod(dm, use[0]), sideGan = dsGanOfGod(dm, use[1]);
    for (var i = 0; i < steps.length; i++) {
      var s = steps[i];
      if (s.start_age < 16) continue;
      var g = s.pillar.charAt(0), z = s.pillar.charAt(1);
      if (g === mainGan || g === sideGan || dsZhiHasGan(z, mainGan) || dsZhiHasGan(z, sideGan)) return s;
    }
    return null;
  }
  function wdCtx(pan, year) {
    var pillars = pan.pillars, gender = pan.input.gender, steps = pan.dayun.steps;
    var fv = dsFavor(pillars), counts = dsGodCounts(pillars);
    var marriage = moduleMarriage(pillars, gender, steps);
    var lnw = wdLiunianWealth(pillars, steps, fv, counts);
    return {
      pan: pan, pillars: pillars, gender: gender, steps: steps, fv: fv, counts: counts,
      dm: pillars.day.charAt(0), year: year, ln: wdLn(pillars, year),
      step: wdCurStep(steps, year),
      wealth: { rich_years: lnw.rich, poor_years: lnw.poor,
                guanfei: wdGuanfeiHit(pillars, steps, gender, fv, counts) },
      marriage: { case5: marriage.summary.case5, zaowan: marriage.summary.zaowan,
                  taboos: marriage.summary.taboos,
                  show_step: (function () { var s = wdShowStep(pillars, gender, steps); return s ? s.pillar : null; })() },
      career: moduleCareer(pillars, gender),
      marks: dayunWealthMarks(pillars, steps),
      zhiduan_hits: dsFullZhiduan(pillars).hits,
      showStepObj: wdShowStep(pillars, gender, steps)
    };
  }
  function wdPresent(counts) {
    for (var i = 1; i < arguments.length; i++) {
      var c = counts[arguments[i]];
      if (c && c.stem + c.branch > 0) return true;
    }
    return false;
  }

  // ---------- 1. 今年能不能换工作 ----------
  function wdQJobChange(C) {
    var p = C.pillars, ln = C.ln, dm = C.dm;
    var mz = p.month.charAt(1);
    var step = C.step;
    var changeStep = null;
    C.steps.forEach(function (s) { if (s.start_year === C.year) changeStep = s; });
    var guanYear = ln.gan_god === '正官' || ln.gan_god === '偏官' || ln.zhi_god === '正官' || ln.zhi_god === '偏官';
    var yimaYear = !!YIMA_ZHI[ln.zhi];
    var chongMonth = ln.chong.month;
    var guanXi = !!C.fv.xi['正官'] || !!C.fv.xi['偏官'];
    var stepGuan = step && (['正官', '偏官'].indexOf(shishen(dm, step.pillar.charAt(0))) >= 0 ||
                            ['正官', '偏官'].indexOf(dsBenqiShishen(dm, step.pillar.charAt(1))) >= 0);
    var gz = ln.gz, yr = C.year;
    if (changeStep) {
      var v = '今年能换，而且是必须换的一年。' + yr + '年正赶上你换大运——' + wdStepDesc(changeStep) +
        '接班，运一换，原来的位子就坐不住了，与其被动挪，不如主动换。换的时候照' +
        (guanYear ? '官星到位的平台' : '新运的路数') + '走，别在原地打转。';
      var b = '为什么这么断：大运十年一换，你今年正站在换运的口子上——' + wdStepDesc(changeStep) +
        '从今年起接班。人在换运年，工作、位子、环境本来就要跟着翻一遍，这是盘上写死的节奏，不是你坐不住。' +
        '再看今年的流年：' + yr + '年是' + gz + '年，天干对你是' + ln.gan_god + '、地支本气是' + ln.zhi_god + '，' +
        (chongMonth ? '月柱的' + mz + '又被流年' + ln.zhi + '正冲，事业宫也跟着动，动象加倍'
                    : '月柱的事业宫没被冲坏，换得稳') +
        '。三样对下来，今年换工作是顺势，硬留才是逆势。';
      return wdAns('job_change', v, b, '换运年＋流年盘面',
        ['子平·运年交接（换运必动）', '课程·运年总纲（第肆部捌）', '盲派·宾主（月柱为宾位）'],
        '子平', '课程未给换运年细则，以子平运年交接口径主断');
    }
    if (chongMonth && (guanYear || yimaYear)) {
      var v2 = '今年能换，换就趁今年。流年' + ln.zhi + '正冲你月柱的' + mz +
        '——月柱是你干活的位子，位子被冲动，就是要挪窝的信号；' +
        (guanYear ? '官星又一起到了，新位子是往正规、往上升的路上走'
                  : '流年支' + ln.zhi + '又是驿马位，主走动、主远方，换去外地、外派更顺') +
        '，动了有下家接得住。这种年不动，明年想动都没这个口子。';
      var b2 = '为什么这么断：先看冲——今年流年是' + gz + '年，地支' + ln.zhi + '跟你月支' + mz +
        '正冲，月柱管的就是事业和位子，位子被流年冲开，不动也得动。再看接应——' +
        (guanYear ? '流年干支带上了官星（' + (ln.gan_god === '正官' || ln.gan_god === '偏官' ? ln.gan_god : ln.zhi_god) +
          '），官星就是新单位、新职级，动完有位子等着'
          : '流年支是驿马位，驿马主动，动身就有路') +
        '。冲是动因、接应是去处，两样都齐，所以断你今年能换，换的时候把新位子落实了再撒手。';
      return wdAns('job_change', v2, b2, '流年冲月柱＋官星/驿马接应',
        ['课程·运年总纲', '子平·流年冲月令事业宫', '盲派·驿马主动'], '课程', '');
    }
    if (chongMonth) {
      var v3 = '今年位子有动象，但接应弱：换可以换，先把下家落实了再动，裸辞不行。' +
        '流年' + ln.zhi + '正冲你的事业宫' + mz + '，动象是真的；官星和驿马都没跟上，跳出去容易悬空。';
      var b3 = '为什么这么断：流年' + ln.zhi + '跟你月支' + mz +
        '相冲，事业宫确实被冲动了——动象这一条占上了。但再看接应：今年流年干支里官星不现，' +
        '驿马（寅申巳亥）也不在流年支上，动了之后接你的力量没跟上。所以断成这样：不是不能换，' +
        '是不能先跳再找，顺序反了就吃亏。';
      return wdAns('job_change', v3, b3, '流年冲月柱（动象有、接应弱）',
        ['课程·运年总纲', '子平·流年冲月令'], '课程', '');
    }
    if (guanYear && guanXi) {
      var which = (ln.gan_god === '正官' || ln.gan_god === '偏官') ? '天干' + ln.gan_god : '地支本气' + ln.zhi_god;
      var v4 = '今年能换，而且换得值。官星是你的喜神，今年流年正把官星送到你面前——' +
        '往正规平台、往有职级的位置换，这一年换对了，后面十年都受益。';
      var b4 = '为什么这么断：先看你的喜忌——你身在强的一边，喜克泄耗，官星正是你的喜神，' +
        '喜神到位之年做事就顺。今年流年' + gz + '，' + which + '现形，官星送到；再看事业宫，' +
        '月支' + mz + '今年没被流年冲坏，换得稳。官星是喜、宫又稳，所以断你今年换得值，换就往上换。';
      return wdAns('job_change', v4, b4, '流年官星为喜到位',
        ['课程·喜神到位则顺（应用层第六步）', '子平·官星流年'], '课程', '');
    }
    if (stepGuan) {
      var v5 = '今年不用急着换。你这步大运' + wdStepDesc(step) + '本身就带官星——位子是在往上走的运里，' +
        '留在现平台熬资历，比跳出去重起炉灶划算。真要换，也只换平台不换行当。';
      var b5 = '为什么这么断：分两层看。今年流年这一层：流年' + gz + '跟月支' + mz + '不冲不合，官星也不在流年现形，' +
        '没有非动不可的信号。大运这一层：' + wdStepDesc(step) + '的干支带官星（' +
        (['正官', '偏官'].indexOf(shishen(dm, step.pillar.charAt(0))) >= 0 ? step.pillar.charAt(0) : step.pillar.charAt(1)) +
        '），你正走在靠位子、靠职级往上走的十年里。这步运的红利在熬，不在跳。所以今年的断法是守位子，不折腾。';
      return wdAns('job_change', v5, b5, '大运带官（守位）',
        ['子平·大运官星', '课程·运年总纲'], '子平', '');
    }
    var v6 = '今年不能换。流年跟你的事业宫不冲不合，官星不现，运也没换——今年动位子，' +
      '动的是白动：新地方不会比现在强，还得从头熬资历。先把今年守过去。';
    var b6 = '为什么这么断：换工作看三个信号——换没换运、事业宫冲没冲、官星到没到，逐个对过：' +
      '大运还在' + (step ? wdStepDesc(step) : '当前大运') + '里没换挡；今年流年' + gz + '跟月支' + mz +
      '不冲不合，事业宫安安静静；流年干支里官星也不现形（天干是' + ln.gan_god + '、地支本气是' + ln.zhi_god +
      '）。三个信号一个没占上，今年就没有动的由头，硬换就是拿资历换空气。所以断你今年守，不换。';
    return wdAns('job_change', v6, b6, '换工三信号全检无一命中（守）',
      ['课程·运年总纲', '子平·流年与月令关系'], '课程', '');
  }

  // ---------- 2. 今年适不适合创业 ----------
  function wdQStartup(C) {
    var ln = C.ln, counts = C.counts, fv = C.fv;
    var step = C.step;
    var tags = wdTagsOf(C.marks, step);
    var ss = wdPresent(counts, '食神', '伤官');
    var cai = wdPresent(counts, '正财', '偏财');
    var yearCai = ['正财', '偏财'].indexOf(ln.gan_god) >= 0 || ['正财', '偏财'].indexOf(ln.zhi_god) >= 0;
    var hitsTxt = C.career.hits.map(function (h) { return h[0]; });
    var boss = hitsTxt.some(function (t) { return t.indexOf('当老板') >= 0; });
    var ssPlaces = counts['食神'].places.concat(counts['伤官'].places).slice(0, 3).join('、');
    var caiPlaces = counts['正财'].places.concat(counts['偏财'].places).slice(0, 3).join('、');
    if (tags.indexOf('财来压身') >= 0) {
      var v = '今年不适合创业，钉死。你现在走的是财来压身的运——财压在身上、身又担不动，' +
        '这种年份自己开摊子，投进去的钱就是替别人攒经验。先上班、先补身，创业等运翻篇再说。';
      var b = '为什么这么断：创业看两样——手里有没有生财的工具，身担不担得动财。' +
        '你原局财星落在' + (caiPlaces || '盘里') + '，财是不缺；可你旺衰定档' + fv.ws.verdict +
        '、身在弱的一边，眼下这步运' + wdStepDesc(step) + '干支全是财星当值，' +
        '运里的财直接往身上压。身担不动财的人创业，盘面写得很直白：钱进来多少，漏出去多少。' +
        '所以今年断你不开摊，先把身补起来。';
      return wdAns('startup', v, b, '财来压身之运（担不动）',
        ['课程·法门九三情况（第112–114张）', '盲派·体用（身为体、财为用，用压体）'], '课程', '');
    }
    if (ss && cai && fv.strong && (tags.indexOf('财运高点') >= 0 || yearCai || boss)) {
      var v2 = '今年适合创业，就今年起。食伤生财的路在你盘里是通的，身又担得动，' +
        (tags.indexOf('财运高点') >= 0 ? '眼下这步运还是财运高点' : '今年流年又把财星送到了') +
        '——这种年份不开，等于把送上门的钱往外推。干法照盘里钉死的路走：' +
        (hitsTxt.length ? hitsTxt.slice(0, 2).join('、') : '靠手艺、口才、点子直接变现') + '。';
      var b2 = '为什么这么断：创业的体用在你盘里是成套的——食伤是你的工具，落在' + ssPlaces +
        '；财星是工具要打的猎物，落在' + caiPlaces + '。工具有、猎物有，食伤生财的做功是成的。' +
        '再看身：你旺衰定档' + fv.ws.verdict + '、身在强的一边，担得动财；' +
        (tags.indexOf('财运高点') >= 0 ? '眼下' + wdStepDesc(step) + '干支带财、又是担得起的运，标记就是财运高点'
                                       : '今年流年' + ln.gz + '干支带财星，财送到了眼前') +
        '。体强、用顺、时又对，三样占齐，所以断你今年就起，不要等。';
      return wdAns('startup', v2, b2, '食伤生财做功成＋身强担财＋时至',
        ['盲派·做功（食伤生财）', '课程·食伤生财不受控（第105、121张）', '课程·法门九担财'],
        '盲派', '课程组合格同向，无分歧');
    }
    if (ss && !cai) {
      var v3 = '今年不适合创业。有手艺、没市场——食伤在盘里，财星不现，你做出来的东西今年没人买单。' +
        '这种年份适合攒手艺、攒名气，把摊子开起来就是烧钱练手。';
      var b3 = '为什么这么断：创业要工具和猎物两样齐。你的工具食伤落在' + ssPlaces + '，是有的；' +
        '但猎物财星在原局一位不现——正财偏财在天干三位透干和四支藏干里都找不着，' +
        '今年流年' + ln.gz + '也没把财星带出来。工具再好，没有猎物，做功就是空转。' +
        '所以今年断你不开摊，先把手艺练成招牌，等财星进运进年的那一年再起。';
      return wdAns('startup', v3, b3, '食伤有而财星不现（做功无的）',
        ['盲派·做功（有体无用）', '课程·法门九财星形态'], '盲派', '');
    }
    if (cai && !ss) {
      var v4 = '今年不适合自己创业。财在盘里摆着，可你手里没有生财的工具——食伤不现，' +
        '自己当老板就得全靠买别人的手艺、雇别人干，成本压死你。' +
        '你的路是跟着有工具的人走，或者先进平台借势。';
      var b4 = '为什么这么断：创业的本体是食伤——手艺、口才、点子。你原局食伤一位不现' +
        '（天干透干和地支藏干逐个对过），财星倒是在' + caiPlaces + '。看见钱、没工具，就是这个盘面：' +
        '钱在那儿，你没家伙去挣它。所以断你不适合自己扛摊子，适合在别人的摊子里分钱，' +
        '或者等食伤进运再起。';
      return wdAns('startup', v4, b4, '财现而食伤不现（无工具）',
        ['盲派·体用（有用无体）', '课程·主客三工具（第121张）'], '盲派', '');
    }
    if (tags.indexOf('补身蓄力') >= 0) {
      var v5 = '今年不适合创业。今年是补身蓄力的运——印比进来是给你回血的，不是给你冲锋的。' +
        '这一年把身体、资历、本钱攒厚，创业押后。';
      var b5 = '为什么这么断：你眼下这步运' + wdStepDesc(step) + '，干支全是印比当值，运的标记是补身蓄力——' +
        '运里来的全是帮身的件。补身的年份盘面意思很直白：先回血，再上场。' +
        '今年硬开摊子，等于拿刚回的血去拼。所以断你今年守，不开。';
      return wdAns('startup', v5, b5, '补身蓄力之运（守）',
        ['课程·法门九大运标记口径', '子平·印比运主蓄'], '课程', '');
    }
    var v6 = '今年不适合创业。做功不成套、运也不在财上——盘里没有一样信号支持你今年开摊。' +
      '先守住现在的收入，创业等信号齐了再说。';
    var b6 = '为什么这么断：创业三样逐样对过——食伤生财的做功，你盘里食伤和财星的配合不成套' +
      '（食伤' + (ss ? '落在' + ssPlaces : '不现') + '、财星' + (cai ? '落在' + caiPlaces : '不现') +
      '）；担财的身，你定档' + fv.ws.verdict + '；走在财上的运，眼下' +
      (step ? wdStepDesc(step) : '当前运') + '也不在财上发力，今年流年' + ln.gz +
      '同样没把财星送到。三样一样没占齐，话就说到这儿：今年不开。';
    return wdAns('startup', v6, b6, '创业三信号全检无一占齐',
      ['盲派·做功', '课程·法门九'], '盲派', '');
  }

  // 直断门完整口径（与 Python module_zhiduan 同步）：「多」只是星一面，
  // 再占喜忌（忌神）或月令本气一面才算 hits（直断），只占星一面的进 weak_hits（记象）。
  function dsFullZhiduan(pillars) {
    var counts = dsGodCounts(pillars);
    var fv = dsFavor(pillars);
    var monthGod = wdMonthType(pillars)[1];
    var raw = [];
    ZHIDUAN.forEach(function (zd) {
      var c = counts[zd[0]];
      if (dsIsDuo(c)) raw.push([zd[0], zd[1]]);
    });
    var pos = dsPositions(pillars);
    var maS = pos.filter(function (p) { return p.kind === '天干' && YIMA_GAN[p.gan]; }).length;
    var zhisAll = COLS.map(function (c) { return pillars[c].charAt(1); });
    var maB = zhisAll.filter(function (z) { return YIMA_ZHI[z]; }).length;
    if ((maS >= 2 && maB >= 1) || (maS >= 1 && maB >= 2)) raw.push(['驿马', '马多奔波']);
    var heGroups = 0;
    LIUHE_ZHI.forEach(function (pr) {
      if (zhisAll.indexOf(pr[0]) >= 0 && zhisAll.indexOf(pr[1]) >= 0) heGroups += 1;
    });
    SANHE_ZHI.forEach(function (grp) {
      if (grp.every(function (z) { return zhisAll.indexOf(z) >= 0; })) heGroups += 1;
    });
    if (heGroups >= 2) raw.push(['合局', '合多热情']);
    var stems = COLS.map(function (c) { return pillars[c].charAt(0); });
    var chongGroups = 0;
    CHONG_ZHI.forEach(function (pr) {
      if (zhisAll.indexOf(pr[0]) >= 0 && zhisAll.indexOf(pr[1]) >= 0) chongGroups += 1;
    });
    CHONG_GAN.forEach(function (pr) {
      if (stems.indexOf(pr[0]) >= 0 && stems.indexOf(pr[1]) >= 0) chongGroups += 1;
    });
    if (chongGroups >= 2) raw.push(['冲局', '冲多不安']);
    var hits = [], weak = [];
    raw.forEach(function (h) {
      var god = h[0];
      if (god === '驿马' || god === '合局' || god === '冲局' || fv.ji[god] || god === monthGod) hits.push(h[1]);
      else weak.push(h[1]);
    });
    return { hits: hits, weak_hits: weak };
  }

  // ---------- 3. 能不能跟人合伙 ----------
  function wdQPartner(C) {
    var ln = C.ln, counts = C.counts, fv = C.fv;
    var step = C.step;
    var tags = wdTagsOf(C.marks, step);
    var jieDuo = C.zhiduan_hits.indexOf('劫多败') >= 0;
    var bijieN = ['比肩', '劫财'].reduce(function (s, g) { return s + counts[g].stem + counts[g].branch; }, 0);
    var totalScores = TEN_GODS.reduce(function (s, g) { return s + fv.scores[g]; }, 0);
    var bijieShare = (fv.scores['比肩'] + fv.scores['劫财']) / Math.max(totalScores, 0.001);
    var yearBijie = ['比肩', '劫财'].indexOf(ln.gan_god) >= 0 || ['比肩', '劫财'].indexOf(ln.zhi_god) >= 0;
    var cai = wdPresent(counts, '正财', '偏财');
    var jiePlaces = counts['劫财'].places.join('、');
    var bijiePlaces = counts['比肩'].places.concat(counts['劫财'].places).slice(0, 4).join('、');
    var caiPlaces = counts['正财'].places.concat(counts['偏财'].places).slice(0, 3).join('、');
    if (jieDuo) {
      var v = '不能合伙，钉死。劫财在你盘里过了「多」的门槛——这一条课上就叫劫多败：' +
        '合作失败、被人骗钱、留不住钱。你这盘跟人合伙，散伙和赔钱是写在前面的，别拿交情去赌。' +
        '真要一起干活，只签短约、只按单结算，不入股、不共账。';
      var b = '为什么这么断：合伙看宾主——你自己是主，合伙人是宾，宾那一边在盘里就是比劫。' +
        '你的劫财落在' + jiePlaces + '，透' + counts['劫财'].stem + '藏' + counts['劫财'].branch +
        '，过了透二藏一、透一藏二的「多」的门槛。劫财一多，宾就压主：钱进来先被分、被借、被卷。' +
        '盘面就这么写的，所以断你不合伙，这一格没有商量。';
      return wdAns('partner', v, b, '劫财过「多」门槛（劫多败）',
        ['课程·法门一劫多败（第53张）', '盲派·宾主（比劫为宾压主）'],
        '课程', '盲派见比劫成势或断团队助力，课程直断门优先，取不合伙');
    }
    if (tags.indexOf('防比劫分财') >= 0 || (yearBijie && bijieShare >= 0.25)) {
      var which = ['比肩', '劫财'].indexOf(ln.gan_god) >= 0 ? ln.gan_god : ln.zhi_god;
      var v2 = '今年不能合伙。' +
        (tags.indexOf('防比劫分财') >= 0 ? '眼下这步运正是防比劫分财的运' : '今年流年又把比劫带了进来') +
        '——这段时间比劫是来分财的，合伙就是把自己的钱摆到别人手边。今年要干就自己干，合伙的事过两年再谈。';
      var b2 = '为什么这么断：合伙的宾位是比劫。你原局财星落在' + caiPlaces + '，有财在盘，比劫一旺，' +
        '就是一帮人围着你的财分。' +
        (tags.indexOf('防比劫分财') >= 0 ? '眼下' + wdStepDesc(step) + '干支带比劫当值，运的标记就写着防比劫分财'
                                         : '今年流年' + ln.gz + '干支带' + which + '，比劫进年就是分财进年') +
        '。宾强主弱之时入伙，出钱的是你，分钱的是人。所以断你今年不合伙——账要合，先等这阵过去。';
      return wdAns('partner', v2, b2, '比劫分财之时（运/年）',
        ['盲派·宾主（宾来分主之财）', '课程·法门九大运标记'], '盲派', '');
    }
    if (bijieN === 0) {
      var v3 = '合伙这一格，你盘里没件：比肩劫财一位不现。没人跟你抢，也没人替你扛——' +
        '合伙对你既不是坑也不是助力，全看对方是谁。真要合，冲着对方的手艺和资源去，别冲着交情去。';
      var b3 = '为什么这么断：合伙看比劫——比劫就是合伙人、股东在盘里的位置。' +
        '你原局天干三位透干、四支藏干逐个对过，比肩劫财一位都不现。宾位是空的：' +
        '没人分你的财，也没人帮你担事。所以这一格断成中性：合不合，盘不给助力也不给警告，人选就是一切。';
      return wdAns('partner', v3, b3, '比劫不现（宾位空）',
        ['盲派·宾主（宾位无星）', '课程·主客三工具（第121张）'], '盲派', '');
    }
    if (fv.strong && cai) {
      var v4 = '能合伙，而且合伙是你的路数之一。比劫在你盘里是工具不是贼——身强担得动，' +
        '比劫制财，靠一帮人一起挣钱，正对你的盘。条件只有一条：账目当面算清，' +
        '分钱的规矩开伙第一天就写死。';
      var b4 = '为什么这么断：你的比劫落在' + bijiePlaces + '，透藏都没过「多」的门槛，是帮手不是抢匪。' +
        '再看主客：你是主、比劫是你的工具，工具的用处就是制财——你原局财星落在' + caiPlaces +
        '，身又在强的一边（定档' + fv.ws.verdict + '），担得动。团队在前头冲、你坐镇分账，这个结构盘面是成的。' +
        '所以断你能合伙，丑话只一条：规矩先行。';
      return wdAns('partner', v4, b4, '比劫为工具制财（主强宾顺）',
        ['盲派·宾主体用（比劫制财）', '课程·比劫制财（第109、121张）'], '盲派', '');
    }
    var v5 = '今年先别合伙。你身在弱的一边，比劫进来名义上是帮手，实际上帮的是倒忙——' +
      '人一多，事就杂，财就散。先自己把盘子做小做稳，合伙等身强起来再谈。';
    var b5 = '为什么这么断：比劫落在' + bijiePlaces + '，没过「多」的门槛，不算贼；但你旺衰定档' + fv.ws.verdict +
      '、身在弱的一边，眼下这步运' + (step ? wdStepDesc(step) : '当前运') + '也不在帮你聚财的路上。' +
      '身弱的人合伙，盘面常见就是：出力的是你、拍板的是人、分钱的时候没你。' +
      '所以断你今年先单干，把身和本钱养起来，合伙押后。';
    return wdAns('partner', v5, b5, '身弱比劫帮倒忙（守）',
      ['盲派·宾主', '课程·法门九担财'], '盲派', '');
  }

  // ---------- 4. 适合去哪个方向发展 ----------
  function wdQDirection(C) {
    var p = C.pillars, fv = C.fv, dm = C.dm;
    var xj = wdXiJiWx(fv, dm), xiWx = xj[0], jiWx = xj[1];
    var order = ['木', '火', '土', '金', '水'];
    var xiDirs = [];
    order.forEach(function (w) {
      if (xiWx[w] && xiDirs.indexOf(WD_DIR_OF_WX[w]) < 0) xiDirs.push(WD_DIR_OF_WX[w]);
    });
    var jiDirs = [];
    order.forEach(function (w) {
      if (jiWx[w] && !xiWx[w]) jiDirs.push(WD_AVOID_DIR[w]);
    });
    var zhis = COLS.map(function (c) { return p[c].charAt(1); });
    var yimaSet = {};
    zhis.forEach(function (z) { if (YIMA_ZHI[z]) yimaSet[z] = 1; });
    var yima = Object.keys(yimaSet).sort();
    var xiGods = TEN_GODS.filter(function (g) { return fv.xi[g]; }).join('、');
    var xiTxt = order.filter(function (w) { return xiWx[w]; }).join('、');
    var move, moveB;
    if (yima.length) {
      move = '你盘里带驿马（' + yima.join('、') + '），是闲不住、要往外走的命——方向对了，人就得动起来，' +
        '守在一个地方反而废。先往' + xiDirs.join('、') + '走，外地、外派、跑动的活都对路。';
      moveB = '盘里驿马位占了' + yima.join('、') + '，驿马主动、主远行，这是你必须往外走的盘面证据';
    } else {
      move = '你盘里没有驿马，不主远行奔波——根扎在本地深耕，方向对了就守住，别学人家往外跑。' +
        '往' + xiDirs.join('、') + '扎下去，比四处换地方强。';
      moveB = '四柱地支逐个对过，驿马位（寅申巳亥）一个不占，你是守土深耕的盘面';
    }
    var v = '方向给你钉死：往' + xiDirs.join('、') + '发展。' + move +
      (jiDirs.length ? '反过来，' + jiDirs.join('、') + '是你的忌方，常驻、重仓都避开——方向错了，越努力越累。' : '');
    var b = '为什么这么断：方向看喜用。你的喜用神是' + xiGods + '，这几位神对应的五行是' + xiTxt +
      '——五行管的方向，' + xiTxt + '对应的就是' + xiDirs.join('、') + '，往喜用的方向走，人顺、事顺、钱顺。' +
      '再看动静：' + moveB + '。所以这一题的断法是：方向往' + xiDirs.join('、') + '，' +
      (yima.length ? '人往外走' : '根往下扎') + '。';
    return wdAns('direction', v, b, '喜用五行定方位＋驿马定动静',
      ['课程·喜用口径（第72张）', '子平·五行方位（木东火南金西水北土中）', '盲派·宾主方位'], '课程', '');
  }

  // ---------- 5. 对象什么时候出现 ----------
  function wdQLoveWhen(C) {
    var m = C.marriage;
    var starName = C.gender === 'M' ? '财星' : '官星';
    var step = C.showStepObj;
    if (m.zaowan === '早') {
      var v = '对象出现得早，窗口就在眼前这几年。你的' + starName + '星是透出来现形的，婚姻宫又稳——' +
        '缘分是明着来的，人就在你眼前的圈子里，不用远找。' +
        '口径分清：眼下没对象的，这就是对象出现的时间；已经有对象的，这是把关系定下来的时间。';
      var b = '为什么这么断：看对象先看配偶星露不露头。你的' + starName + '星透干现形，婚姻宫' +
        C.pillars.day.charAt(1) + '不见穿刑绝、本气不是忌神——星明宫稳，正缘不用等运送，原局里就摆着。' +
        (step ? '再往后看，配偶星显形的那步运是' + step.pillar + '运（' + step.start_year + '年起），是锦上添花，窗口在运到之前就开着'
              : '显形运后面逐运对过，另有安排') +
        '。所以断你对象出现得早，重点不在等，在认：人到了眼前，别挑花了眼。';
      return wdAns('love_when', v, b, '配偶星透干＋宫稳（早现）',
        ['课程·法门三显隐口径（第59、61张）'], '课程', '');
    }
    if (step) {
      var v2 = '对象出现的时间给你点死：' + step.pillar + '运，' + step.start_year + '年起，' + step.start_age +
        '岁那一步。配偶星在这步运里透出来现形——正缘的窗口就开在那儿，今年没动静是运没到，不是你没人要。' +
        '窗口开了就抓紧，错过这步，后面再等十年。口径分清：眼下没对象的，这是出现的时间；有对象的，这是定下来的时间。';
      var b2 = '为什么这么断：你的' + starName + '星在原局只藏在地支里、不透干——星藏着，人就不现形，' +
        '得等大运把星送出来。逐运对过：' + step.pillar + '运（' + step.start_year + '年起，' + step.start_age +
        '岁起）的干支正带上' + starName + '星，这是星第一次在运里露头。再对上你婚姻的五种情况是「' + m.case5 +
        '」，早定定不稳，所以断你晚现，窗口就在这步运，一步十年，别提前耗、别错过。';
      return wdAns('love_when', v2, b2, '配偶星显形运点名',
        ['课程·法门三显隐口径', '子平·大运透藏'], '课程', '');
    }
    var v3 = '对象来得慢，急不得。16岁往后的大运逐个对过，配偶星没有一步透出来现形——' +
      '人不是没有，是藏得深、来得晚。先把自己立住，星在运里露头之前，硬找找到的也留不住。';
    var b3 = '为什么这么断：配偶星在原局不透干，只藏在地支里；再把16岁之后的大运逐个对过，' +
      '没有一步运的干支带上' + starName + '星。星不露头，人就不出现，这是盘面给的时间表。' +
      '所以断你晚，断法就一句：先立自己，后等星。';
    return wdAns('love_when', v3, b3, '配偶星显形运未见',
      ['课程·法门三显隐口径'], '课程', '');
  }

  // ---------- 6. 今年桃花旺不旺 ----------
  var WD_TAOHUA_BY_ZHI = {};
  [['申', '子', '辰', '酉'], ['寅', '午', '戌', '卯'], ['巳', '酉', '丑', '午'], ['亥', '卯', '未', '子']]
    .forEach(function (grp) { grp.slice(0, 3).forEach(function (z) { WD_TAOHUA_BY_ZHI[z] = grp[3]; }); });
  function wdQLoveTaohua(C) {
    var p = C.pillars, ln = C.ln;
    var thZhi = WD_TAOHUA_BY_ZHI[p.year.charAt(1)];
    var thZhi2 = WD_TAOHUA_BY_ZHI[p.day.charAt(1)];
    var yearHit = ln.zhi === thZhi || ln.zhi === thZhi2;
    var starGods = C.gender === 'M' ? ['正财', '偏财'] : ['正官', '偏官'];
    var yearStar = starGods.indexOf(ln.gan_god) >= 0 || starGods.indexOf(ln.zhi_god) >= 0;
    var starName = C.gender === 'M' ? '财星' : '官星';
    var counts = C.counts;
    var base = counts[starGods[0]].stem > 0 && counts[starGods[1]].stem > 0;
    if (base && yearHit) {
      var v = '今年桃花旺，旺到要管住自己。本命就带桃花，今年流年又正踩在你的桃花位上——' +
        '异性缘是往你身上扑的年份。有对象的，这一年是考验；没对象的，机会多到挑花眼，' +
        '挑的时候先看人品，别看热闹。';
      var b = '为什么这么断：桃花看两层。底子一层：你原局正副' + starName + '星天干两透，本命就带桃花，' +
        '底子摆在这儿。流年一层：按你年支' + p.year.charAt(1) + '和日支' + p.day.charAt(1) +
        '所属的三合局，你的桃花位在' + thZhi + '，今年流年' + ln.gz + '的地支' + ln.zhi +
        '正落在桃花位上。底子带、流年又引动，两层叠在一起，所以断你今年旺，而且是这几年里最旺的一年。';
      return wdAns('love_taohua', v, b, '两透带桃花＋流年踩桃花位',
        ['课程·口诀四两透（第67张）', '子平·咸池桃花位（年支/日支三合局）'], '课程', '');
    }
    if (yearHit || (base && yearStar)) {
      var head, fact;
      if (yearHit) {
        head = '流年正踩在你的桃花位上';
        fact = '你的桃花位按年支' + p.year.charAt(1) + '、日支' + p.day.charAt(1) + '的三合局定在' + thZhi +
          '，今年流年地支' + ln.zhi + '正对上——流年把桃花这一格点着了';
      } else {
        head = '本命带桃花，流年又把配偶星送到了';
        fact = '你原局正副' + starName + '星天干两透，本命带桃花；今年流年' + ln.gz + '的干支又带上了' +
          starName + '星（' + (starGods.indexOf(ln.gan_god) >= 0 ? ln.gan_god : ln.zhi_god) + '），桃花被流年点着';
      }
      var v2 = '今年桃花旺。' + head + '——今年异性缘明显比往年活，认识人的机会多。没对象的，今年是窗口；' +
        '有对象的，把分寸守住，旺桃花对有主的人是考题，不是福利。';
      var b2 = '为什么这么断：' + fact + '。桃花这种东西，底子决定有没有，流年决定哪年旺——今年流年把这一格引动了，' +
        '所以断你今年旺。旺的程度摆明：是机会变多，不是正缘必到，正缘看对象那一题的显形运，两题别混。';
      return wdAns('love_taohua', v2, b2, '流年引动桃花',
        ['子平·咸池桃花位', '课程·口诀四两透（第67张）'], '子平', '');
    }
    if (base) {
      var v3 = '今年桃花平。本命是带桃花的底子，但今年流年没踩上你的桃花位，配偶星也没在流年现形——' +
        '桃花在盘里睡着，今年不算旺。有缘分也是旧圈子里的人，不会天降。';
      var b3 = '为什么这么断：你的桃花底子是有的——原局正副' + starName + '星天干两透。可是今年流年' + ln.gz +
        '，地支' + ln.zhi + '不在你的桃花位' + thZhi + '上，干支也没带' + starName + '星（天干是' + ln.gan_god +
        '、地支本气是' + ln.zhi_god + '）。底子有、引动无，所以断你今年平：不是没有桃花命，是今年没到桃花年。';
      return wdAns('love_taohua', v3, b3, '本命带桃花而流年未引动',
        ['课程·口诀四两透', '子平·咸池桃花位'], '课程', '');
    }
    var v4 = '今年桃花不旺，干净。本命不带两透的桃花，今年流年又没踩上桃花位——' +
      '异性缘今年是安静的一年。把心思放在正事上，桃花的事今年不用惦记。';
    var b4 = '为什么这么断：逐项对过——原局正副' + starName + '星没有天干两透，本命桃花这一格不占；' +
      '你的桃花位在' + thZhi + '，今年流年地支' + ln.zhi + '没对上；流年干支也没把' + starName +
      '星带出来（天干是' + ln.gan_god + '、地支本气是' + ln.zhi_god + '）。三项全空，所以断你今年不旺，这一格今年是关着的。';
    return wdAns('love_taohua', v4, b4, '桃花三信号全检无一命中',
      ['课程·口诀四两透', '子平·咸池桃花位'], '课程', '');
  }

  // ---------- 7. 这段感情能不能成 ----------
  function wdQLoveResult(C) {
    var m = C.marriage;
    var case5 = m.case5, taboos = m.taboos;
    var starName = C.gender === 'M' ? '财星' : '官星';
    var dayZhi = C.pillars.day.charAt(1);
    var tabooTxt = taboos.length ? '另外大忌还占着：' + taboos.join('、') + '——这一条不除，成的过程也要反复。' : '';
    var table = {
      '宫好星好，其婚定好': [
        '能成，钉死。婚姻宫稳、配偶星顺，这是好婚姻的底子——眼前这段，只要人对，就能走到结婚、走得长久。别作，作是这类盘唯一的输法。',
        '宫和星两样都好：婚姻宫' + dayZhi + '不见穿刑绝、本气不是忌神，配偶星也不带伤、不归忌神。盘面给这段感情的底子是全套的，所以断能成'],
      '宫坏星不坏': [
        '能成，但名分上有坎。课上的断法叫离婚不离家——人绑在一起，感情在，坏的是相处这个场。眼前这段能走下去，卡你们的不是人不爱，是日子过不到一块去。把相处的规矩立好，这段就成。',
        '配偶星本身不坏，坏在婚姻宫' + dayZhi + '带伤：宫主名分与相处，星主人选。人选对了、场不稳，所以断成：成在人，坎在名分和日常'],
      '星坏宫不坏': [
        '成不成，先看人选对不对。婚姻宫是稳的，坏在配偶星——家这个壳能成，感情先凉。眼前这段要是人选本身不对，宫再稳也救不回来；人对了，把感情养回来，这段能成。',
        '婚姻宫' + dayZhi + '不见伤，配偶星带伤、又归忌神：宫主名分，星主感情。名分的壳是稳的，感情的线是伤的，所以断法落在人选和感情上，不落在名分上'],
      '星宫同坏，其婚必败': [
        '不能成，话说死。星宫同坏，课上断语是其婚必败——宫和星两头都伤，这段感情硬走下去，走到散是迟早的事，走到伤是常见的事。趁早抽身，是对两个人最后的体面。',
        '婚姻宫' + dayZhi + '带伤，配偶星也带伤、又归忌神，两头都坏。五种情况里这是最重的一格，这一格的断语没有回旋，所以断你不能成，不留活话'],
      '星多宫多婚多情多': [
        '成不成，看你定不定。星多宫多，婚多情多——你的感情世界从来不缺人，缺的是定下来。眼前这段本身没毛病，毛病在你定不定的心：定下来，能成；还想着外面，必散。',
        '配偶星落点多、副宫也多，星多宫多主婚多情多。宫星本体没伤到必败那一步，成败的开关不在盘面，在你收不收心，所以断法落在「定」字上']
    };
    var row = table[case5];
    var v = row[0] + tabooTxt;
    var b = '为什么这么断：断一段感情成不成，只看两样——婚姻宫（你坐下的' + dayZhi + '）和配偶星（' + starName +
      '）。' + row[1] + '。再把口径说清：问的是眼前这一段，盘面看的是你这个人装感情的底子，底子如此，这段就按这个走法走。';
    return wdAns('love_result', v, b, '五种情况·' + case5,
      ['课程·法门三五种情况（第61、62张）', '君臣定位·日支为君位之宫（框架层）'], '课程', '');
  }

  // ---------- 8. 今年财运怎么样 ----------
  function wdMoneyCtx(C) {
    var tier7 = bandTier(moduleWealth(C.pillars, C.steps, C.gender).summary.tier);
    var rp = liunianWealth(C.pillars, C.steps, C.fv, C.counts);
    function stepOf(y) {
      for (var i = 0; i < C.steps.length; i++) {
        if (C.steps[i].start_year <= y && y <= C.steps[i].start_year + 9) return C.marks[i] || null;
      }
      return null;
    }
    function richStrength(y, rooted) {
      var s = 1 + (rooted ? 1 : 0);
      var mk = stepOf(y);
      if (mk && mk.tags.indexOf('财运高点') >= 0) s += 1;
      return Math.min(3, s);
    }
    function poorStrength(item) {
      var s = item[2].length;
      var mk = stepOf(item[0]);
      if (mk && (mk.tags.indexOf('防比劫分财') >= 0 || mk.tags.indexOf('财来压身') >= 0)) s += 1;
      return Math.min(3, s);
    }
    return { tier7: tier7, rich: rp[0], poor: rp[1], richStrength: richStrength, poorStrength: poorStrength };
  }
  function wdQWealthYear(C) {
    var p = C.pillars, ln = C.ln, counts = C.counts, fv = C.fv;
    var step = C.step;
    var tags = wdTagsOf(C.marks, step);
    var yearCai = ['正财', '偏财'].indexOf(ln.gan_god) >= 0 || ['正财', '偏财'].indexOf(ln.zhi_god) >= 0;
    var yearCaiXi = yearCai && (!!fv.xi['正财'] || !!fv.xi['偏财']);
    var yearBijie = ['比肩', '劫财'].indexOf(ln.gan_god) >= 0 || ['比肩', '劫财'].indexOf(ln.zhi_god) >= 0;
    var caiGans = [dsGanOfGod(C.dm, '正财'), dsGanOfGod(C.dm, '偏财')];
    var caiZhis = COLS.map(function (c) { return p[c].charAt(1); })
      .filter(function (z) { return caiGans.some(function (g) { return dsZhiHasGan(z, g); }); });
    var chongCaiCols = COLS.filter(function (c) { return ln.chong[c] && caiZhis.indexOf(p[c].charAt(1)) >= 0; });
    var caiPlaces = counts['正财'].places.concat(counts['偏财'].places).slice(0, 3).join('、');
    var stepTxt = step ? wdStepDesc(step) : '当前运';
    var yearCaiWhich = ['正财', '偏财'].indexOf(ln.gan_god) >= 0 ? ln.gan_god : ln.zhi_god;
    var yearBijieWhich = ['比肩', '劫财'].indexOf(ln.gan_god) >= 0 ? ln.gan_god : ln.zhi_god;
    if (tags.indexOf('财运高点') >= 0 && yearCaiXi) {
      var tier7a = bandTier(moduleWealth(C.pillars, C.steps, C.gender).summary.tier);
      var mgYa = yearMagnitude(tier7a, 2);
      var magTxtYa = mgYa[1] >= 2 ? ('今年是能赚大钱的年份，单次大进账的量级在' + mgYa[0] + '。') : '今年进账是小进小出的量，胜在稳。';
      var v = '今年财运旺，是几年里难得的好年。运在高点、流年又送财——钱是往你兜里走的节奏。' +
        '该投的投、该扩的扩，今年手软，年底算账就后悔。' + magTxtYa;
      var b = '为什么这么断：财运看运和年两层。运这一层，你眼下走' + stepTxt + '，干支带财、身又担得起，' +
        '运的标记是财运高点，十年的底色是进账。年这一层，今年流年' + ln.gz + '干支带财星（' + yearCaiWhich +
        '），财星还是你的喜神——喜神带财到，这叫双层同向。两层都往进里走，所以断你今年旺，把劲使足。' +
        '量级按关键年份口径推：内部量级底＋今年运年两面叠加的引动强度，对到' + mgYa[0] + '这一阶。';
      return wdAns('wealth_year', v, b, '运高点＋流年喜财到位',
        ['课程·法门九大运标记', '课程·喜神到位则顺'], '课程', '');
    }
    if (tags.indexOf('财运高点') >= 0 && yearBijie) {
      var v2 = '今年有财来，但守财是重点。运在高点，钱进得来；偏偏今年流年带比劫，' +
        '钱一进门就有人惦记——借钱的、拉你入伙的、请客买单的，全在这一年排队。' +
        '进账归进账，年底剩多少，看你今年手紧不紧。' +
        '漏出去的不会是小钱——进账再多，漏口堵不住，到年底还是空欢喜。';
      var b2 = '为什么这么断：运这一层是财运高点（' + stepTxt + '），底子是进账的运，这一点先认。' +
        '年这一层翻脸：今年流年' + ln.gz + '干支带' + yearBijieWhich + '，比劫在盘里就是分财的手——原局财星落在' +
        caiPlaces + '，有财才有人分。所以今年的断法是：财路开着，漏口也开着，赚多少是运说了算，留多少是你说了算。';
      return wdAns('wealth_year', v2, b2, '运高点＋流年比劫分财',
        ['课程·法门九大运标记', '盲派·宾主（比劫为宾分主财）'], '课程', '');
    }
    if (tags.indexOf('财来压身') >= 0 || (yearCai && !yearCaiXi && !fv.strong)) {
      var v3 = '今年财运差，是守财年。财来压身——钱看着有，就是落不到你兜里，还容易因为钱惹事、' +
        '垫钱、赔钱。今年一条铁律：不投新项目、不借钱出去、不担保，把现有的守住就是赚。' +
        '这种压身的破财，破起来不是小数目，别拿侥幸赌。';
      var b3 = '为什么这么断：你旺衰定档' + fv.ws.verdict + '、身在弱的一边，' +
        (tags.indexOf('财来压身') >= 0 ? '眼下这步运' + stepTxt + '正是财来压身' : '身弱是原局的底子') +
        '。弱身最怕财多，财多就是担子。今年流年' + ln.gz + '又带财星（' + yearCaiWhich +
        '）——财往一个担不动的人身上压，结果不是发财，是破财。' +
        '所以断你今年差，断法就一个字：守。守住了，今年就是平年；守不住，就是破财年。';
      return wdAns('wealth_year', v3, b3, '财来压身（守财年）',
        ['课程·法门九三情况（第112–114张）', '盲派·体用（用压体）'], '课程', '');
    }
    if (yearBijie && !fv.strong) {
      var v4 = '今年财运防破。流年比劫当道，你身又弱——今年破财的口子开在人情上：' +
        '借出去的钱、抹不开面子的单、跟风投的钱，都是今年的漏点。今年不求进账，求不漏。' +
        '这种人情破财，破的都是实打实的钱，不是小数目。';
      var b4 = '为什么这么断：今年流年' + ln.gz + '干支带' + yearBijieWhich +
        '。比劫对弱身的人不是帮手，是分财的手——原局财星落在' + (caiPlaces || '盘里') +
        '，有财可分，分的就是你的。运这一层今年又不在高点上帮你，' +
        '所以断你今年防破：钱出门之前，先问三遍。';
      return wdAns('wealth_year', v4, b4, '流年比劫夺财（弱身）',
        ['盲派·宾主', '课程·法门一劫财口径'], '盲派', '');
    }
    if (chongCaiCols.length) {
      var seenZ = {}, uniqZ = [];
      caiZhis.forEach(function (z) { if (!seenZ[z]) { seenZ[z] = 1; uniqZ.push(z); } });
      uniqZ.sort();
      var v5 = '今年财运动荡。流年正冲你藏财的地支——财位被冲开，钱是进进出出的大年：' +
        '有大进账的机会，也有大出血的口子。今年大钱过手要留痕，冲动投资和大额借贷，一律等明年。' +
        '冲开的口子一旦出血，不会是小钱。';
      var b5 = '为什么这么断：你的财星藏在' + uniqZ.join('、') + '里，财位就定在这些地支上。今年流年地支' +
        ln.zhi + '，正冲' + chongCaiCols.map(function (c) { return POS_CN[c]; }).join('、') + '的' +
        p[chongCaiCols[0]].charAt(1) + '——冲就是动、就是开：财位一动，钱必然大进大出，安稳不了。' +
        '所以断你今年动荡：不是没钱，是钱坐不住，守法只有一个，慢。';
      return wdAns('wealth_year', v5, b5, '流年冲财位',
        ['子平·流年冲原局财位', '课程·法门九财位口径'], '子平', '');
    }
    if (tags.indexOf('补身蓄力') >= 0) {
      var v6 = '今年财运平，是回血年。运在补身，钱这一块没有大起大落——工资、稳当收入照旧，' +
        '大财今年不来。今年的任务是攒：攒本钱、攒身体、攒资历，给下步财运高点备子弹。';
      var b6 = '为什么这么断：你眼下走' + stepTxt + '，干支全是印比，运的标记是补身蓄力，财星不唱主角。' +
        '今年流年' + ln.gz + '也没把财星送到台前（天干' + ln.gan_god + '、地支本气' + ln.zhi_god +
        '）。运和年两层都不主财，所以断你今年平——平不是坏，补身的年份本来就不是收钱的年份，是攒本钱的年份。';
      return wdAns('wealth_year', v6, b6, '补身蓄力之运（平）',
        ['课程·法门九大运标记'], '课程', '');
    }
    var seenZ2 = {}, uniqZ2 = [];
    caiZhis.forEach(function (z) { if (!seenZ2[z]) { seenZ2[z] = 1; uniqZ2.push(z); } });
    uniqZ2.sort();
    var v7 = '今年财运平，无大起大落。运不在高点、流年不送财，也没有比劫夺财和财位逢冲——' +
      '今年钱这一块就是四个字：按部就班。该挣的辛苦钱照挣，横财今年没有，破财的口子也没开。';
    var b7 = '为什么这么断：好坏两头的信号逐个对过。运这一层，' + stepTxt + '不在财运高点上，也不是财来压身；' +
      '年这一层，流年' + ln.gz + '干支不带财星（天干' + ln.gan_god + '、地支本气' + ln.zhi_god +
      '）、比劫也不现形，藏财的地支' + (uniqZ2.length ? uniqZ2.join('、') : '无') +
      '没被流年冲。旺的信号没有，破的信号也没有，所以断你今年平。平年就干平年的事：守成、攒钱、等运。';
    return wdAns('wealth_year', v7, b7, '财运信号全检（平年）',
      ['课程·法门九大运标记＋流年层实现口径'], '课程', '');
  }

  // ---------- 9/10. 哪年发财 / 哪年会破财（复用报告同一扫描结果） ----------
  function wdQWealthRich(C) {
    var years = C.wealth.rich_years;
    var rng = wdStepsRange(C.steps), y0 = rng[0], y1 = rng[1];
    if (years.length) {
      var lst = years.slice(0, 5).map(function (y) { return y + '年（' + wdYearGanzhi(y) + '年）'; }).join('、');
      var mc = wdMoneyCtx(C);
      var rf = mc.rich[0];
      var mgF = yearMagnitude(mc.tier7, mc.richStrength(rf[0], rf[2]));
      var cfR = function (t) {
        return E.CANGGAN[t[1].charAt(1)].slice(0, 2).some(function (cg) { return ['正财', '偏财'].indexOf(shishen(C.dm, cg[0])) >= 0; }) ? 1 : 0;
      };
      var scoredR = mc.rich.slice().sort(function (a, b) {
        var sa = mc.richStrength(a[0], a[2]) + cfR(a);
        var sb = mc.richStrength(b[0], b[2]) + cfR(b);
        return sb !== sa ? sb - sa : a[0] - b[0];
      });
      var mgM = yearMagnitude(mc.tier7, mc.richStrength(scoredR[0][0], scoredR[0][2]));
      var topScR = mc.richStrength(scoredR[0][0], scoredR[0][2]) + cfR(scoredR[0]);
      var sTopR = mc.richStrength(scoredR[0][0], scoredR[0][2]);
      var tiesR = scoredR.filter(function (t) {
        var s = mc.richStrength(t[0], t[2]);
        return s + cfR(t) === topScR && s === sTopR && yearMagnitude(mc.tier7, s)[1] === mgM[1];
      });
      var tieYearsR = function (ts) {
        var ns = ts.map(function (t) { return t[0] + '年'; });
        if (ns.length === 2) return ns.join('和');
        return ns.slice(0, -1).join('、') + '和' + ns[ns.length - 1];
      };
      var magTxtR;
      if (mgM[1] >= 2) {
        if (tiesR.length === 1) magTxtR = '进账最大的是' + scoredR[0][0] + '年，单次大进账的量级在' + mgM[0] + '——那一年该扩就扩、该收就收。';
        else if (tiesR.length <= 3) magTxtR = '进账最大的是' + tieYearsR(tiesR) + '，单次大进账的量级都在' + mgM[0] + '——这几年该扩就扩、该收就收。';
        else magTxtR = '进账最大的是并列的几年——' + tiesR[0][0] + '年到' + tiesR[tiesR.length - 1][0] + '年一共' + tiesR.length + '年同分，单次大进账的量级都在' + mgM[0] + '——这几年该扩就扩、该收就收。';
      }
      else if (mgF[1] >= 2) magTxtR = '最靠前的' + rf[0] + '年单次大进账的量级在' + mgF[0] + '。';
      else magTxtR = '这些年份的进账是小进小出的量，胜在稳，别指望一笔翻身。';
      var peakBR;
      if (tiesR.length === 1) peakBR = scoredR[0][0] + '年对到' + mgM[0] + '这一阶';
      else if (tiesR.length <= 3) peakBR = tieYearsR(tiesR) + '并列峰值、都对到' + mgM[0] + '这一阶';
      else peakBR = tiesR[0][0] + '年到' + tiesR[tiesR.length - 1][0] + '年共' + tiesR.length + '年并列峰值、都对到' + mgM[0] + '这一阶';
      var v = '发财的年份给你钉死：' + lst + '。' +
        (years.length > 5 ? '一共扫出' + years.length + '个发财年，先点最靠前的几个。' : '') +
        '这些年财星到、身又担得起，钱是往你兜里走的——年份提前摆明，到点把劲使足。' + magTxtR;
      var b = '为什么这么断：从' + y0 + '年逐年扫到' + y1 + '年，每一年都对同一条标准——流年干或地支本气是财星，' +
        '同时你担得起这笔财（身在强的一边，或流年同带印比扶身）。占齐两条的年份一共' + years.length +
        '个，就是上面点名的这些。哪年不在名单上，哪年就不是你的发财年，别听别人忽悠提前冲。' +
        '量级按关键年份口径推：内部量级底＋该年引动强度，' + rf[0] + '年对到' + mgF[0] + '这一阶、' + peakBR + '。';
      return wdAns('wealth_rich', v, b, '流年逐年扫描·发财年（必出8）',
        ['课程·法门九大运口径下推流年（实现口径，精度边界见对账表）'], '课程', '');
    }
    var v2 = '发财的年份给你钉死：从' + y0 + '年逐年扫到' + y1 + '年，没有一年同时占齐「财星到、身担得起」这两条。' +
      '你的钱不靠流年硬撞，靠的是大运的底——财运高点在报告的路线图里标着，照那个节奏走，别在流年上瞎使劲。';
    var b2 = '为什么这么断：逐年对的标准只有一条——财星到没到、身担不担得起。从' + y0 + '年扫到' + y1 + '年，' +
      '财星到的年份要么你担不起、要么财星压根没到，占齐的年份是零个。这不是说你没财，' +
      '是说你的财走大运不走流年：运到了，十年都是钱；运没到，哪一年都别硬冲。';
    return wdAns('wealth_rich', v2, b2, '流年逐年扫描·发财年（必出8）',
      ['课程·法门九大运口径下推流年（实现口径）'], '课程', '');
  }
  function wdQWealthLose(C) {
    var years = C.wealth.poor_years;
    var rng = wdStepsRange(C.steps), y0 = rng[0], y1 = rng[1];
    if (years.length) {
      var lst = years.slice(0, 5).map(function (y) { return y + '年（' + wdYearGanzhi(y) + '年）'; }).join('、');
      var mc2 = wdMoneyCtx(C);
      var worstL = mc2.poor.slice().sort(function (a, b) {
        var d = mc2.poorStrength(b) - mc2.poorStrength(a);
        return d !== 0 ? d : a[0] - b[0];
      })[0];
      var sW = mc2.poorStrength(worstL);
      var gradeW = sW >= 3 ? '伤筋动骨的破财年' : (sW === 2 ? '破得不轻的破财年' : '破财年');
      var v = '破财的年份给你钉死：' + lst + '。' +
        (years.length > 5 ? '一共扫出' + years.length + '个破财年，先点最靠前的几个。' : '') +
        '这些年提前把钱包看住：不借钱、不担保、不冲动投资——破财年破的不是行情，就是人情和冲动。' +
        '最重的是' + worstL[0] + '年——' + gradeW + '，这一年的钱包看死；其余年份引动轻些，照这个轻重往下排。';
      var b = '为什么这么断：从' + y0 + '年逐年扫到' + y1 + '年，破财年就认三样——比劫来夺财、财星被流年冲、财来压身。' +
        '占上任何一样的年份就是破财年，一共扫出' + years.length + '个，就是上面点名的这些。' +
        '名单之外的年份，钱包是稳的；名单之内的年份，钱出门先过三道关。' +
        '轻重按引动面数分：最重的' + worstL[0] + '年强度 ' + sW + '，定在「' + gradeW + '」。';
      return wdAns('wealth_lose', v, b, '流年逐年扫描·破财年（必出10）',
        ['课程·法门九大运口径下推流年（实现口径，精度边界见对账表）'], '课程', '');
    }
    var v2 = '破财的年份给你钉死：从' + y0 + '年逐年扫到' + y1 + '年，比劫夺财、财星逢冲、财来压身，' +
      '三种破财年一种都没扫出来。流年这一层你的钱包是稳的，要防的是大运换挡那几年，不是流年。';
    var b2 = '为什么这么断：破财年认三样——比劫夺财、财星逢冲、财来压身。从' + y0 + '年逐年扫到' + y1 + '年，' +
      '三样逐年对过，占上的年份是零个。所以断你流年层没有破财年：钱在流年里出不了大事，' +
      '风险都在大运换挡的关口上，那一层在报告里另有交代。';
    return wdAns('wealth_lose', v2, b2, '流年逐年扫描·破财年（必出10）',
      ['课程·法门九大运口径下推流年（实现口径）'], '课程', '');
  }

  // ---------- 11. 今年能不能借钱给人 ----------
  function wdQLend(C) {
    var ln = C.ln, counts = C.counts, fv = C.fv;
    var step = C.step;
    var tags = wdTagsOf(C.marks, step);
    var yearBijie = ['比肩', '劫财'].indexOf(ln.gan_god) >= 0 || ['比肩', '劫财'].indexOf(ln.zhi_god) >= 0;
    var mtype = wdMonthType(C.pillars)[0];
    var caiN = counts['正财'].stem + counts['正财'].branch + counts['偏财'].stem + counts['偏财'].branch;
    var strongCaiWeak = fv.strong && caiN > 0 && caiN <= 2;
    var bijiePlaces = counts['比肩'].places.concat(counts['劫财'].places).slice(0, 3).join('、');
    var which = ['比肩', '劫财'].indexOf(ln.gan_god) >= 0 ? ln.gan_god : ln.zhi_god;
    if (tags.indexOf('防比劫分财') >= 0 || yearBijie) {
      var v = '今年不能借，钉死。' +
        (tags.indexOf('防比劫分财') >= 0 ? '眼下这步运是防比劫分财的运' : '今年流年把比劫带进来了') +
        '——借出去的钱，今年就是肉包子打狗。谁来借都一样：没钱、钱在货上、钱要还贷款，三句话轮着用，今年一分不外借。' +
        '真亲近的人有急事，直接给小钱当送的，不写借。' +
        '交底一句：这种年份借出去收不回的，不会是小钱——更不能借。';
      var b = '为什么这么断：借钱看比劫——比劫就是盘里「别人伸手」的位置。' +
        (tags.indexOf('防比劫分财') >= 0 ? '你眼下走' + wdStepDesc(step) + '，干支带比劫当值，运的标记就是防比劫分财——运里比劫围着你的财转'
                                         : '今年流年' + ln.gz + '干支带' + which + '，比劫进年就是伸手进年') +
        '。比劫当道之年把钱借出去，盘面写得直白：借的时候是恩人，要的时候是仇人。' +
        '所以断你今年不借，这一格不讲交情，讲盘面。';
      return wdAns('lend', v, b, '比劫分财之时禁借',
        ['盲派·宾主（比劫为宾伸手）', '课程·法门九大运标记'], '盲派', '');
    }
    var why = null, srcs = null, rule = null;
    if (C.zhiduan_hits.indexOf('劫多败') >= 0) {
      why = '劫财在你盘里过了「多」的门槛（劫多败），这一条的断语就摆着：容易破财、合作失败、被人骗钱';
      srcs = ['课程·法门一劫多败（第53张）'];
      rule = '原局借钱风险底·劫多败';
    } else if (mtype === '比劫月') {
      why = '你生在比劫月——月令' + C.pillars.month.charAt(1) + '的本气是比劫，这类月份的特征里明写着：容易被人借钱不还、被骗钱';
      srcs = ['课程·法门四比劫月特征（第77–82张）'];
      rule = '原局借钱风险底·比劫月';
    } else if (strongCaiWeak) {
      why = '你对上的是身强财弱那一格：身够硬、财星单薄（财星一共才' + caiN + '处），这一格的断语就是容易被骗、被借钱不还';
      srcs = ['课程·法门九三情况·身强财弱（第114张）'];
      rule = '原局借钱风险底·身强财弱';
    }
    if (why) {
      var head = why.split('：')[0].split('，')[0];
      var v2 = '不能借，你这盘是借钱容易出事的盘。' + head + '。今年尤其不开这个口子——' +
        '要帮人，帮力气、帮门路，就是不帮钱。钱一出门，交情和钱一起没。';
      var b2 = '为什么这么断：' + why + '。这不是今年的运气问题，是你原局的底子问题——底子如此，' +
        '今年流年再平常，也改不了这一格。所以断你不能借，这一条是给你这个人定的规矩，不是给今年定的。';
      return wdAns('lend', v2, b2, rule, srcs, '课程', '');
    }
    var v3 = '今年能借，盘面干净。比劫不旺、运不在分财上、流年也没把伸手的人带进来——' +
      '今年借出去的钱，收得回来。丑话还是说在前面：借钱只借急不借穷，' +
      '数目控制在白送了也不心疼的范围里。';
    var b3 = '为什么这么断：借钱的风险全在比劫上，逐项对过：你原局比劫落在' + (bijiePlaces || '盘里不显') +
      '，没过「多」的门槛；眼下这步运' + (step ? wdStepDesc(step) : '当前运') + '不是分财的运；今年流年' + ln.gz +
      '干支不带比劫（天干' + ln.gan_god + '、地支本气' + ln.zhi_god + '）。' +
      '伸手的位置今年是空的、安静的，所以断你能借——盘面给的是绿灯，数目和人品那一层，你自己把关。';
    return wdAns('lend', v3, b3, '借钱风险全检无命中',
      ['盲派·宾主', '课程·法门一/法门九口径'], '盲派', '');
  }

  // ---------- 12. 今年适不适合买房 ----------
  function wdQBuyhouse(C) {
    var p = C.pillars, ln = C.ln, counts = C.counts, fv = C.fv;
    var step = C.step;
    var tags = wdTagsOf(C.marks, step);
    var yin = wdPresent(counts, '正印', '偏印');
    var yinXi = !!fv.xi['正印'] || !!fv.xi['偏印'];
    var yearYin = ['正印', '偏印'].indexOf(ln.gan_god) >= 0 || ['正印', '偏印'].indexOf(ln.zhi_god) >= 0;
    var chongDay = ln.chong.day;
    var yinPlaces = counts['正印'].places.concat(counts['偏印'].places).slice(0, 3).join('、');
    var fangRoute = C.career.hits.some(function (h) { return h[0].indexOf('房产') >= 0; });
    var yinWhich = ['正印', '偏印'].indexOf(ln.gan_god) >= 0 ? ln.gan_god : ln.zhi_god;
    if (chongDay) {
      var v = '今年不适合买房，钉死。流年正冲你坐下的位子——日支' + p.day.charAt(1) +
        '就是你家宅、房子的位置，这一位今年被流年' + ln.zhi + '冲动，动宅就是动根基。' +
        '今年看房可以、下定不行，等冲的这一年过去再出手。';
      var b = '为什么这么断：房子在盘里看两个位置——日支是你坐下的家宅位，今年流年地支' + ln.zhi +
        '跟日支' + p.day.charAt(1) + '正冲。冲就是动荡：这一年签约、过户、搬家，样样容易生变。' +
        '再看印星那一层，今年也帮不上这个忙。所以断你今年不买，晚一年，盘面就翻篇。';
      return wdAns('buyhouse', v, b, '流年冲日支家宅位',
        ['课程·宫位类象（日支为家宅，第76张）', '子平·流年冲日支'], '课程', '');
    }
    if (tags.indexOf('财来压身') >= 0) {
      var v2 = '今年不适合买房。眼下是财来压身的运——今年买房，房贷就是往一副担不动的肩膀上再加一担。' +
        '今年买的不是资产，是压力。等运翻篇、身担得动了，同一套房，买的是享受不是债。';
      var b2 = '为什么这么断：买房是把一大笔财锁进土里。你眼下走' + wdStepDesc(step) +
        '，干支全是财星当值，运的标记是财来压身——弱身逢财运，财就是担子。这步运里上大杠杆，' +
        '盘面断法很直白：压垮的先是现金流，然后是人。所以断你今年不买，顺序是先补身、后置产。';
      return wdAns('buyhouse', v2, b2, '财来压身之运禁置产',
        ['课程·法门九三情况', '盲派·体用'], '课程', '');
    }
    if (yearYin && yinXi && yin) {
      var v3 = '今年适合买房，是置产的年份。印星是你的喜神，今年流年正把印星送到——印主房产、主落脚，' +
        '今年买房是顺势落子。买的时候照你盘里的路数：' +
        (fangRoute ? '印为喜用主房产土地，买固定资产比买别的都对路' : '买来自住、买地段，别炒短线') + '。';
      var b3 = '为什么这么断：房子在盘里归印星管——印主房产、土地、落脚处。你的印星落在' + yinPlaces +
        '，而且正印偏印在你的喜用一边，用得上。今年流年' + ln.gz + '干支带印（' + yinWhich +
        '）——喜神带印到，就是置产信号到。再看家宅位：日支' + p.day.charAt(1) +
        '今年没被流年冲动，位子是稳的。信号齐、位子稳，所以断你今年能买。';
      return wdAns('buyhouse', v3, b3, '流年印星为喜到位＋家宅位稳',
        ['课程·印为喜用主房产土地（第91张）', '课程·喜神到位则顺'], '课程', '');
    }
    if (!yin) {
      var v4 = '今年不适合买房，你盘里印星不现——房产这一格先天就弱。别人买房是置产，你买房容易买成负担。' +
        '今年先把钱攥住，房子的事等印星进运进年再说，那时候再买，买得稳。';
      var b4 = '为什么这么断：房子归印星管，你原局天干三位透干、四支藏干逐个对过，正印偏印一位不现。' +
        '管房子的星不在盘里，置产的缘分就是弱——这种盘买房，最怕买在冲动上、套在手里。' +
        '所以断你今年不买，等大运流年把印星送到的年份再出手。';
      return wdAns('buyhouse', v4, b4, '印星不现（房产缘弱）',
        ['课程·印星类象含房产（第91、121张）'], '课程', '');
    }
    var v5 = '今年不是买房的年份。印星在盘里是有的，但今年流年没把印星送到，家宅位也没给出置产的信号——' +
      '今年买，就是平平常常花一大笔钱，占不上盘面的便宜。不如等印星到位的年份，同样的钱买得更值。';
    var b5 = '为什么这么断：买房要印星到位才算信号。你原局印星落在' + yinPlaces + '，是有这个件的；' +
      '但今年流年' + ln.gz + '干支不带印星（天干' + ln.gan_god + '、地支本气' + ln.zhi_god +
      '），信号没到。再看眼下这步运' + (step ? wdStepDesc(step) : '当前运') + '，也不在置产的点上。' +
      '件有、时没到，所以断你今年先不买——不是不能买，是今年买占不到势。';
    return wdAns('buyhouse', v5, b5, '印星在盘而流年未送到',
      ['课程·印星类象（第91张）', '子平·流年印星'], '课程', '');
  }

  // ---------- 13. 身体今年要注意什么 ----------
  function wdWxSums(pillars) {
    var ws = dsFavor(pillars).ws;
    var sums = { '木': 0, '火': 0, '土': 0, '金': 0, '水': 0 };
    ws.ledger.forEach(function (e) {
      sums[GAN_WUXING[E.GAN.indexOf(e['干'])]] += e['得分'];
    });
    return sums;
  }
  function wdPairKey(a, b) { return [a, b].sort().join(''); }
  function wdQHealth(C) {
    var p = C.pillars, ln = C.ln;
    var zhis = {};
    COLS.forEach(function (c) { zhis[c] = p[c].charAt(1); });
    var zhiSet = {};
    COLS.forEach(function (c) { zhiSet[zhis[c]] = 1; });
    var baseHits = [];
    WD_HEALTH_COMBOS.forEach(function (cb) {
      var pair = cb[0];
      if (zhiSet[pair[0]] && zhiSet[pair[1]]) {
        var cols = COLS.filter(function (c) { return pair.indexOf(zhis[c]) >= 0; });
        baseHits.push([pair.slice().sort().join('') + cb[1], cb[2], cols]);
      }
    });
    var yearHits = [];
    WD_HEALTH_COMBOS.forEach(function (cb) {
      var pair = cb[0];
      if (pair.indexOf(ln.zhi) >= 0) {
        var others = pair.filter(function (z) { return z !== ln.zhi; });
        if (others.length && zhiSet[others[0]]) {
          var cols = COLS.filter(function (c) { return zhis[c] === others[0]; });
          yearHits.push([ln.zhi + others[0] + cb[1], cb[2], cols, others[0]]);
        }
      }
    });
    var sums = wdWxSums(p);
    var total = (sums['木'] + sums['火'] + sums['土'] + sums['金'] + sums['水']) || 1.0;
    var wxOrder = ['木', '火', '土', '金', '水'];
    var topWx = wxOrder[0];
    wxOrder.forEach(function (w) { if (sums[w] > sums[topWx]) topWx = w; });
    var zeroWx = wxOrder.filter(function (w) { return sums[w] <= 0; });
    var weakWx = wxOrder[0];
    wxOrder.forEach(function (w) { if (sums[w] < sums[weakWx]) weakWx = w; });
    var partsV = [], partsB = [];
    if (yearHits.length) {
      var yh = yearHits[0];
      partsV.push('今年第一注意：' + yh[0] + '。' + yh[1] + '——今年流年' + ln.gz + '进来，地支' + ln.zhi +
        '正跟你' + POS_CN[yh[2][0]] + '的' + yh[3] + '凑成这个组合，这一处是今年被引动的地方，提前留意，别硬扛。');
      partsB.push('今年流年地支是' + ln.zhi + '，跟你' + POS_CN[yh[2][0]] + '的' + yh[3] + '凑成「' + yh[0] +
        '」——这个组合对应的就是：' + yh[1] + '。原局有底子、流年一引动，今年就显出来，所以今年第一注意是它');
    }
    if (baseHits.length) {
      var bh = baseHits[0];
      if (!yearHits.length) {
        partsV.push('今年第一注意：' + bh[0] + '。' + bh[1] + '——这个组合是你原局自带的（' +
          bh[2].map(function (c) { return POS_CN[c] + zhis[c]; }).join('、') +
          '），底子摆在这儿，今年没有新的引动，但日常就得照这个护着。');
        partsB.push('你原局四柱里' + bh[0] + '这个组合是现成的（' +
          bh[2].map(function (c) { return zhis[c]; }).join('、') + '凑齐），对应的就是：' + bh[1] +
          '。这是你身体的先天薄弱处，今年流年没有再添新的引动，所以今年的注意就是守住这一处');
      } else {
        partsV.push('底子还自带一个：' + bh[0] + '。' + bh[1] + '——这一处是常年功课。');
        partsB.push('原局还自带「' + bh[0] + '」（' + bh[1] + '），是常年的薄弱处，跟今年的引动叠在一起看');
      }
    }
    if (sums[topWx] / total >= 0.40) {
      partsV.push('再就是' + topWx + '太旺：' + WD_WX_ORGAN[topWx] + '这一路是你的过载位——五行极旺无制之处就是病处，今年把这一路当重点护。');
      partsB.push('五行力量逐个称过：' + topWx + '占了全盘' + String(E._pyRound(sums[topWx] / total * 100)) +
        '%，过四成，是极旺的一路；定法摆明，五行极旺无制之处就是病处，' + topWx + '对应的是' +
        WD_WX_ORGAN[topWx] + '，所以这一路列进今年的重点');
    } else if (zeroWx.length) {
      var w0 = zeroWx[0];
      partsV.push('再就是' + w0 + '全盘不现：' + WD_WX_ORGAN[w0] + '这一路是你的缺位——缺的那一路最容易出问题，今年重点护这一路。');
      partsB.push('五行力量逐个称过：' + w0 + '一行在盘里一位不占，是极弱缺位；定法摆明，极弱之处就是病处，' +
        w0 + '对应的是' + WD_WX_ORGAN[w0] + '，所以这一路列进今年的重点');
    } else if (sums[weakWx] / total <= 0.05) {
      partsV.push('再就是' + weakWx + '太弱：' + WD_WX_ORGAN[weakWx] + '这一路力量最薄，是先天短板，今年护着它走。');
      partsB.push('五行力量逐个称过：' + weakWx + '只占全盘' + String(E._pyRound(sums[weakWx] / total * 100)) +
        '%，是最弱的一路；极弱之处即病处，' + weakWx + '对应' + WD_WX_ORGAN[weakWx] + '，所以列进今年的重点');
    }
    if (!partsV.length) {
      partsV.push('今年身体没有被流年引动的组合，五行也没有极旺极弱的偏科——今年是平稳年，' +
        '没有点名的薄弱处。平稳不等于放纵，作息和体检照旧。');
      partsB.push('逐项对过：十一种特殊组合，今年流年没有引动新的，原局自带的也没有；' +
        '五行力量称下来，最旺的一路' + topWx + '占' + String(E._pyRound(sums[topWx] / total * 100)) +
        '%，没到极旺线（四成），最弱的一路也没到极弱线。没有病处被点名，所以断你今年平稳');
    }
    var v = partsV.join('') + WD_HEALTH_TAIL;
    var b = '为什么这么断：' + partsB.join('；') + '。再提醒一句：这是命理对应说法，不是医学诊断，真有不舒服请去正规医疗机构。';
    return wdAns('health', v, b, '法门二通道一＋通道二（流年引动）',
      ['课程·法门二健康疾病门（第54、56张）', '君臣命理·君臣书调候节（同系旁参）'], '课程', '');
  }

  // ---------- 14. 今年有没有官非麻烦 ----------
  function wdGuanfeiYearSignals(C) {
    var p = C.pillars, ln = C.ln, counts = C.counts;
    var sig = [];
    var guanYear = ['正官', '偏官'].indexOf(ln.gan_god) >= 0 || ['正官', '偏官'].indexOf(ln.zhi_god) >= 0;
    var shangYear = ln.gan_god === '伤官' || ln.zhi_god === '伤官';
    var shangPan = wdPresent(counts, '伤官');
    var guanPan = wdPresent(counts, '正官', '偏官');
    if (shangYear && guanPan) {
      sig.push('伤官见官：今年流年' + ln.gz + '带伤官（' + (ln.gan_god === '伤官' ? ln.gan_god : ln.zhi_god) +
        '），你原局又有官星在盘——伤官见官，口舌、纠纷、跟上面顶牛，全在这一年');
    }
    if (guanYear && shangPan) {
      sig.push('官星带伤官底：今年流年官星到（' + (['正官', '偏官'].indexOf(ln.gan_god) >= 0 ? ln.gan_god : ln.zhi_god) +
        '），你原局伤官落在' + counts['伤官'].places.join('、') + '——官一到就被伤官顶着，麻烦找上门');
    }
    if ((ln.zhi_god === '偏官' || ln.gan_god === '偏官') && wdQishaControl(p).length === 0) {
      sig.push('七杀流年又无制：今年流年带七杀，你原局七杀没印化、没食伤制、没比劫合——' +
        '压力、是非、硬碰硬的事今年躲不开');
    }
    var mtype = wdMonthType(p)[0];
    var yearCai = ['正财', '偏财'].indexOf(ln.gan_god) >= 0 || ['正财', '偏财'].indexOf(ln.zhi_god) >= 0;
    if (mtype === '官杀月' && yearCai) {
      sig.push('官杀月逢财年：你生在官杀月（月支' + p.month.charAt(1) + '本气是官杀），定法摆明生官月不走财、走财容易有官非——' +
        '今年流年' + ln.gz + '正是财年，官非的口子开在钱上');
    }
    return sig;
  }
  function wdQLawsuit(C) {
    var sig = wdGuanfeiYearSignals(C);
    var gfHit = C.wealth.guanfei;
    if (sig.length) {
      var v = '今年有官非麻烦，提前防着走。占上的信号摆在这儿：' + sig.join('；') + '。' +
        '今年一条铁律：合同签字慢三拍，担保借贷不沾边，口舌之争能让就让——' +
        '麻烦不是大事起头，是小口角滚成大纠纷。';
      var b = '为什么这么断：官非看官杀和伤官这两路星在流年里怎么碰。逐项对过，今年占上的有' + sig.length +
        '项：' + sig.join('；') + '。信号在流年这一层是实的，所以断你今年有——防法也在断语里，今年把「慢」和「让」做到，这一关就过得去。';
      return wdAns('lawsuit', v, b, '流年官非信号（实现口径）',
        ['课程·伤多害（第53张）', '课程·官杀月走财（第77张）', '课程·七杀无制（第129张）', '子平·伤官见官'], '课程', '');
    }
    if (gfHit) {
      var v2 = '今年没有新引动的官非信号，但你原局底子带官非信号（报告里点过名）——' +
        '今年流年没把它们点着，所以今年是安静的一年。安静归安静，底子在盘里摆着，' +
        '大运换挡和官非运年那一层，照报告的交代防。';
      var b2 = '为什么这么断：官非分两层看。原局底子一层：你的底子有信号，报告的官非定断里写明了。' +
        '流年引动一层：今年流年' + C.ln.gz + '逐项对过——伤官不见官、官星不带伤、七杀不进年、财年不冲官杀月，' +
        '四样都没占上。底子有、引动无，所以断你今年没有，防的是将来引动之年。';
      return wdAns('lawsuit', v2, b2, '原局有信号而流年未引动',
        ['课程·官非信号集（第53、77、128、129、135张）', '子平·流年引动'], '课程', '');
    }
    var v3 = '今年没有官非麻烦，干净。流年这一层逐项对过，一样没占上；原局的官非底子也是空的。' +
      '今年放心做事，合同照签、活照干，官非这一格今年关着。';
    var b3 = '为什么这么断：两层都查了。原局一层：官杀多现为忌、伤官多现、官杀月走财运、阴干合官官受伤、' +
      '七杀无制，五条信号全检，无一命中。流年一层：今年流年' + C.ln.gz + '，伤官见官、七杀进年、财年冲官杀月，' +
      '逐项对过，一样没占上。两层全空，所以断你今年没有。';
    return wdAns('lawsuit', v3, b3, '官非两层全检无命中',
      ['课程·官非信号集（第53、77、128、129、135张）', '子平·流年引动'], '课程', '');
  }

  // ---------- 15. 这辈子有没有官非破财 ----------
  function wdQGuanfeiRich(C) {
    var w = C.wealth;
    var gf = w.guanfei, poor = w.poor_years;
    var rng = wdStepsRange(C.steps), y0 = rng[0], y1 = rng[1];
    if (gf && poor.length) {
      var v = '有，两样都占。官非的信号在原局摆着，破财的年份也扫得出来——先点最靠前的破财年：' +
        poor.slice(0, 3).map(function (y) { return y + '年'; }).join('、') + '。' +
        '你的功课是双层的：做人避官非，做事避破财年，两条线在报告里都写明了，照着走就躲得开大半。';
      var b = '为什么这么断：官非看原局信号集——官杀多现为忌、伤官多现、官杀月走财运、阴干合官官受伤、' +
        '七杀无制，五条逐条对过，你的盘占上了（细账在报告财务章里）。破财看流年扫描：从' + y0 + '年扫到' + y1 +
        '年，比劫夺财、财星逢冲、财来压身三种破财年，一共扫出' + poor.length + '个。官非有底、破财有年，' +
        '所以断你两样都占——占上了不可怕，点名了就能防。';
      return wdAns('guanfei_rich', v, b, '官非定断＋破财年扫描（必出11）',
        ['课程·官非信号集（第53、77、128、129、135张）', '课程·法门九流年扫描（实现口径）'], '课程', '');
    }
    if (gf) {
      var v2 = '官非有，破财年没有。有官非信号的是原局底子——这一辈子跟规则、跟上面打交道，' +
        '要比别人多留三个心眼。但流年层扫下来，你没有点名的破财年，钱这一块的命门不在年份上，' +
        '在别跟官非沾边：官非一沾，钱跟着遭殃。';
      var b2 = '为什么这么断：官非五条信号逐条对过，你的盘占上了（细账在报告里）；' +
        '破财年从' + y0 + '年逐年扫到' + y1 + '年，比劫夺财、财星逢冲、财来压身三种一样没扫出来。' +
        '所以断法是拆开的：官非占、破财年不占。你的钱不怕年份，怕的是官非连带——把官非防住，钱就保住。';
      return wdAns('guanfei_rich', v2, b2, '官非定断（必出11）',
        ['课程·官非信号集（第53、77、128、129、135张）', '课程·法门九流年扫描（实现口径）'], '课程', '');
    }
    if (poor.length) {
      var v3 = '官非没有，破财年有。官非这一格你是清白的，一辈子不用在这上头提心吊胆；' +
        '钱这一格有年份要点名：' + poor.slice(0, 3).map(function (y) { return y + '年'; }).join('、') +
        '——这些年管住钱包，就是你这辈子跟「破」字打交道的全部。';
      var b3 = '为什么这么断：官非五条信号逐条对过，一条没占上，这是原局给的清白。' +
        '破财年从' + y0 + '年逐年扫到' + y1 + '年，扫出' + poor.length + '个（比劫夺财、财星逢冲、财来压身）。' +
        '所以断法拆开：官非不占、破财年占。你的风险全在钱上、全在点名的年份里，年份之外，放心做事。';
      return wdAns('guanfei_rich', v3, b3, '官非定断＋破财年扫描（必出11）',
        ['课程·官非信号集（第53、77、128、129、135张）', '课程·法门九流年扫描（实现口径）'], '课程', '');
    }
    var v4 = '没有，两样都没有。官非的五条信号逐条检测，一条没占上；破财的年份逐年扫完，一个没扫出来。' +
      '这一格是你命里难得的干净格——官非不沾、破财无年，放心做事，话就说到这儿。';
    var b4 = '为什么这么断：官非看五条——官杀多现为忌、伤官多现、官杀月走财运、阴干合官官受伤、七杀无制，' +
      '你的盘逐条对过，占上的信号是零条。破财看三样——比劫夺财、财星逢冲、财来压身，' +
      '从' + y0 + '年扫到' + y1 + '年，占上的年份是零个。信号零、年份零，所以断你两样都没有。';
    return wdAns('guanfei_rich', v4, b4, '官非定断＋破财年扫描（必出11）',
      ['课程·官非信号集（第53、77、128、129、135张）', '课程·法门九流年扫描（实现口径）'], '课程', '');
  }

  var WD_HANDLERS = {
    job_change: wdQJobChange, startup: wdQStartup, partner: wdQPartner,
    direction: wdQDirection, love_when: wdQLoveWhen, love_taohua: wdQLoveTaohua,
    love_result: wdQLoveResult, wealth_year: wdQWealthYear,
    wealth_rich: wdQWealthRich, wealth_lose: wdQWealthLose,
    lend: wdQLend, buyhouse: wdQBuyhouse, health: wdQHealth,
    lawsuit: wdQLawsuit, guanfei_rich: wdQGuanfeiRich
  };
  function runWenda(pan, qid, year) {
    if (!WD_HANDLERS[qid]) {
      return wdNotLearned(qid, WD_QMAP[qid] ? '五源无一覆盖' : '问题不在清单内');
    }
    if (year === undefined || year === null) year = new Date().getFullYear();
    var C = wdCtx(pan, year);
    return WD_HANDLERS[qid](C);
  }
  function runWendaAll(pan, year) {
    if (year === undefined || year === null) year = new Date().getFullYear();
    var C = wdCtx(pan, year);
    return WD_QUESTIONS.map(function (q) { return WD_HANDLERS[q.id](C); });
  }


  // ================= 七域深化层（镜像 src/rules/domains.py） =================
  var DOM_CUR_YEAR = 2026;
  var DOM_XIANCHI = { '申': '酉', '子': '酉', '辰': '酉', '寅': '卯', '午': '卯', '戌': '卯', '巳': '午', '酉': '午', '丑': '午', '亥': '子', '卯': '子', '未': '子' };
  var DOM_YIMA = { '申': '寅', '子': '寅', '辰': '寅', '寅': '申', '午': '申', '戌': '申', '巳': '亥', '酉': '亥', '丑': '亥', '亥': '巳', '卯': '巳', '未': '巳' };
  var DOM_HONGLUAN = { '子': '卯', '丑': '寅', '寅': '丑', '卯': '子', '辰': '亥', '巳': '戌', '午': '酉', '未': '申', '申': '未', '酉': '午', '戌': '巳', '亥': '辰' };
  var DOM_PARTS = { '木': '肝胆、眼睛、免疫系统', '火': '心脏、血液循环系统', '土': '脾胃、消化系统', '金': '呼吸系统、鼻喉、皮肤', '水': '肾、泌尿系统' };
  var DOM_WUXING = ['木', '火', '土', '金', '水'];

  function domTianxi(yearZhi) { return E.ZHI.charAt((E.ZHI.indexOf(DOM_HONGLUAN[yearZhi]) + 6) % 12); }
  function domPct0(x) { return String(E._pyRound(x)); }
  function domFmtYears(ys, cap) { var a = ys.slice(); if (cap) a = a.slice(0, cap); return a.map(function (y) { return y + ' 年（' + yearGanzhi(y) + '年）'; }).join('、'); }
  function domPlaces(pos, god) { return pos.filter(function (p) { return p.shishen === god; }); }
  function domPlaceTxt(ps) {
    if (!ps.length) return '不现';
    return ps.slice(0, 3).map(function (p) {
      return POS_CN[p.where] + (p.kind === '天干' ? p.gan : p.zhi + '藏') + (p.kind === '藏干' ? p.gan : '');
    }).join('、');
  }
  function domZhiHasRen(pillars, col, dm) { return pillars[col].charAt(1) === REN[dm]; }
  function domElementShares(pillars) {
    var ws = scoreWangshai(pillars);
    var totals = { '木': 0, '火': 0, '土': 0, '金': 0, '水': 0 };
    ws.ledger.forEach(function (e) { totals[E.GAN_WUXING[E.GAN.indexOf(e['干'])]] += e['得分']; });
    var total = DOM_WUXING.reduce(function (s, w) { return s + totals[w]; }, 0);
    var out = {};
    DOM_WUXING.forEach(function (w) { out[w] = total <= 0 ? 0.0 : Math.round((totals[w] / total) * 10000) / 10000; });
    return out;
  }
  function domMaker(moduleName, source) {
    var tech = [], plain = [], basis = [], meta = [];
    return {
      add: function (t, p, b, rule, rings, weak) {
        tech.push(t); plain.push(p); basis.push(b);
        var m = { module: moduleName, rule: rule, source: source, basis: b, rings: rings };
        if (weak) m.weak = true;
        meta.push(m);
      },
      out: function () { return { tech: tech, plain: plain, basis: basis, meta: meta }; }
    };
  }

  function domCareerExtra(pan, ds, s2) {
    var pillars = pan.pillars;
    var pos = dsPositions(pillars), counts = dsGodCounts(pillars);
    var gs = dsGodScores(pillars), scores = gs[0];
    var fv = dsFavor(pillars);
    var M = domMaker('事业域', '七域深化·组合口径');
    var guan = scores['正官'] + scores['偏官'], yin = scores['正印'] + scores['偏印'];
    var shishang = scores['食神'] + scores['伤官'], cai = scores['正财'] + scores['偏财'];
    if (guan > 0 && yin > 0) {
      M.add('分项·岗位势：官印两星齐现（官杀账 ' + fmt1(guan) + ' 分、印账 ' + fmt1(yin) + ' 分），岗位势走平台与职级。',
        '分项·岗位势给你钉死：官和印两颗星都现，官账 ' + fmt1(guan) + ' 分、印账 ' + fmt1(yin) + ' 分——你适合在有台阶、有名分的位置上往上走，职级和平台就是你的势。单打独斗把这个势浪费了。',
        '因为岗位势看官和印这两颗星在不在：官星账 ' + fmt1(guan) + ' 分、印星账 ' + fmt1(yin) + ' 分，两颗星都有账、都有落点（官星落在' + domPlaceTxt(domPlaces(pos, '正官').concat(domPlaces(pos, '偏官'))) + '；印星落在' + domPlaceTxt(domPlaces(pos, '正印').concat(domPlaces(pos, '偏印'))) + '），官生印、印护身这条链在盘里是通的，所以岗位势照「平台职级」下',
        '岗位势·官印链', 2);
    } else if (shishang > 0 && cai > 0) {
      M.add('分项·岗位势：食伤与财两星齐现（食伤账 ' + fmt1(shishang) + ' 分、财账 ' + fmt1(cai) + ' 分），岗位势走产出变现。',
        '分项·岗位势给你钉死：食伤和财两颗星都现，食伤账 ' + fmt1(shishang) + ' 分、财账 ' + fmt1(cai) + ' 分——你的势在产出上：手艺、作品、业绩直接换钱的位置最对路，纯管理的空转岗耗你。',
        '因为岗位势看食伤和财这两颗星在不在：食伤账 ' + fmt1(shishang) + ' 分、财账 ' + fmt1(cai) + ' 分，两颗星都有账、都有落点（食伤落在' + domPlaceTxt(domPlaces(pos, '食神').concat(domPlaces(pos, '伤官'))) + '；财星落在' + domPlaceTxt(domPlaces(pos, '正财').concat(domPlaces(pos, '偏财'))) + '），食伤生财这条链在盘里是通的，所以岗位势照「产出变现」下',
        '岗位势·食伤生财链', 2);
    } else {
      M.add('分项·岗位势：官印链与食伤生财链都不齐（官 ' + fmt1(guan) + '、印 ' + fmt1(yin) + '、食伤 ' + fmt1(shishang) + '、财 ' + fmt1(cai) + ' 分），岗位势无链可依。',
        '分项·岗位势先记象：官印、食伤生财两条链都不齐，岗位的势没有一条链撑着——先按事业章钉死的路子走，岗位这一项不硬断。你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 的账就摆在这儿，链不齐是实情。',
        '因为岗位势要两颗星成链才算一面：官账 ' + fmt1(guan) + ' 分、印账 ' + fmt1(yin) + ' 分、食伤账 ' + fmt1(shishang) + ' 分、财账 ' + fmt1(cai) + ' 分，两条链各缺一头，只有星这一面、没有链这一面，所以岗位势只记象、不下死断',
        '岗位势·无链', 1, true);
    }
    var bijie = scores['比肩'] + scores['劫财'];
    var bjPos = domPlaces(pos, '比肩').concat(domPlaces(pos, '劫财'));
    if (bijie > 0 && fv.ji['比肩'] && cai > 0) {
      M.add('分项·合伙势：比劫账 ' + fmt1(bijie) + ' 分且为忌，财账 ' + fmt1(cai) + ' 分，合伙防分财。',
        '分项·合伙势给你钉死：比劫账 ' + fmt1(bijie) + ' 分、又是你的忌神，财账 ' + fmt1(cai) + ' 分摆在那儿——合伙最怕的就是这一格：钱一进来，比劫就来分。合伙可以，账目、股权、分钱规则必须先写死在纸上。',
        '因为合伙势看三面：比劫账 ' + fmt1(bijie) + ' 分（落点' + domPlaceTxt(bjPos) + '）、比劫在你盘里归忌神、财星账 ' + fmt1(cai) + ' 分有财可分——三面齐了，所以合伙势照「防分财」下',
        '合伙势·比劫为忌', 3);
    } else if (bijie > 0 && fv.xi['比肩']) {
      M.add('分项·合伙势：比劫账 ' + fmt1(bijie) + ' 分且为喜，合伙得力。',
        '分项·合伙势给你钉死：比劫账 ' + fmt1(bijie) + ' 分、又是你的喜神，比劫落在' + domPlaceTxt(bjPos) + '——合伙是你借力的路，兄弟伙、合伙人是真帮手。合伙势照「得力」下，但丑话说前头：得力也得对账，亲兄弟明算账。',
        '因为合伙势看两面：比劫账 ' + fmt1(bijie) + ' 分（落点' + domPlaceTxt(bjPos) + '）、比劫在你盘里归喜神——合伙人就是帮身的力量，所以合伙势照「得力」下',
        '合伙势·比劫为喜', 2);
    } else if (bijie === 0) {
      M.add('分项·合伙势：比肩劫财满盘不现，合伙无星可依。',
        '分项·合伙势先记象：比肩劫财在你盘里一个不见——合伙这件事没有星撑着，象上是独行路。真要合伙，靠合同不靠交情。',
        '因为合伙势先看比劫这颗星：你盘里比肩、劫财透藏全无，只有「不现」这一面，第二面印证没占齐，所以合伙势只记象、不下死断',
        '合伙势·比劫不现', 1, true);
    } else {
      M.add('分项·合伙势：比劫账 ' + fmt1(bijie) + ' 分，财账 ' + fmt1(cai) + ' 分，合伙中性。',
        '分项·合伙势给你摆明：比劫账 ' + fmt1(bijie) + ' 分，不为大忌、财账 ' + fmt1(cai) + ' 分——合伙不占大便宜也不吃大亏，成败看人选和规则，不看命里这一格。',
        '因为合伙势看三面：比劫账 ' + fmt1(bijie) + ' 分（落点' + domPlaceTxt(bjPos) + '）、喜忌上比劫不归大忌、财账 ' + fmt1(cai) + ' 分——没有一面走到极端，所以合伙势照「中性」下',
        '合伙势·中性', 2);
    }
    var monthZhi = pillars.month.charAt(1), yimaZhi = DOM_YIMA[pillars.day.charAt(1)];
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var start = Math.max(DOM_CUR_YEAR, birthYear + 16);
    var win = [];
    for (var y = start; y < start + 21; y++) {
      var yz = yearGanzhi(y).charAt(1), tags = [];
      if (dsChongPair(yz, monthZhi)) tags.push('流年冲事业宫');
      if (yz === yimaZhi) tags.push('流年带驿马');
      if (tags.length) win.push([y, tags.join('、')]);
    }
    if (win.length) {
      var named = win.slice(0, 6);
      M.add('分项·跳槽窗扫描（' + start + '–' + (start + 20) + ' 年）：命中 ' + win.length + ' 年——' + win.map(function (w) { return w[0] + ' 年' + w[1]; }).join('；') + '。',
        '分项·跳槽窗给你点名：' + domFmtYears(named.map(function (w) { return w[0]; })) + '。你月柱是' + pillars.month + '、日柱是' + pillars.day + '、日支定驿马是' + yimaZhi + '——这些年事业宫被流年冲动、或驿马到年，动是这一年的主题，想跳就趁这些年跳，别的年份先稳住。',
        '因为跳槽窗看引动：月柱' + pillars.month + '是事业宫、日柱' + pillars.day + '定驿马，逐年扫 ' + start + ' 到 ' + (start + 20) + ' 年，流年地支冲月支、或流年地支就是你驿马' + yimaZhi + '的年份一共 ' + win.length + ' 个，点名的这 ' + named.length + ' 个都在里头——宫被冲、马到年，两面都占，所以跳槽窗照这个单子下',
        '跳槽窗', 2);
    } else {
      M.add('分项·跳槽窗扫描（' + start + '–' + (start + 20) + ' 年）：无冲月柱、无驿马年。',
        '分项·跳槽窗给你摆明：从 ' + start + ' 年往后二十年逐年扫过，没有冲事业宫的年份、也没有驿马年——这二十年是守成的局，跳槽没有年份的风口，动不如静。',
        '因为跳槽窗看引动：月柱' + pillars.month + '是事业宫，逐年扫 ' + start + ' 到 ' + (start + 20) + ' 年，流年地支冲月支的年份一个没有、驿马' + yimaZhi + '到年的年份也一个没有，所以跳槽窗下「无风口」这一断',
        '跳槽窗·无', 2);
    }
    var dmC = pillars.day.charAt(0);
    var xiGods = {}, jiGods = {};
    Object.keys(fv.xi).forEach(function (g) { xiGods[g] = 1; });
    Object.keys(fv.ji).forEach(function (g) { jiGods[g] = 1; });
    var riseGods, riseChain;
    if (guan > 0 && yin > 0) { riseGods = { '正官': 1, '偏官': 1, '正印': 1, '偏印': 1 }; riseChain = '官印链'; }
    else if (shishang > 0 && cai > 0) { riseGods = { '食神': 1, '伤官': 1, '正财': 1, '偏财': 1 }; riseChain = '食伤生财链'; }
    else { riseGods = xiGods; riseChain = '喜用方向'; }
    var riseGodsTxt = Object.keys(riseGods).sort().join('、');
    var rise = [], fall = [];
    var guanPresent = counts['正官'].stem + counts['正官'].branch > 0;
    var sgPresent = counts['伤官'].stem + counts['伤官'].branch > 0;
    for (var ry = start; ry < start + 21; ry++) {
      var rgz = yearGanzhi(ry);
      var rgy = rgz.charAt(0), ryz = rgz.charAt(1);
      var gGod = shishen(dmC, rgy), zGod = dsBenqiShishen(dmC, ryz);
      if ((riseGods[gGod] || riseGods[zGod]) && !dsChongPair(ryz, monthZhi)) rise.push(ry);
      var frs = [];
      if (gGod === '伤官' && guanPresent) frs.push('伤官见官');
      if ((gGod === '正官' || gGod === '偏官') && sgPresent) frs.push('官星撞伤官');
      if ((jiGods[gGod] || jiGods[zGod]) && dsChongPair(ryz, monthZhi)) frs.push('忌神冲事业宫');
      if (frs.length) fall.push([ry, frs.join('、')]);
    }
    if (rise.length) {
      var namedR = rise.slice(0, 6);
      M.add('分项·起势年扫描（' + start + '–' + (start + 20) + ' 年）：命中 ' + rise.length + ' 年——' + rise.map(function (yy) { return yy + ' 年' + yearGanzhi(yy); }).join('；') + '。',
        '分项·起势年给你点名：' + domFmtYears(namedR) + '。你的事业靠' + riseChain + '发力，这些年流年带来的正是这条链上的星、又不冲你的事业宫' + pillars.month + '——势在这些年起来，升职、接大活、往上够一级，都挑这些年使劲。',
        '因为起势年看两面：流年干支带的十神要落在你事业发力的' + riseChain + '上（' + riseGodsTxt + '），流年地支又不能冲事业宫月支' + monthZhi + '，逐年扫 ' + start + ' 到 ' + (start + 20) + ' 年，两面占齐的年份一共 ' + rise.length + ' 个，点名的这 ' + namedR.length + ' 个都在里头，所以起势年照这个单子下',
        '起势年', 2);
    } else {
      M.add('分项·起势年扫描（' + start + '–' + (start + 20) + ' 年）：无一年占齐发力星到与不冲事业宫。',
        '分项·起势年给你摆明：从 ' + start + ' 年往后二十年逐年扫过，没有一年把你发力的星送到、又不冲事业宫——起势不靠流年撞，靠大运换挡，运到了势才起，这二十年先攒本事。',
        '因为起势年要两面占齐：流年带' + riseChain + '的星（' + riseGodsTxt + '）、又不冲月支' + monthZhi + '，逐年扫 ' + start + ' 到 ' + (start + 20) + ' 年占齐的年份是零个，所以起势年下「靠大运」这一断',
        '起势年·无', 2);
    }
    if (fall.length) {
      var namedF = fall.slice(0, 6);
      M.add('分项·受挫年扫描（' + start + '–' + (start + 20) + ' 年）：命中 ' + fall.length + ' 年——' + fall.map(function (w) { return w[0] + ' 年' + yearGanzhi(w[0]) + '（' + w[1] + '）'; }).join('；') + '。',
        '分项·受挫年给你点名：' + namedF.map(function (w) { return w[0] + ' 年（' + yearGanzhi(w[0]) + '年，' + w[1] + '）'; }).join('、') + '。这些年流年带伤官见官、官星撞伤官，或是忌神冲你的事业宫' + pillars.month + '——跟上级、跟规则最容易顶上，签约、表态、站队都收着点，熬过去就是了。',
        '因为受挫年看引动：原局正官' + (guanPresent ? '现' : '不现') + '、伤官' + (sgPresent ? '现' : '不现') + '，逐年扫 ' + start + ' 到 ' + (start + 20) + ' 年，流年伤官撞官星、官星撞伤官、忌神冲事业宫月支' + monthZhi + '的年份一共 ' + fall.length + ' 个，点名的这 ' + namedF.length + ' 个都在里头，所以受挫年照这个单子下',
        '受挫年', 2);
    } else {
      M.add('分项·受挫年扫描（' + start + '–' + (start + 20) + ' 年）：无伤官见官、无忌神冲事业宫。',
        '分项·受挫年给你摆明：从 ' + start + ' 年往后二十年逐年扫过，伤官见官、忌神冲事业宫的年份一个没有——事业这一路没有流年单点的坎，起伏跟着大运走。',
        '因为受挫年看三条引动：流年伤官撞原局官星、流年官星撞原局伤官、忌神流年冲月支' + monthZhi + '，逐年扫 ' + start + ' 到 ' + (start + 20) + ' 年占上的年份是零个，所以受挫年下「无单点坎」这一断',
        '受挫年·无', 2);
    }
    var wenchangZhi = { '甲': '巳', '乙': '午', '丙': '申', '丁': '酉', '戊': '申', '己': '酉', '庚': '亥', '辛': '子', '壬': '寅', '癸': '卯' }[dmC];
    var xuetangZhi = { '甲': '亥', '乙': '午', '丙': '寅', '丁': '酉', '戊': '寅', '己': '酉', '庚': '巳', '辛': '子', '壬': '申', '癸': '卯' }[dmC];
    var yinGans = GAN.split('').filter(function (g) { var s = shishen(dmC, g); return s === '正印' || s === '偏印'; });
    var yinGansTxt = yinGans.slice().sort().join('、');
    var exam = [];
    for (var ey = birthYear + 6; ey <= birthYear + 30; ey++) {
      var egz = yearGanzhi(ey);
      var ers = [];
      if (yinGans.indexOf(egz.charAt(0)) >= 0) ers.push('流年透' + shishen(dmC, egz.charAt(0)));
      if (egz.charAt(1) === wenchangZhi) ers.push('文昌到年');
      if (egz.charAt(1) === xuetangZhi) ers.push('学堂到年');
      if (ers.length) exam.push([ey, ers.join('、')]);
    }
    if (exam.length) {
      var namedE = exam.slice(0, 6);
      M.add('分项·考试关键年扫描（' + (birthYear + 6) + '–' + (birthYear + 30) + ' 年）：命中 ' + exam.length + ' 年——' + exam.map(function (w) { return w[0] + ' 年' + yearGanzhi(w[0]) + '（' + w[1] + '）'; }).join('；') + '。',
        '分项·考试关键年给你点名：' + namedE.map(function (w) { return w[0] + ' 年（' + yearGanzhi(w[0]) + '年，' + w[1] + '）'; }).join('、') + '。你日干' + dmC + '定文昌在' + wenchangZhi + '、学堂在' + xuetangZhi + '——这些年印星透年、或文昌学堂到年，考试运最旺：升学、考证、考编这种一锤定音的考，挑这些年上，事半功倍。',
        '因为考试关键年看两面：流年天干透印星（你的印星干是' + yinGansTxt + '）、或流年地支到文昌' + wenchangZhi + '、学堂' + xuetangZhi + '，学龄窗 ' + (birthYear + 6) + ' 到 ' + (birthYear + 30) + ' 年逐年扫过，占上一面的年份一共 ' + exam.length + ' 个，点名的这 ' + namedE.length + ' 个都在里头，所以考试关键年照这个单子下',
        '考试关键年', 2);
    } else {
      M.add('分项·考试关键年扫描（' + (birthYear + 6) + '–' + (birthYear + 30) + ' 年）：无印星透年、无文昌学堂到年。',
        '分项·考试关键年给你摆明：学龄那段年份逐年扫过，印星透年、文昌学堂到年的年份一个没有——你的考试不吃年份的风口，吃的是平时积累，逢考稳住心态比挑年份重要。',
        '因为考试关键年看两面：流年透印星干' + (yinGansTxt || '无') + '、或流年地支到文昌' + wenchangZhi + '、学堂' + xuetangZhi + '，学龄窗 ' + (birthYear + 6) + ' 到 ' + (birthYear + 30) + ' 年逐年扫过占上的年份是零个，所以考试关键年下「无风口」这一断',
        '考试关键年·无', 2);
    }
    var shaRules = s2.shensha.meta.map(function (m) { return m.rule; });
    var wen = shaRules.filter(function (r) { return r === '文昌' || r === '学堂'; });
    if (yin > 0 && wen.length) {
      M.add('分项·学业势：印账 ' + fmt1(yin) + ' 分，神煞占' + wen.join('、') + '，学业有根。',
        '分项·学业势给你钉死：印账 ' + fmt1(yin) + ' 分，印星落在' + domPlaceTxt(domPlaces(pos, '正印').concat(domPlaces(pos, '偏印'))) + '，' + wen.join('、') + '又占上了——读书、考试、拿证这条路你有根，越往专业深处走越占便宜。',
        '因为学业势看两面：印星账 ' + fmt1(yin) + ' 分（落点' + domPlaceTxt(domPlaces(pos, '正印').concat(domPlaces(pos, '偏印'))) + '）、神煞里' + wen.join('、') + '现身——两面齐了，所以学业势照「有根」下',
        '学业势·印与文星', 2);
    } else if (yin > 0) {
      M.add('分项·学业势：印账 ' + fmt1(yin) + ' 分，文昌学堂不现。',
        '分项·学业势给你摆明：印账 ' + fmt1(yin) + ' 分，吸收和靠山这一面有；文昌、学堂没占上，考试运不额外加分——学业靠印的底子走，稳扎稳打。',
        '因为学业势看两面：印星账 ' + fmt1(yin) + ' 分（落点' + domPlaceTxt(domPlaces(pos, '正印').concat(domPlaces(pos, '偏印'))) + '）占上了，神煞文昌、学堂两样都没现——一面强、一面缺，所以学业势照「靠印」下',
        '学业势·靠印', 2);
    } else {
      M.add('分项·学业势：印星满盘不现，文昌学堂不现。',
        '分项·学业势先记象：印星不见、文昌学堂也不见——学业这一项没有星撑，象上是靠手艺和经验吃饭的路，读书考试不硬断。你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里印星的影子都找不出来。',
        '因为学业势先看印星：你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里正印偏印透藏全无，神煞文昌、学堂也没现，只有「不现」这一面，所以学业势只记象、不下死断',
        '学业势·无印', 1, true);
    }
    // ---- 深化·学历定档（印＋文星＋官印链三面） ----
    var wenAll = shaRules.filter(function (r) { return ['文昌', '学堂', '词馆'].indexOf(r) >= 0; });
    var yinTou = pos.some(function (p) { return (p.shishen === '正印' || p.shishen === '偏印') && p.kind === '天干'; });
    var yinCang = pos.some(function (p) { return (p.shishen === '正印' || p.shishen === '偏印') && p.kind === '藏干'; });
    var yinRooted = yinTou && yinCang;
    var yinMonth = ['正印', '偏印'].indexOf(shishen(dmC, pillars.month.charAt(0))) >= 0 || ['正印', '偏印'].indexOf(dsBenqiShishen(dmC, pillars.month.charAt(1))) >= 0;
    var eduTier, eduRings;
    if (yin >= 6 && wenAll.length && guan > 0) { eduTier = '研究生'; eduRings = 3; }
    else if (yin >= 4 && (wenAll.length || (guan > 0 && (yinRooted || yinMonth)))) { eduTier = '本科'; eduRings = 2; }
    else if (yin >= 2.5 || (yin > 0 && wenAll.length)) { eduTier = '大专'; eduRings = 2; }
    else if (yin > 0) { eduTier = '高中中专'; eduRings = 2; }
    else { eduTier = '高中以下'; eduRings = 2; }
    var eduFact = '印账 ' + fmt1(yin) + ' 分（' + (yin > 0 ? '落点' + domPlaceTxt(domPlaces(pos, '正印').concat(domPlaces(pos, '偏印'))) : '满盘不现') + '）、文星占' + (wenAll.length ? wenAll.join('、') : '无') + '、官杀账 ' + fmt1(guan) + ' 分、印' + (yinRooted ? '透而有根' : (yinMonth ? '坐月令' : '根气平常'));
    M.add('学历定档：' + eduTier + '。' + eduFact + '。（深化口径：印星/文昌学堂词馆/官印链）',
      '学历给你钉死：' + eduTier + '这一档。账摆在这儿：' + eduFact + '。' + (eduTier === '研究生' ? '印厚、文星占、官印成链——读书这条路你走到顶格，文凭就是你的硬通货。' : eduTier === '本科' ? '印有底子、文星或官印链占上一面——正经本科是你的落点，专业挑实用的走。' : eduTier === '大专' ? '印有一份、不到厚的那一格——大专是你的落点，学历之外靠证书和手艺补。' : eduTier === '高中中专' ? '印薄、文星不占——学历就到高中中专这一档，你的路不在文凭上，在手艺和经验上。' : (wenAll.length ? '印星满盘不现——文星占了' + wenAll.join('、') + '也白搭：文星是考试的运，印星才是文凭的本体，本体不现，运再好也托不起文凭' : '印星满盘不现、文星不占') + '——学历这一档就到高中以下，读书不是你的路，早出来学手艺、闯社会才是正道。'),
      '因为学历看三面：印星是吸收和文凭，账 ' + fmt1(yin) + ' 分；文昌、学堂、词馆是考试文星，占了' + (wenAll.length ? wenAll.join('、') : '无') + '；官杀账 ' + fmt1(guan) + ' 分，官印成链才托得起高学历——三面合下来落在「' + eduTier + '」这一档，所以学历照这一档下',
      '学历定档·' + eduTier, eduRings);
    // ---- 深化·求学顺逆＋升学窗 ----
    var yinZhis = [];
    pos.forEach(function (p) { if ((p.shishen === '正印' || p.shishen === '偏印') && yinZhis.indexOf(pillars[p.where].charAt(1)) < 0) yinZhis.push(pillars[p.where].charAt(1)); });
    var yinChonged = yinZhis.filter(function (z) {
      return COLS.some(function (c) { return pillars[c].charAt(1) !== z && dsChongPair(pillars[c].charAt(1), z); });
    });
    var caiPoYin = cai >= 6 && yin > 0;
    var eduSmooth, eduSmoothTxt;
    if (yin === 0) { eduSmooth = '无星'; eduSmoothTxt = '求学顺逆这一条无星可依：印不现，读书这条线没有先天顺逆可言，全看后天环境。'; }
    else if (caiPoYin || yinChonged.length) {
      eduSmooth = '有波折';
      eduSmoothTxt = '求学这条路给你钉死：有波折。' + (caiPoYin ? '财账 ' + fmt1(cai) + ' 分压着印账 ' + fmt1(yin) + ' 分——财多破印，读书的心思被钱和事分走，学业容易在半路拐弯。' : '') + (yinChonged.length ? '印星落支' + yinChonged.join('、') + '被同盘地支冲着——印根不稳，求学路上有换学校、换方向、断档重来的波折。' : '') + '波折归波折，档位照上面定的走，把波折年份避开就是顺。';
    } else if (yinRooted || yinMonth || wenAll.length) {
      eduSmooth = '顺';
      eduSmoothTxt = '求学这条路给你钉死：顺。印' + (yinRooted ? '透而有根' : (yinMonth ? '坐月令得地' : '有文星' + wenAll.join('、') + '扶着')) + '，财不破印、印根不逢冲——从小学到拿文凭，一路是顺着走的，贵人和老师缘也占上。';
    } else {
      eduSmooth = '平稳';
      eduSmoothTxt = '求学这条路给你钉死：平稳。印有根基、不破不冲，也没有文星额外加分——顺不顺全看用不用功，命里这一格不添乱也不帮忙。';
    }
    var eduWin = [];
    for (var ey2 = birthYear + 15; ey2 <= birthYear + 23; ey2++) {
      var egz2 = yearGanzhi(ey2), etrs = [];
      if (yinGans.indexOf(egz2.charAt(0)) >= 0) etrs.push('印星透年');
      if (egz2.charAt(1) === wenchangZhi) etrs.push('文昌到年');
      if (egz2.charAt(1) === xuetangZhi) etrs.push('学堂到年');
      if (etrs.length) eduWin.push([ey2, egz2, etrs]);
    }
    var gkWin = eduWin.filter(function (w) { return w[0] >= birthYear + 17 && w[0] <= birthYear + 19; });
    M.add('求学顺逆：' + eduSmooth + '；升学窗命中 ' + eduWin.length + ' 年。（深化口径）',
      eduSmoothTxt + (gkWin.length ? '升学的年份给你点名：高考三年窗（' + (birthYear + 17) + '–' + (birthYear + 19) + ' 年）里占上文星引动的是' + gkWin.map(function (w) { return w[0] + '年（' + w[1] + '年，' + w[2].join('、') + '）'; }).join('、') + '——大考挑这些年使劲，临场运站在你这边。' + (eduWin.length > gkWin.length ? '另外 ' + eduWin.filter(function (w) { return w[0] < birthYear + 17 || w[0] > birthYear + 19; }).map(function (w) { return w[0] + '年'; }).join('、') + ' 也有引动，中考、考研、考证都用得上。' : '') : '升学的年份给你点名：高考三年窗（' + (birthYear + 17) + '–' + (birthYear + 19) + ' 年）逐年扫过，印星透年、文昌学堂到年一个没有——大考不吃年份的风口，全靠平时功夫，稳住心态比什么都强。'),
      '因为求学顺逆看印的处境：印账 ' + fmt1(yin) + ' 分，' + (caiPoYin ? '财账 ' + fmt1(cai) + ' 分过了破印的线，' : '财不破印，') + (yinChonged.length ? '印落支' + yinChonged.join('、') + '被冲，' : '印根不逢冲，') + '所以顺逆照「' + eduSmooth + '」下；升学窗是从 ' + (birthYear + 15) + ' 年逐年扫到 ' + (birthYear + 23) + ' 年，印星透年、文昌' + wenchangZhi + '学堂' + xuetangZhi + '到年的年份一共 ' + eduWin.length + ' 个，高考窗里占上 ' + gkWin.length + ' 个',
      '求学顺逆·' + eduSmooth, 2);
    // ---- 深化·职业点名（按做功路径强弱排序） ----
    var jobCands = [];
    function jobCand(order, label, jobs, score, fact) { jobCands.push({ order: order, label: label, jobs: jobs, score: score, fact: fact }); }
    if (guan > 0 && yin > 0) jobCand(1, '公职编制', '公务员、事业单位与国企管理岗、编制内教师', guan + yin, '官印相生，官账 ' + fmt1(guan) + ' 分、印账 ' + fmt1(yin) + ' 分');
    if ((counts['伤官'].stem + counts['伤官'].branch) > 0 && yin > 0) jobCand(2, '教师培训', '教师、培训讲师、医生、编辑出版、设计师', scores['伤官'] + yin, '伤官配印，伤官账 ' + fmt1(scores['伤官']) + ' 分、印账 ' + fmt1(yin) + ' 分');
    if (shishang > 0 && cai > 0) jobCand(3, '个体经商', fv.strong ? '个体经商老板、电商经营、餐饮店主、销售代理' : '技术骨干、销售业务、靠手艺接单吃饭', shishang + cai, '食伤生财，食伤账 ' + fmt1(shishang) + ' 分、财账 ' + fmt1(cai) + ' 分、身' + (fv.strong ? '强担得起' : '弱先攒本事'));
    if (shishang > guan && guan > 0) jobCand(4, '技术专家', '工程师、技术专家、项目负责人、律师', shishang, '食伤制杀，食伤账 ' + fmt1(shishang) + ' 分大于官杀账 ' + fmt1(guan) + ' 分');
    if (cai > 0 && guan > 0) jobCand(5, '企业管理', '企业高管、银行与金融机构管理岗、行政管理', cai + guan, '财生官，财账 ' + fmt1(cai) + ' 分、官账 ' + fmt1(guan) + ' 分');
    if (bijie > 0 && cai > 0) jobCand(6, '团队经营', '工程承包、物流运输、带团队的合伙经营', bijie + cai, '比劫制财，比劫账 ' + fmt1(bijie) + ' 分、财账 ' + fmt1(cai) + ' 分');
    if (COLS.some(function (c) { return pillars[c].charAt(1) === REN[dmC]; }) && guan > 0) jobCand(7, '军警执法', '军警、执法人员、外科医生、运动员', guan + 3, '羊刃在盘、官杀制刃');
    if ((counts['偏印'].stem + counts['偏印'].branch) > 0) jobCand(8, '偏门专长', '命理玄学、心理咨询、专门技术、偏科医生', scores['偏印'] + (fv.xi['偏印'] ? 2 : 0), '偏印现，偏印账 ' + fmt1(scores['偏印']) + ' 分');
    var yimaCount = COLS.filter(function (c) { return YIMA_ZHI[pillars[c].charAt(1)]; }).length;
    if (yimaCount) jobCand(9, '贸易流通', '贸易、物流运输、外勤销售', yimaCount * 2, '驿马现 ' + yimaCount + ' 处');
    var jobOut = M.out();
    if (jobCands.length) {
      jobCands.sort(function (a, b) { return (b.score - a.score) || (a.order - b.order); });
      var topJobs = jobCands.slice(0, 3);
      jobOut.tech.push('职业点名（做功强弱排序）：' + topJobs.map(function (j, i) { return (i + 1) + '. ' + j.label + '——' + j.jobs + '（' + fmt1(j.score) + ' 分）'; }).join('；') + '。（深化口径：十神做功路径）');
      jobOut.plain.push('具体干什么给你点名，按强弱排：' + topJobs.map(function (j, i) { return '第' + ['一', '二', '三'][i] + '，' + j.jobs; }).join('；') + '。排在第一的是主路，后面的是副线——主路定终身，副线做补充，别把顺序干反了。');
      jobOut.basis.push('因为职业点名按做功路径的账排强弱：' + topJobs.map(function (j) { return j.label + '靠' + j.fact; }).join('；') + '——哪条做功路径的账厚、链通，哪一行就排前面，所以点名照这个顺序下');
      jobOut.meta.push({ module: '事业域', rule: '职业点名', source: '深化口径（十神做功与宾主）', basis: jobOut.basis[jobOut.basis.length - 1], rings: 2 });
      jobOut.summary = { edu_tier: eduTier, edu_smooth: eduSmooth, jobs: topJobs.map(function (j) { return j.label; }) };
    } else {
      var godScoresList = [['正官', guan, '行政、管理岗'], ['正印', yin, '文职、教育辅助岗'], ['食神', shishang, '手艺、技术活'], ['正财', cai, '销售、经营类工作'], ['比肩', bijie, '体力与团队型工作']];
      godScoresList.sort(function (a, b) { return b[1] - a[1]; });
      var topGod = godScoresList[0];
      jobOut.tech.push('职业点名：做功路径无成链者，按最旺十神' + topGod[0] + '（' + fmt1(topGod[1]) + ' 分）推。（深化口径）');
      jobOut.plain.push('具体干什么给你点名：成链的做功路径一条没有，按你最旺的' + topGod[0] + '推，主路是' + topGod[2] + '。这一条只有一面占上，只作方向参考，不下死断。');
      jobOut.basis.push('因为食伤生财、官印相生、食伤制杀、财生官、比劫制财五条做功路径逐条对过，一条链都没通，只剩最旺十神' + topGod[0] + '账 ' + fmt1(topGod[1]) + ' 分这一面，所以职业只推方向、不下死断');
      jobOut.meta.push({ module: '事业域', rule: '职业点名·无链', source: '深化口径（十神做功与宾主）', basis: jobOut.basis[jobOut.basis.length - 1], rings: 1, weak: true });
      jobOut.summary = { edu_tier: eduTier, edu_smooth: eduSmooth, jobs: [topGod[2]] };
    }
    return jobOut;
  }

  function domTaohua(pan, ds) {
    var pillars = pan.pillars, gender = pan.input.gender;
    var dm = pillars.day.charAt(0);
    var pos = dsPositions(pillars), counts = dsGodCounts(pillars);
    var gs = dsGodScores(pillars), scores = gs[0];
    var fv = dsFavor(pillars);
    var kongwang = (pan.kongwang || {}).by_day_pillar || [];
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var dayZhi = pillars.day.charAt(1), yearZhi = pillars.year.charAt(1);
    var xcDay = DOM_XIANCHI[dayZhi], xcYear = DOM_XIANCHI[yearZhi], xc = xcDay;
    var xcCols = COLS.filter(function (c) { return pillars[c].charAt(1) === xc; });
    var xcColsYear = xcYear !== xc ? COLS.filter(function (c) { return pillars[c].charAt(1) === xcYear; }) : xcCols;
    var xcGod = dsBenqiShishen(dm, xc);
    var xcIsXi = !!fv.xi[xcGod], xcIsJi = !!fv.ji[xcGod];
    var xcChong = COLS.filter(function (c) { return xcCols.indexOf(c) < 0 && dsChongPair(pillars[c].charAt(1), xc); });
    var xcKong = kongwang.indexOf(xc) >= 0;
    var xcHeDay = dsLiuhePair(xc, dayZhi), xcInDay = dayZhi === xc;
    var hl = DOM_HONGLUAN[yearZhi], tx = domTianxi(yearZhi);
    var hlCols = COLS.filter(function (c) { return pillars[c].charAt(1) === hl; });
    var txCols = COLS.filter(function (c) { return pillars[c].charAt(1) === tx; });
    var mainGod = gender === 'M' ? '正财' : '正官', sideGod = gender === 'M' ? '偏财' : '偏官';
    var twoTou = counts[mainGod].stem > 0 && counts[sideGod].stem > 0;
    var msum = ds.marriage.summary;
    var taohuaHard = !!msum.taohua && (xcIsJi || xcChong.length > 0 || twoTou);
    var M = domMaker('桃花', '七域深化·咸池红鸾通行查表');
    function colTxt(cols) { return cols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'); }
    var xcFact = '你的桃花星（咸池）按日支' + dayZhi + '定在' + xc
      + (xcCols.length ? '，落在' + colTxt(xcCols) : '，四柱里不现')
      + (xcYear !== xc ? '；按年支' + yearZhi + '定的咸池是' + xcYear + (xcColsYear.length ? '，落在' + colTxt(xcColsYear) : '，也不现') : '')
      + '；咸池本气是' + xcGod + '，归你' + (xcIsXi ? '喜' : '忌') + '神';
    var points = xcCols.length + hlCols.length + txCols.length + (twoTou ? 1 : 0);
    var level, p;
    if (xcCols.length && points >= 3) {
      level = '旺';
      p = '桃花定断给你钉死：旺。桃花星咸池' + xc + '落在' + xcCols.map(function (c) { return POS_CN[c]; }).join('、') + '，红鸾天喜又占上' + (hlCols.concat(txCols).map(function (c) { return POS_CN[c]; }).join('、') || '一处') + '——你这盘的桃花是明着旺的，异性缘主动找上门是常态，管住不管住，全看你自己。';
    } else if (xcCols.length) {
      level = '有象';
      p = '桃花定断给你钉死：有桃花，不算泛滥。咸池' + xc + '落在' + xcCols.map(function (c) { return POS_CN[c]; }).join('、') + '——缘分的口子开着，但没到招蜂引蝶的地步，来的是正经机会多。';
    } else {
      level = '弱';
      p = '桃花定断给你钉死：弱。咸池' + xc + '在你四柱里不现，按年支' + yearZhi + '定的红鸾' + hl + '、天喜' + tx + '也不占——你不是靠桃花吃饭的人，缘分走的是配偶星的正路，来一个是一个。';
    }
    M.add('桃花定断：咸池' + xc + '（日支' + dayZhi + '定），落柱 ' + (xcCols.map(function (c) { return POS_CN[c]; }).join('、') || '不现')
        + '；红鸾' + hl + '落柱 ' + (hlCols.map(function (c) { return POS_CN[c]; }).join('、') || '不现')
        + '；天喜' + tx + '落柱 ' + (txCols.map(function (c) { return POS_CN[c]; }).join('、') || '不现')
        + '；配偶星两透=' + (twoTou ? '是' : '否') + '，桃花分 ' + points + '。',
      p,
      '因为桃花先认星：' + xcFact + '；红鸾按年支' + yearZhi + '定在' + hl + (hlCols.length ? '，落在' + colTxt(hlCols) : '，四柱不现')
        + '，天喜定在' + tx + (txCols.length ? '，落在' + colTxt(txCols) : '，四柱不现') + '；' + mainGod + '与' + sideGod + (twoTou ? '两透占上了' : '没有两透') + '——星、宫、喜忌三面都摆出来了，所以桃花旺弱照「' + level + '」下',
      '桃花定断·旺弱', 3);
    if (xcCols.length && (xcInDay || xcHeDay) && xcIsXi) {
      M.add('分项·正桃花：咸池' + xc + (xcInDay ? '就坐在婚姻宫日支' : '与婚姻宫日支' + dayZhi + '六合') + '，咸池本气' + xcGod + '为喜，正桃花格成。',
        '分项·正桃花给你钉死：你的桃花是正桃花——咸池' + xc + (xcInDay ? '就坐在婚姻宫里' : '跟婚姻宫六合、往宫里贴') + '，本气' + xcGod + '又是你的喜神。这样的桃花来的是能往婚姻里走的人，缘分和正缘是一条线，不用绕。',
        '因为正桃花看三面：咸池' + xc + '落在' + colTxt(xcCols) + '、' + (xcInDay ? '咸池就是日支婚姻宫本身' : '咸池与日支' + dayZhi + '六合') + '、咸池本气' + xcGod + '归喜神——桃花星、婚姻宫、喜忌三面齐了，所以正桃花照「格成」下',
        '正桃花·格成', 3);
    } else if (xcCols.length) {
      M.add('分项·正桃花：咸池' + xc + '落' + xcCols.map(function (c) { return POS_CN[c]; }).join('、') + '，与婚姻宫不合不坐，咸池本气' + xcGod + '为' + (xcIsXi ? '喜' : '忌') + '，正桃花格未成。',
        '分项·正桃花给你摆明：正桃花的格没成——咸池' + xc + '在' + xcCols.map(function (c) { return POS_CN[c]; }).join('、') + '，跟婚姻宫不坐不合，本气' + xcGod + '还是' + (xcIsXi ? '喜' : '忌') + '神。桃花有归有，正缘还得从配偶星那条正路走，桃花这一路来的人，先看清再说。',
        '因为正桃花要咸池贴婚姻宫又为喜才算格成：你盘里咸池' + xc + '落在' + colTxt(xcCols) + '，跟日支' + dayZhi + '不坐不合，本气' + xcGod + '归' + (xcIsXi ? '喜' : '忌') + '神——宫这一面没贴上，所以正桃花下「格未成」这一断',
        '正桃花·未成', 2);
    } else {
      M.add('分项·正桃花：咸池' + xc + '四柱不现，正桃花无星可依。',
        '分项·正桃花先记象：咸池不现，正桃花没有星——你的缘分不从桃花这条路来，从配偶星' + mainGod + '那条正路来，' + mainGod + '的落点在' + domPlaceTxt(domPlaces(pos, mainGod).concat(domPlaces(pos, sideGod))) + '，慢是慢点，来得正。你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里桃花星的影子都找不出来。',
        '因为正桃花先看咸池这颗星：按日支' + dayZhi + '定的咸池是' + xc + '，你四柱' + COLS.map(function (c) { return pillars[c]; }).join(' ') + '里没有这个字，只有「不现」这一面，所以正桃花只记象、不下死断',
        '正桃花·无星', 1, true);
    }
    var lan = [];
    if (twoTou) lan.push('配偶星' + mainGod + '与' + sideGod + '两透');
    if (xcChong.length) lan.push('咸池' + xc + '被' + colTxt(xcChong) + '冲');
    if (xcIsJi && xcCols.length) lan.push('咸池本气' + xcGod + '为忌');
    if (lan.length) {
      M.add('分项·烂桃花：命中 ' + lan.join('；') + '。',
        '分项·烂桃花给你钉死：占上了——' + lan.join('；') + '。这一类桃花来得快、去得也快，带的全是麻烦：耗钱、耗名声、耗正缘。话说死：这类人一律不沾，沾上就是事。',
        '因为烂桃花看三面：' + lan.join('；') + '——占上的这几面都是盘里摆着的事实：星（' + mainGod + '透 ' + counts[mainGod].stem + '、' + sideGod + '透 ' + counts[sideGod].stem + '）、宫与冲（' + (xcChong.length ? '咸池被' + colTxt(xcChong) + '冲' : '咸池无冲') + '）、喜忌（咸池本气' + xcGod + '归' + (xcIsXi ? '喜' : '忌') + '神），所以烂桃花照「占上」下',
        '烂桃花', lan.length === 1 ? 2 : 3);
    } else {
      M.add('分项·烂桃花：两透无、咸池无冲、咸池不为忌，烂桃花不占。',
        '分项·烂桃花给你钉死：不占。配偶星没有两透，咸池' + xc + '没被冲、也不为忌——烂桃花的那几条路你一条没占上，感情里的麻烦来自选择，不来自命里的桃花债。你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 的账摆在这儿。',
        '因为烂桃花逐条对过：你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里' + mainGod + '透 ' + counts[mainGod].stem + '、' + sideGod + '透 ' + counts[sideGod].stem + '，不成两透；咸池' + xc + (xcCols.length ? '落在' + xcCols.map(function (c) { return POS_CN[c]; }).join('、') : '不现') + '，本气' + xcGod + '归喜神——三面都没占上，所以烂桃花下「不占」这一断',
        '烂桃花·不占', 2);
    }
    var jie = [], sha = [];
    if (xcChong.length && (xcIsJi || twoTou)) jie.push('咸池被冲又' + (xcIsJi ? '为忌' : '叠上配偶星两透'));
    if (msum.taohua && taohuaHard) jie.push('姻缘域里两透犯桃花的硬信号成立');
    if (xcKong) sha.push('咸池' + xc + '落空亡（日旬空亡' + kongwang.join('、') + '）');
    var renCols = xcCols.filter(function (c) { return domZhiHasRen(pillars, c, dm); });
    if (renCols.length) sha.push('咸池与羊刃同柱（' + colTxt(renCols) + '）');
    if (jie.length || sha.length) {
      var parts = [];
      if (jie.length) parts.push('劫占上了：' + jie.join('；') + '——桃花动成事端的那一面在你盘里成立，逢桃花年更要收着');
      if (sha.length) parts.push('煞占上了：' + sha.join('；') + '——桃花带煞，来的人带刺，近身之前先留三分清醒');
      if (!jie.length) parts.push('劫没占上：咸池没被冲成劫的那一格');
      if (!sha.length) parts.push('煞没占上：咸池不落空亡、也不与羊刃同柱');
      var weakJS = !(jie.length && sha.length) && (jie.length + sha.length) < 2;
      M.add('分项·桃花劫煞：劫 ' + (jie.join('、') || '无') + '；煞 ' + (sha.join('、') || '无') + '。',
        '分项·桃花劫与煞给你钉死：' + parts.join('；') + '。你四柱是' + COLS.map(function (c) { return pillars[c]; }).join(' ') + '。',
        '因为桃花劫煞分开看：劫看冲与忌——' + (jie.length ? jie.join('；') : '咸池无冲成劫的组合') + '；煞看空亡与羊刃——' + (sha.length ? sha.join('；') : '咸池不落空亡、不同柱见刃') + '。你的四柱是' + COLS.map(function (c) { return pillars[c]; }).join(' ') + '，咸池是' + xc + '、落在' + (colTxt(xcCols) || '四柱不现') + '，日旬空亡是' + (kongwang.join('、') || '无') + '，羊刃' + REN[dm] + '的落柱是' + (COLS.filter(function (c) { return domZhiHasRen(pillars, c, dm); }).map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') || '无') + '——两面分开对完，所以劫煞照这个单子下',
        '桃花劫煞', weakJS ? 1 : 2, weakJS);
    } else {
      M.add('分项·桃花劫煞：劫无、煞无。',
        '分项·桃花劫与煞给你钉死：都不占。咸池' + xc + '没被冲、本气不为忌，配偶星没两透犯硬格；咸池也不落空亡（日旬空亡' + (kongwang.join('、') || '无') + '）、不与羊刃同柱——桃花这一块没有劫煞压着，干净。你四柱是' + COLS.map(function (c) { return pillars[c]; }).join(' ') + '。',
        '因为劫煞逐项对过：你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + '；咸池' + xc + (xcCols.length ? '落在' + xcCols.map(function (c) { return POS_CN[c]; }).join('、') : '不现') + '、没被冲，本气' + xcGod + '归喜神，配偶星不两透；空亡是' + (kongwang.join('、') || '无') + '，咸池不在里头；羊刃' + dm + '藏在' + REN[dm] + '，咸池落柱' + (xcCols.map(function (c) { return POS_CN[c]; }).join('、') || '无') + '跟它不同柱——两面都没占上，所以劫煞下「全无」这一断',
        '桃花劫煞·全无', 2);
    }
    var spGans = {};
    E.GAN.split('').forEach(function (g) { if (shishen(dm, g) === mainGod || shishen(dm, g) === sideGod) spGans[g] = 1; });
    var hits = [];
    for (var yy = birthYear + 15; yy < birthYear + 76; yy++) {
      var gz = yearGanzhi(yy), tags = [];
      if (gz.charAt(1) === xc) tags.push('咸池到年');
      if (gz.charAt(1) === hl) tags.push('红鸾到年');
      if (gz.charAt(1) === tx) tags.push('天喜到年');
      if (spGans[gz.charAt(0)]) tags.push('配偶星透年');
      if (dsChongPair(gz.charAt(1), xc) && xcCols.length) tags.push('流年冲咸池');
      if (tags.length) hits.push([yy, tags.join('、')]);
    }
    var namedY = hits.slice(0, 8);
    M.add('分项·桃花年份扫描（' + (birthYear + 15) + '–' + (birthYear + 75) + ' 年）：命中 ' + hits.length + ' 年——' + hits.slice(0, 20).map(function (h) { return h[0] + ' 年' + h[1]; }).join('；') + '。',
      '分项·桃花年份给你点名：' + domFmtYears(namedY.map(function (h) { return h[0]; })) + '。你的咸池是' + xc + '（按日柱' + pillars.day + '定）、红鸾是' + hl + '、天喜是' + tx + '（按年柱' + pillars.year + '定）——这些年桃花星被流年引动，缘分在这些年份找上门。是正桃花还是烂桃花，回去对上面两条：格成的年份放心接，带冲的年份躲着走。',
      '因为桃花年份是逐年扫出来的：你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + '，从 ' + (birthYear + 15) + ' 年扫到 ' + (birthYear + 75) + ' 年，流年地支是咸池' + xc + '、红鸾' + hl + '、天喜' + tx + '，或流年天干透配偶星' + Object.keys(spGans).sort().join('、') + '的年份都记下，冲咸池的年份另标——一共扫出 ' + hits.length + ' 年，点名的这 ' + namedY.length + ' 年都在单子上，所以桃花年份照这个单子下',
      '桃花年份', 2);
    var out = M.out();
    out.summary = { level: level, xianchi: xc, lan: lan, jie: jie, sha: sha };
    return out;
  }

  function domChildrenExtra(pan, s2) {
    var pillars = pan.pillars, gender = pan.input.gender;
    var pos = dsPositions(pillars);
    var gs = dsGodScores(pillars), scores = gs[0];
    var fv = dsFavor(pillars);
    var zgods = gender === 'M' ? ['正官', '偏官'] : ['食神', '伤官'];
    var zlabel = gender === 'M' ? '官杀' : '食伤';
    var zscore = scores[zgods[0]] + scores[zgods[1]];
    var zpos = domPlaces(pos, zgods[0]).concat(domPlaces(pos, zgods[1]));
    var hourPos = zpos.filter(function (pp) { return pp.where === 'hour'; });
    var zIsXi = !!fv.xi[zgods[0]];
    var M = domMaker('子女域', '七域深化·组合口径');
    var yin = scores['正印'] + scores['偏印'];
    if (zscore > 0 && zIsXi && yin > 0) {
      M.add('分项·教养势：子女星（' + zlabel + '）账 ' + fmt1(zscore) + ' 分为喜，印账 ' + fmt1(yin) + ' 分，严而有规矩。',
        '分项·教养势给你钉死：你对子女是严而有规矩的一路——子女星' + zlabel + '账 ' + fmt1(zscore) + ' 分、归喜神，印星账 ' + fmt1(yin) + ' 分主规矩。孩子在你手里立得住规矩，严是严，严里有章法。',
        '因为教养势看两面：子女星' + zlabel + '账 ' + fmt1(zscore) + ' 分（落点' + domPlaceTxt(zpos) + '）归喜神、印星账 ' + fmt1(yin) + ' 分主规矩——两面齐了，所以教养势照「严而有规矩」下',
        '教养势·严而有规矩', 2);
    } else if (zscore > 0 && !zIsXi) {
      M.add('分项·教养势：子女星（' + zlabel + '）账 ' + fmt1(zscore) + ' 分为忌，管教耗神。',
        '分项·教养势给你钉死：子女星' + zlabel + '账 ' + fmt1(zscore) + ' 分、归忌神——子女这一头是耗你神的，管教上最容易使错劲：越使劲越拧。教养的诀窍就一条：少硬管，多立界。',
        '因为教养势看两面：子女星' + zlabel + '账 ' + fmt1(zscore) + ' 分（落点' + domPlaceTxt(zpos) + '）归忌神——星在、又是忌，管教耗神的格成立，所以教养势照「耗神」下',
        '教养势·耗神', 2);
    } else if (zscore > 0) {
      M.add('分项·教养势：子女星（' + zlabel + '）账 ' + fmt1(zscore) + ' 分，印账 ' + fmt1(yin) + ' 分。',
        '分项·教养势给你摆明：子女星' + zlabel + '账 ' + fmt1(zscore) + ' 分，不走极端——你跟子女是平常父' + (gender === 'F' ? '母' : '子') + '缘，严也严得、松也松得，分寸在日常里，不在命里这一格。',
        '因为教养势看两面：子女星' + zlabel + '账 ' + fmt1(zscore) + ' 分（落点' + domPlaceTxt(zpos) + '）、印账 ' + fmt1(yin) + ' 分——两面都没走到极端，所以教养势照「平常」下',
        '教养势·平常', 2);
    } else {
      M.add('分项·教养势：子女星（' + zlabel + '）不现，教养无星可依。',
        '分项·教养势先记象：子女星不现，教养这一项没有星可依——象先记着，教养风格不硬断。你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里子女星的影子都找不出来。',
        '因为教养势先看子女星：' + zlabel + '在你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里透藏全无，只有「不现」这一面，所以教养势只记象、不下死断',
        '教养势·无星', 1, true);
    }
    if (hourPos.length && zscore >= 5 && zIsXi) {
      M.add('分项·子女成就势：子女星入时柱、账 ' + fmt1(zscore) + ' 分、为喜，子女出息象成。',
        '分项·子女成就势给你钉死：子女星就坐在时柱子女宫里，账 ' + fmt1(zscore) + ' 分、又是喜神——子女这一头是往上走的象，晚年得子女的力，这一条占上了。',
        '因为成就势看三面：子女星落在时柱子女宫（' + domPlaceTxt(hourPos) + '）、账 ' + fmt1(zscore) + ' 分有力、归喜神——宫、旺衰、喜忌三面齐了，所以子女成就势照「出息象成」下',
        '子女成就势·出息', 3);
    } else if (zpos.length && !hourPos.length) {
      M.add('分项·子女成就势：子女星落' + domPlaceTxt(zpos) + '，不入时柱。',
        '分项·子女成就势给你摆明：子女星落在' + domPlaceTxt(zpos) + '，没坐进时柱子女宫——子女的出息靠他们自己走，你这一头的助力在早年不在晚年，成就这一格不硬吹。',
        '因为成就势先看落宫：子女星落点是' + domPlaceTxt(zpos) + '，时柱子女宫里没有子女星，宫这一面没占上；账 ' + fmt1(zscore) + ' 分、喜忌归' + (zIsXi ? '喜' : '忌') + '神只占一面，所以成就势照「不入宫」下',
        '子女成就势·不入宫', 2);
    } else if (hourPos.length) {
      M.add('分项·子女成就势：子女星入时柱，账 ' + fmt1(zscore) + ' 分、为' + (zIsXi ? '喜' : '忌') + '。',
        '分项·子女成就势给你摆明：子女星坐进了时柱子女宫，位置对；但账 ' + fmt1(zscore) + ' 分、归' + (zIsXi ? '喜' : '忌') + '神，力道和喜忌只占一面——子女缘分在，成就的大小看他们自己的造化，你这一头不硬断高低。',
        '因为成就势看三面：子女星入时柱占了宫这一面，账 ' + fmt1(zscore) + ' 分、归' + (zIsXi ? '喜' : '忌') + '神，旺衰与喜忌没有同时占上，所以成就势照「缘在、成就待造化」下',
        '子女成就势·缘在', 2);
    } else {
      M.add('分项·子女成就势：子女星不现，成就无星可依。',
        '分项·子女成就势先记象：子女星不现，成就这一项没有星——象先记着，不硬断。你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里子女星的影子都找不出来。',
        '因为成就势先看子女星：' + zlabel + '在你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里透藏全无，只有「不现」这一面，所以成就势只记象、不下死断',
        '子女成就势·无星', 1, true);
    }
    // ---- 深化·子女安危（夭折/重大意外风险正面定断） ----
    var hourZhi = pillars.hour.charAt(1);
    var zStarZhis = [];
    zpos.forEach(function (p) { var z = pillars[p.where].charAt(1); if (zStarZhis.indexOf(z) < 0) zStarZhis.push(z); });
    var zStarDmg = zStarZhis.filter(function (z) {
      return COLS.some(function (c) { return pillars[c].charAt(1) !== z && (dsChongPair(pillars[c].charAt(1), z) || dsDamageBetween(pillars[c].charAt(1), z).length); });
    });
    var hourDmgCols = ['year', 'month', 'day'].filter(function (c) {
      return dsChongPair(pillars[c].charAt(1), hourZhi) || dsDamageBetween(pillars[c].charAt(1), hourZhi).length;
    });
    var shaHourBad = s2.shensha.stars.filter(function (st) { return (st.name === '劫煞' || st.name === '亡神') && st.col === 'hour'; });
    var hourPianYin = shishen(pillars.day.charAt(0), pillars.hour.charAt(0)) === '偏印' || dsBenqiShishen(pillars.day.charAt(0), hourZhi) === '偏印';
    var childSignals = [];
    if (zStarDmg.length) childSignals.push(['子女星受重克', '子女星落支' + zStarDmg.join('、') + '被同盘地支冲、穿、刑、破，星本体受伤']);
    if (hourDmgCols.length) childSignals.push(['子女宫逢冲刑', '时柱子女宫' + hourZhi + '被' + hourDmgCols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '冲刑穿破']);
    if (shaHourBad.length) childSignals.push(['时柱带劫煞亡神', '时柱坐' + shaHourBad.map(function (st) { return st.name; }).join('、')]);
    if (hourPianYin && zscore > 0) childSignals.push(['偏印压子女星', '时柱见偏印，偏印克' + (gender === 'M' ? '官杀' : '食伤') + '子女星，账 ' + fmt1(zscore) + ' 分的子女星被压']);
    var keGodsC = gender === 'M' ? ['食神', '伤官'] : ['正印', '偏印'];
    var keGansC = [];
    keGodsC.forEach(function (g) { var gg = dsGanOfGod(pillars.day.charAt(0), g); if (gg && keGansC.indexOf(gg) < 0) keGansC.push(gg); });
    var birthYearC = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var cStrongYears = [], cSingleYears = [];
    for (var cy2 = birthYearC + 1; cy2 <= birthYearC + 55; cy2++) {
      var cgz = yearGanzhi(cy2), ctrig = [];
      if (dsChongPair(cgz.charAt(1), hourZhi)) ctrig.push('流年冲子女宫');
      if (keGansC.indexOf(cgz.charAt(0)) >= 0) ctrig.push('流年透克星' + cgz.charAt(0));
      if (ctrig.length >= 2) cStrongYears.push([cy2, cgz, ctrig]);
      else if (ctrig.length === 1) cSingleYears.push([cy2, cgz, ctrig]);
    }
    var cOut = M.out();
    var childRisk;
    if (childSignals.length >= 2) {
      childRisk = '有风险';
      var cWinTxt;
      if (cStrongYears.length) {
        cWinTxt = '风险窗口给你点名：' + cStrongYears.slice(0, 5).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') + '。这些年子女宫被冲、克星又透年，孩子在这些年看紧：水边、高处、车马、利器，都避开。';
      } else {
        cWinTxt = '年份这一层从孩子出生后逐年扫过，宫冲与克星透年同年的年份没有，单点引动的年份是' + (cSingleYears.length ? cSingleYears.slice(0, 3).map(function (r) { return r[0] + '年（' + r[1] + '年，' + r[2].join('、') + '）'; }).join('、') : '一个没有') + '——风险压在原局这一层，日常看护就是正解。';
      }
      cOut.tech.push('子女安危定断：有夭折/重大意外风险信号——' + childSignals.length + ' 条（' + childSignals.map(function (s) { return s[0]; }).join('、') + '）。（深化口径）');
      cOut.plain.push('子女安危这一条给你钉死：有风险，正面回答你。占上的信号摆在这儿：' + childSignals.map(function (s) { return s[0] + '（' + s[1] + '）'; }).join('；') + '。' + cWinTxt + '把话说清：这是命里的风险信号和窗口，不是定数——看护做到位，风险就是纸上的字。');
      cOut.basis.push('因为子女安危看四条：子女星本体受不受克、子女宫时柱逢不逢冲刑、时柱带不带劫煞亡神、偏印压不压子女星，你占上的是' + childSignals.map(function (s) { return s[0] + '——' + s[1]; }).join('；') + '，两条以上占齐，所以下「有风险」这一断；窗口是从出生年往后逐年扫，流年冲子女宫又透克星的年份才点名');
      cOut.meta.push({ module: '子女域', rule: '子女安危·有风险', source: '深化口径（宫星＋劫煞亡神）', basis: cOut.basis[cOut.basis.length - 1], rings: 3 });
    } else if (childSignals.length === 1) {
      childRisk = '有提示';
      var cMiss = [];
      if (!zStarDmg.length) cMiss.push('子女星本体不逢冲克');
      if (!hourDmgCols.length) cMiss.push('子女宫不逢冲刑');
      if (!shaHourBad.length) cMiss.push('时柱不带劫煞亡神');
      if (!(hourPianYin && zscore > 0)) cMiss.push('偏印不压子女星');
      cOut.tech.push('子女安危定断：风险提示——信号只占 1 条（' + childSignals[0][0] + '）。（深化口径）');
      cOut.plain.push('子女安危这一条给你摆明：有提示，没到风险那一步。占上的只有一条：' + childSignals[0][0] + '（' + childSignals[0][1] + '）。差的那一环摆明：' + cMiss.join('；') + '——第二条没占上，夭折意外不下断。日常看护照常，别自己吓自己。');
      cOut.basis.push('因为四条信号逐条对过，只占上' + childSignals[0][0] + '一条：' + childSignals[0][1] + '；其余是' + cMiss.join('；') + '，双环没占齐，所以只下提示、把差的那一环明说');
      cOut.meta.push({ module: '子女域', rule: '子女安危·有提示', source: '深化口径（宫星＋劫煞亡神）', basis: cOut.basis[cOut.basis.length - 1], rings: 1, weak: true });
    } else {
      childRisk = '平安';
      cOut.tech.push('子女安危定断：平安——子女星不逢冲克、子女宫不逢冲刑、时柱不带劫煞亡神、偏印不压星。（深化口径）');
      cOut.plain.push('子女安危这一条给你钉死：子女平安，无夭折意外之忧。子女星' + zlabel + '落支' + (zStarZhis.length ? zStarZhis.join('、') : '无') + '，没有一个地支冲它、克它；时柱子女宫' + hourZhi + '不逢冲、不逢刑穿；时柱上劫煞、亡神都不坐；偏印不压子女星。四条信号全空，依据就是这四条。');
      cOut.basis.push('因为四条信号逐条检测：子女星落支' + (zStarZhis.length ? zStarZhis.join('、') : '无') + '跟四柱地支对过，冲穿刑破一个没有；时柱' + pillars.hour + '跟年月日三柱对过，冲刑穿破一个没有；神煞表里劫煞、亡神都不落时柱；时柱不见偏印压星——四条全空，所以下「平安」这一断');
      cOut.meta.push({ module: '子女域', rule: '子女安危·平安', source: '深化口径（宫星＋劫煞亡神）', basis: cOut.basis[cOut.basis.length - 1], rings: 2 });
    }
    cOut.summary = { child_risk: childRisk };
    return cOut;
  }

  function domHealthExtra(pan, s2) {
    var pillars = pan.pillars;
    var shares = domElementShares(pillars);
    var extremes = [];
    DOM_WUXING.forEach(function (w) {
      var s = shares[w];
      if (s >= 0.40) extremes.push([w, '极旺', s]);
      else if (s <= 0.05) extremes.push([w, '极弱', s]);
    });
    var M = domMaker('健康域', '七域深化·流年引动口径');
    var sharesTxt = DOM_WUXING.map(function (w) { return w + ' ' + domPct0(shares[w] * 100) + '%'; }).join('、');
    if (extremes.length) {
      var exTxt = extremes.map(function (e) { return e[0] + '行' + e[1] + '（占 ' + domPct0(e[2] * 100) + '%）'; }).join('、');
      var partsTxt = extremes.map(function (e) { return e[0] + '行对应' + DOM_PARTS[e[0]]; }).join('；');
      M.add('分项·健康总断：极端位 ' + exTxt + '。',
        '分项·健康总断给你钉死：你的极端位在' + exTxt + '。对应的部位是：' + partsTxt + '——保养的重点就压在这几处，别平均用力。（命理对应说法，不是诊断）',
        '因为健康总断就看占比账：全盘五行占比是' + sharesTxt + '，过了极旺线 40%和极弱线 5%的是' + exTxt + '——账摆在这儿，所以保养重点照这几处下。这是课上的对应说法，不是诊断',
        '健康总断', 2);
      var exSet = {}; extremes.forEach(function (e) { exSet[e[0]] = 1; });
      var hits = [];
      for (var y = DOM_CUR_YEAR; y < DOM_CUR_YEAR + 25; y++) {
        var gz = yearGanzhi(y), ew = E.GAN_WUXING[E.GAN.indexOf(gz.charAt(0))];
        if (exSet[ew]) hits.push([y, ew]);
      }
      var named = hits.slice(0, 8);
      var exSorted = Object.keys(exSet).sort();
      M.add('分项·加压年份扫描（' + DOM_CUR_YEAR + '–' + (DOM_CUR_YEAR + 24) + ' 年）：命中 ' + hits.length + ' 年——' + hits.map(function (h) { return h[0] + ' 年' + h[1] + '行'; }).join('；') + '。',
        '分项·加压年份给你点名：' + domFmtYears(named.map(function (h) { return h[0]; })) + '。这些年的主气正顶在你的极端位' + exSorted.join('、') + '上——年份到了这一行就加压，提前把对应的部位养起来，别等出信号。（命理对应说法，不是诊断）',
        '因为加压年份看流年引动：你的极端位是' + exSorted.join('、') + '，从 ' + DOM_CUR_YEAR + ' 年逐年扫到 ' + (DOM_CUR_YEAR + 24) + ' 年，流年天干五行撞上极端位的年份一共 ' + hits.length + ' 个，点名的这 ' + named.length + ' 个都在单子上——星（极端位）与运年（引动）两面齐了，所以加压年份照这个单子下。这是课上的对应说法，不是诊断',
        '加压年份', 2);
    } else {
      M.add('分项·健康总断：五行占比无极端位（' + sharesTxt + '）。',
        '分项·健康总断给你钉死：五行占比没有一行走到极端——你的占比是' + sharesTxt + '，底子是匀的，没有先天点名的薄弱位。保养走平均路子，不用单防哪一处。（命理对应说法，不是诊断）',
        '因为健康总断看占比账：全盘五行占比是' + sharesTxt + '，没有一行过极旺线 40%、也没有一行跌破极弱线 5%，所以健康总断下「无极端位」这一断。这是课上的对应说法，不是诊断',
        '健康总断·无极端', 2);
      M.add('分项·加压年份：无极端位，加压年份不成立。',
        '分项·加压年份给你摆明：没有极端位，就没有被流年单点加压的那一行——你的占比是' + sharesTxt + '，年份这一层不用单防，照总断的平均路子走。（命理对应说法，不是诊断）',
        '因为加压年份先要有极端位才有得引动：你盘里五行占比是' + sharesTxt + '，无极端，加压的靶子不存在，所以加压年份下「不成立」这一断。这是课上的对应说法，不是诊断',
        '加压年份·不成立', 2);
    }
    return M.out();
  }

  function domFamily(pan, ds, s2) {
    var base = s2.parents;
    var pillars = pan.pillars;
    var pos = dsPositions(pillars);
    var gs = dsGodScores(pillars), scores = gs[0];
    var tech = base.tech.slice(), plain = base.plain.slice(), basis = base.basis.slice(), meta = base.meta.slice();
    function add(t, p, b, rule, rings, weak) {
      tech.push(t); plain.push(p); basis.push(b);
      var m = { module: '家庭', rule: rule, source: '七域深化·组合口径', basis: b, rings: rings };
      if (weak) m.weak = true;
      meta.push(m);
    }
    var bj = domPlaces(pos, '比肩'), jf = domPlaces(pos, '劫财');
    var ke = ds.family.ke;
    var bjScore = scores['比肩'] + scores['劫财'];
    if (bj.length || jf.length) {
      var keTxt = ke.indexOf('克兄弟姐妹') >= 0 ? '六亲域里「克兄弟姐妹」占上了，兄弟这一头有克应，话在六亲章里单说。' : '克兄弟姐妹那一条没占上，兄弟之间没有命里的克应。';
      add('分项·兄弟：比肩 ' + bj.length + ' 处、劫财 ' + jf.length + ' 处，合账 ' + fmt1(bjScore) + ' 分。',
        '分项·兄弟给你钉死：兄弟姐妹看比肩劫财——比肩落在' + domPlaceTxt(bj) + '，劫财落在' + domPlaceTxt(jf) + '，合账 ' + fmt1(bjScore) + ' 分。你四柱是 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + '。兄弟这一头在你盘里是有人的，分量摆在这儿。' + keTxt,
        '因为兄弟看比劫两颗星：你四柱 ' + COLS.map(function (c) { return pillars[c]; }).join(' ') + ' 里比肩落点' + domPlaceTxt(bj) + '、劫财落点' + domPlaceTxt(jf) + '，合账 ' + fmt1(bjScore) + ' 分——星和账两面都摆出来了，所以兄弟这一项照这个下；克应占没占上，看的是六亲五克里克兄弟姐妹那一条，已在六亲章逐项对过',
        '兄弟定位', 2);
    } else {
      add('分项·兄弟：比肩劫财满盘不现。',
        '分项·兄弟先记象：比肩劫财一个不见——兄弟姐妹这一头在盘里没有星，象上是独苗的局，兄弟缘不硬断。',
        '因为兄弟先看比劫两颗星：你盘里比肩、劫财透藏全无，只有「不现」这一面，所以兄弟这一项只记象、不下死断',
        '兄弟不现', 1, true);
    }
    var yz = pillars.year.charAt(1), mz = pillars.month.charAt(1);
    var rel = [];
    if (dsChongPair(yz, mz)) rel.push('冲');
    if (dsLiuhePair(yz, mz)) rel.push('合');
    rel = rel.concat(dsBadBetween(yz, mz));
    var yimaZhi = DOM_YIMA[pillars.day.charAt(1)];
    var yimaCols = COLS.filter(function (c) { return pillars[c].charAt(1) === yimaZhi; });
    if (rel.indexOf('冲') >= 0 || dsBadBetween(yz, mz).length) {
      add('分项·家宅：年支' + yz + '与月支' + mz + rel.join('、') + '，家宅宫带伤。',
        '分项·家宅给你钉死：年柱' + pillars.year + '、月柱' + pillars.month + '是家宅的根，这两支相' + rel.join('、相') + '——家宅这一块先天带伤：老宅、祖业这一头守得辛苦，家里容易为房子的事起波澜。',
        '因为家宅看年月两宫的关系：年柱' + pillars.year + '、月柱' + pillars.month + '，年支' + yz + '、月支' + mz + '，两支' + rel.join('、') + '——宫与关系两面都摆出来了，所以家宅照「带伤」下',
        '家宅带伤', 2);
    } else if (rel.indexOf('合') >= 0) {
      add('分项·家宅：年支' + yz + '与月支' + mz + '六合，家宅宫相合。',
        '分项·家宅给你钉死：年柱' + pillars.year + '、月柱' + pillars.month + '两支六合——家宅的根是合的，祖业、老宅这一头有凝聚力，家是往一处拢的。',
        '因为家宅看年月两宫的关系：年柱' + pillars.year + '、月柱' + pillars.month + '，年支' + yz + '、月支' + mz + '六合，又不冲不穿——宫与关系两面齐了，所以家宅照「相合」下',
        '家宅相合', 2);
    } else {
      add('分项·家宅：年支' + yz + '与月支' + mz + '不冲不合不穿。',
        '分项·家宅给你摆明：年柱' + pillars.year + '、月柱' + pillars.month + '两支不冲、不合、不穿——家宅这一块是平局，没有先天的伤，也没有额外的合力，家宅的兴衰看后天经营。',
        '因为家宅看年月两宫的关系：年柱' + pillars.year + '（年支' + yz + '）、月柱' + pillars.month + '（月支' + mz + '）逐项对过，冲、合、穿、刑、绝一样没占上，所以家宅照「平局」下',
        '家宅平局', 2);
    }
    if (yimaCols.length) {
      plain[plain.length - 1] += '驿马' + yimaZhi + '落在' + yimaCols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '——这一盘带搬迁的种子，安家不会只安一处。';
      basis[basis.length - 1] += '；再加一面：驿马按日支' + pillars.day.charAt(1) + '定在' + yimaZhi + '，落在' + yimaCols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '，搬迁的象占上了';
      meta[meta.length - 1].rings = 3;
    }
    var hits = [];
    for (var y = DOM_CUR_YEAR; y < DOM_CUR_YEAR + 25; y++) {
      var yz2 = yearGanzhi(y).charAt(1), tags = [];
      if (dsChongPair(yz2, yz)) tags.push('冲年柱祖宅宫');
      if (dsChongPair(yz2, mz)) tags.push('冲月柱父母宫');
      if (tags.length) hits.push([y, tags.join('、')]);
    }
    var named = hits.slice(0, 6);
    add('分项·家宅变动年扫描（' + DOM_CUR_YEAR + '–' + (DOM_CUR_YEAR + 24) + ' 年）：命中 ' + hits.length + ' 年——' + hits.map(function (h) { return h[0] + ' 年' + h[1]; }).join('；') + '。',
      '分项·家宅变动年给你点名：' + domFmtYears(named.map(function (h) { return h[0]; })) + '。你年柱是' + pillars.year + '、月柱是' + pillars.month + '，这两柱就是家宅的宫——这些年流年冲到家宅的宫，搬家、修房、家里老人事、兄弟分家这一类的动，都容易落在这些年份。提前知道，提前安排。',
      '因为家宅变动年看流年冲宫：年柱' + pillars.year + '管祖宅、月柱' + pillars.month + '管父母家宅，从 ' + DOM_CUR_YEAR + ' 年逐年扫到 ' + (DOM_CUR_YEAR + 24) + ' 年，流年地支冲年支或冲月支的年份一共 ' + hits.length + ' 个，点名的这 ' + named.length + ' 个都在单子上——宫与引动两面齐了，所以变动年照这个单子下',
      '家宅变动年', 2);
    return { tech: tech, plain: plain, basis: basis, meta: meta };
  }

  function domLiuqin(pan, ds, excludeChildren) {
    var base = ds.family;
    var pillars = pan.pillars, gender = pan.input.gender;
    var pos = dsPositions(pillars);
    var gs = dsGodScores(pillars), scores = gs[0];
    var fv = dsFavor(pillars);
    var ke = {};
    base.ke.forEach(function (k) { ke[k] = 1; });
    var tech = base.tech.slice(), plain = base.plain.slice(),
        basis = base.basis.slice(), meta = base.meta.slice();
    if (!excludeChildren) {
      tech = tech.concat(ds.children.tech); plain = plain.concat(ds.children.plain);
      basis = basis.concat(ds.children.basis); meta = meta.concat(ds.children.meta);
    }
    var quad = COLS.map(function (c) { return pillars[c]; }).join(' ');
    var dg = gender === 'M' ? '正官' : '食神', sg = gender === 'M' ? '偏官' : '伤官';
    var bothAbsent = !domPlaces(pos, dg).length && !domPlaces(pos, sg).length;
    plain = plain.map(function (ln) {
      if (excludeChildren) return ln;
      if (ln.indexOf('子女先定位：') === 0) return ln + '你四柱是' + quad + '。';
      if (bothAbsent && ln.indexOf('子女缘的硬伤没有') === 0) return '子女缘先摆明：克子女那一条没占上，没有硬伤这一说；子女星（女儿星' + dg + '、儿子星' + sg + '）在你盘里落在不现，缘分厚薄看子女章的定位和子女宫。你四柱是' + quad + '。';
      if (ln.indexOf('子女缘的硬伤没有') === 0) return ln + '女儿星' + dg + '落在' + domPlaceTxt(domPlaces(pos, dg)) + '、儿子星' + sg + '落在' + domPlaceTxt(domPlaces(pos, sg)) + '。';
      return ln;
    });
    basis = basis.map(function (ln) {
      if (excludeChildren) return ln;
      if (ln.indexOf('因为子女星的定位分男女') === 0) return ln + '；你四柱是' + quad;
      if (bothAbsent && ln.indexOf('两个子女星都有落点') >= 0) return ln.replace('两个子女星都有落点', '子女星落在不现，硬伤看的是克应、不是星的落点') + '；你四柱是' + quad;
      return ln;
    });
    var rels = [
      ['父亲', ['偏财', '正财'], '克父'],
      ['母亲', ['正印', '偏印'], '克母'],
      ['兄弟姐妹', ['比肩', '劫财'], '克兄弟姐妹'],
      ['配偶', gender === 'M' ? ['正财', '偏财'] : ['正官', '偏官'], '克配偶'],
      ['子女', gender === 'M' ? ['正官', '偏官'] : ['食神', '伤官'], '克子女']
    ];
    if (excludeChildren) rels = rels.filter(function (r) { return r[0] !== '子女'; });
    var keYearTargets = [];
    rels.forEach(function (rel3) {
      var label = rel3[0], gods = rel3[1], keName = rel3[2];
      var ps = [];
      gods.forEach(function (g) { ps = ps.concat(domPlaces(pos, g)); });
      var sc = gods.reduce(function (s, g) { return s + scores[g]; }, 0);
      var xi = gods.some(function (g) { return fv.xi[g]; });
      var keHit = !!ke[keName];
      var gname = gods.join('、'), p, b, rings;
      if (ps.length) {
        var keTxt = keHit ? '这一亲的克应占上了（' + keName + '），是六亲里要点名防的一位。' : '这一亲的克应没占上，缘分里没有命里的克。';
        p = '分项·' + label + '给你钉死：看' + gname + '，落在' + domPlaceTxt(ps) + '，旺衰账 ' + fmt1(sc) + ' 分，归' + (xi ? '喜' : '忌') + '神。' + keTxt;
        b = '因为' + label + '的定位看' + gname + '：落点是' + domPlaceTxt(ps) + '，旺衰账 ' + fmt1(sc) + ' 分，喜忌归' + (xi ? '喜' : '忌') + '神，克应' + (keHit ? '占上（' + keName + '）' : '没占上') + '——星、宫、喜忌、克应四面摆齐了，所以' + label + '这一亲照这个下';
        rings = 3;
        if (keHit) keYearTargets.push([label, ps]);
      } else {
        p = '分项·' + label + '先记象：看' + gname + '，你盘里满盘不见——这一亲的星不现，缘分这一项没有星可依，只记象，不硬断。你四柱 ' + quad + ' 里这颗星的影子都找不出来。';
        b = '因为' + label + '的定位看' + gname + '：你四柱 ' + quad + ' 里这几颗星透藏全无，只有「不现」这一面，第二面印证没占齐，所以' + label + '这一亲只记象、不下死断';
        rings = 1;
      }
      tech.push('分项·' + label + '：' + gname + '落点 ' + domPlaceTxt(ps) + '，账 ' + fmt1(sc) + ' 分，' + (xi ? '喜' : '忌') + '，克应' + (keHit ? '占上' : '无') + '。');
      plain.push(p); basis.push(b);
      var m = { module: '六亲', rule: '逐亲·' + label, source: '七域深化·法门五组合口径', basis: b, rings: rings };
      if (rings < 2) m.weak = true;
      meta.push(m);
    });
    if (keYearTargets.length) {
      var allHits = [];
      keYearTargets.forEach(function (t) {
        var zhis = {};
        t[1].forEach(function (pp) { zhis[pillars[pp.where].charAt(1)] = 1; });
        var ys = [];
        for (var y = DOM_CUR_YEAR; y < DOM_CUR_YEAR + 25; y++) {
          if (Object.keys(zhis).some(function (z) { return dsChongPair(yearGanzhi(y).charAt(1), z); })) ys.push(y);
        }
        ys.slice(0, 4).forEach(function (y) { allHits.push([y, t[0]]); });
      });
      allHits.sort(function (a, b2) { return a[0] - b2[0] || (a[1] < b2[1] ? -1 : (a[1] > b2[1] ? 1 : 0)); });
      var named = allHits.slice(0, 6);
      var zhiSet = {};
      keYearTargets.forEach(function (t) { t[1].forEach(function (pp) { zhiSet[pillars[pp.where].charAt(1)] = 1; }); });
      tech.push('分项·克应引动年扫描（' + DOM_CUR_YEAR + '–' + (DOM_CUR_YEAR + 24) + ' 年）：' + allHits.map(function (h) { return h[0] + ' 年动' + h[1]; }).join('；') + '。');
      plain.push('分项·克应引动年给你点名：' + named.map(function (h) { return h[0] + ' 年（' + yearGanzhi(h[0]) + '年）动' + h[1]; }).join('、') + '。克应占上的亲，逢流年冲到他星落柱的年份最容易应事——这些年份对这几位亲多上心，提前照应。');
      basis.push('因为克应引动年看流年冲宫：克应占上的是' + keYearTargets.map(function (t) { return t[0]; }).join('、') + '，他们的星落柱地支是' + Object.keys(zhiSet).sort().join('、') + '，从 ' + DOM_CUR_YEAR + ' 年逐年扫到 ' + (DOM_CUR_YEAR + 24) + ' 年，流年地支冲到这些地支的年份都记下，点名的这 ' + named.length + ' 条都在单子上——克应与引动两面齐了，所以引动年照这个单子下');
      meta.push({ module: '六亲', rule: '克应引动年', source: '七域深化·流年引动口径', basis: basis[basis.length - 1], rings: 2 });
    } else {
      tech.push('分项·克应引动年：五克全无，无克应可引动。');
      plain.push('分项·克应引动年给你摆明：六亲五克一条没占上，没有克应，也就没有被流年单点引动的亲——你年月两柱是' + pillars.year + '、' + pillars.month + '，五克的靶子一个没立住，这一层不用单防，六亲的年份看各章的平常年份就行。');
      basis.push('因为引动年先要有克应才有得引动：五克逐条对过——克父看年月劫财、克母看年月财星、克配偶看日柱羊刃、克子女看时柱偏印，你四柱 ' + quad + ' 里全无克应，引动的靶子不存在，所以引动年下「不成立」这一断');
      meta.push({ module: '六亲', rule: '克应引动年·不成立', source: '七域深化·流年引动口径', basis: basis[basis.length - 1], rings: 2 });
    }
    var keLabels = {};
    keYearTargets.forEach(function (t) { keLabels[t[0]] = 1; });
    var dmL = pillars.day.charAt(0);
    var otherHits = [], otherLabels = [];
    rels.forEach(function (rel3) {
      var label = rel3[0], gods = rel3[1];
      if (keLabels[label]) return;
      var ps = [];
      gods.forEach(function (g) { ps = ps.concat(domPlaces(pos, g)); });
      if (!ps.length) return;
      otherLabels.push(label);
      var zhis = {};
      ps.forEach(function (pp) { zhis[pillars[pp.where].charAt(1)] = 1; });
      var godGans = {};
      GAN.split('').forEach(function (g) { if (gods.indexOf(shishen(dmL, g)) >= 0) godGans[g] = 1; });
      var cnt = 0;
      for (var y = DOM_CUR_YEAR; y < DOM_CUR_YEAR + 25; y++) {
        var gz = yearGanzhi(y);
        if (Object.keys(zhis).some(function (z) { return dsChongPair(gz.charAt(1), z); }) || godGans[gz.charAt(0)]) {
          otherHits.push([y, label]);
          cnt += 1;
          if (cnt >= 2) break;
        }
      }
    });
    if (otherHits.length) {
      otherHits.sort(function (a, b2) { return a[0] - b2[0] || (a[1] < b2[1] ? -1 : (a[1] > b2[1] ? 1 : 0)); });
      var namedO = otherHits.slice(0, 6);
      tech.push('分项·诸亲引动年扫描（' + DOM_CUR_YEAR + '–' + (DOM_CUR_YEAR + 24) + ' 年）：' + otherHits.map(function (h) { return h[0] + ' 年动' + h[1]; }).join('；') + '。');
      plain.push('分项·诸亲引动年给你点名：' + namedO.map(function (h) { return h[0] + ' 年（' + yearGanzhi(h[0]) + '年）动' + h[1]; }).join('、') + '。没占克应的亲不等于没有年份：流年冲到他星落柱、或流年透出他的星的年份，这位亲的事最容易动——升迁、搬迁、身体、家事都算，这些年份主动多联系、多照应。');
      basis.push('因为诸亲引动年看流年引动：没占克应的亲是' + otherLabels.join('、') + '，逐亲看他星的落柱地支与星干，从 ' + DOM_CUR_YEAR + ' 年逐年扫到 ' + (DOM_CUR_YEAR + 24) + ' 年，流年冲落柱或透星干的年份逐亲取前两个，点名的这 ' + namedO.length + ' 条都在单子上——星与引动两面齐了，所以引动年照这个单子下');
      meta.push({ module: '六亲', rule: '诸亲引动年', source: '七域深化·流年引动口径', basis: basis[basis.length - 1], rings: 2 });
    } else if (otherLabels.length) {
      tech.push('分项·诸亲引动年扫描（' + DOM_CUR_YEAR + '–' + (DOM_CUR_YEAR + 24) + ' 年）：无冲落柱、无透星干。');
      plain.push('分项·诸亲引动年给你摆明：从 ' + DOM_CUR_YEAR + ' 年逐年扫到 ' + (DOM_CUR_YEAR + 24) + ' 年，没占克应的亲（' + otherLabels.join('、') + '）也没有流年冲落柱、透星干的年份——六亲的年份这一层全平，不用单防。');
      basis.push('因为诸亲引动年看流年引动：没占克应的亲是' + otherLabels.join('、') + '，从 ' + DOM_CUR_YEAR + ' 年逐年扫到 ' + (DOM_CUR_YEAR + 24) + ' 年，流年冲他们星落柱地支、透他们星干的年份是零个，所以诸亲引动年下「全平」这一断');
      meta.push({ module: '六亲', rule: '诸亲引动年·无', source: '七域深化·流年引动口径', basis: basis[basis.length - 1], rings: 2 });
    }
    return { tech: tech, plain: plain, basis: basis, meta: meta };
  }


  // ================= 盲派深化层（森垚师兄系列，2027-01-01 并入，镜像 domains.py domain_mangpai） =================
  var MP_SRC = '森垚师兄盲派系列（2027-01-01 并入）';
  var MP_SRC2 = '盲派/龙虎山口径补（2027-01-01）';
  var MP_MU = { '木': '未', '火': '戌', '金': '丑', '水': '辰', '土': '辰' };
  var MP_CHUAN_INFO = {
    '丑午': ['克穿', '恩怨纠缠、利益反目，多因钱财家产旧怨生恨，明面和气、背地算计', '心脏、脾胃、皮肤', '六穿里最缠人的一组，怨念深、爱翻旧账，事情过了很久也难翻篇'],
    '子未': ['克穿', '隔阂、背叛、分离，六亲上主长辈与晚辈代沟极深，钱财上暗地破财、被人算计分走利益', '肾、膀胱、脾胃', '力量悬殊大，是一边倒的伤害：未土旺则子水被穿干，子水旺则未土被穿崩'],
    '寅巳': ['克穿', '突发灾祸、官司是非、车祸磕碰，做事反复无常，好事容易变坏事', '肝胆、神经、四肢', '六穿里烈性最强的一组，突发、猛烈，容易出硬伤、出大事'],
    '卯辰': ['生穿', '细碎是非、内部矛盾，家人同事窝里斗，鸡毛蒜皮的事互相内耗，事业根基不稳', '肠胃、筋骨', '破坏力不大，但特别磨人，小事不断'],
    '申亥': ['生穿', '表面和谐、内里算计，朋友合伙人面和心不和、各打各的算盘，财运明赚暗亏', '呼吸系统、肾脏', '慢刀子割肉，不知不觉中被掏空'],
    '酉戌': ['生穿', '流言猜忌、熟人反目，越亲近的人越容易有隔阂，好心被误解、好事多磨', '肺部、口腔、皮肤', '专伤熟人，伤人于无形']
  };
  var MP_TH_ZHENG = {
    '子': ['寒桃花（智桃花）', '心思细腻敏感，情商高，擅长暗中揣摩人心，外表温柔随和、骨子里清冷孤傲', '暗动型情缘，不直白示好，习惯默默付出、暗中试探，重精神共鸣', '主策划斡旋，适合文案、方案、运筹类工作，口才婉转，擅长私下沟通促成事'],
    '午': ['烈桃花（气桃花）', '外向热烈，表现力强，爱憎分明、气场足，容易成为人群焦点，脾气来得快去得也快', '热烈型情缘，喜欢就主动追求，表达直接，但容易三分钟热度，情绪起伏大', '主名气感染力，适合销售、宣讲、演艺、对外对接，靠个人魅力拉资源，审美出众'],
    '卯': ['文桃花（温桃花）', '气质温润儒雅，脾气温和，有书卷气，审美佳，不喜冲突，骨子里有主见、软中带韧', '细腻型情缘，注重仪式感和精神契合，浪漫体贴，但容易优柔寡断、被动纠结', '主文才与设计天赋，适合写作、设计、教育、文职，做事稳当细致，靠口碑与人品积累人脉'],
    '酉': ['武桃花（财桃花）', '清醒理智，杀伐果断，自带锋芒，社交能力强，处事圆滑通透，感情里偏理性、现实感强', '清醒型情缘，有边界感，看重双方价值匹配，魅力外放但不轻易动心', '主财运与社交办事能力，适合经商、管理、公关，靠人脉换资源，盲派叫桃花带财，桃花旺往往带动财运上涨']
  };
  var MP_ANHE_INFO = {
    '丑寅': ['寅丑暗合（通合）', '寅藏甲丙戊、丑藏己辛癸，甲己合、丙辛合、戊癸合三组全合，是完全意义上的暗合，力量第一', '私下感情极深、暗中合作牢不可破、暗财丰厚隐秘，心思深沉、城府不外露'],
    '午亥': ['午亥暗合（水火暗契）', '午藏丁己、亥藏壬甲，丁壬合、甲己合两组五合，表面水火相冲、内里隐秘相合，亦合亦战', '爱恨交织，明面吵得凶、背地里关系近，主隐秘桃花、私下利益交换，内心情绪拉扯重'],
    '卯申': ['卯申暗合（金克木暗合）', '卯藏乙、申藏庚，乙庚合成一组五合，表面金克木、立场对立，实则暗中利益契合', '表面冤家、私下盟友，主暗禄、副业收入、暗中得贵人提携，感情上是欢喜冤家、越吵越分不开']
  };
  var MP_ANHE_PAIRS = [['寅', '丑'], ['午', '亥'], ['卯', '申']];
  var MP_ANHE_COL = {
    'year': '祖上有隐秘家底或往事，少年时期得暗中贵人相助，也主早年有不公开的心思、懵懂的隐秘情愫',
    'month': '事业上有私下合作、副业收入，人际里有隐藏盟友，职场暗斗中有人暗中站你这边',
    'day': '婚姻易有隐秘情事，夫妻表面平和实则各有心事，也主本人城府深，有不为人知的副业、心思与执念',
    'hour': '晚年有暗财、积蓄，暗中得子女助力，下属里有心腹之人，也主子女有私下的发展路径'
  };
  var MP_SANHE = [['申', '子', '辰'], ['寅', '午', '戌'], ['巳', '酉', '丑'], ['亥', '卯', '未']];

  function mpBlock() { return { tech: [], plain: [], basis: [], meta: [] }; }
  function mpAdd(blk, t, p, b, rule, rings, weak, src) {
    blk.tech.push(t); blk.plain.push(p); blk.basis.push(b);
    var m = { module: '盲派', rule: rule, source: src || MP_SRC, basis: b, rings: rings };
    if (weak) m.weak = true;
    blk.meta.push(m);
  }
  function mpSortedPair(a, b) {
    return E.ZHI.indexOf(a) <= E.ZHI.indexOf(b) ? [a, b] : [b, a];
  }
  function mpIsChuan(a, b) { return dsDamageBetween(a, b).indexOf('穿') >= 0; }

  function domainMangpai(pan, ds, s2) {
    var pillars = pan.pillars;
    var gender = pan.input.gender;
    var dm = pillars.day.charAt(0);
    var pos = dsPositions(pillars);
    var counts = dsGodCounts(pillars);
    var gs = dsGodScores(pillars), scores = gs[0], ws = gs[1];
    var fv = dsFavor(pillars);
    var strong = fv.strong, band = ws.band;
    var zhis = {}; COLS.forEach(function (c) { zhis[c] = pillars[c].charAt(1); });
    var dayZhi = zhis.day, monthZhi = zhis.month;
    var kongwang = (pan.kongwang || {}).by_day_pillar || [];
    var steps = pan.dayun.steps;
    var rng = stepsRange(steps), y0 = rng[0], y1 = rng[1];
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var shaRules = (s2.shensha && s2.shensha.meta) ? s2.shensha.meta.map(function (m) { return m.rule; }) : [];
    var quad = COLS.map(function (c) { return pillars[c]; }).join(' ');
    var mainGod = gender === 'M' ? '正财' : '正官';
    var sideGod = gender === 'M' ? '偏财' : '偏官';
    var mainGan = dsGanOfGod(dm, mainGod), sideGan = dsGanOfGod(dm, sideGod);
    function godN(g) { return counts[g].stem + counts[g].branch; }
    function placesOf(gods) { var o = []; gods.forEach(function (g) { o = o.concat(domPlaces(pos, g)); }); return o; }
    function rooted(gods) {
      var gans = gods.map(function (g) { return dsGanOfGod(dm, g); });
      return pos.some(function (p) { return p.kind === '藏干' && gans.indexOf(p.gan) >= 0; });
    }
    function stemColsOf(gods) { return placesOf(gods).filter(function (p) { return p.kind === '天干'; }).map(function (p) { return p.where; }); }
    var out = {};

    // ---------- 1. 地支相穿细化 ----------
    var chuanHits = [];
    COLS.forEach(function (ca, i) {
      COLS.slice(i + 1).forEach(function (cb) {
        if (mpIsChuan(zhis[ca], zhis[cb])) chuanHits.push([ca, cb, mpSortedPair(zhis[ca], zhis[cb])]);
      });
    });
    var bMar = mpBlock(), bFam = mpBlock(), bHea = mpBlock(), bRisk = mpBlock();
    var seenHealth = [];
    chuanHits.forEach(function (h) {
      var ca = h[0], cb = h[1], key = h[2];
      var info = MP_CHUAN_INFO[key[0] + key[1]];
      var kind = info[0], xiang = info[1], organ = info[2], feat = info[3];
      var pairTxt = POS_CN[ca] + pillars[ca] + '与' + POS_CN[cb] + pillars[cb] + '相穿';
      var b = '因为相穿看两支的藏干生克：' + pairTxt + '（' + key[0] + key[1] + '穿，' + kind + '），这一组落在' + POS_CN[ca] + '和' + POS_CN[cb] + '——支、藏干、柱位三面摆齐了，所以这一穿照「' + xiang.split('，')[0] + '」下';
      if (ca === 'day' || cb === 'day') {
        var other = ca === 'day' ? cb : ca;
        mpAdd(bMar,
          '分项·婚姻宫相穿：' + pairTxt + '，属' + kind + '。' + feat,
          '分项·婚姻宫带穿给你钉死：' + zhis[other] + '穿的是你的婚姻宫' + dayZhi + '。穿主' + xiang + '。这一穿是暗耗——不吵明架，专磨感情：' + feat + '。宫里的这一位，平时多让一步、把话说开，就是对这一穿的解法。',
          b, '相穿·' + key[0] + key[1] + '穿宫', 2);
      } else {
        mpAdd(bFam,
          '分项·相穿：' + pairTxt + '，属' + kind + '。' + feat,
          '分项·相穿给你钉死：' + pairTxt + '——这是' + kind + '。穿的伤害是内伤、暗耗：' + xiang + '。落在' + POS_CN[ca] + '和' + POS_CN[cb] + '之间，这两头的人和事，平时把账算在明处、把话说在前头，暗耗就少一半。',
          b, '相穿·' + key[0] + key[1], 2);
      }
      if (seenHealth.indexOf(key[0] + key[1]) < 0) {
        seenHealth.push(key[0] + key[1]);
        var colsTxt = chuanHits.filter(function (hh) { return hh[2][0] === key[0] && hh[2][1] === key[1]; }).map(function (hh) { return POS_CN[hh[0]] + pillars[hh[0]] + '、' + POS_CN[hh[1]] + pillars[hh[1]]; }).join('、');
        mpAdd(bHea,
          '分项·相穿对应：' + key[0] + key[1] + '穿（' + kind + '），对应' + organ + '。',
          '分项·相穿的对应给你摆明：' + key[0] + key[1] + '穿，对应的是' + organ + '。穿是暗耗，耗在哪儿先摆出来：这一组的日子久了，' + organ.split('、')[0] + '先受累——按课上对应留心，不当诊断，真不舒服去正规医疗机构看。',
          '因为相穿的对应按两支五行与藏干对：' + key[0] + key[1] + '是' + kind + '，对应' + organ + '；你盘里这一穿落在' + colsTxt + '，支与对应两面齐了，所以对应照这个摆',
          '相穿对应·' + key[0] + key[1], 2);
      }
      if (key[0] === '寅' && key[1] === '巳') {
        mpAdd(bRisk,
          '分项·寅巳穿：' + pairTxt + '，六穿烈性最强。',
          '分项·寅巳穿给你钉死：这一穿在你盘里占上了——寅巳穿是六穿里烈性最强的一组，主突发灾祸、官司是非、车祸磕碰，肝胆、神经、四肢的硬伤都走这一穿。开车、运动、动刀动电的活儿，格外留神；跟人起争执，先退一步，这组穿不经激。',
          b, '相穿·寅巳穿硬伤', 2);
      }
    });
    if (!chuanHits.length) {
      mpAdd(bFam,
        '分项·相穿：六组相穿（子未、丑午、寅巳、卯辰、申亥、酉戌）逐组查过，无一组占上。',
        '分项·相穿给你钉死：一组没占上。六组穿逐组对过——子未、丑午、寅巳、卯辰、申亥、酉戌，你四柱 ' + quad + ' 里一组都不成对。暗耗、内伤这一路，你盘里没有，关系里的损耗都摆在明处，好处理。',
        '因为相穿逐组对：你四柱 ' + quad + ' 的六对支里，子未、丑午、寅巳、卯辰、申亥、酉戌六组穿一组都没凑齐，所以相穿下「全无」这一断',
        '相穿·全无', 2);
    }
    out.chuan_marriage = bMar; out.chuan_family = bFam; out.chuan_health = bHea; out.chuan_risk = bRisk;

    // ---------- 2. 地支暗合 ----------
    var bAnhe = mpBlock();
    var anheHits = [];
    MP_ANHE_PAIRS.forEach(function (pair) {
      var cols = COLS.filter(function (c) { return pair.indexOf(zhis[c]) >= 0; });
      cols.forEach(function (ca, i) {
        cols.slice(i + 1).forEach(function (cb) {
          if (zhis[ca] !== zhis[cb]) anheHits.push([ca, cb, mpSortedPair(zhis[ca], zhis[cb])]);
        });
      });
    });
    var anheGans = [];
    anheHits.forEach(function (h) {
      var ca = h[0], cb = h[1], key = h[2];
      var info = MP_ANHE_INFO[key[0] + key[1]];
      var name = info[0], yuanli = info[1], xiang = info[2];
      [ca, cb].forEach(function (c) {
        E.CANGGAN[zhis[c]].forEach(function (cg) { if (anheGans.indexOf(cg[0]) < 0) anheGans.push(cg[0]); });
      });
      var benqiGods = [dsBenqiShishen(dm, zhis[ca]), dsBenqiShishen(dm, zhis[cb])];
      var jiSide = benqiGods.filter(function (g) { return fv.ji[g]; });
      var xiSide = benqiGods.filter(function (g) { return fv.xi[g]; });
      var yongTxt = xiSide.length === 2 ? ('两头本气' + benqiGods.join('、') + '都归你的喜神——暗合的是用神，主暗中得福')
        : (jiSide.length === 2 ? ('两头本气' + benqiGods.join('、') + '都归你的忌神——暗合的是忌神，主暗中招祸')
          : ('两头本气' + benqiGods.join('、') + '一喜一忌——这一合吉凶参半，得看岁运往哪边引'));
      var colList = []; [ca, cb].forEach(function (c) { if (colList.indexOf(c) < 0) colList.push(c); });
      var colTxt = colList.map(function (c) { return POS_CN[c] + '：' + MP_ANHE_COL[c]; }).join('；');
      var b = '因为暗合看藏干五合：' + yuanli + '；这一组落在' + POS_CN[ca] + pillars[ca] + '和' + POS_CN[cb] + pillars[cb] + '，本气是' + benqiGods.join('、') + '——藏干、柱位、喜忌三面摆齐了，所以这一暗合照实情下';
      mpAdd(bAnhe,
        '分项·暗合：' + name + '，落在' + POS_CN[ca] + pillars[ca] + '与' + POS_CN[cb] + pillars[cb] + '。' + yongTxt,
        '分项·暗合给你钉死：' + name + '占上了——' + yuanli + '。象义是：' + xiang + '。柱位定领域：' + colTxt + '。用忌这一面：' + yongTxt + '。暗合是伏笔，原局只算埋下，岁运透出对应藏干的年份才落地显形。',
        b, '暗合·' + name.slice(0, 4), 3);
      var chonged = [];
      [ca, cb].forEach(function (c) {
        COLS.forEach(function (oc) {
          if (oc !== ca && oc !== cb && dsChongPair(zhis[oc], zhis[c])) chonged.push(POS_CN[oc] + pillars[oc] + '冲' + POS_CN[c] + pillars[c]);
        });
      });
      if (chonged.length) {
        mpAdd(bAnhe,
          '分项·暗合逢明冲：' + chonged.join('；') + '。',
          '分项·暗合的破口给你摆明：暗合怕明冲不怕暗刑——你盘里' + chonged.join('；') + '。这一冲把暗合摆到明面上，一旦撕破，反噬比明合更重：暗中的合作、感情、钱财，逢冲的年份和场合都要防突然翻脸。平时把暗线里的账留个凭据，就是防这一手。',
          '因为暗合的破口看明冲：' + name + '这一组暗合的两头里，' + chonged.join('；') + '——暗合与明冲两面齐了，所以破口照这个摆',
          '暗合逢明冲·' + name.slice(0, 4), 2);
      }
    });
    if (anheHits.length) {
      var spGans = [mainGan, sideGan];
      var darkCols = [];
      anheHits.forEach(function (h) { [h[0], h[1]].forEach(function (c) { if (darkCols.indexOf(c) < 0) darkCols.push(c); }); });
      darkCols.sort(function (a, b) { return COLS.indexOf(a) - COLS.indexOf(b); });
      var spDark = darkCols.filter(function (c) {
        return E.CANGGAN[zhis[c]].some(function (cg) { return spGans.indexOf(cg[0]) >= 0; });
      });
      if (spDark.length) {
        var spSorted = spGans.slice().sort();
        mpAdd(bAnhe,
          '分项·感情暗合象：配偶星' + spSorted.join('、') + '藏在暗合之支' + spDark.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '。',
          '分项·感情暗合象给你钉死：占上了。' + (gender === 'M' ? '妻星' : '夫星') + '的星（' + spSorted.join('、') + '）藏在暗合的地支里——感情上主有不公开的牵绊：地下关系、难见光的情愫，或是心里装着一个人不往外说。星藏得深，外人看不出来，自己心里最清楚。这一象摆在这儿，往哪边走是你的事，盘只负责把暗线挑明。',
          '因为感情暗合象看配偶星的藏处：' + mainGod + mainGan + '在你盘里藏在' + spDark.map(function (c) { return POS_CN[c] + pillars[c] + '藏' + E.CANGGAN[zhis[c]].filter(function (cg) { return spGans.indexOf(cg[0]) >= 0; }).map(function (cg) { return cg[0]; }).join('、'); }).join('、') + '，这几支正参与暗合——星与暗合两面齐了，所以感情暗合象照「占上」下',
          '暗合·感情暗合象', 2);
      }
      var trig = [];
      for (var y = y0; y <= y1; y++) { if (anheGans.indexOf(yearGanzhi(y).charAt(0)) >= 0) trig.push(y); }
      if (trig.length) {
        var named = trig.slice(0, 6);
        mpAdd(bAnhe,
          '分项·暗合引动年扫描（' + y0 + '–' + y1 + ' 年）：流年透出暗合藏干 ' + trig.length + ' 年。',
          '分项·暗合引动年给你点名：' + domFmtYears(named) + '。这些年流年天干透出你暗合里藏着的干——暗事在这些年份摆到明面上：暗中的合作浮出水面、暗财见光、隐秘的感情也容易挑明。是吉是凶，回去对上面那条用忌：合用神的年份是得福，合忌神的年份是招祸。',
          '因为暗合的引动看流年透干：你暗合里藏的干是' + anheGans.slice().sort().join('、') + '，从 ' + y0 + ' 年逐年扫到 ' + y1 + ' 年，流年天干透出这些干的年份一共 ' + trig.length + ' 个，点名的这 ' + named.length + ' 年都在单子上——伏笔与引动两面齐了，所以引动年照这个单子下',
          '暗合引动年', 2);
      }
    } else {
      mpAdd(bAnhe,
        '分项·暗合：正统三组（寅丑、午亥、卯申）逐组查过，无一组占上。',
        '分项·暗合给你钉死：一组没占上。寅丑、午亥、卯申三组正统暗合逐组对过，你四柱 ' + quad + ' 里一组都不成对。你的合都是明合，摆在台面上——关系、合作、感情都走明路，没有藏在骨子里的暗线。',
        '因为暗合逐组对藏干五合：你四柱 ' + quad + ' 的支里，寅丑、午亥、卯申三组一组都没凑齐，藏干五合的底层契合无从谈起，所以暗合下「全无」这一断',
        '暗合·全无', 2);
    }
    out.anhe = bAnhe;

    // ---------- 3. 四正桃花 ----------
    var bTh4 = mpBlock();
    var zhengCols = COLS.filter(function (c) { return ['子', '午', '卯', '酉'].indexOf(zhis[c]) >= 0; });
    var zhengDistinct = [];
    zhengCols.forEach(function (c) { if (zhengDistinct.indexOf(zhis[c]) < 0) zhengDistinct.push(zhis[c]); });
    var nZheng = zhengDistinct.length;
    zhengDistinct.forEach(function (z) {
      var info = MP_TH_ZHENG[z];
      var cols = zhengCols.filter(function (c) { return zhis[c] === z; });
      var god = dsBenqiShishen(dm, z);
      var wall = cols.every(function (c) { return c === 'year' || c === 'month'; }) ? '墙内（年月柱）'
        : (cols.every(function (c) { return c === 'day' || c === 'hour'; }) ? '墙外（日时柱）' : '墙内墙外都有');
      mpAdd(bTh4,
        '分项·四正桃花·' + z + '：' + info[0] + '，落在' + cols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '，属' + wall + '，本气' + god + '归' + (fv.xi[god] ? '喜' : '忌') + '神。',
        '分项·' + z + info[0] + '给你钉死：' + cols.map(function (c) { return POS_CN[c]; }).join('、') + '。性情：' + info[1] + '。感情：' + info[2] + '。事业才气：' + info[3] + '。这一支落在' + cols.map(function (c) { return POS_CN[c]; }).join('、') + '——' + (wall.indexOf('墙内（') === 0 ? '墙内桃花主婚前正缘、夫妻恩爱，怕逢冲，冲则墙门大开、外人易介入' : (wall.indexOf('墙外') === 0 ? '墙外桃花主婚后外缘，为用神反主婚后靠异性贵人得助力，带忌神逢刑冲则易因情惹祸' : '内外都有，婚前婚后两头都占')) + '。',
        '因为四正桃花逐支对：' + z + '在你盘里落在' + cols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '，本气' + god + '归' + (fv.xi[god] ? '喜' : '忌') + '神，柱位属' + wall + '——支、柱位、喜忌三面摆齐了，所以这一支桃花照实情下',
        '四正桃花·' + z, 3);
    });
    var cntTxt, cntPlain;
    if (nZheng === 0) { cntTxt = '一位不占'; cntPlain = '四正桃花一位不占——子午卯酉在你四柱里一个不见。你不是靠魅力气场吃饭的人，桃花这一路走咸池那条正路，盘面在桃花章里摆着。'; }
    else if (nZheng === 1) { cntTxt = '带 1 个，正常水平'; cntPlain = '带 1 个正桃花，属正常水平：长相端正、异性缘尚可，有某一方面才情，感情经历平稳，不逢冲刑多为正缘。'; }
    else if (nZheng <= 3) { cntTxt = '带 ' + nZheng + ' 个，魅力强'; cntPlain = '带 ' + nZheng + ' 个正桃花：魅力强、异性缘旺、多才多艺、人际关系好；但感情选择多，心思容易分散——桃花里的那一支若为忌神，则多情易滥、因情内耗重。'; }
    else { cntTxt = '四正全见'; cntPlain = '子午卯酉四正全见，盲派叫「四正全」格局：聪明绝顶、风情万种、人缘极广；但心性浮动、定力差，感情多波折，一生情感丰富但难安稳，古诀「子午卯酉全，男多风流女多妍」，多主半生情债。这一格的解法不在躲桃花，在定心性。'; }
    mpAdd(bTh4,
      '四正桃花定断：' + cntTxt + '（子午卯酉见 ' + (zhengDistinct.join('、') || '无') + '）。',
      '四正桃花定断给你钉死：' + cntPlain,
      '因为四正桃花数的是子午卯酉在四柱的见支：你四柱 ' + quad + ' 里见的是' + (zhengDistinct.join('、') || '无') + '，一共 ' + nZheng + ' 支——支与个数两面摆齐了，所以四正桃花照「' + cntTxt + '」下',
      '四正桃花·定断', 2);
    var zhen = [];
    MP_SANHE.forEach(function (grp) {
      var th = DOM_XIANCHI[grp[0]];
      var allIn = grp.every(function (z) { return COLS.some(function (c) { return zhis[c] === z; }); });
      if (allIn && zhengDistinct.indexOf(th) >= 0) zhen.push(grp.join('') + '局带' + th);
    });
    if (zhen.length) {
      mpAdd(bTh4,
        '分项·真桃花：' + zhen.join('；') + '。',
        '分项·真桃花给你钉死：占上了——' + zhen.join('；') + '。四正桃花遇上对应的三合局才算真桃花，力量加倍、应事更明显：这一支桃花在你身上不是虚的，缘分、名气、才气都跟着它动。',
        '因为真桃花看三合引动：' + zhen.join('；') + '——局与桃花支两面齐了，所以真桃花照「占上」下',
        '四正桃花·真桃花', 2);
    }
    var jieSha = [];
    zhengDistinct.forEach(function (z) {
      var cols = zhengCols.filter(function (c) { return zhis[c] === z; });
      var dmg = [];
      cols.forEach(function (c) {
        COLS.forEach(function (oc) {
          if (oc !== c) {
            if (dsChongPair(zhis[oc], z) && dmg.indexOf('冲') < 0) dmg.push('冲');
            if (mpIsChuan(zhis[oc], z) && dmg.indexOf('穿') < 0) dmg.push('穿');
            if (dsDamageBetween(zhis[oc], z).indexOf('刑') >= 0 && dmg.indexOf('刑') < 0) dmg.push('刑');
          }
        });
      });
      var god = dsBenqiShishen(dm, z);
      if (dmg.length) jieSha.push(z + '桃花逢' + dmg.sort().join('、') + '，桃花变煞，主感情破裂、因情生怨、因情破财');
      if (cols.some(function (c) { return zhis[c] === REN[dm] || god === '劫财'; })) jieSha.push(z + '桃花遇羊刃、劫财，为桃花劫，易因色招灾、惹是非');
      if (god === '偏官') jieSha.push(z + '桃花本气是七杀，为桃花煞，易因色招灾、惹是非官司');
    });
    if (jieSha.length) {
      mpAdd(bTh4,
        '分项·桃花劫煞：' + jieSha.join('；') + '。',
        '分项·桃花劫煞给你钉死：占上了——' + jieSha.join('；') + '。桃花逢冲穿刑就变煞，带刃带杀就成劫成煞：这一路桃花来的时候，先把人看清再动心，钱和名声都别先交出去。',
        '因为桃花劫煞看桃花支的受损与带煞：' + jieSha.join('；') + '——桃花支与冲穿刑、羊刃劫财、七杀逐项对过，占上的摆在这儿，所以劫煞照这个单子下',
        '四正桃花·劫煞', 2);
    }
    var thGods = zhengDistinct.map(function (z) { return dsBenqiShishen(dm, z); });
    var yjPlain, yjRule;
    if (nZheng && thGods.every(function (g) { return fv.xi[g]; })) {
      yjPlain = '桃花为用神：吉。魅力大、贵人多，靠异性缘得助力，事业财运随桃花旺而上涨，夫妻感情和睦，生活有情趣。' + (strong ? '你身又担得起——身旺能担，桃花是福气。' : '只是你身偏弱，担桃花要留三分力，别让桃花反过来耗你。');
      yjRule = '四正桃花·为用';
    } else if (nZheng && thGods.every(function (g) { return fv.ji[g]; })) {
      yjPlain = '桃花为忌神：凶。多情滥情、沉迷酒色这一路，是你盘里桃花的底色——容易因情破财、败坏名声，招惹是非。' + (!strong ? '你身担不住，桃花是拖累：这一格要守心，墙外桃花尤其要收。' : '好在你身担得起，忌神桃花压不垮你，管住分寸就是。');
      yjRule = '四正桃花·为忌';
    } else if (nZheng) {
      yjPlain = '桃花喜忌参半：有的支是喜神、有的是忌神——喜的那一支是人缘才气，忌的那一支是情债内耗，分开看，别一锅烩。';
      yjRule = '四正桃花·喜忌参半';
    } else {
      yjPlain = '四正桃花不占，用忌无从谈起——桃花这一块看咸池那条线。';
      yjRule = '四正桃花·无';
    }
    mpAdd(bTh4,
      '分项·桃花用忌：四正桃花本气 ' + (zhengDistinct.map(function (z) { return z + dsBenqiShishen(dm, z); }).join('、') || '无') + '。',
      '分项·桃花用忌给你钉死：' + yjPlain,
      '因为桃花的吉凶看用忌：四正桃花各支本气是' + (zhengDistinct.map(function (z) { var g = dsBenqiShishen(dm, z); return z + '本气' + g + '归' + (fv.xi[g] ? '喜' : '忌') + '神'; }).join('、') || '无') + '，归喜归忌逐支对过，你定档' + band + '、身' + (strong ? '强' : '弱') + '——支、喜忌、旺衰三面摆齐了，所以桃花用忌照这个下',
      yjRule, nZheng ? 3 : 1, nZheng === 0);
    out.taohua4 = bTh4;

    // ---------- 4. 伤官伤尽 ----------
    var bSg = mpBlock();
    var sgGan = dsGanOfGod(dm, '伤官');
    var sgN = godN('伤官');
    var guanN = godN('正官') + godN('偏官');
    var guanScore = scores['正官'] + scores['偏官'];
    var yinScore = scores['正印'] + scores['偏印'];
    var caiScore = scores['正财'] + scores['偏财'];
    var sgWx = E.GAN_WUXING[E.GAN.indexOf(sgGan)];
    var dmWx = E.GAN_WUXING[E.GAN.indexOf(dm)];
    var wxNote = ({ '火|土': '火土伤官宜伤尽——你这一路正是宜伤尽的五行，伤尽取贵对路。',
      '金|水': '金水伤官喜见官——你这一路反以见官为美，官星不是敌人，是点睛的那一位，伤尽反而不是最优解。',
      '木|火': '木火伤官宜显达——你这一路宜显达，才华要亮出来，藏着掖着反而埋没。',
      '水|土': '水土伤官宜顺境——你这一路宜顺境，顺势而为比硬破局更得利。' })[dmWx + '|' + sgWx] || '';
    if (sgN === 0) {
      mpAdd(bSg,
        '分项·伤官伤尽：伤官不现，伤尽无从谈起。',
        '分项·伤官伤尽先记象：伤官在你盘里不现——这一格没有星，制官得官的局无从谈起。你的贵不走伤官这条路，看格局那一条钉死的路走。',
        '因为伤官伤尽先看伤官这颗星：你四柱 ' + quad + ' 里伤官透藏全无，只有「不现」这一面，第二面印证没占齐，所以伤官伤尽只记象、不下死断',
        '伤官伤尽·无星', 1, true);
    } else if (guanN === 0) {
      mpAdd(bSg,
        '分项·伤官伤尽：伤官现 ' + sgN + ' 处，全局无一点官星气。',
        '分项·伤官伤尽给你摆明：假伤官——你盘里伤官现 ' + sgN + ' 处，但全局天干地支一点官星气都没有，这叫「无官可伤」，绝非伤官伤尽。没有官可制，就没有制官得官那份贵。你的伤官是才华本身，往食伤生财那条路上使，别拿它当破格上位的局。',
        '因为伤官伤尽的前提是有官可伤：你四柱 ' + quad + ' 里伤官落 ' + domPlaceTxt(placesOf(['伤官'])) + '、共 ' + sgN + ' 处，官星正官偏官透藏全无——伤官与官星两面只占伤官一面，所以下「假伤官、无官可伤」这一断',
        '伤官伤尽·假伤官', 2);
    } else {
      var sgTypes = [];
      var yinGuard = (godN('正印') + godN('偏印')) >= 1 && yinScore >= Math.max(2.0, guanScore * 0.5);
      if (counts['伤官'].stem >= 1 && scores['伤官'] >= guanScore * 1.5 && !yinGuard) sgTypes.push('制伏型（伤官透干有根、力量压过官星，官星又无印护卫，被制得干净）');
      var zgGan = dsGanOfGod(dm, '正官');
      if (HE_PAIR[sgGan] === zgGan && counts['正官'].stem >= 1 && counts['正官'].branch === 0) sgTypes.push('合尽型（伤官' + sgGan + '合正官' + zgGan + '，官星只透干无根，被合得本气消失）');
      var sgCols = stemColsOf(['伤官']);
      if (sgCols.indexOf('month') >= 0 && guanScore < 3.0) sgTypes.push('远上型（伤官居月柱官位，官星势弱、离得远，无力管束伤官）');
      if (sgTypes.length) {
        var verdict, vplain;
        if (strong) {
          verdict = '真伤官成格';
          vplain = '分项·伤官伤尽给你钉死：真伤官成格——' + sgTypes.join('；') + '。伤官伤尽是制官得官的做功局：官星是目标，伤官是武器，你靠真本事把规则、资源与权力握在手里，是逆势破局、破格上位的贵。你身又担得起这个局——制官得贵这条路，你走得通。事业上靠专业、口才、才华或创意得地位，适合创业、技术研发、文化艺术、律师、咨询、自媒体。' + wxNote;
        } else {
          verdict = '伤尽架子成、身担不起';
          vplain = '分项·伤官伤尽给你摆明：架子是伤尽的架子——' + sgTypes.join('；') + '；但你定档' + band + '、身担不起这个局。身弱伤官旺，是聪明反被聪明误：才华压过官星，身子先受不了，体弱多事。这一格先补身，局才轮得到你担。' + wxNote;
        }
        mpAdd(bSg,
          '分项·伤官伤尽：' + verdict + '——' + sgTypes.join('；') + '。伤官账 ' + fmt1(scores['伤官']) + ' 分，官星账 ' + fmt1(guanScore) + ' 分，印账 ' + fmt1(yinScore) + ' 分。',
          vplain,
          '因为伤官伤尽看三面：伤官落' + domPlaceTxt(placesOf(['伤官'])) + '、账 ' + fmt1(scores['伤官']) + ' 分，官星落' + domPlaceTxt(placesOf(['正官', '偏官'])) + '、账 ' + fmt1(guanScore) + ' 分，印星账 ' + fmt1(yinScore) + ' 分护卫' + (yinGuard ? '成势' : '不成势') + '；你定档' + band + '——伤官、官星、身旺三面摆齐了，所以伤官伤尽照「' + verdict + '」下',
          '伤官伤尽·' + verdict, 3);
        if (strong) {
          var caiSteps = steps.filter(function (s) { return ['正财', '偏财'].indexOf(shishen(dm, s.pillar.charAt(0))) >= 0 || ['正财', '偏财'].indexOf(dsBenqiShishen(dm, s.pillar.charAt(1))) >= 0; });
          if (caiSteps.length) {
            mpAdd(bSg,
              '分项·伤尽大运忌财：财运步 ' + caiSteps.map(function (s) { return s.pillar + '运（' + s.start_year + '–' + (s.start_year + 9) + '年）'; }).join('、') + '。',
              '分项·伤尽的运给你钉死：原局伤官伤尽，大运走财运会「伤而不尽」——财一来就生官，官星复活，伤官制不住，应灾非轻。这几步财运（' + caiSteps.map(function (s) { return s.pillar + '运（' + s.start_year + '年起）'; }).join('、') + '）里，升职、签约、跟规则打交道的事格外收着，别在这些年硬碰硬。',
              '因为伤尽怕财生官：你大运逐个对过，天干或地支本气带财的步是' + caiSteps.map(function (s) { return s.pillar + '运'; }).join('、') + '——成格与财运步两面齐了，所以伤而不尽的运照这个单子点',
              '伤官伤尽·伤而不尽之运', 2);
          }
        }
      } else {
        mpAdd(bSg,
          '分项·伤官伤尽：三型逐型查过，无一型成格。伤官账 ' + fmt1(scores['伤官']) + ' 分，官星账 ' + fmt1(guanScore) + ' 分，印账 ' + fmt1(yinScore) + ' 分。',
          '分项·伤官伤尽给你摆明：没成格。制伏型差在' + (scores['伤官'] < guanScore * 1.5 ? '伤官力量压不过官星' : '官星有印护卫') + '；合尽型差在伤官' + sgGan + '合不到正官' + zgGan + '或官星有根；远上型差在伤官没居官位或官星不弱。三型都没占上——你的伤官是才华星，不是伤尽的局，才华往生财那条路上使最实在。',
          '因为伤官伤尽三型逐型对：伤官落' + domPlaceTxt(placesOf(['伤官'])) + '、账 ' + fmt1(scores['伤官']) + ' 分，官星账 ' + fmt1(guanScore) + ' 分，印账 ' + fmt1(yinScore) + ' 分——制伏要伤官压官且官无印护、合尽要伤官合正官且官无根、远上要伤官居官位且官弱，三型的条件逐条对过都没占齐，所以伤官伤尽下「未成格」这一断',
          '伤官伤尽·未成格', 2);
      }
      if (scores['伤官'] < guanScore && caiScore > 0) {
        mpAdd(bSg,
          '分项·伤官见官隐患：伤官账 ' + fmt1(scores['伤官']) + ' 分压不过官星账 ' + fmt1(guanScore) + ' 分，财账 ' + fmt1(caiScore) + ' 分又生官。',
          '分项·伤官见官给你钉死：隐患占上了——伤官旺、有财生官，伤官又制不住官星，这就是伤官见官、为祸百端。事业上小人多、是非多，容易触犯规则，升职受阻，项目横生枝节；感情上矛盾激化。这一格的解法是印：读书、资质、靠山到位，伤官的锋芒才有处安放。',
          '因为伤官见官看三面：伤官账 ' + fmt1(scores['伤官']) + ' 分、官星账 ' + fmt1(guanScore) + ' 分，伤官压不过官星；财星账 ' + fmt1(caiScore) + ' 分在中间生官——伤官、官星、财三面齐了，所以伤官见官照「隐患占上」下',
          '伤官见官·隐患', 3);
      }
    }
    out.shangguan = bSg;

    // ---------- 5. 入墓 ----------
    var bRumu = mpBlock();
    var rumuGroups = [
      ['官杀', ['正官', '偏官'], gender === 'M' ? '男命仕途压力大，遇事常被旧事重提' : '感情多波折，遇事常被旧事重提'],
      ['财星', ['正财', '偏财'], '财运起伏大，投资易被套，钱财难聚'],
      ['食伤', ['食神', '伤官'], '子女缘薄，或与子女沟通有隔阂，子女幼年体质偏弱，晚年子女帮扶不多' + (gender === 'F' ? '；女命另主生育易波折、得子晚' : '')],
      ['手足星（比劫）', ['比肩', '劫财'], '兄弟姐妹助力少，手足多分散各地、联系不紧密，合伙共事易散伙'],
      ['母星（正印）', ['正印'], '母亲助力弱，从小得到的母性照拂偏少，母亲体质欠佳，学业事业上长辈靠山不足'],
      ['夫妻星', [mainGod], gender === 'M' ? '妻缘薄，婚姻不顺，妻子体质偏弱，夫妻易聚少离多，感情缘分趋淡，宜晚婚' : '夫缘偏弱，婚恋多波折，丈夫能力普通、体质偏弱，婚姻易长期被动、冷淡分居']
    ];
    var rumuFound = [];
    rumuGroups.forEach(function (grp) {
      var label = grp[0], gods = grp[1], yuyi = grp[2];
      var ps = placesOf(gods);
      if (!ps.length) return;
      var gans = []; ps.forEach(function (p) { if (gans.indexOf(p.gan) < 0) gans.push(p.gan); });
      gans.sort();
      var mus = []; gans.forEach(function (g) { var m = MP_MU[E.GAN_WUXING[E.GAN.indexOf(g)]]; if (mus.indexOf(m) < 0) mus.push(m); });
      mus.sort();
      var meet = ps.filter(function (p) { return mus.indexOf(p.zhi) >= 0; });
      if (!meet.length) return;
      var gscore = gods.reduce(function (s, g) { return s + scores[g]; }, 0);
      var isRooted = rooted(gods);
      var weak = gscore < 4.0 || !isRooted;
      var damaged = meet.some(function (p) { return COLS.some(function (oc) { return oc !== p.where && dsBadBetween(p.zhi, zhis[oc]).length > 0; }); });
      var duo = gans.some(function (g) { return pos.filter(function (p) { return p.gan === g; }).length >= 2; });
      var zhiSet = []; COLS.forEach(function (c) { if (zhiSet.indexOf(zhis[c]) < 0) zhiSet.push(zhis[c]); });
      var changshengHit = gans.some(function (g) { return zhiSet.some(function (z) { return E.changsheng(g, z) === '长生'; }); });
      var typeNames = [];
      if (changshengHit && weak) typeNames.push('长生入墓');
      if (duo && weak) typeNames.push('多而入墓（多则成墓，同墓藏库）');
      if (damaged) typeNames.push('伤而入墓（伤则死，死则藏）');
      if (!typeNames.length && weak) typeNames.push('弱而入墓');
      var muZhi = meet[0].zhi;
      var kai = COLS.some(function (oc) { return zhis[oc] !== muZhi && dsChongPair(zhis[oc], muZhi); });
      var bi = COLS.some(function (oc) { return oc !== meet[0].where && zhis[oc] !== muZhi && dsLiuhePair(zhis[oc], muZhi); });
      var kuState = kai ? '开墓（逢冲）' : (bi ? '闭墓（逢六合，死墓）' : '墓门未动');
      var fact = gods.join('、') + '落' + domPlaceTxt(ps) + '，账 ' + fmt1(gscore) + ' 分，' + (isRooted ? '有根' : '无根') + '；见墓：' + gans.join('、') + '的墓支是' + mus.join('、') + '，落在' + meet.map(function (p) { return POS_CN[p.where] + pillars[p.where]; }).join('、');
      if (typeNames.length) {
        rumuFound.push([label, muZhi, kai]);
        mpAdd(bRumu,
          '分项·' + label + '入墓：' + fact + '。入墓类型：' + typeNames.join('、') + '。墓库状态：' + kuState + '。',
          '分项·' + label + '入墓给你钉死：占上了——' + gods.join('、') + mus.map(function (m) { return '藏进' + m + '墓'; }).join('、') + '。入墓主困顿、封禁、缘分薄：' + yuyi + '。墓库现在是' + kuState + (kai && ['母星（正印）', '夫妻星', '手足星（比劫）', '食伤'].indexOf(label) >= 0 ? '；逢冲开墓是转机口，但六亲墓逢冲反主这位亲的健康风险升高，盲派叫「开墓收人」，逢冲的年份要多照应' : (kai ? '；逢冲开墓，能量释放，是这一星的转机口' : (bi ? '；墓门被六合锁死，凶性加倍' : ''))) + '。',
          '因为入墓看三面：' + fact + '；入墓类型占上' + typeNames.join('、') + '——星、墓支、旺衰损伤三面摆齐了，所以' + label + '入墓照「占上」下',
          '入墓·' + label, 3);
      } else {
        mpAdd(bRumu,
          '分项·' + label + '入库：' + fact + '。墓库状态：' + kuState + '。',
          '分项·' + label + '入库给你钉死：是入库不是入墓——这颗星旺衰有气、有根帮扶，见墓是积蓄、藏力、沉淀：' + (label === '财星' ? '钱财入库主积蓄、藏力，家底越攒越厚' : '这一星的力量沉得住、攒得下，是底子不是困局') + '。库是攒东西的地方，逢冲开库就是收获的时候。',
          '因为入库与入墓只差旺衰一面：' + fact + '；这颗星有气有根、无伤无损——星、墓支、旺衰三面摆齐了，所以照「入库」下',
          '入库·' + label, 3);
      }
    });
    if (rumuFound.length) {
      rumuFound.forEach(function (rf) {
        var label = rf[0], muZhi = rf[1];
        var years = [];
        for (var y = y0; y <= y1; y++) { if (dsChongPair(yearGanzhi(y).charAt(1), muZhi)) years.push(y); }
        if (years.length) {
          var isQin = ['母星（正印）', '夫妻星', '手足星（比劫）', '食伤'].indexOf(label) >= 0;
          mpAdd(bRumu,
            '分项·' + label + '开墓年扫描（' + y0 + '–' + y1 + ' 年）：流年冲' + muZhi + '墓 ' + years.length + ' 年。',
            '分项·' + label + '开墓年给你点名：' + domFmtYears(years.slice(0, 5)) + '。这些年流年冲开' + label + '的墓支' + muZhi + '——' + (isQin ? '入墓的六亲逢冲是「开墓收人」的年份，这位亲的健康与缘分最容易在这些年出波动，提前照应、主动联系' : '库开得财，被套住、压住的钱在这些年有松动的口子，该收的账、该解的套，盯着这些年办') + '。',
            '因为开墓年看流年冲墓：' + label + '的墓支是' + muZhi + '，从 ' + y0 + ' 年逐年扫到 ' + y1 + ' 年，流年地支冲' + muZhi + '的年份一共 ' + years.length + ' 个，点名的这 ' + Math.min(5, years.length) + ' 年都在单子上——墓支与流年两面齐了，所以开墓年照这个单子下',
            '入墓·' + label + '开墓年', 2);
        }
      });
      var deList = ['天德贵人', '月德贵人'].filter(function (r) { return shaRules.indexOf(r) >= 0; });
      if (deList.length) {
        var deByCol = (s2.shensha || {}).by_col || {};
        var deCols = deList.map(function (r) {
          var cs = COLS.filter(function (c) { return (deByCol[c] || []).indexOf(r) >= 0; });
          return cs.length ? r + '坐' + cs.map(function (c) { return POS_CN[c]; }).join('、') : r;
        });
        mpAdd(bRumu,
          '分项·入墓减凶：原局带天月二德（' + deList.join('、') + '）。',
          '分项·入墓减凶给你摆明：你原局带天月二德——入墓的凶性被贵人德星压下一大截。入墓的断照旧，但应事的轻重打折：困顿是暂时的，缘分薄也有人接应，别自己吓自己。',
          '因为入墓减凶看德星：你盘里神煞带' + deCols.join('、') + '，入墓的星是' + rumuFound.map(function (x) { return x[0]; }).join('、') + '——入墓与德星两面齐了，所以减凶照这个摆',
          '入墓·天月二德减凶', 2);
      }
    }
    if (!bRumu.tech.length) {
      mpAdd(bRumu,
        '分项·入墓：六类星（官杀、财星、食伤、手足、母星、夫妻星）逐星对墓支，无一星见墓。',
        '分项·入墓给你钉死：一星没占上。六类星逐星对过自己的墓支——木墓未、火墓戌、金墓丑、水土墓辰，你四柱 ' + quad + ' 里没有一颗星藏进自己的墓。缘分薄、困顿封禁这一路，你盘里没有。',
        '因为入墓逐星对墓支：你四柱 ' + quad + ' 里六类星的落点与各自墓支逐个对过，见墓的是零个，所以入墓下「全无」这一断',
        '入墓·全无', 2);
    }
    out.rumu = bRumu;

    // ---------- 6. 情劫窗口 ----------
    var bQj = mpBlock();
    var scan0 = Math.max(y0, birthYear + 18);
    var chongY = [], xingchuanY = [], starY = [];
    var spGansAll = [mainGan, sideGan];
    for (var yy = scan0; yy <= y1; yy++) {
      var gz = yearGanzhi(yy), gy = gz.charAt(0), yz = gz.charAt(1);
      if (dsChongPair(yz, dayZhi)) chongY.push(yy);
      var dmgY = dsDamageBetween(yz, dayZhi);
      if (dmgY.indexOf('刑') >= 0 || dmgY.indexOf('穿') >= 0 || dmgY.indexOf('绝') >= 0) xingchuanY.push(yy);
      var godY = shishen(dm, gy), benqiY = dsBenqiShishen(dm, yz);
      if ((godY === mainGod || godY === sideGod) && (benqiY === mainGod || benqiY === sideGod) && godY !== benqiY) starY.push([yy, '情缘星交会混杂']);
      else if (spGansAll.indexOf(HE_PAIR[gy]) >= 0 && godY !== mainGod && godY !== sideGod) starY.push([yy, '情缘星被合走']);
    }
    var jiaojieSet = [];
    steps.forEach(function (s) {
      for (var y2 = s.start_year - 2; y2 <= s.start_year + 2; y2++) {
        if (y2 >= scan0 && y2 <= y1 && jiaojieSet.indexOf(y2) < 0) jiaojieSet.push(y2);
      }
    });
    jiaojieSet.sort(function (a, b) { return a - b; });
    var qjParts = [];
    if (chongY.length) qjParts.push('夫妻宫冲之年：' + domFmtYears(chongY.slice(0, 6)) + '——宫冲则散、宫冲则动，矛盾集中爆发、关系分离、异地变动，或新缘分介入打乱原有节奏，都走这些年');
    if (xingchuanY.length) qjParts.push('夫妻宫刑穿之年：' + domFmtYears(xingchuanY.slice(0, 6)) + '——暗耗型的考验，猜忌、委屈、说不出的内耗，两个人拉扯却难分开，就是磨缘感');
    if (starY.length) qjParts.push('情缘星混杂之年：' + starY.slice(0, 6).map(function (r) { return r[0] + ' 年（' + yearGanzhi(r[0]) + '年，' + r[1] + '）'; }).join('、') + '——多段缘分纠缠、选择摇摆，或第三个人的拉扯局面，剪不断理还乱');
    if (jiaojieSet.length) qjParts.push('大运交接前后：' + domFmtYears(jiaojieSet.slice(0, 8)) + '——换运节点气场变动，感情格局跟着调整，取舍与变动多在这两年');
    if (qjParts.length) {
      mpAdd(bQj,
        '情劫窗口扫描（' + scan0 + '–' + y1 + ' 年）：宫冲 ' + chongY.length + ' 年、宫刑穿 ' + xingchuanY.length + ' 年、情缘星混杂 ' + starY.length + ' 年、换运交接 ' + jiaojieSet.length + ' 年。',
        '感情波动窗口给你钉死：盲派没有注定的情劫，只有窗口期——宫为体，星为用，窗口就是宫和星被岁运引动的年份。你的窗口摆在这儿：' + qjParts.join('；') + '。心法一句：宫动是缘，心执是劫——守住本心、有自己的生活重心，窗口过去反而更顺遂；内心空虚、一味讨好、失去边界，普通缘分才熬成情劫。',
        '因为情劫窗口看宫与星的引动：你的夫妻宫是' + dayZhi + '（' + pillars.day + '），情缘星是' + mainGod + '与' + sideGod + '；从 ' + scan0 + ' 年逐年扫到 ' + y1 + ' 年，流年冲宫 ' + chongY.length + ' 年、刑穿宫 ' + xingchuanY.length + ' 年、情缘星交会混杂或被合走 ' + starY.length + ' 年，大运交接前后两年共 ' + jiaojieSet.length + ' 年——宫、星、岁运三面摆齐了，所以窗口照这个单子下',
        '情劫窗口', 3);
    } else {
      mpAdd(bQj,
        '情劫窗口扫描（' + scan0 + '–' + y1 + ' 年）：四类信号全无。',
        '感情波动窗口给你钉死：没有窗口。从 ' + scan0 + ' 年逐年扫到 ' + y1 + ' 年，夫妻宫不逢冲、不逢刑穿，情缘星不混杂、不被合走，大运交接也平——感情的波动不走岁运引动这条路，日子是稳着过的。',
        '因为情劫窗口逐年扫过：从 ' + scan0 + ' 年到 ' + y1 + ' 年，流年与夫妻宫' + dayZhi + '的冲、刑、穿逐年对过是零个，情缘星' + mainGod + '、' + sideGod + '的混杂与被合走是零个，大运交接年前后也无叠加，所以窗口下「全无」这一断',
        '情劫窗口·全无', 2);
    }
    out.qingjie = bQj;

    // ---------- 7. 婚后孤独机制 ----------
    var bGd = mpBlock();
    var msum = ds.marriage.summary;
    var quality = msum.quality || '';
    var mech = [];
    var chongCols = COLS.filter(function (c) { return c !== 'day' && dsChongPair(zhis[c], dayZhi); });
    if (chongCols.length) {
      var pairSet = [dayZhi].concat(chongCols.map(function (c) { return zhis[c]; }));
      var ct, ctTxt;
      if (pairSet.every(function (z) { return '子午卯酉'.indexOf(z) >= 0; })) { ct = '四正冲'; ctTxt = '脾气相冲、硬碰硬，心越吵越远'; }
      else if (pairSet.every(function (z) { return '寅申巳亥'.indexOf(z) >= 0; })) { ct = '四驿冲'; ctTxt = '主变动分居，外出谋生多，日子容易有单身感'; }
      else { ct = '四库冲'; ctTxt = '主内耗较劲，冷暴力贯穿婚姻，精神压抑孤独'; }
      mech.push(['宫逢冲（' + ct + '）', '婚姻宫' + dayZhi + '被' + chongCols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '正冲——' + ctTxt]);
    }
    var dmgDay = [];
    COLS.forEach(function (c) {
      if (c !== 'day') {
        dsDamageBetween(zhis[c], dayZhi).forEach(function (t) {
          if (t === '刑' || t === '穿') dmgDay.push(POS_CN[c] + zhis[c] + t);
        });
      }
    });
    if (dmgDay.length) mech.push(['宫逢刑穿', '婚姻宫被' + dmgDay.join('、') + '——情分磨尽、彼此消耗，夫妻互相猜忌，小事憋成大怨']);
    if (kongwang.indexOf(dayZhi) >= 0) {
      var deqi = monthZhi === dayZhi;
      var heKw = COLS.some(function (c) { return c !== 'day' && dsLiuhePair(zhis[c], dayZhi); });
      var kwTxt = (deqi || heKw) ? '假空（月令得气或逢合，空得不实，孤独感打折）' : (chongCols.length ? '真空（休囚无气又逢冲，空房煞应得实，孤独感最重）' : '空亡论空（不得气、不逢合也不逢冲，空在有名无实）');
      mech.push(['宫空亡', '日支' + dayZhi + '落空亡，又叫空房煞，主婚姻有名无实、伴侣长期缺位或人在心不在——这一空是' + kwTxt]);
    }
    var heCols = COLS.filter(function (c) { return c !== 'day' && dsLiuhePair(zhis[c], dayZhi); });
    if (heCols.length) mech.push(['宫闭阻', '婚姻宫' + dayZhi + '被' + heCols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '六合合住——合闭婚姻宫，配偶的能量难进入，明明身在婚姻，却感觉对方走不进心里']);
    var dayGod = dsBenqiShishen(dm, dayZhi);
    if (gender === 'M' && (dayGod === '比肩' || dayGod === '劫财')) mech.push(['日坐忌神', '男命日坐' + dayGod + '——比劫克财，易争吵夺利、互不相让，感情越吵越淡']);
    else if (gender === 'F' && dayGod === '伤官') mech.push(['日坐忌神', '女命日坐伤官——伤官克官，易挑剔伴侣，觉得对方不懂自己，精神孤独感强']);
    else if (fv.ji[dayGod]) mech.push(['日坐忌神', '日支本气' + dayGod + '是你的忌神——配偶这一位在宫里就是耗你的，坐得越近耗得越明显']);
    var spPlaces = placesOf([mainGod, sideGod]);
    var starInPalace = E.CANGGAN[dayZhi].some(function (cg) { return spGansAll.indexOf(cg[0]) >= 0; });
    var SHENG = { '木': '火', '火': '土', '土': '金', '金': '水', '水': '木' };
    var spWx = E.GAN_WUXING[E.GAN.indexOf(mainGan)];
    var hasSheng = SHENG[dmWx] === spWx || SHENG[spWx] === dmWx;
    var hasHe = spGansAll.indexOf(HE_PAIR[dm]) >= 0;
    if (spPlaces.length && !starInPalace && !hasHe && !hasSheng && spPlaces.every(function (p) { return p.where === 'year' || p.where === 'hour'; })) {
      mech.push(['星不进宫', '配偶星' + mainGod + '只落在' + spPlaces.slice(0, 3).map(function (p) { return POS_CN[p.where] + pillars[p.where]; }).join('、') + '，不落婚姻宫，与日主无合无生——星飘门外，人在家、心在外，婚姻易成形式']);
    }
    var spStemN = counts[mainGod].stem + counts[sideGod].stem;
    if (spStemN >= 1 && !rooted([mainGod, sideGod])) {
      mech.push(['星虚无根', '配偶星只透天干、地支无强根，休囚无气，是虚浮配偶星——' + (gender === 'M' ? '妻子存在感弱，遇事多自担' : '丈夫担当不足，凡事要自己出头') + '，家庭重担多靠自己扛，婚后仍是孤军奋战']);
    }
    if (gender === 'M' && scores['比肩'] + scores['劫财'] >= scores['正财'] + scores['偏财'] && godN('正财') + godN('偏财') > 0) {
      mech.push(['星被克制', '比劫账 ' + fmt1(scores['比肩'] + scores['劫财']) + ' 分压着财星账 ' + fmt1(scores['正财'] + scores['偏财']) + ' 分——财星被压制，妻子在婚姻中憋屈，矛盾频发，感情越磨越淡']);
    }
    if (gender === 'F' && godN('伤官') > 0 && godN('正官') + godN('偏官') > 0 && scores['伤官'] >= scores['正官'] + scores['偏官']) {
      mech.push(['星被克制', '伤官账 ' + fmt1(scores['伤官']) + ' 分压着官星账 ' + fmt1(scores['正官'] + scores['偏官']) + ' 分——官星被克制，丈夫在婚姻中受压抑，情难伸，感情越磨越淡']);
    }
    if (mech.length) {
      mpAdd(bGd,
        '婚后孤独机制：占上 ' + mech.length + ' 项——' + mech.map(function (m) { return m[0]; }).join('；') + '。婚姻质量形态定在「' + quality + '」。',
        '婚后孤独的机制给你钉死：婚姻这一块定在「' + quality + '」，孤独感从哪儿来，逐项摆明：' + mech.map(function (m) { return m[0] + '：' + m[1]; }).join('；') + '。口诀一句：星不进宫心在外，虚浮无根情分薄，被克被合难相守，守着空房独自坐。机制是盘里摆着的，对着机制改相处——宫冲的让一步、星飘的把人往家里拉，比焦虑有用。',
        '因为婚后孤独看三组关系：婚姻宫' + dayZhi + '的状态逐项对过（冲、刑穿、空亡、闭阻、日坐忌神），配偶星' + mainGod + '的进宫、根气、受克逐项对过——占上的是' + mech.map(function (m) { return m[0]; }).join('、') + '，宫与星两面摆齐了，所以孤独机制照这个单子下；形态与婚姻章的「' + quality + '」是同一盘的两面，不另立口径',
        '婚后孤独机制', 3);
    } else {
      mpAdd(bGd,
        '婚后孤独机制：宫破损五项、星不进宫三项逐项查过，全无。婚姻质量形态定在「' + quality + '」。',
        '婚后孤独的机制给你钉死：一项没占上。婚姻宫' + dayZhi + '不逢冲、不逢刑穿、不落空亡、不被合闭，日坐的也不是忌神；配偶星' + mainGod + '进宫、有根、不受克——同床异梦、名存实亡那一套机制，你盘里没有。形态定在「' + quality + '」，是实打实的。',
        '因为婚后孤独逐项对过：婚姻宫' + dayZhi + '与年、月、时三支的冲、刑、穿、空亡、六合逐对查过，配偶星' + mainGod + '的落点、根气、受克逐项查过——八项全空，宫与星两面齐了，所以孤独机制下「全无」这一断',
        '婚后孤独机制·全无', 2);
    }
    out.gudu = bGd;

    // ---------- 8. 宠妻 / 旺配偶 ----------
    var bSp = mpBlock();
    if (gender === 'M') {
      var zc = '正财';
      var zcGan = dsGanOfGod(dm, '正财');
      var zcXi = !!fv.xi[zc];
      var types = [];
      var dayBenqi = dsBenqiShishen(dm, dayZhi);
      if (dayBenqi === zc && zcXi) {
        var extra = E.CANGGAN[dayZhi].some(function (cg) { return cg[0] === dsGanOfGod(dm, '食神'); }) ? '，日支正财又得食神相生，宠妻更细腻，老婆说的都记在心里' : '';
        types.push(['日坐正财为喜用·务实顾家型', '正财' + zcGan + '就坐在你的婚姻宫里、又是喜用——踏实顾家，工资主动上交，经济大权交给妻子，宠爱都落在柴米油盐的实处' + extra]);
      }
      var shiN = godN('食神') + godN('伤官');
      if (shiN > 0 && godN(zc) > 0) {
        if (godN('食神') > 0) types.push(['食神生正财·温柔体贴型', '食神生财是细水长流的温柔：耐心十足，生活起居照顾周全，脾气温和不吵架，凡事让着妻子，宠得安稳又长久']);
        if (godN('伤官') > 0) types.push(['伤官生正财·温柔体贴型', '伤官生财是热烈外放的宠爱：舍得花钱制造惊喜，浪漫仪式感强，擅长哄人，只要妻子开心，愿意花尽心思']);
      }
      if (HE_PAIR[dm] === zcGan && counts[zc].stem >= 1) {
        types.push(['日主合正财·深情专一型', '你日主' + dm + '合正财' + zcGan + '，财星落在' + stemColsOf([zc]).map(function (c) { return POS_CN[c]; }).join('、') + '——天生投缘、心意相通，凡事愿意迁就包容，外人面前永远站在老婆这边；财星越贴身，相处越黏糊']);
      }
      if (godN(zc) >= 1 && godN('偏财') === 0 && counts[zc].stem + counts[zc].branch <= 2) {
        var bijieN2 = godN('比肩') + godN('劫财');
        if (bijieN2 === 0 || godN('正官') + godN('偏官') > 0 || shiN > 0) {
          types.push(['财星清纯无杂·忠诚护妻型', '正财一位、清纯不杂，偏财不扰，比劫' + (godN('正官') + godN('偏官') > 0 ? '有官杀制约' : '不成夺势') + '——感情观端正，专一不花心，天生护妻，绝不允许别人欺负自己老婆，也不会因为兄弟朋友忽略家庭']);
        }
      }
      if (godN(zc) > 0 && godN('正官') > 0) {
        types.push(['财官相生·稳重可靠型', '财生官、官星护财——正财生正官，官星立得住，比劫夺不动妻星，这份护是拿事业和担当撑起来的。不会花言巧语，但会努力打拼事业，给妻子稳定的生活和依靠，小事听老婆，婚姻安稳踏实，是靠得住型']);
      }
      if (types.length && zcXi) {
        mpAdd(bSp,
          '宠妻定断：占上 ' + types.length + ' 型——' + types.map(function (t) { return t[0]; }).join('；') + '。正财为喜用。',
          '宠妻这一格给你钉死：占上了——' + types.map(function (t) { return t[0] + '：' + t[1]; }).join('；') + '。断诀一句：男命正财为妻星，喜用贴身疼情深，宫稳星纯无克破，把妻捧作心上人。你的正财是喜用，是发自内心的宠爱，且妻贤夫旺。',
          '因为宠妻看三面：妻星正财落' + domPlaceTxt(placesOf([zc])) + '、账 ' + fmt1(scores[zc]) + ' 分、归喜神，婚姻宫' + dayZhi + '坐' + dayBenqi + (dsBadBetween(dayZhi, monthZhi).length === 0 ? '、宫稳' : '') + '——星、宫、喜忌三面摆齐了，占上的型照这个单子下',
          '宠妻定断', 3);
      } else if (types.length) {
        mpAdd(bSp,
          '宠妻定断：型占上 ' + types.length + ' 型——' + types.map(function (t) { return t[0]; }).join('；') + '；但正财为忌神。',
          '宠妻这一格给你摆明：型是占上了（' + types.map(function (t) { return t[0]; }).join('；') + '），但先分喜忌——你的正财是忌神。这一格更多是怕老婆、被妻子牵制，并非主动宠爱：星宫同断，喜忌这一面翻过来，型的成色就打折。话说清：对老婆好是真的，底气不足也是真的。',
          '因为宠妻先分喜忌再看型：正财落' + domPlaceTxt(placesOf([zc])) + '、账 ' + fmt1(scores[zc]) + ' 分、归忌神，型占上' + types.map(function (t) { return t[0]; }).join('、') + '——星、宫、喜忌三面摆齐了，喜忌这一面是忌，所以宠妻照「型有、成色打折」下',
          '宠妻定断·正财为忌', 3);
      } else {
        mpAdd(bSp,
          '宠妻定断：五型逐型查过，无一型成格。正财落' + domPlaceTxt(placesOf([zc])) + '，账 ' + fmt1(scores[zc]) + ' 分，归' + (zcXi ? '喜' : '忌') + '神。',
          '宠妻这一格给你钉死：五型没占上——日坐正财为喜用、食伤生正财、日主合正财、财星清纯、财官相生，逐型对过都不齐。你对老婆的好不走这五型的路子，是实在过日子的好：不黏糊、不外露，落在行动上。这一格不硬夸，实情如此。',
          '因为宠妻五型逐型对：正财落' + domPlaceTxt(placesOf([zc])) + '、账 ' + fmt1(scores[zc]) + ' 分，日支本气' + dayBenqi + '，食伤现 ' + shiN + ' 处，日主' + dm + '与正财' + zcGan + (HE_PAIR[dm] === zcGan ? '相合' : '不合') + '，偏财' + (godN('偏财') ? '现' : '不现') + '——五型的条件逐条对过都没占齐，星与宫两面齐了，所以宠妻下「五型未占」这一断',
          '宠妻定断·未占', 2);
      }
      var wang = [];
      var wangSrc2 = [];
      var zcPs = placesOf([zc]);
      var zcSitLu = zcPs.some(function (p) { return p.zhi === LU[zcGan]; });
      var zcDmg = zcPs.some(function (p) { return COLS.some(function (oc) { return oc !== p.where && dsBadBetween(p.zhi, zhis[oc]).length > 0; }); });
      var zcKong2 = zcPs.some(function (p) { return kongwang.indexOf(p.zhi) >= 0; });
      var zcMu2 = zcPs.some(function (p) { return p.zhi === MP_MU[E.GAN_WUXING[E.GAN.indexOf(zcGan)]]; });
      if (zcPs.length && zcXi && strong && (zcSitLu || (rooted([zc]) && scores[zc] >= 4.0)) && !zcDmg && !zcKong2 && !zcMu2) {
        wang.push('财星得位（正财' + (zcSitLu ? '坐禄' : '通根得气') + '、为喜用，落支无刑冲破害、不入墓不逢空，你身旺能担——妻星有气有位，妻子自身的能力与福气立得住，她把自己过好，也把这个家带旺）');
        wangSrc2.push(true);
      }
      if (shiN > 0 && godN(zc) > 0 && strong && scores['正印'] + scores['偏印'] < scores['食神'] + scores['伤官']) {
        wang.push('食伤生财（食伤透干通根生扶正财、身旺无印破格——舍得为妻子投入，能旺妻子的财运与事业，属养妻运强的格局）');
        wangSrc2.push(false);
      }
      if (['辰', '戌', '丑', '未'].indexOf(dayZhi) >= 0 && E.CANGGAN[dayZhi].some(function (cg) { return cg[0] === zcGan || cg[0] === dsGanOfGod(dm, '偏财'); }) && strong) {
        wang.push('日坐财库（日支' + dayZhi + '为财库、财星有气入库——妻子善于持家理财，能守住家底，越往后家底越厚）');
        wangSrc2.push(false);
      }
      var guiNames = [];
      var byCol2 = (s2.shensha || {}).by_col || {};
      stemColsOf([zc]).forEach(function (c) { guiNames = guiNames.concat(byCol2[c] || []); });
      if (guiNames.some(function (n) { return ['天乙贵人', '天德贵人', '月德贵人'].indexOf(n) >= 0; })) {
        wang.push('财星带贵（正财所坐之柱带天乙贵人或天月二德——妻子自身有福气，能带贵气入家，也旺子女与家庭口碑）');
        wangSrc2.push(false);
      }
      if (wang.length) {
        mpAdd(bSp,
          '旺妻定断：占上 ' + wang.length + ' 型——' + wang.map(function (w) { return w.split('（')[0]; }).join('；') + '。',
          '旺妻这一格给你钉死：占上了——' + wang.join('；') + '。旺的本质是互相滋养：你的盘让妻子这一位越过越好，她好，家就好。',
          '因为旺妻看配偶星的生扶与落点：正财落' + domPlaceTxt(placesOf([zc])) + '、账 ' + fmt1(scores[zc]) + ' 分，你定档' + band + '、身' + (strong ? '强能担' : '弱') + '——星、身、落点三面摆齐了，占上的型照这个单子下',
          '旺妻定断', 3, false, (wangSrc2.length && wangSrc2.every(function (x) { return x; })) ? MP_SRC2 : undefined);
      } else if (!strong && godN(zc) + godN('偏财') > 0) {
        mpAdd(bSp,
          '旺妻定断：身弱担不起，旺妻不成立。财账 ' + fmt1(scores['正财'] + scores['偏财']) + ' 分。',
          '旺妻这一格给你摆明：不成立——你定档' + band + '、身弱，财星再旺也是压你的担子：自身压力大，容易被伴侣这一头拖累，这不叫旺妻。先补身，身起来了，财星才从担子变成福气。',
          '因为旺妻先看身担不担得起：你定档' + band + '、身弱，财星账 ' + fmt1(scores['正财'] + scores['偏财']) + ' 分摆在那儿——身与财两面齐了，所以旺妻照「不成立」下',
          '旺妻定断·身弱不成立', 2);
      } else {
        mpAdd(bSp,
          '旺妻定断：四型逐型查过，无一型成格。',
          '旺妻这一格给你钉死：四型没占上——财星得位、食伤生财、日坐财库、财星带贵，逐型对过都不齐。你的盘旺妻不走这四型的明路，靠的是婚后两个人一起经营，盘只摆事实，不硬凑。',
          '因为旺妻四型逐型对：食伤现 ' + shiN + ' 处、正财落' + domPlaceTxt(placesOf([zc])) + '，日支' + dayZhi + (['辰', '戌', '丑', '未'].indexOf(dayZhi) >= 0 ? '是' : '不是') + '财库，财星所坐之柱贵人' + (guiNames.length ? '有' : '无') + '——四型的条件逐条对过都没占齐，所以旺妻下「四型未占」这一断',
          '旺妻定断·未占', 2);
      }
    } else {
      var zg = '正官';
      var zgGan = dsGanOfGod(dm, '正官');
      var zgPs = placesOf([zg]);
      var sitLu = zgPs.some(function (p) { return p.zhi === LU[dm]; });
      var sitDay = E.CANGGAN[dayZhi].some(function (cg) { return cg[0] === zgGan; });
      var deLing = dsBenqiShishen(dm, monthZhi) === zg || E.CANGGAN[monthZhi].some(function (cg) { return cg[0] === zgGan; });
      var zgDmg = zgPs.some(function (p) { return COLS.some(function (oc) { return oc !== p.where && dsBadBetween(p.zhi, zhis[oc]).length > 0; }); });
      var zgKong = zgPs.some(function (p) { return kongwang.indexOf(p.zhi) >= 0; });
      var zgMu = zgPs.some(function (p) { return p.zhi === MP_MU[E.GAN_WUXING[E.GAN.indexOf(zgGan)]]; });
      var zgXi = !!fv.xi[zg];
      var wfTypes = [];
      var yinScW = scores['正印'] + scores['偏印'];
      var sgScW = scores['伤官'];
      var caiScW = scores['正财'] + scores['偏财'];
      if (zgPs.length && (counts[zg].stem >= 1 || scores[zg] >= 3.0) && yinScW >= 3.0 && (counts['正印'].stem + counts['偏印'].stem >= 1 || yinScW >= 4.0) && sgScW < scores[zg]) {
        wfTypes.push(['官印相生', '正官有印星生扶，官印两旺又不相伤——夫星有靠山托着往上走，你以德行、学识与长辈靠山助他安身立业，夫荣妻贵，两边一起向上']);
      }
      if (zgPs.length && caiScW >= 4.0 && scores[zg] >= 3.0 && rooted([zg]) && sgScW < scores[zg]) {
        wfTypes.push(['财生官助夫', '财星生扶正官，官星有源有根——你以钱财与经营之力助夫成业，家里家外的账你帮他理顺，丈夫的事业有你一半的推力']);
      }
      if (zgPs.length && godN('偏官') === 0 && rooted([zg]) && (godN('伤官') === 0 || yinScW >= sgScW)) {
        wfTypes.push(['官星清纯', '正官一位清纯，七杀不来混杂，伤官不来克官——夫星专一、立得稳，你守得住这个家，丈夫在外安心成业，婚姻以稳助旺']);
      }
      if (zgPs.length && (sitLu || sitDay) && deLing && strong && !zgDmg && !zgKong && !zgMu) {
        mpAdd(bSp,
          '旺夫定断：官星得位坐禄（最正格）成立。正官落' + domPlaceTxt(zgPs) + '。',
          '旺夫这一格给你钉死：最正格占上了——正官' + zgGan + (sitLu ? '坐禄' : '坐日支') + '、得令得地，坐长生帝旺之地，无刑冲破害、不入墓、不逢空亡，你身旺又能担。婚姻中是标准贤内助，能安内助夫，丈夫无后顾之忧，属夫荣妻贵的格局。旺的本质是互相滋养：他往上走，你的运跟着一起向上。',
          '因为旺夫看官星的得位与身担：正官落' + domPlaceTxt(zgPs) + '、账 ' + fmt1(scores[zg]) + ' 分，' + (sitLu ? '坐禄' : '坐日支') + '、' + (deLing ? '月令得令' : '得地') + '，你定档' + band + '身旺能担，官星落支无穿刑绝、不落空亡、不入墓——星、宫、旺衰三面摆齐了，所以旺夫照「最正格」下',
          '旺夫定断·官星得位坐禄', 3);
        if (wfTypes.length) {
          mpAdd(bSp,
            '旺夫分型（口径补）：另占上 ' + wfTypes.length + ' 型——' + wfTypes.map(function (t) { return t[0]; }).join('；') + '。',
            '旺夫分型给你钉死：另占上了——' + wfTypes.map(function (t) { return t[0] + '：' + t[1]; }).join('；') + '。旺的本质是互相滋养，不是单方面旺：你的盘托得住丈夫这一位，他往上走，你的运跟着一起向上。',
            '因为旺夫分型按盲派与君臣命理的通行口径补：正官落' + domPlaceTxt(zgPs) + '、账 ' + fmt1(scores[zg]) + ' 分，财账 ' + fmt1(caiScW) + ' 分，印账 ' + fmt1(yinScW) + ' 分，伤官账 ' + fmt1(sgScW) + ' 分——星与生扶两面摆齐了，占上的型照这个单子下',
            '旺夫定断·分型（口径补）', 3, false, MP_SRC2);
        }
      } else if (zgPs.length) {
        var miss = [];
        if (!(sitLu || sitDay)) miss.push('官星不得位（不坐禄、不坐日支）');
        if (!deLing) miss.push('官星不得令');
        if (!strong) miss.push('身弱担不起');
        if (zgDmg) miss.push('官星落支带穿刑绝，旺性打折');
        if (zgKong) miss.push('官星落空亡，旺性打折');
        if (zgMu) miss.push('官星入墓，旺性打折');
        if (wfTypes.length) {
          mpAdd(bSp,
            '旺夫定断（口径补）：最正格差在' + miss.join('；') + '；分型占上 ' + wfTypes.length + ' 型——' + wfTypes.map(function (t) { return t[0]; }).join('；') + '。',
            '旺夫这一格给你钉死：官星得位坐禄的最正格没成（差在' + miss.join('；') + '），但旺夫不止一条路——分型占上了：' + wfTypes.map(function (t) { return t[0] + '：' + t[1]; }).join('；') + '。旺的本质是互相滋养，不是单方面旺：你的盘托得住丈夫这一位，他往上走，你的运跟着一起向上。',
            '因为旺夫分型按盲派与君臣命理的通行口径补：正官落' + domPlaceTxt(zgPs) + '、账 ' + fmt1(scores[zg]) + ' 分，财账 ' + fmt1(caiScW) + ' 分，印账 ' + fmt1(yinScW) + ' 分，伤官账 ' + fmt1(sgScW) + ' 分，你定档' + band + '——星与生扶两面摆齐了，所以旺夫照分型这个单子下；最正格的差项另在明处，不混口径',
            '旺夫定断·分型（口径补）', 3, false, MP_SRC2);
        } else {
          mpAdd(bSp,
            '旺夫定断：最正格未成，差在' + miss.join('；') + '。',
            '旺夫这一格给你摆明：最正格没成——差在' + miss.join('；') + '。配偶星受损则旺性打折，多为勉强支撑，算不上真正的旺夫。这一格不硬夸：你的婚姻靠的是两个人流通互补、共同向上，不靠一格定性。',
            '因为旺夫逐条件对：正官落' + domPlaceTxt(zgPs) + '、账 ' + fmt1(scores[zg]) + ' 分、归' + (zgXi ? '喜' : '忌') + '神，你定档' + band + '——得位、得令、身担、无损四面逐面对过，差的是' + miss.join('；') + '，所以旺夫照「未成最正格」下',
            '旺夫定断·未成', 2);
        }
      } else {
        mpAdd(bSp,
          '旺夫定断：正官不现，旺夫无星可依。',
          '旺夫这一格先记象：正官在你盘里不现——夫星没有落点，旺夫这一格没有星可依，只记象。婚姻的好坏看官杀那条线与婚姻宫，盘面在感情章里摆着。',
          '因为旺夫先看正官这颗星：你四柱 ' + quad + ' 里正官透藏全无，只有「不现」这一面，第二面印证没占齐，所以旺夫只记象、不下死断',
          '旺夫定断·无星', 1, true);
      }
    }
    out.spouse = bSp;

    // ---------- 9. 小人六型 ----------
    var bXr = mpBlock();
    var xrTypes = [];
    function mingAn(gods) {
      var ps = placesOf(gods);
      var st = ps.some(function (p) { return p.kind === '天干'; });
      var br = ps.some(function (p) { return p.kind === '藏干'; });
      if (st && br) return '透干藏支、明暗都有';
      if (st) return '透在天干——明着来，容易察觉';
      return '只藏地支——躲在暗处，伤害更隐蔽';
    }
    var bijieScore = scores['比肩'] + scores['劫财'];
    if ((fv.ji['比肩'] || fv.ji['劫财']) && (dsIsDuo(counts['比肩']) || dsIsDuo(counts['劫财']) || bijieScore >= 8.0)) {
      xrTypes.push(['争抢型（比劫旺而为忌）', '比劫对应同辈、同事、朋友、合作伙伴——为忌时从人脉帮手变成争抢资源、算计利益的小人，明抢功劳暗夺财，朋友反目最心凉', '同辈朋友', mingAn(['比肩', '劫财'])]);
    }
    var guanScore2 = scores['正官'] + scores['偏官'];
    var guanJi = !!fv.ji['正官'] || !!fv.ji['偏官'];
    var noHua = yinScore < Math.max(2.0, guanScore2 * 0.4) && (scores['食神'] + scores['伤官']) < Math.max(2.0, guanScore2 * 0.4);
    if (guanN > 0 && guanJi && noHua && !strong) {
      xrTypes.push(['压制型（官杀无制、身弱官杀重）', '官杀对应上级、长辈、权威、制度——为忌无制时，易遇明面上打压你的人，也容易被体制、规则所困，步步都有绊脚石', '上级制度', mingAn(['正官', '偏官'])]);
    }
    if (godN('伤官') > 0 && guanN > 0 && fv.ji['伤官'] && yinScore < scores['伤官']) {
      xrTypes.push(['惹是非型（伤官见官、无制）', '伤官主表达、想法、口才——为忌无制又见官时，说话直来直去不懂分寸，易被人抓住把柄，小人全是嘴边生', '言语招惹', mingAn(['伤官'])]);
    }
    if (godN('偏印') > 0 && godN('食神') > 0 && scores['偏印'] >= scores['食神'] && scores['偏印'] >= 3.0) {
      xrTypes.push(['暗害型（枭神夺食）', '偏印主人心机深、工于心计——夺食时对应笑面虎类小人：表面嘘寒问暖，实际阻你路和财，笑里藏刀夺成果', '心思深藏', mingAn(['偏印'])]);
    }
    var chuanJi = false;
    chuanHits.forEach(function (h) {
      [h[0], h[1]].forEach(function (c) { if (fv.ji[dsBenqiShishen(dm, zhis[c])]) chuanJi = true; });
    });
    if (chuanHits.length && chuanJi) {
      xrTypes.push(['熟人暗坑型（地支暗藏穿害）', '地支藏干、刑冲破害对应关系暗藏不稳——熟人、伴侣、合作方表面一套背后一套，表面和气心藏毒，暗地使坏把你伤', '熟人暗处', '藏在地支——暗处来，最难防']);
    }
    var yinPs = placesOf(['正印', '偏印']);
    var yinDmg = yinPs.some(function (p) { return COLS.some(function (oc) { return oc !== p.where && dsBadBetween(p.zhi, zhis[oc]).length > 0; }) || kongwang.indexOf(p.zhi) >= 0; });
    var yinHurtStrict = yinPs.some(function (p) { return COLS.some(function (oc) { return oc !== p.where && (dsChongPair(p.zhi, zhis[oc]) || mpIsChuan(p.zhi, zhis[oc])); }) || kongwang.indexOf(p.zhi) >= 0; });
    var caiBreakYin = godN('正财') + godN('偏财') > 0 && yinPs.length > 0 && caiScore > yinScore;
    if (yinPs.length && !strong && yinScore < 4.0 && (yinHurtStrict || (caiBreakYin && yinScore < 3.0))) {
      xrTypes.push(['趁机作乱型（印星受损、身弱无依）', '印星主靠山、贵人、保护——受损时贵人运差，遇事少人帮，小人趁机作乱，无帮扶身无靠，吃亏只能自己扛', '无靠山时趁虚而入', mingAn(['正印', '偏印'])]);
    }
    if (xrTypes.length) {
      mpAdd(bXr,
        '小人定断：占上 ' + xrTypes.length + ' 型——' + xrTypes.map(function (t) { return t[0]; }).join('；') + '。',
        '小人这一格给你钉死：占上 ' + xrTypes.length + ' 型。先分喜忌再定小人——这几位在你盘里是忌神、无制化，占上的型逐个摆明：' + xrTypes.map(function (t) { return t[0] + '：' + t[1] + '（这一路' + t[3] + '）'; }).join('；') + '。定位来源：' + xrTypes.map(function (t) { return t[0].split('（')[0] + '来自' + t[2]; }).join('、') + '。避坑总诀：官杀怕无制，比劫怕夺财，伤官怕惹是非，枭神怕夺食，地支怕刑冲破害，印星怕受损坏格——对着你占上的型防，就是精准避坑。',
        '因为小人看忌神的位置、力量与作用方式：你盘里比劫账 ' + fmt1(bijieScore) + ' 分、官杀账 ' + fmt1(guanScore2) + ' 分、伤官账 ' + fmt1(scores['伤官']) + ' 分、偏印账 ' + fmt1(scores['偏印']) + ' 分、印账 ' + fmt1(yinScore) + ' 分，相穿占 ' + chuanHits.length + ' 组——喜忌、力量、明暗三面摆齐了，占上的型照这个单子下',
        '小人定断', 3);
      if (caiBreakYin) {
        mpAdd(bXr,
          '分项·财星坏印：财账 ' + fmt1(caiScore) + ' 分压印账 ' + fmt1(yinScore) + ' 分。',
          '分项·财星坏印给你钉死：占上了——财星坏印，因财失义：容易因利益、合同、财务问题被小人算计。钱和字据这两样东西，在你这儿必须分开走：谈钱的时候，字据先行，口头承诺一律不算数。',
          '因为财星坏印看财印两账：财星账 ' + fmt1(caiScore) + ' 分、印星账 ' + fmt1(yinScore) + ' 分，财压着印，印的落支' + (yinDmg ? '带伤' : '无伤') + '——财与印两面齐了，所以财星坏印照「占上」下',
          '小人·财星坏印', 2);
      }
    } else {
      mpAdd(bXr,
        '小人定断：六型逐型查过，无一型成格。',
        '小人这一格给你钉死：一型没占上。比劫不为忌夺财、官杀有制有化、伤官不见官、枭神不夺食、地支穿害不带忌、印星不受损——六型逐型对过，你身边没有命里标好的小人。人际上的摩擦都是事对事，不是对人。这一格你放心。',
        '因为小人六型逐型对喜忌与制化：比劫账 ' + fmt1(bijieScore) + ' 分归' + (fv.ji['比肩'] ? '忌' : '喜') + '神，官杀账 ' + fmt1(guanScore2) + ' 分' + (!noHua ? '有制化' : '无制但身担得起') + '，伤官' + (guanN === 0 ? '不见官' : '见官有印收') + '，偏印' + ((godN('偏印') && godN('食神') && scores['偏印'] >= scores['食神']) ? '夺食但不成型' : '不夺') + '食神，地支相穿 ' + chuanHits.length + ' 组不带忌，印星落支无伤——六型的条件逐条对过都没占齐，所以小人下「全无」这一断',
        '小人定断·全无', 2);
    }
    out.xiaoren = bXr;

    // ---------- 10. 偏门财路（灰色倾向） ----------
    var bHs = mpBlock();
    var hs = [];
    var pgPs = placesOf(['偏官']);
    var pcPs = placesOf(['偏财']);
    var qsHua = godN('正印') + godN('偏印') > 0 || godN('食神') > 0;
    if (pgPs.length && pcPs.length && !qsHua) {
      var sameCol3 = pgPs.some(function (p1) { return pcPs.some(function (p2) { return p2.where === p1.where; }); });
      hs.push('七杀配偏财（' + (sameCol3 ? '同柱相生，干支一体' : '两星同现') + '——七杀无印化、无食制，又带偏财，财从险中来，求财的路子自带冒险与擦边的一面）');
    } else if (pgPs.length && pcPs.length && qsHua) {
      mpAdd(bHs,
        '分项·七杀配偏财有制：偏官、偏财同现，但有印化或食制。',
        '分项·七杀配偏财给你摆明：这一组不算偏门——七杀有印化、有食制，就是「偏官」，是正经生意的魄力与开拓力。胆量和手段在你这儿走的是正道，组合定性先看制化，这一组过关。',
        '因为七杀配偏财先看制化：偏官落' + domPlaceTxt(pgPs) + '、偏财落' + domPlaceTxt(pcPs) + '，印星现 ' + (godN('正印') + godN('偏印')) + ' 处、食神现 ' + godN('食神') + ' 处——制化这一面占上了，所以这一组照「有制、不入偏门」下',
        '偏门财路·七杀有制', 2);
    }
    if (godN('伤官') > 0 && godN('偏财') > 0 && scores['伤官'] >= guanScore2) {
      var darkPc = counts['偏财'].stem === 0;
      hs.push('伤官无制生偏财（伤官透干、官星约束不住，靠钻规则漏洞、打信息差、走擦边赚钱' + (darkPc ? '；偏财只藏支不透干，明暗两条线并行：明面合规、私下偏门' : '') + (godN('劫财') > 0 ? '；再叠上劫财同现——劫财主团伙争抢、伤官主无规矩，口诀「劫财伤官莫犯官，犯官必把牢狱见」，是偏门里官非风险最高的一组' : '') + '）');
    }
    if (scores['劫财'] >= 3.0 && (zhis.day === REN[dm] || zhis.month === REN[dm]) && pgPs.length && pcPs.length) {
      hs.push('劫财羊刃带杀财（劫财、羊刃主争抢与极端手段，带上七杀偏财，求财风格强势霸道，习惯争抢资源、截胡机会，容易涉足垄断渠道、强买强卖的一路）');
    }
    var caiStemN = counts['正财'].stem + counts['偏财'].stem;
    var caiBranchN = counts['正财'].branch + counts['偏财'].branch;
    if (caiStemN === 0 && caiBranchN >= 2 && caiScore >= 3.0) {
      var kuOpen = placesOf(['正财', '偏财']).some(function (p) { return ['辰', '戌', '丑', '未'].indexOf(p.zhi) >= 0 && COLS.some(function (oc) { return oc !== p.where && dsChongPair(zhis[oc], p.zhi); }); });
      hs.push('财星全藏不透（明财为正、暗财为偏：财只在地支藏干里成势，天干一点不透，收入不公开、来源不便明说，是闷声发大财的一路' + (kuOpen ? '；财库又逢冲开，财仍不透，是暗中暴富的格局，钱财多走代持、隐匿的方式沉淀' : '') + '）');
    }
    if (godN('正官') > 0 && godN('偏官') > 0 && (godN('正官') + godN('偏官') >= 3 || dsIsDuo(counts['正官']) || dsIsDuo(counts['偏官'])) && caiScore > 0 && yinPs.length && (yinHurtStrict || caiScore > yinScore * 1.5 + 2.0)) {
      hs.push('官杀混杂财坏印（正官七杀同现，规则边界不清，财星又生杀、坏印——习惯用钱打通关系、摆平监管，为赚钱容易放弃原则与口碑）');
    }
    if (hs.length >= 2) {
      mpAdd(bHs,
        '偏门财路定断：占上 ' + hs.length + ' 组——' + hs.map(function (x) { return x.split('（')[0]; }).join('；') + '。',
        '偏门财路给你钉死：占上 ' + hs.length + ' 组——' + hs.join('；') + '。组合定性、单象不验：两组以上叠加，这一格才成立。把话说清：盘断的是求财路子的倾向——你的钱容易从险中、暗处、规则边缘来；这类财来得猛、去得快，多带官非刑克。路子往正道上收：合同走明账、关系不走钱、擦边的钱不伸手，倾向就只是倾向，成不了事。',
        '因为偏门财路看组合：偏财账 ' + fmt1(scores['偏财']) + ' 分、偏官账 ' + fmt1(scores['偏官']) + ' 分、伤官账 ' + fmt1(scores['伤官']) + ' 分、劫财账 ' + fmt1(scores['劫财']) + ' 分、印账 ' + fmt1(yinScore) + ' 分——五组组合逐组对过，占上 ' + hs.length + ' 组，两组以上的门槛过了，所以偏门财路照这个单子下',
        '偏门财路定断', 3);
    } else if (hs.length === 1) {
      mpAdd(bHs,
        '偏门财路：只占一组——' + hs[0].split('（')[0] + '。',
        '偏门财路先记象：只占一组（' + hs[0] + '）。组合定性、单象不验——一组只算象，定不了性：单一一个偏财只是偏门生意，单一一个伤官只是思维活跃。你的财路总体走明路，这一组当提醒看：这一路的钱来的时候，多问一句来路。',
        '因为偏门财路要两组以上才定性：五组逐组对过，只占上' + hs[0].split('（')[0] + '这一组——组合这一面没占齐，所以只记象、不下死断',
        '偏门财路·单组记象', 1, true);
    } else {
      mpAdd(bHs,
        '偏门财路：五组组合逐组查过，无一组占上。',
        '偏门财路给你钉死：一组没占上。七杀配偏财、伤官生偏财、劫财羊刃带杀财、财星全藏不透、官杀混杂财坏印——五组逐组对过，你的财走的是明路：财透干有根、官星有制、印星不坏。钱来得正大光明，这一格干净。',
        '因为偏门财路逐组对组合：偏财透 ' + counts['偏财'].stem + ' 藏 ' + counts['偏财'].branch + '、偏官现 ' + godN('偏官') + ' 处、伤官账 ' + fmt1(scores['伤官']) + ' 分、劫财现 ' + godN('劫财') + ' 处、官杀' + ((godN('正官') && godN('偏官')) ? '混杂但印不坏' : '不混杂') + '、印星' + (yinDmg ? '受损但无组合' : '不受损') + '——五组的组合条件逐条对过都没占齐，所以偏门财路下「全无」这一断',
        '偏门财路·全无', 2);
    }
    out.huise = bHs;

    // ---------- 11. 恋爱脑 ----------
    var bLn = mpBlock();
    var lnTypes = [];
    if (!strong && guanScore2 >= 8.0 && yinScore < 2.0 && (scores['食神'] + scores['伤官']) < guanScore2) {
      lnTypes.push(['委屈讨好型（身弱官杀旺、无印化杀）', '官杀代表感情与压力，你身弱扛不住，又没有印这道理智防火墙——特别渴望被爱，对方稍微示好就沦陷，习惯妥协忍让，容易被强势的人拿捏，哪怕现实条件很差，也愿意为感情牺牲事业、钱财，是吸渣体质']);
    }
    if (caiScore >= 8.0 && guanScore2 >= 5.0 && !strong && yinScore < 3.0) {
      lnTypes.push(['倒贴型（财旺生官杀、身弱印弱）', '财去生官杀，就是心甘情愿为对方花钱、花时间、掏心掏肺——爱一个人就忍不住倒贴，物质情绪全部输出，害怕单身、空窗期就焦虑，把「我对他好」等同于「他会爱我」，付出得不到回报也很难抽身']);
    }
    if (HE_PAIR[dm] === mainGan && counts[mainGod].stem >= 1 && yinScore < 3.0) {
      lnTypes.push(['黏人讨好型（日主合官、合而不化）', '你日主' + dm + '与' + mainGan + '紧贴相合、合而不化，印星又弱——天生自带依附属性，一谈恋爱重心全部转移到对方身上：很黏人，习惯迁就，不懂拒绝，容易自我牺牲，关系再糟也很难干脆断干净，反复拉扯']);
    }
    if ((scores['食神'] + scores['伤官']) >= 8.0 && yinScore < 3.0) {
      lnTypes.push(['幻想脑补型（食伤旺、印弱）', '食伤代表情绪、幻想、浪漫，印代表现实理智——印弱管不住食伤时，容易脑补爱情，把对方理想化，放大优点忽略缺点，被甜言蜜语打动，不太看重现实条件，清醒时很通透、一旦心动就降智']);
    }
    var aux = [];
    if (godN('正官') > 0 && godN('偏官') > 0 && !strong) aux.push('官杀混杂、身弱无制（分不清好男人烂桃花，容易陷入三角关系、摇摆纠结）');
    var heDayN = COLS.filter(function (c) { return c !== 'day' && dsLiuhePair(zhis[c], dayZhi); }).length;
    if (heDayN >= 2) aux.push('夫妻宫多合（日支被合来合去，感情执念重，分手很难放下，容易反复纠缠旧人）');
    if (nZheng >= 3) aux.push('桃花遍地（子午卯酉见 ' + nZheng + ' 支，异性缘旺，容易动心，边界感弱，暧昧多）');
    if (lnTypes.length) {
      mpAdd(bLn,
        '恋爱脑定断：占上 ' + lnTypes.length + ' 型——' + lnTypes.map(function (t) { return t[0]; }).join('；') + '。辅助信号：' + (aux.length ? aux.join('；') : '无') + '。',
        '恋爱脑这一格给你钉死：占上了——' + lnTypes.map(function (t) { return t[0] + '：' + t[1]; }).join('；') + '。恋爱脑的本质是自我力量不足、感情星力量过大、缺少印星理性制衡：印星就是你的自我保护系统，印一弱，就容易在感情里丢了自己。' + (aux.length ? '加重信号也占上了：' + aux.join('；') + '。' : '') + '把话说到底：这只是盘里的倾向，后天修心性就能改——印弱的人，谈感情先立规矩：钱不倒贴、人不将就、事先想好底线，比什么都管用。',
        '因为恋爱脑看三面：你定档' + band + '、身' + (strong ? '强' : '弱') + '，感情星（' + mainGod + '）账 ' + fmt1(scores[mainGod] + scores[sideGod]) + ' 分，印星账 ' + fmt1(yinScore) + ' 分——自我、感情星、印星三面摆齐了，占上的型照这个单子下',
        '恋爱脑定断', 3);
    } else {
      var guard = [];
      if (guanScore2 >= 5.0 && yinScore >= 3.0) guard.push('官杀虽旺，印星化杀有力——杀印相生就清醒，懂得筛选人');
      if ((scores['食神'] + scores['伤官']) >= 5.0 && yinScore >= 4.0) guard.push('食伤虽旺，印星管得住——伤官配印，既能浪漫，又看得清现实');
      mpAdd(bLn,
        '恋爱脑定断：四型逐型查过，无一型成格。' + guard.join('；'),
        '恋爱脑这一格给你钉死：不占。四型逐型对过——身弱官杀旺无印、财旺生官杀印弱、日主合官合而不化、食伤旺印弱，一型没占上。' + (guard.length ? '护栏还占上了：' + guard.join('；') + '。' : '') + '你在感情里是清醒的那一类：心动归心动，底线不丢人。',
        '因为恋爱脑四型逐型对三面：你定档' + band + '、身' + (strong ? '强' : '弱') + '，感情星账 ' + fmt1(scores[mainGod] + scores[sideGod]) + ' 分，印星账 ' + fmt1(yinScore) + ' 分，官杀账 ' + fmt1(guanScore2) + ' 分，财账 ' + fmt1(caiScore) + ' 分，食伤账 ' + fmt1(scores['食神'] + scores['伤官']) + ' 分——四型的条件逐条对过都没占齐，自我、感情星、印星三面齐了，所以恋爱脑下「不占」这一断',
        '恋爱脑定断·不占', 2);
    }
    out.lianai = bLn;

    out.summary = {
      chuan_hits: chuanHits.length,
      anhe_hits: anheHits.length,
      taohua4_n: nZheng,
      rumu_found: rumuFound.map(function (x) { return x[0]; }),
      xiaoren_n: xrTypes.length,
      huise_n: hs.length,
      lianai_n: lnTypes.length
    };
    return out;
  }

  function runDomains(pan, ds, s2) {
    return {
      career_extra: domCareerExtra(pan, ds, s2),
      taohua: domTaohua(pan, ds),
      children_extra: domChildrenExtra(pan, s2),
      health_extra: domHealthExtra(pan, s2),
      family: domFamily(pan, ds, s2),
      liuqin: domLiuqin(pan, ds),
      liuqin_nc: domLiuqin(pan, ds, true),
      mangpai: domainMangpai(pan, ds, s2)
    };
  }


  return {
    shishen: shishen, partyOf: partyOf, annotateColumns: annotateColumns,
    WEIGHTS_V1: WEIGHTS_V1, WEIGHTS_V2: WEIGHTS_V2, bandOf: bandOf,
    scoreWangshai: scoreWangshai, step1Wangshai: step1Wangshai,
    step2DayGanIntent: step2DayGanIntent, runSteps: runSteps, HE_PAIR: HE_PAIR,
    runDuanshi: runDuanshi, runHepan: runHepan, favorDuanshi: dsFavor, fmt1: fmt1,
    runDomains: runDomains,
    runWenda: runWenda, runWendaAll: runWendaAll, QUESTIONS_WENDA: WD_QUESTIONS
  };
});
