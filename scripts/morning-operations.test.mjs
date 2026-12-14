import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { guard, windowFor } from './delivery-guardian.mjs';

const workflow = (await readFile(new URL('../.github/workflows/morning-briefing.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const guardian = (await readFile(new URL('../.github/workflows/delivery-guardian.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const step = name => {
  const marker = `      - name: ${name}\n`;
  const start = workflow.indexOf(marker);
  assert.ok(start >= 0, `Missing step: ${name}`);
  const end = workflow.indexOf('\n      - name:', start + marker.length);
  return workflow.slice(start, end < 0 ? undefined : end);
};

test('regeneration-only is an explicit operation, separate from broadcast', () => {
  assert.match(workflow, /- regenerate-only\s/);
  const generation = step('Wake service and run morning operation');
  assert.match(generation, /OPERATION" == "regenerate-only" \|\| "\$OPERATION" == "regenerate-all"/);
  const regenerate = generation.slice(generation.indexOf('elif [[ "$OPERATION" == "regenerate-only"'), generation.indexOf('elif [[ "$OPERATION" == "generate"'));
  assert.match(regenerate, /\/api\/admin\/briefings\/regenerate"/);
  assert.doesNotMatch(regenerate, /dispatch|--retry/);
});

test('only explicitly selected broadcast operations can fan out', () => {
  const forced = step('Dispatch regenerated briefing to every active device');
  assert.match(forced, /if: steps\.operation\.outputs\.operation == 'regenerate-all'\n/);
  assert.doesNotMatch(forced, /regenerate-only/);
  const regular = step('Dispatch after recovered generation');
  assert.match(regular, /if: steps\.operation\.outputs\.operation == 'run'\n/);
  assert.doesNotMatch(regular, /regenerate-only/);
});

test('forced regeneration waits for its new result, not the previous ready edition', () => {
  const wait = step('Wait for AI briefing generation');
  assert.match(wait, /outputs\.operation == 'regenerate-only'/);
  const start = wait.indexOf('if [[ "$OPERATION" == "regenerate-only"');
  const forceBranch = wait.slice(start, wait.indexOf('\n            stories=', start));
  assert.match(forceBranch, /state" == "FAILED"/);
  assert.match(forceBranch, /state" == "COMPLETED"/);
  assert.match(forceBranch, /result_date" == "\$today"/);
});

test('scheduled delivery remains weekday-only at 07:30 and manual preview is not final delivery', () => {
  assert.match(workflow, /- cron: "15 21 \* \* 0-4"/);
  assert.match(workflow, /07:30:00/);
  const operation = step('Choose operation');
  assert.match(operation, /if \[\[ "\$REQUESTED_OPERATION" == "run" \]\]; then\s+final_delivery=true\s+else\s+final_delivery=false/);
});

test('guardian separates on-time dispatch from missed-only recovery and reads persistent status', () => {
  assert.match(guardian, /node scripts\/delivery-guardian.mjs/);
  assert.match(guardian, /cancel-in-progress: false/);
  assert.match(guardian, /github.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(guardian, /dispatch-all|test-push/);
});

const at = (time, day = '2026-12-14') => Date.parse(day + 'T' + time + '+09:00');
const pending = { date: '2026-12-14', newsReady: true, targetDevices: 10, providerAccepted: 3, failed: 1, pending: 6 };
const done = { ...pending, providerAccepted: 10, failed: 0, pending: 0 };

async function simulate(start, handler) {
  let clock = start;
  const calls = [];
  const result = await guard({
    now: () => clock,
    wait: async ms => { assert.ok(ms >= 0); clock += ms; },
    call: async name => {
      calls.push({ name, time: clock });
      assert.ok(calls.length < 400);
      return handler(name, clock, ms => { clock += ms; });
    },
  });
  return { ...result, writes: calls.filter(c => !c.name.endsWith('status')), calls };
}

test('weekend, night and a run delayed to 14:32 never touch production', async () => {
  for (const t of [at('07:30', '2026-12-12'), at('07:30', '2026-12-13'), at('04:29'), at('13:30'), at('14:32')]) {
    assert.equal(windowFor(t).allowed, false);
    assert.deepEqual((await simulate(t)).calls, []);
  }
});

test('missing edition is prepared once; only pending devices are requested at 07:30', async () => {
  let sent = false;
  const run = await simulate(at('04:30'), (name, t) => {
    if (name === 'status') return { stories: 0, productionReady: false, generationJob: { state: 'IDLE' } };
    if (name === 'dispatch') sent = true;
    return sent ? done : { ...pending, newsReady: t >= at('06:13') };
  });
  assert.equal(run.status, 'PROVIDER_ACCEPTED');
  assert.deepEqual(run.writes.map(c => c.name), ['generate', 'dispatch']);
  assert.ok(run.writes[0].time >= at('06:02'));
  assert.equal(run.writes[1].time, at('07:30'));
});

test('lost response after provider acceptance is reconciled, never repeated', async () => {
  for (const [time, expected] of [['07:30','dispatch'], ['08:00','catch-up'], ['13:29','catch-up']]) {
    let accepted = false;
    const run = await simulate(at(time), name => {
      if (name === 'delivery-status') return accepted ? done : pending;
      accepted = true;
      throw new Error('response lost');
    });
    assert.equal(run.status, 'PROVIDER_ACCEPTED');
    assert.deepEqual(run.writes.map(c => c.name), [expected]);
  }
});

test('no duplicate or early push, and slow reads cannot cross the cutoff', async () => {
  assert.deepEqual((await simulate(at('07:29'), () => done)).writes, []);
  const crossing = await simulate(at('13:29:58'), (_, t, advance) => { advance(3000); return pending; });
  assert.deepEqual(crossing.writes, []);
  assert.equal(crossing.status, 'UNDELIVERED_REMAIN');
  for (const bad of [{ date: '2026-12-13' }, { pending: 0 }, { failed: null }]) {
    const run = await simulate(at('07:45'), () => ({ ...pending, ...bad }));
    assert.deepEqual(run.writes, []);
    assert.equal(run.status, 'STATUS_UNAVAILABLE');
  }
});

test('no forced retry on hold or a job in progress; no push of a delay notice', async () => {
  for (const state of [{ date: pending.date, stories: 2, productionReady: false, generationJob: {state:'IDLE'} },
    { stories: 0, productionReady: false, generationJob: {state:'RUNNING'} }]) {
    const run = await simulate(at('07:30'), name => name === 'status' ? state : { ...pending, newsReady: false });
    assert.equal(run.status, 'NEWS_NOT_READY');
    assert.deepEqual(run.writes, []);
  }
});

test('manual delivery status has a separate read-only branch', () => {
  const body = step('Wake service and run morning operation');
  const start = body.indexOf('elif [[ "$OPERATION" == "delivery-status"');
  assert.ok(start >= 0);
  const diagnostic = body.slice(start, body.indexOf('elif [[ "$OPERATION" == "status"', start));
  assert.match(diagnostic, /briefings\/delivery-status/);
  assert.doesNotMatch(diagnostic, /-X POST|regenerate|dispatch-all/);
});

test('after the recovery window, only a valid persisted same-day result can confirm provider acceptance', () => {
  const body = step('Dispatch after recovered generation');
  const guard = body.slice(body.indexOf('if [[ "$time"'), body.indexOf('endpoint="dispatch"'));
  assert.doesNotMatch(guard, /-X POST|briefings\/catch-up|briefings\/dispatch/);
  assert.match(guard, /briefings\/delivery-status/);
  assert.match(guard, /\[\[ "\$verdict" == "PROVIDER_ACCEPTED" \|\| "\$verdict" == "NO_TARGETS" \]\]/);
  const code = guard.match(/node <<'NODE'\n([\s\S]*?)\n\s+NODE\n/)[1];
  const ok = {date: '2026-12-01', newsReady: true, targetDevices: 3, providerAccepted: 3, failed: 0, pending: 0};
  for (const [overrides, expected] of [
    [{}, 'PROVIDER_ACCEPTED'], [{targetDevices: 0, providerAccepted: 0}, 'NO_TARGETS'],
    [{providerAccepted: 1, pending: 1, failed: 1}, 'UNDELIVERED_REMAIN'],
    [{newsReady: false}, 'NEWS_NOT_READY'], [{date: '2026-11-30'}, 'STATUS_UNAVAILABLE'],
    [{failed: null}, 'STATUS_UNAVAILABLE'], [{providerAccepted: 0}, 'STATUS_UNAVAILABLE'],
    [null, 'STATUS_UNAVAILABLE'],
  ]) {
    const result = spawnSync(process.execPath, ['-e', code], {encoding: 'utf8', env: {
      ...process.env, SNAPSHOT: overrides ? JSON.stringify({...ok, ...overrides}) : '', EXPECTED_DATE: ok.date,
    }});
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), expected);
  }
});
