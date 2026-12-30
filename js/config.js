/* 天机 · 后端连接配置
 * 在 Supabase 项目控制台 Settings → API 里复制：
 *   url     = Project URL（形如 https://xxxx.supabase.co）
 *   anonKey = anon / publishable key（公开 key，配合数据库 RLS 使用，可以放前端）
 * 两项都填好后，页头会出现登录入口；留空则登录功能自动隐藏，站点保持纯本地版。
 * 注意：service_role key 绝不许填到这里——它绕过一切权限，泄露等于数据库敞开。
 * 建项目与建表步骤见 ~/workspace/mingli-product/backend/README.md。
 */
window.TIANJI_BACKEND = {
  url: '',
  anonKey: ''
};
