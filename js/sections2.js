/* 命理产品 · 四板块补充断事（JS 移植版）：神煞 / 子女 / 父母 / 健康
 * 与 Python 版（src/rules/sections2.py）逐字同口径：
 * 断语由本盘配置现场拼装（落柱＋同现/冲/合/空亡＋根气＋程度），不用统一模板；
 * 每条断语配一条完整依据链（哪颗星/哪个煞、落哪宫、被什么引动、所以这么断），
 * plain 与 basis 等长对齐；出处与来源只进 meta，不进页面文案。
 * 判法与口径声明见 Python 版文件头（五源、实现口径逐项登记在 meta）。
 */
;(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./engine.js'), require('./rules.js'));
  } else {
    root.MingliSections2 = factory(root.MingliEngine, root.MingliRules);
  }
})(typeof self !== 'undefined' ? self : this, function (E, R) {
  'use strict';
  var GAN = E.GAN, ZHI = E.ZHI, CANGGAN = E.CANGGAN, GAN_WUXING = E.GAN_WUXING;
  var shishen = R.shishen;

  var COLS = ['year', 'month', 'day', 'hour'];
  var POS_CN = { year: '年柱', month: '月柱', day: '日柱', hour: '时柱' };
  var TEN_GODS = ['比肩', '劫财', '食神', '伤官', '偏财', '正财', '偏印', '正印', '偏官', '正官'];
  var WUXING = ['木', '火', '土', '金', '水'];

  var HEALTH_DISCLAIMER = '以上为命理对应说法，不是医学诊断；如有身体不适，请以正规医疗机构的意见为准。';
  var HEALTH_TAIL = '（命理对应说法，不是诊断）';

  function pct0(x) { return String(E._pyRound(x)); }        // 对应 Python "%.0f"
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  // ================= 基础事实层（与 src/rules/sections2.py 同口径） =================
  function positions(pillars) {
    var dm = pillars.day.charAt(0);
    var out = [];
    COLS.forEach(function (col) {
      var g = pillars[col].charAt(0), z = pillars[col].charAt(1);
      if (col !== 'day') {
        out.push({ where: col, kind: '天干', gan: g, zhi: z, shishen: shishen(dm, g) });
      }
      CANGGAN[z].forEach(function (cg) {
        out.push({ where: col, kind: '藏干', gan: cg[0], qi: cg[1], zhi: z, shishen: shishen(dm, cg[0]) });
      });
    });
    return out;
  }

  function godCounts(pillars) {
    var counts = {};
    TEN_GODS.forEach(function (n) { counts[n] = { stem: 0, branch: 0, places: [] }; });
    positions(pillars).forEach(function (p) {
      var c = counts[p.shishen];
      if (p.kind === '天干') {
        c.stem += 1;
        c.places.push(POS_CN[p.where] + '天干' + p.gan);
      } else {
        c.branch += 1;
        c.places.push(POS_CN[p.where] + p.zhi + '藏' + p.gan);
      }
    });
    return counts;
  }

  function godScores(pillars) {
    var ws = R.scoreWangshai(pillars);
    var scores = {};
    TEN_GODS.forEach(function (n) { scores[n] = 0.0; });
    ws.ledger.forEach(function (e) { scores[e['十神']] += e['得分']; });
    return { scores: scores, ws: ws };
  }

  function isDuo(c) { return (c.stem >= 2 && c.branch >= 1) || (c.stem >= 1 && c.branch >= 2); }

  function favor(pillars) {
    var gs = godScores(pillars);
    var scores = gs.scores, ws = gs.ws;
    var strong = ['极强', '偏强', '中和偏强'].indexOf(ws.band) >= 0;
    var xi = {}, ji = {};
    var xiList = strong ? ['食神', '伤官', '正财', '偏财', '正官', '偏官']
                        : ['正印', '偏印', '比肩', '劫财'];
    xiList.forEach(function (g) { xi[g] = 1; });
    TEN_GODS.forEach(function (g) { if (!xi[g]) ji[g] = 1; });
    return { strong: strong, xi: xi, ji: ji, ws: ws, scores: scores };
  }

  function yearGanzhi(y) {
    var idx = ((y - 4) % 60 + 60) % 60;
    return GAN[idx % 10] + ZHI[idx % 12];
  }

  function branchBenqiShishen(dm, zhi) { return shishen(dm, CANGGAN[zhi][0][0]); }

  function ganRooted(pillars, gan) {
    return COLS.some(function (c) {
      return CANGGAN[pillars[c].charAt(1)].some(function (cg) { return cg[0] === gan; });
    });
  }

  var CHUAN = ['子未', '丑午', '寅巳', '卯辰', '申亥', '酉戌'];
  var JUE = ['寅酉', '申卯', '子巳', '午亥'];
  var XING_TRIPLE = [['寅', '巳', '申'], ['丑', '未', '戌']];
  var XING_SELF = { '辰': 1, '午': 1, '酉': 1, '亥': 1 };
  var CHONG_ZHI = [['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']];
  var LIUHE_ZHI = [['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']];

  function pairKey(a, b) { return [a, b].sort().join(''); }
  function inPairList(list, a, b) {
    var k = pairKey(a, b);
    return list.some(function (p) { return pairKey(p.charAt(0), p.charAt(1)) === k; });
  }
  function badBetween(a, b) {
    var out = [];
    if (a === b) {
      if (XING_SELF[a]) out.push('刑');
      return out;
    }
    if (inPairList(CHUAN, a, b)) out.push('穿');
    if (inPairList(JUE, a, b)) out.push('绝');
    if (pairKey(a, b) === pairKey('子', '卯')) out.push('刑');
    XING_TRIPLE.forEach(function (grp) {
      if (grp.indexOf(a) >= 0 && grp.indexOf(b) >= 0) out.push('刑');
    });
    return out;
  }
  function chongPair(a, b) {
    return CHONG_ZHI.some(function (p) {
      return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a);
    });
  }
  function liuhePair(a, b) {
    return LIUHE_ZHI.some(function (p) {
      return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a);
    });
  }

  // ================= 1. 神煞（通行查表，子平系） =================
  var TIANYI = { '甲': '丑未', '戊': '丑未', '庚': '丑未', '乙': '子申', '己': '子申', '丙': '亥酉', '丁': '亥酉', '壬': '卯巳', '癸': '卯巳', '辛': '寅午' };
  var TAIJI = { '甲': '子午', '乙': '子午', '丙': '卯酉', '丁': '卯酉', '戊': '辰戌丑未', '己': '辰戌丑未', '庚': '寅亥', '辛': '寅亥', '壬': '巳申', '癸': '巳申' };
  var WENCHANG = { '甲': '巳', '乙': '午', '丙': '申', '丁': '酉', '戊': '申', '己': '酉', '庚': '亥', '辛': '子', '壬': '寅', '癸': '卯' };
  var XUETANG = { '甲': '亥', '乙': '午', '丙': '寅', '丁': '酉', '戊': '寅', '己': '酉', '庚': '巳', '辛': '子', '壬': '申', '癸': '卯' };
  var JINYU = { '甲': '辰', '乙': '巳', '丙': '未', '丁': '申', '戊': '未', '己': '申', '庚': '戌', '辛': '亥', '壬': '丑', '癸': '寅' };
  var LU = { '甲': '寅', '乙': '卯', '丙': '巳', '丁': '午', '戊': '巳', '己': '午', '庚': '申', '辛': '酉', '壬': '亥', '癸': '子' };
  var REN = { '甲': '卯', '乙': '寅', '丙': '午', '丁': '巳', '戊': '午', '己': '巳', '庚': '酉', '辛': '申', '壬': '子', '癸': '亥' };

  var SANHE_GROUP = {};
  [['申', '子', '辰'], ['寅', '午', '戌'], ['巳', '酉', '丑'], ['亥', '卯', '未']].forEach(function (grp) {
    grp.forEach(function (z) { SANHE_GROUP[z] = grp; });
  });
  function grpKey(grp) {
    return grp.slice().sort(function (a, b) { return ZHI.indexOf(a) - ZHI.indexOf(b); }).join('');
  }
  var GROUP_TARGET = {
    '桃花': { '子辰申': '酉', '寅午戌': '卯', '丑巳酉': '午', '卯未亥': '子' },
    '驿马': { '子辰申': '寅', '寅午戌': '申', '丑巳酉': '亥', '卯未亥': '巳' },
    '华盖': { '子辰申': '辰', '寅午戌': '戌', '丑巳酉': '丑', '卯未亥': '未' },
    '劫煞': { '子辰申': '巳', '寅午戌': '亥', '丑巳酉': '寅', '卯未亥': '申' },
    '亡神': { '子辰申': '亥', '寅午戌': '巳', '丑巳酉': '申', '卯未亥': '寅' },
    '将星': { '子辰申': '子', '寅午戌': '午', '丑巳酉': '酉', '卯未亥': '卯' }
  };
  var GUCHEN = [[['亥', '子', '丑'], '寅'], [['寅', '卯', '辰'], '巳'], [['巳', '午', '未'], '申'], [['申', '酉', '戌'], '亥']];
  var GUASU = [[['亥', '子', '丑'], '戌'], [['寅', '卯', '辰'], '丑'], [['巳', '午', '未'], '辰'], [['申', '酉', '戌'], '未']];
  var HONGLUAN = { '子': '卯', '丑': '寅', '寅': '丑', '卯': '子', '辰': '亥', '巳': '戌', '午': '酉', '未': '申', '申': '未', '酉': '午', '戌': '巳', '亥': '辰' };
  var TIANXI = { '子': '酉', '丑': '申', '寅': '未', '卯': '午', '辰': '巳', '巳': '辰', '午': '卯', '未': '寅', '申': '丑', '酉': '子', '戌': '亥', '亥': '戌' };

  var FUXING = { '甲': '寅子', '乙': '丑卯', '丙': '寅子', '丁': '亥', '戊': '申',
                 '己': '未', '庚': '午', '辛': '巳', '壬': '辰', '癸': '丑卯' };
  var TIANCHU = { '甲': '巳', '乙': '午', '丙': '巳', '丁': '午', '戊': '申',
                  '己': '酉', '庚': '亥', '辛': '子', '壬': '寅', '癸': '卯' };
  var HONGYAN = { '甲': '午', '乙': '申', '丙': '寅', '丁': '未', '戊': '辰',
                  '己': '辰', '庚': '戌', '辛': '酉', '壬': '子', '癸': '申' };
  var TIANDE = { '寅': '丁', '卯': '申', '辰': '壬', '巳': '辛', '午': '亥', '未': '甲',
                 '申': '癸', '酉': '寅', '戌': '丙', '亥': '乙', '子': '巳', '丑': '庚' };
  var YUEDE = [[['寅', '午', '戌'], '丙'], [['申', '子', '辰'], '壬'], [['亥', '卯', '未'], '甲'], [['巳', '酉', '丑'], '庚']];
  var DEXIU = [[['寅', '午', '戌'], '丙丁戊癸'], [['申', '子', '辰'], '壬癸戊己丙辛甲'],
               [['亥', '卯', '未'], '甲乙丁壬'], [['巳', '酉', '丑'], '庚辛乙']];
  var SHILING_DAYS = { '甲辰': 1, '乙亥': 1, '丙辰': 1, '丁酉': 1, '戊午': 1,
                       '庚戌': 1, '庚寅': 1, '辛亥': 1, '壬寅': 1, '癸未': 1 };
  var CIGUAN = { '木': '寅', '火': '巳', '金': '申', '水': '亥', '土': '亥' };
  var CHONG_OF = {};
  CHONG_ZHI.forEach(function (pr) { CHONG_OF[pr[0]] = pr[1]; CHONG_OF[pr[1]] = pr[0]; });

  var SHA_CORE = {
    '天乙贵人': '天乙贵人是头等贵人星，主关键时刻有人拉一把、遇难关有人接',
    '天德贵人': '天德贵人是头等德星，主逢凶化吉，难关到头总有转机',
    '月德贵人': '月德贵人主福德庇护，得人心、占人和，凶事临头能化小',
    '太极贵人': '太极贵人主悟性，对玄学、传统文化这一套上手比别人快',
    '德秀贵人': '德秀贵人主聪明温厚、才学出众，读书写字、靠脑子吃饭的路占便宜',
    '福星贵人': '福星贵人主一生平安有福、衣食丰足，不靠大富大贵，贵在安稳少折腾',
    '文昌': '文昌主读书考试、文书表达，靠文凭和脑子走的路占便宜',
    '学堂': '学堂主学习吸收，拜师学艺、考证进修这一路有根基',
    '词馆': '词馆主文采和口才，下笔成文、靠笔和嘴吃饭的路占便宜',
    '天厨贵人': '天厨贵人是食神的禄，主衣食丰足、口福不断，靠手艺和饭碗吃饭最稳',
    '桃花': '桃花（咸池）主异性缘和人缘，走到哪都招人喜欢',
    '红艳煞': '红艳煞主多情招人，异性缘比桃花还显，魅力压不住，感情的动静多',
    '驿马': '驿马主走动，动中求财、出门在外反而顺',
    '华盖': '华盖主艺术与玄学的缘分，性子偏孤、想法深，适合钻独门手艺',
    '天医': '天医主跟医药养生有缘，调理身体的路走得对，干医药养生这一行也占便宜',
    '十灵日': '十灵日是生日自带的灵光，主悟性高、学东西快，玄学技艺上手比别人早',
    '禄神': '禄神是自带饭碗的根基星，靠自己的本事吃饭最稳当',
    '羊刃': '羊刃是一把快刀，性子刚、出手狠、执行力猛',
    '飞刃': '飞刃是羊刃对面的一把暗刀，主冲动吃亏和意外磕碰，出手快、收手也得快',
    '劫煞': '劫煞主敢闯敢下注，冲劲十足',
    '亡神': '亡神主心思深、城府重，谋略见长',
    '元辰': '元辰又叫大耗，主耗散不聚，钱和精力都容易漏，使十分力得七分果',
    '勾绞煞': '勾绞煞主口舌牵连，办事容易被缠住拖住，合同人情上要留心眼',
    '孤辰': '孤辰主独立，耐得住寂寞，亲缘上靠自己的多',
    '寡宿': '寡宿主性子偏静，心事不爱往外倒，感情和亲缘都偏淡',
    '红鸾': '红鸾是婚喜的信号星，异性缘和婚事的动静比别人明显',
    '天喜': '天喜是喜庆星，主喜事和人缘，家里办喜事的动静多',
    '将星': '将星主带队掌权的气场，适合当头、管人、扛事',
    '金舆': '金舆是福气和体面的星，日子讲究、过得精细'
  };
  var SHA_POS = {
    year: '这颗星落在年柱{p}上，少年和祖上那一段就显，早年先应',
    month: '这颗星落在月柱{p}上，青年阶段当令，是一生用得最勤的一段',
    day: '这颗星落在日柱{p}上，贴身，管的是你自己和中年这一段',
    hour: '这颗星落在时柱{p}上，越往后越显，晚年这一段应它'
  };
  var SHA_POS_SPECIAL = {
    '桃花|day': '这颗星就坐在日支{p}的夫妻宫里，另一半招人喜欢，你本人的异性缘也贴身，感情的动静一辈子不缺',
    '桃花|month': '这颗星落在月柱{p}上，青年阶段和社交圈里最显，年轻时的缘分机会最密',
    '桃花|hour': '这颗星落在时柱{p}上，越到后面越显，中晚年的缘分也不断',
    '驿马|hour': '这颗星落在时柱{p}上，晚年也闲不住，越老越爱往外跑',
    '驿马|year': '这颗星落在年柱{p}上，少年就离家动身，出门闯荡的命从早年起',
    '禄神|month': '这颗星落在月柱{p}上，正是建禄当令，青年阶段根基最硬，靠本事立身最早',
    '禄神|day': '这颗星落在日柱{p}上，坐禄贴身，饭碗长在自己身上，谁也抢不走',
    '羊刃|day': '这颗星落在日柱{p}上，刃就坐身下，脾气和狠劲都是贴身的，对配偶也硬',
    '天乙贵人|month': '这颗星落在月柱{p}上，青年阶段贵人最密，读书工作都有人推一把',
    '华盖|day': '这颗星落在日柱{p}上，孤和钻都贴身，一个人钻一门手艺最出成绩',
    '红鸾|day': '这颗星落在日柱{p}上，婚喜的信号贴身，婚事的动静应在自己身上',
    '将星|month': '这颗星落在月柱{p}上，青年阶段就当令，带队管人的位置来得早',
    '红艳煞|day': '这颗星就坐在日支{p}的夫妻宫里，魅力贴身、另一半也招人，感情的动静一辈子不缺',
    '十灵日|day': '这颗星就长在日柱{p}本身上，是生日自带的，贴身一辈子，越到中年越显',
    '天德贵人|month': '这颗星落在月柱{p}上，青年阶段当令，读书做事一路有人护着',
    '德秀贵人|day': '这颗星落在日柱{p}上，才气贴身，学什么都比同龄人快一拍'
  };
  var POS_MEANING = {
    year: '年柱管少年和祖上那一段',
    month: '月柱管青年这一段',
    day: '日柱就是你本人和中年这一段',
    hour: '时柱管晚年这一段'
  };
  var SHENSHA_ORDER = ['天乙贵人', '天德贵人', '月德贵人', '太极贵人', '德秀贵人', '福星贵人',
    '文昌', '学堂', '词馆', '天厨贵人', '禄神', '将星', '金舆',
    '桃花', '红艳煞', '驿马', '华盖', '天医', '十灵日',
    '羊刃', '飞刃', '劫煞', '亡神', '元辰', '勾绞煞',
    '孤辰', '寡宿', '红鸾', '天喜', '童子煞'];

  function yangPerson(pillars, gender) {
    if (gender === null || gender === undefined) return null;
    var yangYear = GAN.indexOf(pillars.year.charAt(0)) % 2 === 0;
    return yangYear === (gender === 'M');
  }

  function shaVerdict(name, colsHit, pillars, kongwang) {
    var parts = [SHA_CORE[name]];
    var bparts = [];
    var first = colsHit[0];
    var posTxt = SHA_POS_SPECIAL[name + '|' + first] || SHA_POS[first];
    parts.push(posTxt.split('{p}').join(pillars[first]));
    bparts.push('这颗煞落在' + POS_CN[first] + pillars[first] + '上，' + POS_MEANING[first] + '，所以它的劲先应在这一段');
    var zhi = pillars[first].charAt(1);
    if (colsHit.length >= 2) {
      parts.push('这颗星在' + POS_CN[colsHit[0]] + '、' + POS_CN[colsHit[1]] + '两处同现，分量比单现重一档');
      bparts.push('同一个煞又在' + POS_CN[colsHit[1]] + pillars[colsHit[1]] + '同现，两处叠加，分量比单现重，所以断语里说它重一档');
    }
    var others = COLS.filter(function (c) { return colsHit.indexOf(c) < 0; })
      .map(function (c) { return [c, pillars[c].charAt(1)]; });
    var chong = others.filter(function (o) { return chongPair(zhi, o[1]); });
    if (chong.length) {
      parts.push('坐下被' + POS_CN[chong[0][0]] + chong[0][1] + '冲着，星动不稳，应事快、起伏也大');
      bparts.push(zhi + '和' + chong[0][1] + '是六冲，这颗煞坐下被冲，星被冲动，所以断语说它应事快、起伏大');
    }
    var he = others.filter(function (o) { return liuhePair(zhi, o[1]); });
    if (he.length) {
      parts.push('又被' + POS_CN[he[0][0]] + he[0][1] + '合住，力道应在人事牵扯上，贵在有人牵线');
      bparts.push(zhi + '和' + he[0][1] + '是六合，这颗煞被合住，劲被牵到人事上，所以断语说它应在牵线搭桥的事上');
    }
    var kw = (kongwang && kongwang.by_day_pillar) || [];
    var hasKw = kw.indexOf(zhi) >= 0;
    if (hasKw) {
      parts.push('偏偏落了空亡，名头响，实惠要打个折，应事应在运年填实之后');
      bparts.push('煞落的' + zhi + '正落在空亡名单里（按日柱旬空是' + kw.join('、') + '），星落了空，所以断语说名头响、实惠打折，要等运年把这个字填实才应');
    }
    // 是否值得在总览里单点：多现、带冲合空亡、或有专属落柱断语的才算有动静
    var flags = { multi: colsHit.length >= 2, chong: chong.length > 0, he: he.length > 0,
                  kw: hasKw, special: !!SHA_POS_SPECIAL[name + '|' + first] };
    flags.notable = flags.multi || flags.chong || flags.he || flags.kw || flags.special;
    return { verdict: parts.join('。') + '。', chain: bparts.join('；'), flags: flags };
  }

  function moduleShensha(pillars, kongwang, gender, yearNayinWx) {
    var dm = pillars.day.charAt(0);
    var yg = pillars.year.charAt(0);
    var zhis = {};
    COLS.forEach(function (c) { zhis[c] = pillars[c].charAt(1); });
    var hits = {};

    function colsOf(target) { return COLS.filter(function (c) { return zhis[c] === target; }); }

    function byGan(table, gans, label) {
      var targets = new Map();
      gans.forEach(function (g) {
        table[g].split('').forEach(function (t) {
          if (!targets.has(t)) targets.set(t, []);
          var lst = targets.get(t);
          if (lst.indexOf(g) < 0) lst.push(g);
        });
      });
      var foundCols = [], parts = [];
      targets.forEach(function (gs, t) {
        colsOf(t).forEach(function (c) {
          if (foundCols.indexOf(c) < 0) foundCols.push(c);
          parts.push(POS_CN[c] + pillars[c] + '见' + t + '（' + gs.join('、') + label + '）');
        });
      });
      if (!foundCols.length) return null;
      return { fact: parts.join('；'), cols: COLS.filter(function (c) { return foundCols.indexOf(c) >= 0; }) };
    }

    var r = byGan(TIANYI, [dm, yg], '干起');
    if (r) hits['天乙贵人'] = { fact: '天乙贵人查表以日干、年干起：' + r.fact, cols: r.cols };
    r = byGan(TAIJI, [dm, yg], '干起');
    if (r) hits['太极贵人'] = { fact: '太极贵人查表以日干、年干起：' + r.fact, cols: r.cols };
    [['文昌', WENCHANG], ['金舆', JINYU]].forEach(function (pair) {
      var rr = byGan(pair[1], [dm, yg], '干起');
      if (rr) hits[pair[0]] = { fact: pair[0] + '查表以日干、年干起：' + rr.fact, cols: rr.cols };
    });
    (function () {
      var t = XUETANG[dm], cs = colsOf(t);
      if (cs.length) {
        hits['学堂'] = {
          fact: '学堂以日干' + dm + '起，落' + t + '：' +
            cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: cs
        };
      }
    })();
    r = byGan(FUXING, [dm, yg], '干起');
    if (r) hits['福星贵人'] = { fact: '福星贵人查表以日干、年干起：' + r.fact, cols: r.cols };
    r = byGan(TIANCHU, [dm, yg], '干起');
    if (r) hits['天厨贵人'] = { fact: '天厨贵人查食神之禄以日干、年干起：' + r.fact, cols: r.cols };
    (function () {
      var t = HONGYAN[dm], cs = colsOf(t);
      if (cs.length) {
        hits['红艳煞'] = {
          fact: '红艳煞以日干' + dm + '起，落' + t + '：' +
            cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: cs
        };
      }
    })();
    var mz0 = zhis.month;
    (function () {
      var td = TIANDE[mz0], cs;
      if (GAN.indexOf(td) >= 0) {
        cs = COLS.filter(function (c) { return pillars[c].charAt(0) === td; });
        if (cs.length) {
          hits['天德贵人'] = {
            fact: '天德贵人以月支' + mz0 + '起，德在天干' + td + '，见于' +
              cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
            cols: cs
          };
        }
      } else {
        cs = colsOf(td);
        if (cs.length) {
          hits['天德贵人'] = {
            fact: '天德贵人以月支' + mz0 + '起，落' + td + '：' +
              cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
            cols: cs
          };
        }
      }
    })();
    (function () {
      var yd = null;
      YUEDE.forEach(function (e) { if (e[0].indexOf(mz0) >= 0) yd = e[1]; });
      var cs = COLS.filter(function (c) { return pillars[c].charAt(0) === yd; });
      if (cs.length) {
        hits['月德贵人'] = {
          fact: '月德贵人以月支' + mz0 + '（' + grpKey(SANHE_GROUP[mz0]) + '局）起，德在天干' + yd + '，见于' +
            cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: cs
        };
      }
    })();
    (function () {
      var dx = null;
      DEXIU.forEach(function (e) { if (e[0].indexOf(mz0) >= 0) dx = e[1]; });
      var cs = COLS.filter(function (c) { return dx.indexOf(pillars[c].charAt(0)) >= 0; });
      if (cs.length) {
        hits['德秀贵人'] = {
          fact: '德秀贵人以月支' + mz0 + '（' + grpKey(SANHE_GROUP[mz0]) + '局）起，德秀之干为' + dx + '，见于' +
            cs.map(function (c) { return POS_CN[c] + '天干' + pillars[c].charAt(0); }).join('、'),
          cols: cs
        };
      }
    })();
    if (CIGUAN[yearNayinWx]) {
      var tc = CIGUAN[yearNayinWx];
      var csc = colsOf(tc).filter(function (c) { return c !== 'year'; });
      if (csc.length) {
        hits['词馆'] = {
          fact: '词馆以年柱纳音' + yearNayinWx + '行起，临官位在' + tc + '，见于' +
            csc.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、') + '（年柱本身不计）',
          cols: csc
        };
      }
    }
    (function () {
      var t = ZHI[(ZHI.indexOf(mz0) - 1 + 12) % 12], cs = colsOf(t);
      if (cs.length) {
        hits['天医'] = {
          fact: '天医以月支' + mz0 + '起，落' + t + '：' +
            cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: cs
        };
      }
    })();
    (function () {
      var t = CHONG_OF[REN[dm]], cs = colsOf(t);
      if (cs.length) {
        hits['飞刃'] = {
          fact: t + '是日干' + dm + '羊刃' + REN[dm] + '的冲位（飞刃），落在' +
            cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: cs
        };
      }
    })();
    if (SHILING_DAYS[pillars.day]) {
      hits['十灵日'] = {
        fact: '十灵日查表：日柱' + pillars.day + '正在十灵日名单里（甲辰、乙亥、丙辰、丁酉、戊午、庚戌、庚寅、辛亥、壬寅、癸未）',
        cols: ['day']
      };
    }
    var yp = yangPerson(pillars, gender);
    if (yp !== null) {
      var yz = zhis.year;
      var who = yp ? '阳男阴女' : '阴男阳女';
      var base = CHONG_OF[yz];
      var tyc = ZHI[(ZHI.indexOf(base) + (yp ? -1 : 1) + 12) % 12];
      var csyc = colsOf(tyc);
      if (csyc.length) {
        hits['元辰'] = {
          fact: '元辰以年支' + yz + '起，' + who + '取冲支' + base + '的' + (yp ? '前' : '后') + '一位' + tyc + '，落在' +
            csyc.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: csyc
        };
      }
      var gou = ZHI[(ZHI.indexOf(yz) + (yp ? 3 : -3) + 12) % 12];
      var jiao = ZHI[(ZHI.indexOf(yz) + (yp ? -3 : 3) + 12) % 12];
      var gj = [];
      COLS.forEach(function (c) {
        if (zhis[c] === gou) gj.push([c, '勾']);
        else if (zhis[c] === jiao) gj.push([c, '绞']);
      });
      if (gj.length) {
        hits['勾绞煞'] = {
          fact: '勾绞煞以年支' + yz + '起，' + who + '勾在' + gou + '、绞在' + jiao + '，见于' +
            gj.map(function (pr) { return POS_CN[pr[0]] + pillars[pr[0]] + '（' + pr[1] + '）'; }).join('、'),
          cols: gj.map(function (pr) { return pr[0]; })
        };
      }
    }
    [['禄神', LU], ['羊刃', REN]].forEach(function (pair) {
      var name = pair[0], t = pair[1][dm], cs = colsOf(t);
      if (cs.length) {
        hits[name] = {
          fact: t + '是日干' + dm + '的' + name + '位，落在' +
            cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: cs
        };
      }
    });
    ['桃花', '驿马', '华盖', '劫煞', '亡神', '将星'].forEach(function (name) {
      var table = GROUP_TARGET[name];
      var found = [], parts = [];
      ['year', 'day'].forEach(function (baseCol) {
        var grp = SANHE_GROUP[zhis[baseCol]];
        var t = table[grpKey(grp)];
        colsOf(t).forEach(function (c) {
          if (found.indexOf(c) < 0) found.push(c);
          parts.push(name + '以' + POS_CN[baseCol] + '支' + zhis[baseCol] + '（' + grpKey(grp) + '局）起，' +
            t + '落在' + POS_CN[c] + pillars[c]);
        });
      });
      if (found.length) {
        hits[name] = {
          fact: Array.from(new Set(parts)).sort().join('；'),
          cols: COLS.filter(function (c) { return found.indexOf(c) >= 0; })
        };
      }
    });
    var yz = zhis.year;
    [['孤辰', GUCHEN], ['寡宿', GUASU]].forEach(function (pair) {
      var name = pair[0], t = null;
      pair[1].forEach(function (entry) { if (entry[0].indexOf(yz) >= 0) t = entry[1]; });
      var cs = colsOf(t);
      if (cs.length) {
        hits[name] = {
          fact: name + '以年支' + yz + '起，落' + t + '：' +
            cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: cs
        };
      }
    });
    [['红鸾', HONGLUAN], ['天喜', TIANXI]].forEach(function (pair) {
      var name = pair[0], t = pair[1][yz], cs = colsOf(t);
      if (cs.length) {
        hits[name] = {
          fact: name + '以年支' + yz + '起，落' + t + '：' +
            cs.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
          cols: cs
        };
      }
    });
    var mz = zhis.month;
    var tongTargets, season;
    if (['寅', '卯', '辰', '申', '酉', '戌'].indexOf(mz) >= 0) { tongTargets = ['寅', '子']; season = '春秋'; }
    else { tongTargets = ['卯', '未', '辰']; season = '冬夏'; }
    var tongCols = ['day', 'hour'].filter(function (c) { return tongTargets.indexOf(zhis[c]) >= 0; });
    if (tongCols.length) {
      hits['童子煞'] = {
        fact: '童子煞查表：' + season + '生人日时支见' + tongTargets.join('、') + '，落在' +
          tongCols.map(function (c) { return POS_CN[c] + pillars[c]; }).join('、'),
        cols: tongCols
      };
    }

    var tech = [], plain = [], basis = [], meta = [], stars = [];
    var hitNames = SHENSHA_ORDER.filter(function (n) { return has(hits, n); });
    tech.push('常用神煞逐项查表（以日干/年干/年支/日支起例，通行查表）：命中 ' + hitNames.length +
      ' 项——' + (hitNames.length ? hitNames.join('、') : '无') + '。');
    hitNames.forEach(function (n) {
      var h = hits[n];
      tech.push('- ' + n + '：' + h.fact + '。');
      if (n === '童子煞') {
        plain.push('童子煞：名目列出，不作断语。');
        basis.push(h.fact + '。童子煞只把名目列出来，不往下断');
      } else {
        var v = shaVerdict(n, h.cols, pillars, kongwang);
        plain.push(v.verdict);
        basis.push(h.fact + '。' + v.chain);
        // 总览点睛用：落柱＋动静标签（如「两处同现」「被冲」），不带整段断语
        var tags = [];
        if (v.flags.multi) tags.push('两处同现');
        if (v.flags.chong) tags.push('被冲着');
        if (v.flags.he) tags.push('被合住');
        if (v.flags.kw) tags.push('落了空亡');
        stars.push({ name: n, col: h.cols[0], notable: v.flags.notable, tags: tags });
      }
      var _m = { module: '神煞', rule: n, source: '通行查表（子平系）',
                 basis: basis[basis.length - 1] + (n === '童子煞' ? '；童子煞只列名不断语' : '') };
      if (n === '童子煞') { _m.rings = 1; _m.weak = true; } else { _m.rings = 2; }
      meta.push(_m);
    });
    if (!hitNames.length) {
      var quad2 = COLS.map(function (c) { return pillars[c]; }).join(' ');
      plain.push('常用神煞一张表逐项查完：天乙、文昌、桃花、驿马这一套，在你四柱 ' + quad2 + ' 里一个没占上。你的盘不靠神煞加分，靠的是十神和运的实账。');
      basis.push('查法是按日干、年干、年支、日支四个起例，把 ' + SHENSHA_ORDER.length + ' 个神煞逐个对你四柱 ' + quad2 + ' 的地支查一遍，一个都没对上，所以说神煞这一块不给你加分，往下看十神和运的实账');
      meta.push({ module: '神煞', rule: '神煞全检', source: '通行查表（子平系）', basis: '无一命中', rings: 1, weak: true });
    }
    var byCol = { year: [], month: [], day: [], hour: [] };
    hitNames.forEach(function (n) {
      hits[n].cols.forEach(function (c) { byCol[c].push(n); });
    });
    var kwAll = {};
    ((kongwang && kongwang.by_day_pillar) || []).forEach(function (z) { kwAll[z] = 1; });
    ((kongwang && kongwang.by_year_pillar) || []).forEach(function (z) { kwAll[z] = 1; });
    COLS.forEach(function (c) { if (kwAll[zhis[c]]) byCol[c].push('空亡'); });
    return { tech: tech, plain: plain, basis: basis, meta: meta, hits: hitNames, stars: stars, by_col: byCol };
  }

  // ================= 2. 子女（法门五第 5、6 条，第 119 张；宫位第 76 张） =================
  function childGods(gender) {
    if (gender === 'M') return { '正官': '女', '偏官': '儿' };
    return { '食神': '女', '伤官': '儿' };
  }

  function moduleChildren(pillars, gender, dayunSteps, kongwang) {
    var dm = pillars.day.charAt(0);
    var cgods = childGods(gender);
    var cgList = Object.keys(cgods);
    var counts = godCounts(pillars);
    var gs = godScores(pillars);
    var scores = gs.scores;
    var pos = positions(pillars);
    var tech = [], plain = [], basis = [], meta = [];

    var starPlaces = pos.filter(function (p) { return has(cgods, p.shishen); });
    var inHour = starPlaces.filter(function (p) { return p.where === 'hour'; });
    var total = cgList.reduce(function (s, g) { return s + counts[g].stem + counts[g].branch; }, 0);
    var starScore = cgList.reduce(function (s, g) { return s + scores[g]; }, 0);
    var starNames = cgList.map(function (g) { return g + '（' + cgods[g] + '）'; }).join('、');
    var presentGods = cgList.filter(function (g) { return counts[g].stem + counts[g].branch > 0; });
    var sexWord = gender === 'M' ? '男' : '女';
    var godKind = gender === 'M' ? '官杀' : '食伤';
    var mapWord = gender === 'M' ? '正官主女、偏官主儿' : '食神主女、伤官主儿';

    tech.push('子女星定位（法门五第' + (gender === 'M' ? '5' : '6') + '条）：' + sexWord + '命看' +
      starNames + '；优先看日时，日时无再看年月。');
    if (starPlaces.length) {
      tech.push('子女星落点：' + starPlaces.map(function (p) {
        return POS_CN[p.where] + p.kind + p.gan + '（' + p.shishen + '）';
      }).join('、') + '。');
    } else {
      tech.push('子女星落点：四柱透干与藏干逐个点过，子女星一个不见。');
    }

    if (inHour.length) {
      var hourTxt = inHour.map(function (p) {
        return p.kind + p.gan + '是' + p.shishen + '（' + (cgods[p.shishen] === '女' ? '女儿星' : '儿子星') + '）';
      }).join('、');
      var mixed = presentGods.length === 2;
      plain.push('子女缘分先钉死：厚。时柱是子女宫，你的子女星' + hourTxt + '，就坐在宫里。' +
        (mixed ? '儿女星双双现身，儿女双全的信号齐了' : '现身的是' + presentGods[0] + '这一颗星，缘分专在这一个性别上') + '。' +
        (starScore >= 4
          ? '子女星旺衰账有 ' + R.fmt1(starScore) + ' 分，星有力，子女这一头靠得住。'
          : '子女星旺衰账只有 ' + R.fmt1(starScore) + ' 分，星坐宫里但力薄，缘分要靠运年补。'));
      basis.push('先定看哪颗星：' + sexWord + '命看' + godKind + '，' + mapWord + '。再看落宫：时柱是子女宫，你时柱' +
        pillars.hour + '里坐着' + hourTxt + '——星进了子女宫，缘分就落了实处。再看分量：子女星全盘共 ' + total +
        ' 处、旺衰账 ' + R.fmt1(starScore) + ' 分，' +
        (starScore >= 4 ? '星有力，担得起' : '星力薄，所以断语里留了靠运年补一句') + '，所以断缘分厚');
      meta.push({ module: '子女', rule: '子女星入时柱', source: '第119张法门五＋第76张', basis: basis[basis.length - 1], rings: 3 });
    } else if (starPlaces.length) {
      var whereTxt = starPlaces.map(function (p) {
        return POS_CN[p.where] + p.kind + p.gan + '（' + p.shishen + '）';
      }).join('、');
      var colSet = Array.from(new Set(starPlaces.map(function (p) { return POS_CN[p.where]; }))).sort();
      plain.push('子女缘分先钉死：有，根基不在子女宫。你的子女星落在' + whereTxt +
        '，离时柱（子女宫）远。子女的事来得晚，缘分往后半程走，操心也在后头；星一共 ' + total + ' 处，' +
        (total >= 2 ? '不算单薄，后半程接得上' : '就这一处，信号单薄') + '。');
      basis.push('先定看哪颗星：' + sexWord + '命看' + godKind + '。你的子女星落在' + whereTxt +
        '，日柱、时柱（子女宫）里都没有——星离子女宫远，缘分落不了实处，所以断有缘分但来得晚、操心在后头。星一共 ' +
        total + ' 处，' + (total >= 2 ? '不止一处，后半程接得上' : '只有一处，信号单薄'));
      meta.push({ module: '子女', rule: '子女星不在日时', source: '第119张法门五', basis: basis[basis.length - 1], rings: 2 });
    } else {
      var quadC = COLS.map(function (c) { return pillars[c]; }).join(' ');
      plain.push('子女缘分先钉死：薄。在你四柱 ' + quadC + ' 里，子女星（' + starNames + '）满盘不见，透干藏干一个都没有。子女这条线先天信号弱，缘分靠后天，不靠盘里这颗星。');
      basis.push('先定看哪颗星：' + sexWord + '命看' + godKind + '。把你四柱 ' + quadC + ' 的天干和每个地支的藏干逐个点完，' +
        starNames + '一个都没出现——没有星，子女缘分就没有先天的根，所以断薄');
      meta.push({ module: '子女', rule: '子女星不现', source: '第119张法门五', basis: basis[basis.length - 1], rings: 1, weak: true });
    }

    // 头胎倾向（实现口径：定位优先序第一个子女星的性别映射）
    var priority = [];
    priority.push(['时干', pillars.hour.charAt(0), shishen(dm, pillars.hour.charAt(0))]);
    CANGGAN[pillars.hour.charAt(1)].forEach(function (cg) {
      priority.push(['时支' + pillars.hour.charAt(1) + '藏干', cg[0], shishen(dm, cg[0])]);
    });
    CANGGAN[pillars.day.charAt(1)].forEach(function (cg) {
      priority.push(['日支' + pillars.day.charAt(1) + '藏干', cg[0], shishen(dm, cg[0])]);
    });
    ['month', 'year'].forEach(function (col) {
      priority.push([POS_CN[col] + '天干', pillars[col].charAt(0), shishen(dm, pillars[col].charAt(0))]);
      CANGGAN[pillars[col].charAt(1)].forEach(function (cg) {
        priority.push([POS_CN[col] + pillars[col].charAt(1) + '藏干', cg[0], shishen(dm, cg[0])]);
      });
    });
    var first = null;
    for (var i = 0; i < priority.length; i++) {
      if (has(cgods, priority[i][2])) { first = priority[i]; break; }
    }
    if (first) {
      plain.push('头胎的倾向给你一个：定位先看' + first[0] + '——' + first[1] + '是' + first[2] + '，' +
        cgods[first[2]] + '孩的星先出头，头胎倾向是' + cgods[first[2]] + '孩。把话说清：这是盘面倾向，不是打包票。');
      basis.push('定法是按定位顺序找第一个出头的子女星：先时柱、再日支、再年月，排在前面的位置都没有子女星，第一个出头的是' +
        first[0] + '的' + first[1] + '，它是' + first[2] + '。按法门五的映射，' + first[2] + '主' +
        cgods[first[2]] + '孩，所以说头胎倾向是' + cgods[first[2]] + '孩。倾向是盘面信号，不是定数，所以断语里不把话说死');
      meta.push({ module: '子女', rule: '头胎倾向', source: '第119张法门五（性别映射）',
                  basis: '优先序取星为实现口径：' + basis[basis.length - 1], rings: 1, weak: true });
    } else {
      var quad = COLS.map(function (c) { return pillars[c]; }).join(' ');
      plain.push('头胎倾向这一条不下：子女星（' + starNames + '）满盘不见，四柱 ' + quad + ' 里没有星可取，倾向无从谈起。');
      basis.push('定法是按定位顺序找第一个出头的子女星，但你盘里子女星（' + starNames + '）一个都不现，四柱 ' + quad + ' 逐柱找过，没有星可取，所以这一条不下');
      meta.push({ module: '子女', rule: '头胎倾向', source: '第119张法门五', basis: '无星可取，未覆盖', rings: 1, weak: true });
    }

    // 时柱空亡（第 154 张口径借用：子女宫落空）
    var hz = pillars.hour.charAt(1);
    var kwHit = [];
    if (((kongwang || {}).by_day_pillar || []).indexOf(hz) >= 0) kwHit.push('按日柱旬空');
    if (((kongwang || {}).by_year_pillar || []).indexOf(hz) >= 0) kwHit.push('按年柱旬空');
    if (kwHit.length) {
      plain.push('子女宫落空亡这一条占上了：时支' + hz + '落进空亡（' + kwHit.join('、') +
        '）。子女宫是空的，缘分先天打折，子女事上该抓早的要抓早。');
      basis.push('时柱是子女宫，宫的地支是时支' + hz + '。你时支' + hz + '正落在空亡名单里（' +
        kwHit.join('、') + '）——宫落了空，缘分先天缺一口，所以断打折、子女事要抓早');
      meta.push({ module: '子女', rule: '时柱落空亡', source: '第154张＋第76张', basis: basis[basis.length - 1], rings: 2 });
    }

    // 法门五·印多克子女：时柱见印星且子女星在盘
    var hourGods = {};
    hourGods[shishen(dm, pillars.hour.charAt(0))] = 1;
    hourGods[branchBenqiShishen(dm, hz)] = 1;
    var yinList = Object.keys(hourGods).filter(function (g) { return g === '正印' || g === '偏印'; }).sort();
    if (yinList.length && starPlaces.length) {
      var yin = yinList.join('、');
      plain.push('再点一条重的：时柱' + pillars.hour + '坐着' + yin + '，印是克子女星的（法门五印多克子女）。子女缘分被这颗印压着，你在子女身上操的心比别人重，子女的事忌替他们包办到底。');
      basis.push('法门五的说法是印星克子女星。你时柱（子女宫）' + pillars.hour + '的天干和本气里见' + yin +
        '，印就坐在子女宫头上；子女星又在盘里（' +
        cgList.filter(function (g) { return counts[g].places.length; })
          .map(function (g) { return counts[g].places[0]; }).join('、') +
        '），被克的对象齐了，所以断子女缘分被印压着、你操心重');
      meta.push({ module: '子女', rule: '印多克子女', source: '第119张法门五', basis: basis[basis.length - 1], rings: 3 });
    }

    // 子女缘分年份（实现口径：流年引动子女星或冲合时柱，扫大运全程）
    if (dayunSteps && dayunSteps.length) {
      var y0 = dayunSteps[0].start_year;
      var y1 = dayunSteps[dayunSteps.length - 1].start_year + 9;
      var hitYears = [];
      for (var y = y0; y <= y1; y++) {
        var gz = yearGanzhi(y);
        var stemGod = shishen(dm, gz.charAt(0));
        var benqiGod = branchBenqiShishen(dm, gz.charAt(1));
        var trig = [];
        if (has(cgods, stemGod)) trig.push('流年天干' + gz.charAt(0) + '为' + stemGod);
        if (has(cgods, benqiGod)) trig.push('流年地支' + gz.charAt(1) + '本气为' + benqiGod);
        if (chongPair(gz.charAt(1), hz)) trig.push('流年' + gz.charAt(1) + '冲时支' + hz + '（子女宫）');
        if (trig.length) hitYears.push([y, gz, trig.join('、')]);
      }
      if (hitYears.length) {
        var shown = hitYears.slice(0, 10);
        plain.push('子女缘分的年份点出来：' + shown.map(function (h) {
          return h[0] + ' 年（' + h[1] + '年）';
        }).join('、') + '。这些年份流年把子女星带进门或冲动子女宫，子女的事在这些年份出动静。');
        basis.push('定法：子女星是' + starNames + '。逐年看流年，凡流年天干或地支本气把子女星带进来、或流年地支冲到时柱子女宫的年份，子女的事就在那年出动静。从 ' +
          y0 + ' 年到 ' + y1 + ' 年逐年扫，命中的是：' + shown.map(function (h) {
            return h[0] + ' 年' + h[2];
          }).join('；'));
        meta.push({ module: '子女', rule: '子女缘分年份', source: '第119张法门五（星定位）',
                    basis: '流年触发规则为实现口径：' + basis[basis.length - 1], rings: 2 });
      } else {
        plain.push('子女缘分的年份逐年扫过：大运全程没有一年把子女星带进门，子女的事没有集中的年份，跟着缘分本身走。');
        basis.push('定法：子女星是' + starNames + '。逐年看流年，凡流年带进子女星或冲子女宫的年份才点名。从 ' +
          y0 + ' 年到 ' + y1 + ' 年逐年扫完，没有一年对上，所以说子女的事没有集中的年份');
        meta.push({ module: '子女', rule: '子女缘分年份', source: '第119张法门五（星定位）',
                    basis: '流年触发规则为实现口径：' + basis[basis.length - 1], rings: 2 });
      }
    }
    return { tech: tech, plain: plain, basis: basis, meta: meta,
             star_total: total, toutai: first ? first[2] : null };
  }

  // ================= 3. 父母（法门五第 1、2 条，第 119 张；宫位第 76 张） =================
  function findStar(pos, primary, fallback) {
    var gods = [primary, fallback];
    for (var gi = 0; gi < gods.length; gi++) {
      var scopes = [['year', 'month'], COLS];
      for (var si = 0; si < scopes.length; si++) {
        var scope = scopes[si];
        var found = pos.filter(function (p) {
          return p.shishen === gods[gi] && scope.indexOf(p.where) >= 0;
        });
        if (found.length) return { god: found.length ? gods[gi] : null, found: found, inYm: si === 0 };
      }
    }
    return { god: null, found: [], inYm: false };
  }

  function starPlacesTxt(found) {
    return found.map(function (p) { return POS_CN[p.where] + p.kind + p.gan; }).join('、');
  }

  function rootTxt(pillars, found) {
    var gans = Array.from(new Set(found.filter(function (p) { return p.kind === '天干'; })
      .map(function (p) { return p.gan; }))).sort();
    if (!gans.length) {
      return { plain: '这颗星只藏在地支里，不透天干，力道在暗处',
               basis: '这颗星只藏在地支的藏干里，天干上不透，力道在暗处，所以断语说它应得慢、应得隐' };
    }
    var rooted = gans.filter(function (g) { return ganRooted(pillars, g); });
    var unrooted = gans.filter(function (g) { return rooted.indexOf(g) < 0; });
    if (rooted.length === gans.length) {
      return { plain: '透出的' + gans.join('、') + '在地支里有根，星是坐实的，不是飘着的',
               basis: '透出的' + gans.join('、') + '在四个地支的藏干里找得到同字，星有根，所以断语说它是坐实的' };
    }
    if (rooted.length) {
      return { plain: '透出的星里' + rooted.join('、') + '有根、' + unrooted.join('、') + '无根，根气一半一半',
               basis: '透出的星里' + rooted.join('、') + '在地支藏干里有同字、' + unrooted.join('、') + '没有，根气一半一半，所以断语不把它说满' };
    }
    return { plain: '透出的' + gans.join('、') + '在地支里没有根，星飘在天干上，根基虚',
             basis: '透出的' + gans.join('、') + '在四个地支的藏干里找不到同字，星没有根，所以断语说它飘在天干上、根基虚' };
  }

  function moduleParents(pillars) {
    var pos = positions(pillars);
    var counts = godCounts(pillars);
    var fv = favor(pillars);
    var quadP = COLS.map(function (c) { return pillars[c]; }).join(' ');
    var tech = [], plain = [], basis = [], meta = [];

    var fa = findStar(pos, '偏财', '正财');
    var mo = findStar(pos, '正印', '偏印');
    tech.push('父母星定位（法门五第 1、2 条）：父看偏财、无偏财看正财，优先年月；母看正印、无正印看偏印，优先年月。');
    tech.push('父星：' + (fa.god ? '取' + fa.god + '，落在' + starPlacesTxt(fa.found) : '偏财、正财满盘不见') +
      '。母星：' + (mo.god ? '取' + mo.god + '，落在' + starPlacesTxt(mo.found) : '正印、偏印满盘不见') + '。');

    // ---- 父亲 ----
    if (!fa.god) {
      plain.push('父亲这一头先钉死：父星（偏财、正财）在你四柱 ' + quadP + ' 里满盘不见。跟父亲的缘分薄，助力指望不上，你这一生靠自己打出来。');
      basis.push('定法是父亲看偏财、没有偏财退看正财。把你四柱 ' + quadP + ' 的天干和每个地支的藏干逐个点完，偏财、正财一个都没有——看父的星不现，缘分没有先天的根，所以断薄、断助力指望不上');
      meta.push({ module: '父母', rule: '父星不现', source: '第119张法门五第1条', basis: basis[basis.length - 1], rings: 1, weak: true });
    } else {
      var faMain = fa.god === '偏财' ? '正位偏财' : '偏财不见，退看的正财';
      var faRoot = rootTxt(pillars, fa.found);
      if (fa.inYm) {
        plain.push('父亲这一头：看父的星是' + faMain + '，落在' + starPlacesTxt(fa.found) +
          '，旺衰账 ' + R.fmt1(fv.scores[fa.god]) + ' 分，正坐在年月父母宫里。跟父亲的缘分有根，不是飘着的。' + faRoot.plain + '。');
        basis.push('定法是父亲看偏财、年月优先。你取到的父星是' + fa.god + '，落在' + starPlacesTxt(fa.found) +
          '，旺衰账 ' + R.fmt1(fv.scores[fa.god]) + ' 分，年月两柱正是父母宫，星坐在父母宫里，所以断缘分有根。再看根气：' + faRoot.basis);
      } else {
        plain.push('父亲这一头：看父的星是' + faMain + '，落在' + starPlacesTxt(fa.found) +
          '，旺衰账 ' + R.fmt1(fv.scores[fa.god]) + ' 分，不在年月父母宫。跟父亲的缘分根基浅，聚少离多是常态。' + faRoot.plain + '。');
        basis.push('定法是父亲看偏财、年月优先。你取到的父星是' + fa.god + '，只落在' + starPlacesTxt(fa.found) +
          '，旺衰账 ' + R.fmt1(fv.scores[fa.god]) + ' 分，年月父母宫里没有它——星离父母宫远，所以断根基浅、聚少离多。再看根气：' + faRoot.basis);
      }
      meta.push({ module: '父母', rule: '父星定位', source: '第119张法门五第1条', basis: basis[basis.length - 1], rings: 2 });
      var faScore = fv.scores[fa.god];
      var faFirst = fa.found[0];
      var faSeat = POS_CN[faFirst.where] + faFirst.kind + faFirst.gan;
      if (fv.xi[fa.god]) {
        plain.push('父亲的助力说清：' + fa.god + '是你的喜神，站得住、用得上。这颗星首落' + faSeat + '，旺衰账 ' + R.fmt1(faScore) + ' 分，' + (faScore >= 4 ? '分量不轻' : '分量轻，帮得动但帮不大') + '。父亲这一头给你的助力是实打实的，家底、人脉、钱，关键时刻接得住。');
        basis.push('助力看喜忌：喜神是帮得动你、用得上的星。父星' + fa.god + '正是你的喜神，首落' + faSeat + '，旺衰账 ' + R.fmt1(faScore) + ' 分（' + (faScore >= 4 ? '分量不轻' : '分量轻') + '），这颗星在你盘里是帮身的，所以断父亲的助力实打实、接得住');
      } else {
        plain.push('父亲的助力说清：' + fa.god + '是你的忌神。这颗星首落' + faSeat + '，旺衰账 ' + R.fmt1(faScore) + ' 分，' + (faScore >= 4 ? '分量越重压得越狠' : '分量轻，压得有限') + '。父亲这一头给的助力有限，硬接还容易添压力，他的帮法和你要的不是一回事。');
        basis.push('助力看喜忌：忌神是帮不上你、还给你添压的星。父星' + fa.god + '正是你的忌神，首落' + faSeat + '，旺衰账 ' + R.fmt1(faScore) + ' 分（' + (faScore >= 4 ? '分量重，压力实' : '分量轻，压力虚') + '），这颗星在你盘里是耗身的，所以断父亲的助力有限、帮法对不上');
      }
      meta.push({ module: '父母', rule: '父星助力', source: '第119张法门五第1条',
                  basis: '助力按喜忌定为实现口径：' + basis[basis.length - 1], rings: 2 });
      var bijieYm = pos.filter(function (p) {
        return (p.where === 'year' || p.where === 'month') &&
          (p.shishen === '比肩' || p.shishen === '劫财') && p.kind === '天干';
      });
      var bijieDuo = isDuo(counts['比肩']) || isDuo(counts['劫财']);
      if (bijieYm.length || bijieDuo) {
        var whyF = [];
        if (bijieYm.length) {
          whyF.push('年月天干见' + bijieYm.map(function (p) {
            return POS_CN[p.where] + p.gan + '（' + p.shishen + '）';
          }).join('、'));
        }
        if (bijieDuo) whyF.push('比劫过「多」的门槛');
        plain.push('父缘有伤这一条占上了：' + whyF.join('、') + '，比劫压着父星（法门一克父的口径）。跟父亲聚少离多，缘分里带着伤，早离家、各过各的日子多。');
        basis.push('法门一的说法是比劫克财星，父星就是财星，比劫压上来伤的就是父星。你盘里' + whyF.join('、') +
          '，克父星的条件对上了，所以断父缘有伤、聚少离多。这一条只断缘分这一层');
        meta.push({ module: '父母', rule: '克父口径（缘分层）', source: '第119张法门一',
                    basis: basis[basis.length - 1] + '；只取缘分层断语，不下生死断', rings: 2 });
      }
    }

    // ---- 母亲 ----
    if (!mo.god) {
      plain.push('母亲这一头先钉死：母星（正印、偏印）在你四柱 ' + quadP + ' 里满盘不见。跟母亲的缘分薄，助力指望不上，凡事自己扛。');
      basis.push('定法是母亲看正印、没有正印退看偏印。把你四柱 ' + quadP + ' 的天干和每个地支的藏干逐个点完，正印、偏印一个都没有——看母的星不现，缘分没有先天的根，所以断薄、断助力指望不上');
      meta.push({ module: '父母', rule: '母星不现', source: '第119张法门五第2条', basis: basis[basis.length - 1], rings: 1, weak: true });
    } else {
      var moMain = mo.god === '正印' ? '正位正印' : '正印不见，退看的偏印';
      var moRoot = rootTxt(pillars, mo.found);
      if (mo.inYm) {
        plain.push('母亲这一头：看母的星是' + moMain + '，落在' + starPlacesTxt(mo.found) +
          '，旺衰账 ' + R.fmt1(fv.scores[mo.god]) + ' 分，正坐在年月父母宫里。跟母亲的缘分有根，母亲是你身后站着的人。' + moRoot.plain + '。');
        basis.push('定法是母亲看正印、年月优先。你取到的母星是' + mo.god + '，落在' + starPlacesTxt(mo.found) +
          '，旺衰账 ' + R.fmt1(fv.scores[mo.god]) + ' 分，年月两柱正是父母宫，星坐在父母宫里，所以断缘分有根。再看根气：' + moRoot.basis);
      } else {
        plain.push('母亲这一头：看母的星是' + moMain + '，落在' + starPlacesTxt(mo.found) +
          '，旺衰账 ' + R.fmt1(fv.scores[mo.god]) + ' 分，不在年月父母宫。跟母亲的缘分根基浅，聚少离多是常态。' + moRoot.plain + '。');
        basis.push('定法是母亲看正印、年月优先。你取到的母星是' + mo.god + '，只落在' + starPlacesTxt(mo.found) +
          '，旺衰账 ' + R.fmt1(fv.scores[mo.god]) + ' 分，年月父母宫里没有它——星离父母宫远，所以断根基浅、聚少离多。再看根气：' + moRoot.basis);
      }
      meta.push({ module: '父母', rule: '母星定位', source: '第119张法门五第2条', basis: basis[basis.length - 1], rings: 2 });
      var moScore = fv.scores[mo.god];
      var moFirst = mo.found[0];
      var moSeat = POS_CN[moFirst.where] + moFirst.kind + moFirst.gan;
      if (fv.xi[mo.god]) {
        plain.push('母亲的助力说清：' + mo.god + '是你的喜神。这颗星首落' + moSeat + '，旺衰账 ' + R.fmt1(moScore) + ' 分，' + (moScore >= 4 ? '分量不轻' : '分量轻，帮得动但帮不大') + '。母亲这一头给的助力是实打实的，操心、托底、贵人运，都从她这条线来。');
        basis.push('助力看喜忌：喜神是帮得动你、用得上的星。母星' + mo.god + '正是你的喜神，首落' + moSeat + '，旺衰账 ' + R.fmt1(moScore) + ' 分（' + (moScore >= 4 ? '分量不轻' : '分量轻') + '），这颗星在你盘里是帮身的，所以断母亲的助力实打实、托得住底');
      } else {
        plain.push('母亲的助力说清：' + mo.god + '是你的忌神。这颗星首落' + moSeat + '，旺衰账 ' + R.fmt1(moScore) + ' 分，' + (moScore >= 4 ? '分量越重压得越狠' : '分量轻，压得有限') + '。母亲这一头给的助力有限，她越想帮越容易帮倒忙，情分在，方法不对。');
        basis.push('助力看喜忌：忌神是帮不上你、还给你添压的星。母星' + mo.god + '正是你的忌神，首落' + moSeat + '，旺衰账 ' + R.fmt1(moScore) + ' 分（' + (moScore >= 4 ? '分量重，压力实' : '分量轻，压力虚') + '），这颗星在你盘里是耗身的，所以断母亲的助力有限、帮法对不上');
      }
      meta.push({ module: '父母', rule: '母星助力', source: '第119张法门五第2条',
                  basis: '助力按喜忌定为实现口径：' + basis[basis.length - 1], rings: 2 });
      var caiDuo = isDuo(counts['正财']) || isDuo(counts['偏财']);
      var ymCaiBranch = pos.some(function (p) {
        return (p.where === 'year' || p.where === 'month') && p.kind === '藏干' &&
          (p.shishen === '正财' || p.shishen === '偏财');
      });
      var caiStem = pos.some(function (p) {
        return p.kind === '天干' && (p.shishen === '正财' || p.shishen === '偏财');
      });
      if (caiDuo || (ymCaiBranch && caiStem)) {
        var whyM = caiDuo ? '财星过「多」的门槛' : '年月地支藏财、天干又透财';
        var caiTotal = fv.scores['正财'] + fv.scores['偏财'];
        plain.push('母缘有伤这一条占上了：' + whyM + '，财星旺衰账合计 ' + R.fmt1(caiTotal) + ' 分，压着母星' + mo.god + '（法门二伤母的口径）。跟母亲聚少离多，缘分里带着伤，母亲的事上你要多主动回去。');
        basis.push('法门二的说法是财星克印星，母星就是印星，财星压上来伤的就是母星。你盘里' + whyM +
          '，财星旺衰账合计 ' + R.fmt1(caiTotal) + ' 分，母星是' + mo.god + '，伤母星的条件对上了，所以断母缘有伤、聚少离多。这一条只断缘分这一层');
        meta.push({ module: '父母', rule: '伤母口径（缘分层）', source: '第119张法门二',
                    basis: basis[basis.length - 1] + '；只取缘分层断语，不下生死断', rings: 2 });
      }
    }

    // ---- 父母宫聚离 ----
    var yz = pillars.year.charAt(1), mz = pillars.month.charAt(1);
    var dmg = [], seenPair = {};
    [['year', yz], ['month', mz]].forEach(function (base) {
      COLS.forEach(function (c) {
        if (c === base[0]) return;
        badBetween(base[1], pillars[c].charAt(1)).forEach(function (t) {
          var key = [base[0], c].sort().join('|') + t;
          if (seenPair[key]) return;
          seenPair[key] = 1;
          dmg.push(POS_CN[base[0]] + base[1] + '与' + POS_CN[c] + pillars[c].charAt(1) + t);
        });
      });
    });
    dmg = Array.from(new Set(dmg)).sort();
    if (dmg.length) {
      plain.push('聚离最后一句钉死：父母宫不安——' + dmg.join('、') + '。跟长辈聚少离多，家里的事多奔波，你在父母身边的日子是掰着指头数的。');
      basis.push('聚离看父母宫本身：年月两柱是父母宫，你的年柱是' + pillars.year + '、月柱是' + pillars.month + '，年支' + yz + '、月支' + mz + '是宫的根。你盘里' +
        dmg.join('、') + '——宫被坏关系伤着，宫不安人就聚不齐，所以断聚少离多、家里事多奔波');
    } else {
      plain.push('聚离最后一句钉死：父母宫安稳，年支' + yz + '、月支' + mz + '跟日支' + pillars.day.charAt(1) + '、时支' + pillars.hour.charAt(1) + '不冲不穿。跟长辈聚多离少，家里这一块是稳的，根扎得住。');
      basis.push('聚离看父母宫本身：年月两柱是父母宫。把年柱' + pillars.year + '、月柱' + pillars.month +
        '跟日柱' + pillars.day + '、时柱' + pillars.hour + '逐对查过，年支' + yz + '、月支' + mz +
        '跟日支' + pillars.day.charAt(1) + '、时支' + pillars.hour.charAt(1) + '之间冲、穿、刑、绝一个没有，宫是安稳的，所以断聚多离少、根扎得住');
    }
    meta.push({ module: '父母', rule: '父母宫聚离', source: '第76张＋第60、63、64张', basis: basis[basis.length - 1], rings: 2 });
    return { tech: tech, plain: plain, basis: basis, meta: meta, father: fa.god, mother: mo.god };
  }

  // ================= 4. 健康（法门二健康疾病门，第 54、56 张；第 97 张） =================
  var ELEMENT_PARTS = {
    '木': '肝胆、眼睛、免疫系统',
    '火': '心脏、血液循环系统',
    '土': '脾胃、消化系统',
    '金': '呼吸系统、鼻喉、皮肤',
    '水': '肾、泌尿系统'
  };
  var COMBO_PARTS = {};
  [
    [['申', '亥'], '穿', '排泄系统、肝胆、腰部'],
    [['子', '未'], '穿', '心脏、血液循环、脾胃'],
    [['丑', '午'], '穿', '心脏、血液循环'],
    [['酉', '戌'], '穿', '肺、呼吸系统、皮肤'],
    [['卯', '辰'], '穿', '脾胃、消化系统'],
    [['寅', '巳'], '穿', '呼吸系统、肝胆、眼睛'],
    [['寅', '亥'], '合', '神经系统'],
    [['辰', '酉'], '合', '胆囊、脾胃'],
    [['寅', '酉'], '绝', '肝胆'],
    [['申', '卯'], '绝', '筋骨与出行安全'],
    [['子', '巳'], '绝', '心脏、血液循环'],
    [['午', '亥'], '绝', '心脏、血液循环']
  ].forEach(function (row) { COMBO_PARTS[pairKey(row[0][0], row[0][1])] = { rel: row[1], parts: row[2] }; });

  var EXTREME_HI = 0.40, EXTREME_LO = 0.05;

  function elementShares(pillars) {
    var ws = R.scoreWangshai(pillars);
    var totals = { '木': 0, '火': 0, '土': 0, '金': 0, '水': 0 };
    ws.ledger.forEach(function (e) { totals[GAN_WUXING[GAN.indexOf(e['干'])]] += e['得分']; });
    var total = WUXING.reduce(function (s, w) { return s + totals[w]; }, 0);
    var out = {};
    WUXING.forEach(function (w) {
      out[w] = total <= 0 ? 0.0 : Math.round((totals[w] / total) * 10000) / 10000;
    });
    return out;
  }

  function extremeDegree(w, kind, share, dmWx, quad) {
    var deg;
    if (kind === '极旺') {
      deg = share >= 0.55 ? '压倒性地旺，占了全盘 ' + pct0(share * 100) + '%，其余四行都被它压着'
                          : '明显偏旺，占全盘 ' + pct0(share * 100) + '%';
    } else {
      deg = share <= 0.0 ? '在你四柱 ' + quad + ' 里一个字都找不出来，占全盘 0%，这一行是断档的'
                         : '只剩 ' + pct0(share * 100) + '% 的影子，等于有名无实';
    }
    if (w === dmWx) {
      deg += kind === '极弱' ? '；弱的正是你日主的本行，底子先天就带这一课'
                             : '；旺的正是你日主的本行，是底子里的主气';
    }
    return deg;
  }

  function moduleHealth(pillars, currentYear) {
    var quadH = COLS.map(function (c) { return pillars[c]; }).join(' ');
    if (currentYear === undefined || currentYear === null) currentYear = new Date().getFullYear();
    var dmWx = GAN_WUXING[GAN.indexOf(pillars.day.charAt(0))];
    var shares = elementShares(pillars);
    var extremes = [];
    WUXING.forEach(function (w) {
      if (shares[w] >= EXTREME_HI) extremes.push([w, '极旺']);
      else if (shares[w] <= EXTREME_LO) extremes.push([w, '极弱']);
    });
    var zhis = COLS.map(function (c) { return pillars[c].charAt(1); });
    var combos = [], seenPairs = {};
    for (var i = 0; i < COLS.length; i++) {
      for (var j = i + 1; j < COLS.length; j++) {
        var key = pairKey(zhis[i], zhis[j]);
        if (has(COMBO_PARTS, key) && !seenPairs[key]) {
          seenPairs[key] = 1;
          var cp = COMBO_PARTS[key];
          combos.push([zhis[i], zhis[j], cp.rel, cp.parts,
            POS_CN[COLS[i]] + pillars[COLS[i]] + '、' + POS_CN[COLS[j]] + pillars[COLS[j]]]);
        }
      }
    }

    var tech = [], plain = [], basis = [], meta = [];
    var sharesTxt = WUXING.map(function (w) { return w + ' ' + pct0(shares[w] * 100) + '%'; }).join('、');
    tech.push(HEALTH_DISCLAIMER);
    tech.push('五行力量占比（旺衰账本逐干汇总，实现口径）：' + sharesTxt + '。极旺线 ≥40%，极弱线 ≤5%。');
    if (extremes.length) {
      tech.push('通道一命中：' + extremes.map(function (x) {
        return x[0] + x[1] + '对应' + ELEMENT_PARTS[x[0]];
      }).join('、') + '。');
    } else {
      tech.push('通道一：没有一行够上极旺或极弱。');
    }
    if (combos.length) {
      tech.push('通道二命中：' + combos.map(function (cb) {
        return cb[0] + cb[1] + cb[2] + '对应' + cb[3];
      }).join('、') + '。');
    } else {
      tech.push('通道二：特殊组合一个没占上。');
    }

    extremes.forEach(function (x) {
      var w = x[0], kind = x[1];
      plain.push('底子先说：' + w + '行' + kind + '，' + extremeDegree(w, kind, shares[w], dmWx, quadH) +
        '。课上对应的部位是' + ELEMENT_PARTS[w] + '——这一块就是你身体的' +
        (kind === '极旺' ? '负担' : '薄弱') + '位，常年留意，过了四十更要上心。' + HEALTH_TAIL);
      basis.push('课上的说法是：五行哪一行偏到极端，它对应的脏腑部位就先出问题。你盘里' + w + '行占 ' +
        pct0(shares[w] * 100) + '%，' + (kind === '极旺' ? '旺到压住其余四行' : (shares[w] <= 0 ? '弱到断档，你四柱 ' + quadH + ' 里这一行一个字都没有' : '弱到几乎断档')) +
        '，过了' + (kind === '极旺' ? '极旺线 40%' : '极弱线 5%') + '这条线，所以点名' +
        ELEMENT_PARTS[w] + '这一块常年留意。这是课上的对应说法，不是诊断');
      meta.push({ module: '健康', rule: '通道一·' + w + kind, source: '第54张法门二＋第97张',
                  basis: basis[basis.length - 1] + '；只取部位对应，不取病名', rings: 2 });
    });
    combos.forEach(function (cb) {
      var a = cb[0], b = cb[1], rel = cb[2], parts = cb[3], where = cb[4];
      plain.push('组合再点一条：' + where + '，' + a + b + rel + '。课上对应的部位是' + parts +
        '，这一块多留意。' + HEALTH_TAIL);
      basis.push('课上的说法是：地支之间成' + rel + '，对应的部位跟着受牵连。你盘里' + where +
        '，正好成' + rel + '，所以点名' + parts + '这一块多留意。这是课上的对应说法，不是诊断');
      meta.push({ module: '健康', rule: '通道二·' + a + b + rel, source: '第56张法门二',
                  basis: basis[basis.length - 1] + '；只取部位对应，不取病名', rings: 2 });
    });
    if (!extremes.length && !combos.length) {
      plain.push('身体这一层盘里没点出病位：五行占比是' + sharesTxt +
        '，没有一行冲到极端，特殊组合也没占上。没点出来就是好事，照常吃睡，别自己吓自己。' + HEALTH_TAIL);
      basis.push('查法有两条：先按旺衰账把五行占比算出来，你盘里是' + sharesTxt +
        '，没有一行到极端线；再把四个地支两两的穿、合、绝逐对查完，一个没对上。两条通道都没点出病位，所以说照常保养就行。这是课上的对应说法，不是诊断');
      meta.push({ module: '健康', rule: '通道全检', source: '第54、56张法门二', basis: basis[basis.length - 1], rings: 1, weak: true });
    }

    var gz = yearGanzhi(currentYear);
    var yw = GAN_WUXING[GAN.indexOf(gz.charAt(0))];
    var hitExt = extremes.filter(function (x) { return x[0] === yw; });
    if (hitExt.length) {
      var kinds = hitExt.map(function (x) { return x[1]; }).join('、');
      plain.push('今年（' + currentYear + ' 年，' + gz + '年）再点一句，对着你四柱 ' + quadH + ' 看：流年天干是' + gz.charAt(0) +
        '，属' + yw + '行，正撞上你盘里' + kinds + '的' + yw + '行。对应部位——' + ELEMENT_PARTS[yw] +
        '——今年格外要留意，体检别拖。' + HEALTH_TAIL);
      basis.push('引动的定法是：流年的天干五行是这一年的主气。你盘里' + yw + '行是' + kinds +
        '（占 ' + pct0(shares[yw] * 100) + '%），' + currentYear + ' 年是' + gz + '年，天干' + gz.charAt(0) +
        '属' + yw + '行，正好跟你盘里的极端行撞上——这一年这一行被流年顶起来，所以断对应部位' +
        ELEMENT_PARTS[yw] + '今年格外留意。你全盘的账是：' + sharesTxt + '。这是课上的对应说法，不是诊断');
      meta.push({ module: '健康', rule: '今年引动', source: '第54张法门二',
                  basis: '流年天干五行引动为实现口径：' + basis[basis.length - 1], rings: 2 });
    } else {
      var extTxt = extremes.map(function (x) { return x[0] + x[1]; }).join('、');
      plain.push('今年（' + currentYear + ' 年，' + gz + '年）再点一句：流年属' + yw + '行，不撞你盘里的极端位（' +
        (extTxt || '本盘无极端位') + '）。今年没有额外加压的一行，底子那几条照旧留意就行。你全盘的账是：' + sharesTxt + '。' + HEALTH_TAIL);
      basis.push('引动的定法是：流年的天干五行是这一年的主气。' + currentYear + ' 年是' + gz +
        '年，天干属' + yw + '行；你盘里的极端位是' + (extTxt || '无（本盘没有极端位）') +
        '，两边不是同一行，流年顶的不是你的极端位，所以断今年没有额外加压。你全盘的账是：' + sharesTxt + '。这是课上的对应说法，不是诊断');
      meta.push({ module: '健康', rule: '今年引动', source: '第54张法门二',
                  basis: '流年天干五行引动为实现口径：' + basis[basis.length - 1], rings: 2 });
    }
    return { tech: tech, plain: plain, basis: basis, meta: meta,
             extremes: extremes, combos: combos.map(function (cb) { return [cb[0], cb[1], cb[2]]; }),
             shares: shares };
  }

  // ================= 入口 =================
  function runSections2(pan, currentYear) {
    var pillars = pan.pillars;
    var gender = pan.input.gender;
    var steps = (pan.dayun && pan.dayun.steps) || [];
    var kongwang = pan.kongwang || {};
    var nayinWx = null;
    var ny = pan.columns && pan.columns.year && pan.columns.year.nayin;
    if (ny) nayinWx = ny.charAt(ny.length - 1);
    return {
      shensha: moduleShensha(pillars, kongwang, gender, nayinWx),
      children: moduleChildren(pillars, gender, steps, kongwang),
      parents: moduleParents(pillars),
      health: moduleHealth(pillars, currentYear)
    };
  }

  return {
    runSections2: runSections2,
    moduleShensha: moduleShensha, moduleChildren: moduleChildren,
    moduleParents: moduleParents, moduleHealth: moduleHealth,
    HEALTH_DISCLAIMER: HEALTH_DISCLAIMER
  };
});
