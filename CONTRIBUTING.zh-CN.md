[English](CONTRIBUTING.md) · [简体中文](CONTRIBUTING.zh-CN.md)

# 贡献 Flow Reader

欢迎修复问题、补充回归示例、改进文档和翻译。使用方法和浏览器限制先看 [README](README.zh-CN.md)。

## 源码分工

| 想改什么 | 从这里开始 |
| --- | --- |
| 本地文件/目录权限、导航与阅读流程编排 | [app.js](app.js) |
| Markdown 解析和 HTML 渲染 | [markdown-renderer.js](markdown-renderer.js) |
| 图片、图表和代码交互 | [image-interactions.js](image-interactions.js)、[mermaid-interactions.js](mermaid-interactions.js)、[code-interactions.js](code-interactions.js) |
| 界面文案与语言页面预渲染 | [i18n.js](i18n.js)、[scripts/pages.mjs](scripts/pages.mjs) |
| 依赖、打包与静态站点生成 | [scripts/build.mjs](scripts/build.mjs) |
| 渲染回归用例与浏览器验证 | [markdown-renderer.test.mjs](markdown-renderer.test.mjs)、[scripts/smoke.mjs](scripts/smoke.mjs) |
| 含图表、公式和代码的示例文档 | [examples/transformer.md](examples/transformer.md) |

修改源码，不手改 `dist/` 或 `node_modules/`。`npm run build` 会重新生成 `dist/`，其中包括依赖和各语言页面。阅读器保持本地、只读；修复渲染问题时，不应上传或修改原始文件。

## 运行检查

准备 Node.js 22 和 npm，在仓库根目录执行。浏览器验证需要安装 Google Chrome。以下顺序与 [CI](.github/workflows/check.yml) 一致：

```sh
npm ci
npm test
npm run build
npm run smoke
```

`npm test` 运行根目录的 `*.test.mjs`。smoke 脚本会在本机启动构建后的站点并用 Chrome 检查。手动预览和自定义 `READER_URL` 见 [README 的本地运行说明](README.zh-CN.md#本地运行)。

## 反馈问题

[填写问题表单](https://github.com/flowreadmd/markdown-reader/issues/new?template=bug_report.yml)，说明浏览器/系统版本、打开内容的方式、复现步骤、预期结果和实际结果。可以先用自带示例确认现象。

渲染问题尽量缩成一小段 Markdown。本地图片或跨笔记链接问题，可以用虚构的目录结构和相对链接说明。请去掉私人笔记、真实文件名、个人信息及凭证，不上传真实笔记库。

## 提交 Pull Request

说明用户遇到的问题和改动后的行为。行为变更配一条有针对性的回归用例，并写明跑过哪些检查。可见改动请注明检查的窗口宽度和主题；使用虚构内容的截图有助于审阅。

避免夹带无关格式化或生成文件。遵守 [LICENSE](LICENSE) 和 [NOTICE.md](NOTICE.md)；改构建或依赖时保留对应的许可声明。
