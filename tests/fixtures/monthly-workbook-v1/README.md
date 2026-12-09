These two files are unchanged snapshots of `assets/monthly-workbook-model.js`
and `assets/monthly-workbook-cloud.js` at commit `07ce814` (the deployed v1
workbook format). They are used only by the v2.337 compatibility test, which
loads them through an isolated data URL. They are never included in the app.

Keeping the actual old modules makes unsupported-v2 and stale-open-tab tests
independent of the new validator and avoids requiring Git history, a subprocess,
or network access in the test runner.
