# Changelog

This project follows [Semantic Versioning](https://semver.org).

## 1.0.0

First release.

- Automatic reading: levels and timestamps in application, JSON, syslog and web server logs.
- Timeline: see when errors pile up, and drag to select a range.
- Repeated problems: messages that differ only in numbers or IDs are counted together.
- Search: text or regular expression. Stack traces stay with their entry.
- Large files: reading and indexing run in a worker, and only visible lines are drawn. Files up to 400 MB.
- Reports: HTML, JSON and CSV, or just the filtered lines.
