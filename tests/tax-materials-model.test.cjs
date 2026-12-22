'use strict';
// v2.389 tax materials model. Synthetic vehicles, names and numbers only.
const assert=require('node:assert/strict'),test=require('node:test');
const M=require('../assets/tax-materials-model.js');
const NO_A='9001011000001',NO_B='9002021000002',BIZ='1234567890';
function vehicle(over={}){return {id:JSON.stringify(['owner-1',over.carId||'car-1']),plate:'12가3456',model:'가상 세단',vin:'kmhsynthetic00001',year:'2020',status:'판매중',purchaseAt:'2026-03-10',soldAt:'',buy:12000000,dealerName:'가상 딜러A',dealerKey:'owner-1',costs:[],income:null,...over};}
const data=(...vehicles)=>M.normalize({complete:true,vehicles});
const H1=M.period('half',2026,1),MAR=M.period('month',2026,3);

test('normalize keeps only vehicle, cost and settlement fields and freezes them',()=>{
 const d=data(vehicle({rrn:'SYNTHETIC_PRIVATE',customerName:'SYNTHETIC_PRIVATE',costs:[{key:'polish',label:'차량광택비용',amount:150000,secret:'SYNTHETIC_PRIVATE'}]}));
 assert(!JSON.stringify(d).includes('SYNTHETIC_PRIVATE'));
 assert.equal(d.vehicles[0].vin,'KMHSYNTHETIC00001');
 assert(Object.isFrozen(d)&&Object.isFrozen(d.vehicles[0])&&Object.isFrozen(d.vehicles[0].costs[0]));
 assert.throws(()=>M.normalize({complete:false,vehicles:[]}));
 assert.throws(()=>M.normalize({complete:true,vehicles:[vehicle(),vehicle()]}),'duplicate ids are rejected');
});

test('periods cover halves and months exactly',()=>{
 assert.deepEqual([H1.start,H1.end],['2026-01-01','2026-06-30']);
 assert.deepEqual([M.period('half',2026,2).start,M.period('half',2026,2).end],['2026-07-01','2026-12-31']);
 assert.deepEqual([M.period('month',2028,2).start,M.period('month',2028,2).end],['2028-02-01','2028-02-29']);
 assert.deepEqual(M.months(H1),['2026-01','2026-02','2026-03','2026-04','2026-05','2026-06']);
 assert.throws(()=>M.period('half',2026,3));
});

test('purchase rows are dated by acquisition, flag every missing field and need review to be ready',()=>{
 const d=data(vehicle(),vehicle({carId:'car-2',purchaseAt:'2026-07-02'}));
 const rows=M.purchaseRows(d,H1);
 assert.equal(rows.length,1,'the July purchase belongs to the second half');
 const r=rows[0];assert.equal(r.state,'missing');
 assert.deepEqual(r.issues.map(i=>i.field).sort(),['doc','name','no']);
 const edits=new Map([[r.id,{doc:'영수증',name:'가상 공급자',no:NO_A}]]);
 assert.equal(M.purchaseRows(d,H1,edits)[0].state,'review','complete rows still wait for the reviewer');
 edits.set(r.id,{...edits.get(r.id),review:true});
 const ready=M.purchaseRows(d,H1,edits)[0];assert.equal(ready.state,'ready');
 assert.deepEqual(M.purchaseExport([ready]),[{doc:'영수증',code:'',no:NO_A,name:'가상 공급자',count:1,model:'가상 세단',qty:1,plate:'12가3456',vin:'KMHSYNTHETIC00001',price:12000000,date:'2026-03-10',review:true}]);
});

test('purchase validation follows the filing layout limits',()=>{
 const base={doc:'계산서',no:BIZ,name:'가상 상사',model:'가상',plate:'12가3456',vin:'VIN',date:'2026-03-10',price:1,code:''};
 assert.deepEqual(M.purchaseIssues(base),[]);
 const fields=r=>M.purchaseIssues({...base,...r}).map(i=>i.field);
 assert.deepEqual(fields({doc:'세금계산서'}),['doc'],'tax invoice purchases are not a credit document type');
 assert.deepEqual(fields({no:'12345'}),['no']);
 assert.deepEqual(fields({name:'가'.repeat(31)}),['name']);
 assert.deepEqual(fields({plate:'1'.repeat(13)}),['plate']);
 assert.deepEqual(fields({vin:'V'.repeat(31)}),['vin']);
 assert.deepEqual(fields({date:'2026-02-30'}),['date']);
 assert.deepEqual(fields({price:0}),['price']);
 assert.deepEqual(fields({price:1e15}),['price'],'more than 15 digits is rejected');
 assert.deepEqual(fields({code:'123456'}),['code']);
 assert.deepEqual(fields({code:'00123'}),[]);
});

test('the same deal recorded twice is kept once and excluded rows never export',()=>{
 const d=data(vehicle(),vehicle({id:JSON.stringify(['company','car-9']),dealerName:'상사',dealerKey:'company'}));
 const rows=M.purchaseRows(d,H1);
 assert.deepEqual(rows.map(r=>[r.state,r.excludeReason]),[['missing',''],['excluded','동일 거래 중복']]);
 const edits=new Map(rows.map(r=>[r.id,{doc:'영수증',name:'가상',no:NO_A,review:true}]));
 const after=M.purchaseRows(d,H1,edits);
 assert.equal(M.purchaseExport(after).length,1);
 edits.set(after[0].id,{...edits.get(after[0].id),excluded:true,excludeReason:'세금계산서 수취'});
 assert.equal(M.purchaseExport(M.purchaseRows(d,H1,edits)).length,0);
});

test('expenses: the purchase is one dated line, spending keeps its own date and undated items stay apart',()=>{
 const d=data(vehicle({purchaseAt:'2025-11-02',costs:[{key:'polish',label:'차량광택비용',amount:150000},{key:'repair',label:'범퍼 수리',amount:300000},{key:'acquisitionTax',label:'취득세',amount:50000}]}),
  vehicle({carId:'car-2',purchaseAt:'2026-08-01',costs:[{key:'polish',label:'차량광택비용',amount:1}]}),
  vehicle({carId:'car-3',purchaseAt:'2026-02-01',buy:7000000,invoice:true}));
 const groups=M.expenseGroups(d,H1);
 assert.equal(groups.length,2,'a vehicle bought after the period has nothing in it');
 const old=groups.find(g=>g.vehicle.purchaseAt==='2025-11-02');
 assert.equal(old.items.length,3,'an earlier purchase shows its undated spending, but not its purchase line');
 assert(old.items.every(i=>i.date===''&&!i.dateKnown&&!i.purchase));
 assert.deepEqual([old.total,old.undatedCount,old.undatedTotal],[0,3,500000],'undated spending is counted apart, not in the period total');
 assert.deepEqual(old.items.map(i=>i.state),['unknown','unknown','review'],'taxes start in separate review');
 const fresh=groups.find(g=>g.vehicle.purchaseAt==='2026-02-01');
 assert.deepEqual(fresh.items.map(i=>[i.item,i.date,i.amount,i.proof,i.purchase]),[['차량 매입','2026-02-01',7000000,'세금계산서',true]]);
 assert.equal(fresh.total,7000000);
 assert.deepEqual(M.expenseExport(groups).map(r=>[r.item,r.date]),[['차량 매입','2026-02-01']],'undated spending is never exported');
 const [polish,repair]=old.items;
 const edits=new Map([[polish.id,{date:'2025-12-20',proof:'카드전표'}],[repair.id,{date:'2026-02-03',vendor:'가상 공업사',proof:'이체내역만'}]]);
 const after=M.expenseGroups(d,H1,edits).find(g=>g.vehicle.purchaseAt==='2025-11-02');
 assert.equal(after.items.length,2,'spending dated before the period leaves it');
 assert.equal(after.items.find(i=>i.id===repair.id).state,'missing');
 assert.deepEqual([after.total,after.undatedCount],[300000,1]);
 assert.deepEqual(M.expenseExport(M.expenseGroups(d,H1,edits)).map(r=>[r.item,r.date,r.proof]),[['범퍼 수리','2026-02-03','이체내역만'],['차량 매입','2026-02-01','세금계산서']]);
 // The same undated item is not counted in every month: a month total never includes it.
 for(const m of [1,2,3])assert.equal(M.expenseExport(M.expenseGroups(d,M.period('month',2026,m))).filter(r=>r.item==='취득세').length,0);
 for(const proof of ['세금계산서','계산서','카드전표','현금영수증'])assert.equal(M.proofState(proof),'received');
 for(const proof of ['이체내역만','간이영수증','증빙 없음'])assert.equal(M.proofState(proof),'missing');
 assert.equal(M.proofState(''),'unknown');
});

test('a supplemented purchase date decides the period; undated purchases are listed until dated',()=>{
 const d=data(vehicle({purchaseAt:''}),vehicle({carId:'car-2',purchaseAt:'2026-03-10',plate:'99하9999'}));
 let rows=M.purchaseRows(d,H1);
 const undated=rows.find(r=>!r.date);assert(undated);assert(undated.issues.some(i=>i.field==='date'));
 assert(M.purchaseRows(d,M.period('half',2026,2)).some(r=>r.id===undated.id),'an undated purchase shows in every period');
 const moved=rows.find(r=>r.date==='2026-03-10'),edits=new Map([[moved.id,{date:'2026-08-05'}],[undated.id,{date:'2026-04-01'}]]);
 rows=M.purchaseRows(d,H1,edits);
 assert(!rows.some(r=>r.id===moved.id),'a purchase moved to August leaves the first half');
 assert.equal(rows.find(r=>r.id===undated.id).date,'2026-04-01');
 assert(M.purchaseRows(d,M.period('half',2026,2),edits).some(r=>r.id===moved.id));
 assert(!M.purchaseRows(d,M.period('half',2026,2),edits).some(r=>r.id===undated.id),'once dated it no longer appears everywhere');
});

test('tax invoice purchases are excluded, from the source flag or the chosen document type, and the supplier name defaults from the source',()=>{
 const d=data(vehicle({invoice:true,supplierName:'가상 법인'}),vehicle({carId:'car-2',plate:'77사7777',supplierName:'가상 개인'}));
 const rows=M.purchaseRows(d,H1);
 const invoice=rows.find(r=>r.plate==='12가3456'),plain=rows.find(r=>r.plate==='77사7777');
 assert.deepEqual([invoice.doc,invoice.state,invoice.excludeReason,invoice.name],['세금계산서','excluded','세금계산서 수취','가상 법인']);
 assert.equal(plain.name,'가상 개인');
 const chosen=M.purchaseRows(d,H1,new Map([[plain.id,{doc:'세금계산서',no:NO_A,review:true}]])).find(r=>r.id===plain.id);
 assert.equal(chosen.state,'excluded');assert.equal(M.purchaseExport([chosen]).length,0);
 const back=M.purchaseRows(d,H1,new Map([[invoice.id,{doc:'계산서',no:BIZ,review:true}]])).find(r=>r.id===invoice.id);
 assert.equal(back.state,'ready','choosing another document type brings it back');
 assert(M.PURCHASE_DOC_OPTIONS.includes('세금계산서')&&!M.PURCHASE_DOCS.includes('세금계산서'));
});

test('duplicates are decided over the whole list, so filtering cannot revive a copy',()=>{
 const d=data(vehicle(),vehicle({id:JSON.stringify(['company','copy']),dealerName:'상사',dealerKey:'company'}));
 const copies=M.duplicates(d);assert.equal(copies.size,1);
 const companyOnly=M.purchaseRows(d,H1,new Map(),copies).filter(r=>r.dealerKey==='company');
 assert.deepEqual(companyOnly.map(r=>r.state),['excluded'],'the company copy stays excluded when only its dealer is shown');
 assert.deepEqual(M.expenseGroups(d,H1).map(g=>g.items.filter(i=>i.purchase).length),[1],'the copy adds no second purchase line');
});

function sold(carId,soldAt,over={}){return vehicle({carId,status:'판매완료',soldAt,income:{complete:true,dealerAmount:1000000,brokerAmount:0,brokerName:'',brokerIdentityStored:false,...over}});}

test('payroll merges only by the same 13-digit number, never by a name',()=>{
 const d=data(sold('c1','2026-03-05',{brokerAmount:200000,brokerName:'가상 알선',brokerIdentityStored:true}),sold('c2','2026-03-20',{brokerAmount:300000,brokerName:'가상 알선'}),sold('c3','2026-03-25'));
 const {entries,pending}=M.payrollEntries(d,MAR);assert.equal(pending.length,0);
 assert.deepEqual(entries.map(e=>e.role).sort(),['담당','담당','담당','알선','알선']);
 let people=M.payrollPeople(entries);
 const brokers=people.filter(p=>p.name==='가상 알선');
 assert.equal(brokers.length,2,'two same-name brokers without numbers stay apart');
 assert(brokers.every(p=>!p.ready&&p.issues.includes('주민번호 필요')));
 // The dealer's own account number applies to all of their sales.
 const numbers=new Map([['member:owner-1',NO_A]]);
 const brokerIds=entries.filter(e=>e.role==='알선').map(e=>e.id);
 numbers.set(brokerIds[0],NO_B);numbers.set(brokerIds[1],NO_B);
 people=M.payrollPeople(entries,numbers);
 assert.deepEqual(people.map(p=>[p.name,p.amount,p.entries.length,p.ready]),[['가상 딜러A',3000000,3,true],['가상 알선',500000,2,true]]);
 assert.deepEqual(M.payrollExport(people),[{month:'2026-03',name:'가상 딜러A',no:NO_A,amount:3000000},{month:'2026-03',name:'가상 알선',no:NO_B,amount:500000}]);
});

test('one number with two different names is held for review, not exported',()=>{
 const d=data(sold('c1','2026-03-05',{brokerAmount:200000,brokerName:'가상 갑'}),sold('c2','2026-03-06',{brokerAmount:200000,brokerName:'가상 을'}));
 const {entries}=M.payrollEntries(d,MAR),numbers=new Map(entries.filter(e=>e.role==='알선').map(e=>[e.id,NO_B]));
 const conflict=M.payrollPeople(entries,numbers).find(p=>p.no===NO_B);
 assert.equal(conflict.ready,false);assert(conflict.issues.includes('같은 번호에 이름이 다릅니다'));
 assert(!M.payrollExport(M.payrollPeople(entries,numbers)).some(r=>r.no===NO_B));
});

test('payroll uses sale month as a reference, keeps unfinished settlements out and accepts edits and manual rows',()=>{
 const d=data(sold('c1','2026-03-05'),vehicle({carId:'c2',status:'판매완료',soldAt:'2026-03-06',income:{complete:false}}),sold('c3','2026-04-01'));
 const {entries,pending}=M.payrollEntries(d,MAR);
 assert.equal(entries.length,1);assert.equal(pending.length,1);
 const edits=new Map([[entries[0].id,{amount:900000,month:'2026-03'}]]);
 const manual=[{id:'manual-1',month:'2026-03',name:'가상 수기',amount:400000},{id:'manual-2',month:'2026-05',name:'범위 밖',amount:1}];
 const next=M.payrollEntries(d,MAR,edits,manual).entries;
 assert.deepEqual(next.map(e=>[e.name,e.amount]),[['가상 딜러A',900000],['가상 수기',400000]]);
 const excluded=M.payrollEntries(d,MAR,new Map([[entries[0].id,{excluded:true}]])).entries;
 assert.equal(M.payrollPeople(excluded).length,0,'excluded entries leave the totals');
});

test('a payment moved to another month follows that month, not its sale month',()=>{
 const d=data(sold('c1','2026-03-05'));
 const id=M.payrollEntries(d,MAR).entries[0].id,edits=new Map([[id,{month:'2026-04'}]]);
 assert.equal(M.payrollEntries(d,MAR,edits).entries.length,0,'it leaves March');
 const april=M.payrollEntries(d,M.period('month',2026,4),edits).entries;
 assert.deepEqual(april.map(e=>[e.month,e.saleMonth]),[['2026-04','2026-03']]);
 assert.equal(M.payrollEntries(d,H1,edits).entries.length,1,'a half-year view shows it once');
});

test('a payment identity conflict across months blocks both rows before download',()=>{
 const entries=['2026-02','2026-03'].map((month,i)=>({month,id:String(i),name:['가상가','가상나'][i],amount:100}));
 const people=M.payrollPeople(entries,new Map([['0',NO_A],['1',NO_A]]));
 assert.equal(people.length,2);assert.equal(M.payrollExport(people).length,0);
});
test('no silent truncation of long expense lists, and corrected dates precede the purchase if entered',()=>{
 const costs=Array.from({length:301},()=>({key:'repair',label:'가상 수리',amount:10}));
 const d=data(vehicle({costs})),g=M.expenseGroups(d,MAR)[0];
 assert.equal(g.undatedCount,301);
 const earlier=M.expenseGroups(d,M.period('month',2026,2),new Map([[g.items[1].id,{date:'2026-02-28'}]]));
 assert.equal(M.expenseExport(earlier).length,1);
});
test('numbers are masked by default and formatted only when asked',()=>{
 assert.equal(M.mask(NO_A),'900101-1******');
 assert.equal(M.mask(BIZ),'123-45-*****');
 assert.equal(M.format(NO_A),'900101-1000001');
 assert.equal(M.format(BIZ),'123-45-67890');
 assert.equal(M.digits('900101-1000001'),NO_A);
});
