# Registration, sales documents and customer management — v2.346

Registration OCR now separates the format code (`registrationFormat`) from the manufacturing month (`manufactureYearMonth`, `YYYY-MM`). Manufacturing month is independent of model year/first registration. New/detail/OCR forms, empty-field filling, selected conflict replacement and authorized shared updates preserve this distinction. Existing combined values are not bulk rewritten. Uploaded registration originals use the existing image viewer with an upload/actor/navigation guard.

Sales link submissions use the customer's actual required privacy consent for the signed receipt. Previously saved false, unfinished, cancelled or missing consent is not converted to yes. Unselected children/business choices default to none/cash; explicit choices remain. The request/address guidance is simplified. Contract/receipt toolbars use print, download, close in one right-aligned row.

Customer panels provide their own search, sort and list/card controls. Sales rows omit the resident-number column and open one confirmation-records dialog for saved contract/receipt access. Purchase confirmation records have a separate recoverable trash view. Archiving does not revoke an issued link or erase signed records; existing expiry/revoke behavior remains separate. Archive state changes use current owner/company authorization and version CAS; polling replaces a verified bounded page prefix atomically.

Settings call the existing company stamp a corporate seal and add a distinct `companyNameplate` asset. Existing office stamp, seal, logo and document consumers retain their kinds. The diagnostic taxonomy card is removed from automatic loading; Bravi catalog integration remains. The navigation label is `설정.휴지통`. Search is centered in the desktop workspace header; mobile keeps its menu/search row. Parking looks like text until focus. Mobile vehicle rows omit the more-actions button and purchase date, with status on the right.

## Database changes

Apply in filename order after the tested Pages preview passes:

1. [Purchase customer archive](../supabase/migrations/20261212112613_purchase_customer_archive.sql): additive archive metadata and guarded list/archive RPCs; signed records, statuses and tokens remain intact.
2. [Shared vehicle manufacture month](../supabase/migrations/20261212112614_shared_vehicle_manufacture_month.sql): one validated shared read/edit field; existing status, ownership and financial rules retained.
3. [Company nameplate asset](../supabase/migrations/20261212113507_company_nameplate_asset.sql): extend two media constraints and two restrictive metadata policies. Storage policies, grants, helpers and the private bucket remain unchanged.

Compare current function/constraint/policy hashes with the inspected baseline before applying. Afterwards verify function bodies, grants, RLS, policy/constraint hashes, private bucket configuration, migration history and security-advisor delta. Production verification uses metadata reads, not real customer or financial mutations.

## Validation and rollback

Focused synthetic tests cover OCR parsing/runtime, native/shared registration persistence, consent/defaults and the actual public submission path, customer archive/API/PostgreSQL isolation and CAS, nameplate metadata/Storage authorization, document print/download handlers, and responsive layouts. No real Vision request, SMS or production business write is used as a test. Physical iOS/Android devices remain untested. The legacy full customer wizard still assumes that the hidden mobile A4 source signature is visible; the explicit critical-flow mode and focused visible receipt/mobile-document tests cover the changed paths.

Revert the web commit first if necessary. The matching SQL files in `supabase/rollbacks/` retain all archive metadata, signed records, vehicle JSON and image objects. Nameplate rollback disables new nameplate insertion while retaining additive constraints and admin delete protection, so stored nameplates do not become invalid or lose protection. Reapply forward migrations to restore the feature. No new paid service or runtime dependency is added. The separate Google Calendar draft is excluded.
