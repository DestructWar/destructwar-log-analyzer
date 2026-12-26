import { index } from './lib/parse.js';
let text = '';
let idx = null;
const line = (i) => text.slice(idx.starts[i], i + 1 < idx.count ? idx.starts[i + 1] - 1 : text.length);
self.onmessage = ({ data }) => {
  const { op, id } = data;
  try {
    if (op === 'load') {
      text = data.text;
      idx = index(text, { year: data.year, onProgress: (done) => self.postMessage({ id, progress: done }) });
      self.postMessage({
        id,
        done: { ...idx, starts: idx.starts.slice(), levels: idx.levels.slice(), times: idx.times.slice() },
      });
      return;
    }
    const { levels, range, query, regex, matchCase } = data;
    const { count, levels: lv, times } = idx;
    const allow = new Uint8Array(7);
    for (const l of levels) allow[l] = 1;
    const re = query
      ? new RegExp(regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? '' : 'i')
      : null;
    const out = new Uint32Array(count);
    let n = 0;
    let keep = false;
    for (let i = 0; i < count; i++) {
      const child = lv[i] & 128;
      const base = allow[lv[i] & 127] && (!range || (times[i] >= range[0] && times[i] < range[1]));
      // A stack trace stays attached to the entry that matched.
      if (!base) {
        if (!child) keep = false;
        continue;
      }
      const hit = !re || re.test(line(i));
      if (!child) keep = hit;
      if (hit || (child && keep)) out[n++] = i;
    }
    self.postMessage({ id, done: out.slice(0, n) });
  } catch (e) {
    self.postMessage({ id, error: e.message });
  }
};
