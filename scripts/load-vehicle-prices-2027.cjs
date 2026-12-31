// Emit one atomic, non-destructive seed for psql, or feed the same statements
// directly to the isolated PostgreSQL test. Never connect to a database here.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const {gunzipSync} = require('node:zlib');
const {createHash} = require('node:crypto');
const values = require('../assets/vehicle-standard-value.js');
const root = path.resolve(__dirname,'../data/vehicle-prices-2027');
const manifest = JSON.parse(fs.readFileSync(path.join(root,'manifest.json')));
const json = value => "'" + JSON.stringify(value).replaceAll("'","''") + "'::jsonb";
function* seed() {
  if (manifest.source.sha256 !== '84b90a8484cb69bf7a7505a91884432e545c4133ff2e421583c5e33a543413e3') throw Error('Unexpected source');
  yield 'begin; set local standard_conforming_strings=on; set local statement_timeout=0;';
  yield 'insert into snote_valuation_private.sources values(2027,'+json(manifest.source)+','+json(values.rules)+');';
  const groups = new Map();
  for (const kind of ['vehicles','modifications']) {
    const file=kind+'.jsonl.gz', data=fs.readFileSync(path.join(root,file));
    if (createHash('sha256').update(data).digest('hex')!==manifest.files[file]) throw Error('Invalid '+file);
    const lines=gunzipSync(data).toString('utf8').trimEnd().split('\n');
    if (lines.length!==manifest.counts[kind]) throw Error('Missing rows in '+file);
    for (let start=0;start<lines.length;start+=500) {
      const rows=lines.slice(start,start+500).map(line=>JSON.parse(line));
      for(const {category,origin,priceWon} of rows) if(kind==='vehicles' && category!=='special'){
        if(!Number.isSafeInteger(priceWon)||priceWon<=0||priceWon%1000)throw Error('Invalid source price');
        const key=category+'/'+origin+'/'+priceWon;
        if(!groups.has(key)) groups.set(key,{category,origin,priceWon});
      }
      yield "insert into snote_valuation_private.prices select 2027,x->>'sheet',(x->>'row')::int,x from jsonb_array_elements("+json(rows)+") x;";
    }
  }
  const series=(entry,use)=>Array.from({length:21},(_,age)=>{
    try{return values.calculate({...entry,acquiredOn:'2027-01-01',history:'unchanged',manufactureYear:2027-age,use}).standardWon;}
    catch(error){if(error.message.startsWith('시가표준액 산정 기준'))return null;throw error;}
  });
  const entries=Array.from(groups.values());
  for(let start=0;start<entries.length;start+=500) {
    const batch=entries.slice(start,start+500).map(e=>({...e,private_won:series(e,'private'),business_won:series(e,'business')}));
    yield 'insert into snote_valuation_private.standards select 2027,x.* from jsonb_to_recordset('+json(batch)+') as x(category text,origin text,"priceWon" bigint,private_won bigint[],business_won bigint[]);';
  }
  yield 'analyze snote_valuation_private.prices; analyze snote_valuation_private.standards; commit;';
}
module.exports={seed,manifest};
async function writeSeed() {
  const {once}=require('node:events');
  for(const sql of seed())if(!process.stdout.write(sql+'\n'))await once(process.stdout,'drain');
}
if(require.main===module)writeSeed().catch(error=>{console.error(error.message);process.exitCode=1;});
