# OpenClash 配置生成器

可视化生成 Clash Meta（mihomo）配置的单页应用：Vue 3 + Vite + TypeScript + Pinia + js-yaml。

## 功能

- 8 个配置模块：节点订阅、手动添加节点、链式代理（`dialer-proxy`）、DNS、WebRTC 防泄漏、本地监听、分流规则、代理组
- 读取现有配置并增删改查：proxies、proxy-groups、rules、proxy-providers、rule-providers、dns、sniffer、listeners
- 左侧编辑、右侧实时 YAML 预览；配置可下载、复制、JSON 导入导出
- 账号系统（第一阶段）：Supabase Auth，邀请码注册、邮箱验证、登录/退出、修改密码、找回密码；未登录也可完整使用本地生成器，退出登录不清空本地配置

在线演示：https://8081-agrcn5ahcg23wlyndr6uuubhrm.instabox.tech/openclash-generator/

## 本地开发

```bash
npm install
npm run dev      # http://localhost:5173/openclash-generator/
npm test         # Vitest
npm run build    # vue-tsc + vite，产物在 dist/
```

## 部署方法

本站是纯静态应用，部署在任意静态服务器的子路径 `/openclash-generator/` 下。

### 1. 构建

```bash
npm run build
```

构建产物在 `dist/`。`vite.config.ts` 已把 `base` 设为 `/openclash-generator/`，资源路径和路由都按子路径生成。

### 2. 静态托管 + Nginx

把 `dist/` 的内容放到服务器上 `/openclash-generator/` 对应的目录。Nginx 需要补一条 SPA 回退规则，否则直接打开 `/openclash-generator/login`、`/reset-password` 这类路由会 404：

```nginx
location = /openclash-generator {
    return 301 /openclash-generator/;
}

location ^~ /openclash-generator/ {
    try_files $uri $uri/ /openclash-generator/index.html;
}
```

改完检查并重载：`nginx -t && nginx -s reload`。

### 3. 接入 Supabase（账号功能）

不配 Supabase 也能用：账号入口会显示“尚未配置”，本地配置生成器不受影响。要启用登录注册，先做下面几步：

1. 在 [Supabase](https://supabase.com) 建一个免费项目，拿到 Project URL 和 Publishable（anon）key。
2. 在项目根目录建 `.env.production`（构建前就要配好，构建时会写进前端产物）：

   ```dotenv
   VITE_SUPABASE_URL=https://你的项目引用ID.supabase.co
   VITE_SUPABASE_ANON_KEY=你的 Publishable key
   ```

   绝对不要把 `service_role` key 放进任何 `VITE_` 变量。
3. 在 Supabase SQL Editor 里执行 `supabase/migrations/001_auth_profiles_and_invites.sql`：创建 `invitation_codes`、`profiles` 表，开启 RLS，并在 `auth.users` 上建邀请码校验和新用户资料两个触发器。
4. 认证设置（Authentication → Sign In / Providers → Email）：开启 Email、开启 Confirm email、密码最短长度设为 12。
5. 回调地址（Authentication → URL Configuration），按实际部署域名填：

   - Site URL：`https://你的域名/openclash-generator/`
   - Redirect URLs：`https://你的域名/openclash-generator/` 和 `https://你的域名/openclash-generator/reset-password`
6. 在 SQL Editor 里建邀请码（只存 SHA-256 哈希，不存明文）：

   ```sql
   insert into public.invitation_codes (code_hash, max_uses, expires_at)
   values (
     encode(digest(upper('你生成的随机邀请码'), 'sha256'), 'hex'),
     1,
     now() + interval '14 days'
   );
   ```

7. 重新构建并部署：`npm run build`，再把 `dist/` 同步到服务器。

## 许可证

未定。
