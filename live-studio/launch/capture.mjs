import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = 8787;
const origin = 'http://127.0.0.1:' + port;
const output = resolve(process.argv[2] ?? 'launch-output');
const title = 'EAT Live Studio launch demo';

async function waitFor(probe, message, deadlineMs = 30000) {
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    if (await probe()) return;
    await sleep(250);
  }
  throw new Error(message);
}

async function readStatus(path) {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(1000) }).catch(() => null);
  return response?.ok ? response.json().catch(() => null) : null;
}

async function saveRecording(page, context, filename) {
  const video = page.video();
  assert.ok(video, 'Chromium recording is required');
  await context.close();
  await copyFile(await video.path(), join(output, filename));
}

await mkdir(output, { recursive: true });
const relay = spawn(process.execPath, ['server/index.mjs'], {
  env: { ...process.env, STUDIO_HOST: '127.0.0.1', STUDIO_PORT: String(port) },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const exit = once(relay, 'exit');
let browser;

try {
  await waitFor(async () => (await readStatus('/api/health'))?.ffmpeg, 'The demo relay did not start');
  browser = await chromium.launch({
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  });

  const dimensions = { width: 1440, height: 900 };
  const contextOptions = {
    viewport: dimensions,
    recordVideo: { dir: output, size: dimensions },
  };
  const studioContext = await browser.newContext(contextOptions);
  const studio = await studioContext.newPage();
  const errors = [];
  studio.on('pageerror', (error) => errors.push(error.message));
  await studio.goto(origin);
  await studio.locator('#connection[data-state="ready"]').waitFor();
  await sleep(1500);

  await studio.locator('#scenes button[data-scene-id]').filter({ hasText: 'Opening sequence' }).click();
  await waitFor(
    async () => (await studio.locator('#preview-name').textContent()).trim() === 'Opening sequence',
    'Opening sequence did not load in Preview',
  );
  await sleep(1000);
  await studio.locator('#dissolve').click();
  await waitFor(
    async () => (await studio.locator('#program-name').textContent()).trim() === 'Opening sequence',
    'Dissolve did not update Program',
  );
  await sleep(1000);

  await studio.locator('#open-settings').click();
  await studio.locator('#show-title').fill(title);
  await studio.getByRole('button', { name: 'Save settings' }).click();
  await studio.locator('#broadcast').click();
  await waitFor(async () => {
    const state = await readStatus('/api/live');
    if (state?.state === 'error') throw new Error(state.error ?? 'The demo relay reported an error');
    return state?.state === 'live' && state.title === title;
  }, 'The browser Program did not reach HLS', 45000);
  await studio.screenshot({ path: join(output, 'eat-live-studio-preview.jpg'), type: 'jpeg', quality: 88 });

  const viewerContext = await browser.newContext(contextOptions);
  const viewer = await viewerContext.newPage();
  viewer.on('pageerror', (error) => errors.push(error.message));
  await viewer.goto(origin + '/watch.html');
  await viewer.waitForFunction((expected) => {
    const video = document.getElementById('player');
    return document.getElementById('title').textContent === expected &&
      video.readyState >= 2 && video.videoWidth > 0 && video.currentTime > 0;
  }, title, { timeout: 30000 });
  await sleep(4500);
  await saveRecording(viewer, viewerContext, 'viewer.webm');

  await studio.locator('#broadcast').click();
  await waitFor(async () => (await readStatus('/api/live'))?.state === 'offline', 'The demo relay did not stop');
  await saveRecording(studio, studioContext, 'studio.webm');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (relay.exitCode === null && relay.signalCode === null) relay.kill();
  await exit.catch(() => {});
}
