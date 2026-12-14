import { appendFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const minute = 60_000;
const base = 'https://morningnews.coders.kr/api/admin/briefings/';

export function windowFor(now) {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
  const at = time => Date.parse(date + 'T' + time + ':00+09:00');
  const day = new Date(date).getUTCDay();
  const close = at('13:30');
  return {
    date, warm: at('05:56'), prepare: at('06:02'), target: at('07:30'), recovery: at('08:00'), close,
    allowed: day > 0 && day < 6 && now >= at('04:30') && now < close,
  };
}

function valid(s, date) {
  const counts = [s?.targetDevices, s?.providerAccepted, s?.failed, s?.pending];
  return s?.date === date && typeof s.newsReady === 'boolean'
    && counts.every(n => Number.isSafeInteger(n) && n >= 0)
    && s.targetDevices === s.providerAccepted + s.failed + s.pending;
}

async function request(operation) {
  const write = operation !== 'delivery-status' && operation !== 'status';
  const response = await fetch(base + operation, {
    method: write ? 'POST' : 'GET',
    headers: { 'X-Briefing-Admin-Token': process.env.ADMIN_TOKEN },
    redirect: 'error', signal: AbortSignal.timeout(write ? 180_000 : 45_000),
  });
  if (!response.ok) throw new Error(operation + ': HTTP ' + response.status);
  return response.json();
}

// Recompute the clock after each request. Never infer dispatch from a successful POST.
export async function guard({ now = Date.now, wait = sleep, call = request } = {}) {
  const w = windowFor(now());
  if (!w.allowed) return { status: 'OUTSIDE_WINDOW', report: false };
  if (now() < w.warm) await wait(w.warm - now());
  const stop = Math.min(w.close, Math.max(now(), w.target) + 25 * minute);
  let requested = false;
  let dispatched = false;
  let snapshot;
  let errors = 0;
  while (now() < stop) {
    try {
      const s = await call('delivery-status');
      if (!valid(s, w.date)) throw new Error('Invalid delivery status');
      snapshot = s;
      if (now() >= w.target && s.newsReady) {
        if (s.failed + s.pending === 0) {
          return { status: s.targetDevices ? 'PROVIDER_ACCEPTED' : 'NO_TARGETS', snapshot,
            report: dispatched || now() < w.target + minute };
        }
        if (now() >= stop || dispatched) break;
        dispatched = true;
        await call(now() < w.recovery ? 'dispatch' : 'catch-up');
        continue;
      }
      if (!s.newsReady && !requested && now() >= w.prepare && now() < w.close - 30 * minute) {
        const state = await call('status');
        const missing = state.date == null && state.stories === 0 && state.productionReady === false;
        const notice = state.date === w.date && state.stories === 0 && state.productionReady === true;
        const job = state.generationJob;
        const idle = job?.state === 'IDLE' ||
          (['FAILED', 'COMPLETED'].includes(job?.state) && job.briefingDate && job.briefingDate !== w.date);
        if ((missing || notice) && idle
            && now() < Math.min(stop, w.close - 30 * minute)) {
          requested = true;
          await call('generate');
        }
      }
      errors = 0;
    } catch {
      // A cold start or lost POST response is not proof that a write failed.
      // Reconcile with storage before deciding anything else.
      if (++errors >= 6) return { status: 'STATUS_UNAVAILABLE', report: true };
    }
    const current = now();
    const deadline = current < w.target ? w.target : stop;
    await wait(Math.min(dispatched ? 10_000 : 45_000, Math.max(0, deadline - current)));
  }
  return { status: snapshot?.newsReady ? 'UNDELIVERED_REMAIN' : 'NEWS_NOT_READY', snapshot, report: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.ADMIN_TOKEN) throw new Error('Missing administrator credential');
  const { status, snapshot: s, report } = await guard();
  const fields = { status, report, date: s?.date, active: s?.targetDevices,
    delivered: s?.providerAccepted, failed: s?.failed, due: s?.pending };
  console.log(JSON.stringify(fields));
  const lines = Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v]) => k + '=' + v);
  await appendFile(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
  await appendFile(process.env.GITHUB_STEP_SUMMARY, '### 아침결 발송 점검\n\n- ' + lines.join('\n- ') + '\n');
  if (!['PROVIDER_ACCEPTED', 'NO_TARGETS', 'OUTSIDE_WINDOW'].includes(status)) process.exitCode = 1;
}
