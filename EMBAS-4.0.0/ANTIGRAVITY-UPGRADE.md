# Non-destructive Antigravity upgrade
EasyAccess Technologies Ltd — EMBAS 4.0.0

1. Allow the current Antigravity build to finish; save work and commit or back up the project. Do not change a running build's skill files.
2. Extract the package outside your project skill directory. Open a terminal inside the extracted EMBAS-4.0.0 folder.
3. Verify `python sovereign.py status` and `python -m unittest -v test_embas test_orchestrator test_sovereign`.
4. Install into the project workspace with an explicit path, using `python` or `py -3` (Windows) as available:

```sh
python install_antigravity.py --workspace "/absolute/path/to/your/project" --upgrade
```

The installer selects `.agents/skills/embas` by default, preserving `.agent/skills/embas` if an existing legacy workspace copy is present. It refuses duplicate workspace master paths, symlinks and overwrite without `--upgrade`. It backs up the old master folder to `.embas-backups/embas-<unique-id>`. It does not locate or modify global skills or existing sibling skills. If a global EMBAS skill or workflow already exists, inspect the host skill listing and resolve shadowing/duplicate names deliberately; do not delete a working installation blindly. If upgrading a legacy location that is not present, `--legacy` explicitly selects it. Reload skills or start a fresh Antigravity conversation. Type `/embas`; verify it identifies version 4.0.0 and resolves the bundled runtime. The runtime accepts `/embas`, `$embas`, `/atlas` and `$atlas`. Chat aliases depend on how the host discovers and invokes workspace skills.

Rollback: stop new assignments, move the newly installed master skill to a separate backup location, restore the printed backup folder to the original skill path, then reload skills. Existing project files are untouched by the installer.

## First external acceptance task
Paste `REAL-WORLD-TEST-PROMPT.txt` into a fresh Antigravity task after the current build finishes. Use an isolated branch or disposable workspace and actual host tools; do not merely produce a simulated readiness receipt. Capture actual logs and hashes, including platform and model versions. Native parallel agents and dynamic workflows should only be used if available and authorised. The installer was tested on temporary local directories, not on your machine.

Official references (checked December 2, 2026):
- https://antigravity.google/docs/skills
- https://antigravity.google/docs/dynamic-workflows/
