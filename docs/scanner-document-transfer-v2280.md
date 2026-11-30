# Scanner document naming and selected vehicle transfer (v2.280)

The accountant scanner saves registration and first-page performance documents to the inbox before offering a separate vehicle-document selection. A checkbox list identifies the dealer, plate, and document for each eligible scan. Confirm transfers selected rows; cancel preserves every saved inbox image. Existing vehicle slots are skipped. The history list adds 자동차번호, 딜러명, and 전송, with a completed checkbox only for a verified server transfer. A saved ready row can be offered again from the list.

Confirmed names use the saved scan's creation date in `Asia/Seoul`, preserving the image's actual MIME extension:

- `자동차등록증123가4567(스캔2026-11-30).jpg`
- `성능기록부 1장123가4567(스캔2026-11-30).png`

The canonical name is saved in analysis metadata and used for displayed names, downloads, and the vehicle attachment. Original inbox bytes, hashes, original filename, and upload acknowledgement identity remain stable for retries. Unconfirmed plates keep the original filename. The existing second-page performance workflow remains unchanged.

The strict existing performance OCR parser reads the value following the registration-number field, including `자동차등록번호`, with position, orientation, confidence, and ambiguity checks. First-page plate metadata now survives saving and is displayed on thumbnails. Explicit analysis can retry an unresolved saved first page; loading an existing list does not repeatedly invoke OCR. Successful saved-document analysis also refreshes transfer candidates, so a newly confirmed registration can be transferred without reloading the history.

`/api/scanner-transfer` obtains candidates from the saved image and stored analysis. The same-company canonical vehicle dataset must have a unique plate and vehicle identity. The client sends the displayed owner, vehicle, document type, and plate as expected values; the server rechecks them against current data. A private request registry binds an attempt to its actor, session, company, image revision/hash, and analysis. Copy and finalization reuse the existing vehicle document lock and empty-slot checks. Partial failures preserve the inbox image, and uncertain retries reuse their request UUID.

The migration `20261130081847_scanner_confirmed_document_transfer.sql` adds the private request registry and restricted transfer RPC, extends first-page analysis metadata, and derives canonical names on the server. Direct table access remains denied. Ordinary vehicle-edit permissions, scanner hardware protocol, and helper installer are unchanged.

Compatibility is limited to response formatting: the new worker requests private analysis format `v2280`; an older worker receives the legacy saved-analysis projection. The browser capability header `X-Snote-Scanner-Format: v2280` enables current API metadata, while older cached browser modules receive their existing registration filename and first-page shape. These flags do not grant authority or change stored analysis and transfer fingerprints.

Verification uses synthetic images, accounts, OCR replies, storage replies, and isolated PostgreSQL. It covers selection/cancel, existing slots and races, target and analysis changes, request retries, actor/company/session boundaries, persistent state, MIME-correct download names and bytes, and desktop/mobile layout. It does not install a helper, operate a physical scanner, or send customer documents to an external OCR provider.
