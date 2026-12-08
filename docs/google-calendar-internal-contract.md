# Google Calendar internal contract · v2.321

This is an additive integration. Existing `snote_schedule_list`, `list_v2`, `save`, and `delete` signatures, response shapes, ownership rules and CAS revisions remain available. Existing `endDate` is the inclusive end of **one occurrence**, never an RRULE UNTIL date. Native monthly/yearly recurrence retains its original anchored month-end clamp.

## Database boundary

Private schema: `snote_google_calendar_private`. Tables: `connections`, `account_calendars`, `oauth_states`, `event_details`, `schedule_exceptions`, `event_mappings`, `sync_state`, `sync_queue`, `sync_logs`, `webhook_channels`, `instance_cache`, `instance_ranges`. All are RLS-enabled with no direct anon/authenticated/service-role table grants. Service functions are the only token/state/worker access. Financial/vehicle/customer rows are read-only inputs and are never changed by this integration.

Public invoker RPCs:

* `snote_google_calendar_v1(p_expected_company_id uuid, p_action text, p_payload jsonb default '{}')`: authenticated exact live S-NOTE session + active current tenant membership. Own connection metadata/config only.
* `snote_google_calendar_worker_v1(p_action text, p_payload jsonb default '{}')`: service_role-only grant **and** verified service JWT role. Every connection action checks current active owner, tenant and generation. Background work does not require an old browser session to remain logged in.
* `snote_schedule_list_v3(p_expected_company_id uuid,p_month text)`; `snote_schedule_save_v3(p_expected_company_id uuid,p_event jsonb,p_expected_revision integer)`; `snote_schedule_exception_v3(p_expected_company_id uuid,p_event_id uuid,p_occurrence_id text,p_event jsonb,p_expected_revision integer,p_cancelled boolean default false)`; `snote_schedule_delete_v3(p_expected_company_id uuid,p_event_id uuid,p_expected_revision integer)`.

## User actions

`status` → `{companyId,ownerId,actorRole,connection:null|metadata,conflicts:[],conflictCount,pendingRanges:[]}`. Metadata uses camelCase: `id,generation,revision,googleEmail,calendarKey,calendarId,calendarName,status,enabled,mode,topics,includeNotes,includeLocation,lastSyncAt,lastErrorCode,pendingCount,pendingCalendarId`. No token, ciphertext, state, cursor or webhook secret is returned.

`preferences` accepts `{expectedRevision,enabled,mode,topics,includeNotes,includeLocation}` and returns the same status DTO. Directions: `bidirectional`, `to_google`, `from_google`. Topics: `personal`, `car_purchase`, `car_contract`, `car_sale`, `customer_handover`. Notes/location exports default false. Updating enabled directions/settings invalidates outstanding leases and enqueues one coalesced sync.

`enqueue` accepts `{}` or `{month:'YYYY-MM'}` and returns the status DTO. Month requests an authoritative Google instance-cache range, without inventing recurrence dates. `disconnect` accepts `{expectedRevision}`: stops future sync, invalidates pending OAuth/leases/channels, clears credentials after the service cleanup path, and never deletes S-NOTE/Google calendar events. `conflicts` lists at most 100 safe items and exact conflictCount (pending ranges at most 12); `resolve_conflict` accepts `{mappingId,expectedVersion,resolution:'local'|'google'}` and queues work.

## Service DTO and actions

Cipher envelopes are `{v:1,iv:string,ciphertext:string}`. Encryption/decryption is server AES-GCM; DB only validates bounded envelope syntax. PKCE AAD binds kind/oauth + stateHash/companyId/ownerId. Token AAD binds kind/tokens + connectionId/companyId/ownerId/generation. Opaque hashes are 64 lowercase hex characters. Dates are UTC ISO timestamps; legacy local date/time is Asia/Seoul by default.

`oauth_begin`: `{companyId,ownerId,sessionId,stateHash,browserHash,nonceHash,pkceCipher,redirectUri}` → `{connectionId,companyId,ownerId,generation,revision,expiresAt}`. Reserves a stable connection ID and one-time state without disconnecting an existing working account.

`oauth_consume`: `{stateHash,browserHash}` → `{stateHash,completionToken,companyId,ownerId,sessionId,connectionId,generation,credentialVersion,pkceCipher,nonceHash,redirectUri,connection}`. Atomically consumes the state; revalidates its original exact live auth session. `connection` contains prior googleSub/calendarId/status metadata for generation selection, no plaintext credential.

`connect`: `{stateHash,completionToken,googleSub,googleEmail,tokensCipher,accessExpiresAt,scopes,calendarId?,calendarName?}` → full connection DTO. Same Google subject reconnects preserve generation/calendar/mappings; a different subject increments generation and resets cursor/watch state without deleting old events. The token envelope must use the resulting generation. A consumed state can commit once. `oauth_fail`: `{stateHash,completionToken,errorCode}` marks only that attempt failed.

`claim_jobs`: `{limit:1..5,leaseSeconds:30..120}` → `{jobs:[{connection,leaseToken,queueVersion,reason,attempts}]}`. Connection full DTO is metadata + `companyId,ownerId,googleSub,credentialVersion,tokensCipher,accessExpiresAt,scopes,syncToken,fullResync,pageToken,watch`. Queue versions preserve changes arriving while a worker holds the lease. One active lease per connection.

All following connection worker actions include `{connectionId,generation,leaseToken}`:

* `source_page`: `{after:null|sourceKey,kind?:'personal'|'exception',limit:1..100}` → `{items:[{sourceKey,kind:'personal'|'exception',id,revision,deleted,event,extended,mapping}],nextCursor,hasMore}`. Includes tombstones and changed personal schedules only. `event` is the legacy shape; `extended` is the rich sidecar. Mapping is null or the DTO below.
* `business_snapshot`: `{}` → `{actor:{userId,companyId,role},companyId,ownerId,cars:[...],customers:[...]}`. Own rows only, role accountant returns no business rows. Cars whitelist: id/model/purchaseAt/contractAt/soldAt/status plus explicit companyId/ownerId. Customers whitelist only carId/ownerId/companyId/contractSavedAt and contractData `ct-delivery`; never contact, address, RRN, accounts or prices.
* `get_mapping`: `{sourceKey? ,googleEventId?}` → `{mapping:null|{id,version,sourceKey,kind,eventId,googleEventId,etag,googleUpdated,localRevision,localHash,googleHash,syncedHash,status,remoteSnapshot,calendarOverride}}`.
* `upsert_mapping`: mapping fields + `{expectedVersion:0|integer}` → `{mapping}`. Unique connection/calendarKey/sourceKey and unique Google ID; CAS prevents stale metadata overwrite.
* `import_event`: `{googleEventId,etag,googleUpdated,canonical,deleted:false,expectedMappingVersion?,expectedLocalRevision?,patchFields?,extendedPatchFields?,remoteSnapshot,localHash?}` → `{applied,conflict,mapping,event?}`. Canonical `{event,extended,hash}` is normalized/sanitized by the model. Personal import changes only the owner's schedule/sidecar. Managed business import changes only calendar override/mapping, never its business source. Unknown Google events become own personal schedules exactly once. Current local revision mismatch records a conflict and does not overwrite a draft.
* `cache_instances`: `{eventId,googleMasterId,rangeStart,rangeEnd,loadToken,masterEtag?,items:[{googleEventId,etag,canonical,originalStart}],complete:boolean,nextPageToken?}` → `{ok:true}`. Authoritative bounded Google expansion for arbitrary RRULE/TZ/individual exceptions. Coverage is committed only on final successful page; incomplete ranges remain pending.
* `range_requests`: `{limit:1..12}` → `{ranges:[{id,eventId,googleMasterId,rangeStart,rangeEnd,pageToken,loadToken,masterEtag}]}` for explicit requested month and initial rolling window.
* `save_cursor`: `{syncToken?,pageToken,fullResync}` persists an intermediate pageToken while retaining the old syncToken; only a completed feed commits the new nextSyncToken and null pageToken. HTTP 410 uses `{syncToken:null,pageToken:null,fullResync:true}` and preserves mappings and source data.
* `update_tokens`: `{expectedCredentialVersion,tokensCipher,accessExpiresAt}` → `{credentialVersion}`; credential CAS protects a newer OAuth refresh token from a stale worker.
* `watch_prepare`: `{channelId,tokenHash,expiresAt}` → `{ok:true}`; `watch_commit`: `{channelId,resourceId,resourceUri?,expiresAt}` → `{ok:true}`. Early initial notifications do not authorize an unknown resource ID.
* `finish_job`: `{queueVersion,lastSyncAt?}` → `{ok:true}`; completes only the claimed queue version. `retry_job`: `{queueVersion,errorCode,retryAfterSeconds,terminal?:false}` schedules bounded exponential retry; sanitized error codes only. `release_job` releases the lease without claiming success.

`webhook` is a service-only action, payload `{channelId,resourceId,tokenHash,messageNumber,resourceState}`. It validates all channel identity fields, generation, active owner/tenant and monotonic message number; duplicate messages coalesce. Returns `{accepted,queued}`. No event content is accepted from the webhook body.

`disconnect_prepare` accepts `{companyId,ownerId,sessionId,expectedRevision}` and atomically disables sync and fences leases/OAuth/channels **before remote I/O**. Returns `{connection:oldPrivateDTO,cleanupToken,revision:after,credentialVersion}`. `disconnect_finish` accepts `{companyId,ownerId,sessionId,cleanupToken,revision,cleanupVerified?}` and clears local tokens only for that exact disabled cleanup operation. Google revoke/stop is best effort; it never deletes calendar events. New OAuth attempts are blocked for two minutes while cleanup is in progress, preventing a concurrent provider revoke from invalidating a fresh authorization.

## Extended schedule v3

V3 event retains all legacy fields and adds one `extended` object:

`{version:1,source:'snote'|'google'|'business',endTime:null|'HH:MM',timeZone:'Asia/Seoul'|IANA,location:string,reminders:{useDefault:boolean,overrides:[{method:'popup'|'email',minutes:0..40320}]},color:null|string,recurrenceRules:string[],externalRecurrence:boolean,googleEventId?:string,googleRecurringEventId?:string,originalStart?:string,calendarOnly?:boolean,readOnly?:boolean}`.

Lossless rich projection also permits `title`, `notes`, `startDateTime`, `endDateTime`, `allDay`, `endTimeUnspecified`, `inferredEnd`, `originalStartTime` (Google date/dateTime/timeZone object), and sanitized `googleOriginal`. The legacy row is a safe 100/2000-character/minute projection; normalization gives original rich values priority when unchanged. `googleOriginal` is a whitelist of supported original event fields, never attendees, organizer, contacts or credentials. Provider IDs/origin/original metadata are read-only to browser callers and cannot be forged by a new manual schedule.

Native recurrence is unchanged. `recurrenceRules` stores raw Google RFC5545 lines separately and cannot be silently converted to the old enum. `externalRecurrence` Google masters are represented through `instance_cache`; v3 rows for these use master `id/seriesId`, stable `occurrenceId='google:'+googleInstanceId`, authoritative `occurrenceStartDate/occurrenceEndDate` and instance time, with `extended.originalStart` and `googleEventId`. UI chooses the exception endpoint for an instance. Unsupported or uncached ranges are explicitly pending, never fake zero/success.

`list_v3` retains v2 list fields (events/todayEvents/upcomingEvents/overdueEvents/counts/dayCounts/truncated) and enriches native rows with `extended`. It also returns `instanceState:{pending:boolean,rangeStart,rangeEnd}`. `schemaVersion=3`. The new model may accept the Google occurrence ID branch only for validated v3 Google instances. Old v1/v2 payload and ACK validation stay unchanged.

`save_v3` input is legacy event plus `extended`; returns normal save ACK enriched with `extended`. A rich arbitrary Google series edited through an old RPC must fail `SCHEDULE_CLIENT_UPDATE_REQUIRED` rather than flatten its recurrence. `exception_v3` uses source event revision CAS; a null event is permitted only for cancellation. Returns `{ok,companyId,ownerId,event:updatedMaster,occurrenceId,cancelled,occurrence:overrideProjection|null}`. The master revision increments exactly once; identical immediate replay acknowledges the saved edit/tombstone. Exceptions affect only the calendar.

## Cron and rollback

`snote_google_calendar_private.dispatch()` reads Vault secrets `snote_google_calendar_worker_url` and `snote_google_calendar_worker_secret`, allowlists the exact Edge worker URL, and calls pg_net with `X-Snote-Calendar-Worker`. Missing setup is a no-op. The idempotent job is `snote-google-calendar-sync` on `*/5 * * * *`, initially inactive. Project SQL/postgres-only `public.snote_google_calendar_configure_cron(p_enabled boolean)` activates/pauses it after Vault setup; no secret is returned.

Rollback pauses that job and sets integration connections disabled before reverting frontend/server deployment. Keep mapping/credential tables for controlled cleanup; never drop existing schedules or business data. Removing additive triggers/functions is a separate maintenance step after all clients stop using v3.


## Stable identity, uncertainty, and final service additions

`account_calendars` retains one calendarKey per connection/Google subject, independently of token/lease generation. A→B→A reuses A's calendar and mappings. Calendar IDs are unique across stored account records. `oauth_target {stateHash,completionToken,googleSub}` returns `{connectionId,companyId,ownerId,calendarKey,calendarId,calendarName,expectedGeneration,targetGeneration,generation,credentialVersion}` before the backend encrypts credentials with the target generation. `connect` requires that exact one-time target. Failed/cancelled callbacks use `oauth_fail {stateHash,completionToken,errorCode}`. Consume returns stateHash and the prior private connection DTO as well as PKCE metadata.

Uncertain calendar creation is durable per account. Leased `calendar_prepare {}` returns `{allowed,attemptToken?,calendarId?,uncertain?}`; `calendar_commit {attemptToken,calendarId,calendarName}` binds a successful create; `calendar_failed {attemptToken,uncertain,errorCode,calendarId?}` retains a known ID or unknown-create guard. Neither reconnect nor account switching clears that guard. There is no automatic second create after an uncertain response. Service-only `recover_calendar_prepare {companyId,ownerId,sessionId,expectedRevision}` returns `{connection:privateDTO}`. After Google app-created-scope/summary validation, `recover_calendar` accepts that context plus calendarId and optional credential CAS refresh fields. Browser metadata RPC cannot recover an arbitrary calendar directly.

`mapping_page {after:null|mappingUUID,kind?:'business',resolution?:'google',limit<=100}` returns `{items,nextCursor,hasMore}`. `get_mapping` enriches a mapping with `localEvent`, `extended`, and `currentLocalRevision`. `source_page` is sorted by sourceKey and returns only unmapped/changed/pending schedules. Exceptions additionally include occurrenceId, originalStartTime, googleEventId when known, and parentMapping with the master event/extended data. Exception sourceKey is `exception:<masterUUID>:<occurrenceId>`; personal is `personal:<UUID>`. The engine exports masters before exception pages and patches a verified Google instance with ETag rather than inserting a separate series.

`invalidate_ranges {googleMasterId}` invalidates range load tokens and switches that master to authoritative instance-cache rendering. For native recurrence the export enum/raw-rule behavior stays native; only projected cache instances use externalRecurrence:true. `cache_instances` requires the exact loadToken/masterETag and retains pageToken until completion. Cancelled children remove stale cache entries. Pending local exceptions suppress their cached originals. After ACK the local overlay remains authoritative until a completed refreshed range is newer than that mapping ACK; then the Google cache takes over. This avoids duplicate rows and prevents an old cached cancellation/move from reappearing while a refill is deferred.

Google import patch masks preserve local fields absent/unchanged in Google, particularly private unexported notes/location. `canonical.event.id` from Google is never trusted as a local UUID; mapped import forces the owned existing UUID, and unknown import allocates a new UUID. Current local revision is always checked, even after choosing Google in conflict UI. A newer local edit creates a fresh conflict. `localHash` is the outbound privacy-mask hash; `googleHash`/`syncedHash` are full supported Google semantics. remoteSnapshot is the sanitized wire baseline. No hash or sourceId is a plaintext secret.

## V3 preservation and bounds

Rich metadata adds sourceTimeZone/displayTimeZone, masterStartDate/masterEndDate/masterTime/masterEndTime/masterTitle/masterNotes/masterDetails, plus the previously listed exact timestamps and originals. masterDetails is the master sidecar without recursively embedded master fields. Provider/master metadata is immutable to browser callers. Title/notes caps are 8192/65536, location 2048, total rich JSON 131072 bytes. Recurrence retains up to 100 lines of 8192 characters, total 65536 bytes. Reminders accept up to five popup/email overrides. Timestamp values are finite RFC3339 with explicit offset; zones are validated IANA names. Rich fields that exceed these supported bounds are rejected explicitly, never silently truncated by the database.

Mutable null timestamp aliases remove stale exact timestamps. A native date/time edit clears unchanged old aliases; unchanged exact provider timestamps remain available. Old clients keep their exact old response schemas; writes to a rich/authoritative event through the old endpoint are rejected instead of flattening it.

V3 lists recompute counts/truncated/dayCounts after native exceptions and Google cache overlays. Native recurrence uses the existing SQL clamp iterator over the grid/today plus nearest future/past per series. Response arrays remain capped 500/50/50/50. `businessOverlays:[{sourceKey,event:null|legacy+extended,deleted,revision}]` includes moved/suppressed overrides even outside the viewed month, so the client hides the corresponding original vehicle projection. Only own connection/calendarKey mappings are returned.

Provider Retry-After/backoff due times survive new webhook, local-change, manual, and poll enqueues while the retry remains pending; queue versions still advance without defeating the delay. pg_net dispatch timeout is 25000ms to allow the bounded server worker to finish; pg_net itself dispatches asynchronously after commit. Missing or short Vault secrets are NULL-safe no-ops.
