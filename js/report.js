/* 命理产品 · 报告生成与硬约束校验（JS 移植版）
 * 与 Python 版（src/report/generate.py + validate.py）同口径：
 * 每章双层——上层原文（技术口径），下层「【大白话】」由断事引擎生成：
 * 直给结论、肯定句、好坏都点名；未定版章节「规则待补」，零编造断语。
 * 产品文案口径：报告不带规则出处标注、不写排盘口径/方法论说明（出处只进
 * 断事引擎的 meta 元数据，页面不渲染）；存疑提示的技术细节在原文层做净化。
 * 校验器含年份—大运对应、流年干支复算、禁忌词扫描、健康声明、缺章、重复段落，
 * 以及 (f) 大白话层完整、(g) 大白话 hedging 词扫描。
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
  var PLAIN_MARK = '【大白话】';
  var CHAPTERS = ['产品信息', '出厂配置', '能量补给说明', '身体保养手册', '学业事业使用说明',
    '财务使用守则', '感情使用说明', '子女说明', '家庭关系说明',
    '人生阶段路线图', '关键年份提醒', '故障预警', '一页纸总结'];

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
    var fv = R.favorDuanshi(pillars);
    var secs = [];
    function sec(title, tech, plain) { secs.push({ title: title, tech: tech, plain: plain }); }

    // 产品信息
    var t = [], p = [];
    t.push('- 代号：' + codename + sampleTag);
    t.push('- 性别：' + (pan.input.gender === 'M' ? '男' : '女'));
    t.push('- 出生（构造输入，北京时间）：' + pan.input.clock_time);
    t.push('- 八字：' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour);
    t.push('- 日主：' + dm);
    t.push('- 出厂一句话：日主' + dm + '，旺衰分档「' + band + '」（同党占比 ' + fmt1(ratio * 100) + '%），帮身与耗身的力量对比见出厂配置。');
    if (pan.flags.length) {
      t.push('- 特别注明：本盘有存疑提示（' + pan.flags.map(function (f) { return f.type; }).join('、') + '），相关柱位请先核实再往下断，详见故障预警。');
    }
    p.push('这份报告看的是' + codename + '的盘。先看人，再看钱，再看干活的路，最后看感情，一章一章往下走。每一章都是上面摆数、下面说人话，看不懂上面就直接看下面。');
    sec('产品信息', t, p);

    // 出厂配置
    t = []; p = [];
    t.push('帮身（印、比劫）合计 ' + fmt1(totals['同党']) + ' 分，耗身（食伤、财、官杀）合计 ' + fmt1(totals['异党']) + ' 分，同党占比 ' + fmt1(ratio * 100) + '%，定档' + band + '。');
    var monthBenqi = pan.columns.month.canggan[0].gan;
    t.push('月令（' + pillars.month + '）本气为' + monthBenqi + '（' + R.shishen(dm, monthBenqi) + '），是全盘力量最重的一位，先看它站哪边。');
    function top2(party) {
      return ws.ledger.filter(function (e) { return e['党'] === party; })
        .slice().sort(function (a, b) { return b['得分'] - a['得分']; }).slice(0, 2);
    }
    function item(e) { return e['来源'] + e['干'] + '（' + e['十神'] + '，' + fmt1(e['得分']) + ' 分）'; }
    t.push('天赋件（帮身最重的两处）：' + top2('同党').map(item).join('；') + '。');
    t.push('短板件（耗身最重的两处）：' + top2('异党').map(item).join('；') + '。');
    t.push('日干意向：日主' + dm + '为' + intent.day_gan_yinyang + '，意向' + intent.intent + '；合的对象是' + intent.he_partner + '（' + intent.partner_shishen + '），' +
      (intent.he_to ? ('天干已合到，位置在' + intent.partner_visible_in_stems.join('、')) : '天干未见合到，只在结构上有这个意向') + '。');
    if (intent.contended_by.length) {
      t.push('注意：合的对象同时被' + intent.contended_by.map(function (c) { return c.gan; }).join('、') + '争合，合到的东西有人抢，先看能不能留住。');
    }
    t = t.concat(ds.rizhu.tech, ds.xingge.tech, ds.zhiduan.tech);
    p = p.concat(ds.rizhu.plain, ds.xingge.plain, ds.zhiduan.plain);
    sec('出厂配置', t, p);

    // 能量补给说明
    t = []; p = [];
    var plainEnergy;
    if (verdict === '身弱') {
      t.push('判定身弱：补的方向是印（生身）和比劫（帮身），这两类是喜神；财、官杀、食伤再多也是耗，先紧着补身，别反着来。');
      plainEnergy = '补的方向钉死：印和比劫是你的补给，财、官杀、食伤是耗。顺序不能反——先补身，再谈赚钱和升官。身没起来，财官全是压你的石头。';
    } else if (verdict === '身强') {
      t.push('判定身强：泄与克的方向是喜神——食伤（发挥）、财（求取）、官杀（约束）都用得上；印和比劫再加就是过旺，反成负担。');
      plainEnergy = '补的方向钉死：你不缺补，你缺出口。食伤去发挥，财去求取，官杀来约束，这三条是你的出路。印和比劫再往上加，就是添堵。';
    } else {
      t.push('判定中和（' + band + '）：两边力量接近，喜忌不走极端，具体取向要结合大运走到哪边再定，本期先标方向，不下死结论。');
      plainEnergy = '你这盘两边接近，不走极端。补的方向跟着运走：哪步运帮哪边，就往哪边使劲。中和盘最忌一根筋，运变了，人就得跟着变。';
    }
    t.push('具体养法细则' + PENDING);
    p.push(plainEnergy);
    sec('能量补给说明', t, p);

    // 身体保养手册
    sec('身体保养手册',
      [HEALTH_DISCLAIMER, '课上对应说法（五行与身体部位的对应）' + PENDING],
      ['这一章把丑话说在最前面：上面那句是命理的对应说法，不是看病。身体真有不舒服，去正规医院，报告一个字都不能替医生说话。身体部位的对应细则没定版，这一章先不下断语。']);

    // 学业事业 / 财务 / 感情
    sec('学业事业使用说明', ds.career.tech, ds.career.plain);
    sec('财务使用守则', ds.wealth.tech, ds.wealth.plain);
    sec('感情使用说明', ds.marriage.tech, ds.marriage.plain);

    // 子女 / 家庭（规则待补）
    sec('子女说明',
      [PENDING + '子女章要看子女星与子女宫的规则组合，规则未定版前不展开；无实情锚点的盘只报盘面，不断既定事实。'],
      ['子女这一章，细断规则没进本期。子女星和子女宫的数据在盘里摆着，规则没定版，一个字都不往你身上套。宁可空着，不编。']);
    sec('家庭关系说明',
      [PENDING + '家庭章要看六亲定位与吉凶的规则组合，规则未定版前不展开；无实情锚点的盘只报盘面，不断既定事实。'],
      ['家里六亲这一章，定位和吉凶的细则没进本期。话放这儿：没定版的规则不下断语，这一章等规则齐了再断。']);

    // 人生阶段路线图
    t = []; p = [];
    var info = pan.dayun.info;
    t.push('大运' + info.direction + '，' + info.qiyun_age_years + ' 岁 ' + info.qiyun_age_months + ' 个月起运（' + info.start_date + ' 起）。');
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    t.push('出生年份 ' + birthYear + ' 年（' + yearGanzhi(birthYear) + '年）。');
    function stepEnd(arr, i) { return (i + 1 < arr.length) ? arr[i + 1].start_year - 1 : arr[i].start_year + 9; }
    pan.dayun.steps.forEach(function (s, i, arr) {
      t.push('- ' + s.start_year + ' 年至 ' + stepEnd(arr, i) + ' 年：' + s.pillar + ' 运（' + s.start_age + ' 岁起）。起运年 ' + s.start_year + ' 年为' + yearGanzhi(s.start_year) + '年。');
    });
    t.push('每步大运的财运标记：');
    var marksByPillar = {};
    ds.dayun_marks.forEach(function (mk) { marksByPillar[mk.pillar] = mk; });
    pan.dayun.steps.forEach(function (s, i, arr) {
      var mk = marksByPillar[s.pillar];
      t.push('- ' + s.start_year + ' 年至 ' + stepEnd(arr, i) + ' 年：' + s.pillar + ' 运，天干为' + mk.stem_god + '，地支本气为' + mk.branch_god +
        (mk.tags.length ? '，标记：' + mk.tags.join('、') : '') + '。');
    });
    t.push('每步大运的吉凶细断' + PENDING);
    var stepYears = {};
    pan.dayun.steps.forEach(function (s, i, arr) { stepYears[s.pillar] = [s.start_year, stepEnd(arr, i)]; });
    function fmtSteps(ms) {
      return ms.map(function (mk) { return mk.pillar + '运（' + stepYears[mk.pillar][0] + ' 年至 ' + stepYears[mk.pillar][1] + ' 年）'; }).join('、');
    }
    var hi = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财运高点') >= 0; });
    var press = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财来压身') >= 0; });
    var steal = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('防比劫分财') >= 0; });
    var store = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('补身蓄力') >= 0; });
    if (hi.length) p.push('财运的高点钉死在：' + fmtSteps(hi) + '。财星进运，身又任得起，这几步是真往上走的运，劲往赚钱上使。');
    if (press.length) p.push('要守的运钉死在：' + fmtSteps(press) + '。财星进运，身担不动——这几步钱来找你，留不住，还容易因财生事。守住，不贪大，不担保，不借钱给人。');
    if (steal.length) p.push('防分财的运钉死在：' + fmtSteps(steal) + '。比劫进运，钱容易被分、被借、被合伙人拿走。这几步合伙先小人后君子，账目当面算清。');
    if (store.length && !fv.strong) p.push('补身蓄力的运在：' + fmtSteps(store) + '。印和比劫进运，这几步不主赚钱，主立身——读书、攒人脉、练本事，后面的财运靠这几步垫底。');
    if (!hi.length && !press.length && !steal.length && !(store.length && !fv.strong)) {
      p.push('财运在运里没有特别的高点和坑：十步大运逐个看过，财星、比劫、印星都没有成标记的进出。钱这件事，你靠原局的底子走，不靠运的起伏。');
    }
    p.push('一步运十年。换运的年份是关口，提前一年做准备，别等运到门口才转身。');
    sec('人生阶段路线图', t, p);

    // 关键年份提醒
    t = ['换运年份是结构上的关口，先把年份与干支摆准，吉凶断语待规则定版：'];
    pan.dayun.steps.forEach(function (s) {
      t.push('- ' + s.start_year + ' 年（' + yearGanzhi(s.start_year) + '年）：进入 ' + s.pillar + ' 运。');
    });
    sec('关键年份提醒', t,
      ['换运年就是换挡年。新运进门的第一年，事多、变动多、人容易乱。上面这几个年份提前标出来：到点先稳住，再发力，别在换挡的年份下重注、签长约。']);

    // 故障预警
    t = []; p = [];
    if (pan.flags.length) {
      pan.flags.forEach(function (f) { t.push('- 存疑提示【' + f.type + '】' + sanitizeFlagDetail(f.detail)); });
    } else {
      t.push('- 排盘层无存疑提示：双口径一致、未临节气与时辰边界。');
    }
    t.push('- 空亡：按年柱旬空为' + pan.kongwang.by_year_pillar.join('、') + '，按日柱旬空为' + pan.kongwang.by_day_pillar.join('、') + '。空亡的断语规则待补，先把数据摆在这。');
    if (pan.flags.length) {
      pan.flags.forEach(function (f) { p.push(flagPlain(f, pan)); });
    } else {
      p.push('排盘这一层没有要打问号的地方：两种算法排出来的四柱一致，出生时间不卡节气、不卡时辰交界。盘是实打实的，往下断不用留手。');
    }
    p.push('空亡两个字摆在这儿：按年柱算落' + pan.kongwang.by_year_pillar.join('、') + '，按日柱算落' + pan.kongwang.by_day_pillar.join('、') + '。空亡的细断规则没定版，这两个字先记下，不往下断。');
    sec('故障预警', t, p);

    // 一页纸总结
    t = []; p = [];
    t.push('日主' + dm + '，' + band + '（同党占比 ' + fmt1(ratio * 100) + '%，' + verdict + '）。意向' + intent.intent + '，对象' + intent.he_partner +
      (intent.he_to ? '已合到' : '未合到') + '。大运' + info.direction + '，当前所行阶段见路线图。本报告只含已定版规则的结论，标「规则待补」的章节宁可空着，也不编。');
    var wsum = ds.wealth.summary, msum = ds.marriage.summary;
    var wealthLine;
    if (wsum.cai_is_ji) wealthLine = '财这一块：财官是忌神，量级档再高也是负债的档，先守后攻';
    else if (wsum['case'] === '身强财旺') wealthLine = '财这一块：身财两停，量级定档' + (wsum.tier || '无根');
    else if (wsum['case']) wealthLine = '财这一块：对上「' + wsum['case'] + '」，量级定档' + (wsum.tier || '无根');
    else wealthLine = '财这一块：量级定档' + (wsum.tier || '无根') + '，三得道占 ' + wsum.dedao.length + ' 条';
    var career1 = ds.career.hits.length ? ds.career.hits[0][0] : '课上速断未给方向';
    var nail = fv.strong
      ? '记住一句：身够硬，往外打。财官都用得上，就怕比劫来分、就怕贪多嚼不烂。'
      : '记住一句：先补身，再担财。身没起来之前，财官全是压力，不是机会。';
    p.push(dm + E.GAN_WUXING[E.GAN.indexOf(dm)] + '日主，「' + ds.rizhu['称号'] + '」的底子。旺衰定档' + band + '。' +
      wealthLine + '。感情这一块：' + msum.case5 + '，缘分定' + msum.zaowan + '。事业走' + career1 + '的路。' + nail);
    sec('一页纸总结', t, p);

    return secs;
  }

  function renderSections(secs) {
    var L = [];
    secs.forEach(function (s) {
      L.push('## ' + s.title);
      L.push('');
      s.tech.forEach(function (ln) { L.push(ln); });
      L.push(PLAIN_MARK);
      s.plain.forEach(function (ln) { L.push(ln); });
      L.push('');
    });
    return L;
  }

  function generate(pan, codename, opts) {
    var L = ['# 人生说明书 · ' + codename, ''];
    return L.concat(renderSections(buildSections(pan, codename, opts))).join('\n');
  }

  // ---------------- 主题分册（报告层重组，引擎与规则零改动） ----------------
  // 综合册 = generate() 全量 13 章；主题册从综合册抽取章节重组，
  // 每册加一节只用断事引擎已输出结论写成的开篇总断（双层），不新增任何断语规则。
  // 合盘册只有入口占位：双人规则未定版，不开放生成（generateBook 调用即抛错）。
  var BOOKS = {
    full: { title: '综合命书', chapters: null },
    love: {
      title: '恋爱婚姻册',
      chapters: ['产品信息', '感情使用说明', '家庭关系说明', '关键年份提醒', '人生阶段路线图', '一页纸总结']
    },
    career: {
      title: '事业册',
      chapters: ['产品信息', '出厂配置', '学业事业使用说明', '人生阶段路线图', '关键年份提醒', '故障预警', '一页纸总结']
    },
    wealth: {
      title: '财运册',
      chapters: ['产品信息', '出厂配置', '能量补给说明', '财务使用守则', '人生阶段路线图', '关键年份提醒', '一页纸总结']
    },
    annual: {
      title: '流年运势册',
      chapters: ['产品信息', '人生阶段路线图', '关键年份提醒', '故障预警', '能量补给说明', '一页纸总结']
    },
    hepan: { title: '合盘册', pending: true, chapters: [] }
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

  function openingSection(bookId, pan, codename) {
    var book = BOOKS[bookId];
    var pillars = pan.pillars, dm = pan.day_master;
    var ds = R.runDuanshi(pan);
    var tech = [
      '- 本册：' + book.title + '（代号 ' + codename + '）',
      '- 八字：' + pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour + '，日主' + dm + '。'
    ];
    var plain = [];
    if (bookId === 'love') {
      var ms = ds.marriage.summary;
      plain.push('这一册只看感情，先把结论钉在最前面：' + ms.case5 + '，缘分定' + ms.zaowan + '。');
      plain.push(ms.taohua ? '桃花占上了：异性缘不缺，缺的是定下来。' : '桃花不泛滥：缘分的口子不多，来一个是一个。');
      plain.push('细账在感情章里一条一条摆。家这一块看家庭章，年份看关键年份，运程看路线图。');
    } else if (bookId === 'career') {
      plain.push('这一册只看干活的路，先把结论钉在最前面：你是「' + ds.rizhu['称号'] + '」的底子，' + ds.rizhu['核心'] + '。');
      if (ds.career.hits.length) {
        plain.push('路子钉死 ' + ds.career.hits.length + ' 条：' + ds.career.hits.map(function (h) { return h[0]; }).join('；') + '。细账在事业章里摆。');
      } else {
        plain.push('课上速断逐条对过，一条没对上——方向不硬编，细账在事业章里摆。');
      }
      plain.push('底盘看配置，运程看路线图，年份看关键年份。');
    } else if (bookId === 'wealth') {
      var wsm = ds.wealth.summary;
      plain.push('这一册只看钱，先把结论钉在最前面：' +
        (wsm['case'] ? '对上「' + wsm['case'] + '」。' : '三种典型情况都不完全对上，看根和得道说话。') +
        (wsm.tier ? '量级定档「' + wsm.tier + '」。' : '量级无根可定。') +
        '三得道占 ' + wsm.dedao.length + ' 条。');
      plain.push(wsm.cai_is_ji
        ? '财官是忌神：档再高也是负债的档。这一册的基调就一个字——守。'
        : '财官是喜神：档就是实数。这一册的基调就一个字——担。');
      plain.push('细账在财务章里一条一条摆。补给看能量章，运程看路线图。');
    } else { // annual
      var cur = currentStep(pan);
      var hiN = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财运高点') >= 0; }).length;
      var pressN = ds.dayun_marks.filter(function (mk) { return mk.tags.indexOf('财来压身') >= 0; }).length;
      plain.push('这一册只看时间和运，先把结论钉在最前面：现在走的是' + cur.step.pillar + '运（' + cur.step.start_year + ' 年至 ' + cur.end + ' 年）。');
      plain.push('十步大运逐个标过：财运高点 ' + hiN + ' 步，要守的运 ' + pressN + ' 步。哪步发力、哪步收手，路线图里一步一步摆清。');
      plain.push('换运的年份是关口，关键年份一章把年份和干支钉死。');
    }
    return { title: '开篇总断', tech: tech, plain: plain };
  }

  function generateBook(pan, codename, bookId, opts) {
    var book = BOOKS[bookId];
    if (!book) throw new Error('未知分册：' + bookId);
    if (book.pending) throw new Error('合盘册规则待补：双人规则尚未定版，本期不开放生成。');
    if (bookId === 'full') return generate(pan, codename, opts);
    var secs = splitSections(generate(pan, codename, opts)).secs;
    var L = ['# ' + book.title + ' · ' + codename, ''];
    var op = openingSection(bookId, pan, codename);
    L.push('## ' + op.title);
    L.push('');
    op.tech.forEach(function (ln) { L.push(ln); });
    L.push(PLAIN_MARK);
    op.plain.forEach(function (ln) { L.push(ln); });
    L.push('');
    book.chapters.forEach(function (ch) {
      L.push('## ' + ch);
      L.push('');
      L.push(secs[ch]);
      L.push('');
    });
    return L.join('\n');
  }

  // ---------------- 硬约束校验（validate.py 移植，含 (f)(g)） ----------------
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
  // 整个 report.js 会解析失败（MingliReport 不注册，页签点击与报告生成全灭）。
  // 改用普通正则＋循环内手动检查前一字符是否为数字，语义与后行断言等价。
  var YEAR_RE = /(1[89]\d{2}|20\d{2})(?!\d)/g;
  var YEAR_GZ_RE = /(1[89]\d{2}|20\d{2})\s*年\s*[（(]\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*年?\s*[）)]/g;
  var YEAR_GZ_RE2 = /(1[89]\d{2}|20\d{2})\s*年为\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*年/g;
  function precededByDigit(text, idx) { return idx > 0 && /\d/.test(text.charAt(idx - 1)); }

  function section(text, title) {
    var re = new RegExp('^##\\s*' + title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'm');
    var m = re.exec(text);
    if (!m) return null;
    var rest = text.slice(m.index + m[0].length);
    var m2 = /^##\s/m.exec(rest);
    return m2 ? rest.slice(0, m2.index) : rest;
  }
  // healthMode: 'strict' = 健康章必须存在且声明齐全（综合册，与 Python 版口径一致）；
  // 'ifPresent' = 健康章出现时才核验声明（主题册不含健康章，无健康断语可核）。
  function validateCore(text, pan, requiredChapters, healthMode) {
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
    return { ok: violations.length === 0, violations: violations };
  }

  function validateReport(text, pan) {
    return validateCore(text, pan, CHAPTERS, 'strict');
  }

  function validateBook(text, pan, bookId) {
    var book = BOOKS[bookId];
    if (!book) throw new Error('未知分册：' + bookId);
    if (book.pending) throw new Error('合盘册规则待补：双人规则尚未定版，本期不开放生成，无可校验文本。');
    if (bookId === 'full') return validateReport(text, pan);
    return validateCore(text, pan, ['开篇总断'].concat(book.chapters), 'ifPresent');
  }

  return {
    CHAPTERS: CHAPTERS, HEALTH_DISCLAIMER: HEALTH_DISCLAIMER, PENDING: PENDING,
    PLAIN_MARK: PLAIN_MARK,
    BOOKS: BOOKS, BOOK_ORDER: BOOK_ORDER,
    generate: generate, generateBook: generateBook,
    validateReport: validateReport, validateBook: validateBook, yearGanzhi: yearGanzhi
  };
});
