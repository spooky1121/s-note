// Only the photo-enabled wizard submission may exceed the normal JSON limit.
// Three re-encoded JPEGs (max 540 KiB each), base64 and a bounded JSON envelope.
export const FORM_LIMIT = 64 * 1024;
export const PHOTO_LIMIT = FORM_LIMIT + 3 * 737280 + 128;
export const hasPhotoHeader = request => request.headers.get('X-Snote-Photos') === '1';
