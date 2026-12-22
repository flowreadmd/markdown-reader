[English](README.md) · **简体中文**

# Flow Reader · 在线 Markdown 阅读器

用浏览器打开本地 Markdown 文件或文件夹，按大纲跳转，查看 Mermaid 流程图、LaTeX 公式和高亮代码。支持 16 种界面语言，原始文件保持不变。

[在线阅读 Markdown](https://flowreadmd.com/reader/zh/?utm_source=github&utm_medium=readme&utm_campaign=reader) · [直接看示例](https://flowreadmd.com/reader/zh/?demo=transformer&utm_source=github&utm_medium=readme&utm_campaign=reader)

<a href="https://flowreadmd.com/reader/zh/?utm_source=github&amp;utm_medium=readme&amp;utm_campaign=reader"><img src="media/cover-zh.png" width="100%" alt="Flow Reader · 本地 Markdown 阅读器"></a>

<p align="center">
  <a href="https://flowreadmd.com/reader/zh/?utm_source=github&amp;utm_medium=readme&amp;utm_campaign=reader"><img src="media/web-zh.svg" width="190" alt="在线打开阅读器"></a>
  &nbsp;
  <a href="https://apps.apple.com/cn/app/id6823574802?pt=129406481&amp;ct=github_reader&amp;mt=12"><img src="media/mac-zh.svg" width="190" alt="下载 Mac 版"></a>
</p>

## 从一个文件夹开始

打开一份项目方案，顺着链接跳到架构笔记，放大 Mermaid 图，再回到刚才读到的段落。文件留在你的电脑上，原文不会被修改。

**试试看** · [打开在线阅读器](https://flowreadmd.com/reader/zh/?utm_source=github&utm_medium=readme&utm_campaign=reader)，选择本地 Markdown 文件夹，点开一篇笔记。用顶部的太阳图标切换主题。

只打开一篇 `.md` 不会授权读取旁边的文件。笔记包含本地图片或跨笔记链接时，请选择同时包含笔记与资源的共同父目录。

### 同一篇笔记，三种阅读体验

| Focus | Depth | Paper |
| :---: | :---: | :---: |
| ![Focus](media/focus.png) | ![Depth](media/depth.png) | ![Paper](media/paper.png) |

[查看完整界面](examples/reader-zh.png) · [查看示例原文](examples/transformer.md) · [了解 Flow](https://flowreadmd.com/)

## 想把 AI 回答也收藏起来？

在 Mac 上复制一段回答，按 **⇧⌘V**，Flow 会把内容整理成 Markdown，存进本地笔记库。下次再读时，表格、公式和代码都能按你喜欢的主题显示。

**[下载 Flow Mac 版 ↗](https://apps.apple.com/cn/app/id6823574802?pt=129406481&ct=github_reader&mt=12)**

## 本地运行

准备 Node.js 22、npm 和 Python 3，在仓库根目录执行

```sh
npm ci
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

[打开阅读器](http://127.0.0.1:8080/?lang=zh) 或 [直接体验示例](http://127.0.0.1:8080/?demo=transformer&lang=zh)。[示例原文](examples/transformer.md) 为英文。

自行部署前，设置正式访问地址，让 canonical、分享图和 sitemap 指向自己的站点。地址末尾必须保留 `/`：

```sh
READER_URL=https://your.example/reader/ npm run build
```

将整个 `dist/` 目录发布到该路径的 HTTPS 静态站点，保留依赖及许可文件。直接双击 HTML 无法完整加载模块。

## 本地文件与隐私

文件在本机读取，原文保持不变。阅读器可以扫描所选文件夹中的反向链接，请只选择你希望它读取的目录。浏览器可能记住目录句柄和阅读位置。Markdown 中的远程图片会被跳过，打开外部链接则会离开本站。

桌面 Chrome 和 Edge 在 HTTPS 或 localhost 下支持目录选择器。其他浏览器可能只提供目录快照或单文件读取。快照模式下，外部修改后需重新选择目录。单篇文件上限为 8 MiB。

## 验证

运行 `npm test` 检查渲染逻辑。安装 Google Chrome 后，可在构建完成后运行 `npm run smoke` 验证浏览器交互。依赖和品牌说明见 [NOTICE.md](NOTICE.md)。

**[Flow Paste · 在线转 Markdown](https://flowreadmd.com/paste/zh/?utm_source=github&utm_campaign=reader)** · [查看源码](https://github.com/flowreadmd/paste-to-markdown)

## 反馈与贡献

[反馈问题](https://github.com/flowreadmd/markdown-reader/issues/new?template=bug_report.yml)时，请提供最小脱敏示例和浏览器版本。源码分工、检查命令和提交说明见[贡献指南](CONTRIBUTING.zh-CN.md) · [Contributing](CONTRIBUTING.md)。
