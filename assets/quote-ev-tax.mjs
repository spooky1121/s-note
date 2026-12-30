// Customer quote only; not dealer inventory tax. No unpromulgated relief.
export function quoteEvTax({baseWon, acquiredOn, make, registrationFormat, catalog, manualDeduction=false}) {
  const fail = status => ({status, discountWon:0, netWon:null});
  const date = x => typeof x==='string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x+'T00:00:00Z')) && new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
  const norm = x => typeof x==='string' ? x.normalize('NFKC').trim().replace(/\s+/gu,' ').toUpperCase() : '';
  if (!Number.isSafeInteger(baseWon) || baseWon<0 || baseWon>1e12 || !date(acquiredOn)) return fail('invalid');
  if (manualDeduction) return fail('manual');
  if (acquiredOn<'2025-01-01' || acquiredOn>'2026-12-31') return fail('law-review');
  if (!catalog || catalog.reviewed!==true || !/^20\d\d-\d+$/.test(catalog.notice||'') ||
      !date(catalog.effectiveFrom) || !date(catalog.verifiedThrough) || !Array.isArray(catalog.rows) ||
      acquiredOn<catalog.effectiveFrom || acquiredOn>catalog.verifiedThrough) return fail('catalog-review');
  const m=norm(make), f=norm(registrationFormat);
  if (!m || !f) return fail('identity-review');
  const rows=catalog.rows.filter(r=>r && norm(r.make)===m && norm(r.registrationFormat)===f);
  if (rows.length!==1) return fail(rows.length?'ambiguous':'not-listed');
  if (rows[0].powertrain!=='BEV') return fail('not-bev');
  // Scope: existing quotation's ordinary private passenger-car 7% estimate.
  const gross100=BigInt(baseWon)*7n;
  const net100=gross100>140000000n?gross100-140000000n:0n;
  const grossWon=Number(gross100/1000n*10n);
  const netWon=Number(net100/1000n*10n);
  return {status:'applied',grossWon,discountWon:grossWon-netWon,netWon,notice:catalog.notice};
}
