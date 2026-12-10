# SS-Ai 基础问答

这是可部署到 GitHub Pages 的静态网站。部署完成后，访问者打开 GitHub 提供的网址即可阅读教程，无需让你的电脑保持开机。

## 修改和保存

1. 打开页面右上角的“内容管理”，选择教程即可修改文字、上传图片或视频、调整顺序。
2. 保存草稿后，内容保存在当前浏览器中。同一台电脑的其他浏览器、其他设备和网站访客不会自动获得这份草稿。清理浏览器站点数据前，先导出发布包。
3. 点击“导出发布包”，下载 ZIP。发布包包含当前文字、所有已引用的媒体以及网站运行文件。导出遇到缺失文件会提示错误，请补齐文件后重试。
4. 解压 ZIP，把解压后的全部文件更新到 GitHub 仓库，再等待部署完成。访问者就能看到这次修改。

`content.js` 是网站发布的内容，`content.json` 是同一份文字内容备份，媒体单独保存在 `media/` 中。保留完整 ZIP 可同时备份文字和媒体。浏览器草稿和公开页面的更新是两个步骤。

在另一台设备打开已经部署的网址，会读取网站完整的已发布文字和媒体，也可以从这份已发布内容继续编辑；当前设备尚未导出并部署的草稿不会跨设备同步。`content.json` 是文字备份，不包含媒体，请保留整份 ZIP。

## 首次部署到 GitHub Pages

1. 在 GitHub 新建一个仓库，例如 `ss-ai-guide`。免费账号通常需要公开仓库才能使用 Pages；公开仓库中的文件也可以被其他人查看。
2. 将本文件所在目录的全部文件提交到仓库根目录，包含 `.github/workflows/pages.yml` 和 `.nojekyll`。不要再在外面套一层 `site/` 目录。
3. 打开仓库的 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
4. 打开 **Actions**，等待 **Deploy SS-Ai to GitHub Pages** 完成。也可以点击此工作流的 **Run workflow** 手动运行。
5. 部署后，在 **Settings → Pages** 或工作流的部署记录中打开实际网址。通常是 `https://你的用户名.github.io/ss-ai-guide/`。

GitHub Pages 只负责托管已提交的静态文件。内容管理用于编辑浏览器草稿，发布包用于把这些改动带到仓库。本站不会在网页里要求或保存 GitHub Token。

## 大视频请用 Git 提交

GitHub 网页上传单个文件限制为 **25 MiB**。本站现有视频中有超过这一限制的文件，整包约 59 MB；建议使用 GitHub Desktop 或 Git 命令提交完整目录。不要仅靠网页上传而漏掉视频。

安装 Git 后，在解压后的站点目录打开终端。下面命令中的用户名和仓库名需换成你自己的；身份验证使用 Git 的正常登录流程，不要把 Token 写入命令或文件。

```powershell
git init
git add .
git commit -m "Publish SS-Ai guide"
git branch -M main
git remote add origin https://github.com/你的用户名/ss-ai-guide.git
git push -u origin main
```

以上首次提交适用于空仓库。更新已有仓库时，先克隆仓库，再把最新发布包的文件覆盖进去：

```powershell
git clone https://github.com/你的用户名/ss-ai-guide.git
cd ss-ai-guide
# 在文件管理器中，把解压后的发布包全部文件复制到这里，并保留 .git 目录。
git add .
git commit -m "Update guide content"
git push
```

GitHub 普通 Git 仓库的单个文件上限为 100 MiB；如果以后上传更大的视频，先压缩到上限以内。此工作流不依赖 Git LFS。仓库提交成功后，Actions 会自动重新部署；Actions 不会绕过仓库自身的文件大小限制。

## 本地预览

请通过 HTTP 地址打开网站，避免直接双击 `index.html` 导致浏览器阻止导出时读取文件。电脑已安装 Python 时，可在站点目录运行：

```powershell
python -m http.server 8095
```

然后访问 `http://localhost:8095/`。局域网预览需要本机服务持续运行，部署后的 GitHub Pages 网址则独立运行。

## 文件结构

```text
index.html                  页面与现有配色、宽版教程弹窗
content.js                  发布内容
content.json                导出包中的文字备份
app.js                      课程展示交互
editor.js / editor.css      内容管理与浏览器草稿
publisher.js                完整发布包导出，无 CDN 依赖
media/                      教程图片与视频
.nojekyll                   禁用 Jekyll 处理
.github/workflows/pages.yml 自动部署工作流
```
