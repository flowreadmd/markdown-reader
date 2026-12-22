**English** · [简体中文](README.zh-CN.md)

# Flow Reader · Online Markdown reader and viewer

Flow Reader is a free Markdown viewer for local files and folders. Use the outline to jump through long notes, preview Mermaid diagrams and LaTeX math, or follow links between files. The browser reads the originals without modifying them. The interface supports 16 languages.

[Read Markdown online](https://flowreadmd.com/reader/en/?utm_source=github&utm_medium=readme&utm_campaign=reader) · [Preview a sample with diagrams and math](https://flowreadmd.com/reader/en/?demo=transformer&utm_source=github&utm_medium=readme&utm_campaign=reader)

<a href="https://flowreadmd.com/reader/en/?utm_source=github&amp;utm_medium=readme&amp;utm_campaign=reader"><img src="media/cover-en.png" width="100%" alt="Flow Reader · Local Markdown reader"></a>

<p align="center">
  <a href="https://flowreadmd.com/reader/en/?utm_source=github&amp;utm_medium=readme&amp;utm_campaign=reader"><img src="media/web-en.svg" width="190" alt="Open web reader"></a>
  &nbsp;
  <a href="https://apps.apple.com/app/id6823574802?pt=129406481&amp;ct=github_reader&amp;mt=12"><img src="media/mac-en.svg" width="190" alt="Get Flow for Mac"></a>
</p>

## Start with a folder

Open a design proposal, follow a link to the architecture notes, zoom in on a Mermaid diagram, then jump back to the paragraph you were reading. Your files stay on your device, unchanged.

**Try it** · [Open the web reader](https://flowreadmd.com/reader/en/?utm_source=github&utm_medium=readme&utm_campaign=reader), choose a Markdown folder and select a note. Click the sun in the toolbar to cycle through the themes.

Opening one `.md` file does not grant access to its neighboring files. For local images or links between notes, choose a common parent folder containing the notes and their assets.

### One note, three ways to read

| Focus | Depth | Paper |
| :---: | :---: | :---: |
| ![Focus](media/focus.png) | ![Depth](media/depth.png) | ![Paper](media/paper.png) |

[Full screenshot](examples/reader-en.png) · [Sample Markdown](examples/transformer.md) · [Explore Flow](https://flowreadmd.com/)

## Save the next answer you want to keep

Copy an AI response and press **⇧⌘V** on your Mac. Flow turns the clipboard into a Markdown note in your local library. Come back to the tables, equations and code in your preferred theme.

**[Get Flow on the Mac App Store ↗](https://apps.apple.com/app/id6823574802?pt=129406481&ct=github_reader&mt=12)**

**[Flow Paste · Convert to Markdown](https://flowreadmd.com/paste/en/?utm_source=github&utm_campaign=reader)** · [Source](https://github.com/flowreadmd/paste-to-markdown)

## Run locally

Use Node.js 22, npm and Python 3. From the repository root run

```sh
npm ci
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

[Open the reader](http://127.0.0.1:8080/) or [read the sample](http://127.0.0.1:8080/?demo=transformer).
The [sample Markdown](examples/transformer.md) exercises diagrams, math and code.
To self-host, set your public base URL before building so canonical links, sharing images and the sitemap point to your host. Keep the trailing `/`:

```sh
READER_URL=https://your.example/reader/ npm run build
```

Serve the contents of `dist/` over HTTPS at that path. Keep the vendor files and notices together. Opening the HTML directly from disk will not load the modules.

## Local files and privacy

Files are read locally and stay unchanged. The reader can scan the selected folder for backlinks. Choose only a folder you want it to read. The browser may remember a folder handle and reading positions. Remote Markdown images are skipped. Opening an external link takes you to that site.

Chrome and Edge on desktop offer the full folder picker on HTTPS or localhost. Other browsers may provide a snapshot of the folder or only single-file access. Reopen a snapshot after external edits. Individual Markdown files are limited to 8 MiB.

## Check a change

Run `npm test` for renderer tests. After building, run `npm run smoke` with Google Chrome installed for a local browser check. See [third-party notices](NOTICE.md) for dependencies and branding.

## Feedback and contributions

[Report a bug](https://github.com/flowreadmd/markdown-reader/issues/new?template=bug_report.yml) with a small, anonymized example and your browser version. For the source map, checks and pull requests, see [Contributing](CONTRIBUTING.md) · [贡献指南](CONTRIBUTING.zh-CN.md).
