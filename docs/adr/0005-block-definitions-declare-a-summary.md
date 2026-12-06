---
id: ADR-0005
title: A block definition declares a summary, not a component
status: accepted
date: 2026-12-05
owner: Rodrigo Collins
guards:
  - tooling/fitness.contract.test.ts
---

# ADR-0005. A block definition declares a summary, not a component

## Context

Chapter 2 gave `defineBlock` a `component`: a framework-free function of the props, typed from
the schema. Chapter 3 moved the views to `packages/blocks-react`, one Server Component per block,
and `component` stayed behind, returning `unknown`. Its only reader, the MCP preview of chapter
12, cast it to a function and turned its answer into a string to show a line of text. The three
blocks wrote it as exactly that, a text summary; the hero's comment said so ("Framework-free on
purpose: the React view lives in packages/blocks-react").

A name that says something else than what the code does is a cost every reader pays, and an
agent pays it with full confidence: asked to add a block, it reads `component` and writes JSX.

## Decision

The field is `summary: (props) => string`, migrated by expand and contract (ADR-0004):

- Expand: `defineBlock` accepts both, derives `summary` from a `component` (as text), refuses a
  block that declares both (`DUPLICATE_SUMMARY`) and a summary that is not a function
  (`INVALID_SUMMARY`). `deprecatedFieldsOf` names the deprecated fields of a definition and of
  every version it migrates from.
- Report: `admitRemoteBlocks` reads a remote's `component` and keeps it on the admitted copy;
  the page builder logs `[remote-deprecated] <remote> <type>@<version> sends component` once per
  composition.
- Count: `block-component` in `tooling/fitness.ts`; migrate with
  `npm run codemod -- block-summary`.
- Contract, in two steps: the types drop `component` when the count is 0; `defineBlock` and
  `admitRemoteBlocks` stop reading it after 30 days in which no composition of a deployment
  logs `[remote-deprecated]`. A composition is built once per server process, so a process that
  lives 30 days logs once: the line has to be counted where the logs are kept, per process
  start, or the exit cannot be read.

## Consequences

- The MCP preview reads `summary` with no cast.
- A remote team can upgrade on its own schedule: its blocks keep their summary meanwhile, and
  the host knows they have not moved.
- The run-time half of the contract waits on a log that only a running deployment produces.
  This repository has none, so that step stays in "Planned" with its condition.
