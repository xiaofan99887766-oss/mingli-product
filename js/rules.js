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
  var COLS = ['year', 'month', 'day', 'hour'];
  var POS_CN = { year: '年柱', month: '月柱', day: '日柱', hour: '时柱' };
  var TEN_GODS = ['比肩', '劫财', '食神', '伤官', '偏财', '正财', '偏印', '正印', '偏官', '正官'];
  var ZHI_WUXING = ['水', '土', '木', '木', '土', '火', '火', '土', '金', '金', '土', '水']; // 按 ZHI 序
  var HE_PAIR_DS = HE_PAIR;

  function fmt1(x) { // 与 Python "%.1f" 对齐（半偶舍入）
    var n = E._pyRound(x * 10);
    return (n / 10).toFixed(1);
  }
  function dsSet(arr) { var o = {}; arr.forEach(function (x) { o[x] = 1; }); return o; }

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
  function dsZhiHasGan(zhi, gan) { return E.CANGGAN[zhi].some(function (cg) { return cg[0] === gan; }); }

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
    var verdict = fv.ws.verdict;
    var face = fv.strong ? '太旺' : (verdict === '身弱' ? '太弱' : '适中');
    var meta = [
      { module: '日主定性', rule: '十天干日主详解', source: '第41–49张（辛金据内部资料补遗）', basis: '日主' + dm + '：' + info['称号'] },
      { module: '日主定性', rule: '五行性人', source: '第34–38张', basis: wx + '性人取「' + face + '」面（旺衰判定' + verdict + '）' }
    ];
    var tech = [
      '日主定性：' + dm + '日主为「' + info['称号'] + '」——' + info['核心'] + '。',
      wx + '性人总纲：' + xr['纲'] + '；本盘取「' + face + '」一面：' + xr[face] + '。'
    ];
    var plain = [
      '先说你这个人。' + dm + wx + '日主，课上叫「' + info['称号'] + '」。' + info['核心'] + '。',
      '长处摆明：' + info['优势'] + '。',
      '短板也摆明：' + info['劣势'] + '。',
      wx + '性人的底色再补一刀：你这盘取「' + face + '」那一面——' + xr[face] + '。'
    ];
    return { tech: tech, plain: plain, meta: meta, '称号': info['称号'], '核心': info['核心'], '优势': info['优势'], '劣势': info['劣势'] };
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
  function moduleXingge(pillars) {
    var fv = dsFavor(pillars), scores = fv.scores;
    var ranked = TEN_GODS.slice().sort(function (a, b) { return scores[b] - scores[a]; });
    var top = ranked.filter(function (g) { return scores[g] > 0; }).slice(0, 2);
    var tech = [], plain = [], meta = [], mainLines = [];
    tech.push('十神力量排序（旺衰账汇总）：' +
      ranked.filter(function (g) { return scores[g] > 0; })
        .map(function (g) { return g + ' ' + fmt1(scores[g]) + ' 分'; }).join('、') + '。');
    top.forEach(function (g) {
      var src, txt;
      if (LEIXIANG[g]) { src = '第88–90张'; txt = LEIXIANG[g]; }
      else { src = '第121张'; txt = GONGJU[g]; }
      tech.push('主性格取向·' + g + '：' + txt + '。');
      mainLines.push(g + '当道——' + txt);
      meta.push({ module: '性格断事', rule: '十神类象/工具功能·' + g, source: src,
                  basis: g + '旺衰账 ' + fmt1(scores[g]) + ' 分，居前' });
    });
    if (mainLines.length) plain.push('性格的主调钉死：' + mainLines.join('；') + '。');
    plain.push('短板先认下来：' + RIZHU[pillars.day.charAt(0)]['劣势'] + '。');
    meta.push({ module: '性格断事', rule: '日主详解劣势面', source: '第41–49张',
                basis: '日主' + pillars.day.charAt(0) + '劣势原文' });
    return { tech: tech, plain: plain, meta: meta, top_gods: top };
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
  var CHONG_ZHI = [['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']];
  var CHONG_GAN = [['甲', '庚'], ['乙', '辛'], ['丙', '壬'], ['丁', '癸']];
  var HE_GAN = [['甲', '己'], ['乙', '庚'], ['丙', '辛'], ['丁', '壬'], ['戊', '癸']];
  var LIUHE_ZHI = [['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']];
  var SANHE_ZHI = [['申', '子', '辰'], ['寅', '午', '戌'], ['巳', '酉', '丑'], ['亥', '卯', '未']];
  var ANHE_ZHI = [['寅', '丑'], ['亥', '午'], ['卯', '申']];
  function moduleZhiduan(pillars) {
    var counts = dsGodCounts(pillars);
    var tech = [], plain = [], meta = [], hits = [];
    ZHIDUAN.forEach(function (zd) {
      var c = counts[zd[0]];
      if (dsIsDuo(c)) hits.push([zd[0], zd[1], zd[2], c]);
    });
    var pos = dsPositions(pillars);
    var maS = pos.filter(function (p) { return p.kind === '天干' && YIMA_GAN[p.gan]; }).length;
    var zhisAll = COLS.map(function (c) { return pillars[c].charAt(1); });
    var maB = zhisAll.filter(function (z) { return YIMA_ZHI[z]; }).length;
    if ((maS >= 2 && maB >= 1) || (maS >= 1 && maB >= 2) || maB >= 3) {
      hits.push(['驿马', '马多奔波',
        '驿马多之人一生奔波、劳碌、动快、好动、闲不住，喜欢到处跑，不怎么在家，也代表性子急，想干就干，比较冲动好动',
        { stem: maS, branch: maB, places: [] }]);
    }
    var stems = COLS.map(function (c) { return pillars[c].charAt(0); });
    var heGroups = 0;
    HE_GAN.forEach(function (pr) { if (stems.indexOf(pr[0]) >= 0 && stems.indexOf(pr[1]) >= 0) heGroups += 1; });
    LIUHE_ZHI.concat(ANHE_ZHI).forEach(function (pr) {
      if (zhisAll.indexOf(pr[0]) >= 0 && zhisAll.indexOf(pr[1]) >= 0) heGroups += 1;
    });
    SANHE_ZHI.forEach(function (grp) {
      if (grp.every(function (z) { return zhisAll.indexOf(z) >= 0; })) heGroups += 1;
    });
    if (heGroups >= 2) {
      hits.push(['合局', '合多热情',
        '合多之人内心热情，愿意帮助人，也代表呼朋结友，人际关系好、喜欢认识你的人多',
        { stem: 0, branch: heGroups, places: [] }]);
    }
    var chongGroups = 0;
    CHONG_ZHI.forEach(function (pr) { if (zhisAll.indexOf(pr[0]) >= 0 && zhisAll.indexOf(pr[1]) >= 0) chongGroups += 1; });
    CHONG_GAN.forEach(function (pr) { if (stems.indexOf(pr[0]) >= 0 && stems.indexOf(pr[1]) >= 0) chongGroups += 1; });
    if (chongGroups >= 2) {
      hits.push(['冲局', '冲多不安',
        '冲多之人一生颠沛流离不安，背井离乡甚至迁居离祖，也代表容易有突发性的事件',
        { stem: 0, branch: chongGroups, places: [] }]);
    }
    if (!hits.length) {
      tech.push('直断门十二条逐条检测：没有一条过「多」的门槛，本盘不挂直断。');
      plain.push('直断门十二条一条条数过：一条都没过线。这一门你不占。');
      meta.push({ module: '直断门', rule: '十二条全检', source: '第52、53张', basis: '无一命中「多」门槛' });
      return { tech: tech, plain: plain, meta: meta, hits: [] };
    }
    tech.push('直断门检测：命中 ' + hits.length + ' 条。');
    hits.forEach(function (h) {
      var basis;
      if (h[0] === '驿马') basis = '驿马干透 ' + h[3].stem + '、地支驿马位 ' + h[3].branch;
      else if (h[0] === '合局' || h[0] === '冲局') basis = '关系成组 ' + h[3].branch + ' 组';
      else basis = h[0] + '天干透 ' + h[3].stem + ' 个、地支藏 ' + h[3].branch + ' 个';
      tech.push('- ' + h[1] + '（' + basis + '）：' + h[2] + '。');
      plain.push('「' + h[1] + '」这一条你占上了。数得清清楚楚：' + basis + '，过了课上「多」的门槛。' + h[2] + '。');
      meta.push({ module: '直断门', rule: h[1], source: '第52、53张', basis: basis });
    });
    return { tech: tech, plain: plain, meta: meta, hits: hits.map(function (h) { return h[1]; }) };
  }

  var LU = { '甲': '寅', '乙': '卯', '丙': '巳', '丁': '午', '戊': '巳', '己': '午', '庚': '申', '辛': '酉', '壬': '亥', '癸': '子' };
  var REN = { '甲': '卯', '乙': '寅', '丙': '午', '丁': '巳', '戊': '午', '己': '巳', '庚': '酉', '辛': '申', '壬': '子', '癸': '亥' };
  var TIER = { year: '亿起步', month: '千万到亿', day: '百万到千万', hour: '几十万到百万' };
  var TIER_ORDER = ['year', 'month', 'day', 'hour'];
  function dsHePairsZhi(a, b) {
    var found = false;
    LIUHE_ZHI.concat(ANHE_ZHI).forEach(function (pr) {
      if ((pr[0] === a && pr[1] === b) || (pr[0] === b && pr[1] === a)) found = true;
    });
    SANHE_ZHI.forEach(function (grp) { if (grp.indexOf(a) >= 0 && grp.indexOf(b) >= 0) found = true; });
    return found;
  }
  function moduleWealth(pillars) {
    var dm = pillars.day.charAt(0);
    var fv = dsFavor(pillars), counts = dsGodCounts(pillars), scores = fv.scores;
    var tech = [], plain = [], meta = [];
    var zc = counts['正财'], pc = counts['偏财'];
    var zcN = zc.stem + zc.branch, pcN = pc.stem + pc.branch;
    var forms = [];
    if (zcN) forms.push('正财');
    if (pcN) forms.push('偏财');
    if (!forms.length) {
      tech.push('财星形态：原局正财、偏财都不现，财星无根无透，看财先看大运补不补财。');
      plain.push('先说财的路子：你原局里正财偏财都不露头。财这一块，原局是空的，全看大运往里送不送财。');
      meta.push({ module: '看财', rule: '财星形态', source: '第114张', basis: '正偏财计数均为 0' });
    } else {
      var dom = scores['正财'] >= scores['偏财'] ? '正财' : '偏财';
      if (zcN && pcN) {
        tech.push('财星形态：正财（透 ' + zc.stem + ' 藏 ' + zc.branch + '）、偏财（透 ' + pc.stem + ' 藏 ' + pc.branch + '）两现，以' + dom + '分量重。正偏财都现，一般层次不高。');
        plain.push('先说财的路子：正财偏财你都占上了，以' + dom + '为主。课上还有一句话：正偏财都现的人，一般层次不高——两边都想要，两边都抓不实。');
      } else if (dom === '正财') {
        tech.push('财星形态：正财当道（透 ' + zc.stem + ' 藏 ' + zc.branch + '）。正财为劳动型、稳定型、固定型、常规型、持续型收入，量小；开工厂的老板、上班族、开店的小老板居多。');
        plain.push('先说财的路子：你走正财的路。劳动型、稳定型、常规型的收入，一分一分挣，量不大，胜在稳。这条路不适合赌博、股票、期货那类高风险的事。');
      } else {
        tech.push('财星形态：偏财当道（透 ' + pc.stem + ' 藏 ' + pc.branch + '）。偏财为爆炸型、短暂型、偏门型、突发性、不稳定型收入，量大；财星起伏大，花钱大手大脚。');
        plain.push('先说财的路子：你走偏财的路。爆炸型、突发型的收入，来得猛，量也大。短板钉死：起伏大、花钱大手大脚、容易负债，理财这一课你躲不过去。');
      }
      meta.push({ module: '看财', rule: '财星形态', source: '第114张',
                  basis: '正财透' + zc.stem + '藏' + zc.branch + '、偏财透' + pc.stem + '藏' + pc.branch +
                         '，得分正财' + fmt1(scores['正财']) + '/偏财' + fmt1(scores['偏财']) });
    }
    var caiN = zcN + pcN, caseName = null, casePlain = null;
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
    if (caseName) {
      tech.push('财富三情况：命中「' + caseName + '」（身' + (fv.strong ? '强' : '弱') + '，财星共现 ' + caiN + ' 处）。');
      plain.push(casePlain);
      meta.push({ module: '看财', rule: '三情况·' + caseName, source: '第114张',
                  basis: '旺衰' + (fv.strong ? '强向' : '弱向') + '，财星计数 ' + caiN });
    } else {
      tech.push('财富三情况：身' + (fv.strong ? '强' : '弱') + '、财星共现 ' + caiN + ' 处，三种典型情况都不完全对上，按财根与得道往下看。');
      plain.push('三种典型情况你都不完全对上：不是担不动的大财局，也不是身财两停的富格。往下看根和得道，那才是你的实数。');
      meta.push({ module: '看财', rule: '三情况未命中', source: '第114张',
                  basis: '旺衰' + (fv.strong ? '强向' : '弱向') + '，财星计数 ' + caiN });
    }
    var starGods = ['正财', '偏财', '正官', '偏官'];
    var starGan = {};
    starGods.forEach(function (g) { starGan[g] = dsGanOfGod(dm, g); });
    var rootHits = [];
    COLS.forEach(function (col) {
      var z = pillars[col].charAt(1);
      starGods.forEach(function (g) { if (dsZhiHasGan(z, starGan[g])) rootHits.push([col, g]); });
    });
    var topTier = null;
    TIER_ORDER.forEach(function (col) {
      if (topTier) return;
      var gs = rootHits.filter(function (rh) { return rh[0] === col; }).map(function (rh) { return rh[1]; });
      if (gs.length) topTier = [col, gs];
    });
    var caiIsJi = !!fv.ji['正财'];
    if (topTier) {
      var tcol = topTier[0], tgs = topTier[1];
      tech.push('财官根定量级：最高一档的根落在' + POS_CN[tcol] + '（' + pillars[tcol] + '），对应星为' + tgs.join('、') + '，课上定档「' + TIER[tcol] + '」。');
      if (caiIsJi) {
        plain.push('量级档先摆出来：财官的根落在' + POS_CN[tcol] + '，课上定档是「' + TIER[tcol] + '」这一档。但这一档你拿不到。财官在你盘里是忌神，课上定版钉死：财官为忌，不管根落在哪里，都是负债没钱。根越粗，压得越重。');
      } else {
        plain.push('量级档钉死：财官的根落在' + POS_CN[tcol] + '。课上定档——' + TIER[tcol] + '。这一档就是你财官量级的实数，照这个档去对自己的盘子。');
      }
      meta.push({ module: '看财', rule: '财官根定量级', source: '第112、114张',
                  basis: '根落点 ' + JSON.stringify(rootHits) + '，星 ' + tgs.join('、') + '；财官喜忌：' + (caiIsJi ? '忌' : '喜') });
    } else {
      tech.push('财官根定量级：正偏财、正偏官四星在四支藏干中均无根，量级无根可定。');
      plain.push('量级这一块给你说实话：财官四个星在你四个地支里一个根都没有。无根的财，就是浮财——来得快，走得也快。');
      meta.push({ module: '看财', rule: '财官根定量级', source: '第112、114张', basis: '四星均无藏干根' });
    }
    var dedao = [];
    var partner = HE_PAIR_DS[dm], partnerSs = shishen(dm, partner);
    var stemsWoDay = ['year', 'month', 'hour'].map(function (c) { return pillars[c].charAt(0); });
    if ((partnerSs === '正财' || partnerSs === '偏财') && stemsWoDay.indexOf(partner) >= 0) dedao.push('日干');
    var caiGans = [starGan['正财'], starGan['偏财']];
    var caiZhis = COLS.map(function (c) { return pillars[c].charAt(1); })
      .filter(function (z) { return caiGans.some(function (g) { return dsZhiHasGan(z, g); }); });
    var dayZhi = pillars.day.charAt(1);
    if (caiGans.some(function (g) { return dsZhiHasGan(dayZhi, g); }) ||
        caiZhis.some(function (z) { return z !== dayZhi && dsHePairsZhi(dayZhi, z); })) dedao.push('坐下');
    var luRen = [LU[dm], REN[dm]];
    if (luRen.some(function (z) { return caiGans.some(function (g) { return dsZhiHasGan(z, g); }); }) ||
        luRen.some(function (z) { return caiZhis.some(function (cz) { return cz !== z && dsHePairsZhi(z, cz); }); })) dedao.push('禄刃');
    tech.push('三得道（禄刃、日干、坐下）：占 ' + dedao.length + ' 条' + (dedao.length ? '——' + dedao.join('、') : '，一条未占') + '。');
    if (dedao.length === 0) plain.push('财要算你的，得被你得到。课上三条道——日干合到、坐下得到、禄刃得到——你一条都没占上。结论钉死：盘里的财摆在那儿，不是你的。');
    else if (dedao.length === 1) plain.push('财要算你的，得被你得到。三条道你只占上「' + dedao[0] + '」一条。抓到一条，抓得不全——钱到手还要防漏。');
    else if (dedao.length === 2) plain.push('财要算你的，得被你得到。三条道你占上 2 条（' + dedao.join('、') + '）。得道这一关，你占了大半。');
    else plain.push('财要算你的，得被你得到。三条道——日干、坐下、禄刃——你全占上了。得道这一关，满格。');
    meta.push({ module: '看财', rule: '三得道', source: '第113、114、124张', basis: '占 ' + (dedao.length ? dedao.join('、') : '无') });
    var summary = { 'case': caseName, tier: topTier ? TIER[topTier[0]] : null,
                    tier_col: topTier ? topTier[0] : null, cai_is_ji: caiIsJi, dedao: dedao,
                    form: forms.length === 1 ? forms[0] : (forms.length ? '正偏财两现' : '无财星') };
    return { tech: tech, plain: plain, meta: meta, summary: summary };
  }
  function dayunWealthMarks(pillars, dayunSteps) {
    var dm = pillars.day.charAt(0);
    var fv = dsFavor(pillars);
    return dayunSteps.map(function (s) {
      var g = s.pillar.charAt(0), z = s.pillar.charAt(1);
      var ssG = shishen(dm, g), ssZ = dsBenqiShishen(dm, z);
      var tags = [];
      if (fv.strong) {
        if (ssG === '正财' || ssG === '偏财' || ssZ === '正财' || ssZ === '偏财') tags.push('财运高点');
        if (ssG === '比肩' || ssG === '劫财' || ssZ === '比肩' || ssZ === '劫财') tags.push('防比劫分财');
      } else {
        if (ssG === '正财' || ssG === '偏财' || ssZ === '正财' || ssZ === '偏财') tags.push('财来压身');
        if (['正印', '偏印', '比肩', '劫财'].indexOf(ssG) >= 0 || ['正印', '偏印', '比肩', '劫财'].indexOf(ssZ) >= 0) tags.push('补身蓄力');
      }
      return { pillar: s.pillar, start_year: s.start_year, stem_god: ssG, branch_god: ssZ, tags: tags };
    });
  }

  function moduleCareer(pillars, gender) {
    var dm = pillars.day.charAt(0);
    var fv = dsFavor(pillars), counts = dsGodCounts(pillars), scores = fv.scores;
    function has(god) { var c = counts[god]; return c.stem + c.branch > 0; }
    var zhis = COLS.map(function (c) { return pillars[c].charAt(1); });
    var wxPresent = {};
    COLS.forEach(function (c) {
      wxPresent[E.GAN_WUXING[E.GAN.indexOf(pillars[c].charAt(0))]] = 1;
      wxPresent[ZHI_WUXING[E.ZHI.indexOf(pillars[c].charAt(1))]] = 1;
    });
    var hits = [], avoid = [], meta = [];
    if (has('食神') || has('伤官')) {
      if (has('正财') || has('偏财')) {
        if (fv.strong) hits.push(['靠技术、才华做生意当老板', '食伤生财且身强，食伤所生的财被自己控制——课上断语：做生意、当老板、做业务的，命带食伤之人一般不会干体力活', '第105、121张']);
        else hits.push(['靠技术、才华吃饭，先在平台里攒本事', '食伤生财但身弱，财控不住——课上断语：食伤所生的财被别人控制则是打工的', '第105、121张']);
        meta.push({ module: '行业', rule: '食伤生财', source: '第105、121张', basis: '食伤与财星同现，身' + (fv.strong ? '强' : '弱') });
      }
    }
    if (has('伤官') && (has('正印') || has('偏印'))) {
      hits.push(['靠才华立身的专业路线', '伤官配印主才华', '第91张']);
      meta.push({ module: '行业', rule: '伤官配印', source: '第91张', basis: '伤官与印星同现' });
    }
    if ((has('正官') || has('偏官')) && (has('正印') || has('偏印'))) {
      hits.push(['公门、体制、单位路线', '官印相生主公门', '第91张']);
      meta.push({ module: '行业', rule: '官印相生', source: '第91张', basis: '官杀与印星同现' });
    }
    if ((has('食神') || has('伤官')) && (has('正官') || has('偏官'))) {
      if (scores['食神'] + scores['伤官'] > scores['正官'] + scores['偏官']) {
        hits.push(['技术管理路线', '食伤制官主技术管理（食伤力量大于官杀）', '第91、105、121张']);
        meta.push({ module: '行业', rule: '食伤制官', source: '第91、105、121张',
                    basis: '食伤账 ' + fmt1(scores['食神'] + scores['伤官']) + ' > 官杀账 ' + fmt1(scores['正官'] + scores['偏官']) });
      }
    }
    if ((has('正财') || has('偏财')) && (has('正官') || has('偏官'))) {
      hits.push(['走仕途或管理岗，财生官往上走', '财生官主当官', '第91张']);
      meta.push({ module: '行业', rule: '财生官', source: '第91张', basis: '财星与官星同现' });
    }
    if ((has('正官') || has('偏官')) && (has('比肩') || has('劫财'))) {
      hits.push(['带队伍的管理岗', '官制比劫主管理', '第91张']);
      meta.push({ module: '行业', rule: '官制比劫', source: '第91张', basis: '官杀与比劫同现' });
    }
    if (zhis.some(function (z) { return YIMA_ZHI[z]; })) {
      hits.push(['贸易、流通、跑动型行当', '盘带驿马——课上速断：无驿马不跳舞不贸易', '第91张']);
      meta.push({ module: '行业', rule: '驿马主贸易', source: '第91张',
                  basis: '地支见驿马位 ' + JSON.stringify(zhis.filter(function (z) { return YIMA_ZHI[z]; })) });
    }
    if (has('偏印')) {
      hits.push(['玄学、偏门技术、专门之学', '盘带偏印——课上速断：无偏印不玄学', '第91张']);
      meta.push({ module: '行业', rule: '偏印主玄学', source: '第91张', basis: '偏印现' });
    }
    if (zhis.indexOf(REN[dm]) >= 0) {
      hits.push(['军警、执法、外科、竞技一类带刃的行当', '盘带羊刃且刃要制服才用正——课上列明：军人、警察、执法人员、外科大夫、运动员', '第91、126张']);
      meta.push({ module: '行业', rule: '羊刃主武职', source: '第91、126张', basis: '刃支 ' + REN[dm] + ' 现于盘中' });
    }
    if (has('伤官')) {
      hits.push(['业务、销售、靠嘴和业绩吃饭的行当', '盘带伤官——课上速断：无伤官不业务', '第91张']);
      meta.push({ module: '行业', rule: '伤官主业务', source: '第91张', basis: '伤官现' });
    }
    if (wxPresent['水']) {
      hits.push(['金融方向', '盘中有水——课上速断：无水不金融，有水才进得了这一行', '第91张']);
      meta.push({ module: '行业', rule: '水主金融', source: '第91张', basis: '五行见水' });
    }
    if (wxPresent['火']) {
      hits.push(['餐饮、吃食行当', '盘中有火——课上速断：无火不餐食', '第91张']);
      meta.push({ module: '行业', rule: '火主餐食', source: '第91张', basis: '五行见火' });
    }
    if ((has('正印') || has('偏印')) && (fv.xi['正印'] || fv.xi['偏印'])) {
      hits.push(['房产、土地、单位资产方向', '印为喜用主地富；印绶类象含房产、土地', '第91、108、121张']);
      meta.push({ module: '行业', rule: '印喜用主地富', source: '第91张', basis: '印星为喜用' });
    }
    if (!wxPresent['水']) {
      avoid.push(['金融别碰', '五行缺水不适合金融', '纪要补条（第91张同系）']);
      meta.push({ module: '行业', rule: '缺水忌金融', source: '纪要补条', basis: '五行无水' });
    }
    if (!has('偏财')) {
      avoid.push(['投机类事务别碰', '无偏财不适合投机类事务', '纪要补条（第91张同系）']);
      meta.push({ module: '行业', rule: '无偏财忌投机', source: '纪要补条', basis: '偏财不现' });
    }
    if (!has('正印') && !has('偏印')) {
      avoid.push(['体制单位难进', '无印星难进体制', '纪要补条（第91张同系）']);
      meta.push({ module: '行业', rule: '无印难进体制', source: '纪要补条', basis: '印星不现' });
    }
    if (!has('劫财')) {
      meta.push({ module: '行业', rule: '无劫财不投机（未单列）', source: '第91张', basis: '劫财不现，投机方向不成立，与偏财条互参' });
    }
    hits = hits.slice(0, 4);
    var tech = [], plain = [];
    if (hits.length) {
      tech.push('职业速断命中 ' + hits.length + ' 条（三关门·十神关）：');
      hits.forEach(function (h) { tech.push('- 方向：' + h[0] + '。依据：' + h[1] + '。'); });
      plain.push('干活的路子给你钉死 ' + hits.length + ' 条：' + hits.map(function (h) { return h[0]; }).join('；') + '。');
      plain.push('依据一条一条摆：' + hits.map(function (h) { return h[1]; }).join('；') + '。');
    } else {
      tech.push('职业速断：组合格与单项速断逐条检测，无一条命中，本期不给方向。');
      plain.push('行业方向这一块，课上的速断条你一条都没对上。这一章不硬凑方向。');
    }
    if (avoid.length) {
      tech.push('避开项：' + avoid.map(function (a) { return a[0] + '（' + a[1] + '）'; }).join('；') + '。');
      plain.push('反过来钉死：' + avoid.map(function (a) { return a[0] + '——' + a[1]; }).join('；') +
        '。这几条不是你行不行的问题，是盘里就没这个件，硬上就是拿短板去拼。');
    }
    return { tech: tech, plain: plain, meta: meta, hits: hits, avoid: avoid };
  }

  var CHUAN_SET = [['子', '未'], ['丑', '午'], ['寅', '巳'], ['卯', '辰'], ['申', '亥'], ['酉', '戌']];
  var PO_SET = [['子', '酉'], ['卯', '午'], ['丑', '辰'], ['未', '戌'], ['寅', '亥'], ['巳', '申']];
  var JUE_SET = [['寅', '酉'], ['申', '卯'], ['子', '巳'], ['午', '亥']];
  var XING_TRIPLE = [['寅', '巳', '申'], ['丑', '未', '戌']];
  var XING_SELF = dsSet(['辰', '午', '酉', '亥']);
  function pairIn(list, a, b) {
    return list.some(function (pr) { return (pr[0] === a && pr[1] === b) || (pr[0] === b && pr[1] === a); });
  }
  function dsDamageBetween(a, b) {
    var out = [];
    if (a === b) { if (XING_SELF[a]) out.push('刑'); return out; }
    if (pairIn(CHUAN_SET, a, b)) out.push('穿');
    if (pairIn(PO_SET, a, b)) out.push('破');
    if (pairIn(JUE_SET, a, b)) out.push('绝');
    if ((a === '子' && b === '卯') || (a === '卯' && b === '子')) out.push('刑');
    XING_TRIPLE.forEach(function (grp) { if (grp.indexOf(a) >= 0 && grp.indexOf(b) >= 0) out.push('刑'); });
    return out;
  }
  function moduleMarriage(pillars, gender, dayunSteps) {
    var dm = pillars.day.charAt(0);
    var fv = dsFavor(pillars), counts = dsGodCounts(pillars);
    var dayZhi = pillars.day.charAt(1), monthZhi = pillars.month.charAt(1);
    var zhis = {};
    COLS.forEach(function (c) { zhis[c] = pillars[c].charAt(1); });
    var tech = [], plain = [], meta = [];
    var palaceHits = [];
    ['year', 'month', 'hour'].forEach(function (col) {
      dsDamageBetween(dayZhi, zhis[col]).forEach(function (t) { palaceHits.push([col, t]); });
    });
    var palaceBenqiSs = dsBenqiShishen(dm, dayZhi);
    var palaceIsJi = !!fv.ji[palaceBenqiSs];
    var monthChuan = palaceHits.some(function (ph) { return ph[0] === 'month' && ph[1] === '穿'; });
    var palaceBad = palaceHits.length > 0 || palaceIsJi;
    tech.push('婚姻宫：日支' + dayZhi + '（本气' + palaceBenqiSs + '）。' +
      (palaceHits.length ? '受损：' + palaceHits.map(function (ph) { return POS_CN[ph[0]] + zhis[ph[0]] + ph[1]; }).join('；') : '未见穿刑绝破') +
      (palaceIsJi ? '；宫本气为忌神' : ''));
    if (monthChuan) {
      plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。最重的一条先说：月令' + monthZhi + '穿你的婚姻宫。课上口诀钉死——八字月令若穿宫，不主破婚主偶终。配偶的身体和这段婚姻的根基，是你一辈子要盯紧的地方。');
    } else if (palaceHits.length) {
      plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。这个宫坐得不稳：' +
        palaceHits.map(function (ph) { return POS_CN[ph[0]] + '的' + zhis[ph[0]] + '跟它犯' + ph[1]; }).join('；') +
        '。宫一坏，家先受影响——吵、冷、散，都从这儿起。');
    } else if (palaceIsJi) {
      plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。宫本身没被穿刑绝破，坏在它是你的忌神——配偶这位，在你盘里是来耗你的。');
    } else {
      plain.push('先看家。婚姻宫就是你坐下的' + dayZhi + '。这个宫坐得稳：没被穿、没被刑、没被绝、没被破，本气也不是忌神。家的底子是好的。');
    }
    meta.push({ module: '姻缘', rule: '婚姻宫状态', source: '第60、63、64张',
                basis: '宫受损 ' + JSON.stringify(palaceHits) + '；宫本气' + palaceBenqiSs + '为' + (palaceIsJi ? '忌神' : '非忌') });
    var primary, fallback, starLabel, mainName, sideName;
    if (gender === 'M') { primary = ['正财', '偏财']; fallback = ['正官', '偏官']; starLabel = '财星'; mainName = '妻星'; sideName = '情人星'; }
    else { primary = ['正官', '偏官']; fallback = ['正财', '偏财']; starLabel = '官星'; mainName = '夫星'; sideName = '情人星'; }
    var use = primary, usedFallback = false;
    if (primary.every(function (g) { return counts[g].stem + counts[g].branch === 0; })) { use = fallback; usedFallback = true; }
    var mainGod = use[0], sideGod = use[1];
    var mainGan = dsGanOfGod(dm, mainGod), sideGan = dsGanOfGod(dm, sideGod);
    var starStemCols = ['year', 'month', 'hour'].filter(function (c) {
      var g = pillars[c].charAt(0); return g === mainGan || g === sideGan;
    });
    var starZhis = COLS.filter(function (c) {
      return dsZhiHasGan(zhis[c], mainGan) || dsZhiHasGan(zhis[c], sideGan);
    }).map(function (c) { return zhis[c]; });
    var starVisible = starStemCols.length > 0;
    var starCount = use.reduce(function (s, g) { return s + counts[g].stem + counts[g].branch; }, 0);
    var starIsJi = !!fv.ji[mainGod] || !!fv.ji[sideGod];
    var starCols = COLS.filter(function (c) {
      return dsZhiHasGan(zhis[c], mainGan) || dsZhiHasGan(zhis[c], sideGan);
    });
    var starDamaged = [];
    starCols.forEach(function (c1) {
      COLS.forEach(function (c2) {
        if (c1 !== c2 && dsDamageBetween(zhis[c1], zhis[c2]).length) { starDamaged.push(zhis[c1]); }
      });
    });
    var starBad = starIsJi || starDamaged.length > 0;
    tech.push('婚姻星：' + (gender === 'M' ? '男' : '女') + '命看' + starLabel +
      (usedFallback ? '（原类不现，改看' + (primary[0] === '正财' ? '官星' : '财星') + '）' : '') +
      '。' + mainGod + '、' + sideGod + '两星，透干' +
      (starVisible ? '见于' + starStemCols.map(function (c) { return POS_CN[c]; }).join('、') : '无') +
      '，藏于' + (starZhis.length ? starZhis.join('、') : '无') +
      '；星' + (starBad ? '坏（' + (starIsJi ? '为忌神' : '所在支受损') + '）' : '不坏') + '。');
    if (starVisible) {
      plain.push('再看人。你的' + mainName + '是' + mainGod + '，副线是' + sideGod + '。星透出来了，落在' +
        starStemCols.map(function (c) { return POS_CN[c]; }).join('、') + '——缘分是明着来的，藏不住。');
    } else if (starZhis.length) {
      plain.push('再看人。你的' + mainName + '是' + mainGod + '，副线是' + sideGod + '。星只藏在地支里（' + starZhis.join('、') +
        '），一辈子不透干——缘分是暗着来的，来得慢，要等运把' + (gender === 'M' ? '她' : '他') + '送出来。');
    } else {
      plain.push('再看人。你的' + mainName + '本该是' + primary[0] + '，盘里不现，改看' + mainGod + '——星要借一层才看得见。缘分这一块，原局给的信号弱，全看大运补。');
    }
    if (starBad) {
      plain.push('星这一块有坏：' + (starIsJi ? '星是你的忌神，配偶这位对你而言是消耗' : '星落的地支被穿刑绝破伤着') +
        '。星主感情——感情这条线，你先天就不顺手。');
    }
    meta.push({ module: '姻缘', rule: '婚姻星显隐与状态', source: '第59、61、67张',
                basis: '用' + mainGod + sideGod + '，透干' + JSON.stringify(starStemCols) + '，星坏=' + starBad });
    var dayWx = ZHI_WUXING[E.ZHI.indexOf(dayZhi)];
    var vicePalaces = ['year', 'month', 'hour'].filter(function (c) {
      return ZHI_WUXING[E.ZHI.indexOf(zhis[c])] === dayWx;
    }).map(function (c) { return zhis[c]; });
    var starDuo = starCount >= 3 || vicePalaces.length >= 2;
    var case5, case5Plain;
    if (starDuo) { case5 = '星多宫多婚多情多'; case5Plain = '星多宫多，对上第五种：婚多情多。缘分不缺，缺的是定下来。'; }
    else if (palaceBad && starBad) { case5 = '星宫同坏，其婚必败'; case5Plain = '星宫同坏，对上第三种：其婚必败。课上把话说绝了——婚不离则偶必亡。这一条你必须当真。'; }
    else if (palaceBad) { case5 = '宫坏星不坏'; case5Plain = '宫坏星不坏，对上第一种：婚姻有问题，感情依然在。课上的断法是离婚不离家——名分出问题，人还绑在一起。'; }
    else if (starBad) { case5 = '星坏宫不坏'; case5Plain = '星坏宫不坏，对上第二种：感情有问题，婚姻依然在。课上的断法是离家不离婚——家还在，感情先凉。'; }
    else { case5 = '宫好星好，其婚定好'; case5Plain = '宫好星好，对上第四种：其婚定好。家稳，人对，这是婚姻这一块最好的盘面。'; }
    tech.push('婚姻五种情况：定为「' + case5 + '」。');
    plain.push('五种情况给你对号：' + case5Plain);
    meta.push({ module: '姻缘', rule: '五种情况·' + case5, source: '第61、62张',
                basis: '宫坏=' + palaceBad + '，星坏=' + starBad + '，星多宫多=' + starDuo });
    var taohua, taohuaTxt;
    if (gender === 'M') { taohua = counts['正财'].stem > 0 && counts['偏财'].stem > 0; taohuaTxt = '男命正偏财两透'; }
    else { taohua = counts['正官'].stem > 0 && counts['偏官'].stem > 0; taohuaTxt = '女命官杀两透'; }
    if (taohua) {
      plain.push('桃花这一条你占上了：' + taohuaTxt + '。课上断语——容易犯桃花。异性缘不缺，缺的是管住自己。');
      meta.push({ module: '姻缘', rule: '桃花·两透', source: '第67张', basis: taohuaTxt });
    } else if (starDuo) {
      plain.push('桃花不算泛滥，但缘分的口子多：星多宫多，找上门的机会比一般人多。');
      meta.push({ module: '姻缘', rule: '桃花·星多', source: '第61张', basis: '星多宫多' });
    } else {
      plain.push('桃花这一块干净：没有两透犯桃花的那一条，缘分的口子不多，来一个是一个。');
      meta.push({ module: '姻缘', rule: '桃花未命中', source: '第67张', basis: '无两透' });
    }
    var firstStarStep = null;
    dayunSteps.forEach(function (s) {
      if (firstStarStep || s.start_age < 16) return;
      var g = s.pillar.charAt(0), z = s.pillar.charAt(1);
      if (g === mainGan || g === sideGan || dsZhiHasGan(z, mainGan) || dsZhiHasGan(z, sideGan)) firstStarStep = s;
    });
    var zaowan;
    if (starVisible && !palaceBad) {
      plain.push('早晚给你钉死：星透宫稳，缘分来得早，宜早定。拖着不定，好缘分会被拖凉。');
      zaowan = '早';
    } else if (!starVisible || palaceBad) {
      plain.push('早晚给你钉死：' + (!starVisible ? '星不透干' : '婚姻宫带伤') + '，缘分来得晚，宜晚定。早定定不稳，先把自己立住，人到了运里自然出现。');
      zaowan = '晚';
    } else {
      plain.push('早晚给你钉死：星透了，宫也稳，缘分不晚。到了显形的那步运，就别再挑。');
      zaowan = '早';
    }
    if (firstStarStep) {
      plain.push('配偶星第一次在大运里露头，是' + firstStarStep.pillar + '运（' + firstStarStep.start_year + ' 年起，' + firstStarStep.start_age + ' 岁起）。缘分显形看这一步。');
      tech.push('配偶星显形运：' + firstStarStep.pillar + '运（' + firstStarStep.start_year + ' 年起）。');
    }
    meta.push({ module: '姻缘', rule: '缘分早晚', source: '第59、61张（星透为显、藏为隐）',
                basis: '星透=' + starVisible + '，宫坏=' + palaceBad + '，定' + zaowan + '；显形运 ' +
                       (firstStarStep ? firstStarStep.pillar : '无') + '（只在起运年龄≥16岁的大运里找，实现口径）' });
    var taboos = [];
    ['year', 'month', 'hour'].forEach(function (col) {
      if (taboos.length) return;
      var z = zhis[col];
      if (dsHePairsZhi(dayZhi, z) && (dsBenqiShishen(dm, z) === '劫财' || shishen(dm, pillars[col].charAt(0)) === '劫财')) {
        taboos.push(['劫财合宫', '有人跟配偶这一位纠缠不清——课上断法：要么有人勾搭命主，要么配偶出轨。这一条占上了，眼睛放亮。']);
        meta.push({ module: '姻缘', rule: '大忌·劫财合宫', source: '第65张', basis: POS_CN[col] + z + '合婚姻宫且带劫财' });
      }
    });
    if (monthChuan) {
      taboos.push(['月令穿宫', '月令是全盘最大的一股能量，它穿了婚姻宫——课上断法：配偶要么身体出问题，要么离婚，严重死亡。这条是四种大忌里最重的一条。']);
      meta.push({ module: '姻缘', rule: '大忌·月令穿宫', source: '第65张', basis: '月支' + monthZhi + '穿日支' + dayZhi });
    }
    var hasCai = counts['正财'].stem + counts['正财'].branch + counts['偏财'].stem + counts['偏财'].branch > 0;
    var shaPresent = counts['偏官'].stem + counts['偏官'].branch > 0;
    var yinPresent = counts['正印'].stem + counts['正印'].branch + counts['偏印'].stem + counts['偏印'].branch > 0;
    var ssPresent = counts['食神'].stem + counts['食神'].branch + counts['伤官'].stem + counts['伤官'].branch > 0;
    if (hasCai && shaPresent && fv.ji['偏官'] && !yinPresent && !ssPresent) {
      taboos.push(['财星生杀', '财生了七杀忌神，盘里又没印化、没食伤制——课上断法：配偶会给命主带来巨大的破坏，婚姻不好、离婚，或配偶身体出问题。']);
      meta.push({ module: '姻缘', rule: '大忌·财星生杀', source: '第65张', basis: '财现、七杀为忌、印与食伤皆不现' });
    }
    if (gender === 'F') {
      COLS.forEach(function (col) {
        if (taboos.some(function (t) { return t[0] === '官劫同柱'; })) return;
        var pair = {};
        if (col !== 'day') pair[shishen(dm, pillars[col].charAt(0))] = 1;
        pair[dsBenqiShishen(dm, zhis[col])] = 1;
        if (pair['劫财'] && (pair['正官'] || pair['偏官'])) {
          taboos.push(['官劫同柱', '女命官星和劫财同柱——课上断法：老公要么之前离过婚，要么出轨，两样都不是，就往克夫上走，配偶重大疾病甚至夭亡。']);
          meta.push({ module: '姻缘', rule: '大忌·官劫同柱', source: '第65、66张', basis: POS_CN[col] + '官劫同柱' });
        }
      });
    }
    if (gender === 'M') {
      ['year', 'month'].forEach(function (col) {
        if (taboos.some(function (t) { return t[0] === '财劫同柱'; })) return;
        var pair = {};
        pair[shishen(dm, pillars[col].charAt(0))] = 1;
        pair[dsBenqiShishen(dm, zhis[col])] = 1;
        if (pair['劫财'] && (pair['正财'] || pair['偏财'])) {
          taboos.push(['财劫同柱', '男命财星和劫财在年月同柱——课上断法：老婆要么离过婚，要么出轨，两样都不是，就往伤妻上走，配偶重大疾病甚至夭亡。']);
          meta.push({ module: '姻缘', rule: '大忌·财劫同柱', source: '第66张', basis: POS_CN[col] + '财劫同柱' });
        }
      });
    }
    var totalScore = TEN_GODS.reduce(function (s, g) { return s + fv.scores[g]; }, 0);
    var bijieShare = (fv.scores['比肩'] + fv.scores['劫财']) / Math.max(1e-9, totalScore);
    if (bijieShare >= 1.0 / 3.0) {
      if (gender === 'M') taboos.push(['比劫旺', '男命比劫旺——课上口诀：强势霸道，容易有家暴、多婚的信息。脾气和手，先管住。']);
      else taboos.push(['比劫旺', '女命比劫旺——课上口诀：自以为是、强势有主见，严重的克夫，容易分手甚至无婚。']);
      meta.push({ module: '姻缘', rule: '口诀·比劫旺', source: '第67张',
                  basis: '比劫账占比 ' + E._pyRound(bijieShare * 100) + '%' });
    }
    if (gender === 'F' && (dsIsDuo(counts['伤官']) || fv.scores['伤官'] >= 0.25 * totalScore)) {
      taboos.push(['伤官旺', '女命伤官旺——课上口诀：强势有主见、需求旺盛，喜欢骂老公。嘴上不饶人这一条，先认。']);
      meta.push({ module: '姻缘', rule: '口诀·伤官旺', source: '第67张', basis: '伤官过「多」门槛或账占比 ≥25%' });
    }
    taboos.forEach(function (t) {
      tech.push('- 大忌组合命中：' + t[0] + '。');
      plain.push('丑话说在前头：「' + t[0] + '」你占上了。' + t[1]);
    });
    if (!taboos.length) {
      tech.push('大忌组合（劫财合宫、财星生杀、月令穿宫、官劫/财劫同柱）逐条检测：无命中。');
      meta.push({ module: '姻缘', rule: '大忌组合全检', source: '第65、66张', basis: '无命中' });
    }
    plain.push('以上全是盘面。盘面如此，实情待校准。');
    var summary = { case5: case5, zaowan: zaowan, taohua: taohua, palace_bad: palaceBad,
                    star_bad: starBad, taboos: taboos.map(function (t) { return t[0]; }) };
    return { tech: tech, plain: plain, meta: meta, summary: summary };
  }
  function runDuanshi(pan) {
    var pillars = pan.pillars, gender = pan.input.gender, steps = pan.dayun.steps;
    return {
      rizhu: moduleRizhu(pillars),
      xingge: moduleXingge(pillars),
      zhiduan: moduleZhiduan(pillars),
      wealth: moduleWealth(pillars),
      career: moduleCareer(pillars, gender),
      marriage: moduleMarriage(pillars, gender, steps),
      dayun_marks: dayunWealthMarks(pillars, steps)
    };
  }

  return {
    shishen: shishen, partyOf: partyOf, annotateColumns: annotateColumns,
    WEIGHTS_V1: WEIGHTS_V1, WEIGHTS_V2: WEIGHTS_V2, bandOf: bandOf,
    scoreWangshai: scoreWangshai, step1Wangshai: step1Wangshai,
    step2DayGanIntent: step2DayGanIntent, runSteps: runSteps, HE_PAIR: HE_PAIR,
    runDuanshi: runDuanshi, favorDuanshi: dsFavor, fmt1: fmt1
  };
});
