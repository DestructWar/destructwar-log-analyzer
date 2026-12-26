# Security

## Reporting a vulnerability

Please use **Security > Report a vulnerability** on this repository to open a private report. Do not open a public issue for security problems. Include the version, the steps to reproduce and the impact you see.

Only the latest release receives fixes.

## Design

- The tool is a static page. It has no server component, account, cookie or storage.
- A Content Security Policy limits scripts, styles, fonts and connections to the page origin.
- Log lines are inserted as text only, in the page and in the HTML report.
- Regular expressions run in a worker that is ended when they take too long.
- Reports can contain private data from your log. Read them before sharing.
