---
name: embas
description: Activate EasyAccess EMBAS to plan engineering, design, delivery and independent verification. Use when the user invokes $embas or requests an EMBAS faculty, department or specialist workflow.
metadata:
  requires: "binary:python>=3.10"
---

# EMBAS

From the repository root, use the [bundled master skill](../../../EMBAS-4.0.0/skills/embas/SKILL.md) as the workflow reference.

- For a readiness request or bare invocation, run `python -B EMBAS-4.0.0/sovereign.py status` and report the runtime and connection state.
- For a task, preserve the brief and pass it as one literal argument to `python -B EMBAS-4.0.0/sovereign.py plan`. On Windows, use `py -3` if the Python launcher is available. Use the plan and the [faculty directory](../../../EMBAS-4.0.0/FACULTY-DIRECTORY.md) to locate the selected department skills and independent review.
- When execution is requested, use authorized host tools and report actual work and evidence. Treat catalog entries and plans as role definitions and assignments. Keep the suite's human release gate.
