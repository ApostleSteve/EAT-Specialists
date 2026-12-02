# EMBAS 4.0.0 — Integrated Engineering Suite

EasyAccess Technologies Ltd · `/embas` and `/atlas`

EMBAS 4.0 combines the 2.0 TaskFusion foundation, the 3.0 Sovereign engines and the 3.1 faculty expansion in a single runtime. The package also includes the original 2.0 and 3.0 ZIPs and a manifest-verified 3.1 snapshot for rollback. [Release lineage](releases/README.md) The 12 faculties cover 194 departments, including 24 Independent Audit programmes. The registry supplies 596 role definitions, 218 skill specifications and 582 competency exercises. [Faculty directory](FACULTY-DIRECTORY.md)

The expanded department plans include a coordinator, an execution specialist, a verification specialist and a mapped independent F6 review. Select a department by its ID or a specific task such as `/atlas video upscaling`, `/embas dialogue editing`, or `/embas PCB layout`. An explicit faculty ID selects its full faculty scope for planning. Use `python -B sovereign.py status` to inspect the runtime and `python -B -m unittest discover -v` to run its test suite.

Role assignments define scope, expected evidence and review. Live project execution uses authorized tools or separately configured worker adapters. The bundled local pilots remain the historical four-project test harness. The `evidence/` directory contains the historical EMBAS 3.0 acceptance receipts.

## Foundations from EMBAS 2.0 and 3.0

EMBAS 3.0 preserved all six facilities, 78 departments, 242 role definitions, seven renamed capabilities and 234 curriculum exercises. It added ten engine skills (96 skill specifications in 3.0) and a standard-library Python orchestration layer for registered local operations. Role definitions are not independently running models. No model weights have been trained; no agent has been competency-certified. The included pilots are real bounded local builds, not completed commercial products.

## Quick start (Python 3.10+)
Extract into a new folder outside any existing Antigravity skill folder. Run commands from the extracted `EMBAS-4.0.0` directory. Python is required, and PHP CLI and FFmpeg with SVG decoding, H.264 encoding and AAC support are required for all pilots. The tool registry reports installed versions. No API key or network connection is necessary for the local pilots.

```sh
python sovereign.py status
python sovereign.py tools
python sovereign.py plan "/embas Build a responsive website and audit security"
python -B -m unittest discover -v
python sovereign.py pilot --state ./local-pilot-state
python sovereign.py pilot --state ./local-pilot-state
python sovereign.py dashboard --state ./local-pilot-state
```

Each pilot writes a separate run folder with original brief, node outputs, fresh automated audit evidence, SHA-256 file maps, report and SQLite event records. The second run may reuse eligible, content-verified delivery artifacts; audit never uses cache. Reports remain awaiting human approval. Missing dependencies or failed controls hold the release. `--stop PATH` blocks new jobs when PATH exists; it does not terminate already running operations. Failed stages may be retried only for transient timeout/interruption of bundled deterministic operations. No automatic resume of arbitrary work or exactly-once guarantees. No OS sandbox: run trusted local code only and secure the state directory. Hashes detect accidental corruption but do not authenticate a malicious editor who controls the file and manifest. Local state contains original task briefs and evidence; manage access and retention. SQLite logs are not tamper-proof. No daemon is started.

## Upgrade your Antigravity workspace
See `ANTIGRAVITY-UPGRADE.md`. The script installs a self-contained workspace-level `embas` skill and keeps a backup of any existing master skill. It does not change an ongoing Antigravity job, globally installed skills, other sibling skills, credentials or settings. It does not install a native ChatGPT plugin. Other agent hosts can consume `skills/` via their supported installation procedures; live integration is not verified outside the local installer tests.

## Ten final engines
| Engine | Actual implementation and boundary |
|---|---|
| EA NeuroGrid | Validated DAG, dependency manifests, evidence handoff. Native model-agent communication needs host execution. |
| EA MasterAcademy | Exact rubric scoring and evidence validation in SQLite. Human reviewer and real held-out model assessment needed. |
| EA OmniRouter | Deterministic tools or evaluated/approved model proposal within privacy, quality and cost constraints. No provider called. |
| EA MemoryCore | Explicit reviewed solution registration and keyword retrieval with evidence rehash. |
| EA AutoHeal | Bounded transient retry with new staging directories and failure propagation. |
| EA VelocityEngine | Parallel scheduler, verified delivery cache, fresh audit, measured wall time. |
| EA NexusBridge | Workspace skill installer and prior approved subprocess adapter contract. |
| EA ToolRegistry | Installed tool versions and allowlisted operation inventory. |
| EA CommandCentre | Persistent SQLite event/assessment/knowledge records and CLI dashboard. |
| EA SovereignGuard | Audit coverage and role boundaries, emergency stop, path checks, integrity gates, manual release. |

## General tasks and agent adapters
The new fixed pilot runner executes only the bundled acceptance project operations. `orchestrator.py` is retained for general planning and explicit authorised delivery/audit worker integration. `python orchestrator.py plan "YOUR TASK"` gives a proposed role graph, not an execution result. Read `ADAPTER-CONTRACT.md` before configuring a trusted executable; adapters are not bundled or sandboxed and no model provider is automatically invoked. Use the host's native agent workflows or authorized tools for actual arbitrary user projects. Review scope, permissions, dependencies and acceptance criteria. A separate audit process is not the same as independent human assurance. No destructive action or publication without explicit authorisation. `historical/` contains v2 evidence, not v3 results.

## MasterAcademy and MemoryCore
Use `sovereign.py assess --state PATH --record assessment.json` to store a reviewed assessment. Required fields: department, cycle (1–3), reviewer, builder, model, case_id, criteria (exact named rubric keys scored 0/1/2), and evidence (path relative to state, sha256). Passing criteria does not certify a model. Use multiple held-out cases and independent qualified human review. No real model assessments included.
Use `sovereign.py remember --state PATH --record solution.json` to register approved knowledge (title, summary, department, reviewer, approved:true, evidence:path and sha256). Use `sovereign.py recall "search term" --state PATH`. Evidence must remain unchanged. Do not add confidential material without authorization.

## Real local acceptance pilots
See `evidence/ACCEPTANCE.md`, `evidence/PILOT-RESULTS.json`, `evidence/PILOT-CACHE-RESULTS.json`, `evidence/TEST-RESULTS.txt`, and `evidence/artifacts/`. Includes actual local SQLite inventory code and tests, minimal WordPress theme/plugin ZIPs with PHP checks, SVG and 2-second MP4, and a lossless asset-intake/optimization/pending-approval workflow. WordPress live installation, human design quality, production security, hardware and actual multi-model competency still need field testing. The old workbook is retained as historical department reference; registry.json is canonical.
