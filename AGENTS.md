# AGENTS.md

Context for AI agents working in this repository.

## Project

TaskFlow — a Kanban-style team task/project management app, specified as a
reference project for evaluating an autonomous coding agent end-to-end
(requirements → design → build → deploy).

## Document pipeline (order matters)

1. `docs/requirements/01-requirements.md` — the seed artifact. It must stay
   self-contained: it defines *what* the system must do, not *how*. It
   should never reference ADRs, the TDD, or the feature decomposition by
   name/ID, since those documents don't exist yet when it's authored — they
   are produced from it.
2. `docs/design_document/02-technical-design.md` and `docs/ADRs/ADR-00X-*.md`
   — created together from the requirements doc. The TDD maps FR/NFR IDs to
   services/data/architecture; ADRs record individual technical decisions
   and may depend on each other (see each ADR's `Depends on:` line).
3. `docs/decompostion/05-feature-decomposition.md` — created from the
   requirements doc + TDD + ADRs. Breaks the system into dependency-ordered,
   agent-buildable capabilities (OpenSpec input).
4. `openspec/` — each capability from the feature decomposition becomes an
   OpenSpec change under `openspec/changes/<change-id>/`, then gets archived
   into `openspec/specs/` once implemented. See `openspec/config.yaml`.

Later documents may freely reference earlier ones (by FR/NFR ID or ADR
number). Earlier documents must not reference later ones.

## Layout

- `docs/requirements/` — business & functional requirements
- `docs/design_document/` — Technical Design Document (TDD)
- `docs/ADRs/` — Architecture Decision Records
- `docs/decompostion/` — Feature Decomposition (OpenSpec input) — note the
  folder name is spelled without the second `o` in "decomposition"
- `openspec/` — spec-driven change proposals and archived specs
- `mockup/` — standalone HTML frontend mockups (not the real frontend)

## Conventions

- FR/NFR IDs (e.g. `FR-1.2`, `NFR-5`) are stable identifiers used for
  traceability across documents — don't renumber them.
- ADRs cross-reference each other via `Depends on:` and `Related
  requirements:` header fields.
