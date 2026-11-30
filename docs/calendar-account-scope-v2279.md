# Account calendar separation and accountant navigation (v2.279)

Personal calendar events remain scoped to the authenticated account, company, and session. The accountant calendar no longer projects dealership-wide dealer vehicle dates. Dealer and administrator vehicle dates require the current account's complete owner UUID, matching company, verified hydration scope, and current vehicle provenance.

The separation is enforced in the vehicle calendar bridge before rows are projected. Accountant requests return no vehicle snapshot and do not inspect the company vehicle collection. Missing or conflicting provenance produces no vehicle date. The existing company inventory, finance, documents, and dashboard aggregate permissions remain separate from calendar visibility. No stored schedules or vehicle records are rewritten.

Initial login and reload populate the global vehicle collection before cloud readiness, so those objects do not carry the cloud reader's ownership evidence. The calendar instead reads the verified current owner's dataset after readiness, then checks the complete owner UUID, company, vehicle ID, and hydration epoch. An ambiguous owner alias is rejected before reading. The calendar cache invalidates when its identity, loaded scope, dataset revision, or raw dataset changes, preserving newly saved vehicle dates without requiring another login. Authentication and global vehicle loading are unchanged.

The accountant's older `양식지` navigation entry (`contractOffice`) is removed from desktop and mobile menus. The internal document workflow remains available to its existing callers; the company file library `양식지함` (`dealerForms`) remains a separate menu entry.

The scanner settings header exposes the existing Windows connection helper download next to `장치 연결`. It reuses the pinned installer URL and opens a new tab with `noopener noreferrer`. Merely rendering the link or following it does not probe, connect to, or start the local scanner. The controller removes its external helper link when disposed and avoids duplicate links after remounting.

Verification uses synthetic accounts, companies, schedules, vehicles, and scanner responses. No operating calendar is modified and no installer or physical scanner is executed.
