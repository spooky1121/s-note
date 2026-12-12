# Monthly settlement and customer list (v2.344)

The settlement statement now follows operating revenue/expense and shows dealer deposits, operating revenue, total income, operating expenses and final settlement. It reuses the existing calculator: `dealerIncome + revenueIncome - expense`. Hidden opening/adjustment/finance fields remain intact and are not relabelled as operating settlement. Normal saved-success copy is omitted on screen and print; pending, invalid, conflict, recovery and error notices remain.

## Registered dealers and unit fees

The parent reads one bounded current-company native car snapshot and one active dealer/admin directory. Purchase counts use actual purchase dates; sold counts require completed status and the actual sold date in the selected month. Received-share projections are not counted again. Incomplete dates/read failures do not manufacture zero counts or overwrite prior entries. Stable member row IDs and unambiguous legacy names retain existing fees/memos; inactive historical rows remain.

The gear beside dealer deposits opens exact-month unit settings. Configured buy fees use purchase count; sell and yard fees both use sold count (the user-confirmed yard basis). Null/unset rates or unknown counts preserve manual amounts; explicit zero remains zero. Verified derived cells are read-only; unconfigured/manual cells remain editable. Incoming source updates wait while raw inputs, focus, recovery, conflicts or pending saves need preservation. Workbook persistence still uses its existing CAS protocol and JSON model.

[Rate migration](../supabase/migrations/20261212061352_monthly_dealer_unit_rates.sql) creates a closed private company/month rate store. Current active administrator/accountant membership, expected company/user, bounded amounts, historical UUID preservation and version CAS are checked server-side. Public invoker RPCs are authenticated-only. Rates are not inherited silently into a different month. The [rollback](../supabase/rollbacks/20261212061352_monthly_dealer_unit_rates.sql) disables access while retaining all rate records and existing workbook data.

## Exports and compact customers

CSV remains available. The lazy XLSX writer exports styled tables, cached formulas and a matching settlement statement without a new runtime library. Confirmed per-car rates add a `단가 설정` sheet and guarded cross-sheet formulas (buy uses purchase count; sell/yard use sold count). Unconfirmed/manual cells remain literal values. User text is typed text, not executable formulas; mismatched products reject export. Source-status notes survive export. Customer sales rows use aligned desktop columns with an internal scroll area and pinned actions; mobile rows preserve full text and usable controls. No customer business/privacy logic changes.

## Validation and rollout

Focused tests cover source/company/month isolation, CAS/error recovery, dealer identity/unknown counts, financial null/zero rules, rate dialog and unsafe/stale messages, XLSX ZIP/XML/formula caches, compact customer actions, and responsive layouts. Workflow tests use synthetic data and intercepted APIs. No real customer or accounting entry is changed as a test.

After local tests and independent review, verify the S-NOTE Pages preview, apply the rate migration and read back function/ACL/RLS checks and security-advisor delta, then merge and verify production assets. Reverting UI/using the rollback retains financial source records. The Google Calendar draft is not part of this release.
