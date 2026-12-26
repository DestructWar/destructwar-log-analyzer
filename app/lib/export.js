import { LEVELS } from './parse.js';
/** @typedef {{name:string, size:number, lines:number, counts:number[], from:number, to:number, patterns:{pattern:string, level:number, count:number, first:number, last:number, line:number}[], bins:{start:number, error:number, warn:number, other:number}[]}} Summary */
/** @param {unknown} v */
export const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** @param {unknown} v */
const cell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const iso = (/** @type {number} */ t) => (Number.isFinite(t) ? new Date(t).toISOString() : '');
/** @param {Summary} s */
export const patternCsv = (s) =>
  `count,level,first,last,line,pattern\r\n${s.patterns.map((p) => [p.count, LEVELS[p.level], iso(p.first), iso(p.last), p.line + 1, p.pattern].map(cell).join(',')).join('\r\n')}\r\n`;
/** @param {Summary} s */
export const toJson = (s) =>
  JSON.stringify(
    {
      file: s.name,
      bytes: s.size,
      lines: s.lines,
      from: iso(s.from) || null,
      to: iso(s.to) || null,
      levels: Object.fromEntries(LEVELS.map((l, i) => [l, s.counts[i]])),
      patterns: s.patterns.map((p) => ({
        ...p,
        level: LEVELS[p.level],
        first: iso(p.first) || null,
        last: iso(p.last) || null,
        line: p.line + 1,
      })),
    },
    null,
    2,
  );
/** Self contained report without scripts. @param {Summary} s */
export function toHtml(s) {
  const top = Math.max(1, ...s.bins.map((b) => b.error + b.warn + b.other));
  const w = 1000 / Math.max(1, s.bins.length);
  const nf = new Intl.NumberFormat('en-US');
  const bars = s.bins
    .map((b, i) => {
      let y = 160;
      return /** @type {[number,string][]} */ ([
        [b.other, '#5c5c5c'],
        [b.warn, '#eab308'],
        [b.error, '#ef4444'],
      ])
        .map(([v, c]) => {
          if (!v) return '';
          const h = Math.max(1.5, (v / top) * 156);
          y -= h;
          return `<rect x="${(i * w + 0.5).toFixed(2)}" y="${y.toFixed(2)}" width="${Math.max(0.6, w - 1).toFixed(2)}" height="${h.toFixed(2)}" fill="${c}"/>`;
        })
        .join('');
    })
    .join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Log report: ${escapeHtml(s.name)}</title><style>body{margin:0 auto;max-width:1060px;padding:40px 24px;background:#080808;color:#fff;font:15px/1.55 system-ui,sans-serif}p,th{color:#999}h1{font-size:24px;margin:0}dl{display:flex;gap:34px;flex-wrap:wrap}dt{color:#999;font-size:13px}dd{margin:0;font-size:22px;font-weight:600}svg{width:100%;height:160px;border-bottom:1px solid #333}table{width:100%;border-collapse:collapse}th{text-align:left;font-weight:500}td,th{padding:9px 12px 9px 0;border-bottom:1px solid #222;vertical-align:top}td:last-child{font-family:ui-monospace,Consolas,monospace;font-size:13px;overflow-wrap:anywhere}.r{text-align:right}</style><h1>Log report</h1><p>${escapeHtml(s.name)}${Number.isFinite(s.from) ? `, ${iso(s.from)} to ${iso(s.to)}` : ''}</p><dl>${[
    ['Lines', s.lines],
    ['Fatal', s.counts[6]],
    ['Errors', s.counts[5]],
    ['Warnings', s.counts[4]],
    ['Info', s.counts[3]],
  ]
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${nf.format(Number(v))}</dd></div>`)
    .join(
      '',
    )}</dl>${bars ? `<svg viewBox="0 0 1000 160" preserveAspectRatio="none" role="img" aria-label="Entries over time">${bars}</svg><p>Red: errors. Yellow: warnings. Gray: other entries.</p>` : ''}<table><tr><th class="r">Count</th><th>Level</th><th>First line</th><th>Pattern</th></tr>${s.patterns.map((p) => `<tr><td class="r">${nf.format(p.count)}</td><td>${LEVELS[p.level]}</td><td>${nf.format(p.line + 1)}</td><td>${escapeHtml(p.pattern)}</td></tr>`).join('')}</table></html>`;
}
