import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { createStudioServer } from '../server/index.mjs';

const run = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
const key = 'integration-control-key';
const auth = { authorization: 'Bearer ' + key };
const seed = [
  '-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
  '-i', 'testsrc2=size=160x96:rate=15', '-t', '6',
];

async function studio(t, options = {}) {
  const instance = await createStudioServer({ key, ffmpeg, rtmpPort: '', encoderInput: '', destinations: '', ...options });
  instance.server.listen(0, '127.0.0.1');
  await once(instance.server, 'listening');
  t.after(() => instance.close());
  const port = instance.server.address().port;
  return (path, init = {}) => fetch('http://127.0.0.1:' + port + path, init);
}

async function control(request, path, method = 'POST', title = '') {
  const payload = method === 'POST'
    ? { body: JSON.stringify({ title }), headers: { ...auth, 'content-type': 'application/json' } }
    : { headers: auth };
  return request(path, { method, ...payload });
}

async function waitFor(probe, predicate, milliseconds = 15000) {
  const end = Date.now() + milliseconds;
  let value;
  while (Date.now() < end) {
    value = await probe();
    if (predicate(value)) return value;
    await delay(125);
  }
  assert.fail('Timed out. Last result: ' + JSON.stringify(value));
}

async function unusedPort() {
  const reserve = createServer();
  reserve.listen(0, '127.0.0.1');
  await once(reserve, 'listening');
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));
  return port;
}

async function checkPlaylist(request) {
  const result = await request('/hls/index.m3u8');
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('content-type'), 'application/vnd.apple.mpegurl');
  const playlist = await result.text();
  assert.match(playlist, /^#EXTM3U/m);
  assert.match(playlist, /#EXTINF:/);
  const segment = playlist.split(/\r?\n/).find((line) => /^segment-\d+\.ts$/.test(line));
  assert.ok(segment);
  const head = await request('/hls/' + segment, { method: 'HEAD' });
  assert.equal(head.headers.get('content-type'), 'video/mp2t');
  assert.ok(Number(head.headers.get('content-length')) > 188);
  const bytes = new Uint8Array(await (await request('/hls/' + segment)).arrayBuffer());
  assert.equal(bytes[0], 0x47);
}

test('ready service enforces control authorization and serves only approved routes', async (t) => {
  await assert.rejects(createStudioServer({ host: '0.0.0.0', key: '' }), /STUDIO_KEY/);
  const request = await studio(t);
  const health = await (await request('/api/health')).json();
  assert.equal(health.ffmpeg, true);
  assert.equal(health.keyRequired, true);
  assert.equal(health.encoderAvailable, false);
  assert.equal((await request('/api/session', { method: 'POST' })).status, 401);
  assert.equal((await request('/api/session', {
    method: 'POST', headers: { ...auth, origin: 'https://unrelated.invalid' },
  })).status, 403);
  assert.equal((await control(request, '/api/encoder')).status, 503);
  assert.equal((await request('/hls/index.m3u8')).status, 404);
  assert.equal((await request('/server/index.mjs')).status, 404);
  assert.equal((await request('/vendor/../server/index.mjs')).status, 404);
});

test('ordered browser WebM upload produces a live HLS playlist and transport stream', { timeout: 30000 }, async (t) => {
  const request = await studio(t, { onDiagnostic: (message) => t.diagnostic(message) });
  const created = await control(request, '/api/session', 'POST', 'Verified browser program');
  assert.equal(created.status, 201);
  const { id } = await created.json();
  assert.equal((await control(request, '/api/session')).status, 409);
  const { stdout } = await run(ffmpeg, [
    ...seed, '-c:v', 'libvpx', '-threads', '2', '-f', 'webm', 'pipe:1',
  ], { encoding: 'buffer', timeout: 10000 });
  const cut = Math.floor(stdout.length / 2);
  const upload = (sequence, bytes) => request('/api/session/' + id + '/chunks/' + sequence, {
    method: 'PUT', headers: { ...auth, 'content-type': 'video/webm' }, body: bytes,
  });
  const wrong = await upload(1, stdout.subarray(cut));
  assert.equal(wrong.status, 409);
  assert.equal((await wrong.json()).nextSequence, 0);
  const first = await upload(0, stdout.subarray(0, cut));
  assert.equal(first.status, 200);
  assert.equal((await first.json()).nextSequence, 1);
  const duplicate = await upload(0, stdout.subarray(0, cut));
  assert.equal((await duplicate.json()).nextSequence, 1);
  assert.equal((await upload(1, stdout.subarray(cut))).status, 200);
  const status = () => request('/api/live').then((res) => res.json());
  const live = await waitFor(status, (value) => value.state === 'live');
  assert.equal(live.title, 'Verified browser program');
  assert.equal(live.mode, 'browser');
  assert.equal(live.playlist, '/hls/index.m3u8');
  await checkPlaylist(request);
  assert.equal((await control(request, '/api/session/' + id, 'DELETE')).status, 200);
  await waitFor(status, (value) => value.state === 'offline');
});

test('an OBS-compatible RTMP publisher feeds HLS on loopback', { timeout: 30000 }, async (t) => {
  const rtmpPort = await unusedPort();
  const request = await studio(t, { rtmpPort });
  const started = await control(request, '/api/encoder', 'POST', 'Verified encoder program');
  assert.equal(started.status, 201);
  const settings = await started.json();
  assert.equal(settings.server, 'rtmp://127.0.0.1:' + rtmpPort + '/live/program');
  await delay(750);
  const publication = run(ffmpeg, [
    '-re', ...seed, '-c:v', 'libx264', '-threads', '2', '-preset', 'ultrafast',
    '-tune', 'zerolatency', '-f', 'flv', settings.server,
  ], { timeout: 15000 }).then(() => null, (error) => error);
  const status = () => request('/api/live').then((res) => res.json());
  try {
    const live = await waitFor(status, (value) => value.state === 'live' || value.state === 'error');
    if (live.state === 'error') throw new Error((await publication)?.message || live.error);
    assert.equal(live.mode, 'encoder');
    assert.equal(live.title, 'Verified encoder program');
    assert.equal(JSON.stringify(live).includes(settings.server), false);
    await checkPlaylist(request);
  } finally {
    const error = await publication;
    assert.equal(error, null, error?.message);
  }
});

test('one configured outbound RTMP destination receives the browser program', { timeout: 35000 }, async (t) => {
  await assert.rejects(createStudioServer({ key, destinations: '["https://example.invalid"]' }), /RTMP/);
  const remote = 'rtmp://127.0.0.1:' + await unusedPort() + '/live/test-key';
  const request = await studio(t, {
    destinations: JSON.stringify([remote]),
    onDiagnostic: (message) => t.diagnostic(message),
  });
  const health = await (await request('/api/health')).json();
  assert.equal(health.destinationsConfigured, 1);
  assert.equal(JSON.stringify(health).includes(remote), false);
  const payload = await control(request, '/api/session', 'POST', 'Outbound program');
  assert.equal(payload.status, 201);
  const { id } = await payload.json();
  const { stdout } = await run(ffmpeg, [
    ...seed, '-c:v', 'libvpx', '-threads', '2', '-f', 'webm', 'pipe:1',
  ], { encoding: 'buffer', timeout: 10000 });
  const reception = run(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-listen', '1', '-timeout', '14', '-i', remote,
    '-map', '0:v:0', '-c', 'copy', '-t', '2', '-f', 'mpegts', 'pipe:1',
  ], { encoding: 'buffer', timeout: 20000 })
    .then((result) => result, (error) => ({ error, stdout: error.stdout }));
  await delay(750);
  const upload = await request('/api/session/' + id + '/chunks/0', {
    method: 'PUT', headers: { ...auth, 'content-type': 'video/webm' }, body: stdout,
  });
  assert.equal(upload.status, 200);
  await waitFor(() => request('/api/live').then((res) => res.json()), (value) => value.state === 'live');
  assert.equal((await control(request, '/api/session/' + id, 'DELETE')).status, 200);
  const received = await reception;
  assert.ok(received.stdout?.length > 188, received.error?.message || 'No outbound video bytes');
  assert.equal(received.stdout[0], 0x47);
});
