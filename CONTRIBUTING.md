[English](CONTRIBUTING.md) · [简体中文](CONTRIBUTING.zh-CN.md)

# Contributing to Flow Reader

Bug fixes, regression examples, documentation and translations are welcome. For usage and browser limits, start with the [README](README.md).

## Find the source

| Change | Start here |
| --- | --- |
| Local file/folder permissions, navigation and reader orchestration | [app.js](app.js) |
| Markdown parsing and rendered HTML | [markdown-renderer.js](markdown-renderer.js) |
| Images, diagrams and code interactions | [image-interactions.js](image-interactions.js), [mermaid-interactions.js](mermaid-interactions.js), [code-interactions.js](code-interactions.js) |
| Interface strings and pre-rendered language pages | [i18n.js](i18n.js), [scripts/pages.mjs](scripts/pages.mjs) |
| Dependencies, bundles and the generated static site | [scripts/build.mjs](scripts/build.mjs) |
| Renderer regression cases and browser checks | [markdown-renderer.test.mjs](markdown-renderer.test.mjs), [scripts/smoke.mjs](scripts/smoke.mjs) |
| A document with diagrams, math and code | [examples/transformer.md](examples/transformer.md) |

Edit source files, not `dist/` or `node_modules/`. `npm run build` recreates `dist/`, including dependencies and localized pages. Keep the reader local and read-only: a rendering fix should not upload or modify the original files.

## Run the checks

Use Node.js 22 and npm, and run from the repository root. Install Google Chrome for the browser smoke check. These are the steps used by [CI](.github/workflows/check.yml):

```sh
npm ci
npm test
npm run build
npm run smoke
```

`npm test` runs the top-level `*.test.mjs` files. The smoke script serves the built site locally and checks it in Chrome. For manual preview and a custom `READER_URL`, see [Run locally](README.md#run-locally).

## Report a problem

[Open a bug report](https://github.com/flowreadmd/markdown-reader/issues/new?template=bug_report.yml). Include your browser/OS versions, how you opened the content, the steps, and the expected and actual result. Start with the bundled sample when possible.

For a rendering issue, reduce it to a small Markdown example. For a local-image or note-link issue, show a made-up directory tree and the relative link. Remove private notes, filenames, personal data and credentials; do not upload a real note library.

## Send a pull request

Describe the user-visible problem and the change. Add a focused regression case for behavior changes and report which checks you ran. For visible changes, include the viewport and theme you checked; a screenshot of synthetic content helps reviewers.

Keep unrelated formatting and generated files out of the change. Follow [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md), and preserve dependency notices when changing the build or dependencies.
