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
  var CHAPTERS = ['盘面核对', '性格细断', '格局喜忌', '事业', '财运', '婚姻',
    '子女', '六亲', '健康', '大运', '流年', '总收尾'];
  var HEPAN_CHAPTERS = ['合盘总断', '日干关系', '婚姻宫对撞', '配偶星互照', '喜用互补', '桃花互涉'];
  var TEN_GODS = ['比肩', '劫财', '食神', '伤官', '偏财', '正财', '偏印', '正印', '偏官', '正官'];

  function fmt1(x) { return (pyRound(x * 10) / 10).toFixed(1); } // 对应 Python "%.1f"（半偶舍入）
  function yearGanzhi(y) {
    var idx = ((y - 4) % 60 + 60) % 60;
    return GAN[idx % 10] + ZHI[idx % 12];
  }
  // ---- 财富呈现口径（用户 2027-01-01 改版）：终身档位全撤，改断事体 ----
  // 内部档位照常计算（只进 summary/meta 后台），正文一律不断档位；唯一例外
  // 是顶配盘（内部档位到亿级/十亿级）：正文直讲财运很大、量级看到亿级。
  function wealthTopDisk(wsm) {
    // 顶配口径由看财章统一判定，结论存 summary 的 top_disk 标记（与 PY 同口径）。
    if (!wsm) return false;
    if (typeof wsm === 'object') return !!wsm.top_disk;
    return wsm === '亿级' || wsm === '十亿级';
  }
  // 低档盘的财运短叙述：按财星形态与喜忌组一句话，盘盘不同。
  function wealthFormPhrase(wsm) {
    if (!wsm) return '财运看形态与运年说话';
    if (wsm.cai_is_ji) return '财官是忌神，钱来得费劲、留不住，先守后攻';
    var f = wsm.form || '';
    if (f === '正财') return '财走正财的路，靠工夫和本事一分分挣，胜在稳';
    if (f === '偏财') return '财走偏财的路，来得猛、去得快，守得住才是真本事';
    if (f === '正偏财两现') return '正偏财两条路都占，抓钱的口子多，漏钱的口子也多';
    return '原局财星不现，钱这一块全看大运流年往里送';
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

  var TJ_CUR_YEAR = 2026; // 与 rules.js DOM_CUR_YEAR 同值（流年近几年窗口起点）

  function layeredPersonality(pan, ds) {
    // 性格细断分层：只重组现有性格域信号与看财、姻缘、六亲三域的现成断语，
    // 不编新信号；某层无现成信号时用日主定性的原话收窄（与 PY 同口径）。
    var rz = ds.rizhu, xg = ds.xingge, zd = ds.zhiduan, mo = ds.month, lu = ds.lu, qs = ds.qisha;
    var fam = ds.family, wth = ds.wealth, mar = ds.marriage;
    var used = {};
    function take(key, mod, idx) {
      if (idx === null || idx === undefined || idx >= mod.plain.length || used[key + ':' + idx]) return null;
      used[key + ':' + idx] = 1;
      return [mod.plain[idx], mod.basis[idx]];
    }
    function find(key, mod, words) {
      for (var i = 0; i < mod.plain.length; i++) {
        if (used[key + ':' + i]) continue;
        var txt = mod.plain[i];
        if (words.some(function (w) { return txt.indexOf(w) >= 0; })) {
          used[key + ':' + i] = 1;
          return [txt, mod.basis[i]];
        }
      }
      return null;
    }
    function join(picks) {
      picks = picks.filter(function (x) { return x; });
      if (!picks.length) return null;
      return [picks.map(function (x) { return x[0]; }).join(''),
              picks.map(function (x) { return x[1]; }).join('；')];
    }
    var zdFull = [], zdWeak = [];
    zd.meta.forEach(function (m, i) { (m.weak ? zdWeak : zdFull).push(i); });
    var layers = [];
    layers.push(['给人的第一眼：', join([take('rizhu', rz, 0), take('rizhu', rz, 3)])]);
    layers.push(['心性根子：', join([take('xingge', xg, 0), take('month', mo, 0)])]);
    layers.push(['天赋和脑子：', join([take('rizhu', rz, 1), take('zhiduan', zd, zdFull.length ? zdFull[0] : null)])]);
    layers.push(['最拧巴的地方：', join([take('rizhu', rz, 2),
      take('zhiduan', zd, zdWeak.length ? zdWeak[0] : (zdFull.length > 1 ? zdFull[1] : null))])]);
    var p5 = find('lu', lu, ['口才', '说话', '表达', '一根筋']) ||
      find('xingge', xg, ['口才', '表达']) ||
      find('zhiduan', zd, ['口舌', '口才']) ||
      find('month', mo, ['口才', '表达']);
    if (!p5) p5 = ['表达这一层，盘里没有单颗星单点占上，就跟着「' + rz['称号'] + '」的底子走：' + rz['核心'], rz.basis[0]];
    layers.push(['表达方式：', p5]);
    var p6 = find('lu', lu, ['争', '不服', '掌控', '霸道']) ||
      find('zhiduan', zd, ['骄傲', '目中无人', '争强', '好胜']) ||
      find('xingge', xg, ['争', '不服']) ||
      find('month', mo, ['争', '不服']);
    if (!p6) p6 = ['自尊和好胜这一层，盘里没有单颗星单点占上，就跟着「' + rz['称号'] + '」的底子走：' + rz['优势'], rz.basis[1]];
    layers.push(['自尊和好胜：', p6]);
    var wsm = wth.summary;
    layers.push(['钱的性格：', [wealthFormPhrase(wsm) + '。', wth.basis[0]]]);
    var msm = mar.summary;
    layers.push(['感情里的性格：', ['感情先钉结论——' + msm.case5 + '，缘分定' + msm.zaowan + '；婚姻的形态定在「' + msm.quality + '」，感情里的你就是这个样子。', mar.basis[0]]]);
    var p9 = find('zhiduan', zd, ['热情', '人际', '呼朋结友', '奔波']) || take('family', fam, 0);
    layers.push(['人际和六亲缘：', p9]);
    var p10 = join([find('zhiduan', zd, ['奔波', '闲不住', '冲动']),
      find('lu', lu, ['行动力', '奔波', '亲力亲为']),
      take('qisha', qs, 0)]);
    layers.push(['做事和扛压：', p10]);
    layers.push(['性格总结：', ['底色是「' + rz['称号'] + '」：' + rz['核心'] + '。长处——' + rz['优势'] + '；短板——' + rz['劣势'] + '。两面都摆在这儿，这就是你这个人。', rz.basis[0]]]);
    var plain = [], basis = [];
    layers.forEach(function (pr) {
      if (pr[1]) { plain.push(pr[0] + pr[1][0]); basis.push(pr[1][1]); }
    });
    return [plain, basis];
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
    var dom = R.runDomains(pan, ds, s2);
    var mp = dom.mangpai;
    var info = pan.dayun.info;
    var stepsList = pan.dayun.steps;
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var quad = pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour;

    function stepEnd(i) { return (i + 1 < stepsList.length) ? stepsList[i + 1].start_year - 1 : stepsList[i].start_year + 9; }

    // ---- 1 盘面核对 ----
    t = []; p = []; b = [];
    t.push('- 代号：' + codename + sampleTag);
    t.push('- 性别：' + (pan.input.gender === 'M' ? '男' : '女'));
    t.push('- 出生时间（北京时间）：' + pan.input.clock_time);
    var corr = pan.solar_correction_minutes;
    t.push('- 真太阳时：' + pan.solar_time + '（校正 ' + (corr >= 0 ? '+' : '') + corr.toFixed(1) + ' 分钟，经度 ' + pan.input.longitude.toFixed(1) + '）');
    t.push('- 八字：' + quad);
    t.push('- 日主：' + dm);
    p.push('先核对再断：你报的出生时间是' + pan.input.clock_time + '（北京时间），换成真太阳时是' + pan.solar_time + '，排出的四柱是' + quad + '，日主' + dm + '。时间、四柱、日主三样对上了，后面的断才作数；哪一样跟家里记的不一样，先停下来把时间核准。');
    b.push('因为排盘先核三样：出生时间' + pan.input.clock_time + '、真太阳时' + pan.solar_time + '、四柱' + quad + '、日主' + dm + '，核对的账摆在这儿，所以先核对再往下断');
    if (pan.flags.length) {
      pan.flags.forEach(function (f) {
        t.push('- 存疑提示【' + f.type + '】' + sanitizeFlagDetail(f.detail));
        p.push(flagPlain(f, pan));
        b.push('因为排盘层对' + quad + '这四柱标了这条存疑：' + f.type + '，所以这一位先核准再往下断，依据就是存疑本身');
      });
    } else {
      t.push('- 排盘层无存疑提示：双口径一致、未临节气与时辰边界。');
      p.push('排盘这一层没有要打问号的地方：两种算法排出来的四柱一致，出生时间不卡节气、不卡时辰交界。盘是实打实的，往下断不用留手。');
      b.push('因为两种算法排出的四柱都是' + quad + '，一字不差，出生时间又不卡节气和时辰交界，所以排盘层下「无存疑」这一断');
    }
    t = t.concat(s2.shensha.tech); p = p.concat(s2.shensha.plain); b = b.concat(s2.shensha.basis);
    sec('盘面核对', t, p, b);

    // ---- 2 性格细断 ----
    t = ds.rizhu.tech.concat(ds.xingge.tech).concat(ds.zhiduan.tech).concat(ds.month.tech).concat(ds.lu.tech);
    var lay = layeredPersonality(pan, ds);
    sec('性格细断', t, lay[0], lay[1]);

    // ---- 3 格局喜忌 ----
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
    var deep = ds.wealth.summary.deep;
    t.push('格局深解析：格局定在「' + deep.geju.txt + '」，生财链定在「' + deep.chain.txt + '」。');
    p.push('格局给你钉死：「' + deep.geju.txt + '」——格成没成、伤在哪儿，看这一句；生财链通没通，定在「' + deep.chain.txt + '」。格局与链是全盘推出来的，不看单颗星。');
    b.push('因为格局成败看全盘组合：格局定在「' + deep.geju.txt + '」、生财链定在「' + deep.chain.txt + '」，财星与食伤的落点在财运章里逐条摆着；子平看星宫喜忌、课程看法门组合，两轨对到同一个格局上，所以格局照这个下');
    ['kongwang', 'jishen'].forEach(function (k) {
      t = t.concat(ds[k].tech); p = p.concat(ds[k].plain); b = b.concat(ds[k].basis);
    });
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
    p.push('喜忌逐项摆明：喜用神是' + xiNames + '——这几位来了帮你，往这几位上靠；忌神是' + jiNames + '——这几位来了耗你，躲着走。喜忌由旺衰定档推出，一项一项对着盘看。');
    b.push('因为喜忌逐项都是旺衰账推出来的：定档' + band + '，喜的是' + xiNames + '、忌的是' + jiNames + '，帮身与耗身两边的账在上面摆着，所以喜忌逐项照这个下');
    t = t.concat(ds.zhifa.tech); p = p.concat(ds.zhifa.plain); b = b.concat(ds.zhifa.basis);
    t.push('具体养法细则' + PENDING);
    sec('格局喜忌', t, p, b);

    // ---- 4 事业 ----
    sec('事业', ds.career.tech.concat(dom.career_extra.tech).concat(mp.shangguan.tech).concat(mp.huise.tech),
      ds.career.plain.concat(dom.career_extra.plain).concat(mp.shangguan.plain).concat(mp.huise.plain),
      ds.career.basis.concat(dom.career_extra.basis).concat(mp.shangguan.basis).concat(mp.huise.basis));

    // ---- 5 财运 ----
    var wsm = ds.wealth.summary;
    var ctP = ds.wealth.plain.slice(), ctB = ds.wealth.basis.slice();
    ctP.push('看财两轨对账：子平这一轨看财星形态——' + (wsm.form || '财星不现') + '，财官归' + (wsm.cai_is_ji ? '忌' : '喜') + '神；课程法门九这一轨看根位、得道与格局——三得道占 ' + wsm.dedao.length + ' 条，格局定在「' + deep.geju.txt + '」。两轨同向的直接断；两轨打架的地方，按已经校准过的口径裁，只留一个结论，不两头说。');
    ctB.push('因为财的账两头都摆着：财星形态是' + (wsm.form || '财星不现') + '、财官归' + (wsm.cai_is_ji ? '忌' : '喜') + '神，这是子平看星与喜忌的一轨；三得道占' + wsm.dedao.length + '条、格局「' + deep.geju.txt + '」，这是课程法门九看财的一轨——材料都从你四柱' + quad + '里出，所以对账照这个下');
    sec('财运', ds.wealth.tech, ctP, ctB);

    // ---- 6 婚姻 ----
    var marPairs = ds.marriage.plain.map(function (p2, i2) { return [p2, ds.marriage.basis[i2]]; })
      .filter(function (pr) { return pr[0].indexOf('桃花') !== 0; });
    var mpMarTech = mp.anhe.tech.concat(mp.qingjie.tech).concat(mp.gudu.tech).concat(mp.spouse.tech).concat(mp.lianai.tech).concat(mp.chuan_marriage.tech);
    var mpMarPlain = mp.anhe.plain.concat(mp.qingjie.plain).concat(mp.gudu.plain).concat(mp.spouse.plain).concat(mp.lianai.plain).concat(mp.chuan_marriage.plain);
    var mpMarBasis = mp.anhe.basis.concat(mp.qingjie.basis).concat(mp.gudu.basis).concat(mp.spouse.basis).concat(mp.lianai.basis).concat(mp.chuan_marriage.basis);
    var msm = ds.marriage.summary;
    var marP = marPairs.map(function (pr) { return pr[0]; }).concat(mpMarPlain);
    var marB = marPairs.map(function (pr) { return pr[1]; }).concat(mpMarBasis);
    marP.push('婚姻两轨对账：子平这一轨看宫星——婚姻宫' + (msm.palace_bad ? '带伤' : '不坏') + '、配偶星' + (msm.star_bad ? '带伤' : '不坏') + '；课程看婚姻这一轨定五型——「' + msm.case5 + '」，定' + msm.zaowan + '婚。两轨同向的直接断；打架的地方按校准过的口径裁，只留一个结论。');
    marB.push('因为婚姻的账两头都摆着：婚姻宫就是日支' + pillars.day.charAt(1) + '、五型定在' + msm.case5 + '、早晚定' + msm.zaowan + '，宫星两面的材料都从你四柱' + quad + '里出；子平看宫星、课程看婚姻，两轨对到同一盘上，所以对账照这个下');
    sec('婚姻', ds.marriage.tech.concat(mpMarTech).concat(dom.taohua.tech).concat(mp.taohua4.tech),
      marP.concat(dom.taohua.plain).concat(mp.taohua4.plain),
      marB.concat(dom.taohua.basis).concat(mp.taohua4.basis));

    // ---- 7 子女 ----
    sec('子女', ds.children.tech.concat(s2.children.tech).concat(dom.children_extra.tech),
      ds.children.plain.concat(s2.children.plain).concat(dom.children_extra.plain),
      ds.children.basis.concat(s2.children.basis).concat(dom.children_extra.basis));

    // ---- 8 六亲 ----
    sec('六亲', dom.family.tech.concat(dom.liuqin_nc.tech).concat(mp.rumu.tech).concat(mp.xiaoren.tech).concat(mp.chuan_family.tech),
      dom.family.plain.concat(dom.liuqin_nc.plain).concat(mp.rumu.plain).concat(mp.xiaoren.plain).concat(mp.chuan_family.plain),
      dom.family.basis.concat(dom.liuqin_nc.basis).concat(mp.rumu.basis).concat(mp.xiaoren.basis).concat(mp.chuan_family.basis));

    // ---- 9 健康 ----
    sec('健康', s2.health.tech.concat(dom.health_extra.tech).concat(mp.chuan_health.tech)
        .concat(ds.hanzao.tech).concat(ds.qisha.tech).concat(ds.risk.tech).concat(mp.chuan_risk.tech),
      s2.health.plain.concat(dom.health_extra.plain).concat(mp.chuan_health.plain)
        .concat(ds.hanzao.plain).concat(ds.qisha.plain).concat(ds.risk.plain).concat(mp.chuan_risk.plain),
      s2.health.basis.concat(dom.health_extra.basis).concat(mp.chuan_health.basis)
        .concat(ds.hanzao.basis).concat(ds.qisha.basis).concat(ds.risk.basis).concat(mp.chuan_risk.basis));

    // ---- 10 大运 ----
    t = []; p = []; b = [];
    t.push('大运' + info.direction + '，' + info.qiyun_age_years + ' 岁 ' + info.qiyun_age_months + ' 个月起运（' + info.start_date + ' 起）。');
    t.push('出生年份 ' + birthYear + ' 年（' + yearGanzhi(birthYear) + '年）。');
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
    sec('大运', t, p, b);

    // ---- 11 流年 ----
    t = ['换运年份是结构上的关口，先把年份与干支摆准：'];
    stepsList.forEach(function (s) {
      t.push('- ' + s.start_year + ' 年（' + yearGanzhi(s.start_year) + '年）：进入 ' + s.pillar + ' 运。');
    });
    p = ['换运年就是换挡年。新运进门的第一年，事多、变动多、人容易乱。上面这几个年份提前标出来：到点先稳住，再发力，别在换挡的年份下重注、签长约。'];
    b = ['因为换运的年份就是每步大运的起步年份：' + stepsList.map(function (s) { return s.start_year + '年进' + s.pillar + '运'; }).join('、') + '，新运在这些年份进门、旧运在这些年份交班，所以这些年份单列出来当关口'];
    var win = [];
    for (var wy = TJ_CUR_YEAR; wy <= TJ_CUR_YEAR + 4; wy++) win.push(wy);
    var ev = [];
    stepsList.forEach(function (s) {
      if (win.indexOf(s.start_year) >= 0) {
        var y = s.start_year;
        ev.push([y, 0, y + '年（' + yearGanzhi(y) + '年）：换运关口——进' + s.pillar + '运。新运进门的第一年，事多、变动多，先稳住再发力，别在这一年下重注、签长约。',
          '因为' + y + '年是' + s.pillar + '运的起步年、干支是' + yearGanzhi(y) + '年，换运年份在上面摆着，所以这一年照关口断']);
      }
    });
    (ds.wealth.rich_years || []).forEach(function (y) {
      if (win.indexOf(y) >= 0) ev.push([y, 1, y + '年（' + yearGanzhi(y) + '年）：发财的年份——这一年在财运章的发财单子上，劲留给这一年。',
        '因为发财年份是逐年扫出来的：' + y + '年干支' + yearGanzhi(y) + '、财星在这一年被引动，财运章里已经钉过，所以流年照这个点名']);
    });
    (ds.wealth.poor_years || []).forEach(function (y) {
      if (win.indexOf(y) >= 0) ev.push([y, 2, y + '年（' + yearGanzhi(y) + '年）：破财的年份——这一年在财运章的破财单子上，这一年钱包看死，不借钱、不担保、不重仓。',
        '因为破财年份是逐年扫出来的：' + y + '年干支' + yearGanzhi(y) + '、财星在这一年被冲动，财运章里已经钉过，所以流年照这个点名']);
    });
    (ds.marriage.chugui_years || []).forEach(function (y) {
      if (win.indexOf(y) >= 0) ev.push([y, 3, y + '年（' + yearGanzhi(y) + '年）：感情的关口年——这一年在婚姻章的单子上，边界守住，烂桃花躲远。',
        '因为感情关口年是逐年扫出来的：' + y + '年干支' + yearGanzhi(y) + '、配偶星在这一年被引动，婚姻章里已经钉过，所以流年照这个点名']);
    });
    ((ds.marriage.summary && ds.marriage.summary.divorce_years) || []).forEach(function (y) {
      if (win.indexOf(y) >= 0) ev.push([y, 4, y + '年（' + yearGanzhi(y) + '年）：婚姻高危年——这一年在婚姻章的离婚高危单子上，这一年多让一步，别在气头上做决定。',
        '因为婚姻高危年是逐年扫出来的：' + y + '年干支' + yearGanzhi(y) + '、婚姻宫在这一年被引动，婚姻章里已经钉过，所以流年照这个点名']);
    });
    ev.sort(function (a, c) { return (a[0] - c[0]) || (a[1] - c[1]); });
    if (ev.length) {
      ev.forEach(function (e) { p.push(e[2]); b.push(e[3]); });
    } else {
      p.push('近几年先摆明：' + TJ_CUR_YEAR + '年到' + (TJ_CUR_YEAR + 4) + '年，换运、发财、破财、感情关口逐项扫过，窗口里一个单点年份都没占上——这几年平着走，照大运的主线过日子。');
      b.push('因为近几年的单子是逐年扫的：从' + TJ_CUR_YEAR + '年扫到' + (TJ_CUR_YEAR + 4) + '年，换运年份、发财年份、破财年份、感情关口年四个单子在这个窗口里都是空的，所以近几年下「平着走」这一断');
    }
    sec('流年', t, p, b);

    // ---- 12 总收尾 ----
    t = []; p = []; b = [];
    t.push('日主' + dm + '，' + band + '（同党占比 ' + fmt1(ratio * 100) + '%，' + verdict + '）。意向' + intent.intent + '，对象' + intent.he_partner +
      (intent.he_to ? '已合到' : '未合到') + '。大运' + info.direction + '，当前所行阶段见大运一节。本报告只含已定版规则的结论，标「规则待补」的章节宁可空着，也不编。');
    var wsum2 = ds.wealth.summary, msum2 = ds.marriage.summary;
    var wealthLine;
    if (wealthTopDisk(wsum2)) wealthLine = '财这一块：财运很大，量级看到亿级——格局、财气、根位、担财四样齐';
    else if (wsum2.cai_is_ji) wealthLine = '财这一块：财官是忌神，钱来得费劲、留不住，先守后攻';
    else if (wsum2['case'] === '身强财旺') {
      wealthLine = '财这一块：身财两停，' + wealthFormPhrase(wsum2) + '，三得道占 ' + wsum2.dedao.length + ' 条';
    }
    else if (wsum2['case']) {
      wealthLine = '财这一块：对上「' + wsum2['case'] + '」，' + wealthFormPhrase(wsum2) + '，三得道占 ' + wsum2.dedao.length + ' 条';
    }
    else {
      wealthLine = '财这一块：' + wealthFormPhrase(wsum2) + '，三得道占 ' + wsum2.dedao.length + ' 条';
    }
    var career1 = ds.career.hits.length ? ds.career.hits[0][0] : '课上速断未给方向';
    var nail = fv.strong
      ? '记住一句：身够硬，往外打。财官都用得上，就怕比劫来分、就怕贪多嚼不烂。'
      : '记住一句：先补身，再担财。身没起来之前，财官全是压力，不是机会。';
    p.push(dm + E.GAN_WUXING[E.GAN.indexOf(dm)] + '日主，「' + ds.rizhu['称号'] + '」的底子。旺衰定档' + band + '。' +
      wealthLine + '。感情这一块：' + msum2.case5 + '，缘分定' + msum2.zaowan + '。事业走' + career1 + '的路。' + nail);
    var tierPart = wealthTopDisk(wsum2) ? '财的量级看到亿级、财运很大' : '财的形态是' + (wsum2.form || '未现') + (wsum2.cai_is_ji ? '、财官归忌神' : '') + '、三得道占' + wsum2.dedao.length + '条';
    b.push('因为收尾只汇总前面钉死的结论：四柱' + quad + '、日主' + dm + '定档' + band + '，' + tierPart + '，姻缘五种情况是' + msum2.case5 + '、早晚定' + msum2.zaowan + '，事业首选是' + career1 + '——每条在各章都有盘面依据摆着，所以收尾照这个下');
    sec('总收尾', t, p, b);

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
      if (k === 'family') return; // 六亲域已含其 meta，避免重复计；子女独立成节直计
      var m = ds[k];
      if (m && typeof m === 'object' && !Array.isArray(m) && m.meta) hits = hits.concat(m.meta);
    });
    ['shensha', 'children', 'health'].forEach(function (k) {
      if (s2[k] && s2[k].meta) hits = hits.concat(s2[k].meta);
    });
    ['career_extra', 'taohua', 'children_extra', 'health_extra', 'family', 'liuqin_nc'].forEach(function (k) {
      if (dom[k] && dom[k].meta) hits = hits.concat(dom[k].meta);
    });
    var meta = { codename: codename, hits: hits, marriage: ds.marriage.summary, wealth: ds.wealth.summary };
    return { text: generate(pan, codename, opts), meta: meta };
  }

  // ---------------- 主题分册 ----------------
  var WANZI_CHAPTERS = ['总论', '性格底色', '学业学历', '事业职业', '财运', '婚姻', '子女', '六亲', '健康对应', '神煞点睛', '大运逐运', '流年关键年', '人生收束'];
  var BOOKS = {
    full: { title: '综合命书', chapters: null },
    wanzi: { title: '万字', chapters: WANZI_CHAPTERS },
    love: { title: '恋爱婚姻册', chapters: ['盘面核对', '婚姻', '六亲', '大运', '流年', '总收尾'] },
    career: { title: '事业册', chapters: ['盘面核对', '性格细断', '格局喜忌', '事业', '大运', '流年', '总收尾'] },
    wealth: { title: '财运册', chapters: ['盘面核对', '格局喜忌', '财运', '大运', '流年', '总收尾'] },
    annual: { title: '流年运势册', chapters: ['盘面核对', '格局喜忌', '大运', '流年', '总收尾'] },
    hepan: { title: '合盘册', dual: true, chapters: HEPAN_CHAPTERS }
  };
  var BOOK_ORDER = ['full', 'wanzi', 'love', 'career', 'wealth', 'annual', 'hepan'];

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
  var FULL_SLIM_CHAPTERS = CHAPTERS; // 旧总览式短版已退役（2027-01-01 定版），综合命书即十二节全文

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
    if (wealthTopDisk(wsm)) {
      seg2.push('钱这一块：' + (wsm['case'] ? '对上「' + wsm['case'] + '」，' : '三种典型情况都不完全对上，看根和得道说话，') +
        '财运很大，量级看到亿级；三得道占 ' + wsm.dedao.length + ' 条。');
    } else {
      seg2.push('钱这一块：' + (wsm['case'] ? '对上「' + wsm['case'] + '」，' : '三种典型情况都不完全对上，看根和得道说话，') +
        wealthFormPhrase(wsm) + '；三得道占 ' + wsm.dedao.length + ' 条。');
    }
    b2.push('财的总结看三样：三情况定在' + (wsm['case'] || '未命中') + '、' +
      (wealthTopDisk(wsm) ? '财运很大、量级看到亿级' : '财的形态是' + wsm.form + '、财官归' + (wsm.cai_is_ji ? '忌' : '喜') + '神') +
      '、得道占 ' + wsm.dedao.length + ' 条');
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

  // ---------------- 万字（2026-12-31 晚新增分册，用户定版） ----------------
  // 独立成册的长文：不分科摆细账，按人盘面信号织成一册完整长文，正文目标 5,000–8,000 字。
  // 数据只许用现有引擎/规则已算出的 summary 与断语，不新造断事口径；
  // 财富呈现走新口径：百万级及以上才把档位醒目标记，低档只叙述形态，不贴档位标签。
  var WX_ORGANS = { '木': '肝胆', '火': '心与小肠', '土': '脾胃', '金': '肺与大肠', '水': '肾与膀胱' };
  function wanziSections(pan, codename) {
    var pillars = pan.pillars, dm = pan.day_master;
    var steps = R.runSteps(pillars);
    var ws = steps[0].result, intent = steps[1].result;
    var ds = R.runDuanshi(pan);
    var s2 = S2.runSections2(pan);
    var dom = R.runDomains(pan, ds, s2);
    var fv = R.favorDuanshi(pillars);
    var gender = pan.input.gender;
    var birthYear = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var quad = pillars.year + ' ' + pillars.month + ' ' + pillars.day + ' ' + pillars.hour;
    var dmWx = E.GAN_WUXING[E.GAN.indexOf(dm)];
    var xiNames = TEN_GODS.filter(function (g) { return fv.xi[g]; }).join('、');
    var jiNames = TEN_GODS.filter(function (g) { return fv.ji[g]; }).join('、');
    var info = pan.dayun.info;
    var dsteps = pan.dayun.steps;
    var cur = currentStep(pan);
    var wsm = ds.wealth.summary;
    var ms = ds.marriage.summary;
    var ce = (dom.career_extra && dom.career_extra.summary) || {};
    var chSum = (dom.children_extra && dom.children_extra.summary) || {};
    var riskSum = (ds.risk && ds.risk.summary) || {};
    var secs = [];
    function sec(title, tech, plain, basis) { secs.push({ title: title, tech: tech, plain: plain, basis: basis || [] }); }
    function gzY(y) { return y + '年（' + yearGanzhi(y) + '年）'; }
    function yearList(ys, cap) { return (ys || []).slice(0, cap).map(gzY).join('、'); }
    function stepEnd(i) { return (i + 1 < dsteps.length) ? dsteps[i + 1].start_year - 1 : dsteps[i].start_year + 9; }
    var curIdx = -1;
    dsteps.forEach(function (s, i) { if (s.pillar === cur.step.pillar && s.start_year === cur.step.start_year) curIdx = i; });
    var nextStep = (curIdx >= 0 && curIdx + 1 < dsteps.length) ? dsteps[curIdx + 1] : null;
    var curMk = curIdx >= 0 ? (ds.dayun_marks[curIdx] || { stem_god: '', branch_god: '', tags: [] }) : { stem_god: '', branch_god: '', tags: [] };
    // ---------- 1 总论 ----------
    var heavy = [];
    if (wealthTopDisk(wsm)) heavy.push('财运是这个盘的重头，财运很大、量级看到亿级，钱这一章要细看');
    else if (wsm['case'] === '身强财旺') heavy.push('财运是这个盘的重头，身财两停，钱这一章要细看');
    else if (wsm.cai_is_ji) heavy.push('财运是这个盘的重头，财官归忌神，钱这一章要细看');
    if (ms.divorce === '有高危') heavy.push('婚姻有高危的年份点着名，婚姻这一章要细看');
    else if (ms.divorce === '有风险') heavy.push('婚姻有风险信号，婚姻这一章要细看');
    if (riskSum.level === '有此险') heavy.push('本人安危有强信号，流年关键年那一章要细看');
    if ((chSum.child_risk || '') === '有风险') heavy.push('子女安危有风险信号，子女这一章要细看');
    sec('总论',
      ['- 八字：' + quad + '，日主' + dm + '，' + dmWx + '行。',
       '- 旺衰定档「' + ws.band + '」，同党占比 ' + fmt1(ws.same_party_ratio * 100) + '%。',
       '- 喜用神：' + xiNames + '；忌神：' + jiNames + '。',
       '- 大运' + info.direction + '，' + info.qiyun_age_years + ' 岁起运；当前行 ' + cur.step.pillar + ' 运（' + cur.step.start_year + ' 年至 ' + cur.end + ' 年）。'],
      ['这一册不分科，一口气把你这一生讲透。先把人钉住：' + dm + dmWx + '日主，「' + ds.rizhu['称号'] + '」的底子——' + ds.rizhu['核心'] +
       '。旺衰这笔账也摆明：帮身的占 ' + fmt1(ws.same_party_ratio * 100) + '%、耗身的占 ' + fmt1((1 - ws.same_party_ratio) * 100) + '%，定档「' + ws.band + '」。' +
       (fv.strong ? '身站得住，财、官、食伤都使得上，你的打法是往外打。' : '身在弱的一边，补身是第一位的事，财官再好也要等身子接得住。') +
       '喜用神是' + xiNames + '，往这几位上靠就是顺；忌神是' + jiNames + '，这几位再热闹也是耗。',
       '往下走的顺序先说清：先看人（性格底色），再看读书与干活（学业学历、事业职业），再看钱（财运），然后是婚姻、子女、六亲、健康、神煞，最后把大运逐运摆开、流年关键年逐个点名，收在人生的关口上。你眼下走的是' + cur.step.pillar + '运（' + cur.step.start_year + '年至' + cur.end + '年），这一册里每一句断语，年份、落点、依据都摆在明处，对着盘一条一条查得到。',
       '先给你交个底，这一册里最重的几块先点出来：' + (heavy.length ? heavy.join('；') + '。' : '各块分量平均，没有哪一块单点爆出强信号——这个盘的题在结构，不在单点。') + '其余的按顺序看下去，每一章的结论都钉了年份和落点，对不上盘的地方，你拿着盘一条一条查。'],
      ['因为这一册的总论只钉三样已经算死的：四柱' + quad + '、日主' + dm + '定档' + ws.band + '（帮身' + fmt1(ws.totals['同党']) + '分、耗身' + fmt1(ws.totals['异党']) + '分），喜用神按旺衰推出是' + xiNames + '，所以总论照这个底子开篇',
       '因为大运' + info.direction + '、' + info.start_date + '起运，现在的年份落在' + cur.step.pillar + '运的区间（' + cur.step.start_year + '年至' + cur.end + '年），全册的章节顺序按人、业、财、婚、亲、健、运排，所以导读照这个顺序下',
       '因为最重的几块是按信号强度挑的：财官归' + (wsm.cai_is_ji ? '忌' : '喜') + '神、离婚定在「' + (ms.divorce || '未定') + '」、本人安危定在「' + (riskSum.level || '未定') + '」、子女安危定在「' + (chSum.child_risk || '未定') + '」，强信号占上的先点名，所以交底照这个挑']);
    // ---------- 2 性格底色 ----------
    var topGods = (ds.xingge.top_gods || []).slice(0, 2);
    sec('性格底色',
      ['- 日主定性：「' + ds.rizhu['称号'] + '」。',
       '- 十神力量前两位：' + (topGods.length ? topGods.join('、') : '无') + '。',
       '- 日干意向：' + intent.intent + '，合' + intent.he_partner + '（' + intent.partner_shishen + '）' + (intent.he_to ? '，天干已合到。' : '，天干未合到。')],
      ['你的性子，底色是「' + ds.rizhu['称号'] + '」：' + ds.rizhu['核心'] + '。长处不藏着：' + ds.rizhu['优势'] +
       (topGods.length ? '。盘里力量最重的两颗星是' + topGods.join('和') + '，性子往这两颗星上偏——做事的劲头和软肋都从这儿来，后面每一章都绕不开它们。' : '。'),
       '短板也摆明，不绕：' + ds.rizhu['劣势'] + '。再看你心里那根弦：日干意向是' + intent.intent + '，一辈子想合的是' + intent.he_partner + '（' + intent.partner_shishen + '）' +
       (intent.he_to ? '，这个字已经在天干里现了形、合到了，想的东西落了地。' : '，这个字没在天干里现形，想的东西还悬着，要等运年把它送到面前。') +
       (intent.contended_by && intent.contended_by.length ? '只是这个字同时被' + intent.contended_by.join('、') + '争合，到手的东西有人抢，留不留得住看你自己的手腕。' : ''),
       ds.qisha.controlled === true
        ? '再补一颗星：七杀在你盘里有制。压力到了你这儿，不变成灾，变成权柄和执行力——扛事、拍板、带人冲，这类活你比别人顶得住。这一条跟你的性子是一套的：外头看着冲，里头有章法。'
        : ds.qisha.controlled === false
        ? '再补一颗星：七杀在你盘里无制。这股冲劲没人管，性子里就带一股顶牛的劲——遇事容易先上头再收场。这一条要自己管：火上头的时候，决定往后推一天，盘里这股劲就伤不到你。'
        : '再补一颗星：七杀在你盘里不现。你的性子里没有那股横冲直撞的劲，行事靠的是盘里其他几颗星的合力——稳是你的底色，冲的事轮不到你打头。'],
      ['因为性格看两头：日主' + dm + '的定性是「' + ds.rizhu['称号'] + '」，十神力量排在前头的是' + (topGods.join('、') || '无') + '，所以底色照这个下',
       '因为日干的意向按' + dm + '的合神推：想合的是' + intent.he_partner + '（' + intent.partner_shishen + '），天干' + (intent.he_to ? '已经现形合到' : '未现形') + '，所以心里那根弦照这个断',
       '因为七杀在盘里' + (ds.qisha.controlled === null || ds.qisha.controlled === undefined ? '不现' : ds.qisha.controlled ? '有制、化成了权柄' : '无制') + '，所以性子里这一股冲劲照这个断']);
    // ---------- 3 学业学历 ----------
    var starNames = (s2.shensha.stars || []).map(function (s) { return s.name; });
    var wenStars = ['文昌', '学堂', '词馆'].filter(function (n) { return starNames.indexOf(n) >= 0; });
    var yinScore = 0, guanScore = 0;
    (ws.ledger || []).forEach(function (e) {
      if (e['十神'] === '正印' || e['十神'] === '偏印') yinScore += e['得分'] || 0;
      if (e['十神'] === '正官' || e['十神'] === '偏官') guanScore += e['得分'] || 0;
    });
    sec('学业学历',
      ['- 学历定档：' + (ce.edu_tier || '未定档') + '。',
       '- 求学顺逆：' + (ce.edu_smooth || '未定') + '。',
       '- 文星：' + (wenStars.length ? wenStars.join('、') + '命中' : '文昌、学堂、词馆均不占') + '。',
       '- 升学关口窗：' + (birthYear + 17) + ' 年至 ' + (birthYear + 19) + ' 年（十七至十九岁）。'],
      ['学历这一块给你定到「' + (ce.edu_tier || '未定档') + '」这一档。' +
       (wenStars.length ? '文星占上了' + wenStars.join('、') + '，读书有星照着，理解和考试的手感比一般人顺。' : '文昌、学堂、词馆这三颗文星你一颗没占上，读书不靠星照，靠的是印星托底和自己下死功夫。') +
       '这一档不是随口给的：印星的账、文星的占位、官印的链条三面都对过了，落点就在这一档。',
       '求学这条路定在「' + (ce.edu_smooth || '未定') + '」：' +
       (ce.edu_smooth === '顺' ? '一路读上去阻力小，该升的学基本能升上去，卡点不在学业本身。' : '中间有波折，升学的关口要多用一分心，状态起伏比成绩本身更要紧。') +
       '关口就压在' + gzY(birthYear + 17) + '到' + gzY(birthYear + 19) + '这三年，十七到十九岁，升学考试全挤在这个窗里——这三年的状态，直接定你学历的落点。'],
      ['因为学历定档看三面：印星在旺衰账上合计 ' + fmt1(yinScore) + ' 分、文星占位是' + (wenStars.length ? wenStars.join('、') : '零颗') + '、官星账 ' + fmt1(guanScore) + ' 分，三面合起来定在「' + (ce.edu_tier || '未定档') + '」，所以学历照这个下',
       '因为升学关口按年龄窗取：出生年加十七到十九岁就是' + (birthYear + 17) + '年至' + (birthYear + 19) + '年，求学顺逆定在「' + (ce.edu_smooth || '未定') + '」，所以关口照这个窗断']);
    // ---------- 4 事业职业 ----------
    var hits = ds.career.hits || [];
    var jobs = ce.jobs || [];
    var mb = pan.columns.month.canggan[0];
    sec('事业职业',
      ['- 速断命中：' + (hits.length ? hits.map(function (h) { return h[0]; }).join('、') : '无') + '。',
       '- 职业点名：' + (jobs.length ? jobs.join('、') : '未点名') + '。',
       '- 学历定档：' + (ce.edu_tier || '未定档') + '（与事业互相印证）。'],
      [hits.length
        ? '干活的路，盘里钉死 ' + hits.length + ' 条：' + hits.map(function (h) { return h[0]; }).join('；') + '。这几条不是菜单，是按你盘里十神做功的路一条一条对出来的——哪条最顺，看排在前头的：' + hits[0][0] + '是你做功最成链的一条，劲往这条上使，事半功倍。'
        : '课上速断逐条对过，你的盘一条没对上——事业方向这一块不硬编。路要靠学历、平台和运程三样往上托，往下看点名的行当，那些是从十神账上推出来的实数。',
       jobs.length
        ? '落到具体行当，点名给你：' + jobs.join('、') + '。排在第一位的是' + jobs[0] + '——这是按做功强弱排的序，越靠前，你的盘在这行里越占便宜。选行先看这个序，再看你自己的兴趣，兴趣改的是心情，改不了盘里的顺逆。'
        : '具体行当这一块，十神账上没有哪条链成势到能点名——先把平台站稳，本事练硬，行当随运程再定，这比硬塞一个行当给你强。',
       '干活这一块最后钉一句：你的事业不靠单点爆发，靠的是路子对、平台稳、运程接得上——路子在这一章，平台看你自己的选择，运程在大运逐运那一章一步一步摆着。三样对上了，事业就是往上走的；有一样脱节，先补那一样。'],
      ['因为事业看做功：月令' + pillars.month + '本气' + mb.gan + '是' + R.shishen(dm, mb.gan) + '，速断命中的是' + (hits.length ? hits.map(function (h) { return h[0]; }).join('、') : '零条') + '，所以路子照这个下',
       '因为职业点名按十神做功的强弱排序：排在前头的是' + (jobs.length ? jobs.join('、') : '无') + '，学历定档' + (ce.edu_tier || '未定档') + '跟这个序互相印证，所以行当照这个点名',
       '因为事业的总账看三样：速断路子、职业点名、学历定档，三样都在这一章对过了，运程在大运里逐运摆着，所以收尾照这个下']);
    // ---------- 5 财运 ----------
    var high = wealthTopDisk(wsm);
    var formP1;
    if (wsm.form === '正财') formP1 = '先说你挣钱的路子：正财当道。你的钱是工夫钱、本事钱——靠稳定的输出、靠日积月累，一笔一笔挣进来。量不在爆发，在持续；路不在偏门，在正行。赌博、股票、期货那类靠运气的钱，跟你的盘不合拍，沾上了就是送钱。';
    else if (wsm.form === '偏财') formP1 = '先说你挣钱的路子：偏财当道。你的钱在机会里、在人脉里、在敢下手的那一下里——来得猛，量也大。这一路的象是起伏大、花钱也大手，钱在你手里过手快。挣钱的本事你不缺，缺的是把钱留住的那道闸。';
    else if (wsm.form === '正偏财两现') formP1 = '先说你挣钱的路子：正财偏财两现，两条路都占着。正财的稳和偏财的猛你都想要——好处是口子多，坏处是心容易散。两条路都抓的人，最后赢的往往是先把一条走通、再用第二条放大的人。';
    else formP1 = '先说你挣钱的路子：原局里正财偏财都不露头，财这一块先天是空的。你的钱不靠原局，靠大运流年往里送——运送财来的年份就是你的年份，运不送的时候，守住本职比四处找钱更划算。';
    if (wsm['case'] === '身弱财旺') formP1 += '再叠上三情况：你对上「身弱财旺」——财在那儿摆着，身担不动。钱对你先是压力后是机会，身子没养起来之前，越大的钱越容易把你压垮。';
    else if (wsm['case'] === '身强财旺') formP1 += '再叠上三情况：你对上「身强财旺」，身财两停——身够硬，财够旺，这是盘里最占便宜的一种财格。';
    else if (wsm['case'] === '身强财弱') formP1 += '再叠上三情况：你对上「身强财弱」——一身劲没处使，财星单薄。你的题不是担不起，是财太少喂不饱这身劲，得自己去把财路开出来。';
    if (wsm.cai_is_ji && wsm['case'] !== '身弱财旺') formP1 += '财官在你盘里归忌神：钱进门先变成压力，来得费劲、留得更难。这一块的基调就一个字，守。';
    if (high) formP1 += '再把最大的实话钉死：你这盘财运很大，量级看到亿级——格局、财气、根位、担财四样占全了才敢这么断，不是往高里捧你。';
    var keepP = '再说守财。财要算你的，得被你得到——课上三条道：' +
      (wsm.dedao.length
        ? '你占上了 ' + wsm.dedao.length + ' 条（' + wsm.dedao.join('、') + '）' +
          (wsm.dedao.length >= 3 ? '，满格。钱到了你手里，落袋的把握是盘里最稳的那一档。'
            : wsm.dedao.length === 2 ? '，占了大半。钱能落袋，漏的那一条道就是你的漏点，防着它。'
            : '，只占一条。抓得不全，钱到手还要防漏，借贷、合伙、担保这三件事上尤其要留手。')
        : '你一条没占上。盘里的财摆在那儿，先天不是你的——要变你的，得靠后天的规矩硬抢：到手的钱先分账留底，剩下的才许动。');
    if (wsm.deep) keepP += '财库这一块，深解析定在「' + wsm.deep.ku.txt + '」；格局定在「' + wsm.deep.geju.txt + '」，生财链定在「' + wsm.deep.chain.txt + '」——库、格、链这三样，定的是你钱的进出节奏和挣钱的天花板，细账在财运册里摆着，这儿只钉结论。';
    var hiSteps = [], pressSteps = [], stealSteps = [];
    dsteps.forEach(function (s, i) {
      var t = (ds.dayun_marks[i] || { tags: [] }).tags;
      if (t.indexOf('财运高点') >= 0) hiSteps.push(s.pillar);
      if (t.indexOf('财来压身') >= 0) pressSteps.push(s.pillar);
      if (t.indexOf('防比劫分财') >= 0) stealSteps.push(s.pillar);
    });
    var caiPlain = [formP1, keepP];
    caiPlain.push((ds.wealth.rich_years && ds.wealth.rich_years.length
      ? '发财的年份给你点出来：' + yearList(ds.wealth.rich_years, 6) + '。这些年财星到、身又担得起，钱是往你兜里走的——年份提前摆明，到点把劲使足。'
      : '发财的年份逐年扫过，没有一年同时占齐「财星到、身担得起」——你的钱不靠流年硬撞，靠大运的底和原局的路子，细水长流。') +
      (ds.wealth.poor_years && ds.wealth.poor_years.length
        ? '破财的年份反着记：' + yearList(ds.wealth.poor_years, 6) + '。这些年提前把钱包看住：不借钱、不担保、不冲动投资——破财年破的从来不是行情，是人情和冲动。'
        : '破财的年份逐年扫过，没有单点爆发的年份——你的钱出问题不在某一年爆雷，在日常的漏，守法在平时。') +
      (ds.wealth.guanfei ? '官非这一条也占上了信号：破财常跟官非连在一起，合同、担保、合伙的字，签之前先把丑话说尽。' : ''));
    caiPlain.push('钱跟运的关系也摆明：' +
      (hiSteps.length ? '财运高点的运有 ' + hiSteps.length + ' 步（' + hiSteps.join('、') + '），这几步是钱往你这边走的运；' : '十步运里没有一步标上财运高点，钱不靠运推，靠原局的路子慢慢攒；') +
      (pressSteps.length ? '财来压身的运有 ' + pressSteps.length + ' 步（' + pressSteps.join('、') + '），这几步钱来先压人，守字当头；' : '') +
      (stealSteps.length ? '防分财的运有 ' + stealSteps.length + ' 步（' + stealSteps.join('、') + '），合伙借贷在这几步里先把账算清。' : '防分财的运一步没标上，钱被分走的风险不在运上。'));
    var caiTech = ['- 财星形态：' + wsm.form + '；三情况：' + (wsm['case'] || '未命中典型') + '；三得道占 ' + wsm.dedao.length + ' 条' + (wsm.dedao.length ? '（' + wsm.dedao.join('、') + '）' : '') + '。',
      '- 财的量级：' + (high ? '财运很大，看到亿级' : '不贴标签，看形态、根气与得道说话') + '。',
      '- 发财年：' + ((ds.wealth.rich_years || []).length ? ds.wealth.rich_years.slice(0, 8).join('、') : '无') + '；破财年：' + ((ds.wealth.poor_years || []).length ? ds.wealth.poor_years.slice(0, 8).join('、') : '无') + '。'];
    if (wsm.deep) caiTech.push('- 深解析：格局「' + wsm.deep.geju.txt + '」，财库「' + wsm.deep.ku.txt + '」，生财链「' + wsm.deep.chain.txt + '」。');
    sec('财运', caiTech, caiPlain,
      ['因为财的路子看财星形态：你盘里财星定在' + wsm.form + (wsm['case'] ? '，三情况对上「' + wsm['case'] + '」' : '，三情况未命中典型') + '，喜忌上财官归' + (wsm.cai_is_ji ? '忌' : '喜') + '神' + (high ? '，财运很大、量级看到亿级' : '') + '，所以挣钱的路子照这个形态下',
       '因为守财看三得道：占上的是' + (wsm.dedao.length ? wsm.dedao.join('、') : '零条') + '，财库与格局的深解析定在' + (wsm.deep ? '「' + wsm.deep.ku.txt + '」「' + wsm.deep.geju.txt + '」' : '未出深解析') + '，所以守财的断法照这个下',
       '因为发财年与破财年是逐年扫的：财星到且身担得起的年份是' + ((ds.wealth.rich_years || []).slice(0, 3).join('、') || '无') + '，财星被冲被劫的年份是' + ((ds.wealth.poor_years || []).slice(0, 3).join('、') || '无') + '，所以年份照这个点名',
       '因为钱跟运的关系是逐运对标记数出来的：财运高点 ' + hiSteps.length + ' 步、财来压身 ' + pressSteps.length + ' 步、防比劫分财 ' + stealSteps.length + ' 步，所以运这一头照这个摆']);
    // ---------- 6 婚姻 ----------
    var marP1 = '婚姻先定形态：你的婚姻是「' + (ms.quality || '未定型') + '」这一型。五种情况对在「' + ms.case5 + '」，缘分定' + ms.zaowan + '——' +
      (ms.zaowan === '早' ? '缘分来得早，年轻时就容易定下来，早定有早定的稳，也要防的是没看清就上车。'
        : ms.zaowan === '晚' ? '缘分来得晚，年轻时谈的多是过路的，真正定下来的在后头——晚定不是坏事，是你的缘分要等盘里的星到位。'
        : '缘分不早不晚，卡在中间——该来的年纪它就来，早催晚拖都改不了这个点。') +
      ((ms.palace_bad || ms.star_bad)
        ? '婚姻宫和配偶星这两头，' + (ms.palace_bad ? '婚姻宫带伤，' : '') + (ms.star_bad ? '配偶星带伤，' : '') + '日子要过得顺，靠的是事后修补的功夫，吵完能和、裂了能补，才是你的过法。'
        : '婚姻宫和配偶星这两头都不带伤，底子是干净的，婚姻的题不在结构，在日常的相处。');
    var marP2 = '段数定在「' + ms.segments + '」。' +
      (ms.divorce === '有高危'
        ? '离婚这一条给你钉死：有高危。高危的年份点名：' + yearList(ms.divorce_years, 5) + '。这几年夫妻宫被冲、配偶星被引动，是婚姻最容易散架的窗口——窗口不是判决，提前知道，吵架都避开这几年做大决定。'
        : ms.divorce === '有风险'
        ? '离婚这一条：有风险，没到高危。信号占上了一部分，差的那一环在婚姻册里摆着——婚姻要稳，靠的是把占上的那几条信号一条一条拆掉。'
        : '离婚这一条给你钉死：没有离婚之忧。夫妻宫不见冲穿刑绝，配偶星不被合走，触发的星不成势——信号逐条查过，一条没占上。这一格你放心。');
    var marP3 = (ms.taohua
        ? '桃花这一块占上了：异性缘不缺，缺的是定下来。桃花多的人，婚姻的题不在有没有人，在选谁和定不定得住。'
        : '桃花这一块不泛滥：缘分的口子不多，来一个是一个，省了挑花的功夫，也少了烂桃花的麻烦。') +
      ((ds.marriage.chugui_years && ds.marriage.chugui_years.length)
        ? '出轨的年份信号在' + yearList(ds.marriage.chugui_years, 4) + '——这几年外头的引动最强，防不防得住看你自己，盘只负责把年份摆明。'
        : '出轨这一条逐年扫过，没有单点引动的年份——你的婚姻要防的是日常磨耗，不是外头的引动。') +
      ((ms.taboos && ms.taboos.length) ? '忌讳这一条摆明：' + ms.taboos.join('、') + '。这几样是盘里点出来的忌讳，碰上了就是给婚姻添堵，选人定事时先避开。' : '');
    sec('婚姻',
      ['- 五种情况：' + ms.case5 + '；缘分定' + ms.zaowan + '婚；段数：' + ms.segments + '。',
       '- 婚姻形态：' + (ms.quality || '见正文') + '；离婚定断：' + (ms.divorce || '见正文') + ((ms.divorce_years && ms.divorce_years.length) ? '，高危年 ' + ms.divorce_years.join('、') : '') + '。',
       '- 桃花：' + (ms.taohua ? '占上了' : '不泛滥') + '；忌讳：' + ((ms.taboos && ms.taboos.length) ? ms.taboos.join('、') : '无') + '。'],
      [marP1, marP2, marP3],
      ['因为婚姻看婚姻宫（日柱' + pillars.day + '）和配偶星两头：五种情况定在「' + ms.case5 + '」、形态定在「' + (ms.quality || '未定型') + '」，宫' + (ms.palace_bad ? '带伤' : '不带伤') + '、星' + (ms.star_bad ? '带伤' : '不带伤') + '，所以形态照这个下',
       '因为段数与离婚是分开判的：段数定在「' + ms.segments + '」，离婚信号定在「' + (ms.divorce || '未定') + '」' + ((ms.divorce_years && ms.divorce_years.length) ? '，高危年从十八岁起逐年扫出' + ms.divorce_years.slice(0, 3).join('、') : '') + '，所以这一条照这个钉死']);
    // ---------- 7 子女 ----------
    var childGods = gender === 'M' ? '正官、偏官' : '食神、伤官';
    var childRisk = chSum.child_risk || '未定';
    sec('子女',
      ['- 子女星：' + childGods + '，共现 ' + s2.children.star_total + ' 处' + (s2.children.toutai ? '，' + s2.children.toutai + '透干' : '，不透干') + '。',
       '- 子女安危定断：' + childRisk + '。'],
      ['子女这一块先看缘分厚薄。子女星在你盘里一共现了 ' + s2.children.star_total + ' 处' +
       (s2.children.toutai ? '，其中' + s2.children.toutai + '透出天干——缘分摆在明处，孩子跟你的牵连是明面上的深。' : '，都不透干——缘分藏在暗处，孩子的事不张扬，牵连在日常里慢慢显。') +
       (s2.children.star_total >= 3 ? '星现得实，子女缘分厚，不止一个的象很明显。'
         : s2.children.star_total >= 1 ? '星有落点，缘分是实打实的有，就是厚薄还要看运年往不往这个方向送。'
         : '子女星一位不现，缘分这一块先天薄——这一格不硬断，靠后天和运年补，细账在子女册里。'),
       childRisk === '有风险'
        ? '安危这一条正面说：风险信号占上了。这一格不吓你，也不瞒你——信号占上的是命里的提醒，落到现实里就是看护：水边、高处、车马、利器，这四样在孩子小时候多上心。信号是纸上的字，看护做到位，字就只是字。'
        : childRisk === '有提示'
        ? '安危这一条：有提示，没到风险那一步。信号只占上一条，第二条没占上——日常看护照常做，不用自己吓自己，盘里摆明的就是这一条提示，防着它就够了。'
        : '安危这一条给你钉死：子女平安，无夭折意外之忧。子女星不逢冲克、子女宫不逢冲刑、时柱不带劫煞亡神、偏印不压星——四条信号逐条查过，全空。依据就是这四条。',
       '子女的事，最后落一句总的：缘分厚薄看星，' +
       (s2.children.star_total >= 3 ? '你的星现得实，这一头是你晚年的靠山，年轻时多陪、多教，老了享的是这份福。' : s2.children.star_total >= 1 ? '你的星有落点，这一头要靠经营，陪伴和规矩给足了，缘分就一年比一年厚。' : '你的星先天不现，这一头不强求，缘分来了珍惜，没来的时候把自己的日子过好。')],
      ['因为子女看子女星（' + childGods + '）和子女宫（时柱' + pillars.hour + '）：星共现 ' + s2.children.star_total + ' 处' + (s2.children.toutai ? '、' + s2.children.toutai + '透干' : '、不透干') + '，安危四条信号定在「' + childRisk + '」，所以子女这一章照这个下',
       '因为子女的总账只看子女星的落点：共现 ' + s2.children.star_total + ' 处，子女宫是时柱' + pillars.hour + '，所以晚年这一头照这个分量下']);
    // ---------- 8 六亲 ----------
    var bijieScore = 0;
    (ws.ledger || []).forEach(function (e) {
      if (e['十神'] === '比肩' || e['十神'] === '劫财') bijieScore += e['得分'] || 0;
    });
    sec('六亲',
      ['- 父星：' + (s2.parents.father || '不现') + '；母星：' + (s2.parents.mother || '不现') + '。',
       '- 六亲定位：父看偏财、无偏财看正财；母看正印、无正印看偏印，年月为先。'],
      ['六亲先看父母。' +
       (s2.parents.father ? '父星是' + s2.parents.father + '，在盘里现了形——父亲这一头是摆得上台面的缘分，帮不帮得上看落点，缘分本身不缺。' : '父星在盘里不现形——父亲这一头的缘分藏得深，相处上容易是聚少离多、各忙各的，情分不在日常的热闹上。') +
       (s2.parents.mother ? '母星是' + s2.parents.mother + '，也现了形——母亲这一头牵连明，家里的大事小事绕不开她。' : '母星在盘里不现形——母亲这一头的缘分淡一层，不是情分薄，是各自的轨道离得远，亲近要靠主动走动。'),
       '六亲的总账往下走：配偶的账在婚姻那一章钉死了，子女的账在子女那一章钉死了，这一章只提醒一句总的——六亲缘分看星现不现、落不落根：现形又落根的，帮得上也靠得住；不现形的，不是没这个人，是缘分要靠后天走动养。年月两柱是六亲的根，你的年月是' + pillars.year + '、' + pillars.month + '，早年的家境和六亲的底子都从这两柱上出，细账在六亲册里逐亲摆着。',
       bijieScore > 0
        ? '父母之外再点一句兄弟姐妹：这一头看比劫。你盘里比劫在旺衰账上合计 ' + fmt1(bijieScore) + ' 分，同辈在你命里是有分量的——帮你的时候是真帮，分你钱的时候也是真分。亲兄弟明算账这六个字，你要记一辈子。'
        : '父母之外再点一句兄弟姐妹：这一头看比劫。你盘里比劫在旺衰账上一分没有，同辈这一头先天淡——兄弟姐妹的缘分靠走动，逢年过节的那份心意，比平时的一百句都顶用。'],
      ['因为六亲定位逐亲查过：父星定在' + (s2.parents.father || '不现') + '、母星定在' + (s2.parents.mother || '不现') + '，年月柱是' + pillars.year + '、' + pillars.month + '，所以六亲总账照这个下',
       '因为兄弟姐妹看比劫的账：比肩、劫财在旺衰账上合计 ' + fmt1(bijieScore) + ' 分，所以同辈这一头的分量照这个下']);
    // ---------- 9 健康对应 ----------
    var extremes = s2.health.extremes || [];
    var shares = s2.health.shares || {};
    var weakEx = extremes.filter(function (e) { return e[1] === '极弱'; });
    var strongEx = extremes.filter(function (e) { return e[1] === '极旺'; });
    var healthP2 = '再往细说：' +
      (weakEx.length ? weakEx.map(function (e) { return e[0] + '行弱，对应' + WX_ORGANS[e[0]] + '这一系是你的短板，平时多上心'; }).join('；') + '。' : '') +
      (strongEx.length ? strongEx.map(function (e) { return e[0] + '行旺，对应' + WX_ORGANS[e[0]] + '这一系火力足，也最容易先出问题，过犹不及'; }).join('；') + '。' : '') +
      (!extremes.length ? '五行账面平，没有哪一系被单点出来——底子平的人，毛病出在熬和累上，不出在先天上。' : '') +
      '健康的细账——哪几年是关口、哪步运要当心——在故障预警和身体保养那两册里逐条摆着。' + HEALTH_DISCLAIMER;
    sec('健康对应',
      ['- 五行占比：' + ['木', '火', '土', '金', '水'].map(function (w) { return w + ' ' + fmt1((shares[w] || 0) * 100) + '%'; }).join('、') + '。',
       '- 极端位：' + (extremes.length ? extremes.map(function (e) { return e[0] + '行' + e[1]; }).join('、') : '无') + '。'],
      [extremes.length
        ? '身体这一块，先点五行里走到极端的：' + extremes.map(function (e) { return e[0] + '行' + e[1] + '，对应' + WX_ORGANS[e[0]] + '这一系'; }).join('；') + '。极旺的那一系容易过载，极弱的那一系容易亏空——保养的方向就从这两个极端上定：旺的要泄、弱的要养。'
        : '身体这一块，五行占比没有走到极端的：哪一行都没过旺、哪一行都没过弱。你的身体底子是平的，保养不靠偏补，靠的是作息和习惯的稳。',
       healthP2],
      ['因为健康看五行占比的极端位：占比是' + ['木', '火', '土', '金', '水'].map(function (w) { return w + fmt1((shares[w] || 0) * 100) + '%'; }).join('、') + '，极端位定在' + (extremes.length ? extremes.map(function (e) { return e[0] + '行' + e[1]; }).join('、') : '无') + '，按课上五行对应取脏腑，所以保养的方向照这个下']);
    // ---------- 10 神煞点睛 ----------
    var shaHits = s2.shensha.hits || [];
    var shaByCol = s2.shensha.by_col || {};
    var notable = (s2.shensha.stars || []).filter(function (s) { return s.notable; });
    var hasTongzi = shaHits.indexOf('童子煞') >= 0;
    sec('神煞点睛',
      ['- 神煞命中：' + shaHits.length + ' 项。',
       '- 带动静的：' + (notable.length ? notable.map(function (s) { return s.name + '（' + COL_CN[s.col] + '）'; }).join('、') : '无') + '。'],
      [notable.length
        ? '神煞里要单点的就这几颗：' + notable.slice(0, 4).map(function (s) { return s.name + '在' + COL_CN[s.col] + (s.tags && s.tags.length ? '，' + s.tags.join('、') : ''); }).join('；') + '。这几颗带动了静——两处同现、冲、合、空亡占上一样，分量就比单现的重，断事的时候要把它们算进去。'
        : '神煞逐项查过，命中的都只是单现一位，没叠加、没冲合——这个盘不靠神煞加分，断事回到十神和格局本身。',
       '逐柱摆明，你对着盘查：' + ['year', 'month', 'day', 'hour'].map(function (c) { return COL_CN[c] + '：' + ((shaByCol[c] || []).length ? shaByCol[c].join('、') : '无'); }).join('；') + '。' +
       (hasTongzi ? '童子煞只点名，不断语——这一颗在单子上，只作登记。' : '神煞是点睛的东西，锦上添花可以，当不了主断，主断永远在格局和十神上。')],
      ['因为神煞按日干、年干、年支、日支四个起例逐项查表：命中 ' + shaHits.length + ' 项，带动静的是' + (notable.length ? notable.map(function (s) { return s.name; }).join('、') : '零项') + '，所以点睛照这个单子下']);
    // ---------- 11 大运逐运 ----------
    var TAG_SENT = {
      '财运高点': '这步运带上了财运高点的标记——财星进运、身又担得起，是十年里最该往钱上使劲的一步。',
      '财来压身': '这步运带上了财来压身的标记——财是来了，身担不动，这十年守比攻重要，钱越大越要稳着接。',
      '防比劫分财': '这步运带上了防比劫分财的标记——比劫进运，钱容易被分、被借、被合伙人拿走，这十年合伙先小人后君子，账目当面算清。',
      '补身蓄力': '这步运带上了补身蓄力的标记——印比进运，先补身、先蓄力，这十年是打地基的运，把本事和底子垫厚，后面的运才接得住。'
    };
    var GOD_CAT = { '正财': '财', '偏财': '财', '正官': '官', '偏官': '官', '正印': '印', '偏印': '印', '食神': '食伤', '伤官': '食伤', '比肩': '比劫', '劫财': '比劫' };
    var CAT_SENT = {
      '财': '这步运的主线是财——钱的事是这十年的正题，进账的机会比别的运多。',
      '官': '这步运的主线是官——名分、职位、规矩是这十年的正题，往上走的台阶在这儿。',
      '印': '这步运的主线是印——学习、贵人、托底是这十年的正题，适合充电和攒资历。',
      '食伤': '这步运的主线是食伤——才华和输出是这十年的正题，靠本事和表达吃饭的劲最足。',
      '比劫': '这步运的主线是比劫——同辈、合伙、竞争是这十年的正题，人和钱都要防分。'
    };
    var dyTech = ['- 大运' + info.direction + '，' + info.qiyun_age_years + ' 岁 ' + info.qiyun_age_months + ' 个月起运（' + info.start_date + ' 起）。'];
    var tagCount = { '财运高点': 0, '财来压身': 0, '防比劫分财': 0, '补身蓄力': 0 };
    ds.dayun_marks.forEach(function (mk) { (mk.tags || []).forEach(function (t) { if (t in tagCount) tagCount[t] += 1; }); });
    var dyPlain = ['十步大运先给个总账：' + info.direction + '，' + info.qiyun_age_years + '岁起运，一步十年。财运高点 ' + tagCount['财运高点'] + ' 步、财来压身 ' + tagCount['财来压身'] + ' 步、防比劫分财 ' + tagCount['防比劫分财'] + ' 步、补身蓄力 ' + tagCount['补身蓄力'] + ' 步——哪步发力、哪步收手，总账先摆这儿，逐运的细账在下面一步一步拆。你现在走的' + cur.step.pillar + '运是第' + (curIdx + 1) + '步，站在这一步往前后看，劲该往哪使，心里先有个数。'];
    var dyBasis = ['因为大运的标记是逐运对出来的：十步里财运高点 ' + tagCount['财运高点'] + ' 步、财来压身 ' + tagCount['财来压身'] + ' 步、防比劫分财 ' + tagCount['防比劫分财'] + ' 步、补身蓄力 ' + tagCount['补身蓄力'] + ' 步，当前年份落在' + cur.step.pillar + '运，所以总账照这个摆'];
    dsteps.forEach(function (s, i) {
      var mk = ds.dayun_marks[i] || { stem_god: '', branch_god: '', tags: [] };
      var end = stepEnd(i);
      dyTech.push('- ' + s.pillar + '运 ' + s.start_year + '–' + end + ' 年：干' + mk.stem_god + '、支本气' + mk.branch_god + (mk.tags.length ? '，标记' + mk.tags.join('、') : '') + '。');
      var para = s.pillar + '运（' + s.start_year + '年至' + end + '年），你' + (s.start_year - birthYear) + '岁到' + (end - birthYear) + '岁这十年。运干' + s.pillar.charAt(0) + '是你的' + mk.stem_god + '，运支' + s.pillar.charAt(1) + '本气是' + mk.branch_god + '。';
      if (mk.tags.length) para += mk.tags.map(function (t) { return TAG_SENT[t] || ''; }).join('');
      else para += CAT_SENT[GOD_CAT[mk.stem_god]] || '';
      dyPlain.push(para);
      dyBasis.push('因为' + s.pillar + '运的干支对你的十神是' + mk.stem_god + '与' + mk.branch_god + (mk.tags.length ? '，财运标记对出「' + mk.tags.join('、') + '」' : '，财运标记一条没对上') + '，所以这步运照这个断');
    });
    sec('大运逐运', dyTech, dyPlain, dyBasis);
    // ---------- 12 流年关键年 ----------
    var riskY = (riskSum.years || []);
    var nowY = new Date().getFullYear();
    var nearText = [nowY, nowY + 1, nowY + 2].map(function (y) {
      var tags = [];
      if ((ds.wealth.rich_years || []).indexOf(y) >= 0) tags.push('发财年');
      if ((ds.wealth.poor_years || []).indexOf(y) >= 0) tags.push('破财年');
      if ((ms.divorce_years || []).indexOf(y) >= 0) tags.push('婚姻高危年');
      if (riskY.indexOf(y) >= 0) tags.push('安危观察年');
      var st = null;
      dsteps.forEach(function (s, i) { if (y >= s.start_year && y <= stepEnd(i)) st = s; });
      return gzY(y) + (st ? '走' + st.pillar + '运' : '') + (tags.length ? '，占上' + tags.join('、') : '，没有单点信号，是平年');
    }).join('；');
    sec('流年关键年',
      ['- 换运年：' + dsteps.map(function (s) { return s.start_year; }).join('、') + '。',
       '- 发财年：' + ((ds.wealth.rich_years || []).length ? ds.wealth.rich_years.slice(0, 8).join('、') : '无') + '；破财年：' + ((ds.wealth.poor_years || []).length ? ds.wealth.poor_years.slice(0, 8).join('、') : '无') + '。',
       '- 婚姻高危年：' + ((ms.divorce_years && ms.divorce_years.length) ? ms.divorce_years.join('、') : '无') + '；安危观察年：' + (riskY.length ? riskY.join('、') : '无') + '。'],
      ['关键年份先钉换运的关口：' + dsteps.map(function (s) { return s.start_year + '年进' + s.pillar + '运'; }).join('、') + '。换运年就是换挡年，新运进门的第一年事多、变动多——到点先稳住再发力，别在换挡的年份下重注、签长约。',
       '把发财和破财的年份摆在一条线上看：' +
       ((ds.wealth.rich_years && ds.wealth.rich_years.length) ? yearList(ds.wealth.rich_years, 5) + '是进账的窗，' : '进账这一头没有单点的年份，') +
       ((ds.wealth.poor_years && ds.wealth.poor_years.length) ? yearList(ds.wealth.poor_years, 5) + '是出账的坎，' : '出账这一头没有单点的年份，') +
       '进账的窗里使劲、出账的坎前收手，这一进一收就是你流年的节奏。',
       '婚姻和安危的关口年单列：' +
       ((ms.divorce_years && ms.divorce_years.length) ? '婚姻高危在' + yearList(ms.divorce_years, 4) + '；' : '婚姻没有单点的高危年；') +
       (riskY.length ? '本人安危的观察窗在' + yearList(riskY, 3) + '，这几年是' + (riskSum.level === '有此险' ? '强信号占上的年份，车马、水火、高处都要避' : '单点引动的年份，当心不当回事就行') + '。' : '本人安危逐年扫过，没有单点的观察年。') +
       '关口年不是判决书，是提醒你提前布防的日历。',
       '眼下三年单独点出来：' + nearText + '。近的先防，远的先记——这一册的年份都是提前摆的，到了年份再翻出来对。'],
      ['因为换运年就是大运的起始年：' + dsteps.map(function (s) { return s.start_year; }).join('、') + '逐年对过，发财年与破财年按财星到不到、身担不担得起逐年扫出，所以关口照这个摆',
       '因为婚姻高危年从十八岁起逐年扫夫妻宫与配偶星的引动，安危观察年按' + ((riskSum.signals || []).join('、') || '无信号') + '这几条信号逐年对出，定在「' + (riskSum.level || '未定') + '」，所以关口年照这个单列',
       '因为近三年按今年起算逐年对信号：' + nowY + '年至' + (nowY + 2) + '年落在' + cur.step.pillar + '运里，发财、破财、婚姻、安危四样信号逐年查过，所以近三年照这个点名']);
    // ---------- 13 人生收束 ----------
    var curAction;
    if (curMk.tags.indexOf('财运高点') >= 0) curAction = '眼下这步运给你的话就一句：劲往钱上使，窗口不等人，这十年是你离钱最近的十年。';
    else if (curMk.tags.indexOf('财来压身') >= 0) curAction = '眼下这步运给你的话就一句：守。钱会来找你，接之前先问身子接不接得住，接不住的钱一分不要。';
    else if (curMk.tags.indexOf('防比劫分财') >= 0) curAction = '眼下这步运给你的话就一句：账算在前面。合伙、借贷、担保，先小人后君子，感情再好也要落在纸上。';
    else if (curMk.tags.indexOf('补身蓄力') >= 0) curAction = '眼下这步运给你的话就一句：养。把身子、本事、底子垫厚，这十年攒下的，都是下一步运的本钱。';
    else curAction = '眼下这步运给你的话就一句：顺着运干' + curMk.stem_god + '的主线走，不贪多，不逆运，把这步运的分内事做满。';
    sec('人生收束',
      ['- 当前运：' + cur.step.pillar + '（' + cur.step.start_year + ' 年至 ' + cur.end + ' 年）' + (curMk.tags.length ? '，标记' + curMk.tags.join('、') : '') + '。',
       '- 下一步运：' + (nextStep ? nextStep.pillar + '，' + nextStep.start_year + ' 年换挡' : '无（单子上最后一步）') + '。'],
      ['最后收束到人生的关口上。你现在站在' + cur.step.pillar + '运里（' + cur.step.start_year + '年至' + cur.end + '年），这步运的标记是' + (curMk.tags.length ? curMk.tags.join('、') : '无标记') + '——这十年的主线就压在这几个字上。' +
       (nextStep ? '下一步运是' + nextStep.pillar + '运，' + nextStep.start_year + '年换挡——换挡前一年就把手头的事收拢，别让旧运的尾巴拖进新运。' : '这步运是单子上的最后一步，后面的日子按这步运的底子往下过。'),
       '一生的关口就这几个，钉死在这儿：' +
       ((ds.wealth.rich_years && ds.wealth.rich_years.length) ? '发财最实的年份在' + gzY(ds.wealth.rich_years[0]) + '，劲留给那一年；' : '') +
       ((ds.wealth.poor_years && ds.wealth.poor_years.length) ? '破财最要防的是' + gzY(ds.wealth.poor_years[0]) + '，那一年钱包看死；' : '') +
       '婚姻的结论是' + ms.case5 + '、定' + ms.zaowan + '婚；子女安危定在「' + childRisk + '」；身体的极端位在' + (extremes.length ? extremes.map(function (e) { return e[0] + '行' + e[1]; }).join('、') : '无，平着走') + '。' +
       (fv.strong ? '收个尾：你的底子是身站得住的人，一生赢在敢往外打；输，也只会输在贪多和收不住手上。把这两样管住，这个盘就全是你的。' : '收个尾：你的底子是先养身、后发力的人，一生赢在顺序对——先把身子和本事垫厚，财和位自己会跟上；输，也只会输在顺序反了、身没起来就去扛大钱。'),
       curAction],
      ['因为收束只汇总前面钉死的结论：当前运' + cur.step.pillar + '的标记是' + (curMk.tags.length ? curMk.tags.join('、') : '无') + '，婚姻定在' + ms.case5 + '、子女安危定在「' + childRisk + '」，每条在各章都有盘面依据摆着，所以收束照这个下',
       '因为行动句只看当前运的标记：' + cur.step.pillar + '运干' + curMk.stem_god + '、标记' + (curMk.tags.length ? curMk.tags.join('、') : '无') + '，所以这一句照这个标记下']);
    return secs;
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
      basis.push('因为感情的总结就看婚姻宫和配偶星两头：你的五种情况定在' + ms.case5 + '、早晚定' + ms.zaowan + '，这两条在婚姻章里都有盘面摆着，所以开篇先钉这个');
      plain.push('细账在婚姻章里一条一条摆。桃花也在婚姻章里，家这一块看六亲章，年份看流年，运程看大运。');
      basis.push('因为这一册就是按' + quad + '这个盘的婚姻章、六亲章、流年和大运排的，所以细账照这个顺序往下看');
    } else if (bookId === 'career') {
      if (ds.career.hits.length) {
        plain.push('这一册只看干活的路，先把结论钉在最前面：你是「' + ds.rizhu['称号'] + '」的底子，路子钉死 ' + ds.career.hits.length + ' 条。');
        basis.push('因为日主' + dm + '的定性就是「' + ds.rizhu['称号'] + '」，事业的路子又是速断逐条对出来的、命中 ' + ds.career.hits.length + ' 条，所以事业册开篇先钉这个总账');
      } else {
        plain.push('这一册只看干活的路，先把结论钉在最前面：你是「' + ds.rizhu['称号'] + '」的底子，课上速断逐条对过，一条没对上——方向不硬编。');
        basis.push('因为日主' + dm + '的定性就是「' + ds.rizhu['称号'] + '」，速断又逐条对过一条没命中、事业方向没有盘面可依，所以开篇照「不硬编」下');
      }
      plain.push('细账在事业章里一条一条摆。底盘看格局喜忌，运程看大运，年份看流年。');
      basis.push('因为这一册就是按' + quad + '这个盘的格局喜忌、事业章、大运和流年排的，所以细账照这个顺序往下看');
    } else if (bookId === 'wealth') {
      var wsm = ds.wealth.summary;
      if (wealthTopDisk(wsm)) {
        plain.push('这一册只看钱，先把结论钉在最前面：' +
          (wsm['case'] ? '对上「' + wsm['case'] + '」。' : '三种典型情况都不完全对上，看根和得道说话。') +
          '财运很大，量级看到亿级。三得道占 ' + wsm.dedao.length + ' 条。');
      } else {
        plain.push('这一册只看钱，先把结论钉在最前面：' +
          (wsm['case'] ? '对上「' + wsm['case'] + '」。' : '三种典型情况都不完全对上，看根和得道说话。') +
          wealthFormPhrase(wsm) + '。三得道占 ' + wsm.dedao.length + ' 条。');
      }
      basis.push('因为财的总结看三样：三情况定在' + (wsm['case'] || '未命中') + '、' + (wealthTopDisk(wsm) ? '财运很大、量级看到亿级' : '财的形态是' + wsm.form + '、财官归' + (wsm.cai_is_ji ? '忌' : '喜') + '神') + '、得道占 ' + wsm.dedao.length + ' 条，这三样在财运章里都有盘面摆着，所以开篇先钉这个');
      plain.push(wsm.cai_is_ji
        ? '财官是忌神：钱来得费劲、留不住。这一册的基调就一个字——守。'
        : '财官是喜神：钱是实打实往兜里走的。这一册的基调就一个字——担。');
      basis.push('因为财官在你盘里归' + (wsm.cai_is_ji ? '忌' : '喜') + '神，基调由喜忌定，所以这一册的基调照这个下');
      var deepW = wsm.deep || {};
      if (deepW.geju) {
        plain.push('深读一句钉在前面：格局定在「' + deepW.geju.txt + '」，财库定在「' + deepW.ku.txt + '」，生财链定在「' + deepW.chain.txt + '」。深解析的细账在财运章里一条一条摆。');
        basis.push('因为深读的格局、财库、生财链三样都是从' + quad + '这个盘里逐项对出来的：格局' + deepW.geju.txt + '、财库' + deepW.ku.txt + '、生财链' + deepW.chain.txt + '，财星的落点、库的冲合、链的源头果子在财运章里逐条有盘面依据，所以开篇先钉这个');
      }
      plain.push('细账在财运章里一条一条摆。补给看格局喜忌，运程看大运。');
      basis.push('因为这一册就是按' + quad + '这个盘的财运章、格局喜忌和大运排的，所以细账照这个顺序往下看');
    } else { // annual
      var cur = currentStep(pan);
      plain.push('这一册只看时间和运，先把结论钉在最前面：现在走的是' + cur.step.pillar + '运（' + cur.step.start_year + ' 年至 ' + cur.end + ' 年）。');
      basis.push('因为现在的年份落在' + cur.step.pillar + '运的区间里（' + cur.step.start_year + ' 年至 ' + cur.end + ' 年），所以流年册开篇先钉这一步运');
      plain.push('哪步发力、哪步收手，大运里一步一步摆清；换运的年份是关口，流年一章把年份和干支钉死。');
      basis.push('因为大运一步十年、换运年就是关口，' + quad + '这个盘的换运年份都在流年一章里摆着，所以这一条照大运的步子下');
    }
    return { title: '开篇总断', tech: tech, plain: plain, basis: basis };
  }

  function generateBook(pan, codename, bookId, opts) {
    var book = BOOKS[bookId];
    if (!book) throw new Error('未知分册：' + bookId);
    if (book.dual) throw new Error('合盘册要两个人：填好第二人，点「合」生成。');
    if (bookId === 'full') {
      // 综合命书（2027-01-01 定版）：就是十二节定版顺序的完整命书本身，
      // 与 generate() 逐字一致；总览式短版就此退役。
      return generate(pan, codename, opts);
    }
    if (bookId === 'wanzi') {
      // 万字（2026-12-31 晚新增）：独立长文成册，不从十六章切，标题不带代号。
      var wz = wanziSections(pan, codename);
      var LW = ['# ' + book.title, ''];
      return scrubOut(LW.concat(renderSections(wz)).join('\n'));
    }
    var secs = splitSections(generate(pan, codename, opts)).secs;
    // 分册不再重复客户名字（2026-12-31 用户定：名字只在最开始出现）：标题、开篇、盘面核对里都去掉
    if (secs['盘面核对']) {
      secs['盘面核对'] = secs['盘面核对'].split('\n')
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
    var wHeadline;
    if (wealthTopDisk(wsm)) wHeadline = '财运 · 财运很大 · 亿级量级';
    else if (wsm.cai_is_ji) wHeadline = '财运 · 财官忌神 · 先守后攻';
    else if (wsm['case']) wHeadline = '财运 · ' + wsm['case'];
    else if (wsm.form === '正财') wHeadline = '财运 · 正财的路子 · 稳扎稳打';
    else if (wsm.form === '偏财') wHeadline = '财运 · 偏财的路子 · 来得猛去得快';
    else if (wsm.form === '正偏财两现') wHeadline = '财运 · 正偏财两现 · 口子多';
    else wHeadline = '财运 · 财星不现 · 看运年送';
    out['财务使用守则'] = card('财富', '财', wHeadline, wRows);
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
    var lqRules = (dom.liuqin_nc.meta || []).map(function (m) { return m.rule; });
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
    // ---- 万字十三章核心图（2026-12-31 晚新增） ----
    var birthYearW = parseInt(pan.input.clock_time.slice(0, 4), 10);
    var wenStarsW = ['文昌', '学堂', '词馆'].filter(function (n) {
      return (s2.shensha.stars || []).some(function (s) { return s.name === n; });
    });
    var topGodsW = (ds.xingge.top_gods || []).slice(0, 2);
    var stepsW = pan.dayun.steps;
    var curIdxW = -1;
    stepsW.forEach(function (s, i) { if (s.pillar === cur.step.pillar && s.start_year === cur.step.start_year) curIdxW = i; });
    var nextStepW = (curIdxW >= 0 && curIdxW + 1 < stepsW.length) ? stepsW[curIdxW + 1] : null;
    out['总论'] = card('总论', '论', '定档 · ' + ws.band, [
      ['同党占比', fmt1(ws.same_party_ratio * 100) + '%'],
      ['喜用', xiNames],
      ['忌神', jiNames],
      ['当前运', cur.step.pillar + ' · ' + cur.step.start_year + '–' + cur.end + ' 年']
    ]);
    out['性格底色'] = card('性格', '性', '「' + ds.rizhu['称号'] + '」', [
      ['力量前二', topGodsW.join('、') || '—'],
      ['意向', intent.intent + ' · 合 ' + intent.he_partner],
      ['合到', intent.he_to ? '已合到' : '未合到']
    ]);
    out['学业学历'] = card('学业学历', '学', '学历 · ' + (ceSum.edu_tier || '未定档'), [
      ['求学', ceSum.edu_smooth || '—'],
      ['文星', wenStarsW.length ? wenStarsW.join('、') : '不占'],
      ['关口', (birthYearW + 17) + '–' + (birthYearW + 19) + ' 年']
    ]);
    out['事业职业'] = card('事业职业', '业',
      hits.length ? '路子 ' + hits.length + ' 条' : '「' + ds.rizhu['称号'] + '」的底子', [
        ['首选路子', hits.length ? hits[0][0] : '速断未命中'],
        ['职业点名', (ceSum.jobs && ceSum.jobs.length) ? ceSum.jobs.join('、') : '未点名'],
        ['学历', ceSum.edu_tier || '—']
      ]);
    out['财运'] = card('财富', '财', wHeadline, wRows);
    out['婚姻'] = card('婚姻', '婚', ms.case5, mRows);
    out['子女'] = card('子女', '子', '子女星 · ' + s2.children.star_total + ' 处', chRows);
    out['六亲'] = card('六亲', '亲',
      '父星 ' + (s2.parents.father || '不现') + ' · 母星 ' + (s2.parents.mother || '不现'), [
        ['父星', s2.parents.father || '不现'],
        ['母星', s2.parents.mother || '不现'],
        ['定位', '年月为先 · 细账在正文']
      ]);
    out['健康对应'] = card('身体保养', '健',
      extremes.length ? extremes.map(function (e) { return e[0] + '行' + e[1]; }).join(' · ') : '五行无极端位',
      hRows);
    out['神煞点睛'] = out['神煞'];
    out['大运逐运'] = card('大运路线', '运', '当前 · ' + cur.step.pillar + '运', [
      ['起运', pan.dayun.info.qiyun_age_years + ' 岁'],
      ['财运高点', hiN + ' 步'],
      ['要守的运', pressN + ' 步'],
      ['换挡年', nextStepW ? nextStepW.start_year + ' 年进 ' + nextStepW.pillar : '无']
    ]);
    out['流年关键年'] = card('关键年份', '年', '下个关口 · ' + fut[0].start_year + ' 年',
      fut.map(function (s) { return [s.start_year + ' 年', '进 ' + s.pillar + ' 运（' + yearGanzhi(s.start_year) + '年）']; }));
    out['人生收束'] = card('收束', '束', '关口钉死 · 看正文', [
      ['发财最实', (ds.wealth.rich_years && ds.wealth.rich_years.length) ? ds.wealth.rich_years[0] + ' 年' : '无单点'],
      ['破财最防', (ds.wealth.poor_years && ds.wealth.poor_years.length) ? ds.wealth.poor_years[0] + ' 年' : '无单点'],
      ['婚姻', ms.case5],
      ['子女安危', chSum.child_risk || '—']
    ]);
    // 十二节新名映射（2027-01-01 定版）：新名指向同一张现成核心图，旧键保留作别名
    out['盘面核对'] = out['神煞'];
    out['性格细断'] = out['性格底色'];
    out['格局喜忌'] = out['出厂配置'];
    out['事业'] = out['学业事业使用说明'];
    out['财运'] = out['财务使用守则'];
    out['婚姻'] = out['感情使用说明'];
    out['子女'] = out['子女说明'];
    out['六亲'] = out['六亲说明'];
    out['健康'] = out['身体保养手册'];
    out['大运'] = out['人生阶段路线图'];
    out['流年'] = out['关键年份提醒'];
    out['总收尾'] = out['人生收束'];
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
  var G_EXEMPT = { '婚姻': ['盘面如此，实情待校准'] };
  // 注：不用 (?<!\d) 后行断言——iOS Safari 16.4 之前不支持 lookbehind，
  // 整个 report.js 会解析失败。改用普通正则＋循环内手动检查前一字符是否为数字。
  var YEAR_RE = /(1[89]\d{2}|20\d{2})(?!\d)/g;
  var YEAR_GZ_RE = /(1[89]\d{2}|20\d{2})\s*年\s*[（(]\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*年?\s*[）)]/g;
  var YEAR_GZ_RE2 = /(1[89]\d{2}|20\d{2})\s*年为\s*([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])\s*年/g;
  function precededByDigit(text, idx) { return idx > 0 && /\d/.test(text.charAt(idx - 1)); }

  var FACT_TOKEN_RE = /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]|\d|年柱|月柱|日柱|时柱|正财|偏财|正官|偏官|正印|偏印|比肩|劫财|食神|伤官|比劫|印星|财星|官星|官杀|七杀/;
  var MUST_OUT = {
    '婚姻': ['段数给你钉死', '出轨这一条给你钉死', '家外有家这一条给你钉死',
      '早晚给你钉死', '属相给你钉死·适合', '属相给你钉死·忌讳', '出轨的年份给你钉死'],
    '事业': ['适合的行业给你钉死', '现在干的行当给你钉死'],
    '财运': ['发财的年份给你钉死', '破财的年份给你钉死', '官非破财给你钉死'],
    '格局喜忌': ['旺衰定档']
  };
  var FLOW_STEPS = [
    ['排盘', '盘面核对', ['八字', '日主']],
    ['定日主', '性格细断', ['日主定性']],
    ['旺衰', '格局喜忌', ['旺衰定档']],
    ['喜用', '格局喜忌', ['喜用神']],
    ['六亲', '六亲', ['父星', '母星']],
    ['财', '财运', ['财星形态']],
    ['官', '财运', ['官非破财给你钉死']],
    ['姻缘', '婚姻', ['婚姻星']],
    ['子女', '子女', ['子女星']],
    ['父母', '六亲', ['父母宫']],
    ['健康', '健康', ['不是医学诊断']],
    ['神煞', '盘面核对', ['神煞']],
    ['大运', '大运', ['起运']],
    ['流年', '流年', ['换运年份']]
  ];
  var MODULE_CHAPTER = { '姻缘': '婚姻', '看财': '财运', '行业': '事业' };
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
    var roadmap = section(text, '大运');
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
    var health = section(text, '健康');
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
      if (ch === '健康') return;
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
    var finSec = section(text, '财运');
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
            if (/\d+\s*(万|亿)/.test(s) || /[一二三四五六七八九十百千几]+\s*(万|亿|千)\s*到\s*[一二三四五六七八九十百千几]+\s*(万|亿|千)/.test(s)) {
              violations.push('(s) 财富事件断语带具体金额（新口径只许年份量级）：' + ch + '「' + s.slice(0, 24) + '…」');
            } else if (mh[0].source.indexOf('^发财') === 0 && !/(量级|小进小出)/.test(s)) {
              violations.push('(s) 发财年断语无量级定性：' + ch + '「' + s.slice(0, 24) + '…」');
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
    if (bookId === 'full') return validateReport(text, pan, meta);
    if (bookId === 'wanzi') return validateCore(text, pan, WANZI_CHAPTERS, 'ifPresent', meta, false);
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
  var CROSS_EXEMPT = { '盘面核对': true, '健康': true, '流年': true };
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
