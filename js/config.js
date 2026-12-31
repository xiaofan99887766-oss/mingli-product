/* 本地保存模式（2026-12-31 用户定版）：不用验证码、不用注册、不用邀请码。
 * 打开就排盘，输过的盘自动存进本机「我的记录」（localStorage），
 * 点记录直接调出重排。账号系统（Supabase 注册/登录/云端存盘）整套休眠，
 * 代码与后端都留着，置 false 即可恢复。 */
window.TIANJI_LOCAL_MODE = true;

/* 在线配音服务（2026-12-31）：排盘后把逐场旁白稿发给它，现合成御用声音 B 的
 * 逐场音频回传，电影随即带配音。地址为空 = 不启用（电影只有音乐）。
 * token 只是随手拦一下的门闩，真限流在服务端（按 IP 限量）。 */
window.TIANJI_VOICE_API = '';
window.TIANJI_VOICE_TOKEN = 'wQADdyYBzcQoIzi7OEWurGrxEtv2La7-';

/* 天机 · 后端连接配置（已开通，2026-12-30）
 * Supabase 项目 hxeebsrtlpjhlrnbznva：url = Project URL，anonKey = anon public key
 * （公开 key，配合数据库 RLS 使用，本来就该放前端；service_role key 绝不进前端）。
 * 两项已填 → 站点开启真注册门禁（web/js/gate.js）：邮箱验证码登录＋邀请码注册。
 * 建表与种子码步骤见 ~/workspace/mingli-product/backend/README.md 与 seed_codes.sql。
 */
window.TIANJI_BACKEND = {
  url: 'https://hxeebsrtlpjhlrnbznva.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh4ZWVic3J0bHBqaGxybmJ6bnZhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg2MjgzMzgsImV4cCI6MjExNDIwNDMzOH0.6j8TsBFgqK3JUWv167_gsut26t-LeHC1EPsK76AcIEM'
};

/* 全站共用一个 Supabase 客户端（单例）。gate/auth/invite 三个模块各建一个
 * 客户端时，多个 GoTrue 实例争用同一份本地会话存储，会互相踩会话，出现
 * 「认领成功但查不到准入」的假阴性（2026-12-31 线上事故）。一律走这里取。 */
window.tianjiSb = function () {
  if (window.__tianjiSb) return window.__tianjiSb;
  var cfg = window.TIANJI_BACKEND || {};
  if (!cfg.url || !cfg.anonKey || !window.supabase) return null;
  try {
    window.__tianjiSb = window.supabase.createClient(cfg.url, cfg.anonKey);
  } catch (e) {
    window.__tianjiSb = null;
  }
  return window.__tianjiSb;
};
