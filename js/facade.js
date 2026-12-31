/* 天机 · 门面入口（第二十四节）
 * 首页功能入口一排：综合命书 / 五分册 / 合盘 / 问星衡 / 历史档案，
 * 外加合盘场景标签（感情合婚 / 事业合伙 / 亲子）。
 * 只做导航与标题层：不碰排盘、断事、合盘引擎，不改 auth.js。
 * 场景只存本机（localStorage），进合盘时在合盘框顶部出一行场景题字。
 */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function qs(sel) { return document.querySelector(sel); }

  var SCENE_KEY = 'tianji-hepan-scene';
  var scene = '';
  try { scene = localStorage.getItem(SCENE_KEY) || ''; } catch (e) { scene = ''; }

  function hasResult() {
    var r = $('result');
    return !!r && !r.hidden;
  }
  function scrollToEl(el) {
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function gotoForm() {
    scrollToEl(qs('.form-card'));
    var name = $('f-name');
    if (name) setTimeout(function () { try { name.focus({ preventScroll: true }); } catch (e) {} }, 450);
  }
  /* 打开折叠区并切到指定分册页签（走 app.js 自己的页签点击逻辑） */
  function openBook(bookId) {
    var fold = $('detail-fold');
    if (fold) fold.open = true;
    var tab = qs('.book-tab[data-book="' + bookId + '"]');
    if (tab) tab.click();
    setTimeout(function () { scrollToEl($('report-card')); }, 60);
  }

  /* ---------- 合盘场景 ---------- */
  function syncChips() {
    document.querySelectorAll('.scene-chip').forEach(function (c) {
      c.classList.toggle('on', c.getAttribute('data-scene') === scene);
    });
  }
  function syncSceneLine() {
    var line = $('hp-scene-line'), box = $('hepan-box');
    if (!line || !box) return;
    var show = !!scene && !box.hidden;
    line.hidden = !show;
    if (show) line.textContent = '合盘场景 · ' + scene;
  }
  function setScene(name, note) {
    scene = name || '';
    try {
      if (scene) localStorage.setItem(SCENE_KEY, scene);
      else localStorage.removeItem(SCENE_KEY);
    } catch (e) {}
    syncChips();
    syncSceneLine();
    var noteEl = $('scene-note');
    if (noteEl) {
      if (note && scene) {
        noteEl.hidden = false;
        noteEl.textContent = note;
      } else {
        noteEl.hidden = true;
        noteEl.textContent = '';
      }
    }
  }
  document.querySelectorAll('.scene-chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var name = chip.getAttribute('data-scene');
      if (scene === name) { setScene(''); return; } /* 再点一次取消 */
      if (hasResult()) {
        setScene(name);
        openBook('hepan');
      } else {
        setScene(name, '场景已记下：' + name + '。先把主盘排好，排好后进合盘就按这个场景看。');
        gotoForm();
      }
    });
  });

  /* 合盘框显隐变化时同步场景题字（页签切换走 app.js，这里只观察） */
  var hpBox = $('hepan-box');
  if (hpBox && window.MutationObserver) {
    new MutationObserver(syncSceneLine).observe(hpBox, { attributes: true, attributeFilter: ['hidden'] });
  }
  var tabs = qs('.book-tabs');
  if (tabs) tabs.addEventListener('click', function () { setTimeout(syncSceneLine, 0); });

  /* ---------- 五个入口 ---------- */
  function goQA() {
    var target = qs('#qa-sec, #wxh-sec, #ask-sec, [data-qa-sec]');
    if (target) { scrollToEl(target); return; }
    /* 问答区尚未落地时的落点：有结果去报告卡，没有先排盘 */
    if (hasResult()) {
      var fold = $('detail-fold');
      if (fold) fold.open = true;
      setTimeout(function () { scrollToEl($('report-card')); }, 60);
    } else {
      gotoForm();
    }
  }
  function goHistory() {
    var rec = $('records-sec');
    if (rec && !rec.hidden) { scrollToEl(rec); return; } // 本地保存模式：去「我的记录」
    var chartsBtn = $('btn-my-charts'), myBar = $('my-bar');
    if (chartsBtn && myBar && !myBar.hidden) { chartsBtn.click(); return; }
    var entry = $('auth-entry');
    if (entry) { entry.click(); return; } /* 未登录先走登录入口；后端未配置时该按钮不存在 */
    gotoForm();
  }
  document.querySelectorAll('.entry-tile').forEach(function (tile) {
    tile.addEventListener('click', function () {
      var go = tile.getAttribute('data-go');
      if (go === 'qa') { goQA(); return; }
      if (go === 'history') { goHistory(); return; }
      if (!hasResult()) { gotoForm(); return; }
      if (go === 'full') openBook('full');
      else if (go === 'hepan') openBook('hepan');
      else if (go === 'books') {
        var fold = $('detail-fold');
        if (fold) fold.open = true;
        setTimeout(function () { scrollToEl($('report-card')); }, 60);
      }
    });
  });

  syncChips();
  syncSceneLine();
  /* 给后续接线留的口子：问星衡区落地后可直接 TianjiFacade.openBook('hepan') 等 */
  window.TianjiFacade = {
    openBook: openBook,
    setScene: function (name) { setScene(name); },
    getScene: function () { return scene; }
  };
})();
