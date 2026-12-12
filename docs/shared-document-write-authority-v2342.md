# Shared quotations and sales workspaces (v2.342)

Received vehicles use the existing recipient-owned `sc:` customer/contract workspace. Vehicle-owner company details and the owner's registered vehicle/transfer receiving accounts are retained; the acting dealer remains the contact. Document-only steps do not change source inventory/status or source customer records. The existing authorized save of deliberately edited detail fields still runs before opening a document workspace.

| Live authority | Quotation / sales progress |
| --- | --- |
| Accepted `edit` or `all` invitation | Allowed with the exact invitation ID and version |
| `read`, delete-only, pending, revoked, inactive | Denied |
| Same-company native owner or administrator | Allowed after server membership verification |
| Ordinary colleague or another company claiming native access | Denied |

Native responses require `nativeAccess: true`, `access: null`, and matching source/recipient company. Invitation responses retain their UUID/version ticket. The browser pins the actor, role, route, opening, source tuple and workspace ID; the server rechecks live authority on every access. Delayed replies cannot attach a different vehicle or restore an expired workspace.

## Database change

[Migration](../supabase/migrations/20261212025226_shared_document_write_authority.sql) adds `access_kind` to the existing private context table, defaults previous rows to `invitation`, permits null invitation fields only for native contexts, and enforces unique native identities. It tightens document permission to `edit`/`all`. Private-table RLS and ACLs remain closed; existing authenticated invoker wrappers remain unchanged. The internal native predicate uses stored-recipient membership so existing server-side customer-intake and RLS callers continue to work.

Deployment order: validate local SQL/browser tests and the Pages preview; apply the migration; verify the permission matrix, constraints, function ACLs and security-advisor delta; then merge and verify the S-NOTE production Pages build. No Google Calendar migration is included.

## Verification

`NODE_PATH=/workspace/work/deps/node_modules node tests/shared-document-write-authority.sql.cjs` executes actual PostgreSQL functions/RLS against synthetic accounts. Cases cover both authority types, read/delete denial, forged null access, company/user isolation, permission changes, bank projection, customer/intake separation, migration reapplication and rollback. Browser tests exercise quotation and sales entry, source banks/company, acting dealer, native response validation and stale asynchronous replies. No real customer submission, SMS or provider operation is part of these checks.

## Safe rollback

Use the [matching rollback SQL](../supabase/rollbacks/20261212025226_shared_document_write_authority.sql) before reverting the frontend. It restores invitation-only context functions while retaining the stricter `edit`/`all` rule. Native contexts and associated customer rows, the additive column/index, and all source data remain stored; native workspace access is disabled until this migration is reapplied. Do not restore the earlier read-permitted helper or delete native rows to roll back.
