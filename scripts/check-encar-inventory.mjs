#!/usr/bin/env node
// Reads user-scoped local research only. It never contacts a provider or S-NOTE.
// Public document bytes are replayed through a synthetic Tavily-shaped transport;
// this verifies parsers/orchestration, not live Tavily discovery or app deployment.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { findOverseasEncarAdvertisement, readOfficialEncarIdentity, validatedOverseasSourceUrl, OVERSEAS_LOOKUP_LIMITS } from '../functions/_shared/encar-id-overseas.mjs';

export const TEST_MODE = 'REPLAYED_PUBLIC_DOCS_NOT_OBSERVED_TAVILY';
const json = async filename => JSON.parse(await fs.readFile(filename, 'utf8'));
const sha = text => createHash('sha256').update(text).digest('hex');
const hostname = url => new URL(url).hostname.replace(/^www\./u, '');
const csv = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const original = text => text.startsWith('# Source:') ? text.slice(text.indexOf('\n\n') + 2) : text;
const inputValid = plate => /^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주))?[0-9]{2,3}[가-힣][0-9]{4}$/u.test(plate);

async function nativeDocument(row, researchDir) {
  const proof = row.officialEvidence;
  if (row.status !== 'official_verified' || !proof?.url) return null;
  const filename = proof.excerptPath || row.snapshot || (proof.snapshot && path.join(researchDir, proof.snapshot));
  let raw;
  if (filename) raw = original(await fs.readFile(filename, 'utf8'));
  else if (typeof proof.excerpt === 'string') raw = proof.excerpt;
  else throw Error('Missing actual native document excerpt for ' + row.plate);
  return { url: proof.url, raw_content: raw, title: proof.title || '', snapshot: filename || row.detailPath, sha256: sha(raw) };
}

async function recordedSearchSnippets(researchDir) {
  const found = new Map();
  for (const filename of ['research-a.json', 'research-b.json', 'research-own.json']) {
    let group; try { group = await json(path.join(researchDir, filename)); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    for (const record of group.results || group.records || []) for (const source of record.sources || []) {
      if (typeof source.searchExcerpt === 'string') found.set(source.url, { content: source.searchExcerpt, title: source.title || '' });
    }
  }
  let extra; try { extra = await json(path.join(researchDir, 'qa-additional-sources.json')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const result of extra?.searchResults || []) if (typeof result.content === 'string') found.set(result.url, { content: result.content, title: result.title || '' });
  return found;
}

function replayTransport({ row, foreignDocuments, nativeDocuments, snippets }) {
  const trace = [], observed = new Set(row.sourceUrls || []);
  const observedCanonical = new Set([...observed].map(validatedOverseasSourceUrl).filter(Boolean));
  const relevant = foreignDocuments.filter(document => observed.has(document.url) || observedCanonical.has(validatedOverseasSourceUrl(document.url)));
  const sourceByUrl = new Map(relevant.filter(document => typeof document.raw_content === 'string').flatMap(document => [[document.url, document], [validatedOverseasSourceUrl(document.url), document]]).filter(([url]) => url));
  const payload = document => {
    const snippet = snippets.get(document.url);
    return { url: document.url, title: document.title || snippet?.title || '', ...(snippet ? { content: snippet.content } : {}), raw_content: document.raw_content, images: document.images || [] };
  };
  const fetchImpl = async (url, init = {}) => {
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.cache, 'no-store');
    assert.equal(new URL(url).origin, 'https://api.tavily.com', 'Replay cannot make outbound network requests');
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer replay-public-docs-not-live');
    const body = JSON.parse(init.body);
    if (url === 'https://api.tavily.com/search') {
      assert(Array.isArray(body.include_domains) && body.include_domains.length);
      assert.equal(body.max_results, 3);
      const results = relevant.filter(document => body.include_domains.includes(hostname(document.url))).slice(0, body.max_results).map(payload);
      trace.push({ action: 'search', query: body.query, hosts: body.include_domains, urls: results.map(result => result.url), testMode: TEST_MODE });
      return Response.json({ results });
    }
    assert.equal(url, 'https://api.tavily.com/extract', 'Unexpected replay endpoint');
    assert(Array.isArray(body.urls) && body.urls.length > 0);
    const native = body.urls.every(value => /^https:\/\/fem\.encar\.com\/cars\/detail\/[1-9][0-9]{5,11}$/u.test(value));
    assert(body.urls.length <= (native ? OVERSEAS_LOOKUP_LIMITS.nativeCandidates : OVERSEAS_LOOKUP_LIMITS.foreignExtracts));
    const results = [], failed_results = [];
    for (const target of body.urls) {
      const document = native ? nativeDocuments.get(target) : sourceByUrl.get(target);
      if (document) results.push(native ? { url: target, raw_content: document.raw_content } : { ...payload(document), url: target });
      else failed_results.push({ url: target, error: 'No recorded public document; replay does not invent a response' });
    }
    trace.push({ action: native ? 'native_extract' : 'foreign_extract', urls: body.urls, returnedUrls: results.map(result => result.url), testMode: TEST_MODE });
    return Response.json({ results, failed_results });
  };
  return { fetchImpl, trace, availableSourceUrls: relevant.map(document => document.url) };
}

export async function checkInventory({ researchDir, outDir = researchDir } = {}) {
  if (!researchDir) throw Error('Provide --research-dir with the local, user-scoped public research directory.');
  researchDir = path.resolve(researchDir); outDir = path.resolve(outDir);
  const implementationFile = new URL('../functions/_shared/encar-id-overseas.mjs', import.meta.url);
  const implementationSha256 = sha(await fs.readFile(implementationFile, 'utf8'));
  const research = await json(path.join(researchDir, 'research.json'));
  const foreign = await json(path.join(researchDir, 'public-foreign-documents.json'));
  assert.equal(foreign.testMode, TEST_MODE);
  const aliases = await json(path.join(researchDir, 'public-native-alias-documents.json'));
  assert.equal(aliases.testMode, TEST_MODE);
  const snippets = await recordedSearchSnippets(researchDir), nativeDocuments = new Map();
  const rows = research.results;
  assert(Array.isArray(rows) && new Set(rows.map(row => row.plate)).size === rows.length, 'Inventory must have unique explicit plate keys');
  for (const row of rows) { const document = await nativeDocument(row, researchDir); if (document) nativeDocuments.set(document.url, document); }
  for (const document of aliases.documents) nativeDocuments.set(document.url, document);
  const results = [];
  for (const row of rows) {
    const native = nativeDocuments.get(row.officialEvidence?.url), parser = native ? readOfficialEncarIdentity(native, row.id, row.plate) : null;
    const parserPassed = row.status === 'official_verified' ? parser?.code === 'FOUND' && parser.id === row.id : null;
    let contradictionRejected = null;
    if (row.status === 'official_verified') {
      const last = row.plate.at(-1), differentPlate = row.plate.slice(0, -1) + (Number(last) + 1) % 10;
      contradictionRejected = readOfficialEncarIdentity(native, row.id, differentPlate).code === 'ENCAR_PLATE_MISMATCH';
    }
    const transport = replayTransport({ row, foreignDocuments: foreign.documents, nativeDocuments, snippets });
    let outcome, failure;
    try { outcome = await findOverseasEncarAdvertisement({ plate: row.plate, env: { TAVILY_API_KEY: 'replay-public-docs-not-live' }, fetchImpl: transport.fetchImpl }); }
    catch (error) { failure = error; }
    const providerCode = outcome?.status === 'found' ? 'FOUND' : failure?.code || 'UNEXPECTED_ERROR';
    const providerId = outcome?.id || null;
    const expected = row.status === 'official_verified' ? providerCode === 'FOUND' && providerId === row.id
      : row.status === 'publisher_primary_verified_native_unavailable' ? providerCode === 'FOUND' && providerId === row.id || ['ENCAR_ID_UNVERIFIED', 'ENCAR_STATE_MISSING'].includes(providerCode)
      : !inputValid(row.plate) ? providerCode === 'INVALID_PLATE' && transport.trace.length === 0
      : ['SEARCH_NO_CANDIDATE', 'ENCAR_ID_UNVERIFIED'].includes(providerCode) && !providerId;
    results.push({ plate: row.plate, inventoryStatus: row.inventoryStatus, researchEvidence: row.status, expectedId: row.id || null,
      officialParser: parser, officialParserPassed: parserPassed, differentFullPlateRejected: contradictionRejected,
      providerCode, providerId, providerPassed: expected, availableRecordedSources: transport.availableSourceUrls,
      returnedSourceUrl: outcome?.sourceUrl || null, officialUrl: row.officialEvidence?.url || null,
      nativeExcerptSha256: native?.sha256 || (native && sha(native.raw_content)) || null,
      providerNativeReads: transport.trace.filter(call => call.action === 'native_extract').length,
      trace: transport.trace, testMode: TEST_MODE,
      ...(row.status === 'publisher_primary_verified_native_unavailable' ? { limitation: 'Publisher primary plate/link only; sold flag observed. Native current availability remains unverified even if the provider resolves a historical ID.' } : {}),
      ...(row.status === 'no_indexed_candidate' ? { limitation: 'Recorded discovery is empty; this does not prove the vehicle has no advertisement.' } : {}) });
  }
  const aliasResults = aliases.documents.map(document => {
    const requestedId = document.url.split('/').at(-1), parsed = readOfficialEncarIdentity(document, requestedId, document.plate);
    return { requestedId, displayedRegistrationId: document.registration, plate: document.plate, parsedCode: parsed.code, parsedId: parsed.id || null,
      passed: parsed.code === 'FOUND' && parsed.id === document.registration, url: document.url, testMode: TEST_MODE };
  });
  const summary = { total: results.length, officialDocuments: results.filter(row => row.researchEvidence === 'official_verified').length,
    officialParserPassed: results.filter(row => row.officialParserPassed).length, contradictoryPlatesRejected: results.filter(row => row.differentFullPlateRejected).length,
    providerPassed: results.filter(row => row.providerPassed).length, providerFailed: results.filter(row => !row.providerPassed).length,
    actualAliasDocuments: aliasResults.length, aliasParserPassed: aliasResults.filter(row => row.passed).length };
  const implementationChangedDuringRun = sha(await fs.readFile(implementationFile, 'utf8')) !== implementationSha256;
  const report = { testMode: TEST_MODE, productionVehicleWrites: 0, networkRequests: 0, authenticationUsed: false,
    implementationSha256, implementationChangedDuringRun,
    sourceCorpusSha256: sha(await fs.readFile(path.join(researchDir, 'public-foreign-documents.json'), 'utf8')),
    sourceResearch: path.join(researchDir, 'research.json'), sourceCorpus: path.join(researchDir, 'public-foreign-documents.json'), summary, results, aliasResults,
    limitations: ['Public source documents and native primary fields were actually read through TinyFish. The Tavily-shaped responses in this run are replays, not observed Tavily responses.',
      'Search ranking, current external availability, production latency, authentication, automatic save, and the deployed S-NOTE endpoint are not tested.',
      'Only source documents actually recorded for each input are replayed. Missing/blocked documents are not synthesized from expected IDs.',
      'The report contains plate/ID proof and public links only; source VIN/contact fields are excluded.'] };
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(path.join(outDir, 'actual-inventory-results.json'), JSON.stringify(report, null, 2) + '\n');
  const columns = ['plate', 'inventoryStatus', 'researchEvidence', 'expectedId', 'officialParserPassed', 'differentFullPlateRejected', 'providerCode', 'providerId', 'providerPassed', 'returnedSourceUrl', 'officialUrl', 'testMode'];
  await fs.writeFile(path.join(outDir, 'actual-inventory-results.csv'), [columns.join(','), ...results.map(row => columns.map(key => csv(row[key])).join(','))].join('\n') + '\n');
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2), value = name => { const at = args.indexOf(name); return at < 0 ? undefined : args[at + 1]; };
  try {
    const report = await checkInventory({ researchDir: value('--research-dir'), outDir: value('--out-dir') });
    console.log(JSON.stringify({ testMode: report.testMode, ...report.summary }));
    if (report.implementationChangedDuringRun || report.summary.officialParserPassed !== report.summary.officialDocuments || report.summary.contradictoryPlatesRejected !== report.summary.officialDocuments || report.summary.aliasParserPassed !== report.summary.actualAliasDocuments || report.summary.providerFailed) process.exitCode = 1;
  } catch (error) { console.error(error.stack || error); process.exitCode = 1; }
}
