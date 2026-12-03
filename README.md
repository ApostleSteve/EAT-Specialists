# EAT Specialists

This repository contains the complete **EMBAS 4.0.0 Integrated Engineering Suite** from EasyAccess Technologies Ltd. It includes 218 skills, 194 departments, 596 role definitions and 582 training exercises across 12 faculties.

## EAT Live Studio public launch

[Watch the recorded launch demo and see the release notes](https://github.com/ApostleSteve/EAT-Specialists/releases/tag/eat-live-studio-v0.1.0). The demo shows the browser production desk sending a program to a separate HLS viewer. [Run EAT Live Studio](live-studio/README.md#use-it-on-github)

## Activate EMBAS

Open this repository in Codex and enter `$embas` to check readiness. Use `$embas dialogue editing` or `$atlas D80` to select a specialist workflow. The planner returns the delivery, verification and independent review roles. Live project work uses authorized host tools or separately configured worker adapters. [Codex skill discovery](https://learn.chatgpt.com/docs/build-skills#where-codex-loads-local-skills)

From the repository root with Python 3.10 or later:

```sh
python -B EMBAS-4.0.0/sovereign.py status
python -B EMBAS-4.0.0/sovereign.py plan "/atlas D80"
python -B -m unittest discover -s EMBAS-4.0.0 -v
```

On Windows, `py -3` also works for the planner. Run full test discovery on Linux, as the bundled adapter fixture uses a Unix shebang.

## Browse the suite

- [Suite documentation](EMBAS-4.0.0/README.md)
- [Faculty and department directory](EMBAS-4.0.0/FACULTY-DIRECTORY.md)
- [Skill specifications](EMBAS-4.0.0/skills)
- [Antigravity workspace installation](EMBAS-4.0.0/ANTIGRAVITY-UPGRADE.md)
- [Release history and rollback archives](EMBAS-4.0.0/releases/README.md)
- [Source integrity manifest](EMBAS-4.0.0/SHA256SUMS.json)

## Applications

- [EAT Live Studio](live-studio/README.md) — browser production, OBS/vMix encoder input, recording, and live playback.
