import { StudioEngine } from './engine.mjs';

const byId = (id) => document.getElementById(id);
const elements = Object.fromEntries([
  'preview', 'program', 'preview-name', 'program-name', 'scenes', 'sources', 'mixer',
  'duration', 'cut', 'dissolve', 'record', 'broadcast', 'broadcast-state', 'live-clock',
  'connection', 'feedback', 'header-title', 'replay-buffer', 'save-replay', 'load-replay',
  'scene-dialog', 'scene-dialog-title', 'scene-title', 'scene-form', 'source-dialog',
  'reuse-field', 'reuse-source', 'layer-dialog', 'layer-form', 'text-field', 'layer-text', 'media-time-field', 'layer-time',
  'settings-dialog', 'settings-form', 'show-title', 'operator-key', 'encoder-actions',
  'encoder', 'media-file', 'open-settings', 'add-source', 'add-scene', 'add-microphone',
].map((id) => [id, byId(id)]));

const kinds = {
  camera: ['C', 'Camera'], screen: ['S', 'Screen'], microphone: ['M', 'Microphone'],
  image: ['I', 'Image'], video: ['V', 'Video'], audio: ['A', 'Audio'],
  text: ['T', 'Title'], color: ['◼', 'Color'],
};
const defaultTitle = 'Untitled broadcast';
const transport = { record: false, broadcast: false, encoder: false };
const activeStates = new Set(['starting', 'live', 'stopping']);
const signatures = { scenes: '', sources: '', audio: '' };
let engine;
let sceneEditing = null;
let layerEditing = null;
let title = readPreference('title', defaultTitle);
let key = '';
let relay = null;
let signal = { state: 'offline', mode: null, startedAt: null };
let feedbackState = '';
let healthChecking = false;
let streamRequest = false;

function readPreference(name, fallback) {
  try { return localStorage.getItem('eat-live-' + name) || fallback; }
  catch { return fallback; }
}

function savePreference(name, value) {
  try { localStorage.setItem('eat-live-' + name, value); }
  catch { /* The current session can continue without storage. */ }
}

function node(tag, className = '', text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

function icon(label, text, action, disabled = false) {
  const button = node('button', 'icon-action', text);
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.dataset.focusKey = label;
  button.disabled = disabled;
  button.addEventListener('click', action);
  return button;
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function note(message, isError = false) {
  if (message === feedbackState && elements.feedback.dataset.error === String(isError)) return;
  feedbackState = message;
  elements.feedback.dataset.error = String(isError);
  setText(elements.feedback, message);
}

function describeError(error) {
  if (error?.name === 'NotAllowedError') return 'Capture permission was declined or unavailable.';
  if (error?.name === 'NotFoundError') return 'The selected capture device is unavailable.';
  return error?.message || 'The operation could not be completed.';
}

function perform(action) {
  try { return action(); }
  catch (error) { note(describeError(error), true); }
}

function replaceRows(container, list) {
  const keyToFocus = container.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  container.replaceChildren(...list);
  if (keyToFocus) {
    const candidate = [...container.querySelectorAll('[data-focus-key]')].find((item) => item.dataset.focusKey === keyToFocus);
    candidate?.focus({ preventScroll: true });
  }
}

function currentScene(state) {
  return state.scenes.find((scene) => scene.id === state.previewId);
}

function editScene(scene) {
  sceneEditing = scene?.id ?? null;
  setText(elements['scene-dialog-title'], scene ? 'Rename scene' : 'Add scene');
  elements['scene-title'].value = scene?.name ?? '';
  elements['scene-dialog'].showModal();
  elements['scene-title'].focus();
}

function sceneRows(state) {
  const signature = JSON.stringify([state.scenes.map(({ id, name }) => [id, name]), state.previewId, state.programId]);
  if (signature === signatures.scenes) return;
  signatures.scenes = signature;
  const rows = state.scenes.map((scene) => {
    const isPreview = scene.id === state.previewId;
    const isProgram = scene.id === state.programId;
    const row = node('li', isPreview ? 'scene-row is-preview' : 'scene-row');
    const select = node('button', 'scene-select');
    select.type = 'button';
    select.dataset.sceneId = scene.id;
    select.dataset.focusKey = 'scene-' + scene.id;
    select.setAttribute('aria-pressed', String(isPreview));
    select.append(node('span', 'row-name', scene.name));
    const tally = node('span', 'tally');
    if (isPreview) {
      const label = node('span', '', 'PVW');
      label.setAttribute('aria-label', 'Preview');
      tally.append(label);
    }
    if (isProgram) {
      const label = node('span', '', 'PGM');
      label.dataset.role = 'program';
      label.setAttribute('aria-label', 'Program');
      tally.append(label);
    }
    select.append(tally);
    select.addEventListener('click', () => perform(() => engine.setPreview(scene.id)));
    row.append(
      select,
      icon('Rename ' + scene.name, '✎', () => editScene(scene)),
      icon('Remove ' + scene.name, '×', () => perform(() => engine.removeScene(scene.id)), isProgram || state.scenes.length === 1),
    );
    return row;
  });
  replaceRows(elements.scenes, rows);
}

function editLayer(sceneId, layerId) {
  const current = engine.snapshot();
  const scene = current.scenes.find((item) => item.id === sceneId);
  const layer = scene?.layers.find((item) => item.id === layerId);
  const source = current.sources.find((item) => item.id === layer?.sourceId);
  if (!source || current.previewId !== sceneId) {
    note('Select a layer in the current preview scene.', true);
    return;
  }
  layerEditing = { sceneId, layerId, sourceId: source.id, kind: source.kind };
  elements['text-field'].hidden = source.kind !== 'text';
  elements['layer-text'].value = source.text ?? '';
  const timeEnabled = Number.isFinite(source.duration) && source.duration > 0;
  elements['media-time-field'].hidden = !timeEnabled;
  elements['layer-time'].disabled = !timeEnabled;
  elements['layer-time'].max = String(timeEnabled ? source.duration : 0);
  elements['layer-time'].value = String(Math.floor((source.currentTime || 0) * 10) / 10);
  for (const field of ['x', 'y', 'width', 'height', 'opacity']) {
    const fallback = field === 'x' || field === 'y' ? 0 : 1;
    byId('layer-' + field).value = String(Math.round((layer[field] ?? fallback) * 100));
  }
  elements['layer-dialog'].showModal();
}

function layerRows(scene, state) {
  const layers = scene?.layers ?? [];
  const signature = JSON.stringify([scene?.id, layers.map(({ id, sourceId, visible }) => [id, sourceId, visible]),
    state.sources.map(({ id, name, kind, playing }) => [id, name, kind, playing])]);
  if (signature === signatures.sources) return;
  signatures.sources = signature;
  const rows = [...layers].reverse().map((layer, index) => {
    const source = state.sources.find((item) => item.id === layer.sourceId);
    if (!source) return null;
    const [badge, kind] = kinds[source.kind] ?? ['•', 'Input'];
    const visible = layer.visible !== false;
    const row = node('li', visible ? 'source-row' : 'source-row is-hidden');
    const marker = node('span', 'source-kind', badge);
    marker.setAttribute('aria-hidden', 'true');
    const name = node('span', 'row-name');
    name.append(node('strong', '', source.name), node('small', '', kind));
    const visibility = icon(visible ? 'Hide ' + source.name : 'Show ' + source.name, visible ? '◉' : '○',
      () => perform(() => engine.setLayer(layer.id, { visible: !visible })));
    visibility.setAttribute('aria-pressed', String(visible));
    row.append(visibility, marker, name);
    if (['video', 'audio'].includes(source.kind)) {
      row.append(icon((source.playing ? 'Pause ' : 'Play ') + source.name, source.playing ? 'Ⅱ' : '▶', async () => {
        try { await engine.setSourcePlaying(source.id, !source.playing); }
        catch (error) { note(describeError(error), true); }
      }));
    }
    row.append(
      icon('Edit ' + source.name, '✎', () => editLayer(scene.id, layer.id)),
      icon('Move ' + source.name + ' forward', '↑', () => perform(() => engine.moveLayer(layer.id, 1)), index === 0),
      icon('Move ' + source.name + ' backward', '↓', () => perform(() => engine.moveLayer(layer.id, -1)), index === layers.length - 1),
      icon('Remove layer ' + source.name, '×', () => removeLayer(layer)));
    return row;
  }).filter(Boolean);
  replaceRows(elements.sources, rows.length ? rows : [node('li', 'empty', 'Add a source to this preview scene.')]);
}

function removeLayer(layer) {
  perform(() => {
    engine.removeLayer(layer.id);
    const state = engine.snapshot();
    if (!state.scenes.some((scene) => scene.layers.some(({ sourceId }) => sourceId === layer.sourceId))) {
      engine.removeSource(layer.sourceId);
    }
  });
}

function audioSources(state) {
  return state.sources.filter((source) => source.hasAudio ?? ['microphone', 'screen', 'video', 'audio'].includes(source.kind));
}

function mixerRows(state) {
  const sources = audioSources(state);
  const signature = JSON.stringify(sources.map(({ id, name, muted }) => [id, name, muted]));
  if (signature === signatures.audio) return;
  signatures.audio = signature;
  const rows = sources.map((source) => {
    const row = node('li', 'audio-row');
    const mute = icon((source.muted ? 'Unmute ' : 'Mute ') + source.name, source.muted ? 'Unmute' : 'Mute', () => {
      perform(() => engine.setMuted(source.id, !source.muted));
    });
    mute.setAttribute('aria-pressed', String(source.muted));
    const line = node('span', 'meter-line');
    const meter = node('span', 'meter');
    meter.dataset.meter = source.id;
    meter.setAttribute('aria-hidden', 'true');
    const fader = node('input');
    fader.type = 'range';
    fader.min = '0';
    fader.max = '100';
    fader.value = String(Math.round(source.volume * 100));
    fader.dataset.focusKey = 'volume-' + source.id;
    fader.setAttribute('aria-label', source.name + ' volume');
    fader.addEventListener('input', () => perform(() => engine.setVolume(source.id, Number(fader.value) / 100)));
    line.append(meter, fader);
    row.append(node('strong', '', source.name), line, mute);
    return row;
  });
  replaceRows(elements.mixer, rows.length ? rows : [node('li', 'empty', 'Add a microphone or media with audio to start mixing.')]);
}

function stateText(value) {
  return ({ offline: 'Off air', starting: 'Starting', live: 'On air', stopping: 'Ending', error: 'Relay error' })[value] ?? 'Off air';
}

function writeClock() {
  const started = Date.parse(signal.startedAt ?? '');
  const seconds = Number.isFinite(started) && activeStates.has(signal.state)
    ? Math.max(0, Math.floor((Date.now() - started) / 1000)) : 0;
  const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
  setText(elements['live-clock'], clock);
}

function renderTransport(state) {
  const sameScene = state.previewId === state.programId;
  elements.cut.disabled = elements.dissolve.disabled = sameScene || Boolean(state.transition);
  elements.record.disabled = transport.record || typeof MediaRecorder === 'undefined';
  setText(elements.record.lastElementChild, state.recording ? 'Stop recording' : 'Record');
  elements.record.setAttribute('aria-pressed', String(Boolean(state.recording)));
  const ownBroadcast = Boolean(state.streaming);
  elements.broadcast.disabled = transport.broadcast || (!ownBroadcast &&
    (!relay?.ffmpeg || typeof MediaRecorder === 'undefined' || activeStates.has(signal.state)));
  elements.broadcast.classList.toggle('is-live', ownBroadcast);
  setText(elements.broadcast.lastElementChild, ownBroadcast ? 'Stop broadcast' : 'Go live');
  elements['encoder-actions'].hidden = !relay?.encoderAvailable;
  elements.encoder.disabled = transport.encoder || (activeStates.has(signal.state) && signal.mode !== 'encoder');
  setText(elements.encoder, signal.mode === 'encoder' && activeStates.has(signal.state) ? 'Stop encoder input' : 'Enable encoder input');
  const mode = streamRequest && signal.state === 'offline' ? 'starting' : signal.state;
  const chip = elements['broadcast-state'];
  if (chip.dataset.state !== mode) {
    chip.dataset.state = mode;
    chip.replaceChildren(node('i'), ' ' + stateText(mode));
  }
  const replayEnabled = state.replay;
  const replayReady = state.replayReady;
  elements['replay-buffer'].setAttribute('aria-pressed', String(replayEnabled));
  elements['replay-buffer'].disabled = typeof MediaRecorder === 'undefined';
  setText(elements['replay-buffer'], replayEnabled ? 'Disable replay buffer' : 'Enable replay buffer');
  elements['save-replay'].disabled = elements['load-replay'].disabled = !replayReady;
  writeClock();
}

function render() {
  if (!engine) return;
  const state = engine.snapshot();
  const scene = currentScene(state);
  setText(elements['preview-name'], scene?.name ?? 'Preview scene');
  setText(elements['program-name'], state.scenes.find((item) => item.id === state.programId)?.name ?? 'Program scene');
  setText(elements['header-title'], title);
  sceneRows(state);
  layerRows(scene, state);
  mixerRows(state);
  renderTransport(state);
}

async function refreshRelay() {
  if (healthChecking) return;
  healthChecking = true;
  try {
    const options = { cache: 'no-store', signal: AbortSignal.timeout(3500) };
    const [healthResponse, liveResponse] = await Promise.all([fetch('./api/health', options), fetch('./api/live', options)]);
    if (!healthResponse.ok || !liveResponse.ok) throw new Error('The streaming relay is unavailable.');
    [relay, signal] = await Promise.all([healthResponse.json(), liveResponse.json()]);
    elements.connection.dataset.state = relay.ffmpeg ? 'ready' : 'failed';
    setText(elements.connection.lastElementChild, relay.ffmpeg ? 'Relay ready' : 'Relay unavailable');
    if (signal.state === 'error' && signal.error) note(signal.error, true);
  } catch {
    relay = null;
    signal = { state: 'offline', mode: null, startedAt: null };
    elements.connection.dataset.state = 'failed';
    setText(elements.connection.lastElementChild, 'Relay unavailable');
  } finally {
    healthChecking = false;
    renderTransport(engine.snapshot());
  }
}

function setMeters() {
  const levels = new Map(audioSources(engine.snapshot()).map(({ id, level }) => [id, level]));
  for (const meter of elements.mixer.querySelectorAll('[data-meter]')) {
    const level = Math.max(0, Math.min(1, Number(levels.get(meter.dataset.meter)) || 0));
    meter.style.setProperty('--level', Math.round(Math.sqrt(level) * 100) + '%');
  }
}

function openSettings() {
  elements['show-title'].value = title;
  elements['operator-key'].value = key;
  elements['settings-dialog'].showModal();
}

async function handleSource(kind, file) {
  if (kind === 'media') {
    elements['media-file'].click();
    return;
  }
  const oldPreview = engine.snapshot().previewId;
  try {
    const options = { kind, name: file?.name ?? kinds[kind][1], file };
    if (kind === 'text') options.text = 'New title';
    if (kind === 'color') options.color = '#423280';
    const id = await engine.addSource(options);
    const result = engine.snapshot();
    const scene = result.scenes.find((item) => item.id === oldPreview);
    const layer = scene?.layers.find((item) => item.sourceId === id);
    const source = result.sources.find((item) => item.id === id);
    note(options.name + ' added.');
    if (kind === 'text' && layer && source && scene.id === result.previewId) editLayer(scene.id, layer.id);
  } catch (error) {
    note(describeError(error), true);
  }
}

function mediaKind(file) {
  const type = file.type.split('/')[0];
  if (['image', 'video', 'audio'].includes(type)) return type;
  if (/\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(file.name)) return 'image';
  if (/\.(mp4|webm|m4v|mov|ogg)$/i.test(file.name)) return 'video';
  if (/\.(wav|mp3|aac|flac|m4a|opus|oga)$/i.test(file.name)) return 'audio';
  return '';
}

function openSources() {
  const select = elements['reuse-source'];
  select.replaceChildren(new Option('Choose a source', ''));
  for (const source of engine.snapshot().sources) select.add(new Option(source.name, source.id));
  elements['reuse-field'].hidden = select.options.length < 2;
  elements['source-dialog'].showModal();
}

function download(blob, kind) {
  if (!(blob instanceof Blob) || !blob.size) throw new Error('The media file is empty. Capture a few seconds and try again.');
  const url = URL.createObjectURL(blob);
  const link = node('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  link.href = url;
  link.download = 'eat-live-' + kind + '-' + stamp + (blob.type.includes('mp4') ? '.mp4' : '.webm');
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function withBusy(field, action) {
  if (transport[field]) return;
  transport[field] = true;
  renderTransport(engine.snapshot());
  try { await action(); }
  catch (error) { note(describeError(error), true); }
  finally {
    transport[field] = false;
    renderTransport(engine.snapshot());
  }
}

async function encoderControl() {
  const stopping = signal.mode === 'encoder' && activeStates.has(signal.state);
  const selectedKey = elements['operator-key'].value.trim();
  if (relay?.keyRequired && !selectedKey) throw new Error('Enter your operator key in Settings.');
  const headers = { 'Content-Type': 'application/json' };
  if (selectedKey) headers.Authorization = 'Bearer ' + selectedKey;
  const response = await fetch('./api/encoder', {
    method: stopping ? 'DELETE' : 'POST', headers,
    body: stopping ? undefined : JSON.stringify({ title: elements['show-title'].value.trim() || defaultTitle }),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The relay could not change encoder mode.');
  key = selectedKey;
  if (!stopping && result.server) {
    note('Encoder ready at ' + result.server + '. Start streaming in OBS or vMix.');
    elements['settings-dialog'].close();
  } else note(stopping ? 'Encoder input stopped.' : 'Encoder input is listening.');
  await refreshRelay();
}

function bind() {
  for (const button of document.querySelectorAll('[data-close]')) {
    button.addEventListener('click', () => button.closest('dialog')?.close());
  }
  elements['add-scene'].addEventListener('click', () => editScene());
  elements['scene-form'].addEventListener('submit', (event) => {
    event.preventDefault();
    perform(() => {
      const name = elements['scene-title'].value.trim();
      if (!name) {
        elements['scene-title'].focus();
        return;
      }
      if (sceneEditing) engine.renameScene(sceneEditing, name);
      else engine.addScene(name);
      elements['scene-dialog'].close();
      note(sceneEditing ? 'Scene renamed.' : 'Scene added.');
    });
  });
  elements['add-source'].addEventListener('click', openSources);
  elements['add-microphone'].addEventListener('click', () => void handleSource('microphone'));
  for (const button of document.querySelectorAll('[data-add]')) {
    button.addEventListener('click', () => {
      elements['source-dialog'].close();
      void handleSource(button.dataset.add);
    });
  }
  elements['reuse-source'].addEventListener('change', () => {
    if (!elements['reuse-source'].value) return;
    perform(() => engine.addLayer(elements['reuse-source'].value));
    elements['source-dialog'].close();
  });
  elements['media-file'].addEventListener('change', () => {
    const file = elements['media-file'].files[0];
    elements['media-file'].value = '';
    if (!file) return;
    const kind = mediaKind(file);
    if (kind) void handleSource(kind, file);
    else note('Choose an image, video or audio file supported by your browser.', true);
  });
  elements['layer-form'].addEventListener('submit', (event) => {
    event.preventDefault();
    perform(() => {
      if (!layerEditing || engine.snapshot().previewId !== layerEditing.sceneId) {
        throw new Error('Return to the original preview scene to edit this layer.');
      }
      const fields = ['x', 'y', 'width', 'height', 'opacity'];
      const values = Object.fromEntries(fields.map((field) => [field, Number(byId('layer-' + field).value) / 100]));
      if (layerEditing.kind === 'text') engine.setSourceText(layerEditing.sourceId, elements['layer-text'].value);
      if (!elements['layer-time'].disabled) engine.setSourceTime(layerEditing.sourceId, Number(elements['layer-time'].value));
      engine.setLayer(layerEditing.layerId, values);
      elements['layer-dialog'].close();
      note('Layer updated.');
    });
  });
  const duration = readPreference('duration', '500');
  if ([...elements.duration.options].some((option) => option.value === duration)) elements.duration.value = duration;
  elements.duration.addEventListener('change', () => savePreference('duration', elements.duration.value));
  elements.cut.addEventListener('click', () => perform(() => engine.take({ transition: 'cut' })));
  elements.dissolve.addEventListener('click', () => perform(() => engine.take({ transition: 'fade', duration: Number(elements.duration.value) })));
  elements.record.addEventListener('click', () => void withBusy('record', async () => {
    if (engine.snapshot().recording) {
      download(await engine.stopRecording(), 'recording');
      note('Recording downloaded.');
    } else {
      await engine.startRecording();
      note('Recording program locally.');
    }
  }));
  elements.broadcast.addEventListener('click', () => void withBusy('broadcast', async () => {
    if (engine.snapshot().streaming) {
      await engine.stopStreaming();
      note('Broadcast ended.');
    } else {
      if (relay?.keyRequired && !key) {
        openSettings();
        note('Enter your operator key in Settings.');
        return;
      }
      streamRequest = true;
      renderTransport(engine.snapshot());
      try {
        await engine.startStreaming({ title, key });
        note('Publishing program to the streaming relay.');
      } finally {
        streamRequest = false;
      }
    }
    await refreshRelay();
  }));
  elements['replay-buffer'].addEventListener('click', async () => {
    try {
      if (elements['replay-buffer'].getAttribute('aria-pressed') === 'true') {
        engine.disableReplay();
        note('Replay buffer stopped.');
      } else {
        await engine.enableReplay();
        note('Buffering program for replay.');
      }
      render();
    } catch (error) { note(describeError(error), true); }
  });
  elements['load-replay'].addEventListener('click', async () => {
    try {
      if (await engine.loadReplay()) note('Replay added to preview. Start playback from Sources.');
      else note('The replay clip is still filling.');
    } catch (error) { note(describeError(error), true); }
  });
  elements['save-replay'].addEventListener('click', async () => {
    try {
      const blob = await engine.saveReplay();
      if (blob) {
        download(blob, 'replay');
        note('Replay clip downloaded.');
      } else note('The replay clip is still filling.');
    } catch (error) { note(describeError(error), true); }
  });
  elements['open-settings'].addEventListener('click', openSettings);
  elements['settings-form'].addEventListener('submit', (event) => {
    event.preventDefault();
    title = elements['show-title'].value.trim() || defaultTitle;
    key = elements['operator-key'].value.trim();
    savePreference('title', title);
    elements['settings-dialog'].close();
    render();
    note('Settings updated.');
  });
  elements.encoder.addEventListener('click', () => void withBusy('encoder', encoderControl));
}

try {
  engine = new StudioEngine({
    preview: elements.preview,
    program: elements.program,
    onChange: () => queueMicrotask(render),
    onError: (error) => note(describeError(error), true),
  });
  bind();
  render();
  void refreshRelay();
  const networkTimer = setInterval(refreshRelay, 2200);
  const meterTimer = setInterval(setMeters, 90);
  const clockTimer = setInterval(writeClock, 1000);
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    clearInterval(networkTimer);
    clearInterval(meterTimer);
    clearInterval(clockTimer);
    engine.dispose();
  });
} catch (error) {
  note(describeError(error), true);
}
