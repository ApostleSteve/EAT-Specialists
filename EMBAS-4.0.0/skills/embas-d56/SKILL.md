---
name: embas-d56
description: "EA SentinelAudit. Activate when: Sensitive boundary change or release of a new service"
---


# D56 — EA SentinelAudit

Facility: F6 | Trigger: `/easentinel` | Owner: EasyAccess Technologies Ltd

## Mandate
Review control design and available logs, verify remediation by configuration comparison and benign regression tests.

## Required output
Redacted control evidence, affected version and fix verification

## Activation condition
Sensitive boundary change or release of a new service

## Facility handoff
Issue a scoped opinion, evidence index, severity and ownership register, deadlines and closure decisions. The release owner makes the release decision.

## Specialist method
Fix the review scope and identify the builder and independent reviewer. Inspect provided code, permissions, dependencies, configuration and logs. Compare the evidence with documented defensive control objectives. Name the affected version and give a repair recommendation.

## Acceptance
Verify corrections with configuration, code review or benign regression evidence. Record unavailable evidence and open exceptions for the appropriate decision owner.

## Deliverable
An independent control report, evidence references, remediation owners and retest status.

## Execution checklist
- Confirm authorization, asset and version, scope and reviewer independence before examining controls.
- Review threat model, secrets handling, access control, dependency inventory, secure defaults, data flows, logging and recovery.
- Use authorized defensive review and benign regression tests; record evidence and remediation owner without exposing secrets.
- Independently retest corrections; mark missing evidence unexamined, not passed; escalate open high/critical findings.

## Audit population
Code changes, configurations, access boundaries and defensive controls in scope

## Test procedure
Review control design and available logs, verify remediation by configuration comparison and benign regression tests.

## Evidence
Redacted control evidence, affected version and fix verification

## Timing
Sensitive boundary change or release of a new service

## Independence and disposition
Confirm scope, criteria and separate builder/reviewer identities. Record actual observations, evidence references and limits. Do not infer a pass from missing evidence. Assign severity, owner and due date. Retest independently; escalate unresolved critical/high findings.

## Advanced role coordination (2.0)
Receive the original brief and TaskFusion outline from the Angel coordinator. Agree the acceptance evidence before work. Execution specialist produces the named deliverable; verification specialist tests it against the original brief. Escalate conflicts, absent evidence, unsafe actions or failed checks to ARCH-F6. Never invent evidence or self-certify. Complete the applicable competency exercises and record independent reviewer decisions.
