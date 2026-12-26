import test from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, timeOf, pattern, index, binSize, isContinuation, LEVELS } from '../app/lib/parse.js';
import { toHtml, toJson, patternCsv } from '../app/lib/export.js';
import { sampleLog } from '../app/lib/sample.js';

test('levels are found in common formats', () => {
  /** @type {[string, string][]} */ const cases = [
    ['2026-01-01 10:00:00 ERROR Something', 'error'],
    ['[warn] disk nearly full', 'warn'],
    ['{"level":"error","msg":"x"}', 'error'],
    ['{"level":50,"msg":"x"}', 'error'],
    ['{"level":30,"msg":"x"}', 'info'],
    ['level=warning msg="x"', 'warn'],
    ['I am a line about error handling', 'none'],
    ['No errors found', 'none'],
    ['fatal: not a git repository', 'fatal'],
    ['192.0.2.1 - - [10/Oct/2026:13:55:36 +0000] "GET / HTTP/1.1" 500 12', 'error'],
    ['192.0.2.1 - - [10/Oct/2026:13:55:36 +0000] "GET / HTTP/1.1" 404 12', 'warn'],
    ['192.0.2.1 - - [10/Oct/2026:13:55:36 +0000] "GET / HTTP/1.1" 200 12', 'info'],
    ['java.lang.NullPointerException: x', 'error'],
    ['TypeError: x is not a function', 'error'],
    ['2026-01-01 | DEBUG | module:run', 'debug'],
    ['[CRITICAL] down', 'fatal'],
    ['npm ERR! code', 'none'],
    ['', 'none'],
  ];
  for (const [l, want] of cases) assert.equal(LEVELS[levelOf(l)], want, l);
});
test('timestamps are normalised to UTC', () => {
  const want = Date.UTC(2026, 0, 15, 10, 20, 30);
  for (const l of [
    '2026-01-15T10:20:30Z x',
    '2026-01-15 10:20:30 x',
    '2026/01/15 10:20:30 x',
    '2026-01-15T13:20:30+03:00 x',
    '192.0.2.1 - - [15/Jan/2026:10:20:30 +0000] "GET"',
    'Jan 15 10:20:30 host app: x',
    `{"ts":${want / 1000},"msg":"x"}`,
    `{"time":${want}}`,
  ])
    assert.equal(timeOf(l, 2026), want, l);
  assert.equal(timeOf('2026-01-15 10:20:30,123 x'), want + 123);
  for (const l of ['nothing here', '2026-99-15 10:20:30', 'Foo 15 10:20:30 x'])
    assert.ok(Number.isNaN(timeOf(l, 2026)), l);
});
test('patterns collapse variable parts', () => {
  assert.equal(
    pattern('2026-01-15 10:20:30 ERROR Order 81 failed for 192.0.2.7:443 in 3.5 s'),
    pattern('2026-01-16 11:00:00 ERROR Order 90 failed for 192.0.2.9:80 in 12 s'),
  );
  assert.equal(pattern('{"level":"error","msg":"User \\"a\\" failed 3 times"}').includes('{n}'), true);
  assert.notEqual(pattern('ERROR a failed'), pattern('ERROR b failed'));
});
test('stack frames belong to their entry', () => {
  const r = index('2026-01-15 10:00:00 ERROR boom\n  at a (b.js:1:2)\nCaused by: x\n2026-01-15 10:00:01 INFO ok\r\n');
  assert.equal(r.count, 4);
  assert.deepEqual([...r.levels], [5, 133, 133, 3]);
  assert.equal(r.counts[5], 1);
  assert.equal(r.times[1], r.times[0]);
  assert.ok(isContinuation('\tat x'));
  assert.ok(!isContinuation('Next'));
});
test('line offsets reproduce the text exactly', () => {
  const t = 'a\r\n\nb\nlast';
  const r = index(t);
  assert.deepEqual(
    Array.from({ length: r.count }, (_, i) => t.slice(r.starts[i], r.starts[i + 1] ?? t.length)).join(''),
    t,
  );
  assert.equal(index('').count, 0);
});
test('the sample has a visible incident and indexes fast', () => {
  const t = sampleLog();
  assert.equal(t, sampleLog());
  const r = index(t);
  assert.ok(r.counts[5] > 300);
  assert.ok(r.patterns.length < 40, `${r.patterns.length} patterns`);
  assert.ok(r.patterns.reduce((n, p) => n + p.count, 0) === r.counts[4] + r.counts[5] + r.counts[6]);
  const big = t.repeat(20);
  const s = performance.now();
  const b = index(big);
  const took = performance.now() - s;
  assert.ok(b.count > 450000);
  assert.ok(took < 15000, `${took} ms`);
});
test('bins are round numbers', () => {
  assert.equal(binSize(3600e3), 6e4);
  assert.equal(binSize(864e5 * 30), 432e5);
  assert.equal(binSize(1), 1);
});
test('reports escape hostile content', () => {
  const p = { pattern: '<img src=x onerror=alert(1)>', level: 5, count: 2, first: NaN, last: NaN, line: 0 };
  const s = {
    name: '"><script>',
    size: 1,
    lines: 2,
    counts: [0, 0, 0, 0, 0, 2, 0],
    from: NaN,
    to: NaN,
    patterns: [p, { ...p, pattern: '=cmd()' }],
    bins: [{ start: 0, error: 1, warn: 0, other: 3 }],
  };
  const html = toHtml(s);
  assert.doesNotMatch(html, /<script|<img/);
  assert.match(patternCsv(s), /'=cmd\(\)/);
  assert.equal(JSON.parse(toJson(s)).patterns[0].line, 1);
});
