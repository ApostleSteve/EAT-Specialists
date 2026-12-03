const WIDTH = 1280;
const HEIGHT = 720;
const MAX_SOURCES = 24;
const MAX_SCENES = 40;
const MAX_RECORD_BYTES = 256 * 1024 * 1024;
const MAX_REPLAY_BYTES = 16 * 1024 * 1024;
const MAX_RELAY_QUEUE_BYTES = 12 * 1024 * 1024;
const REPLAY_DURATION = 6000;
const liveMimes = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm"];
const demos = [
  { id: "opening", name: "Opening sequence", title: "The broadcast starts here", kicker: "OPENING SEQUENCE", hue: "#a88cfb", motif: "#6042a6" },
  { id: "main", name: "Main stage", title: "The main stage", kicker: "STUDIO FEED", hue: "#80ead0", motif: "#168b82" },
  { id: "interview", name: "Interview", title: "In conversation", kicker: "GUEST SEGMENT", hue: "#fbb3d2", motif: "#a44174" },
  { id: "break", name: "Intermission", title: "Back in a moment", kicker: "INTERMISSION", hue: "#f3c383", motif: "#a37741" }
];
const kinds = new Set(["camera", "screen", "microphone", "image", "video", "audio", "text", "color"]);
const newId = () => crypto.randomUUID();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const isAudioOnly = (kind) => kind === "microphone" || kind === "audio";
const stopTracks = (stream) => stream?.getTracks().forEach((track) => track.stop());
const stopRecorder = (recorder) => {
  if (recorder.state !== "inactive") recorder.stop();
};

function label(value, fallback, size = 80) {
  return String(value ?? "").trim().slice(0, size) || fallback;
}

function mediaError(event, fallback) {
  return event.error instanceof Error ? event.error : new Error(fallback);
}

function waitForMedia(element, event, errorLabel) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(), 15000);
    function finish(callback) {
      clearTimeout(timer);
      element.removeEventListener(event, ready);
      element.removeEventListener("error", fail);
      callback();
    }
    function ready() { finish(resolve); }
    function fail() { finish(() => reject(new Error(errorLabel))); }
    element.addEventListener(event, ready, { once: true });
    element.addEventListener("error", fail, { once: true });
  });
}

function drawContained(ctx, asset, width, height, box) {
  if (width <= 0 || height <= 0) return;
  const zoom = Math.min(box[2] / width, box[3] / height);
  const w = width * zoom;
  const h = height * zoom;
  ctx.drawImage(asset, box[0] + (box[2] - w) / 2, box[1] + (box[3] - h) / 2, w, h);
}

function drawBackdrop(ctx, demo, width, height) {
  ctx.fillStyle = "#11121d";
  ctx.fillRect(0, 0, width, height);
  if (!demo) return;
  const unit = width / 1280;
  ctx.save();
  ctx.scale(unit, unit);
  const gradient = ctx.createLinearGradient(0, 0, 1240, 700);
  gradient.addColorStop(0, "#141326");
  gradient.addColorStop(0.55, "#1b1a30");
  gradient.addColorStop(1, demo.motif);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1280, height / unit);
  ctx.strokeStyle = "#ffffff12";
  ctx.lineWidth = 1;
  for (let x = 40; x < 1280; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height / unit);
    ctx.stroke();
  }
  for (let y = 40; y < height / unit; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1280, y);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(1050, 315);
  ctx.rotate(-0.23);
  ctx.strokeStyle = demo.hue;
  for (let radius = 72; radius <= 312; radius += 60) {
    ctx.globalAlpha = 0.35 - radius / 1700;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-radius, -radius, radius * 2, radius * 2, 34);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = demo.hue;
  ctx.fillRect(92, 183, 44, 5);
  ctx.font = "600 23px system-ui, sans-serif";
  ctx.fillText(demo.kicker, 92, 247);
  ctx.fillStyle = "#f6f3ff";
  ctx.font = "680 69px system-ui, sans-serif";
  ctx.fillText(demo.title, 87, 336, 1060);
  ctx.fillStyle = "#c8c3df";
  ctx.font = "500 27px system-ui, sans-serif";
  ctx.fillText("EAT Live Studio", 93, 400);
  ctx.restore();
}

function drawTitle(ctx, source, box) {
  const [x, y, width, height] = box;
  if (height < 10 || width < 20) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.fillStyle = "#15152be8";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = "#a88cff";
  ctx.fillRect(x, y, 5, height);
  ctx.fillStyle = source.color;
  ctx.font = "650 " + Math.max(12, Math.min(55, height * 0.37)) + "px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(source.text, x + 18, y + height * 0.5, width - 30);
  ctx.restore();
}

function newRecorder(stream, relay = false) {
  if (typeof MediaRecorder !== "function") throw new Error("Recording is unavailable in this browser.");
  const candidates = relay ? liveMimes : [...liveMimes, "video/mp4"];
  const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type));
  if (relay && !mimeType) {
    throw new Error("WebM streaming requires a browser with VP8 or VP9 and Opus encoding, such as Chrome or Edge.");
  }
  const options = { videoBitsPerSecond: 2600000, audioBitsPerSecond: 128000 };
  if (mimeType) options.mimeType = mimeType;
  return new MediaRecorder(stream, options);
}

function captureClip(stream, maxBytes, onLimit) {
  const recorder = newRecorder(stream);
  const chunks = [];
  let size = 0;
  let error = null;
  let overflow = false;
  const result = new Promise((resolve) => {
    recorder.addEventListener("dataavailable", ({ data }) => {
      if (!data.size || overflow || error) return;
      if (size + data.size > maxBytes) {
        overflow = true;
        onLimit?.();
        stopRecorder(recorder);
        return;
      }
      chunks.push(data);
      size += data.size;
    });
    recorder.addEventListener("error", (event) => {
      error = mediaError(event, "The browser encoder stopped unexpectedly.");
      stopRecorder(recorder);
    });
    recorder.addEventListener("stop", () => {
      resolve({ error, overflow, blob: new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type }) });
    }, { once: true });
  });
  recorder.start(1000);
  return { recorder, result };
}

async function relayRequest(path, { key, body, method = "GET", type, keepalive = false } = {}) {
  const headers = new Headers();
  if (key) headers.set("Authorization", "Bearer " + key);
  if (type) headers.set("Content-Type", type);
  let response;
  try {
    response = await fetch(path, {
      method, body, headers, keepalive,
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    throw new Error("The live relay could not be reached. Check the connection and try again.");
  }
  if (!response.ok) {
    const information = await response.json().catch(() => ({}));
    const detail = typeof information.error === "string" ? information.error : "";
    throw new Error(detail || "The live relay returned HTTP " + response.status + ".");
  }
  return response;
}

export class StudioEngine {
  constructor({ preview, program, onChange, onError }) {
    this.preview = preview;
    this.program = program;
    this.onChange = onChange;
    this.onError = onError;
    this.transition = null;
    this.backdrops = new Map();
    this.scenes = new Map(demos.map((demo) => [demo.id, { id: demo.id, name: demo.name, layers: [], demo }]));
    this.sources = new Map();
    this.previewId = "opening";
    this.programId = "main";
    this.recording = null;
    this.recorded = null;
    this.replay = null;
    this.replayClip = null;
    this.live = null;
    this.liveState = "offline";
    this.disposed = false;
    this.audio = null;
    this.output = null;
    this.freeze = document.createElement("canvas");
    this.next = document.createElement("canvas");
    for (const canvas of [preview, program, this.freeze, this.next]) {
      canvas.width = WIDTH;
      canvas.height = HEIGHT;
    }
    this.previewContext = preview.getContext("2d", { alpha: false });
    this.programContext = program.getContext("2d", { alpha: false });
    this.freezeContext = this.freeze.getContext("2d", { alpha: false });
    this.nextContext = this.next.getContext("2d", { alpha: false });
    if (!this.previewContext || !this.programContext || !this.freezeContext || !this.nextContext) {
      throw new Error("A 2D canvas is required to open the studio.");
    }
    this.paint = (now) => {
      if (now - this.lastPaint >= 1000 / 32) this.render(now);
      this.frame = requestAnimationFrame(this.paint);
    };
    this.leave = () => {
      const { id, key } = this.live ?? {};
      if (id) void relayRequest(this.sessionPath(id), { key, method: "DELETE", keepalive: true }).catch(() => {});
    };
    window.addEventListener("pagehide", this.leave);
    this.background = setInterval(() => {
      if (document.hidden && (this.recording || this.replay || this.live)) this.render(performance.now());
    }, 100);
    this.render(performance.now());
    this.frame = requestAnimationFrame(this.paint);
  }

  snapshot() {
    return {
      scenes: [...this.scenes.values()].map(({ id, name, layers }) => ({
        id, name, layers: layers.map((layer) => ({ ...layer }))
      })),
      previewId: this.previewId,
      programId: this.programId,
      sources: [...this.sources.values()].map((source) => ({
        id: source.id, name: source.name, kind: source.kind, volume: source.volume,
        muted: source.muted, level: this.level(source), hasAudio: Boolean(source.gain),
        text: source.text, color: source.color, playing: Boolean(source.element && source.element.paused === false),
        duration: Number.isFinite(source.element?.duration) ? source.element.duration : null,
        currentTime: source.element?.currentTime ?? null
      })),
      transition: this.transition ? "fade" : null,
      recording: Boolean(this.recording),
      recordingReady: Boolean(this.recorded),
      streaming: Boolean(this.live),
      liveState: this.liveState,
      replay: Boolean(this.replay),
      replayReady: Boolean(this.replayClip)
    };
  }

  changed() {
    if (this.onChange && !this.disposed) this.onChange(this.snapshot());
  }

  report(error) {
    if (this.onError && !this.disposed) this.onError(error);
  }

  requireScene(id) {
    const scene = this.scenes.get(id);
    if (!scene) throw new Error("That scene is no longer available.");
    return scene;
  }

  requireSource(id) {
    const source = this.sources.get(id);
    if (!source) throw new Error("That source is no longer available.");
    return source;
  }

  addScene(name) {
    if (this.scenes.size >= MAX_SCENES) throw new Error("This studio supports up to 40 scenes.");
    const id = newId();
    this.scenes.set(id, { id, name: label(name, "Untitled scene"), layers: [] });
    this.previewId = id;
    this.changed();
    return id;
  }

  renameScene(id, name) {
    const scene = this.requireScene(id);
    scene.name = label(name, scene.name);
    this.changed();
  }

  removeScene(id) {
    this.requireScene(id);
    if (this.scenes.size <= 1) throw new Error("Keep at least one scene.");
    if (id === this.programId) throw new Error("Take another scene live before removing the program scene.");
    this.scenes.delete(id);
    this.backdrops.delete(id);
    if (this.previewId === id) this.previewId = this.programId;
    this.changed();
  }

  setPreview(id) {
    this.requireScene(id);
    this.previewId = id;
    this.changed();
  }

  take({ transition = "cut", duration = 420 } = {}) {
    if (this.programId === this.previewId) return;
    const previous = this.programId;
    if (transition === "fade") {
      this.freezeContext.drawImage(this.program, 0, 0);
      this.transition = { begin: performance.now(), duration: clamp(Number(duration) || 420, 120, 2000) };
    } else {
      this.transition = null;
    }
    this.programId = this.previewId;
    this.previewId = previous;
    this.mix(this.transition?.duration ?? 0);
    this.render(performance.now());
    this.changed();
  }

  async addSource({ kind, name, file, src, text, color, deviceId, autoplay = true, loop = true }) {
    if (this.disposed) throw new Error("The studio is closed.");
    if (!kinds.has(kind)) throw new Error("Unknown source type.");
    if (this.sources.size >= MAX_SOURCES) throw new Error("This studio supports up to 24 sources.");
    const scene = this.requireScene(this.previewId);
    const source = {
      id: newId(), kind, name: label(name || file?.name, kind.charAt(0).toUpperCase() + kind.slice(1)),
      text: label(text, "Title", 120), color: CSS.supports("color", color ?? "") ? color : "#f4f0ff",
      volume: 0.8, muted: false, stream: null, element: null, url: null,
      input: null, gain: null, sceneGain: null, analyser: null, samples: null
    };
    try {
      if (kind === "screen" || kind === "camera" || kind === "microphone") {
        const media = navigator.mediaDevices;
        if (kind === "screen" && !media?.getDisplayMedia) {
          throw new Error("Use a supported desktop browser on localhost or HTTPS for screen capture.");
        }
        if (kind !== "screen" && !media?.getUserMedia) {
          throw new Error("Camera and microphone capture require localhost or HTTPS.");
        }
        const audio = this.setupAudio();
        const resume = audio.context.resume().catch(() => {});
        if (kind === "screen") {
          source.stream = await media.getDisplayMedia({ video: true, audio: true });
        } else {
          const device = deviceId ? { deviceId: { exact: deviceId } } : true;
          source.stream = await media.getUserMedia({
            video: kind === "camera" ? device : false,
            audio: kind === "microphone" ? device : false
          });
        }
        await resume;
        if (source.stream.getVideoTracks().length) {
          const element = document.createElement("video");
          element.muted = true;
          element.playsInline = true;
          element.srcObject = source.stream;
          source.element = element;
          await element.play();
        }
        if (source.stream.getAudioTracks().length) this.connectAudio(source, audio.context.createMediaStreamSource(source.stream));
      }
      if (kind === "image" || kind === "video" || kind === "audio") {
        if (file instanceof Blob) {
          source.url = URL.createObjectURL(file);
          src = source.url;
        } else if (src) {
          const resource = new URL(src, location.href);
          if (resource.origin !== location.origin || !["http:", "https:"].includes(resource.protocol)) {
            throw new Error("Choose a local file or a media URL hosted on this studio's origin.");
          }
          src = resource.href;
        } else {
          throw new Error("Choose a media file first.");
        }
        if (kind === "image") {
          const image = new Image();
          image.crossOrigin = "anonymous";
          source.element = image;
          const ready = waitForMedia(image, "load", "The selected image could not be opened.");
          image.src = src;
          await ready;
        } else {
          const audio = this.setupAudio();
          void audio.context.resume().catch(() => {});
          const element = document.createElement(kind);
          element.crossOrigin = "anonymous";
          element.playsInline = true;
          element.loop = loop;
          element.preload = "auto";
          source.element = element;
          this.connectAudio(source, audio.context.createMediaElementSource(element));
          const ready = waitForMedia(element, "loadeddata", "The selected media could not be decoded.");
          element.src = src;
          if (autoplay) void element.play().catch(() => {});
          await ready;
        }
      }
      if (this.disposed || !this.scenes.has(scene.id)) throw new Error("The selected scene was closed.");
      if (this.sources.size >= MAX_SOURCES) throw new Error("This studio supports up to 24 sources.");
      this.sources.set(source.id, source);
      this.insertLayer(scene, source);
      const primaryTrack = source.stream?.getVideoTracks()[0] ?? source.stream?.getAudioTracks()[0];
      primaryTrack?.addEventListener("ended", () => {
        if (!this.sources.has(source.id)) return;
        this.removeSource(source.id);
        this.report(new Error(source.name + " ended."));
      }, { once: true });
      this.mix();
      this.changed();
      return source.id;
    } catch (error) {
      this.sources.delete(source.id);
      this.releaseSource(source);
      throw error;
    }
  }

  insertLayer(scene, source) {
    if (scene.layers.length >= MAX_SOURCES) throw new Error("This scene supports up to 24 layers.");
    const id = newId();
    const geometry = source.kind === "text"
      ? { x: 0.06, y: 0.77, width: 0.58, height: 0.13 }
      : { x: 0, y: 0, width: 1, height: 1 };
    scene.layers.push({ id, sourceId: source.id, visible: true, opacity: 1, ...geometry });
    return id;
  }

  addLayer(sourceId) {
    const layerId = this.insertLayer(this.requireScene(this.previewId), this.requireSource(sourceId));
    this.mix();
    this.changed();
    return layerId;
  }

  setLayer(layerId, properties) {
    const layer = this.requireScene(this.previewId).layers.find(({ id }) => id === layerId);
    if (!layer) throw new Error("That layer is no longer in preview.");
    if (typeof properties.visible === "boolean") layer.visible = properties.visible;
    for (const key of ["x", "y", "width", "height", "opacity"]) {
      if (Number.isFinite(properties[key])) layer[key] = clamp(properties[key], 0, 1);
    }
    layer.x = Math.min(layer.x, 0.98);
    layer.y = Math.min(layer.y, 0.98);
    layer.width = clamp(layer.width, 0.02, 1 - layer.x);
    layer.height = clamp(layer.height, 0.02, 1 - layer.y);
    this.mix();
    this.changed();
  }

  moveLayer(layerId, direction) {
    const layers = this.requireScene(this.previewId).layers;
    const index = layers.findIndex(({ id }) => id === layerId);
    if (index === -1 || !Number.isFinite(direction)) return;
    const target = clamp(index + Math.sign(direction), 0, layers.length - 1);
    [layers[index], layers[target]] = [layers[target], layers[index]];
    this.changed();
  }

  removeLayer(layerId) {
    const scene = this.requireScene(this.previewId);
    scene.layers = scene.layers.filter(({ id }) => id !== layerId);
    this.mix();
    this.changed();
  }

  removeSource(id) {
    const source = this.requireSource(id);
    this.sources.delete(id);
    for (const scene of this.scenes.values()) scene.layers = scene.layers.filter(({ sourceId }) => sourceId !== id);
    this.releaseSource(source);
    this.mix();
    this.changed();
  }

  releaseSource(source) {
    stopTracks(source.stream);
    for (const node of [source.input, source.gain, source.sceneGain, source.analyser]) node?.disconnect();
    if (source.element instanceof HTMLMediaElement) {
      source.element.pause();
      source.element.srcObject = null;
      source.element.removeAttribute("src");
      source.element.load();
    }
    if (source.url) URL.revokeObjectURL(source.url);
  }

  setSourceText(id, text) {
    const source = this.requireSource(id);
    if (source.kind !== "text") throw new Error("Select a title layer to edit text.");
    source.text = String(text ?? "").slice(0, 120);
    this.changed();
  }

  async setSourcePlaying(id, playing) {
    const source = this.requireSource(id);
    if (!["video", "audio"].includes(source.kind)) throw new Error("Select a media file to use playback controls.");
    if (playing) {
      await this.audio?.context.resume();
      await source.element.play();
    } else {
      source.element.pause();
    }
    this.changed();
  }

  setSourceTime(id, time) {
    const source = this.requireSource(id);
    if (!["video", "audio"].includes(source.kind) || !Number.isFinite(source.element?.duration)) {
      throw new Error("This media source cannot be seeked yet.");
    }
    if (Number.isFinite(time)) source.element.currentTime = clamp(time, 0, source.element.duration);
    this.changed();
  }

  setupAudio() {
    if (this.audio) return this.audio;
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) throw new Error("The Web Audio API is required to mix and record studio audio.");
    const context = new Context();
    const destination = context.createMediaStreamDestination();
    const master = context.createDynamicsCompressor();
    master.connect(destination);
    this.audio = { context, destination, master };
    return this.audio;
  }

  connectAudio(source, input) {
    const { context, master } = this.setupAudio();
    source.input = input;
    source.gain = context.createGain();
    source.sceneGain = context.createGain();
    source.analyser = context.createAnalyser();
    source.analyser.fftSize = 256;
    source.samples = new Float32Array(source.analyser.fftSize);
    source.gain.gain.value = source.volume;
    source.sceneGain.gain.value = 0;
    input.connect(source.gain);
    source.gain.connect(source.analyser);
    source.analyser.connect(source.sceneGain);
    source.sceneGain.connect(master);
  }

  setVolume(id, value) {
    const source = this.requireSource(id);
    if (!Number.isFinite(value)) return;
    source.volume = clamp(value, 0, 1);
    this.setFader(source);
  }

  setMuted(id, value) {
    const source = this.requireSource(id);
    source.muted = Boolean(value);
    this.setFader(source);
  }

  setFader(source) {
    if (source.gain) source.gain.gain.setTargetAtTime(source.muted ? 0 : source.volume, this.audio.context.currentTime, 0.012);
    this.changed();
  }

  mix(duration = 0) {
    if (!this.audio) return;
    const active = new Set(this.requireScene(this.programId).layers.filter(({ visible }) => visible).map(({ sourceId }) => sourceId));
    const now = this.audio.context.currentTime;
    for (const source of this.sources.values()) {
      if (!source.sceneGain) continue;
      const parameter = source.sceneGain.gain;
      const value = active.has(source.id) ? 1 : 0;
      if (duration) {
        if (parameter.cancelAndHoldAtTime) parameter.cancelAndHoldAtTime(now);
        else {
          const previous = parameter.value;
          parameter.cancelScheduledValues(now);
          parameter.setValueAtTime(previous, now);
        }
        parameter.linearRampToValueAtTime(value, now + duration / 1000);
      } else {
        parameter.cancelScheduledValues(now);
        parameter.setTargetAtTime(value, now, 0.012);
      }
    }
  }

  level(source) {
    if (!source.analyser || source.muted) return 0;
    source.analyser.getFloatTimeDomainData(source.samples);
    const power = source.samples.reduce((sum, sample) => sum + sample * sample, 0) / source.samples.length;
    const db = 10 * Math.log10(Math.max(power, 1e-7));
    return clamp((db + 54) / 54, 0, 1);
  }

  render(now) {
    this.lastPaint = now;
    this.drawScene(this.previewContext, this.requireScene(this.previewId));
    const target = this.requireScene(this.programId);
    if (!this.transition) {
      this.drawScene(this.programContext, target);
      return;
    }
    const progress = clamp((now - this.transition.begin) / this.transition.duration, 0, 1);
    if (progress >= 1) {
      this.transition = null;
      this.drawScene(this.programContext, target);
      this.changed();
      return;
    }
    this.drawScene(this.nextContext, target);
    this.programContext.drawImage(this.freeze, 0, 0);
    this.programContext.save();
    this.programContext.globalAlpha = progress;
    this.programContext.drawImage(this.next, 0, 0);
    this.programContext.restore();
  }

  drawScene(context, scene) {
    if (scene.demo) {
      if (!this.backdrops.has(scene.id)) {
        const canvas = document.createElement("canvas");
        canvas.width = WIDTH;
        canvas.height = HEIGHT;
        drawBackdrop(canvas.getContext("2d", { alpha: false }), scene.demo, WIDTH, HEIGHT);
        this.backdrops.set(scene.id, canvas);
      }
      context.drawImage(this.backdrops.get(scene.id), 0, 0);
    } else {
      drawBackdrop(context, null, WIDTH, HEIGHT);
    }
    for (const layer of scene.layers) {
      const source = this.sources.get(layer.sourceId);
      if (!source || !layer.visible || !layer.opacity || isAudioOnly(source.kind)) continue;
      const box = [layer.x * WIDTH, layer.y * HEIGHT, layer.width * WIDTH, layer.height * HEIGHT];
      context.save();
      context.globalAlpha = layer.opacity;
      if (source.kind === "text") {
        drawTitle(context, source, box);
      } else if (source.kind === "color") {
        context.fillStyle = source.color;
        context.fillRect(...box);
      } else if (source.kind === "image") {
        const image = source.element;
        if (image.complete) drawContained(context, image, image.naturalWidth, image.naturalHeight, box);
      } else {
        const video = source.element;
        if (video?.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          drawContained(context, video, video.videoWidth, video.videoHeight, box);
        }
      }
      context.restore();
    }
  }

  async outputStream() {
    if (this.disposed) throw new Error("The studio is closed.");
    const audio = this.setupAudio();
    await audio.context.resume();
    if (this.disposed) throw new Error("The studio is closed.");
    if (this.output) return this.output;
    if (typeof this.program.captureStream !== "function") {
      throw new Error("This browser cannot capture the program canvas. Try a current version of Chrome or Edge.");
    }
    const video = this.program.captureStream(30);
    this.output = new MediaStream([...video.getVideoTracks(), ...audio.destination.stream.getAudioTracks()]);
    return this.output;
  }

  async startRecording() {
    if (this.recording || this.recordingStarting) return;
    this.recordingStarting = true;
    try {
      const stream = await this.outputStream();
      this.recorded = null;
      const capture = captureClip(stream, MAX_RECORD_BYTES);
      this.recording = capture;
      void capture.result.then(({ error, overflow, blob }) => {
        if (this.recording !== capture) return;
        this.recording = null;
        if (overflow) this.report(new Error("The recording reached the 256 MB memory limit. Record shorter segments."));
        else if (error) this.report(error);
        else if (blob.size) this.recorded = blob;
        this.changed();
      });
      this.changed();
    } finally {
      this.recordingStarting = false;
    }
  }

  async stopRecording() {
    if (!this.recording) return this.recorded;
    const capture = this.recording;
    stopRecorder(capture.recorder);
    const { error, overflow, blob } = await capture.result;
    return error || overflow || !blob.size ? null : blob;
  }

  async enableReplay() {
    if (this.replay) return;
    const loop = { capture: null, timer: null };
    this.replay = loop;
    try {
      const stream = await this.outputStream();
      if (this.replay !== loop) return;
      this.replayClip = null;
      this.beginReplay(loop, stream);
      this.changed();
    } catch (error) {
      this.disableReplay();
      throw error;
    }
  }

  beginReplay(loop, stream) {
    const capture = captureClip(stream, MAX_REPLAY_BYTES);
    loop.capture = capture;
    loop.timer = setTimeout(() => stopRecorder(capture.recorder), REPLAY_DURATION);
    void capture.result.then(({ blob, error, overflow }) => {
      clearTimeout(loop.timer);
      if (this.replay !== loop) return;
      if (error || overflow) {
        this.disableReplay();
        this.report(error || new Error("A replay segment exceeded its memory limit."));
        return;
      }
      if (blob.size) this.replayClip = blob;
      try {
        this.beginReplay(loop, stream);
        this.changed();
      } catch (restartError) {
        this.disableReplay();
        this.report(restartError);
      }
    });
  }

  disableReplay() {
    const loop = this.replay;
    if (!loop) return;
    this.replay = null;
    clearTimeout(loop.timer);
    if (loop.capture) stopRecorder(loop.capture.recorder);
    this.changed();
  }

  async saveReplay() {
    return this.replayClip;
  }

  async loadReplay() {
    const file = await this.saveReplay();
    if (!file) throw new Error("Wait for the first six-second replay segment to finish.");
    return this.addSource({ kind: "video", name: "Instant replay", file, autoplay: false, loop: false });
  }

  sessionPath(id) {
    return "/api/session/" + encodeURIComponent(id);
  }

  startStreaming({ title, key } = {}) {
    if (this.live) return this.live.ready;
    const session = {
      id: null, key: String(key ?? "").trim(), recorder: null, started: false,
      sequence: 0, queuedBytes: 0, uploads: Promise.resolve(), error: null, closing: null, stopped: null
    };
    this.live = session;
    this.liveState = "starting";
    session.ready = this.openLiveSession(session, label(title, "Program feed", 120));
    this.changed();
    return session.ready;
  }

  async openLiveSession(session, title) {
    try {
      const stream = await this.outputStream();
      session.recorder = newRecorder(stream, true);
      session.stopped = new Promise((resolve) => session.recorder.addEventListener("stop", resolve, { once: true }));
      session.recorder.addEventListener("error", (event) => {
        this.failLive(session, mediaError(event, "The live encoder stopped unexpectedly."));
      });
      session.recorder.addEventListener("dataavailable", ({ data }) => this.uploadChunk(session, data));
      const response = await relayRequest("/api/session", {
        key: session.key, method: "POST", type: "application/json", body: JSON.stringify({ title })
      });
      const { id } = await response.json();
      if (typeof id !== "string" || !id) throw new Error("The live relay did not return a session ID.");
      session.id = id;
      if (!session.closing) {
        session.recorder.start(750);
        session.started = true;
      }
      this.changed();
    } catch (error) {
      session.error = error;
      void this.finishLive(session).catch(() => {});
      throw error;
    }
  }

  uploadChunk(session, data) {
    if (!data.size || session.error) return;
    if (session.queuedBytes + data.size > MAX_RELAY_QUEUE_BYTES) {
      this.failLive(session, new Error("The relay fell behind the encoder. Check upload bandwidth before restarting."));
      return;
    }
    const route = this.sessionPath(session.id) + "/chunks/" + session.sequence;
    session.sequence += 1;
    session.queuedBytes += data.size;
    session.uploads = session.uploads.then(async () => {
      try {
        if (session.error) return;
        await relayRequest(route, {
          key: session.key, method: "PUT", type: "application/octet-stream", body: data
        });
        if (this.liveState === "starting") {
          this.liveState = "sending";
          this.changed();
        }
      } catch (error) {
        this.failLive(session, error);
      } finally {
        session.queuedBytes -= data.size;
      }
    });
  }

  failLive(session, error) {
    if (session.error) return;
    session.error = error;
    this.liveState = "error";
    this.changed();
    this.report(error);
    void this.finishLive(session).catch(() => {});
  }

  stopStreaming() {
    return this.live ? this.finishLive(this.live) : Promise.resolve();
  }

  finishLive(session) {
    if (session.closing) return session.closing;
    session.closing = this.closeLiveSession(session);
    return session.closing;
  }

  async closeLiveSession(session) {
    if (!session.error) this.liveState = "stopping";
    this.changed();
    try {
      await session.ready.catch(() => {});
      if (session.started) {
        stopRecorder(session.recorder);
        await session.stopped;
      }
      await session.uploads;
      if (session.id) {
        await relayRequest(this.sessionPath(session.id), { key: session.key, method: "DELETE" });
      }
    } catch (error) {
      session.error ??= error;
      throw error;
    } finally {
      if (this.live === session) {
        this.live = null;
        this.liveState = session.error ? "error" : "offline";
        this.changed();
      }
      session.key = "";
    }
  }

  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    clearInterval(this.background);
    window.removeEventListener("pagehide", this.leave);
    this.disableReplay();
    const live = this.stopStreaming();
    const recording = this.stopRecording();
    await Promise.allSettled([live, recording]);
    for (const source of this.sources.values()) this.releaseSource(source);
    this.sources.clear();
    stopTracks(this.output);
    await this.audio?.context.close();
  }
}
