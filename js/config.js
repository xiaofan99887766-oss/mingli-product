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
