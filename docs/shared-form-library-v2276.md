# Company form library (v2.276)

`dealerForms` is the shared **양식지함** route for active dealer, administrator, and accountant members of the current company. Accountants register and delete forms; all three roles can search, read, download, and print them. The existing accountant `contractOffice` workflow remains separate.

The library accepts JPEG, PNG, WebP, PDF, HWP/HWPX, DOC/DOCX, XLS/XLSX, and PPT/PPTX files, up to 5 MiB per file and 100 active forms per company. File names, MIME types, signatures, size, and immutable storage paths are checked before publication. Office container checks identify supported formats; they do not replace an antivirus scanner.

Clicking an image opens its original in the preview dialog. Image printing uses the existing isolated A4 print helper. PDF printing opens the original in the browser PDF viewer, where the user chooses Print. HWP and Office printing downloads the original and explains that it must be printed in its associated application.

The private storage bucket and API remain `snote-dealer-forms` and `/api/dealer-forms`. Public document metadata contains no storage path or uploader UUID. The server checks a live verified session, current membership, company, and accountant write permission. Cross-uploader reads and deletions stay within the company; internal storage paths remain bound to the original uploader. Direct client access to the private tables and bucket is blocked.

The new migration changes the previously personal library to company scope. On its first application it locks the library tables and refuses to proceed if active or unfinished personal documents exist. This prevents silently sharing private files created between preflight and activation. An internal marker distinguishes an already completed transition. New requests carry a server-only company scope marker; write-boundary triggers reject cached pre-transition function bodies and recheck the accountant session before publication. Other document, vehicle, and authentication tables are not migrated.

Upload/delete retries retain their original request UUID and session binding. Route changes, account changes, and logout clear in-memory data, preview URLs, print frames, and pending PDF windows. Actual printing still requires the browser/system print dialog and a configured printer.
