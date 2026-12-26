// Log line parsing: level, timestamp and message pattern. No format has to be configured.
export const LEVELS = /** @type {const} */ (['none', 'trace', 'debug', 'info', 'warn', 'error', 'fatal']);
/** @type {Record<string, number>} */
const NAMES = {
  trace: 1,
  verbose: 1,
  trc: 1,
  debug: 2,
  dbg: 2,
  debg: 2,
  info: 3,
  information: 3,
  inf: 3,
  notice: 3,
  warn: 4,
  warning: 4,
  wrn: 4,
  error: 5,
  err: 5,
  eror: 5,
  severe: 5,
  failure: 5,
  fatal: 6,
  critical: 6,
  crit: 6,
  emerg: 6,
  emergency: 6,
  alert: 6,
  panic: 6,
  ftl: 6,
};
const WORDS = Object.keys(NAMES)
  .sort((a, b) => b.length - a.length)
  .join('|');
const KEYED = new RegExp(
  `["']?(?:level|lvl|severity|loglevel|log\\.level)["']?\\s*[=:]\\s*["']?(${WORDS}|\\d{1,2})\\b`,
  'i',
);
const BRACKET = new RegExp(`[\\[<(|](?:\\w+[.:])?\\s*(${WORDS})\\s*[\\]>)|]`, 'i');
const UPPER = new RegExp(`(?:^|[\\s:|,-])(${WORDS.toUpperCase()})(?=$|[\\s:|,\\]-])`);
const PREFIX = new RegExp(`(?:^|\\s)(${WORDS})\\s*:`, 'i');
const ACCESS = /" (\d{3}) (?:\d+|-)/;
const EXCEPTION = /^(?:[\w$]+\.)*[A-Z]\w*(?:Exception|Error)\b(?!\w)/;

/** @param {string} line @returns {number} index into LEVELS */
export function levelOf(line) {
  const head = line.length > 400 ? line.slice(0, 400) : line;
  let m = KEYED.exec(head);
  if (m) {
    if (!/^\d/.test(m[1])) return NAMES[m[1].toLowerCase()];
    const n = Number(m[1]);
    if (n >= 10) return Math.min(6, Math.floor(n / 10));
    return n <= 2 ? 6 : n === 3 ? 5 : n === 4 ? 4 : n <= 6 ? 3 : 2;
  } // pino or syslog scale
  m = BRACKET.exec(head) ?? UPPER.exec(head);
  if (m) return NAMES[m[1].toLowerCase()];
  m = ACCESS.exec(head);
  if (m) return m[1] >= '500' ? 5 : m[1] >= '400' ? 4 : 3;
  m = PREFIX.exec(head.slice(0, 160));
  if (m) return NAMES[m[1].toLowerCase()];
  return EXCEPTION.test(head) ? 5 : 0;
}
const MONTHS = 'JanFebMarAprMayJunJulAugSepOctNovDec';
const ISO = /(\d{4})[-/](\d{2})[-/](\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?\s?(Z|[+-]\d{2}:?\d{2})?/;
const CLF = /(\d{2})\/([A-Z][a-z]{2})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})(?: ([+-]\d{4}))?/;
const SYSLOG = /^(?:<\d+>)?([A-Z][a-z]{2})\s+(\d{1,2}) (\d{2}):(\d{2}):(\d{2})/;
const EPOCH = /"(?:ts|time|timestamp|@timestamp|t)"\s*:\s*"?(\d{10}(?:\d{3})?(?:\.\d+)?)\b/;
const zone = (/** @type {string|undefined} */ z) =>
  !z || z === 'Z' ? 0 : (z[0] === '-' ? -1 : 1) * (Number(z.slice(1, 3)) * 60 + Number(z.slice(-2))) * 60000;
/**
 * Read the first timestamp of a line. Times without an offset are treated as UTC so ordering never depends on the reader.
 * @param {string} line @param {number} [year] used for syslog lines, which carry no year
 * @returns {number} epoch milliseconds or NaN
 */
export function timeOf(line, year = new Date().getUTCFullYear()) {
  const head = line.length > 220 ? line.slice(0, 220) : line;
  let m = ISO.exec(head);
  if (m) {
    if (+m[2] > 12 || +m[2] < 1 || +m[3] > 31 || +m[4] > 24) return NaN;
    return (
      Date.UTC(
        +m[1],
        +m[2] - 1,
        +m[3],
        +m[4],
        +m[5],
        +(m[6] ?? 0),
        Number((m[7] ?? '0').slice(0, 3).padEnd(3, '0')),
      ) - zone(m[8])
    );
  }
  m = CLF.exec(head);
  if (m) {
    const k = MONTHS.indexOf(m[2]);
    return k < 0 ? NaN : Date.UTC(+m[3], k / 3, +m[1], +m[4], +m[5], +m[6]) - zone(m[7]);
  }
  m = SYSLOG.exec(head);
  if (m) {
    const k = MONTHS.indexOf(m[1]);
    return k < 0 || k % 3 ? NaN : Date.UTC(year, k / 3, +m[2], +m[3], +m[4], +m[5]);
  }
  m = EPOCH.exec(line.length > 2000 ? line.slice(0, 2000) : line);
  if (m) {
    const v = Number(m[1]);
    return m[1].split('.')[0].length > 10 ? v : v * 1000;
  }
  return NaN;
}
/** Lines that belong to the entry above, such as stack frames. @param {string} line */
export const isContinuation = (line) =>
  /^(?:\s+\S|Caused by:|\.\.\. \d+ more|Traceback \(|During handling of|\}|\]|--- End of)/.test(line);
/** Replace variable parts so repeated messages collapse into one pattern. @param {string} line */
export function pattern(line) {
  let s = line.length > 600 ? line.slice(0, 600) : line;
  const json = /"(?:msg|message|error)"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(s);
  if (json) s = json[1];
  else
    s = s
      .replace(ISO, '')
      .replace(CLF, '')
      .replace(SYSLOG, '')
      .replace(/^\d{2}:\d{2}:\d{2}(?:[.,]\d+)?/, '');
  return s
    .replace(/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi, '{id}')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '{ip}')
    .replace(/\bhttps?:\/\/[^\s"']+/g, '{url}')
    .replace(/\b0x[0-9a-f]+\b|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8,}\b/gi, '{hex}')
    .replace(/"[^"]{1,200}"|'[^']{1,200}'/g, '{text}')
    .replace(/(?<![A-Za-z])\d+(?:[.,]\d+)*/g, '{n}')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\[\](){}|:,-]+(?=[A-Za-z{])/, '')
    .trim()
    .slice(0, 220);
}
/**
 * Index a whole log.
 * @param {string} text @param {{year?:number, onProgress?:(done:number)=>void}} [options]
 */
export function index(text, { year, onProgress } = {}) {
  let size = 65536;
  let starts = new Float64Array(size);
  let levels = new Uint8Array(size);
  let times = new Float64Array(size);
  let n = 0;
  /** @type {Map<string, {pattern:string, level:number, count:number, first:number, last:number, line:number}>} */ const patterns =
    new Map();
  const counts = new Uint32Array(LEVELS.length);
  let level = 0;
  let time = NaN;
  let timed = 0;
  for (let at = 0; at < text.length || (at === 0 && n === 0 && text.length);) {
    let end = text.indexOf('\n', at);
    if (end < 0) end = text.length;
    if (n === size) {
      size *= 2;
      const a = new Float64Array(size);
      a.set(starts);
      starts = a;
      const b = new Uint8Array(size);
      b.set(levels);
      levels = b;
      const c = new Float64Array(size);
      c.set(times);
      times = c;
    }
    const line = text.slice(at, text.charCodeAt(end - 1) === 13 ? end - 1 : end);
    const child = n > 0 && isContinuation(line);
    if (!child) {
      const t = timeOf(line, year);
      level = line ? levelOf(line) : 0;
      if (!Number.isNaN(t)) {
        time = t;
        timed++;
      }
    }
    starts[n] = at;
    levels[n] = child ? level | 128 : level;
    times[n] = time;
    if (!child && line) counts[level]++;
    if (!child && level >= 4) {
      const key = pattern(line);
      const p = patterns.get(key);
      if (p) {
        p.count++;
        p.last = time;
        if (level > p.level) p.level = level;
      } else if (patterns.size < 5000)
        patterns.set(key, { pattern: key, level, count: 1, first: time, last: time, line: n });
    }
    n++;
    at = end + 1;
    if (onProgress && n % 100000 === 0) onProgress(at / text.length);
  }
  return {
    count: n,
    starts: starts.slice(0, n),
    levels: levels.slice(0, n),
    times: times.slice(0, n),
    counts: [...counts],
    timed,
    patterns: [...patterns.values()].sort((a, b) => b.count - a.count || b.level - a.level).slice(0, 300),
  };
}
/** Round bin widths that divide time cleanly. @param {number} span milliseconds @param {number} target */
export function binSize(span, target = 90) {
  const steps = [
    1, 5, 10, 50, 100, 500, 1e3, 5e3, 1e4, 3e4, 6e4, 3e5, 6e5, 18e5, 36e5, 108e5, 216e5, 432e5, 864e5, 6048e5, 2592e6,
    31536e6,
  ];
  return steps.find((s) => span / s <= target) ?? 31536e7;
}
