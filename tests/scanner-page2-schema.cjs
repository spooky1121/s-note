'use strict';
// Future HTTP-worker fixtures use the actual applied pre-v2302 scanner schema
// and this migration. Older schema contract fixtures stay unchanged by default.
const fs=require('node:fs'),path=require('node:path');
const FILE='20261205125728_scanner_performance_second_page_plate.sql';
const read=name=>fs.readFileSync(path.join(__dirname,'../supabase/migrations',name),'utf8');
async function installScannerPage2Schema(db){
 for(const name of['20261129054541_scanner_draft_vehicle_link.sql','20261130081847_scanner_confirmed_document_transfer.sql',FILE])await db.exec(read(name));
}
module.exports={FILE,SQL:()=>read(FILE),installScannerPage2Schema};
