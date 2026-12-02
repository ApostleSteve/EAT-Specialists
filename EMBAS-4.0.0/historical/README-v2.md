# EMBAS 2.0.0 — Master Engineering Intelligence
EasyAccess Technologies Ltd. Master workflow aliases: `/embas` and `$embas`.

## Run locally (Python 3.10+, standard library only)
Extract the ZIP; open a terminal inside the extracted folder.

```sh
python orchestrator.py status
python orchestrator.py catalog
python orchestrator.py plan "/embas Build a responsive website and audit security"
python orchestrator.py rehearse "All departments" --all --workers 8
python -m unittest -v test_embas test_orchestrator
python embas.py audit audit-example.json
```

The audit example intentionally fails due to missing evidence. The original 1.1 workbook is retained as a historical department reference; `registry.json` is the canonical 2.0 hierarchy. 78 departments and six facilities unchanged; 86 skill files; 242 registered role instances (master + TaskFusion + six Archangels + 78 Angels + 78 execution + 78 verification). These are role definitions, not separately running models. The full graph includes a 243rd node representing human release. TaskFusion retains the entire original brief, hashes it, and deduplicates only exact repeated or blank lines in a secondary outline. A proposed route requires review; semantic task decomposition is specified in the master skill and requires a capable worker or human. The scheduler parallelizes independent nodes; selected department coordinators, execution, verification and facility handoffs precede F6 audit. Failed dependencies block downstream work. No automatic release, hidden retry, remote install, or autonomous persistent background execution. Local rehearsal executes contracts only, not the actual engineering assignment. `FULL-REHEARSAL.json`, `BENCHMARK.json` and `TEST-RESULTS.txt` are local test evidence only. No model inference or external tools benchmarked.

## Authorized external worker adapter
Provide a trusted executable which reads one JSON request on stdin and writes one JSON response on stdout (see `ADAPTER-CONTRACT.md`). Review proposed plan and explicitly authorize the adapter. For a task with audit nodes provide a separate audit executable; true independence also requires separate qualified reviewers and controlled credentials. Example syntax (paths are placeholders):

```sh
python orchestrator.py execute "website security" --adapter /path/to/delivery-worker --audit-adapter /path/to/audit-worker --approve-adapter --timeout 30 --ledger events.jsonl
```

The external executable runs with local user permissions; it is not sandboxed by EMBAS. Only use vetted workers in an appropriately isolated environment. Do not pass sensitive briefs to unapproved workers. Adapter output is unverified; the engine does not authenticate the reviewer, judge truth, guarantee idempotency, automatically resume interrupted jobs or certify security. The ledger is append-only by convention and not tamper-proof; use a fresh file per run. Human release is always required. No external adapter is bundled or connected. Native ChatGPT slash-command behavior depends on host integration; this package does not install it.

## Training and operating assets
- `training/`: 78 three-stage curricula; see `TRAINING-PROTOCOL.md`.
- `entity-catalog.json`: all 242 named role instances and parent relationships.
- `skills/`: master, 78 department skills, TaskFusion and six facility supervisor skills.
- `facilities/`: original facility charters; `registry.json`: complete registry and specialist contracts.
- `orchestrator.py`: local scheduler, subprocess worker bridge and event ledger.
- `embas.py`: original local routing and audit evidence checker.
- `PROVENANCE.md`: original references and parity limitations.
