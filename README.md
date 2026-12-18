# 个人网页

基于 Astro 7 的静态个人网站，目前包含两个独立页面：

| 路径 | 页面 | 内容来源 |
| --- | --- | --- |
| `/` | 基本介绍 | `src/content/about.md` |
| `/bookmarks/` | 网页收藏 | `src/content/bookmarks/*.md` |

页面在构建时由 Markdown + Front Matter 生成；个人说说板块暂不包含在本项目中。

## 本地开发

要求 Node.js >= 22.23.4（Astro 7 的要求）。

```bash
npm install
npm run dev       # http://localhost:4321
npm run check     # Astro 类型与内容集合检查
npm run build     # 构建到 dist/
npm run preview   # 预览构建产物
```

## 内容编辑

### 基本介绍

编辑 `src/content/about.md`。Front Matter 支持：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `title` | 否 | 页面标题，默认“基本介绍” |
| `updatedAt` | 否 | 更新日期，建议写成带引号的 `"YYYY-MM-DD"` |

正文使用普通 Markdown。

### 网页收藏

在 `src/content/bookmarks/` 下，每个收藏一个 Markdown 文件。

```markdown
---
name: Astro
url: https://astro.build/
description: 一句话简介
category: 开发工具
tags:
  - 框架
  - 文档
order: 1
pinned: false
icon: /media/astro.svg
---

这里是可选的补充说明。
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `name` | 是 | 网页名称 |
| `url` | 是 | 跳转地址，只允许 `http://` 或 `https://` |
| `description` | 是 | 网页简介 |
| `category` | 否 | 分类标签 |
| `tags` | 否 | 标签列表 |
| `order` | 否 | 排序值，越小越靠前 |
| `pinned` | 否 | 是否置顶，默认 `false` |
| `icon` | 否 | 图标地址，支持 `/media/...` 站内路径或 http(s) 网址 |

- 排序规则：置顶优先，其次按 `order` 升序，再按名称排序。
- 正文是可选内容，填写后会在卡片中以“补充说明”折叠展示。
- 字段不符合规则时构建会失败并指出对应文件，不会带着错误字段发布。

仓库中的三个收藏是示例内容，可以直接修改或删除。

### 站点信息

站点标题、描述和导航位于 `src/config.ts`。样式集中在 `src/styles/global.css`。

## 图片与媒体文件

图片不放在 Git 仓库中，而是放在服务器的独立持久目录 `/srv/myweb/media/`，由 Nginx 映射为站点的 `/media/` 路径。

- Markdown 中引用图片时使用站内绝对路径，例如 `![示例](/media/example.webp)`。
- 本地预览时，可以把要预览的图片保存到 `public/media/`（该目录被 Git 忽略，部署时也会排除 `media/`）。
- 正式上传方式：通过 `scp` 或 `rsync` 上传到服务器 `/srv/myweb/media/`。
- 发布新版本只切换 `releases/` 与 `current`，不会覆盖或删除 `media/`。

具体上传、备份和服务器配置步骤见 [deploy/README.md](deploy/README.md)。

## 部署概览

- 推送 `main` 后，GitHub Actions 自动执行检查、构建并发布到香港服务器。
- Pull Request 只执行检查与构建，不发布。
- 发布脚本会把构建产物上传到 `/srv/myweb/releases/<release>/`，然后原子切换 `/srv/myweb/current`，并在健康检查失败时自动回滚。
- 服务器上由 Nginx 提供静态文件服务，Let's Encrypt 提供 HTTPS，Cloudflare 仅负责 DNS（不开启 CDN 代理）。

自动化流程在 `.github/workflows/deploy.yml`。首次部署前需要准备的服务器、域名和 GitHub 配置见 [deploy/README.md](deploy/README.md)。
