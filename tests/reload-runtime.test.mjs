import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const lines = readFileSync(new URL('../index.html', import.meta.url), 'utf8').split(/\r?\n/);
const KEY = 'cp_reload_playback_v1';
const now = 1790195200000;
const track = id => `spotify:track:${id}`;
const plain = value => JSON.parse(JSON.stringify(value));

function extractFunction(name) {
  const start = lines.findIndex(line => new RegExp(`^\\s*(?:async\\s+)?function\\s+${name}\\s*\\(`).test(line));
  assert.notEqual(start, -1, `missing ${name}`);
  for (let end = start; end < lines.length; end += 1) {
    const candidate = lines.slice(start, end + 1).join('\n');
    try { new vm.Script(candidate); return candidate; } catch {}
  }
  throw new Error(`could not extract ${name}`);
}

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key)
  };
}

function runtime(overrides = {}) {
  const events = [], calls = [], messages = [];
  const state = {
    preferredTarget: { kind: 'here' }, currentTrackUri: track('A'), localProgress: 42123,
    sdkReloadOffer: null, reloadPlayback: null, queueRecoveryPlan: null,
    playerCommandSequence: 3, playbackCommandEpoch: 4,
    ...overrides.state
  };
  const forbidden = name => () => { throw new Error(`unexpected ${name}`); };
  const context = vm.createContext({
    Promise, Date: { now: () => now }, console,
    sessionStorage: storage(), localStorage: storage(), navigator: { onLine: true },
    window: { location: { reload: () => calls.push('reload') } },
    isAppVisible: () => true,
    cancelForegroundResumeForGesture: () => calls.push('cancel'),
    activeQueueRecoveryPlan: () => state.queueRecoveryPlan,
    knownRemainingQueue: () => [],
    setConnectionHealth() {},
    noteDiagnostic: (...args) => events.push(args),
    toast: (...args) => messages.push(args),
    initWebPlayer: forbidden('SDK creation'), rebuildWebPlayerForGesture: forbidden('SDK rebuild'),
    activateSdkAudio: forbidden('SDK activation'), api: forbidden('playback API'),
    playerCommand: forbidden('playback command'),
    ...overrides, state
  });
  function load(names) { vm.runInContext(names.map(extractFunction).join('\n'), context); }
  load(['cleanReloadPlaybackBody', 'readReloadPlayback', 'clearReloadPlayback', 'offerPlayerReload', 'reloadPlayerFromGesture']);
  return { context, state, events, calls, messages, load };
}

function saved(body = { uris: [track('A')] }, createdAt = now) {
  return JSON.stringify({ version: 1, createdAt, body });
}

test('reload snapshot keeps playback order, repeated songs and position, while stripping private metadata', () => {
  const { context } = runtime();
  const body = {
    uris: [track('A'), track('B'), track('A'), 'spotify:episode:C'], position_ms: 42123,
    access_token: 'SECRET', refresh_token: 'REFRESH', device_id: 'DEVICE',
    title: 'PRIVATE', artwork: 'https://private.test/image', unknown: { secret: true }
  };
  const result = context.cleanReloadPlaybackBody(body);
  assert.deepEqual(plain(result), { uris: body.uris, position_ms: 42123 });
  body.uris.push(track('D'));
  assert.equal(result.uris.length, 4, 'the snapshot must not alias a mutable request');
  assert.doesNotMatch(JSON.stringify(result), /SECRET|REFRESH|DEVICE|PRIVATE|private|secret/);
});

test('reload snapshot retains valid context offsets and zero position', () => {
  const { context } = runtime();
  for (const type of ['album', 'playlist', 'artist']) {
    for (const offset of [{ uri: track('A'), device_id: 'PRIVATE' }, { position: 0 }, { position: 100000 }]) {
      const result = context.cleanReloadPlaybackBody({ context_uri: `spotify:${type}:ABC`, offset, position_ms: 0 });
      assert.deepEqual(plain(result), {
        context_uri: `spotify:${type}:ABC`, offset: offset.uri ? { uri: offset.uri } : offset, position_ms: 0
      });
    }
  }
});

test('reload snapshot rejects malformed, ambiguous, oversized or non-Spotify playback data', () => {
  const { context } = runtime();
  const invalid = [null, [], {}, 'body', { uris: [] }, { uris: Array(101).fill(track('A')) },
    { uris: [null] }, { uris: [track('A'), 5] }, { uris: ['https://open.spotify.com/track/A'] },
    { uris: ['spotify:album:A'] }, { uris: [track('A') + '\n'] }, { uris: [track('A'.repeat(221))] },
    { uris: [track('A')], context_uri: 'spotify:album:B' },
    { context_uri: 'spotify:show:A' }, { context_uri: 'spotify:playlist:A\n' },
    ...[null, [], {}, { position: -1 }, { position: 0.5 }, { position: 100001 }, { uri: 'https://private.test' }]
      .map(offset => ({ uris: [track('A')], offset })),
    ...[-1, 1.5, '42', NaN, Infinity, 86400001].map(position_ms => ({ uris: [track('A')], position_ms }))];
  for (const value of invalid) {
    assert.equal(context.cleanReloadPlaybackBody(value), null, JSON.stringify(value));
  }
  assert.equal(context.cleanReloadPlaybackBody({ uris: Array(100).fill(track('A')), position_ms: 86400000 }).uris.length, 100);
});

test('reload storage is consumed once, accepts the ten-minute boundary and never starts playback', () => {
  const body = { uris: [track('A'), track('B'), track('A')], position_ms: 12 };
  const { context, calls } = runtime({ sessionStorage: storage({ [KEY]: saved(body, now - 600000) }) });
  assert.deepEqual(plain(context.readReloadPlayback()), body);
  assert.equal(context.sessionStorage.getItem(KEY), null);
  assert.equal(context.readReloadPlayback(), null);
  assert.deepEqual(calls, []);
});

test('reload storage rejects expired, future, corrupt and oversized snapshots and removes them', () => {
  const invalid = [saved(undefined, now - 600001), saved(undefined, now + 1), '{', 'null', '[]', '{}',
    JSON.stringify({ version: 2, createdAt: now, body: { uris: [track('A')] } }),
    JSON.stringify({ version: 1, createdAt: String(now), body: { uris: [track('A')] } }),
    saved({ uris: ['https://private.test'] }), ' '.repeat(30001)];
  for (const value of invalid) {
    const { context } = runtime({ sessionStorage: storage({ [KEY]: value }) });
    assert.equal(context.readReloadPlayback(), null, value.slice(0, 100));
    assert.equal(context.sessionStorage.getItem(KEY), null);
  }
  const { context } = runtime({ sessionStorage: { getItem() { throw new Error('blocked'); } } });
  assert.equal(context.readReloadPlayback(), null);
});

test('reload offer preserves the failed request instead of stale player metadata', () => {
  const { context, state, events } = runtime({ state: { currentTrackUri: track('OLD') } });
  const body = { context_uri: 'spotify:playlist:NEW', offset: { uri: track('NEW') }, position_ms: 1234 };
  assert.equal(context.offerPlayerReload(body), true);
  assert.deepEqual(plain(state.sdkReloadOffer), body);
  assert.equal(events[0][1], 'player_reload_offered');
  assert.doesNotMatch(JSON.stringify(events), /spotify:|OLD|NEW/);
  assert.equal(context.offerPlayerReload({ uris: ['invalid'] }), false);
});

test('bodyless reload offer saves a lone playing track and its current position', () => {
  const { context, state } = runtime({ state: { localProgress: 42123.9 } });
  assert.equal(context.offerPlayerReload(), true);
  assert.deepEqual(plain(state.sdkReloadOffer), { uris: [track('A')], position_ms: 42123 });
});

test('bodyless reload offer preserves staged queue repeats and uses the staged position', () => {
  const { context, state } = runtime({ state: {
    currentTrackUri: track('STALE'), localProgress: 999,
    queueRecoveryPlan: { currentUri: track('A'), uris: [track('B'), track('A')], positionMs: 23456 }
  } });
  assert.equal(context.offerPlayerReload(null), true);
  assert.deepEqual(plain(state.sdkReloadOffer), { uris: [track('A'), track('B'), track('A')], position_ms: 23456 });
});

test('bodyless reload offer removes only the unproven leading ledger copy', () => {
  const { context, state } = runtime({ knownRemainingQueue: () => [track('A'), track('B'), track('A')] });
  assert.equal(context.offerPlayerReload(), true);
  assert.deepEqual(plain(state.sdkReloadOffer.uris), [track('A'), track('B'), track('A')]);
});

test('reload gesture persists the exact snapshot, cancels stale work and reloads without creating or playing an SDK', () => {
  const body = { uris: [track('A'), track('B'), track('A')], position_ms: 5678 };
  const { context, state, calls, events } = runtime({ state: { sdkReloadOffer: body, pendingPlaybackIntent: { label: 'old' } } });
  assert.equal(context.reloadPlayerFromGesture(), true);
  assert.deepEqual(JSON.parse(context.sessionStorage.getItem(KEY)), { version: 1, createdAt: now, body });
  assert.deepEqual(calls, ['cancel', 'reload']);
  assert.equal(state.pendingPlaybackIntent, null);
  assert.equal(state.playerCommandSequence, 4);
  assert.equal(state.playbackCommandEpoch, 5);
  assert.equal(events[0][1], 'player_reload');
});

test('reload gesture refuses hidden, offline, remote, absent and malformed selections', () => {
  const body = { uris: [track('A')] };
  for (const overrides of [
    { isAppVisible: () => false }, { navigator: { onLine: false } },
    { state: { sdkReloadOffer: body, preferredTarget: { kind: 'remote' } } },
    { state: { sdkReloadOffer: null } }, { state: { sdkReloadOffer: { uris: [] } } }
  ]) {
    const { context, calls } = runtime({ state: { sdkReloadOffer: body }, ...overrides });
    assert.equal(context.reloadPlayerFromGesture(), false);
    assert.deepEqual(calls, []);
    assert.equal(context.sessionStorage.getItem(KEY), null);
  }
});

test('reload gesture requires verified sessionStorage persistence before navigation or cancellation', () => {
  for (const sessionStorage of [
    { setItem() { throw new Error('quota'); }, getItem() { return null; } },
    { setItem() {}, getItem() { return null; } },
    { setItem() {}, getItem() { throw new Error('blocked'); } }
  ]) {
    const intent = { label: 'pending' };
    const { context, state, calls, messages } = runtime({ sessionStorage, state: {
      sdkReloadOffer: { uris: [track('A')] }, pendingPlaybackIntent: intent
    } });
    assert.equal(context.reloadPlayerFromGesture(), false);
    assert.deepEqual(calls, []);
    assert.equal(state.pendingPlaybackIntent, intent);
    assert.equal(state.playerCommandSequence, 3);
    assert.equal(messages.length, 1);
  }
});

function playbackRuntime(body) {
  const writes = [], ledgers = [];
  const result = runtime({
    state: { reloadPlayback: body, webPlayer: {}, cleanplayDeviceId: 'local', sdkGeneration: 2,
      sdkReady: true, sdkActivated: true, isPlaying: true,
      queueRecoveryPlan: { currentUri: track('OLD'), uris: [track('B'), track('A')], positionMs: 99 } },
    window: { Spotify: { Player() {} } }, activateSdkAudio: () => Promise.resolve(true),
    PENDING_PLAYBACK_TTL_MS: 120000, _queueSnapshot: [],
    writeQueueLedger: uris => ledgers.push([...uris]),
    readQueueLedger: () => [track('A'), track('B'), track('A')],
    appendRecoveryQueue: () => { throw new Error('reload must not append an already-saved queue'); },
    playerCommand: async (label, factory) => { writes.push({ label, ...plain(factory()) }); return true; },
    withPlaybackTarget: path => path + '?device_id=local',
    setConnectionHealth() {}, switchView() {}, fetchState() {}, setTimeout() {},
    startPolling() {}, updateControls() {}, lastPlayedBody: () => ({ uris: [track('STALE')] })
  });
  result.load(['cleanQueueUris', 'queueAwarePlaybackBody', 'queuePendingPlaybackIntent', 'runPendingPlaybackIntent',
    'preparePlaybackIntent', 'playBody', 'localPlaybackNeedsStart', 'playbackControlIsPlaying', 'togglePlay']);
  return { ...result, writes, ledgers };
}

test('restoration waits for a Play action and sends the exact saved sequence without reappending the ledger', async () => {
  const body = { uris: [track('A'), track('B'), track('A')], position_ms: 8123 };
  const { context, state, writes, ledgers } = playbackRuntime(body);
  assert.equal(await context.runPendingPlaybackIntent(2), false, 'SDK ready alone must not restore');
  assert.deepEqual(writes, []);
  assert.equal(context.playbackControlIsPlaying(), false, 'stale playing metadata must still show Play');
  await context.togglePlay(true);
  await context.runPendingPlaybackIntent(2);
  assert.deepEqual(writes, [{ label: 'play_reload', path: '/me/player/play?device_id=local', method: 'PUT', body }]);
  assert.deepEqual(ledgers, [body.uris]);
  assert.equal(state.reloadPlayback, null);
  assert.equal(state.queueRecoveryPlan, null);
  assert.equal(state.pendingPlaybackIntent, null);
});

test('a restored context keeps offset and position without appending an old recovery queue', async () => {
  const body = { context_uri: 'spotify:album:NEW', offset: { position: 3 }, position_ms: 9876 };
  const { context, writes, ledgers } = playbackRuntime(body);
  await context.togglePlay(true);
  await context.runPendingPlaybackIntent(2);
  assert.deepEqual(writes[0].body, body);
  assert.equal(writes[0].label, 'play_reload');
  assert.deepEqual(ledgers, [[]]);
});

test('reload restores the current song plus all fifty queued songs, including repeats', async () => {
  const body = { uris: [track('A'), ...Array.from({ length: 50 }, (_, i) => track(i % 2 ? 'A' : `B${i}`))], position_ms: 33 };
  const { context, writes, ledgers } = playbackRuntime(body);
  await context.togglePlay(true);
  await context.runPendingPlaybackIntent(2);
  assert.deepEqual(writes[0].body, body);
  assert.deepEqual(ledgers, [body.uris]);
  assert.equal(writes[0].body.uris.length, 51, 'ordinary queue sanitization must not truncate the reload body');
});

test('main Play retries an offered selection instead of reviving the remembered older song', async () => {
  const body = { uris: [track('NEW'), track('NEXT')], position_ms: 456 };
  const { context, state, writes } = playbackRuntime(null);
  state.sdkReloadOffer = body;
  state.needsPlaybackResume = true;
  await context.togglePlay(true);
  await context.runPendingPlaybackIntent(2);
  assert.deepEqual(writes[0].body, body);
  assert.equal(writes[0].label, 'play_reload');
  assert.equal(state.sdkReloadOffer, null);
});

test('Pause does not restore a saved selection or initialize audio', async () => {
  const { context, writes } = playbackRuntime({ uris: [track('A')] });
  context.activateSdkAudio = () => { throw new Error('Pause activated audio'); };
  await context.togglePlay(false);
  assert.deepEqual(writes, [{ label: 'pause', path: '/me/player/pause?device_id=local', method: 'PUT' }]);
});

test('a newer selection clears both reload snapshots before waiting for SDK readiness', () => {
  const body = { uris: [track('OLD')] };
  const { context, state, load } = runtime({ state: { reloadPlayback: body, sdkReloadOffer: body },
    sessionStorage: storage({ [KEY]: saved(body) }), window: {}, initWebPlayer() {}, setConnectionHealth() {} });
  load(['queuePendingPlaybackIntent', 'preparePlaybackIntent']);
  const run = () => {};
  assert.equal(context.preparePlaybackIntent('play_track', run), true);
  assert.equal(state.reloadPlayback, null);
  assert.equal(state.sdkReloadOffer, null);
  assert.equal(context.sessionStorage.getItem(KEY), null);
  assert.equal(state.pendingPlaybackIntent.run, run);
});

test('superseding transport controls clear stale reload snapshots before queued writes', async () => {
  for (const command of ['pause', 'sleep_pause', 'next', 'previous']) {
    const body = { uris: [track('OLD')] };
    const { context, state, load } = runtime({ state: { reloadPlayback: body, sdkReloadOffer: body },
      sessionStorage: storage({ [KEY]: saved(body) }), executePlayerCommand: async () => true });
    load(['isStartPlaybackCommand', 'commandSupersedesPlayback', 'playerCommand']);
    const work = context.playerCommand(command, () => ({}));
    assert.equal(state.reloadPlayback, null, command);
    assert.equal(state.sdkReloadOffer, null, command);
    assert.equal(context.sessionStorage.getItem(KEY), null, command);
    assert.equal(await work, true);
  }
});

test('skip recovery early returns and previous seek-to-zero also clear stale reload snapshots', async () => {
  for (const action of ['nextTrack', 'prevTrack', 'prevSeek']) {
    const body = { uris: [track('OLD')] };
    const sought = [];
    const { context, state, load } = runtime({ state: {
      reloadPlayback: body, sdkReloadOffer: body, needsSdkRecovery: action !== 'prevSeek'
    }, sessionStorage: storage({ [KEY]: saved(body) }), setConnectionHealth() {},
    seekTo: async position => { sought.push(position); return true; } });
    load(['localRecoveryControlPlan', 'nextTrack', 'prevTrack']);
    if (action === 'prevSeek') {
      assert.equal(await context.prevTrack(), true);
      assert.deepEqual(sought, [0]);
    } else assert.equal(await context[action](), false);
    assert.equal(state.reloadPlayback, null, action);
    assert.equal(state.sdkReloadOffer, null, action);
    assert.equal(context.sessionStorage.getItem(KEY), null, action);
  }
});

test('choosing a remote device and signing out clear saved reload selections', () => {
  for (const action of ['remote', 'signout']) {
    const body = { uris: [track('OLD')] };
    const { context, state, load } = runtime({ state: { reloadPlayback: body, sdkReloadOffer: body },
      sessionStorage: storage({ [KEY]: saved(body) }), KEYS: { preferredTarget: 'preferred' },
      clearInterval() {}, stopPolling() {}, disconnectWebPlayer() {}, cancelResumeAttempt() {},
      showSetup() {}, setAuthStatus() {} });
    load(['setPreferredTarget', 'clearAuthTokens', 'endAuthorizedSession', 'clearOAuthAttempt', 'signOut']);
    if (action === 'remote') context.setPreferredTarget('remote', 'speaker');
    else context.signOut();
    assert.equal(state.reloadPlayback, null, action);
    assert.equal(state.sdkReloadOffer, null, action);
    assert.equal(context.sessionStorage.getItem(KEY), null, action);
  }
});

test('reload and restored Play guidance survives generic health updates, then clears to a neutral status', () => {
  const elements = new Map();
  const document = { getElementById(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, { textContent: '', classList: {
        toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
        contains: name => classes.has(name)
      } });
    }
    return elements.get(id);
  } };
  const element = id => document.getElementById(id);
  const body = { uris: [track('SELECTED'), track('QUEUED')], position_ms: 1200 };
  const { context, state, load } = runtime({ document });
  load(['setConnectionHealth']);
  assert.equal(context.offerPlayerReload(body), true);

  // These represent read-only metadata refresh and the SDK ready callback.
  for (const update of [
    ['online', 'Spotify connected', 'Account and playback state refreshed.'],
    ['online', 'Ready', 'Spotify account connected. In-browser player is ready.']
  ]) {
    context.setConnectionHealth(...update);
    assert.equal(element('connection-retry').textContent, 'Reload player');
    assert.equal(element('health-summary').textContent, 'Reload player');
    assert.match(element('connection-banner-text').textContent, /Reload, then tap Play/);
    assert.equal(element('connection-banner').classList.contains('show'), true);
    assert.equal(element('status-dot').classList.contains('live'), false);
  }

  context.clearReloadPlayback();
  assert.equal(element('connection-retry').textContent, 'Retry');
  assert.equal(element('connection-status').textContent, 'Choose playback');
  assert.equal(element('connection-banner').classList.contains('show'), false);
  assert.equal(element('status-dot').classList.contains('live'), false);

  context.sessionStorage.setItem(KEY, saved(body));
  state.reloadPlayback = context.readReloadPlayback();
  context.setConnectionHealth('online', 'Spotify connected', 'Playback state refreshed.');
  assert.equal(element('connection-retry').textContent, 'Play');
  assert.equal(element('health-summary').textContent, 'Selection saved');
  assert.match(element('connection-banner-text').textContent, /Tap Play to resume/);
  assert.equal(element('connection-banner').classList.contains('show'), true);
  assert.equal(element('health-dot').classList.contains('live'), false);

  context.clearReloadPlayback();
  assert.equal(element('connection-retry').textContent, 'Retry');
  assert.equal(element('health-summary').textContent, 'Choose playback');
  assert.equal(element('connection-banner').classList.contains('show'), false);
  assert.equal(element('health-dot').classList.contains('live'), false);
});
