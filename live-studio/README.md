# EAT Live Studio

A browser production desk and single-program streaming relay. Switch scenes on separate Preview and Program buses, compose captured sources and graphics, mix audio, record the program, and publish HLS to viewers. OBS Studio and vMix can also supply the program via RTMP.

## Use it on GitHub

In this repository, open **Code → Codespaces**, create a Codespace with the **EAT Live Studio** dev container, and open its forwarded **EAT Live Studio** port. The container installs Node, FFmpeg, and the player dependency, then starts the studio on port 8787. The forwarded port is private by default. The Watch link opens the viewer for the same relay. When sharing a port publicly for a broadcast, first configure a strong `STUDIO_KEY` as a Codespaces secret and restart the service. Codespaces availability and usage depend on your GitHub account.

For a server you control, build the Docker image from this folder or pull the [GitHub package](https://github.com/ApostleSteve/EAT-Specialists/pkgs/container/eat-live-studio). The image and Compose bind the application to port 8787. Put a TLS reverse proxy in front of the service so external browsers can grant camera, microphone and screen permissions.

```sh
# Run on the Linux host where you are deploying the service.
# Set STUDIO_KEY to a strong value in the host's secret store before starting.
docker compose up -d --build
```

The production proxy must preserve the public host and scheme, pass through the Authorization header and accept upload requests up to the relay's 8 MiB limit. Keep the operator key separate from viewer links. The studio accepts it in Settings for the current page session. The viewer and HLS routes are public to anyone who can reach the service. Use the proxy or a private network for access-restricted events.

### Node installation

Node.js 22 and FFmpeg with libx264 and AAC are required. From this folder, run `npm ci` and `npm start`. The default address is `http://127.0.0.1:8787`. Modern Chromium provides the broadest input and recording compatibility.

## Run a show

1. Select a scene in Preview and add camera, microphone, screen, graphics, or a local media file. Control the active mix with gain and mute.
2. Use **Cut** for an immediate take or **Dissolve** for a timed take.
3. Use **Record** to save the Program recording as a WebM download. Keep the studio tab open and visible during a show.
4. Use **Go live** to stream the Program to the relay. Open **Watch** on another browser to verify playback. Playback starts after the first HLS segments are available.
5. Stop the broadcast from the same studio. Starting a new program replaces the relay's prior stream buffer.

## OBS and vMix

Use one ingest mode at a time.

- **Encoder on the relay host.** Run the Node service with `ENCODER_RTMP_PORT=1935` and select **Enable encoder input** in the studio’s Settings. In OBS, choose Custom streaming service, set Server to `rtmp://127.0.0.1:1935/live` and Stream Key to `program`. In vMix, choose a custom RTMP destination and use the same URL and key. This FFmpeg listener binds to the relay host loopback. The vMix or OBS process must be on the same host or reach it through an authenticated tunnel.
- **Separate encoder gateway.** Set `ENCODER_INPUT_URL` to the trusted RTMP or RTMPS playback address of your existing authenticated gateway. Stream OBS or vMix to that gateway, then start encoder mode in the studio. The relay pulls the gateway feed and serves it as HLS.

Browser inputs compose to the browser Program. Encoder mode accepts the already composed encoder Program directly. It replaces the browser Program on the live viewer and does not feed an editable browser scene.

| Environment variable | Purpose |
| --- | --- |
| `STUDIO_HOST` | Bind address. Local default is `127.0.0.1`. |
| `STUDIO_PORT` | HTTP port, default `8787`. |
| `STUDIO_KEY` | Operator secret. Minimum 16 printable nonspace ASCII characters. Required for a non-loopback bind. |
| `FFMPEG_PATH` | FFmpeg executable, default `ffmpeg`. |
| `STUDIO_TMP` | Existing parent directory for temporary media. |
| `ENCODER_RTMP_PORT` | Optional loopback RTMP listen port. |
| `ENCODER_INPUT_URL` | Optional fixed RTMP(S) playback address. Use one encoder setting. |
| `STUDIO_RTMP_DESTINATIONS` | Optional JSON array of up to three RTMP(S) publishing addresses. Supply stream keys through a secret store. |

## Send the program to other services

Set `STUDIO_RTMP_DESTINATIONS` as a JSON array of complete publishing addresses, including each destination’s stream key. When HLS starts, separate relay workers publish to the configured destinations. Each outbound feed adds the HLS buffer delay. The status API reports destination counts and keeps addresses and stream keys on the relay host.

## Scope

This release is designed for one active show per relay. Viewer latency depends on HLS segmentation and player buffering. Multi-tenant accounts, distributed relay infrastructure, NDI/SDI/SRT capture, guest calling and cloud DVR require additional deployment work. Studio recording and replay are browser-side, subject to browser support and bounded session buffers.

## Checks

GitHub Actions exercise the production routing, browser controls, recording and replay, browser ingest to HLS, encoder ingest to HLS, outbound RTMP, and the container entry point. For an external rehearsal, use your actual capture devices and destination. Test media on the runner uses generated content.

[OBS Studio production workflow](https://obsproject.com/kb/OBS-Studio-Overview) · [vMix live production features](https://www.vmix.com/software/features.aspx) · [HLS.js](https://github.com/video-dev/hls.js)
