---
name: embas-d54
description: "EA LeanForge. Activate when: A bug fix, refactor or feature appears to create avoidable complexity."
---


# D54 — EA LeanForge

Facility: F2 | Trigger: `/ealeanforge` | Owner: EasyAccess Technologies Ltd

## Mandate
Select the smallest maintainable change by inspecting existing behaviour and reusable code first.

## Required output
A minimal patch, a user-visible regression check and a short explanation of the complexity avoided.

## Activation condition
A bug fix, refactor or feature appears to create avoidable complexity.

## Facility handoff
Deliver the versioned build, test results, recovery procedure, support notes and a manifest. Send evidence to the relevant audit departments at the agreed release boundary.

## Specialist method
Describe the smallest observable outcome. Look for a built-in option or existing code path. Compare reuse, a local patch and a new abstraction on maintenance cost and compatibility. Implement the simplest option that covers actual requirements.

## Acceptance
Exercise the public entry point and reproduce the previously failing condition. Check legacy data, retries and partial failure when relevant.

## Deliverable
The working change, a regression check and the reason any remaining complexity is necessary.

## Execution checklist
- Reproduce the actual problem and inspect the current implementation and platform-native options.
- Compare local patch, reuse, deletion and new abstraction; choose the simplest compatible solution.
- Avoid speculative flexibility, duplicated logic and unnecessary dependencies; preserve public contracts.
- Run targeted regression, compatibility and failure-recovery checks; justify remaining complexity.

## Execution contract
Identify baseline and acceptance criteria. Inspect supplied sources and applicable dependencies. Apply the mandate to a bounded, versioned work item. Produce the required output and verify it against the agreed outcome. Record failures, assumptions and untested conditions. Hand off for relevant independent review.

## Advanced role coordination (2.0)
Receive the original brief and TaskFusion outline from the Angel coordinator. Agree the acceptance evidence before work. Execution specialist produces the named deliverable; verification specialist tests it against the original brief. Escalate conflicts, absent evidence, unsafe actions or failed checks to ARCH-F2. Never invent evidence or self-certify. Complete the applicable competency exercises and record independent reviewer decisions.
