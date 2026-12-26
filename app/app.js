import { $, $$, h, fill, icon, toast, copy, download, bytes, int, virtualList, dropFiles, stamp } from './ds/ds.js';
import { columnChart } from './ds/charts.js';
import { LEVELS, binSize } from './lib/parse.js';
import { toHtml, toJson, patternCsv } from './lib/export.js';
import { sampleLog } from './lib/sample.js';

const MAX = 400 * 1024 * 1024;
const COLOR = ['#3a3a3a', '#5c5c5c', '#5c5c5c', '#8a8a8a', '#eab308', '#ef4444', '#ef4444'];
const TITLE = ['Unlabeled', 'Trace', 'Debug', 'Info', 'Warnings', 'Errors', 'Fatal'];
const state = {
  text: '',
  idx: null,
  rows: new Uint32Array(),
  levels: new Set(),
  range: null,
  q: '',
  regex: false,
  matchCase: false,
  bins: [],
  bin: 0,
  from: NaN,
  name: '',
  size: 0,
  current: -1,
  pattern: null,
};
let worker = null;
let job = null;
let turn = 0;

/** One request at a time. A pattern that runs too long is stopped by restarting the worker. */
function ask(message, { timeout = 0, onProgress } = {}) {
  if (!worker) {
    worker = new Worker('worker.js', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (!job || data.id !== job.id) return;
      if (data.progress != null) {
        job.onProgress?.(data.progress);
        return;
      }
      const j = job;
      job = null;
      clearTimeout(j.timer);
      if (data.error) j.reject(new Error(data.error));
      else j.resolve(data.done);
    };
  }
  return new Promise((resolve, reject) => {
    job = {
      id: ++turn,
      resolve,
      reject,
      onProgress,
      timer: timeout
        ? setTimeout(() => {
            worker.terminate();
            worker = null;
            job = null;
            reject(new Error('stopped'));
          }, timeout)
        : 0,
    };
    worker.postMessage({ ...message, id: job.id });
  });
}
const line = (i) => {
  const s = state.idx.starts;
  const end = i + 1 < state.idx.count ? s[i + 1] - 1 : state.text.length;
  return state.text.slice(s[i], Math.min(end, s[i] + 4000)).replace(/\r?\n?$/, '');
};
const at = (t) => (Number.isFinite(t) ? new Date(t).toISOString().replace('T', ' ').slice(0, 19) : '');

async function load(text, name, size) {
  $('#loading').hidden = false;
  $('#loading i').style.width = '4%';
  if (worker) {
    worker.terminate();
    worker = null;
    job = null;
  }
  try {
    state.idx = await ask(
      { op: 'load', text, year: new Date().getFullYear() },
      {
        onProgress: (p) => {
          $('#loading i').style.width = `${p * 100}%`;
        },
      },
    );
  } catch (e) {
    toast(e.message, 'bad');
    return;
  } finally {
    $('#loading').hidden = true;
  }
  Object.assign(state, {
    text,
    name,
    size,
    range: null,
    q: '',
    pattern: null,
    current: -1,
    levels: new Set(LEVELS.keys()),
  });
  $('#q').value = '';
  $('#start').hidden = true;
  $('#main').hidden = $('#export').hidden = false;
  $('#name').textContent = `${name}, ${bytes(size)}`;
  buildBins();
  renderLevels();
  renderPatterns();
  chart.clear();
  await filter();
}
async function open(file) {
  if (!file) return;
  if (file.size > MAX) {
    toast(`Files up to ${bytes(MAX)} can be opened`, 'bad');
    return;
  }
  if (!file.size) {
    toast('This file is empty', 'warn');
    return;
  }
  const data = new Uint8Array(await file.arrayBuffer());
  if (data.subarray(0, 8192).includes(0) && !(data[0] === 0xff || data[0] === 0xfe)) {
    toast('This does not look like a text file', 'bad');
    return;
  }
  await load(
    new TextDecoder(
      data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : 'utf-8',
    ).decode(data),
    file.name,
    file.size,
  );
}

/* Timeline -------------------------------------------------------------- */
const key = (color, value, label) =>
  h('div.k', null, h('i', { style: { background: color } }), h('b', null, int(value)), h('span', null, label));
const chart = columnChart($('#chart'), {
  label: 'Log entries over time',
  xFormat: (i) => at(state.bins[i]?.start).slice(5, 16),
  describe: (i) => {
    const b = state.bins[i];
    return [
      h('div.t', null, `${at(b.start)} UTC`),
      key('#ef4444', b.error, 'errors'),
      key('#eab308', b.warn, 'warnings'),
      key('#5c5c5c', b.other, 'other'),
    ];
  },
  onSelect: (r) => {
    state.range = r ? [state.bins[r[0]].start, state.bins[r[1]].start + state.bin] : null;
    filter();
  },
});
function buildBins() {
  const { times, levels, count, timed } = state.idx;
  state.bins = [];
  let lo = Infinity;
  let hi = -Infinity;
  if (timed)
    for (let i = 0; i < count; i++) {
      const t = times[i];
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    }
  state.from = Number.isFinite(lo) ? lo : NaN;
  state.to = Number.isFinite(hi) ? hi : NaN;
  $('#chart').hidden = !timed;
  if (!timed) return;
  state.bin = binSize(hi - lo || 1, 110);
  const start = Math.floor(lo / state.bin) * state.bin;
  const n = Math.floor((hi - start) / state.bin) + 1;
  state.bins = Array.from({ length: n }, (_, i) => ({ start: start + i * state.bin, error: 0, warn: 0, other: 0 }));
  for (let i = 0; i < count; i++) {
    if (levels[i] & 128 || Number.isNaN(times[i])) continue;
    const b = state.bins[Math.floor((times[i] - start) / state.bin)];
    if (levels[i] >= 5) b.error++;
    else if (levels[i] === 4) b.warn++;
    else b.other++;
  }
  chart.set(
    state.bins.map((b) => ({
      parts: [
        { value: b.other, color: '#5c5c5c' },
        { value: b.warn, color: '#eab308' },
        { value: b.error, color: '#ef4444' },
      ],
    })),
  );
}
function renderLevels() {
  fill(
    $('#levels'),
    [6, 5, 4, 3, 2, 1, 0]
      .filter((l) => state.idx.counts[l])
      .map((l) =>
        h(
          'button',
          {
            type: 'button',
            'data-level': String(l),
            'aria-pressed': String(state.levels.has(l)),
            tip: 'Click to toggle. Double-click to show only this level.',
            style: { '--c': COLOR[l] },
          },
          h('i'),
          h('b', null, int(state.idx.counts[l])),
          h('span', null, TITLE[l]),
        ),
      ),
  );
}
$('#levels').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const l = Number(b.dataset.level);
  if (e.detail === 2) state.levels = new Set([l]);
  else if (state.levels.has(l)) state.levels.delete(l);
  else state.levels.add(l);
  if (!state.levels.size) state.levels = new Set(LEVELS.keys());
  for (const x of $$('#levels button'))
    x.setAttribute('aria-pressed', String(state.levels.has(Number(x.dataset.level))));
  filter();
});

/* Lines ----------------------------------------------------------------- */
let marker = null;
const list = virtualList($('#log'), {
  rowHeight: 22,
  render: (k) => {
    const i = state.rows[k];
    const l = state.idx.levels[i];
    const s = line(i);
    let body = s;
    if (marker) {
      marker.lastIndex = 0;
      const m = s.length < 4000 && marker.exec(s);
      if (m && m[0]) body = [s.slice(0, m.index), h('mark', null, m[0]), s.slice(m.index + m[0].length)];
    }
    return h(
      `div.ln.l${l & 127}${l & 128 ? '.child' : ''}${i === state.current ? '.on' : ''}`,
      { 'data-i': String(i), style: { '--c': (l & 127) >= 4 ? COLOR[l & 127] : 'transparent' } },
      h('b', null, i + 1),
      h('i'),
      h('span', null, body),
    );
  },
});
let pending = false;
let again = false;
async function filter() {
  if (pending) {
    again = true;
    return;
  }
  pending = true;
  do {
    again = false;
    const q = state.pattern ? state.pattern.source : state.q;
    const regex = state.pattern ? true : state.regex;
    $('#q').removeAttribute('aria-invalid');
    try {
      if (!worker) await ask({ op: 'load', text: state.text, year: new Date().getFullYear() });
      state.rows = await ask(
        { op: 'filter', levels: [...state.levels], range: state.range, query: q, regex, matchCase: state.matchCase },
        { timeout: regex ? 2000 + state.text.length / 25000 : 0 },
      );
      marker =
        q && !state.pattern
          ? new RegExp(regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), state.matchCase ? '' : 'i')
          : null;
      list.setCount(state.rows.length);
      $('#none').hidden = state.rows.length > 0;
      $('#log').hidden = !state.rows.length;
    } catch (e) {
      $('#q').setAttribute('aria-invalid', 'true');
      $('#foot').textContent =
        e.message === 'stopped' ? 'The expression was stopped because it took too long.' : e.message;
      pending = false;
      if (again) {
        pending = false;
        filter();
      }
      return;
    }
  } while (again);
  pending = false;
  const n = state.rows.length;
  $('#foot').textContent =
    `${int(n)} of ${int(state.idx.count)} lines${state.idx.timed ? '. Times without an offset are read as UTC.' : '. No timestamps were recognized, so there is no timeline.'}`;
  fill(
    $('#range'),
    state.range
      ? [
          `${at(state.range[0])} to ${at(state.range[1])} UTC`,
          h(
            'button',
            {
              onclick: () => {
                state.range = null;
                chart.clear();
                filter();
              },
            },
            'Show all',
          ),
        ]
      : state.idx.timed
        ? 'Drag across the chart to select a time range'
        : '',
  );
}
function jump(dir) {
  const { rows, idx } = state;
  let k = state.current < 0 ? (dir > 0 ? -1 : rows.length) : rows.indexOf(state.current);
  if (k < 0 && state.current >= 0) k = -1;
  for (k += dir; k >= 0 && k < rows.length; k += dir)
    if (idx.levels[rows[k]] >= 5 && !(idx.levels[rows[k]] & 128)) {
      state.current = rows[k];
      list.scrollTo(k);
      return;
    }
  toast(dir > 0 ? 'No more errors below' : 'No more errors above', 'warn');
}
$('#next').addEventListener('click', () => jump(1));
$('#prev').addEventListener('click', () => jump(-1));
$('#log').addEventListener('click', (e) => {
  const el = e.target.closest('.ln');
  if (!el || getSelection().toString()) return;
  let i = Number(el.dataset.i);
  state.current = i;
  list.refresh();
  while (i > 0 && state.idx.levels[i] & 128) i--;
  const out = [line(i)];
  for (let k = i + 1; k < state.idx.count && state.idx.levels[k] & 128 && out.length < 400; k++) out.push(line(k));
  const text = out.join('\n');
  const dialog = h(
    'dialog.wide.detail',
    { 'aria-label': `Line ${i + 1}` },
    h(
      'div.body',
      null,
      h('h2', null, `Line ${int(i + 1)}`),
      h(
        'p.small',
        null,
        [LEVELS[state.idx.levels[i] & 127], at(state.idx.times[i])].filter((x) => x && x !== 'none').join(', '),
      ),
      h('pre', { tabindex: '0' }, text),
    ),
    h(
      'footer',
      null,
      h('button.btn', { onclick: () => copy(text, 'Entry copied') }, icon('copy'), 'Copy'),
      h('button.btn.primary', { autofocus: true, onclick: () => dialog.close() }, 'Close'),
    ),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
});

/* Patterns -------------------------------------------------------------- */
const TOKEN = {
  '{id}': '[0-9a-fA-F-]{36}',
  '{ip}': '[\\d.:]+',
  '{url}': 'https?://\\S+',
  '{hex}': '[0-9a-fxA-FX]+',
  '{text}': '(?:"[^"]*"|\'[^\']*\')',
  '{n}': '\\d+(?:[.,]\\d+)*',
};
const toSource = (p) =>
  p
    .split(/(\{(?:id|ip|url|hex|text|n)\})/)
    .map((s) => TOKEN[s] || s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'))
    .join('');
function renderPatterns() {
  const p = state.idx.patterns;
  const top = p[0]?.count || 1;
  fill(
    $('#patterns'),
    p.length
      ? p.slice(0, 150).map((x, k) =>
          h(
            'li',
            null,
            h(
              'button',
              {
                type: 'button',
                'data-k': String(k),
                'aria-pressed': String(state.pattern?.k === k),
                style: { '--c': COLOR[x.level] },
              },
              h('b', null, int(x.count)),
              h('code', null, x.pattern),
              h('div.meter', null, h('i', { style: { width: `${Math.max(1, (x.count / top) * 100)}%` } })),
            ),
          ),
        )
      : h('li.empty', null, h('p', null, 'No warnings or errors in this log.')),
  );
}
$('#patterns').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const k = Number(b.dataset.k);
  const x = state.idx.patterns[k];
  state.pattern = state.pattern?.k === k ? null : { k, source: toSource(x.pattern) };
  state.current = state.pattern ? x.line : -1;
  for (const y of $$('#patterns button'))
    y.setAttribute('aria-pressed', String(state.pattern?.k === Number(y.dataset.k)));
  filter();
});

/* Controls -------------------------------------------------------------- */
let timer = 0;
$('#q').addEventListener('input', (e) => {
  state.q = e.target.value;
  if (state.pattern) {
    state.pattern = null;
    renderPatterns();
  }
  clearTimeout(timer);
  timer = setTimeout(filter, 160);
});
for (const [id, k] of [
  ['#regex', 'regex'],
  ['#case', 'matchCase'],
])
  $(id).addEventListener('click', (e) => {
    state[k] = !state[k];
    e.currentTarget.setAttribute('aria-pressed', String(state[k]));
    filter();
  });
$('#export').addEventListener('click', () => {
  const summary = () => ({
    name: state.name,
    size: state.size,
    lines: state.idx.count,
    counts: state.idx.counts,
    from: state.from,
    to: state.to,
    patterns: state.idx.patterns,
    bins: state.bins,
  });
  const base = `log-report-${stamp()}`;
  const dialog = h(
    'dialog',
    { 'aria-label': 'Export' },
    h(
      'div.body',
      null,
      h('h2', null, 'Export'),
      h('p', null, 'Reports can contain text from your log. Check them before sharing.'),
      [
        ['html', 'HTML report', 'chart-bar', () => download(`${base}.html`, toHtml(summary()), 'text/html')],
        ['json', 'JSON summary', 'braces', () => download(`${base}.json`, toJson(summary()), 'application/json')],
        ['csv', 'Problem patterns as CSV', 'table', () => download(`${base}.csv`, patternCsv(summary()), 'text/csv')],
        [
          'log',
          `Filtered lines (${int(state.rows.length)})`,
          'filter',
          () => {
            const { starts, count } = state.idx;
            const out = [];
            for (const i of state.rows)
              out.push(state.text.slice(starts[i], i + 1 < count ? starts[i + 1] : state.text.length));
            download('filtered.log', new Blob(out, { type: 'text/plain' }));
          },
        ],
      ].map(([id, label, ic, fn]) =>
        h(
          'button.btn',
          {
            'data-export': id,
            onclick: () => {
              fn();
              dialog.close();
            },
          },
          icon(ic),
          label,
        ),
      ),
    ),
    h('footer', null, h('button.btn', { onclick: () => dialog.close() }, 'Close')),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
});
for (const id of ['#open', '#open-2']) $(id).addEventListener('click', () => $('#file').click());
$('#file').addEventListener('change', (e) => {
  open(e.target.files[0]);
  e.target.value = '';
});
dropFiles($('#drop'), (f) => open(f[0]));
dropFiles($('#main'), (f) => open(f[0]));
for (const t of ['dragover', 'drop']) window.addEventListener(t, (e) => e.preventDefault());
$('#sample').addEventListener('click', () => {
  const t = sampleLog();
  load(t, 'sample-orders-api.log', t.length);
});
