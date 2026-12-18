# Enterprise Core D1 schema — local validation record

Date: 2026-12-19  
Branch: `feat/enterprise-core-foundation`  
Schema: `docs/architecture/ENTERPRISE-CORE-D1-SCHEMA-DRAFT.sql`

## Scope

The SQL draft was exercised against a local in-memory SQLite database using SQLite 3.46.1 with foreign-key enforcement enabled. This is a schema smoke test only. It is **not** a Cloudflare D1 deployment, D1 API integration test, Worker HTTP test, or production-readiness sign-off.

## Results

| Check | Result |
|---|---|
| SQL schema parses and creates all tables/indexes | PASS |
| One person can have employment records in two companies | PASS |
| Same employee number can be used in different companies | PASS |
| Duplicate employee number within one company is rejected | PASS |
| Organization unit cannot use a parent from another company | PASS |
| Employment cannot reference an org unit from another company | PASS |
| Employment cannot reference a manager employment from another company | PASS |
| Employment can reference a manager employment in the same company | PASS |

## Security notes

- `UNIQUE(company_id, employee_number)` enforces the approved employee-number scope.
- Composite foreign keys scope org-unit and manager relationships to the same company.
- D1/SQLite does not provide application row-level security. Every Worker read/write must still authorize the actor's company scope server-side.
- The draft's `account_links` table is not permission to auto-link existing Firebase or internal accounts. Linking requires a separate verified and audited workflow.

## Still required before D1 Preview acceptance

1. Create a separate D1 database for Preview; do not point the Worker at production data.
2. Apply the reviewed schema in Preview and inspect the resulting D1 schema.
3. Repeat the uniqueness and cross-company integrity tests against D1 itself.
4. Add Worker binding/configuration only after the database ID, migration strategy, and rollback path are confirmed.
5. Implement company-scoped Worker APIs and test 401/403/404/409 behavior, cross-company reads, writes, pagination, and concurrent duplicate employee-number requests.
6. Test backup/export and restore into a separate disposable database.
7. Keep production `[vars]`, production bindings, existing KV keys, and existing Durable Object migrations unchanged until a separately approved release plan.

No D1 database was created, no D1 binding was added, and no migration was applied in this stage.
