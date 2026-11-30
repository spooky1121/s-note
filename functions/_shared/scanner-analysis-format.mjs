// Response formatting is independent of authorization. Older open browser tabs
// keep their original nine-field metadata contract while storage stays current.
import { registrationFilename } from './scanner-registration.mjs';

export function scannerDraftAnalysisForRequest(request, analysis) {
  if (analysis?.documentType !== 'performance-insurance' || request.headers.get('X-Snote-Scanner-Format') === 'v2282') return analysis;
  return Object.freeze({
    documentType: 'unclassified', label: '미분류', rotation: analysis.rotation, orientation: analysis.orientation,
    needsReview: true, plate: null, plateNeedsReview: false, plateStatus: 'not-applicable'
  });
}

export function scannerAnalysisForRequest(request, analysis, createdAt) {
  if (analysis === null) return analysis;
  if (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)) throw Object.assign(Error('NETWORK'), { code: 'NETWORK' });
  const format = request.headers.get('X-Snote-Scanner-Format');
  if (analysis.documentType === 'performance-insurance') {
    if (format === 'v2282') return analysis;
    return Object.freeze({ ...scannerDraftAnalysisForRequest(request, analysis), filename: null });
  }
  if (['v2280', 'v2282'].includes(format)) return analysis;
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
