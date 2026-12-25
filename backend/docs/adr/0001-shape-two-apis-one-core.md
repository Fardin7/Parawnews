# ADR 0001: Two APIs on one shared core

Status: accepted (2026-12-23, plan approved by Fardin)

## Context
The panel writes unpublished stories and protects journalists and sources. The public site only reads published content and
gets far more traffic. A small team has to run both.

## Decision
`ParawNews.Core` (rules, no web, no database), `ParawNews.Data` (EF Core), and two thin hosts: Admin.Api and Public.Api.
The Public API registers neither repositories nor editorial services; a test proves that they do not resolve there.

## Alternatives
- **One API with two route groups:** less to deploy, but one wrong attribute could show a draft to the public, and both parts
  share one attack surface and one scaling unit.
- **Separate services with their own data and messages between them:** more isolation than a small newsroom needs, and
  much more to run.

## Consequences
- Two deployments, one code base; each can be placed on its own network and scaled alone.
- Both share a database schema: a schema change has to suit both.
- In-memory data is not shared between the two processes (open question 4).
