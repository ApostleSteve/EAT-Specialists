import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { chromium } from 'playwright';

async function freePort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function until(probe, message, timeout = 15000) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const result = await probe();
      if (result) return result;
    } catch (error) {
      lastError = error;
    }
    await sleep(200);
  }
  throw new Error(message, { cause: lastError });
}

test('Chromium switches scenes, downloads a recording, and broadcasts to a separate viewer', { timeout: 120000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'eat-studio-e2e-'));
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  const operatorKey = 'ci-browser-only-5297';
  const relay = spawn(process.execPath, ['server/index.mjs'], {
    env: { ...process.env, STUDIO_HOST: '127.0.0.1', STUDIO_PORT: String(port), STUDIO_TMP: dir, STUDIO_KEY: operatorKey },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const relayExit = once(relay, 'exit');
  let logs = '';
  relay.stderr.on('data', (data) => { logs = (logs + data).slice(-3000); });
  let browser;
  t.after(async () => {
    await browser?.close();
    if (relay.exitCode === null && relay.signalCode === null) relay.kill();
    await relayExit.catch(() => {});
    await rm(dir, { recursive: true, force: true });
  });
  await until(async () => (await fetch(origin + '/api/health')).ok, 'Relay did not become healthy');
  browser = await chromium.launch({
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });
  const setup = await browser.newContext({ viewport: { width: 1500, height: 920 }, acceptDownloads: true });
  const studio = await setup.newPage();
  const errors = [];
  studio.on('pageerror', (error) => errors.push(error.message));
  const spectator = await browser.newContext();
  const watch = await spectator.newPage();

  try {
    await studio.goto(origin + '/');
    await studio.locator('#connection[data-state="ready"]').waitFor();
    const scenes = studio.locator('#scenes button[data-scene-id]');
    assert.ok(await scenes.count() >= 2, 'Studio should have a preview scene and a program scene');
    const prior = await studio.locator('#program-name').textContent();
    let alternate;
    for (const button of await scenes.all()) {
      const name = (await button.textContent()).trim();
      if (!name.includes(prior.trim())) {
        alternate = button;
        break;
      }
    }
    assert.ok(alternate, 'A second scene should be selectable');
    await alternate.click();
    const selection = (await studio.locator('#preview-name').textContent()).trim();
    assert.notEqual(selection, prior.trim());
    await studio.locator('#cut').click();
    await until(async () => (await studio.locator('#program-name').textContent()).trim() === selection, 'Cut did not change Program');

    await studio.locator('#record').click();
    await until(async () => /stop/i.test(await studio.locator('#record').textContent()), 'Recorder did not start');
    await sleep(1500);
    const downloadEvent = studio.waitForEvent('download');
    await studio.locator('#record').click();
    const download = await downloadEvent;
    assert.equal(await download.failure(), null);
    assert.match(download.suggestedFilename(), /\.webm$/i);
    assert.ok((await stat(await download.path())).size > 1000);

    await studio.locator('#replay-buffer').click();
    await until(() => studio.locator('#save-replay').isEnabled(), 'Rolling replay did not produce a clip', 15000);
    const replayEvent = studio.waitForEvent('download');
    await studio.locator('#save-replay').click();
    const replay = await replayEvent;
    assert.match(replay.suggestedFilename(), /replay.*\.webm$/i);
    assert.ok((await stat(await replay.path())).size > 1000);
    await studio.locator('#replay-buffer').click();

    await studio.locator('#open-settings').click();
    await studio.locator('#operator-key').fill(operatorKey);
    await studio.locator('#show-title').fill('Remote verification broadcast');
    await studio.getByRole('button', { name: 'Save settings' }).click();
    await studio.locator('#broadcast').click();
    const status = await until(async () => {
      const resp = await fetch(origin + '/api/live');
      const result = await resp.json();
      if (result.state === 'error') throw new Error(result.error || 'Relay failed');
      return result.state === 'live' && result;
    }, 'Real browser media never reached HLS', 45000);
    assert.equal(status.mode, 'browser');
    assert.equal(status.title, 'Remote verification broadcast');
    assert.equal(status.playlist, '/hls/index.m3u8');
    await watch.goto(origin + '/watch.html');
    await watch.waitForFunction(() => {
      const video = document.getElementById('player');
      return video.readyState >= 2 && video.videoWidth > 0 && video.currentTime > 0;
    }, undefined, { timeout: 30000 });
    const playlist = await fetch(origin + status.playlist);
    assert.match(await playlist.text(), /#EXTINF/);
    await studio.locator('#broadcast').click();
    await until(async () => (await (await fetch(origin + '/api/live')).json()).state === 'offline', 'Broadcast did not stop cleanly');
    assert.deepEqual(errors, []);
  } catch (error) {
    t.diagnostic(logs);
    t.diagnostic('Studio page errors: ' + JSON.stringify(errors));
    throw error;
  }
});
