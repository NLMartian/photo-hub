# KŌBŌ · 光影志 — 个人摄影集网站

极简美术馆风格的个人摄影档案站，专为 **Cloudflare Pages 免费部署** 设计。支持时间轴编排、宣纸白 / 暗房深灰一键切换、完整 EXIF 参数与亮度直方图解析，并针对「日常更新照片」做了极简自动化流水线。

---

## 核心特性

- **时间轴编排（Timeline Editorial）**：按年 / 月自动归档照片，配备桌面端浮动时间标尺与移动端快速跳转栏；同时支持切换为紧凑「索引」瀑布流视图。
- **详细 EXIF 光学面板**：自动提取相机型号、镜头、焦段（含 35mm 等效）、光圈、快门、ISO、曝光补偿、测光/白平衡、原始尺寸、拍摄时间、GPS 坐标（一键跳转地图），并预计算 **亮度直方图** 与 **4 色主色调色板**。
- **沉浸式画廊灯箱**：支持键盘 `←/→` 切换、`Z` 高清原图缩放、`M` 切换暗房/宣纸底色、`I` 开关 EXIF 面板，以及 `?photo=slug` 单张作品直链分享。
- **宣纸白 / 暗房深灰双主题**：衬线标题 + 等宽 EXIF 参数，记忆用户偏好且首屏零闪烁。
- **极简更新体验 & 混合存储模式**：
  - **网页后台直传 R2（带密码保护）**：访问 `/admin` 输入后台密码即可拖拽批量上传照片，浏览器端自动解析 EXIF/直方图/色板并压缩 3 档 WebP，**不保存原图**，直接存入 Cloudflare R2 并实时上线（同时支持后台在线编辑文案与删除）。
  - **本地命令行同步**：也兼容将原图放进 `photos/` 目录，运行 `npm run photos:sync` 自动处理。

---

## 网页后台直接上传至 Cloudflare R2（推荐）

无需配置数据库、无需保存原图，只需在 Cloudflare 完成以下 2 项免费配置即可使用线上 `/admin` 后台：

1. **创建 R2 存储桶**：在 Cloudflare 控制台 → **R2 Object Storage** 创建桶 `photo-hub`（或运行 `npx wrangler r2 bucket create photo-hub`）。
2. **绑定 R2 与设置后台密码**（在 Cloudflare Pages → `photo-hub` → **Settings**）：
   - **Bindings** → 添加 R2 bucket 绑定：Variable name 填 `PHOTO_BUCKET`，选择 `photo-hub`（已写入 `wrangler.toml`，CLI 部署时也会自动绑定）。
   - **Variables and Secrets** → 添加 Secret：
     - `ADMIN_PASSWORD`：你的后台登录密码（必填）
     - `R2_PUBLIC_URL`（可选）：如已给 R2 绑定自定义域名可填入；留空则自动通过 `/r2/*` 代理并启用 Cloudflare 边缘强缓存。
   - 也可通过命令行设置线上密码：`npx wrangler pages secret put ADMIN_PASSWORD --project-name photo-hub`
3. **部署并使用**：运行 `npm run cf:deploy` 部署后，打开 `https://你的域名/admin`（或点击页脚 `ADMIN` 入口）输入密码即可拖拽上传、编辑文案或删除照片。

> 本地联调 R2 后台：在项目根目录新建 `.dev.vars` 写入 `ADMIN_PASSWORD=你的测试密码`，然后运行 `npm run cf:dev` 即可在本地模拟完整的 R2 + 登录后台。

---

## 本地启动

```bash
npm install
npm run dev
```

---

## 日常如何更新照片（3 步）

1. **放入照片**：将原图（支持 JPG / PNG / WebP / TIFF / AVIF / HEIC）直接放进 `photos/` 目录（可按任意子文件夹分类，文件夹名会自动作为默认系列名 `series`）。
2. **自动解析 EXIF 与压图**：
   ```bash
   npm run photos:sync
   ```
   - 自动读取完整 EXIF / GPS / 拍摄时间（增量缓存，仅处理新增或修改的图片）。
   - 自动生成 3 档响应式 WebP（`800px` / `1600px` / `2600px`）与极速模糊占位图（LQIP）。
   - 自动计算亮度直方图与主色调色板，写入 `src/data/photos.json`。
3. **（可选）看图写标题与故事**：运行 `npm run photos:edit`（或在 `npm run dev` 页面点击右上角「写文案」），即可在本地可视化编辑器里边看高清大图与 EXIF/GPS 边填写标题、描述、地点、系列和标签，保存后实时写入 `photos/captions.json` 并同步图库索引（编辑器仅本地开发可见，不会打包进线上版本）。
   - 如果需要边放图边实时预览，可以另开终端运行：`npm run photos:watch`。
4. **发布上线**：运行 `npm run cf:deploy` 一键部署，或 `git push` 触发 Cloudflare Pages 自动构建生效。

---

## 免费部署到 Cloudflare

### 方式一：Cloudflare Pages（默认 Git 模式，完全免费）

1. 将本仓库推送到 GitHub / GitLab。
2. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
3. 填写构建配置：
   - **Framework preset**：`Vite`
   - **Build command**：`npm run build`
   - **Build output directory**：`dist`
   - **Environment variables**：无需配置（Node 版本自动兼容）
4. 点击 **Save and Deploy** 即可免费获得 `*.pages.dev` 域名，也可免费绑定自定义域名。

> 也可在本地直接用 Wrangler CLI 一键部署：`npm run cf:deploy`。

### 方式二：迁移至 Cloudflare R2（适合数百上千张照片，10GB 免费免流量费）

当照片数量增多、不希望把图片文件放进 Git 仓库时，可无缝切换至 R2：

1. 在 Cloudflare 控制台创建 R2 Bucket（例如 `photo-hub`），并为其开启自定义域名或 `r2.dev` 公开访问。
2. 创建 R2 API Token（赋予 Object Read & Write 权限）。
3. 复制 `.env.example` 为 `.env` 并填入配置：
   ```env
   STORAGE_MODE=r2
   R2_ACCOUNT_ID=你的AccountID
   R2_ACCESS_KEY_ID=你的AccessKey
   R2_SECRET_ACCESS_KEY=你的SecretKey
   R2_BUCKET_NAME=photo-hub
   R2_PUBLIC_URL=https://cdn.yourdomain.com
   ```
4. 执行一键同步上传：
   ```bash
   npm run photos:sync:r2
   ```
   脚本会自动跳过 R2 中已存在的文件，仅上传新照片的 WebP 产物，并将 `src/data/photos.json` 中的图片地址更新为 R2 公网 URL。
5. 取消 `.gitignore` 底部 `photos/` 与 `public/media/` 的注释，此后每次更新只需提交 `src/data/photos.json` 即可。

---

## 个性化定制

- **站点名称、摄影师简介、器材清单、社交链接**：编辑 `src/config/site.ts`。
- **配色与排版变量**：编辑 `src/index.css` 顶部的 `:root` 与 `[data-theme='dark']` CSS 变量。
- **缓存与安全响应头**：编辑 `public/_headers`。
