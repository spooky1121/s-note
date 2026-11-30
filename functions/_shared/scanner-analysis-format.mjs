// Response formatting is independent of authorization. Older open browser tabs
// keep their original nine-field metadata contract while storage stays current.
import { registrationFilename } from './scanner-registration.mjs';

export function scannerAnalysisForRequest(request, analysis, createdAt) {
  if (analysis === null || request.headers.get('X-Snote-Scanner-Format') === 'v2280') return analysis;
  if (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)) throw Object.assign(Error('NETWORK'), { code: 'NETWORK' });
  if (analysis.documentType === 'performance-1') return Object.freeze({
    ...analysis, plate: null, plateNeedsReview: false, plateStatus: 'not-applicable', filename: null
  });
  if (analysis.documentType === 'registration' && analysis.plateStatus === 'ready') {
    const filename = registrationFilename(createdAt, analysis.plate);
    if (!filename) throw Object.assign(Error('NETWORK'), { code: 'NETWORK' });
    return Object.freeze({ ...analysis, filename });
  }
  return analysis;
}
