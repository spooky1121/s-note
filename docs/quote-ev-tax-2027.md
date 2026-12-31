> 이 문서는 v2.409 이전 방식의 기록입니다. 신규 고객 견적에는 [고객 견적용 친환경차·공채 기준](quote-rules.md)이 적용되며 전기차 감면액을 자동 차감하지 않습니다.

# Quote EV acquisition-tax estimate (2026-12-31)

- Customer sales quote only. Inventory purchase-tax and taxable-base data are unchanged.
- Existing quote is an ordinary non-business passenger-car estimate (sale price × 7%). It is not an actual tax assessment.
- Local Tax Special Treatment Restriction Act Art. 66(4): verified maximum KRW 1,400,000 through 2026-12-31. For 2027, user requested the same cap as a provisional quote assumption until promulgation is verified. The printed amount is labelled provisional and registration date must be checked.
- Official Ministry of Trade, Industry and Resources notice 2026-160 (2026-12-18), Appendix 5, sheet 2: 883 source rows, of which 732 were active on 2026-12-31. See the JSON for source URL and original XLSX SHA-256. Exclusion and effective dates are respected. The list contains model names, not registration-format codes. Manufacturer + model/trim exact matching after limited aliases; only recognizable ordinary passenger BEV families; no fuzzy matches, trucks, microcars, mixed-powertrain names, or conflicting dated entries. Unmatched vehicles retain existing quote behavior. Existing manual EV deduction disables the automatic estimate.
- Both own and shared quotes use the same totals function. No tax data is stored to vehicles. If catalog loading fails, retain existing estimate.
- On official 2027 promulgation: update the date/cap rules, verified catalog if superseded, labels, tests and cache version. Do not infer legal eligibility from this estimate.
- Run `node tests/quote-ev-tax.test.mjs`; test uses real catalog and synthetic quote form fields, not customer data. Browser/production tax assessment not certified.
