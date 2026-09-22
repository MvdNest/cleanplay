import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeDiagnostics } from '../tools/analyze-diagnostics.mjs';

test('diagnostic analyzer identifies silent playback and route registration failures', () => {
  const now = Date.now();
  const report = analyzeDiagnostics({
    version: 2,
    events: [
      { ts: now, session: 'aaaaaaaaaaaa', event: 'resume_start', outcome: 'retry', command: 'none' },
      { ts: now + 1, session: 'aaaaaaaaaaaa', event: 'sdk_transfer', reason: 'device_missing', outcome: 'degraded', command: 'none' },
      { ts: now + 2, session: 'aaaaaaaaaaaa', event: 'command_failed', reason: 'autoplay', audible: 'no', outcome: 'degraded', command: 'play_track' }
    ]
  });
  assert.equal(report.schemaVersion, 2);
  assert.equal(report.eventCount, 3);
  assert.equal(report.sessionCount, 1);
  assert.ok(report.findings.some(finding => finding.code === 'silent_sdk'));
  assert.ok(report.findings.some(finding => finding.code === 'route_registration'));
  assert.equal(report.commands.play_track, 1);
});

test('diagnostic analyzer handles an empty export safely', () => {
  const report = analyzeDiagnostics({ version: 2, events: [] });
  assert.equal(report.eventCount, 0);
  assert.equal(report.findings[0].code, 'empty');
});

test('diagnostic analyzer catches a false audible result followed by playback error', () => {
  const now = Date.now();
  const report = analyzeDiagnostics({
    version: 2,
    events: [
      { ts: now, session: 'bbbbbbbbbbbb', event: 'sdk_resume', audible: 'yes', outcome: 'ok' },
      { ts: now + 5, session: 'bbbbbbbbbbbb', event: 'command_ok', command: 'play_track', audible: 'yes', outcome: 'ok' },
      { ts: now + 49, session: 'bbbbbbbbbbbb', event: 'sdk_playback_error', reason: 'unknown', outcome: 'failed' }
    ]
  });
  assert.ok(report.findings.some(finding => finding.code === 'false_audible'));
});

test('diagnostic analyzer does not call proven progress a false audible result', () => {
  const now = Date.now();
  const report = analyzeDiagnostics({
    version: 2,
    events: [
      { ts: now, session: 'dddddddddddd', event: 'sdk_resume', audible: 'yes', progress: 'advanced', outcome: 'ok' },
      { ts: now + 5, session: 'dddddddddddd', event: 'command_ok', command: 'play_track', audible: 'yes', outcome: 'ok' },
      { ts: now + 49, session: 'dddddddddddd', event: 'sdk_playback_error', reason: 'unknown', outcome: 'failed' }
    ]
  });
  assert.equal(report.findings.some(finding => finding.code === 'false_audible'), false);
});

test('progress proof for one command cannot mask a later false audible command', () => {
  const now = Date.now();
  const report = analyzeDiagnostics({
    version: 2,
    events: [
      { ts: now, session: 'eeeeeeeeeeee', event: 'sdk_resume', audible: 'yes', progress: 'advanced', outcome: 'ok' },
      { ts: now + 5, session: 'eeeeeeeeeeee', event: 'command_ok', command: 'play_track', audible: 'yes', outcome: 'ok' },
      { ts: now + 20, session: 'eeeeeeeeeeee', event: 'command_ok', command: 'play_track', audible: 'yes', outcome: 'ok' },
      { ts: now + 49, session: 'eeeeeeeeeeee', event: 'sdk_playback_error', reason: 'unknown', outcome: 'failed' }
    ]
  });
  assert.ok(report.findings.some(finding => finding.code === 'false_audible'));
});

test('a resume interrupted by another hide is not reported as a wake failure', () => {
  const now = Date.now();
  const report = analyzeDiagnostics({
    version: 2,
    events: [
      { ts: now, session: 'cccccccccccc', event: 'resume_start', visibility: 'visible', outcome: 'retry' },
      { ts: now + 10, session: 'cccccccccccc', event: 'hidden', visibility: 'hidden', outcome: 'degraded' }
    ]
  });
  assert.equal(report.findings.some(finding => finding.code === 'wake_recovery'), false);
});

function scopedEvent(event, extra = {}) {
  return { ts: 1000, session: 'synthetic-session', sdkGeneration: 2, resumeGeneration: 3, routeEpoch: 1, visibility: 'visible', event, ...extra };
}

function analyzeSequence(events) {
  return analyzeDiagnostics({ version: 2, events: events.map((event, index) => ({ ...event, ts: 1000 + index })) });
}

test('session_refreshed completes metadata recovery without claiming audible playback', () => {
  const report = analyzeSequence([
    scopedEvent('resume_start', { outcome: 'retry' }),
    scopedEvent('resume_degraded', { category: 'recovery', outcome: 'degraded' }),
    scopedEvent('session_refreshed', { outcome: 'ok', playbackReadiness: 'needs_gesture' }),
    scopedEvent('resume_start', { resumeGeneration: 4, outcome: 'retry' })
  ]);
  assert.equal(report.findings.some(finding => finding.code === 'wake_recovery'), false);
  assert.deepEqual(report.playbackReadiness, { needs_gesture: 1 });
  assert.equal(report.events.command_ok, undefined);
});

test('legacy resume_ok still completes a matching state refresh', () => {
  const report = analyzeSequence([
    scopedEvent('resume_start'),
    scopedEvent('resume_ok', { outcome: 'ok' }),
    scopedEvent('resume_start', { resumeGeneration: 4 })
  ]);
  assert.equal(report.findings.some(finding => finding.code === 'wake_recovery'), false);
});

test('a snapshot ending during recovery is not reported as a completed failure', () => {
  const report = analyzeSequence([
    scopedEvent('resume_start'),
    scopedEvent('resume_degraded', { category: 'recovery', outcome: 'degraded' })
  ]);
  assert.equal(report.findings.some(finding => finding.code === 'wake_recovery'), false);
});

test('another session or stale resume generation cannot complete a foreground refresh', () => {
  for (const extra of [{ session: 'another-session' }, { resumeGeneration: 2 }]) {
    const report = analyzeSequence([
      scopedEvent('resume_start'),
      scopedEvent('session_refreshed', { ...extra, outcome: 'ok' }),
      scopedEvent('resume_start', { resumeGeneration: 4 })
    ]);
    const finding = report.findings.find(finding => finding.code === 'wake_recovery');
    assert.ok(finding);
    assert.match(finding.summary, /^1 foreground state-refresh attempt/);
  }
});

test('an explicit foreground state-refresh failure is reported', () => {
  const report = analyzeSequence([
    scopedEvent('resume_start'),
    scopedEvent('resume_degraded', { category: 'lifecycle', outcome: 'degraded' })
  ]);
  assert.ok(report.findings.some(finding => finding.code === 'wake_recovery'));
});

function transferRetry(attempt, extra = {}) {
  return scopedEvent('sdk_transfer', { status: 404, reason: 'device_missing', attempt, outcome: 'retry', ...extra });
}

function routeRecovery(events) {
  return analyzeSequence(events).findings.find(finding => finding.code === 'route_registration');
}

test('four transfer rejections followed by hiding are one interrupted window', () => {
  const finding = routeRecovery([
    ...[1, 2, 3, 4].map(attempt => transferRetry(attempt)),
    scopedEvent('hidden', { visibility: 'hidden', resumeGeneration: 4, routeEpoch: 2 })
  ]);
  assert.deepEqual(finding.recovery, { recovered: 0, interrupted: 1, exhausted: 0, unresolved: 0 });
  assert.match(finding.summary, /rejected.*unavailable/);
  assert.doesNotMatch(finding.summary, /never registered|endless|had not registered/);
});

test('only an explicit terminal transfer failure establishes exhausted retries', () => {
  const finding = routeRecovery([
    transferRetry(1), transferRetry(2), transferRetry(3), transferRetry(4),
    transferRetry(5, { outcome: 'degraded' }),
    scopedEvent('hidden', { visibility: 'hidden', resumeGeneration: 4 })
  ]);
  assert.deepEqual(finding.recovery, { recovered: 0, interrupted: 0, exhausted: 1, unresolved: 0 });
  const pending = routeRecovery([transferRetry(1), transferRetry(2), transferRetry(3), transferRetry(4)]);
  assert.deepEqual(pending.recovery, { recovered: 0, interrupted: 0, exhausted: 0, unresolved: 1 });
});

test('matching transfer or targeted start success establishes route recovery', () => {
  for (const success of [
    scopedEvent('sdk_transfer', { outcome: 'ok' }),
    scopedEvent('command_ok', { outcome: 'ok', target: 'here', command: 'play_artist' })
  ]) {
    assert.deepEqual(routeRecovery([transferRetry(1), success]).recovery,
      { recovered: 1, interrupted: 0, exhausted: 0, unresolved: 0 });
  }
});

test('route recovery never borrows success from another session or generation', () => {
  const otherSession = routeRecovery([
    transferRetry(1),
    scopedEvent('sdk_transfer', { session: 'another-session', outcome: 'ok' })
  ]);
  assert.deepEqual(otherSession.recovery, { recovered: 0, interrupted: 0, exhausted: 0, unresolved: 1 });
  for (const extra of [{ sdkGeneration: 4 }, { routeEpoch: 2 }]) {
    const finding = routeRecovery([transferRetry(1), scopedEvent('sdk_transfer', { ...extra, outcome: 'ok' })]);
    assert.deepEqual(finding.recovery, { recovered: 0, interrupted: 1, exhausted: 0, unresolved: 0 });
  }
});

test('a fresh transfer window on the same route cannot resolve an earlier incomplete window', () => {
  const finding = routeRecovery([
    transferRetry(1), transferRetry(2), transferRetry(1),
    scopedEvent('sdk_transfer', { outcome: 'ok' })
  ]);
  assert.deepEqual(finding.recovery, { recovered: 1, interrupted: 0, exhausted: 0, unresolved: 1 });
});

test('a stale route result cannot interrupt a newer transfer window', () => {
  const finding = routeRecovery([
    transferRetry(1),
    scopedEvent('sdk_transfer', { sdkGeneration: 1, resumeGeneration: 2, routeEpoch: 0, outcome: 'ok' }),
    transferRetry(2),
    scopedEvent('sdk_transfer', { outcome: 'ok' })
  ]);
  assert.deepEqual(finding.recovery, { recovered: 1, interrupted: 0, exhausted: 0, unresolved: 0 });
});

test('a newer resume generation can share the same SDK transfer window', () => {
  const finding = routeRecovery([
    transferRetry(1),
    scopedEvent('command_retry', { resumeGeneration: 4, reason: 'gesture', outcome: 'retry' }),
    transferRetry(2, { resumeGeneration: 4 }),
    scopedEvent('sdk_transfer', { resumeGeneration: 4, outcome: 'ok' })
  ]);
  assert.deepEqual(finding.recovery, { recovered: 1, interrupted: 0, exhausted: 0, unresolved: 0 });
});
