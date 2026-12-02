import { createServer } from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const webRoot = fileURLToPath(new URL('../public/', import.meta.url));
const hlsScript = fileURLToPath(new URL('../node_modules/hls.js/dist/hls.min.js', import.meta.url));
const localHosts = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);
const playlistUrl = '/hls/index.m3u8';
const chunkLimit = 6 * 1024 * 1024;
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  m3u8: 'application/vnd.apple.mpegurl',
  ts: 'video/mp2t',
};

const httpError = (status, message, detail = {}) =>
  Object.assign(new Error(message), { status, detail });

function send(res, status, body, type, head = false) {
  if (res.destroyed) return;
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  });
  res.end(head ? undefined : body);
}

function json(res, code, data) {
  send(res, code, JSON.stringify(data), types.json);
}

async function body(req, max) {
  if (Number(req.headers['content-length']) > max) {
    req.resume();
    throw httpError(413, 'Request body is too large.');
  }
  const parts = [];
  let size = 0;
  for await (const part of req.iterator({ destroyOnReturn: false })) {
    size += part.length;
    if (size > max) {
      req.resume();
      throw httpError(413, 'Request body is too large.');
    }
    parts.push(part);
  }
  return Buffer.concat(parts, size);
}

async function broadcastTitle(req) {
  const input = await body(req, 4096);
  if (input.length === 0) return 'Live program';
  if (req.headers['content-type']?.split(';')[0].trim() !== types.json.split(';')[0]) {
    throw httpError(415, 'Send application/json.');
  }
  let payload;
  try {
    payload = JSON.parse(input);
  } catch {
    throw httpError(400, 'Invalid JSON.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw httpError(400, 'Expected an object with a title.');
  }
  if (payload.title !== undefined && typeof payload.title !== 'string') {
    throw httpError(400, 'Title must be text.');
  }
  return payload.title?.trim().slice(0, 120) || 'Live program';
}

function authorized(req, key) {
  if (!key) return true;
  const supplied = Buffer.from(req.headers.authorization ?? '');
  return supplied.length === key.length && timingSafeEqual(supplied, key);
}

function encoderConfig(rtPort, upstream) {
  if (rtPort && upstream) throw new Error('Select either ENCODER_INPUT_URL or ENCODER_RTMP_PORT.');
  if (upstream) {
    const url = new URL(upstream);
    if (!['rtmp:', 'rtmps:'].includes(url.protocol) || !url.hostname) {
      throw new Error('ENCODER_INPUT_URL must use RTMP or RTMPS.');
    }
    return { input: upstream, listen: false };
  }
  if (rtPort) {
    const port = Number(rtPort);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      throw new Error('ENCODER_RTMP_PORT must be an integer from 1024 to 65535.');
    }
    return { input: 'rtmp://127.0.0.1:' + port + '/live/program', listen: true };
  }
  return null;
}

function destinationList(config) {
  if (!config) return [];
  let list;
  try {
    list = JSON.parse(config);
  } catch {
    throw new Error('STUDIO_RTMP_DESTINATIONS must be a JSON array of URLs.');
  }
  if (!Array.isArray(list) || list.length > 3) {
    throw new Error('Configure at most three RTMP destinations.');
  }
  for (const value of list) {
    let parsed;
    if (typeof value === 'string' && value.length <= 2048 && !/[\x00-\x20\x7f]/.test(value)) {
      try { parsed = new URL(value); } catch { /* report invalid configuration below */ }
    }
    if (!parsed || !['rtmp:', 'rtmps:'].includes(parsed.protocol) || !parsed.hostname ||
        !parsed.pathname.slice(1) || parsed.hash) {
      throw new Error('Each destination must be a valid RTMP or RTMPS stream URL.');
    }
  }
  return [...new Set(list)];
}

function outputArguments(directory, ffmpegThreads) {
  return [
    '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
    '-vf', 'scale=w=min(1920\\,iw):h=min(1080\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p,fps=30',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
    '-threads', String(ffmpegThreads), '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
    '-crf', '24', '-maxrate', '4500k', '-bufsize', '9000k', '-c:a', 'aac', '-b:a', '128k',
    '-f', 'hls', '-hls_time', '2', '-hls_list_size', '7', '-hls_delete_threshold', '2',
    '-hls_flags', 'delete_segments+independent_segments+temp_file',
    '-hls_segment_filename', join(directory, 'segment-%06d.ts'), join(directory, 'index.m3u8'),
  ];
}

export async function createStudioServer({
  host = process.env.STUDIO_HOST || '127.0.0.1',
  key = process.env.STUDIO_KEY || '',
  ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg',
  rtmpPort = process.env.ENCODER_RTMP_PORT || '',
  encoderInput = process.env.ENCODER_INPUT_URL || '',
  destinations = process.env.STUDIO_RTMP_DESTINATIONS || '',
  scratch = process.env.STUDIO_TMP || tmpdir(),
  onDiagnostic = () => {},
} = {}) {
  if (key && (key.length < 16 || !/^[\x21-\x7e]+$/.test(key))) {
    throw new Error('STUDIO_KEY must contain at least 16 printable characters without spaces.');
  }
  if (!localHosts.has(host) && !key) {
    throw new Error('Set STUDIO_KEY to bind the studio outside loopback.');
  }
  const expectedKey = key ? Buffer.from('Bearer ' + key) : null;
  const encoder = encoderConfig(rtmpPort, encoderInput);
  const targetUrls = destinationList(destinations);
  const codecCheck = await run(ffmpeg, ['-hide_banner', '-encoders'], { timeout: 10000 });
  if (!/\blibx264\b/.test(codecCheck.stdout) || !/\baac\b/.test(codecCheck.stdout)) {
    throw new Error('FFmpeg with libx264 and AAC encoders is required.');
  }
  const scratchRoot = await mkdtemp(join(scratch, 'eat-studio-'));
  const outputWorkers = new Set();
  let active = null;
  let rendered = null;
  let previous = null;
  let failure = '';
  let closed = false;

  function startDestinations(session) {
    if (closed || session.stop) return;
    for (const target of targetUrls) {
      const process = spawn(ffmpeg, [
        '-hide_banner', '-loglevel', 'error', '-re', '-live_start_index', '-1',
        '-protocol_whitelist', 'file,crypto', '-i', join(session.directory, 'index.m3u8'),
        '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy',
        '-flvflags', 'no_duration_filesize', '-rw_timeout', '8000000',
        '-f', 'flv', target,
      ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      const worker = { child: process, state: 'running' };
      session.outputs.push(worker);
      outputWorkers.add(worker);
      process.stderr.resume();
      process.on('error', () => {});
      worker.done = new Promise((resolve) => process.once('close', (code) => {
        clearTimeout(worker.timer);
        worker.state = code === 0 || worker.cancelled ? 'stopped' : 'failed';
        if (worker.state === 'failed') onDiagnostic('A configured RTMP destination could not receive the stream.');
        outputWorkers.delete(worker);
        resolve();
      }));
    }
  }

  function cancelWorker(worker) {
    worker.cancelled = true;
    worker.child.kill('SIGKILL');
  }

  function drainDestinations(session) {
    for (const worker of session.outputs) {
      if (worker.state === 'running') {
        worker.timer = setTimeout(() => cancelWorker(worker), 15000).unref();
      }
    }
  }

  async function refresh(session) {
    if (!session || session.ready || !session.directory) return;
    try {
      const playlist = await stat(join(session.directory, 'index.m3u8'));
      if (!session.ready && playlist.size > 0) {
        session.ready = true;
        if (active === session) {
          rendered = session;
          startDestinations(session);
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  async function finish(session, code) {
    clearTimeout(session.killTimer);
    if (active !== session) return;
    await refresh(session);
    if (active !== session) return;
    if (!session.stop && !session.reason && (code !== 0 || !session.ready)) {
      session.reason = 'The media process exited before the broadcast could finish.';
    }
    failure = session.reason || '';
    drainDestinations(session);
    active = null;
    if (session.ready) {
      const retired = previous;
      previous = session;
      if (retired && retired !== session) {
        await Promise.all(retired.outputs.map((worker) => worker.done));
        await rm(retired.directory, { recursive: true, force: true });
      }
    } else {
      rendered = previous;
      if (session.directory) await rm(session.directory, { recursive: true, force: true });
    }
  }

  function stop(session, reason = '') {
    if (session.stop) return;
    session.stop = true;
    session.reason = reason;
    if (!session.child) return;
    if (session.mode === 'browser') {
      session.child.stdin.end();
    } else {
      session.child.stdin.end('q\n');
    }
    session.killTimer = setTimeout(() => session.child.kill('SIGKILL'), 8000).unref();
  }

  async function start(mode, title) {
    if (closed) throw httpError(503, 'The studio is shutting down.');
    if (active) throw httpError(409, 'A broadcast is already running.');
    const session = {
      id: randomUUID(),
      title, mode, ready: false, stop: false, outputs: [],
      since: Date.now(), lastActivity: Date.now(), nextSequence: 0, uploadBusy: false,
    };
    let initialized;
    session.initialized = new Promise((resolve) => { initialized = resolve; });
    active = session;
    failure = '';
    try {
      session.directory = await mkdtemp(join(scratchRoot, 'program-'));
      if (session.stop || closed) throw new Error('Broadcast startup was cancelled.');
      const input = mode === 'browser'
        ? ['-protocol_whitelist', 'pipe', '-analyzeduration', '1000000', '-probesize', '262144', '-f', 'webm', '-i', 'pipe:0']
        : [...(encoder.listen ? ['-listen', '1', '-timeout', '20'] : []), '-i', encoder.input];
      session.child = spawn(ffmpeg, [
        '-hide_banner', '-loglevel', 'error', '-filter_threads', '2',
        ...input, ...outputArguments(session.directory, 2),
      ], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
      session.child.stdin.on('error', () => {});
      session.child.stderr.on('data', (data) => {
        const message = data.toString();
        onDiagnostic(mode === 'encoder' ? 'Encoder media process reported an error.' : message);
      });
      session.done = new Promise((resolve) => {
        session.child.on('close', (code) => {
          finish(session, code).catch(() => {
            if (active === session) active = null;
            failure = 'The media process could not clean up.';
          }).finally(resolve);
        });
      });
      await new Promise((resolve, reject) => {
        session.child.once('spawn', resolve);
        session.child.once('error', reject);
      });
      return session;
    } catch {
      if (active === session) {
        active = null;
        failure = 'The media process could not start.';
      }
      if (session.directory) await rm(session.directory, { recursive: true, force: true });
      throw httpError(503, 'The media process could not start.');
    } finally {
      initialized();
    }
  }

  async function writeChunk(req, session, sequence) {
    if (session.stop) throw httpError(409, 'The broadcast is stopping.');
    if (sequence < session.nextSequence) {
      req.resume();
      return;
    }
    if (sequence !== session.nextSequence || session.uploadBusy) {
      req.resume();
      throw httpError(409, 'Unexpected video chunk sequence.', { nextSequence: session.nextSequence });
    }
    session.uploadBusy = true;
    try {
      const chunk = await body(req, chunkLimit);
      if (!chunk.length) throw httpError(400, 'The video chunk is empty.');
      if (session.stop || active !== session) throw httpError(409, 'The broadcast has ended.');
      await new Promise((resolve, reject) => {
        session.child.stdin.write(chunk, (error) => error ? reject(error) : resolve());
      }).catch(() => { throw httpError(409, 'The media process no longer accepts video.'); });
      session.nextSequence += 1;
      session.lastActivity = Date.now();
    } finally {
      session.uploadBusy = false;
    }
  }

  async function asset(res, filename, extension, head) {
    try {
      return send(res, 200, await readFile(filename), types[extension], head);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') throw httpError(404, 'Resource not found.');
      throw error;
    }
  }

  async function route(req, res) {
    const method = req.method;
    const requestHost = new URL('http://' + (req.headers.host || 'invalid')).hostname;
    if (!key && !localHosts.has(requestHost)) throw httpError(403, 'Use the localhost studio URL.');
    const { pathname } = new URL(req.url, 'http://studio.invalid');
    const readOnly = method === 'GET' || method === 'HEAD';
    if (pathname === '/api/health' && method === 'GET') {
      return json(res, 200, { ok: true, ffmpeg: true, keyRequired: Boolean(key), authRequired: Boolean(key), encoderAvailable: Boolean(encoder), destinationsConfigured: targetUrls.length });
    }
    if (pathname === '/api/live' && method === 'GET') {
      await refresh(active);
      const session = active;
      return json(res, 200, {
        state: session?.stop ? 'stopping' : session?.ready ? 'live' : session ? 'starting' : failure ? 'error' : 'offline',
        mode: session?.mode ?? null,
        title: session?.title ?? '',
        playlist: session?.ready ? playlistUrl : null,
        startedAt: session ? new Date(session.since).toISOString() : null,
        error: failure || null,
        destinations: {
          configured: targetUrls.length,
          active: session?.outputs.filter((worker) => worker.state === 'running').length ?? 0,
          failed: session?.outputs.filter((worker) => worker.state === 'failed').length ?? 0,
        },
      });
    }
    if (readOnly && /^\/hls\/(?:index\.m3u8|segment-\d{6,}\.ts)$/.test(pathname)) {
      await refresh(active);
      if (!rendered) throw httpError(404, 'The live playlist is not ready.');
      const file = pathname.slice('/hls/'.length);
      return asset(res, join(rendered.directory, file), file.split('.').at(-1), method === 'HEAD');
    }
    if (readOnly && pathname === '/vendor/hls.min.js') {
      return asset(res, hlsScript, 'js', method === 'HEAD');
    }
    if (pathname.startsWith('/api/') && !readOnly) {
      const origin = req.headers.origin;
      if (origin && (origin === 'null' || new URL(origin).host !== req.headers.host)) {
        throw httpError(403, 'Cross-origin control requests are disabled.');
      }
      if (!authorized(req, expectedKey)) throw httpError(401, 'A valid studio key is required.');
      if (pathname === '/api/session' && method === 'POST') {
        const session = await start('browser', await broadcastTitle(req));
        return json(res, 201, { id: session.id, state: 'starting' });
      }
      if (pathname === '/api/encoder' && method === 'POST') {
        if (!encoder) throw httpError(503, 'External encoder ingest is disabled.');
        const session = await start('encoder', await broadcastTitle(req));
        return json(res, 201, { id: session.id, state: 'starting', ...(encoder.listen ? { server: encoder.input } : {}) });
      }
      if (pathname === '/api/encoder' && method === 'DELETE') {
        if (active?.mode === 'encoder') stop(active);
        return json(res, 200, { state: active?.mode === 'encoder' ? 'stopping' : 'offline' });
      }
      const match = pathname.match(/^\/api\/session\/([0-9a-f-]+)(?:\/chunks\/(0|[1-9]\d{0,8}))?$/);
      if (match) {
        const session = active;
        if (!session || session.mode !== 'browser' || session.id !== match[1]) {
          if (method === 'DELETE' && !match[2]) return json(res, 200, { state: 'offline' });
          throw httpError(404, 'The broadcast session is unavailable.');
        }
        if (method === 'PUT' && match[2]) {
          await writeChunk(req, session, Number(match[2]));
          return json(res, 200, { nextSequence: session.nextSequence });
        }
        if (method === 'DELETE' && !match[2]) {
          if (session.uploadBusy) throw httpError(409, 'A video chunk is still uploading.');
          stop(session);
          return json(res, 200, { state: 'stopping' });
        }
      }
    }
    if (readOnly && !pathname.startsWith('/api/') && !pathname.startsWith('/hls/')) {
      const relative = pathname === '/' ? 'index.html'
        : pathname === '/watch' || pathname === '/watch/' ? 'watch.html'
        : pathname.slice(1);
      if (/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\.[a-z0-9.]+$/i.test(relative)) {
        const extension = relative.split('.').at(-1);
        if (Object.hasOwn(types, extension)) return asset(res, join(webRoot, relative), extension, method === 'HEAD');
      }
    }
    throw httpError(404, 'Resource not found.');
  }

  const heartbeat = setInterval(async () => {
    const session = active;
    if (!session?.child || session.stop) return;
    try {
      await refresh(session);
      if (active !== session) return;
      if (session.mode === 'browser' && Date.now() - session.lastActivity > 30000) {
        stop(session, 'The studio stopped receiving video.');
      } else if (session.mode === 'encoder' && !session.ready && Date.now() - session.since > 30000) {
        stop(session, 'The encoder did not produce video in time.');
      }
    } catch {
      stop(session, 'The media playlist is unavailable.');
    }
  }, 1000).unref();

  const server = createServer({ headersTimeout: 15000, requestTimeout: 20000 }, (req, res) => {
    route(req, res).catch((error) => {
      if (res.headersSent || res.destroyed) return;
      const status = error.status || 500;
      json(res, status, { error: status === 500 ? 'The studio could not process this request.' : error.message, ...error.detail });
    });
  });

  async function close() {
    closed = true;
    clearInterval(heartbeat);
    const session = active;
    if (session) {
      stop(session);
      await session.initialized;
      await session.done;
    }
    const workers = [...outputWorkers];
    for (const worker of workers) cancelWorker(worker);
    await Promise.all(workers.map((worker) => worker.done));
    if (server.listening) {
      const closing = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closing;
    }
    await rm(scratchRoot, { recursive: true, force: true });
  }

  return { server, host, close };
}

async function main() {
  const port = Number(process.env.STUDIO_PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid STUDIO_PORT.');
  const studio = await createStudioServer({
    onDiagnostic: () => console.error('FFmpeg reported a media error. Check the encoder and broadcast source.'),
  });
  studio.server.on('error', (error) => {
    console.error('Studio could not listen:', error.message);
    studio.close().finally(() => { process.exitCode = 1; });
  });
  studio.server.listen(port, studio.host, () => {
    const host = studio.host.includes(':') ? '[' + studio.host + ']' : studio.host;
    console.log('EAT Live Studio is listening at http://' + host + ':' + port);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => { studio.close().catch(() => { process.exitCode = 1; }); });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => {
    console.error('Studio could not start:', error.message);
    process.exitCode = 1;
  });
}
