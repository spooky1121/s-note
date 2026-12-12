# Shared vehicle status (v2.343)

Received vehicles with live `edit` or `all` authority can change between `판매중`, `계약중` and `판매완료` from the purchase list or shared detail. Native owner/admin authority uses the existing server membership checks. Read/delete-only grants remain read-only for status; trashing, sale cancellation and reopening a completed source sale remain separate owner workflows.

The existing dropdown and confirmation dialog are reused. Sale completion requires an actual sale date and positive actual price. The shared operation writes only its strict status bundle through a dedicated action, with source-dataset revision and invitation-version checks. It does not copy the vehicle into the recipient's inventory. The original owner's dataset and existing notification/realtime paths receive the change. A sold vehicle leaves the received active list and appears in its original owner's sold inventory.

Unrelated detail drafts survive nonterminal status changes. Sale completion is blocked while that drawer has unsaved edits; the user saves those edits explicitly first. The pending operation freezes conflicting controls and rejects stale actor/role/route/grant replies. It never silently auto-saves or discards an unrelated draft.

## Server migration

[Forward SQL](../supabase/migrations/20261212052856_shared_vehicle_status.sql) extends the existing RPC's private implementation without opening a new public endpoint or broadening generic edit fields. Server checks enforce exact bundle keys, real calendar dates, purchase-date ordering, positive integral won up to ₩1T, source-unit conversion and a server-derived Seoul contracting date.

Private helpers finalize eligible inventory interest using the original owner's rates, company fallback and matching prior snapshot, following the existing Money/InventoryInterest calculation and wire format. Caller-supplied finance fields are rejected; unavailable/malformed financial configuration is preserved. Principal, accounting ledgers, unrelated costs, source customers and sharing grants are not overwritten. Authority is checked again after rate-row waits. Helpers remain revoked from API roles.

## Verification and deployment

Focused SQL tests exercise actual PostgreSQL/RLS against synthetic users, both permission and revision conflicts, invalid sale bundles, safe response fields, source data preservation, notification behavior, reapply/rollback and parity with the actual JavaScript financial calculators. Focused Chromium tests cover PC/mobile, list/detail, dirty inputs, stale replies and native/invitation authority, plus the owned-vehicle dialog regression. No operating vehicle is modified as a test.

Deploy after SQL/browser/security review and a successful S-NOTE Pages preview: apply the migration, verify installed function hashes/ACLs/security-advisor delta, then merge and verify production Pages and public asset markers.

## Rollback

The [matching rollback](../supabase/rollbacks/20261212052856_shared_vehicle_status.sql) restores the previous RPC implementation. Existing vehicle status/sale facts and generated financial snapshots remain stored; no vehicle/customer/ledger rows are deleted. Revert the frontend as needed. The v2.342 document permission boundary remains edit/all. Do not undo real sales or erase their facts to roll back code.
