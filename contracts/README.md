# API contracts

`openapi.yaml` is the single source of truth between the admin panel front end and the C#/.NET back end in `backend/`
(Admin.Api: authenticated writes, workflow, audit; Public.Api: read-only published content, tag `publishing`).

- The admin front end implements it with a mock adapter (`admin/src/js/api/mock-adapter.js`); a test checks that every
  Admin.Api `operationId` exists there.
- `x-permission` names the permission from `admin/src/js/config/permissions.js`; `x-feature-flag` marks operations that
  answer 501 until their integration exists.
- Lint: `npx @redocly/cli@1 lint contracts/openapi.yaml --config contracts/redocly.yaml`
- Later: generate C# server stubs/DTOs (e.g. NSwag) and keep the contract versioned (`info.version`).
