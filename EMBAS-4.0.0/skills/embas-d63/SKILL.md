---
name: embas-d63
description: "Dependencies & Software Supply Chain Audit. Activate when: New or replaced third-party dependency"
---


# D63 — Dependencies & Software Supply Chain Audit

Facility: F6 | Trigger: `/embas D63` | Owner: EasyAccess Technologies Ltd

## Mandate
Reconcile the release inventory with declared sources, integrity records and the approved maintenance policy.

## Required output
Component inventory, source hashes and exception records

## Activation condition
New or replaced third-party dependency

## Facility handoff
Issue a scoped opinion, evidence index, severity and ownership register, deadlines and closure decisions. The release owner makes the release decision.

## Audit population
Third-party packages, models, build inputs and locked versions

## Test procedure
Reconcile the release inventory with declared sources, integrity records and the approved maintenance policy.

## Evidence
Component inventory, source hashes and exception records

## Timing
New or replaced third-party dependency

## Independence and disposition
Confirm scope, criteria and separate builder/reviewer identities. Record actual observations, evidence references and limits. Do not infer a pass from missing evidence. Assign severity, owner and due date. Retest independently; escalate unresolved critical/high findings.

## Advanced role coordination (2.0)
Receive the original brief and TaskFusion outline from the Angel coordinator. Agree the acceptance evidence before work. Execution specialist produces the named deliverable; verification specialist tests it against the original brief. Escalate conflicts, absent evidence, unsafe actions or failed checks to ARCH-F6. Never invent evidence or self-certify. Complete the applicable competency exercises and record independent reviewer decisions.
