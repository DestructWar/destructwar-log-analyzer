<div align="center">
  <img src="app/favicon.svg" width="72" height="72" alt="">
  <h1>DestructWar Log Analyzer</h1>
  <p>Open large log files locally: level detection, timeline, message patterns, search, filters and report export.</p>
  <p><a href="https://destructwar.github.io/destructwar-log-analyzer/"><strong>Open the tool</strong></a> &nbsp;|&nbsp; <a href="#use">How to use it</a> &nbsp;|&nbsp; <a href="CHANGELOG.md">Changelog</a></p>
</div>

![Levels, timeline and repeated problems of a sample log](docs/screenshots/overview.png)

## What it does

| | |
|---|---|
| **Automatic reading** | Levels and timestamps in application, JSON, syslog and web server logs |
| **Timeline** | See when errors pile up, and drag to select a range |
| **Repeated problems** | Messages that differ only in numbers or IDs are counted together |
| **Search** | Text or regular expression. Stack traces stay with their entry |
| **Large files** | Reading and indexing run in a worker, and only visible lines are drawn. Files up to 400 MB |
| **Reports** | HTML, JSON and CSV, or just the filtered lines |

## Install

Nothing to install. [Open the tool](https://destructwar.github.io/destructwar-log-analyzer/) in a current browser. The automated tests run in Chromium based browsers such as Chrome and Edge. Firefox and Safari are not part of them.

To run your own copy you need [Node.js](https://nodejs.org) 22 or newer:

```sh
git clone https://github.com/DestructWar/destructwar-log-analyzer.git
cd destructwar-log-analyzer
npm start
```

Then open the address shown in the terminal. The `app` folder is a complete static site and can be hosted anywhere.

## Use

1. Drop a log file on the page, or press **Try a sample log**.
2. Click a level to filter, or drag across the chart to select a time range.
3. Select a repeated problem to list its lines.
4. **Export** a report or the filtered lines.

![All lines of one repeated warning](docs/screenshots/pattern.png)

## Limits

- Timestamps without an offset are read as UTC.
- Compressed logs have to be unpacked first.
- The whole file is kept in memory while it is open.

## Privacy

Everything runs in your browser. The page makes no request outside its own origin, which a Content Security Policy enforces. It has no account, cookie, analytics or storage. Details are in [SECURITY.md](SECURITY.md).

## Development

```sh
npm install        # type checker for development only
npm test           # unit tests and browser tests, need Chrome or Edge
npm run typecheck
npm run screenshots
```

Plain ES modules without a build step. `app/lib` holds the logic, `app/ds` the shared DestructWar design system, and `test` the tests.

## License

[MIT](LICENSE). The bundled Onest and JetBrains Mono fonts are under the [SIL Open Font License](app/ds/fonts).
