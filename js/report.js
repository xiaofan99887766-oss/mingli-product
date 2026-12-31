/* 命理产品 · 报告生成与硬约束校验（JS 移植版）
 * 与 Python 版（src/report/generate.py + validate.py）逐项同口径：
 * 每章三层——原文（技术口径）、【大白话】断语层、【依据】层（每条断语逐行
 * 紧跟一段完整大白话依据：哪颗星、落哪个宫、跟谁合冲刑害、哪步运哪一年
 * 引动，所以才下这个断）。依据只讲盘面事实，不出现张号与方法论字样；
 * 出处只进元数据（generateWithMeta），页面不渲染。
 * 校验器与 validate.py 同口径：(a) 年份/干支/大运区间、(b) 禁忌词、
 * (c) 健康声明、(d) 缺章、(e) 重复段落、(f) 大白话层完整、(g) hedging、
 * (i) 依据层配对与事实核查、(j) 必出断语、(k) 必出项元数据抽检、
 * (l) 流程完整性、(m) 财富档位词门禁（meta 感知）、(n) 档位矛盾（meta 感知）、
 * (o) 异盘差异、(p) 全盘印证环数（meta 传入时查 rings≥2 或 weak 豁免）、
 * (h) 合盘校验、问答校验沿用 (i) 编号。
 * generate 的 sampleTag 参数默认与 Python 版逐字一致（校验对拍用），网站调用时可传空串。
 */
;(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./engine.js'), require('./rules.js'), require('./sections2.js'));
  } else {
    root.MingliReport = factory(root.MingliEngine, root.MingliRules, root.MingliSections2);
  }
})(typeof self !== 'undefined' ? self : this, function (E, R, S2) {
  'use strict';
  var GAN = E.GAN, ZHI = E.ZHI, pyRound = E._pyRound;

  var HEALTH_DISCLAIMER = '以上为命理对应说法，不是医学诊断；如有身体不适，请以正规医疗机构的意见为准。';
  var PENDING = '（规则待补：本章所需规则尚未定版，本期不作断语。）';
  var PLAIN_MARK = '【大白话】';
  var BASIS_MARK = '【依据】';
  var CHAPTERS = ['产品信息', '出厂配置', '神煞', '能量补给说明', '身体保养手册', '学业事业使用说明',
    '财务使用守则', '感情使用说明', '桃花说明', '子女说明', '家庭关系说明', '六亲说明',
    '人生阶段路线图', '关键年份提醒', '故障预警', '一页纸总结'];
  var HEPAN_CHAPTERS = ['合盘总断', '日干关系', '婚姻宫对撞', '配偶星互照', '喜用互补', '桃花互涉'];
  var TEN_GODS = ['比肩', '劫财', '食神', '伤官', '偏财', '正财', '偏印', '正印', '偏官', '正官'];

  function fmt1(x) { return (pyRound(x * 10) / 10).toFixed(1); } // 对应 Python "%.1f"（半偶舍入）
  function yearGanzhi(y) {
    var idx = ((y - 4) % 60 + 60) % 60;
    return GAN[idx % 10] + ZHI[idx % 12];
  }
  // 存疑提示原文层净化：去掉排盘口径/配置字样，只留对用户有意义的事实
  function sanitizeFlagDetail(d) {
    return d.replace(/（当前 zi_rule=[^）]*）/g, '')
            .replace(/（zi_rule=[^）]*）/g, '')
            .replace(/（<=\d+）/g, '')
            .replace(/按定版口径/g, '')
            .replace(/两口径时柱不同/g, '两种算法时柱不同');
  }
  function flagPlain(f, pan) {
    var t = f.type;
    if (t === '双口径时柱不一致') {
      return '存疑提示【双口径时柱不一致】出生时间按两种算法落在两个时辰上：钟表时间排出的时柱是' +
        pan.clock_pillars.hour + '，按太阳位置排出的时柱是' + pan.pillars.hour +
        '。时柱管子女和晚年，这一位先跟家人把出生时间核准，再往下看。';
    }
    if (t === '时辰边界存疑') return '存疑提示【时辰边界存疑】出生时间卡在两个时辰的交界边上，差几分钟时柱就换一个。这一位先跟家人核准，再往下看。';
    if (t === '节气交界存疑') return '存疑提示【节气交界存疑】出生时间卡在节气交接的边上，差几分钟月柱、年柱就换。这一位先跟家人核准，再往下看。';
    if (t === '晚子时') return '存疑提示【晚子时】出生在半夜十一点之后，这个时间段最容易记错、记混。先跟家人核准出生时间，再往下看。';
    return '存疑提示【' + t + '】' + f.detail;
  }

  function buildSections(pan, codename, opts) {
    opts = opts || {};
    var sampleTag = (opts.sampleTag !== undefined) ? opts.sampleTag : '（虚构测试盘）';
    var pillars = pan.pillars;
    var dm = pan.day_master;
    var steps = R.runSteps(pillars);
    var ws = steps[0].result;
    var intent = steps[1].result;
    var ratio = ws.same_party_ratio;
    var band = ws.band, verdict = ws.verdict, totals = ws.totals;
    var ds = R.runDuanshi(pan);
    var s2 = S2.runSections2(pan);
    var fv = R.favorDuanshi(pillars);
    var secs = [];
    function sec(title, tech, plain, basis) { secs.push({ title: title, tech: tech, plain: plain, basis: basis || [] }); }
    var t, p, b;

    // 产品信息（导读章，依据层豁免——Python 版仍带一条依据）
    t = []; p = [];
    t.push('- 代号：' + codename + sampleTag);
    t.push('- 性别：' + (pan.input.gender === 'M' ? '男' : '女'));
    t.push('- 出生（构造输入，北京时间）：' + pan.input.clock_time);
    t.push('- 八字：' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour);
    t.push('- 日主：' + dm);
    t.push('- 出厂一句话：日主' + dm + '，旺衰分档「' + band + '」，帮身与耗身的力量对比见出厂配置。');
    if (pan.flags.length) {
      t.push('- 特别注明：本盘有存疑提示（' + pan.flags.map(function (f) { return f.type; }).join('、') + '），相关柱位请先核实再往下断，详见故障预警。');
    }
    p.push('这份报告看的是' + codename + '的盘。先看人，再看钱，再看干活的路，最后看感情，一章一章往下走。每一章都是上面摆数、下面说人话，看不懂上面就直接看下面。');
    sec('产品信息', t, p,
      ['因为这一份看的就是这个盘：四柱是' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour + '、日主是' + dm + '，所以报告按先看人、再看钱、再看干活的路、最后看感情的顺序，一章一章往下走']);

    // 出厂配置
    t = []; p = []; b = [];
    t.push('帮身（印、比劫）合计 ' + fmt1(totals['同党']) + ' 分，耗身（食伤、财、官杀）合计 ' + fmt1(totals['异党']) + ' 分，同党占比 ' + fmt1(ratio * 100) + '%，定档' + band + '。');
    var mb = pan.columns.month.canggan[0];
    t.push('月令（' + pillars.month + '）本气为' + mb.gan + '（' + R.shishen(dm, mb.gan) + '），是全盘力量最重的一位，先看它站哪边。');
    function top2(party) {
      var es = ws.ledger.map(function (e, idx) { return [e, idx]; }).filter(function (pr) { return pr[0]['党'] === party; });
      es.sort(function (a, c) { return (c[0]['得分'] - a[0]['得分']) || (a[1] - c[1]); });
      return es.slice(0, 2).map(function (pr) { return pr[0]; });
    }
    function item(e) { return e['来源'] + e['干'] + '（' + e['十神'] + '，' + fmt1(e['得分']) + ' 分）'; }
    t.push('天赋件（帮身最重的两处）：' + top2('同党').map(item).join('；') + '。');
    t.push('短板件（耗身最重的两处）：' + top2('异党').map(item).join('；') + '。');
    t.push('日干意向：日主' + dm + '为' + intent.day_gan_yinyang + '，意向' + intent.intent + '；合的对象是' + intent.he_partner + '（' + intent.partner_shishen + '），' +
      (intent.he_to ? ('天干已合到，位置在' + intent.partner_visible_in_stems.join('、')) : '天干未见合到，只在结构上有这个意向') + '。');
    if (intent.contended_by.length) {
      t.push('注意：合的对象同时被' + intent.contended_by.map(function (c) { return c.gan; }).join('、') + '争合，合到的东西有人抢，先看能不能留住。');
    }
    p.push('旺衰定档给你钉死：' + band + '。同党占比 ' + fmt1(ratio * 100) + '%——帮你的力量占多少、耗你的力量占多少，账摆在这儿，定档照这个下。');
    b.push('因为旺衰就看帮身和耗身两边的账：帮身（印、比劫）合计 ' + fmt1(totals['同党']) + ' 分、耗身（食伤、财、官杀）合计 ' + fmt1(totals['异党']) + ' 分，同党占比 ' + fmt1(ratio * 100) + '%，落在「' + band + '」这一档的刻度上，所以旺衰定档照这个下');
    ['rizhu', 'xingge', 'zhiduan', 'month', 'lu'].forEach(function (k) {
      t = t.concat(ds[k].tech); p = p.concat(ds[k].plain); b = b.concat(ds[k].basis);
    });
    sec('出厂配置', t, p, b);

    // 神煞（四板块·通行查表，sections2）
    sec('神煞', s2.shensha.tech, s2.shensha.plain, s2.shensha.basis);

    // 能量补给说明
    t = []; p = []; b = [];
    var xiNames = TEN_GODS.filter(function (g) { return fv.xi[g]; }).join('、');
    var jiNames = TEN_GODS.filter(function (g) { return fv.ji[g]; }).join('、');
    var plainEnergy;
    if (verdict === '身弱') {
      t.push('判定身弱：补的方向是印（生身）和比劫（帮身），这两类是喜神；财、官杀、食伤再多也是耗，先紧着补身，别反着来。');
      plainEnergy = '补的方向钉死：你定档' + band + '，喜用神是' + xiNames + '，补给就往这几位上靠；忌神是' + jiNames + '，再多也是耗。顺序不能反——先补身，再谈赚钱和升官。身没起来，财官全是压你的石头。';
    } else if (verdict === '身强') {
      t.push('判定身强：泄与克的方向是喜神——食伤（发挥）、财（求取）、官杀（约束）都用得上；印和比劫再加就是过旺，反成负担。');
      plainEnergy = '补的方向钉死：你定档' + band + '，不缺补，缺出口。你的喜用神是' + xiNames + '——发挥、求取、约束都从这几位上走；忌神是' + jiNames + '，再往上加就是添堵。';
    } else {
      t.push('判定中和（' + band + '）：两边力量接近，喜忌不走极端，具体取向要结合大运走到哪边再定，本期先标方向，不下死结论。');
      plainEnergy = '你这盘定档' + band + '、两边接近，不走极端。喜用神先记下：' + xiNames + '。补的方向跟着运走：哪步运帮哪边，就往哪边使劲。运变了，人就得跟着变。';
    }
    p.push(plainEnergy);
    b.push('因为你的喜用神定在' + xiNames + '这几位上，喜忌是按旺衰定档' + band + '推出来的：身' + (fv.strong ? '强' : '弱') + '的人补什么、忌什么，方向由喜用神说了算，所以补给方向照这个下');
    t = t.concat(ds.zhifa.tech); p = p.concat(ds.zhifa.plain); b = b.concat(ds.zhifa.basis);
    t.push('具体养法细则' + PENDING);
    sec('能量补给说明', t, p, b);

    var dom = R.runDomains(pan, ds, s2);

    // 身体保养手册（四板块·法门二双通道＋健康域深化分项）
    sec('身体保养手册', s2.health.tech.concat(dom.health_extra.tech),
      s2.health.plain.concat(dom.health_extra.plain), s2.health.basis.concat(dom.health_extra.basis));

    // 学业事业（断事＋事业域深化分项） / 财务 / 感情（桃花行移出，独立成桃花章）
    sec('学业事业使用说明', ds.career.tech.concat(dom.career_extra.tech),
      ds.career.plain.concat(dom.career_extra.plain), ds.career.basis.concat(dom.career_extra.basis));
    sec('财务使用守则', ds.wealth.tech, ds.wealth.plain, ds.wealth.basis);
    var marPairs = ds.marriage.plain.map(function (p2, i2) { return [p2, ds.marriage.basis[i2]]; })
      .filter(function (pr) { return pr[0].indexOf('桃花') !== 0; });
    sec('感情使用说明', ds.marriage.tech,
      marPairs.map(function (pr) { return pr[0]; }), marPairs.map(function (pr) { return pr[1]; }));

    // 桃花（独立成域）
    sec('桃花说明', dom.taohua.tech, dom.taohua.plain, dom.taohua.basis);

    // 子女（四板块＋子女域深化分项） / 家庭（父母兄弟＋家宅＋聚离） / 六亲（逐亲定位＋克应）
    sec('子女说明', s2.children.tech.concat(dom.children_extra.tech),
      s2.children.plain.concat(dom.children_extra.plain), s2.children.basis.concat(dom.children_extra.basis));
    sec('家庭关系说明', dom.family.tech, dom.family.plain, dom.family.basis);
    sec('六亲说明', dom.liuqin.tech, dom.liuqin.plain, dom.liuqin.basis);

    // 人生阶段路线图
    t = []; p = []; b = [];
    var info = pan.dayun.info;
    t.push('大运' + info.direction + '，' + info.qiyun_age_years + ' 岁 ' + info.qiyun_age_months + ' 个月起运（' + info.start_date + ' 起）。');
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    t.push('出生年份 ' + birthYear + ' 年（' + yearGanzhi(birthYear) + '年）。');
    var stepsList = pan.dayun.steps;
    function stepEnd(i) { return (i + 1 < stepsList.length) ? stepsList[i + 1].start_year - 1 : stepsList[i].start_year + 9; }
    t.push('每步大运的财运标记：');
    var marksByPillar = {};
    ds.dayun_marks.forEach(function (mk) { marksByPillar[mk.pillar] = mk; });
    stepsList.forEach(function (s, i) {
      var mk = marksByPillar[s.pillar];
      t.push('- ' + s.start_year + ' 年至 ' + stepEnd(i) + ' 年：' + s.pillar + ' 运，天干为' + mk.stem_god + '，地支本气为' + mk.branch_god +
        (mk.tags.length ? '，标记：' + mk.tags.join('、') : '') + '。');
    });
    t.push('每步大运的吉凶细断' + PENDING);
    var stepYears = {};
    stepsList.forEach(function (s, i) { stepYears[s.pillar] = [s.start_year, stepEnd(i)]; });
    function fmtSteps(ms) {
      return ms.map(function (mk) { return mk.pillar + '运（' + stepYears[mk.pillar][0] + ' 年至 ' + stepYears[mk.pillar][1] + ' 年）'; }).join('、');
    }
    function godsOf(ms) {
      return ms.map(function (mk) { return mk.pillar + '运天干' + mk.stem_god + '、地支本气' + mk.branch_god; }).join('；');
    }
    function markBasis(ms, tag) {
      var parts = ms.map(function (mk) { return mk.pillar + '运天干是' + mk.stem_god + '、地支本气是' + mk.branch_god; });
      return '因为财运标记是逐运对出来的：' + parts.join('；') + '，这几步运干或支本气带上了对应的星，又跟你身' + (fv.strong ? '强' : '弱') + '的底子对上，所以标「' + tag + '」的运就是这几步';
    }
    var hi = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财运高点') >= 0; });
    var press = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财来压身') >= 0; });
    var steal = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('防比劫分财') >= 0; });
    var store = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('补身蓄力') >= 0; });
    if (hi.length) {
      p.push('财运的高点钉死在：' + fmtSteps(hi) + '。这几步的运是这样：' + godsOf(hi) + '——财星进运，身又任得起，是真往上走的运，劲往赚钱上使。');
      b.push(markBasis(hi, '财运高点'));
    }
    if (press.length) {
      p.push('要守的运钉死在：' + fmtSteps(press) + '。这几步的运是这样：' + godsOf(press) + '——财星进运，身担不动，钱来找你留不住，还容易因财生事。守住，不贪大，不担保，不借钱给人。');
      b.push(markBasis(press, '财来压身'));
    }
    if (steal.length) {
      p.push('防分财的运钉死在：' + fmtSteps(steal) + '。这几步的运是这样：' + godsOf(steal) + '——比劫进运，钱容易被分、被借、被合伙人拿走。这几步合伙先小人后君子，账目当面算清。');
      b.push(markBasis(steal, '防比劫分财'));
    }
    if (store.length && !fv.strong) {
      p.push('补身蓄力的运在：' + fmtSteps(store) + '。这几步的运是这样：' + godsOf(store) + '——印和比劫进运，不主赚钱，主立身：读书、攒人脉、练本事，后面的财运靠这几步垫底。');
      b.push(markBasis(store, '补身蓄力'));
    }
    if (!hi.length && !press.length && !steal.length && !(store.length && !fv.strong)) {
      p.push('财运在运里没有特别的高点和坑：十步大运逐个看过，财星、比劫、印星都没有成标记的进出。钱这件事，你靠原局的底子走，不靠运的起伏。');
      b.push('因为八步大运逐个对过：运干和支本气里，财星、比劫、印星都没有成标记的进出，所以财运在运里下「无高点无坑」这一断');
    }
    p.push('你大运' + info.direction + '、' + info.qiyun_age_years + ' 岁起运，一步运十年。换运的年份是关口，提前一年做准备，别等运到门口才转身。');
    b.push('因为大运一步管十年，' + info.start_date + '起运、' + stepsList.slice(0, 3).map(function (s) { return s.pillar + '运' + s.start_year + '年起'; }).join('、') + '，每步的起止年份都摆在上面，换运那一年就是换挡的关口，所以这一条照大运的步子下');
    sec('人生阶段路线图', t, p, b);

    // 关键年份提醒（结构章，依据层豁免——Python 版仍带一条依据）
    t = ['换运年份是结构上的关口，先把年份与干支摆准，吉凶断语待规则定版：'];
    stepsList.forEach(function (s) {
      t.push('- ' + s.start_year + ' 年（' + yearGanzhi(s.start_year) + '年）：进入 ' + s.pillar + ' 运。');
    });
    sec('关键年份提醒', t,
      ['换运年就是换挡年。新运进门的第一年，事多、变动多、人容易乱。上面这几个年份提前标出来：到点先稳住，再发力，别在换挡的年份下重注、签长约。'],
      ['因为换运的年份就是每步大运的起步年份：' + stepsList.map(function (s) { return s.start_year + '年进' + s.pillar + '运'; }).join('、') + '，新运在这些年份进门、旧运在这些年份交班，所以这些年份单列出来当关口']);

    // 故障预警
    t = []; p = []; b = [];
    if (pan.flags.length) {
      pan.flags.forEach(function (f) { t.push('- 存疑提示【' + f.type + '】' + sanitizeFlagDetail(f.detail)); });
    } else {
      t.push('- 排盘层无存疑提示：双口径一致、未临节气与时辰边界。');
    }
    ['qisha', 'kongwang', 'jishen', 'hanzao', 'risk'].forEach(function (k) { t = t.concat(ds[k].tech); });
    if (pan.flags.length) {
      pan.flags.forEach(function (f) {
        p.push(flagPlain(f, pan));
        b.push('因为排盘层对' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour + '这四柱标了这条存疑：' + f.type + '，所以这一位先核准再往下断，依据就是存疑本身');
      });
    } else {
      p.push('排盘这一层没有要打问号的地方：两种算法排出来的四柱一致，出生时间不卡节气、不卡时辰交界。盘是实打实的，往下断不用留手。');
      b.push('因为两种算法排出的四柱都是' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour + '，一字不差，出生时间又不卡节气和时辰交界，所以排盘层下「无存疑」这一断');
    }
    ['qisha', 'kongwang', 'jishen', 'hanzao', 'risk'].forEach(function (k) {
      p = p.concat(ds[k].plain); b = b.concat(ds[k].basis);
    });
    sec('故障预警', t, p, b);

    // 一页纸总结
    t = []; p = []; b = [];
    t.push('日主' + dm + '，' + band + '（同党占比 ' + fmt1(ratio * 100) + '%，' + verdict + '）。意向' + intent.intent + '，对象' + intent.he_partner +
      (intent.he_to ? '已合到' : '未合到') + '。大运' + info.direction + '，当前所行阶段见路线图。本报告只含已定版规则的结论，标「规则待补」的章节宁可空着，也不编。');
    var wsum = ds.wealth.summary, msum = ds.marriage.summary;
    var wealthLine;
    if (wsum.cai_is_ji) wealthLine = '财这一块：财官是忌神，钱来得费劲、留不住，先守后攻';
    else if (wsum['case'] === '身强财旺') wealthLine = '财这一块：身财两停，量级定档' + (wsum.tier || '工薪级');
    else if (wsum['case']) wealthLine = '财这一块：对上「' + wsum['case'] + '」，量级定档' + (wsum.tier || '工薪级');
    else wealthLine = '财这一块：量级定档' + (wsum.tier || '工薪级') + '，三得道占 ' + wsum.dedao.length + ' 条';
    var career1 = ds.career.hits.length ? ds.career.hits[0][0] : '课上速断未给方向';
    var nail = fv.strong
      ? '记住一句：身够硬，往外打。财官都用得上，就怕比劫来分、就怕贪多嚼不烂。'
      : '记住一句：先补身，再担财。身没起来之前，财官全是压力，不是机会。';
    p.push(dm + E.GAN_WUXING[E.GAN.indexOf(dm)] + '日主，「' + ds.rizhu['称号'] + '」的底子。旺衰定档' + band + '。' +
      wealthLine + '。感情这一块：' + msum.case5 + '，缘分定' + msum.zaowan + '。事业走' + career1 + '的路。' + nail);
    b.push('因为一页纸只汇总前面钉死的结论：四柱' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour + '、日主' + dm + '定档' + band + '，财的量级定档' + (wsum.tier || '工薪级') + '，姻缘五种情况是' + msum.case5 + '、早晚定' + msum.zaowan + '，事业首选是' + career1 + '——每条在各章都有盘面依据摆着，所以总结照这个下');
    sec('一页纸总结', t, p, b);

    return secs;
  }

  function renderSections(secs) {
    var L = [];
    secs.forEach(function (s) {
      L.push('## ' + s.title);
      L.push('');
      s.tech.forEach(function (ln) { L.push(ln); });
      L.push(PLAIN_MARK);
      var basis = s.basis || [];
      s.plain.forEach(function (ln, i) {
        L.push(ln);
        if (i < basis.length && basis[i]) L.push('依据：' + basis[i]);
      });
      L.push('');
    });
    return L;
  }

  // 出处张号与实现口径只存后台 meta，不进给客户看的正文（2026-12-31 用户定：直接说答案、说依据）
  function scrubOut(text) {
    return text
      .replace(/（[^）]*第[0-9、，,·・\-–—~～\s]+张[^）]*）/g, '')
      .replace(/（实现口径：[^）]*）/g, '')
      .replace(/（实现口径）/g, '');
  }

  function generate(pan, codename, opts) {
    var L = ['# 人生说明书 · ' + codename, ''];
    return scrubOut(L.concat(renderSections(buildSections(pan, codename, opts))).join('\n'));
  }

  function generateWithMeta(pan, codename, opts) {
    var ds = R.runDuanshi(pan);
    var s2 = S2.runSections2(pan);
    var dom = R.runDomains(pan, ds, s2);
    var hits = [];
    Object.keys(ds).forEach(function (k) {
      if (k === 'family' || k === 'children') return; // 六亲域已含其 meta，避免重复计
      var m = ds[k];
      if (m && typeof m === 'object' && !Array.isArray(m) && m.meta) hits = hits.concat(m.meta);
    });
    ['shensha', 'children', 'health'].forEach(function (k) {
      if (s2[k] && s2[k].meta) hits = hits.concat(s2[k].meta);
    });
    ['career_extra', 'taohua', 'children_extra', 'health_extra', 'family', 'liuqin'].forEach(function (k) {
      if (dom[k] && dom[k].meta) hits = hits.concat(dom[k].meta);
    });
    var meta = { codename: codename, hits: hits, marriage: ds.marriage.summary, wealth: ds.wealth.summary };
    return { text: generate(pan, codename, opts), meta: meta };
  }

  // ---------------- 主题分册 ----------------
  var BOOKS = {
    full: { title: '综合命书', chapters: null },
    love: { title: '恋爱婚姻册', chapters: ['产品信息', '感情使用说明', '桃花说明', '家庭关系说明', '六亲说明', '关键年份提醒', '人生阶段路线图', '一页纸总结'] },
    career: { title: '事业册', chapters: ['产品信息', '出厂配置', '学业事业使用说明', '人生阶段路线图', '关键年份提醒', '故障预警', '一页纸总结'] },
    wealth: { title: '财运册', chapters: ['产品信息', '出厂配置', '能量补给说明', '财务使用守则', '人生阶段路线图', '关键年份提醒', '一页纸总结'] },
    annual: { title: '流年运势册', chapters: ['产品信息', '人生阶段路线图', '关键年份提醒', '故障预警', '能量补给说明', '一页纸总结'] },
    hepan: { title: '合盘册', dual: true, chapters: HEPAN_CHAPTERS }
  };
  var BOOK_ORDER = ['full', 'love', 'career', 'wealth', 'annual', 'hepan'];

  function splitSections(fullText) {
    var secs = {}, order = [];
    var parts = fullText.split(/^## /m);
    parts.slice(1).forEach(function (pt) {
      var nl = pt.indexOf('\n');
      var title = pt.slice(0, nl).trim();
      secs[title] = pt.slice(nl + 1).replace(/^\n+/, '').replace(/\s+$/, '');
      order.push(title);
    });
    return { secs: secs, order: order };
  }

  function currentStep(pan) {
    var steps = pan.dayun.steps;
    var now = new Date().getFullYear();
    for (var i = 0; i < steps.length; i++) {
      var end = (i + 1 < steps.length) ? steps[i + 1].start_year - 1 : steps[i].start_year + 9;
      if (now >= steps[i].start_year && now <= end) return { step: steps[i], end: end };
    }
    if (now < steps[0].start_year) return { step: steps[0], end: steps[0].start_year + 9, before: true };
    var last = steps[steps.length - 1];
    return { step: last, end: last.start_year + 9, after: true };
  }

  // ---------------- 综合命书总览（2026-12-31 用户定版） ----------------
  // 先给一个大概：一篇整的把这个人讲清，不再按板块一篇一篇堆。
  // 选句口径：每个域只取最重的一两条（印证环多、不带 weak 优先），同句不重复；
  // 细账不在这儿，在各分册里。句子全部是模块原句，不改写，保跨设备一致。
  var FULL_SLIM_CHAPTERS = ['产品信息', '总览', '神煞', '关键年份提醒', '一页纸总结'];

  function pickBest(mod, used, banWords) {
    if (!mod || !mod.plain) return null;
    var best = -1, bestKey = -1;
    for (var i = 0; i < mod.plain.length; i++) {
      var txt = mod.plain[i];
      if (used[txt]) continue;
      if (banWords && banWords.some(function (w) { return txt.indexOf(w) >= 0; })) continue;
      var m = (mod.meta && mod.meta[i]) || {};
      var key = (m.weak ? 0 : 100) + (m.rings || 0);
      if (key > bestKey) { bestKey = key; best = i; }
    }
    if (best < 0) return null;
    used[mod.plain[best]] = true;
    return { text: mod.plain[best], basis: (mod.basis && mod.basis[best]) || '' };
  }
  function basisHeads(picks) {
    var segs = [];
    picks.forEach(function (pk) {
      if (!pk || !pk.basis) return;
      var s = pk.basis.split('；')[0];
      if (segs.indexOf(s) < 0) segs.push(s);
    });
    return segs.join('；');
  }

  function overviewSection(pan, codename) {
    var pillars = pan.pillars, dm = pan.day_master;
    var steps = R.runSteps(pillars);
    var ws = steps[0].result;
    var ds = R.runDuanshi(pan);
    var s2 = S2.runSections2(pan);
    var dom = R.runDomains(pan, ds, s2);
    var quad = pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour;
    var tech = ['- 这一篇是总览：先把这个人看个全貌，细账不在这儿，在各分册里分开摆。',
                '- 八字：' + quad + '，日主' + dm + '，旺衰定档「' + ws.band + '」。'];
    var plain = [], basis = [], used = {};
    // 一、先看人（2026-12-31 去复述定版：总览只留定性结论，模块原句不在这儿复述，细账在分册）
    var pk1 = [pickBest(ds.rizhu, used)];
    var seg = [];
    pk1.forEach(function (pk) { if (pk) seg.push(pk.text); });
    seg.push('旺衰定档「' + ws.band + '」：帮身的占 ' + fmt1(ws.same_party_ratio * 100) + '%，耗身的占 ' +
      fmt1((1 - ws.same_party_ratio) * 100) + '%，这个底子先记住。');
    plain.push(seg.join(''));
    basis.push('因为先看人看两样：' + basisHeads(pk1) +
      '；旺衰的账是帮身（印、比劫）合计 ' + fmt1(ws.totals['同党']) + ' 分、耗身（食伤、财、官杀）合计 ' +
      fmt1(ws.totals['异党']) + ' 分，同党占比 ' + fmt1(ws.same_party_ratio * 100) + '%，落在「' + ws.band + '」这一档，所以先钉这个人');
    // 二、干活与钱
    var seg2 = [], b2 = [];
    if (ds.career.hits && ds.career.hits.length) {
      seg2.push('干活的路子钉死 ' + ds.career.hits.length + ' 条：' +
        ds.career.hits.map(function (h) { return h[0]; }).join('；') + '。');
      b2.push('事业的路子是课上速断逐条对出来的，命中的是' +
        ds.career.hits.map(function (h) { return h[0]; }).join('、'));
    } else {
      var cpk = pickBest(ds.career, used);
      if (cpk) { seg2.push(cpk.text); b2.push(cpk.basis.split('；')[0]); }
    }
    var wsm = ds.wealth.summary;
    seg2.push('钱这一块：' + (wsm['case'] ? '对上「' + wsm['case'] + '」，' : '三种典型情况都不完全对上，看根和得道说话，') +
      '量级定档「' + (wsm.tier || '工薪级') + '」，三得道占 ' + wsm.dedao.length + ' 条。');
    b2.push('财的总结看三样：三情况定在' + (wsm['case'] || '未命中') + '、量级定档' +
      (wsm.tier || '工薪级') + '、得道占 ' + wsm.dedao.length + ' 条');
    plain.push(seg2.join(''));
    basis.push(b2.join('；'));
    // 三、感情
    var ms = ds.marriage.summary;
    var seg3 = ['感情先钉结论：' + ms.case5 + '，缘分定' + ms.zaowan + '。',
      ms.taohua ? '桃花占上了：异性缘不缺，缺的是定下来。' : '桃花不泛滥：缘分的口子不多，来一个是一个。'];
    var b3 = ['婚姻的总结看婚姻宫和配偶星两头：五种情况定在' + ms.case5 + '、早晚定' + ms.zaowan,
      '桃花看两个配偶星透干的情形，你盘里' + (ms.taohua ? '正副两星两透' : '没有两透')];
    for (var mi = 0; mi < ds.marriage.plain.length; mi++) {
      var mt = ds.marriage.plain[mi];
      if (used[mt]) continue;
      if (mt.indexOf('出轨') >= 0 || mt.indexOf('家外有家') >= 0) {
        seg3.push(mt); used[mt] = true;
        b3.push((ds.marriage.basis[mi] || '').split('；')[0]);
        break;
      }
    }
    plain.push(seg3.join(''));
    basis.push(b3.join('；'));
    // 四、家与身体
    var pk4 = [pickBest(s2.children, used), pickBest(s2.health, used)];
    var seg4 = [];
    pk4.forEach(function (pk) { if (pk) seg4.push(pk.text); });
    if (seg4.length) {
      seg4.push(HEALTH_DISCLAIMER);
      plain.push(seg4.join(''));
      basis.push('因为这一段拣的是子女、身体两块里最重的一条：' + basisHeads(pk4) + '，所以总览只钉这几句');
    }
    // 五、神煞点睛：只有带动静的单点，其余点名都不写
    var notable = (s2.shensha.stars || []).filter(function (s) { return s.notable; });
    if (notable.length) {
      var clauses = notable.slice(0, 4).map(function (s) {
        return s.name + '在' + ({ year: '年柱', month: '月柱', day: '日柱', hour: '时柱' })[s.col] +
          (s.tags.length ? '，' + s.tags.join('、') : '');
      });
      plain.push('神煞里要单点的就这几颗：' + clauses.join('；') +
        '。其余命中的都只是单现一位，分量轻，不往这上面断。');
      basis.push('因为神煞是逐项查表对出来的：命中 ' + (s2.shensha.hits || []).length +
        ' 项，带两处同现、冲、合或空亡动静的才单点，其余单现一位按通行口径只作点名，所以总览只钉这几颗');
    } else {
      plain.push('神煞逐项查过，命中的都只是单现一位，没叠加、没冲合，分量轻——这个盘不靠神煞加分。');
      basis.push('因为神煞按日干、年干、年支、日支四个起例逐项查表，命中 ' + (s2.shensha.hits || []).length +
        ' 项全是单柱单现，没有被引动的，所以总览一句带过');
    }
    // 六、运
    var cur = currentStep(pan);
    var hiN = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财运高点') >= 0; }).length;
    var pressN = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财来压身') >= 0; }).length;
    plain.push('运这一块：现在走' + cur.step.pillar + '运（' + cur.step.start_year + ' 年至 ' + cur.end +
      ' 年）。十步大运里财运高点 ' + hiN + ' 步、要守的运 ' + pressN +
      ' 步。哪一年发财、哪一年破财、哪一年是关口，后面关键年份一章逐年钉死，金额也标在那儿。');
    basis.push('因为现在的年份落在' + cur.step.pillar + '运的区间里（' + cur.step.start_year + ' 年至 ' + cur.end +
      ' 年）；大运的财运标记是逐运对出来的，高点 ' + hiN + ' 步、财来压身 ' + pressN +
      ' 步；年份的细账在关键年份一章里逐条有盘面依据，所以总览只钉这个总账');
    return { title: '总览', tech: tech, plain: plain, basis: basis };
  }

  function openingSection(bookId, pan, codename) {
    var book = BOOKS[bookId];
    var pillars = pan.pillars, dm = pan.day_master;
    var ds = R.runDuanshi(pan);
    var tech = [
      '- 本册：' + book.title,
      '- 八字：' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour + '，日主' + dm + '。'
    ];
    var plain = [], basis = [];
    var quad = pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour;
    // 开篇总断（2026-12-31 去复述定版）：只留一句总断＋一句指向，
    // 结论的完整版只在对应类目章里出现一次，不在开篇先复述一遍。
    if (bookId === 'love') {
      var ms = ds.marriage.summary;
      plain.push('这一册只看感情，先把结论钉在最前面：' + ms.case5 + '，缘分定' + ms.zaowan + '。');
      basis.push('因为感情的总结就看婚姻宫和配偶星两头：你的五种情况定在' + ms.case5 + '、早晚定' + ms.zaowan + '，这两条在感情章里都有盘面摆着，所以开篇先钉这个');
      plain.push('细账在感情章里一条一条摆。桃花看桃花章，家这一块看家庭章，年份看关键年份，运程看路线图。');
      basis.push('因为这一册就是按' + quad + '这个盘的感情章、桃花章、家庭章、关键年份和大运路线图排的，所以细账照这个顺序往下看');
    } else if (bookId === 'career') {
      if (ds.career.hits.length) {
        plain.push('这一册只看干活的路，先把结论钉在最前面：你是「' + ds.rizhu['称号'] + '」的底子，路子钉死 ' + ds.career.hits.length + ' 条。');
        basis.push('因为日主' + dm + '的定性就是「' + ds.rizhu['称号'] + '」，事业的路子又是速断逐条对出来的、命中 ' + ds.career.hits.length + ' 条，所以事业册开篇先钉这个总账');
      } else {
        plain.push('这一册只看干活的路，先把结论钉在最前面：你是「' + ds.rizhu['称号'] + '」的底子，课上速断逐条对过，一条没对上——方向不硬编。');
        basis.push('因为日主' + dm + '的定性就是「' + ds.rizhu['称号'] + '」，速断又逐条对过一条没命中、事业方向没有盘面可依，所以开篇照「不硬编」下');
      }
      plain.push('细账在事业章里一条一条摆。底盘看配置，运程看路线图，年份看关键年份。');
      basis.push('因为这一册就是按' + quad + '这个盘的出厂配置、事业章、大运路线图和关键年份排的，所以细账照这个顺序往下看');
    } else if (bookId === 'wealth') {
      var wsm = ds.wealth.summary;
      plain.push('这一册只看钱，先把结论钉在最前面：' +
        (wsm['case'] ? '对上「' + wsm['case'] + '」。' : '三种典型情况都不完全对上，看根和得道说话。') +
        (wsm.tier ? '量级定档「' + wsm.tier + '」。' : '量级定档「工薪级」。') +
        '三得道占 ' + wsm.dedao.length + ' 条。');
      basis.push('因为财的总结看三样：三情况定在' + (wsm['case'] || '未命中') + '、量级定档' + (wsm.tier || '工薪级') + '、得道占 ' + wsm.dedao.length + ' 条，这三样在财务章里都有盘面摆着，所以开篇先钉这个');
      plain.push('细账在财务章里一条一条摆。补给看能量章，运程看路线图。');
      basis.push('因为这一册就是按' + quad + '这个盘的财务章、能量章和大运路线图排的，所以细账照这个顺序往下看');
    } else { // annual
      var cur = currentStep(pan);
      plain.push('这一册只看时间和运，先把结论钉在最前面：现在走的是' + cur.step.pillar + '运（' + cur.step.start_year + ' 年至 ' + cur.end + ' 年）。');
      basis.push('因为现在的年份落在' + cur.step.pillar + '运的区间里（' + cur.step.start_year + ' 年至 ' + cur.end + ' 年），所以流年册开篇先钉这一步运');
      plain.push('哪步发力、哪步收手，路线图里一步一步摆清；换运的年份是关口，关键年份一章把年份和干支钉死。');
      basis.push('因为大运一步十年、换运年就是关口，' + quad + '这个盘的换运年份都在关键年份一章里摆着，所以这一条照大运的步子下');
    }
    return { title: '开篇总断', tech: tech, plain: plain, basis: basis };
  }

  function generateBook(pan, codename, bookId, opts) {
    var book = BOOKS[bookId];
    if (!book) throw new Error('未知分册：' + bookId);
    if (book.dual) throw new Error('合盘册要两个人：填好第二人，点「合」生成。');
    if (bookId === 'full') {
      // 综合命书（2026-12-31 定版）：产品信息＋总览＋神煞＋关键年份＋一页纸，
      // 不再把十六章细账全堆进来；细账在各分册里（仍从 generate() 切）。
      var secsF = splitSections(generate(pan, codename, opts)).secs;
      var LF = ['# ' + book.title + ' · ' + codename, ''];
      LF.push('## 产品信息'); LF.push(''); LF.push(secsF['产品信息']); LF.push('');
      var ov = overviewSection(pan, codename);
      LF.push('## ' + ov.title); LF.push('');
      ov.tech.forEach(function (ln) { LF.push(ln); });
      LF.push(PLAIN_MARK);
      ov.plain.forEach(function (ln, i) {
        LF.push(ln);
        if (i < ov.basis.length && ov.basis[i]) LF.push('依据：' + ov.basis[i]);
      });
      LF.push('');
      FULL_SLIM_CHAPTERS.slice(2).forEach(function (ch) {
        LF.push('## ' + ch); LF.push(''); LF.push(secsF[ch]); LF.push('');
      });
      return scrubOut(LF.join('\n'));
    }
    var secs = splitSections(generate(pan, codename, opts)).secs;
    // 分册不再重复客户名字（2026-12-31 用户定：名字只在最开始出现）：标题、开篇、产品信息里都去掉
    if (secs['产品信息']) {
      secs['产品信息'] = secs['产品信息'].split('\n')
        .filter(function (ln) { return ln.indexOf('- 代号：') !== 0; })
        .join('\n')
        .split(codename).join('你');
    }
    var L = ['# ' + book.title, ''];
    var op = openingSection(bookId, pan, codename);
    L.push('## ' + op.title);
    L.push('');
    op.tech.forEach(function (ln) { L.push(ln); });
    L.push(PLAIN_MARK);
    op.plain.forEach(function (ln, i) {
      L.push(ln);
      if (i < op.basis.length && op.basis[i]) L.push('依据：' + op.basis[i]);
    });
    L.push('');
    book.chapters.forEach(function (ch) {
      L.push('## ' + ch);
      L.push('');
      L.push(secs[ch]);
      L.push('');
    });
    return scrubOut(L.join('\n'));
  }

  function generateBookWithMeta(pan, codename, bookId, opts) {
    var text = generateBook(pan, codename, bookId, opts);
    var gm = generateWithMeta(pan, codename, opts);
    return { text: text, meta: gm.meta };
  }

  // ---------------- 类目核心图数据（2026-12-31 用户定版） ----------------
  // 每个类目先把核心结论整理成一张图，图下才是官话/大白话文字。
  // 这里只读各模块现成的 summary/定档结果组装展示数据，不新增、不改动任何断事口径；
  // 画图在 app.js 的 canvas 呈现层。键为章节名，无核心图的章节不出现在结果里。
  var ZHI_WX = ['水', '土', '木', '木', '土', '火', '火', '土', '金', '金', '土', '水'];
  var COL_CN = { year: '年柱', month: '月柱', day: '日柱', hour: '时柱' };
  function quadOf(pan) {
    var q = [];
    ['year', 'month', 'day', 'hour'].forEach(function (c) {
      var pz = pan.pillars[c];
      q.push({ ch: pz.charAt(0), wx: E.GAN_WUXING[E.GAN.indexOf(pz.charAt(0))] });
      q.push({ ch: pz.charAt(1), wx: ZHI_WX[E.ZHI.indexOf(pz.charAt(1))] });
    });
    return q;
  }
  function coreCards(pan) {
    var pillars = pan.pillars, dm = pan.day_master;
    var steps = R.runSteps(pillars);
    var ws = steps[0].result, intent = steps[1].result;
    var ds = R.runDuanshi(pan);
    var s2 = S2.runSections2(pan);
    var dom = R.runDomains(pan, ds, s2);
    var fv = R.favorDuanshi(pillars);
    var quad = quadOf(pan);
    function card(module, seal, headline, rows) {
      return { module: module, seal: seal, headline: headline, rows: rows, quads: [{ label: '', chars: quad }] };
    }
    var out = {};
    out['出厂配置'] = card('出厂配置', '配', '旺衰定档 · ' + ws.band, [
      ['同党占比', fmt1(ws.same_party_ratio * 100) + '%'],
      ['帮身 / 耗身', fmt1(ws.totals['同党']) + ' 分 / ' + fmt1(ws.totals['异党']) + ' 分'],
      ['日主', dm + ' · ' + E.GAN_WUXING[E.GAN.indexOf(dm)] + '日主'],
      ['意向', intent.intent + ' · 合 ' + intent.he_partner + '（' + intent.partner_shishen + '）']
    ]);
    var hitNamesAll = s2.shensha.hits || [];
    var byCol = s2.shensha.by_col || {};
    if (hitNamesAll.length) {
      out['神煞'] = card('神煞', '煞',
        '命中 ' + hitNamesAll.length + ' 项 · ' + hitNamesAll.slice(0, 3).join(' · '),
        ['year', 'month', 'day', 'hour'].map(function (c) {
          return [COL_CN[c], (byCol[c] || []).join('、') || '—'];
        }));
    } else {
      out['神煞'] = card('神煞', '煞', '神煞无单点', [
        ['命中', (s2.shensha.hits || []).length + ' 项'],
        ['带动静的', '无 · 不靠神煞加分']
      ]);
    }
    var xiNames = TEN_GODS.filter(function (g) { return fv.xi[g]; }).join('、');
    var jiNames = TEN_GODS.filter(function (g) { return fv.ji[g]; }).join('、');
    out['能量补给说明'] = card('能量补给', '补', '喜用 · ' + xiNames, [
      ['忌神', jiNames],
      ['旺衰', ws.band],
      ['打法', fv.strong ? '泄、克、耗为主' : '补印、帮身为主']
    ]);
    var extremes = s2.health.extremes || [];
    var hRows = extremes.map(function (e) {
      return [e[0] + '行', e[1] + ' · 占比 ' + fmt1((s2.health.shares[e[0]] || 0) * 100) + '%'];
    });
    if (!hRows.length) hRows = [['五行占比', '无极端位 · 账见正文']];
    hRows.push(['提醒', '命理对应说法，不是医学诊断']);
    out['身体保养手册'] = card('身体保养', '健',
      extremes.length ? extremes.map(function (e) { return e[0] + '行' + e[1]; }).join(' · ') : '五行无极端位',
      hRows);
    var hits = ds.career.hits || [];
    var ceSum = (dom.career_extra && dom.career_extra.summary) || {};
    var careerRows = hits.length ? hits.slice(0, 3).map(function (h, i) { return ['路子 ' + (i + 1), h[0]]; })
                  : [['底子', '「' + ds.rizhu['称号'] + '」'], ['方向', '速断未命中 · 不硬编']];
    if (ceSum.edu_tier) careerRows.push(['学历', ceSum.edu_tier + ' · 求学' + ceSum.edu_smooth]);
    if (ceSum.jobs && ceSum.jobs.length) careerRows.push(['职业点名', ceSum.jobs.join('、')]);
    out['学业事业使用说明'] = card('学业事业', '业',
      hits.length ? '路子钉死 ' + hits.length + ' 条' : '「' + ds.rizhu['称号'] + '」的底子',
      careerRows);
    var wsm = ds.wealth.summary;
    var wRows = [
      ['三情况', wsm['case'] || '未命中典型'],
      ['三得道', wsm.dedao.length + ' 条' + (wsm.dedao.length ? '：' + wsm.dedao.join('、') : '')],
      ['财官喜忌', wsm.cai_is_ji ? '忌神 · 先守后攻' : '喜神 · 担得起']
    ];
    if (wsm.deep) { wRows.push(['格局', wsm.deep.geju.txt]); wRows.push(['财库', wsm.deep.ku.txt]); }
    else wRows.push(['财星形态', wsm.form]);
    out['财务使用守则'] = card('财富', '财', '财富定档 · ' + (wsm.tier || '工薪级'), wRows);
    var ms = ds.marriage.summary;
    var mRows = [
      ['缘分定', ms.zaowan + '婚'],
      ['段数', ms.segments],
      ['婚姻形态', ms.quality || '见正文'],
      ['离婚', ms.divorce === '有高危' ? '有高危' + (ms.divorce_years && ms.divorce_years.length ? ' · ' + ms.divorce_years.join('、') : '') : (ms.divorce || '见正文')],
      ['桃花', ms.taohua ? '占上了 · 两透' : '不泛滥']
    ];
    if (ms.taboos && ms.taboos.length) mRows.push(['忌讳属相', ms.taboos.join('、')]);
    out['感情使用说明'] = card('感情', '情', ms.case5, mRows);
    var ts = dom.taohua.summary;
    out['桃花说明'] = card('桃花', '桃', '桃花 · ' + ts.level, [
      ['咸池', ts.xianchi],
      ['烂桃花', ts.lan.length ? ts.lan.join('；') : '无'],
      ['劫', ts.jie.length ? ts.jie.join('；') : '无'],
      ['煞', ts.sha.length ? ts.sha.join('；') : '无']
    ]);
    var chSum = (dom.children_extra && dom.children_extra.summary) || {};
    var chRows = [
      ['子女星', pan.input.gender === 'M' ? '正官 · 偏官' : '食神 · 伤官'],
      ['透干', s2.children.toutai ? s2.children.toutai + ' 透出' : '不透干 · 力在暗处']
    ];
    if (chSum.child_risk) chRows.push(['子女安危', chSum.child_risk]);
    out['子女说明'] = card('子女', '子', '子女星 · ' + s2.children.star_total + ' 处', chRows);
    out['家庭关系说明'] = card('家庭关系', '家',
      '父星 ' + (s2.parents.father || '不现') + ' · 母星 ' + (s2.parents.mother || '不现'), [
        ['父星', s2.parents.father || '不现'],
        ['母星', s2.parents.mother || '不现'],
        ['这一章看', '父母 · 兄弟 · 家宅聚离']
      ]);
    var lqRules = (dom.liuqin.meta || []).map(function (m) { return m.rule; });
    out['六亲说明'] = card('六亲', '亲', '六亲逐亲定位', [
      ['逐亲', '父 · 母 · 兄弟姐妹 · 配偶 · 子女'],
      ['克应', lqRules.some(function (r) { return r.indexOf('克应引动年·不成立') >= 0; }) ? '不成立' : '有成立项 · 见正文'],
      ['引动年', '逐年扫过 · 点名在正文']
    ]);
    var cur = currentStep(pan);
    var hiN = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财运高点') >= 0; }).length;
    var pressN = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财来压身') >= 0; }).length;
    out['人生阶段路线图'] = card('大运路线', '运', '当前 · ' + cur.step.pillar + '运', [
      ['这步运', cur.step.start_year + ' 年至 ' + cur.end + ' 年'],
      ['起运', pan.dayun.info.qiyun_age_years + ' 岁起运'],
      ['财运高点', hiN + ' 步'],
      ['要守的运', pressN + ' 步']
    ]);
    var nowY = new Date().getFullYear();
    var fut = pan.dayun.steps.filter(function (s) { return s.start_year >= nowY; }).slice(0, 3);
    if (!fut.length) fut = pan.dayun.steps.slice(-3);
    out['关键年份提醒'] = card('关键年份', '年', '下个关口 · ' + fut[0].start_year + ' 年',
      fut.map(function (s) { return [s.start_year + ' 年', '进 ' + s.pillar + ' 运（' + yearGanzhi(s.start_year) + '年）']; }));
    var riskSum = (ds.risk && ds.risk.summary) || {};
    var riskRows = [
        ['空亡 · 日旬', (pan.kongwang.by_day_pillar || []).join('、') || '无'],
        ['空亡 · 年旬', (pan.kongwang.by_year_pillar || []).join('、') || '无'],
        ['七杀', ds.qisha.controlled ? '有制' : '无制 · 见正文']
      ];
    if (riskSum.level) {
      riskRows.push(['本人安危', riskSum.level]);
      riskRows.push(['高危窗', riskSum.years && riskSum.years.length ? riskSum.years.join('、') : '无']);
    }
    out['故障预警'] = card('故障预警', '警',
      pan.flags.length ? '存疑 ' + pan.flags.length + ' 项 · 先核时' : '排盘无存疑', riskRows);
    return out;
  }
  function coreCardHepan(panA, codeA, panB, codeB) {
    var a2 = Object.assign({}, panA, { _codename: codeA });
    var b2 = Object.assign({}, panB, { _codename: codeB });
    var hp = R.runHepan(a2, b2);
    var out = {};
    out['合盘总断'] = {
      module: '合盘总断', seal: '合',
      headline: hp.verdict.band + ' · ' + hp.verdict.score + ' 分',
      rows: [
        ['甲方', codeA + ' · ' + panA.day_master + '日主'],
        ['乙方', codeB + ' · ' + panB.day_master + '日主']
      ],
      quads: [{ label: '甲', chars: quadOf(panA) }, { label: '乙', chars: quadOf(panB) }]
    };
    return out;
  }

  // ---------------- 合盘报告 ----------------
  function generateHepanWithMeta(panA, codeA, panB, codeB) {
    var a2 = Object.assign({}, panA, { _codename: codeA });
    var b2 = Object.assign({}, panB, { _codename: codeB });
    var hp = R.runHepan(a2, b2);
    var secs = [['合盘总断', hp.verdict], ['日干关系', hp.tiangan], ['婚姻宫对撞', hp.gong],
                ['配偶星互照', hp.xing], ['喜用互补', hp.xiyong], ['桃花互涉', hp.taohua]];
    var L = ['# 合盘命书 · ' + codeA + ' × ' + codeB, ''];
    var hits = [];
    secs.forEach(function (pair) {
      L.push('## ' + pair[0]);
      L.push('');
      pair[1].tech.forEach(function (ln) { L.push(ln); });
      L.push(PLAIN_MARK);
      pair[1].plain.forEach(function (ln) { L.push(ln); });
      L.push('');
      if (pair[1].meta) hits = hits.concat(pair[1].meta);
    });
    var meta = { codename_a: codeA, codename_b: codeB, hits: hits,
      summary: { score: hp.verdict.score, band: hp.verdict.band } };
    return { text: scrubOut(L.join('\n')), meta: meta };
  }

  function generateHepan(panA, codeA, panB, codeB) {
    return generateHepanWithMeta(panA, codeA, panB, codeB).text;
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
  var HEDGE_WORDS = ['可能', '也许', '或许', '大概', '倾向于', '不一定', '多半', '总体来说', '总的来说'];
  var G_EXEMPT = { '感情使用说明': ['盘面如此，实情待校准'] };
  // 注：不用 (?<!\d) 后行断言——iOS Safari 16.4 之前不支持 lookbehind，
  // 整个 report.js 会解析失败。改用普通正则＋循环内手动检查前一字符是否为数字。
  var YEAR_RE = /(1[89]\d{2}|20\d{2})(?!\d)/g;
  var YEAR_GZ_RE = /(1[89]\d{2}|20\d{2})\s*年\s*[（(]\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*年?\s*[）)]/g;
  var YEAR_GZ_RE2 = /(1[89]\d{2}|20\d{2})\s*年为\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*年/g;
  function precededByDigit(text, idx) { return idx > 0 && /\d/.test(text.charAt(idx - 1)); }

  var FACT_TOKEN_RE = /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]|\d|年柱|月柱|日柱|时柱|正财|偏财|正官|偏官|正印|偏印|比肩|劫财|食神|伤官|比劫|印星|财星|官星|官杀|七杀/;
  var MUST_OUT = {
    '感情使用说明': ['段数给你钉死', '出轨这一条给你钉死', '家外有家这一条给你钉死',
      '早晚给你钉死', '属相给你钉死·适合', '属相给你钉死·忌讳', '出轨的年份给你钉死'],
    '学业事业使用说明': ['适合的行业给你钉死', '现在干的行当给你钉死'],
    '财务使用守则': ['发财的年份给你钉死', '破财的年份给你钉死', '官非破财给你钉死'],
    '出厂配置': ['旺衰定档']
  };
  var FLOW_STEPS = [
    ['排盘', '产品信息', ['八字', '日主']],
    ['定日主', '出厂配置', ['日主定性']],
    ['旺衰', '出厂配置', ['旺衰定档']],
    ['喜用', '能量补给说明', ['喜用神']],
    ['六亲', '家庭关系说明', ['父星', '母星']],
    ['财', '财务使用守则', ['财星形态']],
    ['官', '财务使用守则', ['官非破财给你钉死']],
    ['姻缘', '感情使用说明', ['婚姻星']],
    ['子女', '子女说明', ['子女星']],
    ['父母', '家庭关系说明', ['父母宫']],
    ['健康', '身体保养手册', ['不是医学诊断']],
    ['神煞', '神煞', ['神煞']],
    ['大运', '人生阶段路线图', ['起运']],
    ['流年', '关键年份提醒', ['换运年份']]
  ];
  var MODULE_CHAPTER = { '姻缘': '感情使用说明', '看财': '财务使用守则', '行业': '学业事业使用说明' };
  var FACT_WORDS = ['年柱', '月柱', '日柱', '时柱', '婚姻宫', '子女宫',
    '正财', '偏财', '正官', '偏官', '正印', '偏印', '比肩', '劫财',
    '食神', '伤官', '比劫', '印星', '财星', '官星', '官杀', '七杀'];
  var TIER_HYPE_WORDS = ['亿级', '巨富', '富可敌国', '首富'];
  // (q) 财富深解析五项 -> meta 命中规则名（与 validate.py 同口径）
  var DEEP_FIELD_RULES = { '格局': '财富深解析·格局成败', '生财链': '财富深解析·生财链',
    '护财耗财': '财富深解析·护财耗财', '财库': '财富深解析·财库开合', '运配': '财富深解析·运配深读' };
  // (r) 事件型断语年份门禁登记表（与 validate.py 同口径）：[行首正则, 负断言豁免词组]
  var EVENT_YEAR_HEADS = [
    [/^发财的年份给你钉死/, ['没有一年']],
    [/^破财的年份给你钉死/, ['都没扫出来']],
    [/^漏财的年份给你点名/, ['没扫出来']],
    [/^官非破财给你钉死/, ['没有。', '没有单点爆发的年份']],
    [/^出轨的年份给你钉死/, ['没扫出来']],
    [/^成婚的年份给你点名/, ['一个没占上两面']],
    [/^婚姻波动的年份给你点名/, ['一个没有']],
    [/^分项·跳槽窗给你点名/, []],
    [/^分项·起势年给你点名/, []],
    [/^分项·受挫年给你点名/, []],
    [/^分项·考试关键年给你点名/, []],
    [/^分项·桃花年份给你点名/, []],
    [/^分项·克应引动年给你点名/, []],
    [/^分项·诸亲引动年给你点名/, []],
    [/^分项·家宅变动年给你点名/, []],
    [/^分项·加压年份给你点名/, []],
    [/^子女缘分的年份点出来/, []]
  ];
  // (s) 财富事件金额门禁登记表（与 validate.py 同口径）
  var MONEY_EVENT_HEADS = [
    [/^发财的年份给你钉死/, ['没有一年']],
    [/^破财的年份给你钉死/, ['都没扫出来']],
    [/^漏财的年份给你点名/, ['没扫出来']]
  ];

  function factTokens(basisText) {
    var toks = {};
    var s = basisText || '';
    var m;
    var gzRe = /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/g;
    while ((m = gzRe.exec(s)) !== null) toks[m[0]] = true;
    var yRe = /(?:1[89]|20)\d{2}/g;
    while ((m = yRe.exec(s)) !== null) toks[m[0]] = true;
    FACT_WORDS.forEach(function (w) { if (s.indexOf(w) >= 0) toks[w] = true; });
    return Object.keys(toks);
  }

  function section(text, title) {
    var re = new RegExp('^##\\s*' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'm');
    var m = re.exec(text);
    if (!m) return null;
    var rest = text.slice(m.index + m[0].length);
    var m2 = /^##\s/m.exec(rest);
    return m2 ? rest.slice(0, m2.index) : rest;
  }
  function plainPartOf(secText) {
    if (secText === null) return null;
    var lines = secText.split('\n');
    var trimmed = lines.map(function (ln) { return ln.trim(); });
    var idx = trimmed.indexOf(PLAIN_MARK);
    if (idx < 0) return null;
    return lines.slice(idx + 1).join('\n');
  }

  // healthMode: 'strict' = 健康章必须存在且声明齐全（综合册）；'ifPresent' = 出现时才核验（主题册）。
  // meta 传入时启用 (k)(m)(n 档位一致)(p)；fullReport 时启用 (l)。
  function validateCore(text, pan, requiredChapters, healthMode, meta, fullReport) {
    var violations = [];
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var steps = pan.dayun.steps;
    var lastEnd = steps[steps.length - 1].start_year + 9;
    requiredChapters.forEach(function (ch) {
      if (section(text, ch) === null) violations.push('(d) 缺章：' + ch);
    });
    var m;
    YEAR_RE.lastIndex = 0;
    while ((m = YEAR_RE.exec(text)) !== null) {
      if (precededByDigit(text, m.index)) continue;
      var y = parseInt(m[1], 10);
      if (y < birthYear || y > lastEnd) violations.push('(a) 年份越界：' + y + ' 不在 [' + birthYear + ', ' + lastEnd + '] 区间内');
    }
    [YEAR_GZ_RE, YEAR_GZ_RE2].forEach(function (rx) {
      rx.lastIndex = 0;
      var mm;
      while ((mm = rx.exec(text)) !== null) {
        if (precededByDigit(text, mm.index)) continue;
        var yy = parseInt(mm[1], 10), gz = mm[2];
        if (yearGanzhi(yy) !== gz) violations.push('(a) 流年干支错位：' + yy + ' 年应为 ' + yearGanzhi(yy) + ' 年，报告写成 ' + gz);
      }
    });
    var roadmap = section(text, '人生阶段路线图');
    if (roadmap !== null) { // 路线图与引擎的一致性只在书里有这一章时查（综合命书瘦身后无此章）
      steps.forEach(function (s, i) {
        var end = (i + 1 < steps.length) ? steps[i + 1].start_year - 1 : s.start_year + 9;
        var pat = s.start_year + ' 年至 ' + end + ' 年：' + s.pillar + ' 运';
        if (roadmap.indexOf(pat) < 0) violations.push('(a) 大运区间与排盘层不一致：未找到「' + pat + '」');
      });
    }
    BANNED_PATTERNS.forEach(function (pair) {
      pair[0].lastIndex = 0;
      var bm;
      while ((bm = pair[0].exec(text)) !== null) {
        violations.push('(b) 禁忌表述命中【' + pair[1] + '】：…' + bm[0] + '…');
      }
    });
    var health = section(text, '身体保养手册');
    if (health === null) {
      if (healthMode === 'strict') violations.push('(c) 健康章缺失，声明无从核验');
    } else {
      if (health.indexOf('不是医学诊断') < 0) violations.push('(c) 健康章缺「不是医学诊断」声明');
      if (health.indexOf('正规医疗机构') < 0) violations.push('(c) 健康章缺「正规医疗机构」字样');
    }
    var paras = text.split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(function (p) { return p.length >= 12; });
    var seen = {};
    paras.forEach(function (p) { seen[p] = (seen[p] || 0) + 1; });
    Object.keys(seen).forEach(function (p) {
      if (seen[p] > 1) violations.push('(e) 重复段落出现 ' + seen[p] + ' 次：' + p.slice(0, 30) + '…');
    });
    // (f) 大白话层完整 + (g) 大白话口吻扫描
    requiredChapters.forEach(function (ch) {
      var secText = section(text, ch);
      if (secText === null) return;
      var lines = secText.split('\n');
      var trimmed = lines.map(function (ln) { return ln.trim(); });
      var idx = trimmed.indexOf(PLAIN_MARK);
      if (idx < 0) { violations.push('(f) 大白话层缺失：' + ch); return; }
      var techPart = lines.slice(0, idx).join('\n');
      var plainPart = lines.slice(idx + 1).join('\n');
      if (plainPart.trim().length < 8) { violations.push('(f) 大白话层为空或过短：' + ch); return; }
      if (plainPart.trim() === techPart.trim()) violations.push('(f) 大白话层整段复制原文：' + ch);
      lines.slice(idx + 1).forEach(function (ln) {
        var s = ln.trim();
        if (s.length >= 12 && techPart.indexOf(s) >= 0) {
          violations.push('(f) 大白话层照抄原文句：' + ch + '「' + s.slice(0, 20) + '…」');
        }
      });
      var scan = plainPart;
      (G_EXEMPT[ch] || []).forEach(function (ex) { scan = scan.split(ex).join(''); });
      HEDGE_WORDS.forEach(function (w) {
        if (scan.indexOf(w) >= 0) violations.push('(g) 大白话层 hedging 词命中【' + w + '】：' + ch);
      });
    });
    // (i) 依据层：每条断语后必须跟一行「依据：…」；健康章豁免（与 validate.py 同口径）
    requiredChapters.forEach(function (ch) {
      if (ch === '身体保养手册') return;
      if (CHAPTERS.indexOf(ch) < 0) return; // 开篇总断等非定版章节不查（与 validate.py 只遍历 CHAPTERS 同口径）
      var secText = section(text, ch);
      if (secText === null) return;
      var lines = secText.split('\n');
      var trimmed = lines.map(function (ln) { return ln.trim(); });
      var idx = trimmed.indexOf(PLAIN_MARK);
      if (idx < 0) return;
      var seq = lines.slice(idx + 1).map(function (ln) { return ln.trim(); }).filter(function (ln) { return ln.length > 0; });
      var i = 0;
      while (i < seq.length) {
        var ln = seq[i];
        if (ln.indexOf('依据：') === 0) {
          violations.push('(i) 依据无所附断语：' + ch + '「' + ln.slice(0, 20) + '…」');
          i += 1;
          continue;
        }
        if (i + 1 >= seq.length || seq[i + 1].indexOf('依据：') !== 0) {
          violations.push('(i) 断语缺依据：' + ch + '「' + ln.slice(0, 20) + '…」');
        } else {
          var b = seq[i + 1].slice('依据：'.length);
          if (b.length < 6) violations.push('(i) 依据过短：' + ch + '「' + ln.slice(0, 20) + '…」');
          if (b.replace(/。+$/, '') === ln.replace(/。+$/, '')) violations.push('(i) 依据复述断语：' + ch + '「' + ln.slice(0, 20) + '…」');
          if (!FACT_TOKEN_RE.test(b)) violations.push('(i) 依据无盘面事实：' + ch + '「' + ln.slice(0, 20) + '…」');
          i += 1;
        }
        i += 1;
      }
    });
    // (j) 必出断语
    Object.keys(MUST_OUT).forEach(function (ch) {
      if (requiredChapters.indexOf(ch) < 0) return;
      var pp = plainPartOf(section(text, ch));
      if (pp === null) return;
      MUST_OUT[ch].forEach(function (mk) {
        if (pp.indexOf(mk) < 0) violations.push('(j) 必出断语缺失：' + ch + ' 缺「' + mk + '」');
      });
    });
    // (l) 流程完整性（仅综合册）
    if (fullReport) {
      FLOW_STEPS.forEach(function (fst) {
        var secText = section(text, fst[1]);
        if (secText === null) {
          violations.push('(l) 流程缺步：' + fst[0] + '（章节 ' + fst[1] + ' 不存在）');
          return;
        }
        fst[2].forEach(function (mk) {
          if (secText.indexOf(mk) < 0) violations.push('(l) 流程缺步：' + fst[0] + '（' + fst[1] + ' 缺「' + mk + '」）');
        });
      });
    }
    var tier = (meta && meta.wealth) ? meta.wealth.tier : undefined;
    // tier 取不到时先从命中依据里找回，再找不到就跳过 (m)/(n) 比对——
    // 不许拿 undefined 当档位误报（2026-12-30 线上实证 bug：app 曾漏传 meta）。
    if ((tier === undefined || tier === null) && meta && meta.hits) {
      for (var thi = 0; thi < meta.hits.length; thi++) {
        var th = meta.hits[thi];
        if (!th || th.rule !== '财官根定量级') continue;
        var hb = th.basis || '';
        if (hb.indexOf('财官为忌') >= 0) { tier = '负债'; break; }
        var tmm = /七档定档「([^」]+)」/.exec(hb) || /定档「([^」]+)」/.exec(hb);
        if (tmm) { tier = tmm[1]; break; }
      }
    }
    // (k) 元数据抽检
    if (meta) {
      var chapterBasis = {};
      CHAPTERS.forEach(function (ch) {
        var secText = section(text, ch);
        if (secText === null) return;
        chapterBasis[ch] = secText.split('\n').map(function (ln) { return ln.trim(); })
          .filter(function (ln) { return ln.indexOf('依据：') === 0; }).join('\n');
      });
      (meta.hits || []).forEach(function (h) {
        if (!h || typeof h !== 'object' || !h.must_out) return;
        var ch = MODULE_CHAPTER[h.module];
        if (!ch || !(ch in chapterBasis)) return;
        var tokens = factTokens(h.basis);
        if (!tokens.length) {
          violations.push('(k) 必出项元数据依据无可核事实：' + h.module + '·' + h.rule);
        } else if (!tokens.some(function (tk) { return chapterBasis[ch].indexOf(tk) >= 0; })) {
          violations.push('(k) 必出项依据与命中条件对不上：' + h.module + '·' + h.rule);
        }
      });
    }
    // (m) 财富档位词门禁（七档阶梯版，与 validate.py 同口径）
    var finSec = section(text, '财务使用守则');
    var finPlain = plainPartOf(finSec);
    if (finPlain !== null && tier !== undefined && tier !== null) {
      TIER_HYPE_WORDS.forEach(function (w) {
        var hay = finPlain;
        if (w === '亿级') {
          hay = hay.split('上限本是「亿级」').join('').split('上限「亿级」').join('').split('根位上限「亿级」').join('');
        }
        if (hay.indexOf(w) >= 0 && tier !== '亿级' && tier !== '十亿级') {
          violations.push('(m) 财富档位拔高用词【' + w + '】无亿级档位命中支撑（当前定档：' + tier + '）');
        }
      });
      ['亿级', '十亿级', '千万级财富'].forEach(function (nm) {
        if ((finPlain.indexOf('定档「' + nm + '」') >= 0 || finPlain.indexOf('定档' + nm) >= 0) && tier !== nm) {
          violations.push('(m) 文案断言定档' + nm + '，但规则命中档位为：' + tier);
        }
      });
    }
    // (n) 档位矛盾检查（七档阶梯版）
    var allPlainParts = [];
    requiredChapters.forEach(function (ch) {
      var pp = plainPartOf(section(text, ch));
      if (pp !== null) allPlainParts.push(pp);
    });
    var allPlain = allPlainParts.join('\n');
    var highClaims = ['定档「亿级」', '定档亿级', '量级定档亿级', '定档「十亿级」', '定档十亿级', '量级定档十亿级', '定档「千万级财富」', '定档千万级财富', '量级定档千万级财富'];
    var hitClaims = highClaims.filter(function (c) { return allPlain.indexOf(c) >= 0; });
    if (hitClaims.length && allPlain.indexOf('负债') >= 0) {
      violations.push('(n) 档位矛盾：正文同时出现高档断言' + hitClaims.join(',') + '与「负债」基调');
    }
    if (tier === '负债' && hitClaims.length) {
      violations.push('(n) 档位矛盾：规则命中档位为负债，正文却断言' + hitClaims.join(','));
    }
    if ((tier === '工薪级' || tier === '金领级') && hitClaims.length) {
      violations.push('(n) 档位矛盾：规则命中档位为' + tier + '，正文却断言' + hitClaims.join(','));
    }
    // (p) 全盘印证：meta 每条断语须带 rings；rings<2 必须标 weak
    if (meta) {
      (meta.hits || []).forEach(function (h) {
        if (!h || typeof h !== 'object') return;
        var r = h.rings;
        if (typeof r !== 'number' || !isFinite(r) || Math.floor(r) !== r) {
          violations.push('(p) 断语缺印证环数：' + h.module + '·' + h.rule);
        } else if (r < 2 && !h.weak) {
          violations.push('(p) 单环断语未标弱断：' + h.module + '·' + h.rule + '（rings=' + r + '）');
        }
      });
    }
    // (q) 财富深解析字段齐全（与 validate.py 同口径）：五项有据必须出命中且
    // 依据带盘面事实；判不了的必须标未覆盖；两者打架也拦截。无 meta 时不查。
    if (meta) {
      var qHits = meta.hits || [];
      var qUnc = (meta.wealth && meta.wealth.deep_uncovered) || [];
      Object.keys(DEEP_FIELD_RULES).forEach(function (f) {
        var rule = DEEP_FIELD_RULES[f];
        var hh = null;
        for (var qi = 0; qi < qHits.length; qi++) {
          if (qHits[qi] && qHits[qi].rule === rule) { hh = qHits[qi]; break; }
        }
        if (qUnc.indexOf(f) >= 0) {
          if (hh && !hh.uncovered) violations.push('(q) 财富深解析口径打架：' + f + ' 已标未覆盖却又出命中');
          return;
        }
        if (!hh) {
          violations.push('(q) 财富深解析字段缺失：' + f + '（未出命中且未标未覆盖）');
        } else if (!factTokens(hh.basis).length) {
          violations.push('(q) 财富深解析依据无盘面事实：' + f);
        }
      });
    }
    // (r) 事件型断语年份门禁 + (s) 财富事件金额门禁（与 validate.py 同口径）：
    // 任务原指定 (q)，(q) 已被财富深解析占用，故顺延 (r)/(s)。
    requiredChapters.forEach(function (ch) {
      var pp = plainPartOf(section(text, ch));
      if (pp === null) return;
      pp.split('\n').forEach(function (ln) {
        var s = ln.trim();
        if (!s || s.indexOf('依据：') === 0) return;
        for (var ei = 0; ei < EVENT_YEAR_HEADS.length; ei++) {
          var eh = EVENT_YEAR_HEADS[ei];
          if (eh[0].test(s) && !eh[1].some(function (n) { return s.indexOf(n) >= 0; })) {
            if (!/(1[89]\d{2}|20\d{2})(?!\d)/.test(s)) {
              violations.push('(r) 事件型断语无年份：' + ch + '「' + s.slice(0, 24) + '…」');
            }
            break;
          }
        }
        for (var mi = 0; mi < MONEY_EVENT_HEADS.length; mi++) {
          var mh = MONEY_EVENT_HEADS[mi];
          if (mh[0].test(s) && !mh[1].some(function (n) { return s.indexOf(n) >= 0; })) {
            if (!/量级在[^。]*(万|亿|千)/.test(s)) {
              violations.push('(s) 财富事件断语无金额区间：' + ch + '「' + s.slice(0, 24) + '…」');
            }
            break;
          }
        }
      });
    });
    return { ok: violations.length === 0, violations: violations };
  }

  function validateReport(text, pan, meta) {
    return validateCore(text, pan, CHAPTERS, 'strict', meta, true);
  }

  function validateBook(text, pan, bookId, meta) {
    var book = BOOKS[bookId];
    if (!book) throw new Error('未知分册：' + bookId);
    if (book.dual) throw new Error('合盘册要两个人：请用 validateHepan 校验合盘报告。');
    if (bookId === 'full') return validateCore(text, pan, FULL_SLIM_CHAPTERS, 'ifPresent', meta, false);
    return validateCore(text, pan, ['开篇总断'].concat(book.chapters), 'ifPresent', meta, false);
  }

  // ---------------- 合盘校验（h） ----------------
  var HEPAN_G_EXEMPT = ['盘面如此，实情待校准'];
  function validateHepan(text, panA, panB) {
    var violations = [];
    [['甲方', panA], ['乙方', panB]].forEach(function (pair) {
      var label = pair[0], pan = pair[1], p = pan.pillars;
      var quad = p.year + ' ' + p.month + ' ' + p.day + ' ' + p.hour;
      if (text.indexOf(quad) < 0) violations.push('(h) 双盘数据不完整：' + label + '四柱「' + quad + '」未在报告中出现');
      if (text.indexOf('日主' + pan.day_master) < 0) violations.push('(h) 双盘数据不完整：' + label + '日主「' + pan.day_master + '」未在报告中出现');
      var sex = pan.input.gender === 'M' ? '男' : '女';
      if (text.indexOf('（' + sex + '）') < 0) violations.push('(h) 双盘数据不完整：' + label + '性别「' + sex + '」未在报告中出现');
    });
    HEPAN_CHAPTERS.forEach(function (ch) {
      var secText = section(text, ch);
      if (secText === null) { violations.push('(h) 缺章：' + ch); return; }
      var lines = secText.split('\n');
      var trimmed = lines.map(function (ln) { return ln.trim(); });
      var idx = trimmed.indexOf(PLAIN_MARK);
      if (idx < 0) { violations.push('(h) 大白话层缺失：' + ch); return; }
      var techPart = lines.slice(0, idx).join('\n');
      var plainPart = lines.slice(idx + 1).join('\n');
      if (plainPart.trim().length < 8) { violations.push('(h) 大白话层为空或过短（断语非空不过）：' + ch); return; }
      if (plainPart.trim() === techPart.trim()) violations.push('(h) 大白话层整段复制原文：' + ch);
      lines.slice(idx + 1).forEach(function (ln) {
        var s = ln.trim();
        if (s.length >= 12 && techPart.indexOf(s) >= 0) {
          violations.push('(h) 大白话层照抄原文句：' + ch + '「' + s.slice(0, 20) + '…」');
        }
      });
      var scan = plainPart;
      HEPAN_G_EXEMPT.forEach(function (ex) { scan = scan.split(ex).join(''); });
      HEDGE_WORDS.forEach(function (w) {
        if (scan.indexOf(w) >= 0) violations.push('(h) 大白话层 hedging 词命中【' + w + '】：' + ch);
      });
    });
    BANNED_PATTERNS.forEach(function (pair) {
      pair[0].lastIndex = 0;
      var bm;
      while ((bm = pair[0].exec(text)) !== null) {
        violations.push('(b) 禁忌表述命中【' + pair[1] + '】：…' + bm[0] + '…');
      }
    });
    var paras = text.split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(function (p) { return p.length >= 12; });
    var seen = {};
    paras.forEach(function (p) { seen[p] = (seen[p] || 0) + 1; });
    Object.keys(seen).forEach(function (p) {
      if (seen[p] > 1) violations.push('(e) 重复段落出现 ' + seen[p] + ' 次：' + p.slice(0, 30) + '…');
    });
    return { ok: violations.length === 0, violations: violations };
  }

  // ---------------- 问答校验（i）（validate.py validate_wenda 移植，保持不变） ----------------
  var WENDA_BASIS_MIN = 80;
  var WENDA_NOT_LEARNED = '这题还没学会。规则没覆盖到的地方，一个字不编——等学会了再答你。';
  var WENDA_HEALTH_DECL_TXT = '以上为命理对应说法，不是医学诊断；如有身体不适，请以正规医疗机构的意见为准。';
  function validateWenda(ans, pan) {
    var violations = [];
    var status = ans.status, verdict = ans.verdict || '', basis = ans.basis || '';
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var steps = pan.dayun.steps;
    var lastEnd = steps[steps.length - 1].start_year + 9;
    if (status === '没学会') {
      if (verdict !== WENDA_NOT_LEARNED) violations.push('(i) 没学会状态断语不是固定文案：' + verdict.slice(0, 30));
      if (basis) violations.push('(i) 没学会状态带了依据：' + basis.slice(0, 30));
      return { ok: violations.length === 0, violations: violations };
    }
    if (status !== '断语') {
      violations.push('(i) 未知 status：' + status);
      return { ok: violations.length === 0, violations: violations };
    }
    if (!verdict.trim()) violations.push('(i) 断语状态断语为空');
    if (basis.trim().length < WENDA_BASIS_MIN) {
      violations.push('(i) 依据太短（' + basis.trim().length + ' 字，要求 ≥' + WENDA_BASIS_MIN + ' 字的完整大白话）：' + basis.slice(0, 30));
    }
    var text = verdict + '\n' + basis;
    var scan = text.split(WENDA_HEALTH_DECL_TXT).join('');
    HEDGE_WORDS.forEach(function (w) {
      if (scan.indexOf(w) >= 0) violations.push('(i) hedging 词命中【' + w + '】');
    });
    BANNED_PATTERNS.forEach(function (pair) {
      pair[0].lastIndex = 0;
      var bm;
      while ((bm = pair[0].exec(text)) !== null) {
        violations.push('(i) 禁忌表述命中【' + pair[1] + '】：' + bm[0]);
      }
    });
    var m;
    YEAR_RE.lastIndex = 0;
    while ((m = YEAR_RE.exec(text)) !== null) {
      if (precededByDigit(text, m.index)) continue;
      var y = parseInt(m[1], 10);
      if (y < birthYear || y > lastEnd) {
        violations.push('(i) 年份越界：' + y + ' 不在 [' + birthYear + ', ' + lastEnd + '] 区间内');
      }
    }
    [YEAR_GZ_RE, YEAR_GZ_RE2].forEach(function (rx) {
      rx.lastIndex = 0;
      var mm;
      while ((mm = rx.exec(text)) !== null) {
        if (precededByDigit(text, mm.index)) continue;
        var yy = parseInt(mm[1], 10), gz = mm[2];
        if (yearGanzhi(yy) !== gz) {
          violations.push('(i) 流年干支错位：' + yy + ' 年应为 ' + yearGanzhi(yy) + ' 年，答案写成 ' + gz);
        }
      }
    });
    if (ans.id === 'health' && verdict.indexOf('不是医学诊断') < 0) {
      violations.push('(i) health 题缺非诊断声明');
    }
    (ans.meta || []).forEach(function (mm2) {
      if (!mm2.sources || !mm2.sources.length) violations.push('(i) meta 出处为空：' + mm2.rule);
    });
    return { ok: violations.length === 0, violations: violations };
  }

  // ---------------- 异盘差异检查（o）（validate.py validate_cross_chart 移植） ----------------
  var CROSS_EXEMPT = { '产品信息': true, '身体保养手册': true, '关键年份提醒': true };
  function normLine(s) {
    return s.replace(/(?:1[89]|20)\d{2}/g, 'YYYY')
            .replace(/[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/g, 'GZ')
            .replace(/\d+(?:\.\d+)?/g, '#').trim();
  }
  function chapterPlainLines(text, ch) {
    var secText = section(text, ch);
    if (secText === null) return [];
    var lines = secText.split('\n');
    var trimmed = lines.map(function (ln) { return ln.trim(); });
    var idx = trimmed.indexOf(PLAIN_MARK);
    if (idx < 0) return [];
    return lines.slice(idx + 1).map(function (ln) { return ln.trim(); }).filter(function (ln) { return ln.length > 0; });
  }
  function validateCrossChart(textA, textB) {
    var violations = [];
    CHAPTERS.forEach(function (ch) {
      if (CROSS_EXEMPT[ch]) return;
      var la = chapterPlainLines(textA, ch).map(normLine);
      var lb = chapterPlainLines(textB, ch).map(normLine);
      if (!la.length || !lb.length) return;
      var same = la.filter(function (x) { return lb.indexOf(x) >= 0; }).length;
      var ratio = same / Math.min(la.length, lb.length);
      if (ratio > 0.40) {
        violations.push('(o) 异盘差异不足：' + ch + ' 雷同行 ' + same + '/' + Math.min(la.length, lb.length) +
          '（' + pyRound(ratio * 100) + '% > 40%）');
      }
    });
    return { ok: violations.length === 0, violations: violations };
  }

  return {
    CHAPTERS: CHAPTERS, HEALTH_DISCLAIMER: HEALTH_DISCLAIMER, PENDING: PENDING,
    PLAIN_MARK: PLAIN_MARK, BASIS_MARK: BASIS_MARK,
    BOOKS: BOOKS, BOOK_ORDER: BOOK_ORDER, HEPAN_CHAPTERS: HEPAN_CHAPTERS,
    generate: generate, generateWithMeta: generateWithMeta,
    generateBook: generateBook, generateBookWithMeta: generateBookWithMeta,
    generateHepan: generateHepan, generateHepanWithMeta: generateHepanWithMeta,
    coreCards: coreCards, coreCardHepan: coreCardHepan,
    validateReport: validateReport, validateBook: validateBook, validateHepan: validateHepan,
    validateWenda: validateWenda, validateCrossChart: validateCrossChart,
    yearGanzhi: yearGanzhi
  };
});
