# Form library usability (v2.278)

The company form library retains company-scoped reads and accountant-only upload/delete permissions. This release adds download confirmation, simple Excel previews, and image preparation, and fixes the close controls of its own dialogs.

## Dialogs and downloads

The common popup helper moves a native dialog's close button out of its header. The form library positions that moved button at the dialog's top right and reserves header space for it. The shared message popup's existing confirmation/cancellation policy stays unchanged.

Every action that saves a file asks `해당 파일을 다운로드 하시겠습니까?` first. Declining or losing the current document/account scope stops the download. This includes opening HWP/Office files by downloading them and downloading a file for printing. Previewing an image, PDF, or workbook does not save it to disk.

## JPG compatibility

Supported images that already satisfy the existing upload boundary keep their original bytes. JPEG MIME aliases and common JPEG extension variants are normalized consistently by the browser client and API. For a decodable JPG that needs compatibility or size handling, preparation completes before creating the upload request UUID. Its resulting file is then fixed for idempotent retries.

Image conversion stays inside the browser, uses bounded source dimensions and output canvases, and reports when an image was adjusted. The existing server limit of 5 MiB per stored file, accepted MIME types, and strict image validation remain in force. Other document workflows keep their established image validator.

## Excel preview

XLS and XLSX files are parsed by a dedicated browser worker using the locally vendored, pinned SheetJS Community Edition. File bytes are never sent to an external preview service. The worker has input, expanded-container, sheet, row, column, text, and time limits. Preview cells are plain text; formulas, macros, links, and HTML are not executed.

The preview provides sheet selection and a bounded grid for reading. It is not an Excel editor or a faithful print layout. Downloading the original and printing in the associated application remain available after confirmation. Closing the preview or changing the account/company/route cancels its worker and clears its in-memory content.

Dependency provenance, integrity hashes, and the Apache-2.0 license are in `assets/vendor/sheetjs-0.20.3/`.

## Reproducing image checks

Generate synthetic input images with `python3 tests/form-image-fixtures.py` (Pillow and ImageMagick), then run `node tests/dealer-forms-image.browser.cjs --run`. Set `SNOTE_FORM_IMAGE_FIXTURES` to use a different fixture directory. The inputs include a genuine 48-megapixel JPG, a large PNG, common JPEG encodings, and a JPG with trailing bytes. No operating document is needed.
