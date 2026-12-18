# 部署说明

目标环境：

- GitHub 仓库：`main` 分支为生产内容
- 服务器：香港云服务器，Nginx，Let's Encrypt HTTPS，不用 CDN
- 域名 DNS：Cloudflare，仅作 DNS 解析

整体流程：

```text
GitHub push main
  -> GitHub Actions 检查与构建
  -> rsync 到 /srv/myweb/releases/<release>/
  -> 切换 /srv/myweb/current 软链接
  -> 服务器 curl 健康检查，失败自动切回
```

以下命令以 Ubuntu/Debian 为例，假设 Nginx 运行用户为 `www-data`。请把所有 `example.com`、`YOUR_SERVER_IP`、邮箱和仓库路径换成实际值。除非特别说明，服务器侧命令使用有 sudo 权限的管理员账号执行；`deploy` 是只负责发布和上传图片的非特权账号，不要加入 sudo 组。

## 1. Cloudflare DNS

在 Cloudflare 的 DNS 设置中添加记录，代理状态保持灰色云朵（DNS only）：

| 类型 | 名称 | 内容 |
| --- | --- | --- |
| A | `@` | 服务器 IPv4 |
| A 或 CNAME | `www` | 服务器 IPv4，或指向根域名 |

如果服务器有 IPv6，可以再添加 AAAA 记录。由于明确不用 CDN，不要为这些记录开启橙色云朵代理；否则源站证书和真实访客 IP 的配置都要另行调整。

## 2. 服务器基础准备

### 2.1 安装软件

```bash
sudo apt update
sudo apt install -y nginx certbot rsync curl
```

防火墙至少需要开放：

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

如果云厂商控制台也有安全组，要在安全组中同步开放 80 和 443；22 端口建议限制来源 IP，或至少只允许密钥登录。

### 2.2 创建发布账号和目录

```bash
sudo useradd --create-home --shell /bin/bash deploy 2>/dev/null || true

sudo mkdir -p /srv/myweb/releases /srv/myweb/media /srv/myweb/backup /var/www/certbot
sudo chown -R deploy:deploy /srv/myweb
sudo chown -R www-data:www-data /var/www/certbot
sudo chmod 755 /srv/myweb /srv/myweb/releases /srv/myweb/media
```

目录职责：

```text
/srv/myweb/
├── releases/     每次发布一个版本目录，由 CI 上传
├── current -> releases/<当前版本>
├── media/        图片等媒体文件，独立于发布版本
└── backup/       本地备份目录，不对外提供访问
```

### 2.3 配置部署 SSH 密钥

在本地生成一对专用密钥（不要给私钥设置密码，否则 Actions 无法非交互登录）：

```bash
ssh-keygen -t ed25519 -C "github-actions-deploy" -f deploy_key
```

把生成的 `deploy_key.pub` 内容追加到服务器 `deploy` 用户的 `~/.ssh/authorized_keys`：

```bash
sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
sudo touch /home/deploy/.ssh/authorized_keys
sudo chown deploy:deploy /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
# 然后编辑 /home/deploy/.ssh/authorized_keys，写入 deploy_key.pub 的内容
```

建议确认服务器 SSH 配置禁用密码登录，仅允许密钥登录。`deploy` 用户不需要 sudo 权限；它能写 `/srv/myweb` 即可完成发布和切换软链接。

## 3. Bootstrap Nginx 并签发证书

首次部署前先让服务器能通过 HTTP 响应 ACME 验证。使用仓库中的临时配置：

```bash
# 复制前先把文件中的 example.com 替换成实际域名
scp deploy/nginx/bootstrap.http.conf YOUR_ADMIN_USER@YOUR_SERVER_IP:/tmp/myweb-bootstrap.conf

ssh YOUR_ADMIN_USER@YOUR_SERVER_IP
sudo mv /tmp/myweb-bootstrap.conf /etc/nginx/sites-available/myweb.conf
sudo ln -sf /etc/nginx/sites-available/myweb.conf /etc/nginx/sites-enabled/myweb.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

申请证书（将域名和邮箱替换为实际值）：

```bash
sudo certbot certonly --webroot -w /var/www/certbot \
  -d example.com -d www.example.com \
  --email you@example.com --agree-tos --no-eff-email
```

证书签发在 `/etc/letsencrypt/live/example.com/`，该目录名以主域名为准。然后换成正式配置：

```bash
# 先在本地把 myweb.conf 中的 example.com 全部替换为实际域名
scp deploy/nginx/myweb.conf YOUR_ADMIN_USER@YOUR_SERVER_IP:/tmp/myweb.conf

ssh YOUR_ADMIN_USER@YOUR_SERVER_IP
sudo mv /tmp/myweb.conf /etc/nginx/sites-available/myweb.conf
sudo nginx -t && sudo systemctl reload nginx
```

验证自动续期：

```bash
sudo certbot renew --dry-run
```

Certbot 安装后通常已带有定时器，确认其处于启用状态。正式配置的 HTTP 块保留了 `/.well-known/acme-challenge/`，续期时会使用 webroot 验证。

## 4. 配置 GitHub

在 GitHub 仓库的 **Settings -> Secrets and variables -> Actions** 中配置：

### Secrets

| 名称 | 内容 |
| --- | --- |
| `DEPLOY_HOST` | 服务器 IP 或域名（不要带 `https://`） |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_SSH_KEY` | 本地 `deploy_key` 私钥文件的完整内容 |
| `DEPLOY_KNOWN_HOSTS` | 服务器 SSH 主机公钥内容 |

`DEPLOY_KNOWN_HOSTS` 可以在本地生成：

```bash
ssh-keyscan -H YOUR_SERVER_IP > known_hosts
```

然后把 `known_hosts` 的内容填进 Secret。不要使用不校验主机指纹的部署方式。

### Variables

| 名称 | 示例 |
| --- | --- |
| `SITE_URL` | `https://example.com` |

`SITE_URL` 同时用于构建时的 canonical 地址和发布后的健康检查，必须以 `https://` 开头。

仓库的 `production` Environment 可以按需添加保护规则（例如限制为 `main` 分支或要求人工确认）。工作流引用了 `environment: production`；如果该 Environment 不存在，GitHub 会在首次使用时创建它。

### 首次发布

将代码推送到 `main` 分支，或手动触发 `Build and deploy` 工作流。构建任务会执行 `npm ci`、`npm run check` 和 `npm run build`；发布任务上传产物、切换软链接并检查：

- `SITE_URL/`
- `SITE_URL/bookmarks/`

健康检查失败时，发布会自动切回上一版本；如果是第一次发布，没有上一版本可回滚，需要查看 Actions 日志和服务端 Nginx 配置。

## 5. Nginx 配置说明

正式配置位于 `deploy/nginx/myweb.conf`，关键行为如下：

- `root /srv/myweb/current`：始终指向当前生效的静态页面版本。
- `/media/` 单独映射到 `/srv/myweb/media/`，不随发布版本切换，也不在部署时被 `--delete` 清除。
- `/_astro/` 资源使用一年长期缓存，HTML 默认不缓存。
- HTML 404 使用站点自己的 `404.html`。
- `/media/` 仅允许 GET/HEAD，禁止目录浏览，也不会执行脚本。
- HTTP 跳转到 HTTPS；ACME 验证路径保留在 HTTP 块中。

每次发版后，`/srv/myweb/releases/` 默认保留最近 5 个版本；旧版本清理时会保护当前 `current` 指向的版本。

## 6. 图片上传与本地预览

正式图片目录是服务器 `/srv/myweb/media/`。上传示例：

```bash
# 上传单张图片
scp ./images/example.webp deploy@YOUR_SERVER_IP:/srv/myweb/media/

# 或同步一个目录
rsync -av ./images/ deploy@YOUR_SERVER_IP:/srv/myweb/media/
```

上传后确认 Nginx 能读取文件（Nginx 以 `www-data` 运行）：

```bash
ssh deploy@YOUR_SERVER_IP
chmod -R a+rX /srv/myweb/media
```

Markdown 中引用：

```markdown
![示例](/media/example.webp)
```

本地预览可以在仓库中创建 `public/media/`，把图片复制进去后用 `npm run dev` 查看。该目录被 `.gitignore` 忽略，并且部署工作流的 rsync 会排除 `media/`，因此不会用本地图片覆盖服务器目录。

图片不在 Git 仓库中，请单独备份 `/srv/myweb/media/`。备份示例：

```bash
rsync -av deploy@YOUR_SERVER_IP:/srv/myweb/media/ ./media-backup/
```

建议同时开启云硬盘快照，并备份 `/etc/nginx/sites-available/myweb.conf` 与 `/etc/letsencrypt/`。

## 7. 手动回滚

自动健康检查失败时，工作流会自动回滚。也可以登录服务器手动切换版本（用 `deploy` 用户执行）：

```bash
ls -1dt /srv/myweb/releases/*/
readlink -f /srv/myweb/current

ln -sfn "releases/<之前的版本目录名>" /srv/myweb/current.next
mv -Tf /srv/myweb/current.next /srv/myweb/current
```

切换后不需要重启 Nginx。图片目录 `/srv/myweb/media/` 不受版本回滚影响；内容修改可以恢复对应 Git 提交后重新发布。

## 8. 常见排查

- **Actions 健康检查失败**：先在服务器执行 `sudo nginx -t`、`sudo systemctl status nginx`，确认 DNS 是否已指向该服务器、Cloudflare 记录是否为 DNS only，以及证书是否有效。
- **图片 403/404**：检查 `/srv/myweb/media/` 文件权限，以及 Nginx 访问日志和错误日志。
- **发布权限错误**：确认 `/srv/myweb` 归 `deploy` 所有，且 `releases/`、`media/` 可写。
- **SSH 连接失败**：确认 `DEPLOY_HOST`/`DEPLOY_USER`/私钥匹配，`DEPLOY_KNOWN_HOSTS` 与服务器主机指纹一致；不要把私钥或主机指纹提交到仓库。
- **证书续期失败**：确认 80 端口可达、`/var/www/certbot` 可读，并查看 `certbot renew --dry-run` 输出。
