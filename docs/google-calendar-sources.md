# Google Calendar: actual source dates and compatibility

This matrix is based on the current S-NOTE source, not on proposed business fields. The integration adds calendar records and mappings; changing a Google business event never changes a vehicle, contract, customer record, finance record or ledger. It saves a calendar override or suppression instead. Existing operating data is not reset.

## Supported topics

| Topic key | Existing source | Meaning and required condition | Default Google title |
|---|---|---|---|
| `personal` | `snote_schedule_private.events`: `event_date`, `end_date`, `event_time`, `title`, `notes`, `recurrence` | The user's own explicit personal/custom schedule. `end_date` includes the final day of **each occurrence**, not the end of recurrence. | User title, with practical identifier redaction |
| `car_purchase` | Own `public.zc_datasets`, dataset `cars`, car `purchaseAt` | A valid recorded **actual purchase date**. It is not a separate purchase-planned or vehicle-pickup date. | `[매입] {model} 매입일` |
| `car_contract` | Own car `contractAt` | A valid recorded contract transition date, only while `status === '계약중'`. A legacy contracting car without a date stays undated. | `[계약] {model} 계약 일정` |
| `car_sale` | Own car `soldAt` | A valid recorded sale date, only while `status === '판매완료'`. A sale date does not prove the customer's actual handover date. | `[판매] {model} 판매일` |
| `customer_handover` | Own `public.zc_customers.payload.contractData['ct-delivery']` | A strict valid `YYYY-MM-DD`, explicit `contractSavedAt`, and a matching own car. This field starts blank and means **인도 예정일**. | `[출고] {model} 고객 인도` |

Each topic is individually selectable. Admin/dealer vehicle projections use only that account's own records. The accountant's calendar remains personal-only, preserving the existing separation from dealer business calendars. Operator accounts are not calendar owners.

Canonical source identities are `personal:<schedule UUID>`, `car_purchase:<car ID>`, `car_contract:<car ID>`, `car_sale:<car ID>` and `customer_handover:<car ID>`. Connection/generation scope supplies the full user and company identity, so dates and titles can change without generating new identities. Raw user/company IDs and personal data are not needed in Google event metadata; the worker uses opaque connection/source hashes.

The server supplies an authoritative own-user snapshot with full `ownerId` and `companyId` on every row. The pure model rejects missing or conflicting row provenance, another user's snapshot, another company, and ambiguous duplicate records. Company inventory access elsewhere in the application does not grant access to other employees' private calendars.

### Existing source evidence

* `assets/dealer-scheduler.js`, `vehicleRows`/`vehicleEvents`: the existing vehicle calendar projects only `purchaseAt`, contracting `contractAt`, and sold `soldAt`, with date validation and duplicate ambiguity checks.
* `snote-app-core.js`, `snote256VehicleStatusPatch`: a real transition into contracting records the current Seoul date; existing undated contracting rows are not backfilled.
* `snote-app-cloud.js`, `snoteDealerVehicleCalendarBridge`: strict current user, company, hydration epoch and `carScopes` provenance; accountant does not project company-wide car data into its calendar.
* `index.html`, `ct-delivery` and `ZC75_CONTRACT_FIELDS`: the sale contract input is labeled `인도 예정일`, starts blank, and is saved in the customer's allowlisted `contractData` snapshot.
* `snote-app-core.js`, contract form reset/load: delivery starts empty; sale contract data is loaded for the current owner's customer record.
* `supabase/migrations/20261123150038_dealer_personal_schedule.sql`, `20261126105413_accountant_personal_schedule.sql`, and `20261126151240_personal_schedule_period_recurrence.sql`: private owner-scoped schedules, accountant support and the five existing recurrence modes.

## Requested topics without an existing scheduling date

These are explicitly unavailable rather than populated with inferred or fabricated dates. The user can still create a personal/custom schedule with an explicit date.

| Requested automatic topic | Why it is unavailable |
|---|---|
| Vehicle purchase planned date | `purchaseAt` records purchase, not an independent plan. |
| Vehicle acquisition/pickup planned date | No separate saved appointment field exists. |
| Customer visit/consultation | No dated customer appointment source exists. Operator support conversations do not prove a customer visit. |
| Title transfer planned/confirmation | No field proves a legal transfer appointment or completion. `transferRegistration` is explicitly unavailable in the existing home projection. |
| Merchandising/repair/polish/bodywork | Existing repair rows and vehicle cost fields record memo/amount, not job dates. |
| Inventory finance interest payment due | `inventoryStartedAt` or `purchaseAt` is an interest calculation start, not a billing due date. |
| Inventory finance maturity | No saved loan maturity date or contractual duration exists. |
| Long inventory review | The existing 90-day flag is a calculated inventory status; no review appointment is saved. The integration does not invent `purchaseAt + 90 days`. |
| Advertisement expiry | Encar `verifiedAt`/`priceCheckedAt` are lookup timestamps, not expiry dates. Customer SMS-link `expiresAt` is unrelated. |

Important false date sources:

* `assets/contract-office.js` `createDraft` initializes `contractDate`, `depositDate`, `copyDate`, `transferDate` and `deliveryDate` to today. These document defaults do not establish business appointments, handover completion, or legal transfer confirmation.
* The customer receipt preview initializes `zc76-delivery-at` from the current date/time when opened. It is not a persisted delivery schedule.
* Sale contract writing/payment dates are document/payment fields. They are not silently relabeled as visits, title transfer, advertising expiry or finance maturity.

## Event values and timezones

The pure adapter is `functions/_shared/google-calendar-model.mjs`; it performs no network, authentication or database operations.

* Native personal schedule payloads and v1/v2 RPC contracts stay intact. Rich Google values live in the separate v3 sidecar/mirror.
* An all-day native period has an inclusive `endDate`; Google uses the next date as its exclusive `end.date`. Import reverses this exactly.
* Native timed events historically have no end time. For Google compatibility only, export uses the native `endDate` at the start time plus **one hour**, marks `snoteEndInferred` privately, and leaves the original native event unchanged. Google's `endTimeUnspecified` is response-only: the mirror can retain a received value, but requests never send it and managed hashes exclude it. This display duration is not evidence of a new business date. An explicit rich end time takes priority. If a Google user changes that duration, the model preserves their real end rather than trusting a stale inference marker.
* Native `daily`, `weekly`, `monthly` and `yearly` series remain unlimited. `endDate` is never emitted as `UNTIL`.
* Native month-end recurrence clamps to the last valid day. A day 29–31 exports `FREQ=MONTHLY;BYMONTHDAY=28,...,{day};BYSETPOS=-1`. A Feb 29 yearly series exports `FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1`.
* Arbitrary Google `RRULE`/`RDATE`/`EXDATE`/`EXRULE`, exact timestamp instants, IANA timezones, `recurringEventId` and `originalStartTime` remain separate from the five native recurrence values. They are not flattened into `daily`/`weekly` guesses. Google instance expansion supplies bounded authoritative ranges to the new cache; the local helper does not guess arbitrary recurring instances.
* Google instances are displayed in `Asia/Seoul`, with source start/end instants and recurrence zone preserved. The converter rejects impossible DST wall clocks and handles non-hour timezone offsets and half-hour DST transitions. JavaScript date precision is milliseconds.
* Google cancellation tombstones can omit content. They do not cause invented titles or dates.
* Read-only Google instance identity fields are preserved in the mirror but omitted from Google mutation bodies.

The canonical import is `{event, extended, hash}`. Legacy `event` values respect old title/notes/time limits; the private sidecar retains sanitized full text, all-day state, exact start/end timestamps, rich reminders, recurrence, and minimal original scheduling fields. `displayTimeZone` explicitly records Seoul display time separately from the source timezone. An edit to visible KST fields clears stale exact timestamps; it does not reinterpret a displayed Seoul clock as a New York clock. Changed legacy title/notes also take priority over an old rich text projection. This prevents an old payload from silently truncating or overriding a later Google round-trip. The original full Google resource, attendees, organizer, creator and conference data are not stored by this adapter.

## Privacy, hashes and links

Business event construction allowlists model, actual scheduling date and topic only. It never reads a customer contact, address, identity number, account, purchase/sale amount, or margin. Plates and money accidentally included in a model string are redacted. Customer snapshots contain only the handover date/save marker plus opaque source identity and scope.

Personal notes and location are excluded from outbound payloads by default and require separate explicit user preferences. Business descriptions/locations stay omitted even if those personal preferences are enabled. Text redaction covers recognizable Korean identity numbers, phone numbers, vehicle plates, email addresses and explicitly labeled account numbers where practical; it is not a guarantee of detecting every possible personal detail. Users should avoid putting confidential information into calendar titles.

Semantic SHA-256 hashes compare only managed calendar fields. IDs, ETags, update timestamps, source links and arbitrary private metadata do not change that hash. Notes/location participate in outbound comparisons only when the same privacy option is enabled on both sides. A separate sanitized full remote snapshot detects actual Google edits. Import applies only those changed fields: a Google date-only edit cannot erase notes/location kept private in S-NOTE, an outward redacted note echo cannot replace the original private note, and an unchanged native recurrence does not become a custom Google recurrence. ETags are opaque equality tokens, never lexically ordered. Concurrent revision/ETag changes can be reported as conflicts rather than overwriting the other side.

Links use only `https://s-note.kr` or `https://s-note.pages.dev` with generic `/#page=dashboard` or `/#page=buy`; no plate, customer data, token, or price is included. Existing login and role checks still apply. Existing routing does not support a vehicle-specific authenticated deep link; this integration does not invent an unguarded one. See `snote-app-core.js`, `snotePageFromLocation`, `snotePageAllowed` and history routing.

## Android compatibility and verification limits

The separate native Kotlin checkout is based on an older web business schema. Its `WebVehicleMapper` clones original JSON before changing known fields, and `CloudRepository` writes against original records and dataset revision. The Google integration therefore leaves existing vehicle JSON and dataset RPCs unchanged and adds private calendar tables/RPCs instead.

That Android checkout has no current personal scheduler/Google OAuth feature or browser deep-link handler. Preserved data contracts are not a claim that native Google linking or real-device behavior has been tested. Native OAuth would require a later external-browser/Custom Tabs flow; Google authorization should not be embedded in a WebView.

`tests/google-calendar-model.test.cjs` uses synthetic accounts/data only. It covers source scope, real-date filtering, privacy, UTC/KST and DST, inclusive periods, inferred end metadata, native recurrence export, arbitrary Google recurrence/instances, rich round-trips, field-mask hashes and conflicts. Real Google credentials, actual OAuth, Google acceptance of outbound payloads and Android device behavior require deployment configuration and are not represented as successful live tests.
