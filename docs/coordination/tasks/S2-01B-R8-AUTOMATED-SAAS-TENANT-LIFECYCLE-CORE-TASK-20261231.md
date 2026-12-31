# S2-01B-R8 — Automated SaaS Tenant Lifecycle: CORE correction and continuation task

**Date:** 2026-12-31  
**Target branch:** `Coordination` only  
**Baseline:** `aff3aabdd985db6c687edd4a46a25fd9bf9a6ae7`  
**Type:** documentation/planning task; no implementation authorization

## 1. Objective

Review and correct the S2-01B architecture and continuation plan so that it implements this non-negotiable principle:

> The platform must scale customer management automatically; it must not require manual human approval for every new Tenant, Workspace, or user.

The SaaS customer population is open-ended. A finite internal platform governance process must not be confused with tenant lifecycle operations.

## 2. Required separation of responsibilities

### 2.1 Internal platform governance

D1–D10 are decisions about platform-wide contracts, security policy, data authority, database topology, Outbox delivery, operational controls and rollout. Identify which decisions genuinely require approval by accountable internal platform roles, and what evidence/reviewer conclusions are required. These approvals occur at the platform or policy boundary, not once per customer.

### 2.2 Automated tenant operations

Ordinary Tenant, Workspace and user lifecycle must run through product workflows and machine-enforced policy without central human approval per customer or user. Design for:

- idempotent Tenant provisioning and onboarding;
- automatic Workspace creation/mapping and user provisioning;
- delegated Tenant administration with strictly tenant-scoped permissions;
- canonical identity, Tenant ownership, Workspace ownership and membership enforcement;
- automated role changes, revocation, suspension and lifecycle fencing;
- durable audit, reconciliation and safe recovery from retries, crashes and ambiguous outcomes;
- policy-driven quotas, limits and risk gates, with narrow audited exception paths;
- no dependence on platform operators for routine customer administration.

Human intervention is reserved for platform-wide policy decisions, exceptional security/support cases, break-glass operations and explicitly controlled platform rollout gates. An automated fail-closed response to stale, ambiguous or unavailable authoritative state is a system safety control, not a per-customer approval workflow.

## 3. Required review of S2-01B

Revisit the current R1–R4 blockers, D1–D10 decisions, Schema Foundation, R4 closure plan, R5 register, R6 request package and R7 contact tracking plan. Correct any wording or acceptance criteria that could imply manual approval, named customer contacts, customer deputies, per-customer communication channels or per-customer deadlines as prerequisites for normal SaaS operation.

Preserve the distinction:
- R5–R7 concern internal platform decision governance only;
- customer Tenant administrators and end users are governed by platform authorization and delegated tenant-scoped controls;
- do not create or maintain a per-customer human approval/contact roster as an architectural dependency.

## 4. Technical work required in the revised plan

For each R1–R4 blocker, provide:
1. exact current repository evidence and its source path/symbol/schema reference;
2. proposed correction and impacted components;
3. automated lifecycle behavior and trust boundaries;
4. concurrency, idempotency, retry and ambiguous-COMMIT handling;
5. tenant isolation and cross-tenant negative tests;
6. revocation/fencing and stale-state behavior;
7. operational observability, reconciliation and recovery;
8. dependencies, unresolved owner decisions and external evidence still required;
9. measurable acceptance criteria and separate PG16/PG17 fault-test cases.

Explicitly assess unbounded tenant/user cardinality, hot-tenant contention, per-tenant data isolation, indexes and query shape, bounded resource usage, worker fairness/backpressure, noisy-neighbor controls, provisioning throughput and recovery at scale. Do not claim infinite physical capacity; define scalable architecture, configurable capacity limits and tested operating envelopes without a manual approval step for every new customer.

For D1–D10, classify each item as:
- **platform owner decision** — requires an accountable internal platform decision;
- **system policy/contract** — once approved at platform level, enforced automatically for all applicable tenants;
- **tenant-scoped delegated action** — performed by an authorized Tenant administrator or automated workflow;
- **exceptional operator action** — narrowly scoped, audited and not part of routine onboarding.

Do not turn system policy into a per-Tenant approval requirement.

## 5. Deliverables

Publish on `Coordination`:
- a corrected, sequenced R1–R4 blocker-closure plan;
- a D1–D10 classification matrix with decision authority and automated enforcement behavior;
- a revised technical task breakdown with dependencies and implementation boundaries;
- PG16/PG17 test matrix, including multi-tenant isolation, concurrent provisioning, idempotency, revocation, crash/recovery, reconciliation, noisy-neighbor and scale-envelope tests;
- measurable acceptance criteria and a clear list of remaining evidence gaps/blockers;
- a concise change log identifying which earlier statements were corrected and why.

Separate repository-confirmed facts, proposed design, and unverified production/infrastructure assumptions. Do not claim that production topology, external systems, operational ownership or deployed behavior has been verified unless evidence is actually collected.

## 6. Status and authorization boundaries

This is a planning/correction task only. Do not modify application code, SQL/DDL, migrations, tests, CI/workflows, runtime flags, deployment configuration or databases. Do not activate workers, replay events, access customer data or claim tests have passed.

Publish documentation only in the existing `Coordination` branch. Do not create branches or PRs. Do not change `main`, CORE implementation branches or Issue #174. Do not close or downgrade AUDIT-008/009. Customer-data admission remains NO-GO. R1–R4 remain OPEN/BLOCKER until implementation and required evidence are independently demonstrated. Implementation remains NOT AUTHORIZED pending separate explicit scope authorization.

## 7. Completion report

Report the exact Coordination commit and changed paths; summarize the architectural corrections; show the D1–D10 classification; list automated lifecycle guarantees and measurable tests; distinguish completed repository review from unverified production assumptions; and state all remaining blockers and authorization boundaries.