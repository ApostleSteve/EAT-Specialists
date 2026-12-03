const video = document.getElementById('player');
const holding = document.getElementById('holding');
const holdingTitle = document.getElementById('holding-title');
const holdingDetail = document.getElementById('holding-detail');
const title = document.getElementById('title');
const status = document.getElementById('status');
const play = document.getElementById('play');

let player;
let source;
let timer;
let disposed = false;
let retryAfter = 0;
const connection = new AbortController();

function label(state, text) {
  status.dataset.state = state;
  status.textContent = text;
}

function message(heading, description) {
  holdingTitle.textContent = heading;
  holdingDetail.textContent = description;
  holding.hidden = false;
}

function detach() {
  player?.destroy();
  player = undefined;
  if (source) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  source = undefined;
  video.hidden = true;
  play.hidden = true;
}

async function startPlayback() {
  try {
    await video.play();
    play.hidden = true;
  } catch {
    play.hidden = false;
  }
}

function playbackError() {
  detach();
  retryAfter = Date.now() + 4000;
  label('starting', 'Reconnecting');
  message('Reconnecting to the program', 'Playback will retry automatically.');
}

function attach(playlist, fingerprint) {
  if (source === fingerprint) return;
  detach();
  source = fingerprint;
  video.hidden = false;
  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = playlist;
    return;
  }
  if (!globalThis.Hls?.isSupported()) {
    detach();
    retryAfter = Number.POSITIVE_INFINITY;
    label('error', 'Playback unavailable');
    message('This browser cannot play the stream', 'Use a current browser with HLS or Media Source support.');
    return;
  }
  player = new globalThis.Hls({ maxBufferLength: 30, liveSyncDurationCount: 3, enableWorker: true });
  player.on(globalThis.Hls.Events.ERROR, (_, event) => {
    if (event.fatal) playbackError();
  });
  player.loadSource(playlist);
  player.attachMedia(video);
}

video.addEventListener('loadeddata', () => {
  holding.hidden = true;
  startPlayback();
});
video.addEventListener('error', () => {
  if (source) playbackError();
});
play.addEventListener('click', () => {
  video.muted = false;
  startPlayback();
});

async function refresh() {
  try {
    const response = await fetch('/api/live', { cache: 'no-store', signal: AbortSignal.any([connection.signal, AbortSignal.timeout(4500)]) });
    if (!response.ok) throw new Error('Relay unavailable');
    const stream = await response.json();
    title.textContent = stream.title || 'Live broadcast';
    if (stream.playlist === '/hls/index.m3u8' && (stream.state === 'live' || stream.state === 'stopping')) {
      if (Date.now() < retryAfter) return;
      label('live', stream.state === 'live' ? '● LIVE' : 'Ending');
      if (!source) message('Joining the broadcast', 'The player is loading the live program.');
      attach(stream.playlist, stream.playlist + (stream.startedAt ?? stream.title ?? ''));
      return;
    }
    detach();
    retryAfter = 0;
    if (stream.state === 'starting' || stream.state === 'stopping') {
      label('starting', 'Starting');
      message('The broadcast is starting', 'Playback will begin when the first segment is ready.');
    } else {
      label('offline', 'Offline');
      message('No live broadcast right now', 'This page will update when the program goes live.');
    }
  } catch {
    if (!disposed) {
      detach();
      label('offline', 'Connecting');
      message('Looking for the broadcast', 'This page will reconnect when the relay is available.');
    }
  } finally {
    if (!disposed) timer = setTimeout(refresh, 1800);
  }
}

window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  disposed = true;
  connection.abort();
  clearTimeout(timer);
  detach();
});
refresh();
