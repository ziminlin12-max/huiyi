# 会议 · SS-Ai 基础问答

这是放在 GitHub Pages 上的静态网站。发布后，即使你的电脑关机，其他人仍可通过网址访问。页面保留原有配色和宽版教程弹窗，新增了圣诞主题的“提示词总览”第二页。

## 编辑与发布内容

1. 打开网站右上角的“内容管理”，可修改教程、提示词和首页文案；可上传教程图片/视频或提示词效果参考图，并调整排序。
2. “保存草稿”把文字和上传媒体保存到当前浏览器。每位访客只能编辑自己的本机草稿，访客之间不会同步。修改还没有公开。
3. 选择“导出发布包”下载完整 ZIP，包含网站文件、当前文字以及所有被引用的图片和视频。请保留此 ZIP 作为文字和媒体备份。
4. 将 ZIP 内容解压并覆盖 GitHub 仓库根目录的对应文件，再提交到 `main`。GitHub Pages 会自动更新，更新完成后所有访客都能看到发布内容。

在另一台设备打开已部署的网址，会读取当前发布的完整内容，也可从发布版本继续编辑。未导出并提交的草稿不会跨设备同步。`content.json` 是文字备份，不包含媒体，请保留完整 ZIP。

## GitHub Pages 设置

本网站仓库：[ziminlin12-max/huiyi](https://github.com/ziminlin12-max/huiyi)。设置 Pages：仓库 **Settings → Pages → Build and deployment → Source** 选择 **Deploy from a branch**，分支选择 **main**，目录选择 **/(root)**，再保存。

本站文件必须放在仓库根目录，不能额外包在 `site/` 子目录中。`index.html` 是首页。部署网址为：<https://ziminlin12-max.github.io/huiyi/>。

## 后续更新

GitHub 网页上传单个文件限 **25 MiB**。本站已有视频有一个超过此限制，完整发布包约 59 MB。更新时建议使用 GitHub Desktop 或 Git，不要漏传视频。

安装 Git 后，首次把发布包提交到已有仓库：

```powershell
git clone https://github.com/ziminlin12-max/huiyi.git
cd huiyi
# 把解压后的发布包文件复制到当前目录并覆盖同名文件，保留 .git 目录。
git add .
git commit -m "Update SS-Ai guide"
git push
```

GitHub 的 HTTPS 登录由 Git Credential Manager 处理。不要把 Token 写入命令或文件。仓库是公开的：网站和仓库文件任何人都可查看。修改发布内容需要此仓库的写入权限。

GitHub Pages 只托管已提交的静态文件。内容管理不要求或保存 GitHub Token，也不会直接修改线上页面；只有将发布包文件提交到仓库，访客才能看到更新。

## 本地预览

请通过 HTTP 访问站点，避免直接双击 `index.html` 导致浏览器阻止读取媒体。电脑安装 Python 后，在站点目录运行：

```powershell
python -m http.server 8095
```

然后访问 `http://localhost:8095/`。本地预览需要电脑和服务保持运行；GitHub Pages 网址独立运行。

## 文件结构

```text
index.html             页面、现有配色与宽版教程弹窗
content.js             发布内容
content.json           导出包中的文字备份
app.js                 课程展示交互
editor.js / editor.css 内容管理与浏览器草稿
prompts.css             圣诞主题提示词总览第二页
publisher.js           完整发布包导出，无 CDN 依赖
media/                 教程图片与视频
.nojekyll              保留静态资源路径
```
