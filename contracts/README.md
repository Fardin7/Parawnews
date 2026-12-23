# API contracts

`openapi.yaml` is the single source of truth between the admin panel front end and the C#/.NET back end in `backend/`
(Admin.Api: authenticated writes, workflow, audit; Public.Api: read-only published content, tag `publishing`).

- The admin front end has two adapters for it: a mock (`admin/src/js/api/mock-adapter.js`; a test checks that every operation exists) and a client
  generated from this file (`npm run client` in `admin/`; a test checks that it is up to date).
- The Admin API is compared with it by tests: same operations, addresses and permissions, and every tested request and answer fits the schemas.
- The Public API is compared with it in the same way (tag `publishing`); `parawnews/build-live.mjs` reads it.
- `x-permission` names the permission from `admin/src/js/config/permissions.js`; `x-feature-flag` marks operations that
  answer 501 until their integration exists.
- Lint: `npx @redocly/cli@1 lint contracts/openapi.yaml --config contracts/redocly.yaml`
- Raise `info.version` with every change.
