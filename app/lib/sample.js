/** Deterministic demo log for a fictional service. */
export function sampleLog(lines = 24000) {
  let seed = 42;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const pick = (/** @type {any[]} */ a) => a[Math.floor(rnd() * a.length)];
  const hex = (/** @type {number} */ n) =>
    Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('');
  let t = Date.UTC(2026, 0, 15, 6);
  const out = [];
  const ip = () => `192.0.2.${1 + Math.floor(rnd() * 250)}`;
  const span = 9 * 36e5;
  for (let i = 0; i < lines; i++) {
    const at = i / lines;
    const rush = at > 0.58 && at < 0.66;
    t += -Math.log(1 - rnd()) * (span / lines) * (rush ? 0.5 : 1.04);
    const ts = new Date(t).toISOString();
    const r = rnd();
    const bad = rush ? 0.22 : 0.012;
    if (r < bad) {
      const k = rnd();
      if (k < 0.5) {
        out.push(
          `${ts} ERROR [db-pool] Connection to 192.0.2.10:5432 timed out after ${2000 + Math.floor(rnd() * 3000)} ms`,
        );
        if (rnd() < 0.3)
          out.push('  at Pool.acquire (pool.js:118:15)', '  at OrderRepository.find (orders.js:42:22)');
      } else if (k < 0.9)
        out.push(
          `${ts} ERROR [orders] Failed to load order ${10000 + Math.floor(rnd() * 90000)}: upstream returned 503`,
        );
      else out.push(`${ts} FATAL [worker-${1 + Math.floor(rnd() * 4)}] Queue consumer stopped, restarting`);
    } else if (r < bad + (rush ? 0.2 : 0.045))
      out.push(
        `${ts} WARN  ${pick([`[http] Slow request GET /orders/${Math.floor(rnd() * 9e4)} took ${800 + Math.floor(rnd() * 2400)} ms`, `[cache] Memory at ${80 + Math.floor(rnd() * 15)}%, evicting ${Math.floor(rnd() * 900)} keys`, `[auth] Rate limit reached for client ${ip()}`])}`,
      );
    else if (r < 0.3) out.push(`${ts} DEBUG [cache] ${pick(['hit', 'miss'])} key=session:${hex(12)}`);
    else
      out.push(
        `${ts} INFO  ${pick([`[http] ${pick(['GET', 'POST'])} /orders 200 in ${3 + Math.floor(rnd() * 90)} ms client=${ip()}`, `[orders] Order ${10000 + Math.floor(rnd() * 90000)} confirmed`, `[mailer] Receipt queued id=${hex(8)}`])}`,
      );
  }
  return `${out.join('\n')}\n`;
}
