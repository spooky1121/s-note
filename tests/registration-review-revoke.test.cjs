'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const core=fs.readFileSync(require.resolve('../snote-app-core.js'),'utf8');
const plateKey=core.match(/^function snote334PlateKey\(.*$/m)[0];
const revoke=core.match(/^function snoteRevokeChangedRegistrationReview\([^]*?^}/m)[0];
const update=vm.runInNewContext(plateKey+'\n'+revoke+'\nsnoteRevokeChangedRegistrationReview');
const evidence=Object.freeze({name:'TEST',format:'T1',seatingCapacity:5,engineType:'TEST-1',grossWeightKg:1900,
  specManagementNumber:'070-2-00006-0015-1221',reviewed:true});
const car=Object.freeze({plate:'123가4567',year:2024,model:'TEST',vin:'KMHTEST12RA123450',registrationFormat:'T1',
 registrationEvidence:evidence,taxonomyCatalogRef:{researchId:'a',datasetVersion:'b'}});
test('identity, date, catalog and evidence corrections revoke only the staged review',()=>{
 const changes=[
  ...['plate','year','yearMonth','model','make','group','generation','grade','subgrade','trim','vin','registrationFormat',
      'manufactureYearMonth'].map(k=>({[k]:'changed'})),
  ...['datasetVersion','researchId'].map(k=>({taxonomyCatalogRef:{...car.taxonomyCatalogRef,[k]:'changed'}})),
  ...['modelYear','manufactureYear','firstRegistrationDate'].map(k=>({registrationDates:{[k]:'2025'}})),
  ...['seatingCapacity','grossWeightKg','engineType','specManagementNumber','name','format','modelYear','manufactureYearMonth',
      'category','make','fuel','maxPayloadKg','displacementCc','assisted'].map(k=>({registrationEvidence:{...evidence,[k]:'changed'}}))
 ];
 for(const patch of changes){
  const expected={...patch.registrationEvidence||evidence,reviewed:false};
  update(car,patch);
  assert.deepEqual({...patch.registrationEvidence},expected);
  assert.equal(evidence.reviewed,true);
 }
});
test('money, tax, mileage, display normalization and equal values preserve confirmation',()=>{
 const patch={plate:'123가 4567',vin:'kmhtest12ra123450',group:'',year:'2024',yearMonth:null,
   registrationEvidence:{...evidence,seatingCapacity:'5'},taxonomyCatalogRef:{datasetVersion:'b',researchId:'a'},
   registrationDates:{acquiredOn:'2025-05-01'},sell:1000000,km:'123',costs:{acquisitionTax:500},inventoryAcquisitionTax:{mode:'manual'}};
 const unchanged=structuredClone(patch);
 update(car,patch);
 assert.deepEqual(patch,unchanged);
});
test('legacy and explicitly unreviewed rows gain no review fields or evidence',()=>{
 for(const prior of [{},{registrationEvidence:{name:'TEST'}},{registrationEvidence:{reviewed:false}}]){
  const patch={model:'changed'};
  update(prior,patch);
  assert.deepEqual(patch,{model:'changed'});
 }
});
