'use strict';
// v2.373 · 수익·정산 여섯 카드와 차량별 예상 매출이익을 로그인한 소유자 ID 기준으로 계산하는지,
// 실제 snote-app-core.js 코드를 가상 다계정 데이터로 실행해 확인한다. 브라우저·네트워크·실제 데이터 없음.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..');
const core=fs.readFileSync(path.join(ROOT,'snote-app-core.js'),'utf8');
const index=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
function between(start,end){const a=core.indexOf(start),b=core.indexOf(end,a+start.length);assert(a>=0&&b>a,start+' … '+end);return core.slice(a,b);}
function line(start){const a=core.indexOf(start),b=core.indexOf('\n',a);assert(a>=0&&b>a,start);return core.slice(a,b);}
const code=[
 line('function esc(s)'),line('function num(n)'),line('function salePrice(c)'),line('const COST_FIELDS='),line('const DIRECT_COST_KEYS='),
 between('function normalizeCosts(c)','function cleanLoanInput('),
 between('function padMonth(d)','function marginTrendSVG('),
 between('function buildStats(){','/* The sales period is a view filter.')
].join('\n');

class FixedDate extends Date{constructor(...args){super(...(args.length?args:[2026,11,16,9,0,0]));}static now(){return new FixedDate().getTime();}}
const A='dealer-a-alias',B='dealer-b-alias',ADMIN='admin-alias';
const car=(id,ownerId,extra={})=>({id,ownerId,model:'가상 차량 '+id,plate:'00가'+String(id).padStart(4,'0').slice(-4),status:'판매중',buy:10000000,sell:12000000,costs:{},repairItems:[],customCosts:{},customCostLabels:{},inventoryLoan:0,inventoryLender:'',...extra});
const sold=(id,ownerId,soldAt,extra={})=>car(id,ownerId,{status:'판매완료',soldAt,soldPrice:13000000,purchaseAt:'2026-11-01',...extra});
const CUSTOM='custom-11111111-2222-4333-8444-555555555555';
function fleet(){return [
 car(1,A,{costs:{bodywork:300000,incomeTax:200000,advertising:50000},repairItems:[{amount:120000}],customCosts:{[CUSTOM]:70000},customCostLabels:{[CUSTOM]:'탁송비'},inventoryLoan:6000000,inventoryLender:'합성캐피탈'}),
 car(2,A,{buy:8000000,sell:9500000,inventoryLoan:4000000,inventoryLender:'합성캐피탈',interest:33000}),
 car(3,A,{buy:5000000,sell:5400000,inventoryLoan:2000000,inventoryLender:''}),
 car(4,A,{buy:3000000,sell:3300000,inventoryLoan:0,inventoryLender:'다른금융'}),
 sold(5,A,'2026-12-03',{costs:{purchaseFee:100000,incomeTax:150000},income:250000}),
 sold(6,A,'2026-12-10',{buy:15000000,soldPrice:14200000,costs:{polish:80000}}),
 sold(7,A,'2026-11-28'),
 car(11,B,{buy:20000000,sell:26000000,inventoryLoan:15000000,inventoryLender:'합성캐피탈'}),
 sold(12,B,'2026-12-05',{soldPrice:30000000}),
 car(21,ADMIN,{buy:7000000,sell:7700000,inventoryLoan:1000000,inventoryLender:'관리자금융'}),
 sold(22,ADMIN,'2026-12-01',{soldPrice:9000000,buy:8000000})
];}
function fakeElement(){const el={innerHTML:'',textContent:'',children:[],focused:0,listeners:{},querySelectorAll:()=>[],querySelector:()=>null,addEventListener(type,fn){(el.listeners[type]??=[]).push(fn);},replaceChildren(){el.innerHTML='';},focus(){el.focused++;},isConnected:true};return el;}
function fixture({user={username:A,role:'dealer'},rows=fleet(),filter='all',page='finance'}={}){
 const nodes=new Map([['stats',fakeElement()]]);
 const world={Date:FixedDate,console,Number,Math,Object,Array,String,JSON,Map,Set,Intl,cars:rows,currentUser:user,route:page,analytics:0,
  window:{},document:{createElement:()=>{throw Error('no dialog in this fixture');},querySelector:()=>null,body:{append(){}}},
  $:id=>nodes.get(id)??null,ico:()=>'<svg></svg>',renderDashboardAnalytics(){world.analytics++;},
  isAccountant:()=>world.currentUser?.role==='accountant',isSnoteAdmin:()=>world.currentUser?.role==='admin',isFinanceManager:()=>['accountant','admin'].includes(world.currentUser?.role),accountantFilter:()=>filter,
  snote239Interest:c=>Number.isFinite(c?.interest)?{ready:true,amountWon:c.interest}:{ready:false},
  normalizeRepairItems:c=>Array.isArray(c?.repairItems)?c.repairItems:[],
  globalThis:null};
 world.globalThis=world;
 world.SnoteCustomCosts=(()=>{const box={};vm.runInNewContext(fs.readFileSync(path.join(ROOT,'assets/custom-cost-model.js'),'utf8'),{globalThis:box});return box.SnoteCustomCosts;})();
 world.SnoteSaleRegistrationModel={incomeWon:c=>Number(c?.income||0)};
 vm.createContext(world);vm.runInContext(code,world);
 return {world,nodes,run:src=>vm.runInContext(src,world)};
}
const plain=html=>String(html).replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();

const financeVehicleNames = [
 {fields:{make:'현대',model:'제네시스 쿠페'},label:'제네시스 쿠페'},
 {fields:{make:'현대',model:'제네시스 DH'},label:'제네시스 DH'},
 {fields:{make:'현대',model:'현대 제네시스 DH'},label:'제네시스 DH'},
 {fields:{make:'',brand:'Hyundai',model:'Genesis Coupe'},label:'Genesis Coupe'},
 {fields:{manufacturer:'벤츠',model:'마이바흐 S 580 4MATIC'},label:'마이바흐 S 580 4MATIC'},
 {fields:{make:'',taxonomyCatalogRef:{make:'현대'},model:'제네시스 BH'},label:'제네시스 BH'},
 {fields:{make:'제네시스',model:'제네시스 GV80'},label:'GV80'},
 {fields:{make:'기아',model:'기아K5'},label:'K5'},
 {fields:{make:'테슬라',model:'테슬라 모델 Y 롱레인지'},label:'모델 Y 롱레인지'},
 {fields:{make:'벤츠',model:'Mercedes Benz C 200'},label:'C 200'},
 {fields:{make:'랜드로버',model:'Land Rover · 디펜더'},label:'디펜더'},
 {fields:{make:'폴스타',model:'폴스타 폴스타 2'},label:'폴스타 2'},
 {fields:{make:'현대',model:'더 뉴 그랜저'},label:'더 뉴 그랜저'},
 {fields:{model:'BMW 520d'},label:'520d'},
 {fields:{make:'현대',model:'',name:'제네시스 쿠페 2.0'},label:'제네시스 쿠페 2.0'}
];

for (const kind of ['sales','profit']) {
 test(`${kind} detail only removes the matching manufacturer prefix from vehicle names`, () => {
  const rows = financeVehicleNames.map(({fields}, index) =>
   sold(index + 1, A, `2026-12-${String(index + 1).padStart(2, '0')}`, fields));
  const f = fixture({rows});
  vm.runInNewContext(fs.readFileSync(path.join(ROOT,'assets/manufacturer-icons.js'),'utf8'), {
   window:f.world, URL,
   document:{currentScript:{src:'https://snote.test/assets/manufacturer-icons.js'},readyState:'loading',addEventListener(){}}
  });
  assert.equal(typeof f.world.SnoteVehicleListName?.format, 'function');

  const model = f.run('snoteDealerFinanceModel()');
  const html = f.run('snoteFinanceDetailHTML')(kind, model);
  const names = Array.from(html.matchAll(/<td class="snote-fd-car" data-label="[^"]+">([^<]*)/g), match => match[1]);
  assert.deepEqual(names, financeVehicleNames.map(({label}) => label));
  assert.deepEqual(Array.from(model[kind].rows, row => row.name),
   financeVehicleNames.map(({fields}) => fields.model || fields.name));
  assert.deepEqual(rows.map(row => row.model), financeVehicleNames.map(({fields}) => fields.model));
 });
}

test('every figure is the signed-in dealer’s own: other dealers and the dealer filter never leak in',()=>{
 for(const filter of ['all',B,ADMIN]){
  const f=fixture({filter}),m=f.run('snoteDealerFinanceModel()');
  assert.equal(m.inventoryCount,4);assert.equal(m.sales.count,2);
  assert.deepEqual([...m.sales.rows.map(r=>r.id)],['5','6']);
  assert.equal(m.loans.total,12000000);
  assert(!m.profit.rows.some(r=>['12','22'].includes(r.id)));
 }
});

test('an admin’s finance page counts only the admin’s own vehicles, not the whole company',()=>{
 const f=fixture({user:{username:ADMIN,role:'admin'},filter:A}),m=f.run('snoteDealerFinanceModel()');
 assert.equal(m.inventoryCount,1);assert.equal(m.sales.count,1);assert.equal(m.loans.total,1000000);
 assert.equal(m.cash.total,7000000-1000000);assert.equal(m.profit.total,9000000-8000000);
 assert.equal(f.run('monthlyDashboardData().current.margin'),1000000,'the revenue report below the cards uses the same scope');
});

test('an accountant and a signed-out page own nothing here',()=>{
 assert.equal(fixture({user:{username:'acct',role:'accountant'}}).run('snoteFinanceScopeCars().length'),0);
 assert.equal(fixture({user:null}).run('snoteFinanceScopeCars().length'),0);
 assert.equal(fixture({user:{username:'',role:'dealer'}}).run('snoteFinanceScopeCars().length'),0);
});

test('cash investment breakdown adds up to the existing won formula, interest in and income tax out',()=>{
 const f=fixture(),m=f.run('snoteDealerFinanceModel()'),c=m.cash;
 const costSum=c.costs.reduce((s,r)=>s+r.amount,0);
 assert.equal(c.buy,10000000+8000000+5000000+3000000);
 assert.equal(c.buy+costSum,c.inventoryTotal);
 assert.equal(c.inventoryTotal-c.loans,c.total);
 assert(!c.costs.some(r=>r.label==='소득세'),'income tax is not part of cash investment');
 assert.equal(c.costs.find(r=>r.label==='재고이자').amount,33000);
 assert.equal(c.costs.find(r=>r.label==='수리비').amount,120000);
 assert.equal(c.costs.find(r=>r.label==='탁송비').amount,70000);
 // Same answer as the pre-existing whole-list helper applied to this owner's cars only.
 f.world.cars=f.world.cars.filter(row=>row.ownerId===A);
 assert.equal(f.run('inventoryFinanceTotals().cashInvestment'),c.total);
 assert.equal(c.total,26000000+300000+50000+120000+70000+33000-12000000);
});

test('loan balance groups by lender, keeps an unassigned row, and skips cars without a balance',()=>{
 const l=fixture().run('snoteDealerFinanceModel()').loans;
 assert.deepEqual(Array.from(l.rows,r=>[r.name,r.count,r.amount,r.unassigned]),[['합성캐피탈',2,10000000,false],['금융사 미지정',1,2000000,true]]);
 assert.equal(l.rows.reduce((s,r)=>s+r.amount,0),l.total);assert.equal(l.count,3);
});

test('this month’s profit = actual sales + extra income − purchase − every cost, matching the month report',()=>{
 const f=fixture(),m=f.run('snoteDealerFinanceModel()'),p=m.profit;
 const costSum=p.costs.reduce((s,r)=>s+r.amount,0);
 assert.equal(p.revenue,13000000+14200000);assert.equal(p.income,250000);assert.equal(p.buy,10000000+15000000);
 assert.equal(p.revenue+p.income-p.buy-costSum,p.total);
 assert.equal(p.rows.reduce((s,r)=>s+r.margin,0),p.total);
 for(const r of p.rows)assert.equal(r.price+r.income-r.buy-r.costs,r.margin);
 assert(p.costs.some(r=>r.label==='소득세'&&r.amount===150000),'the month profit keeps income tax, like the existing report');
 assert.equal(f.run('monthlyDashboardData().current.margin'),p.total);
 assert.equal(f.run("monthMarginStats('2026-12',cars.filter(c=>c.ownerId==='"+A+"')).margin"),p.total);
 assert.deepEqual([...m.sales.rows.map(r=>r.soldAt)],['2026-12-03','2026-12-10'],'sales list is in sale-date order');
 assert.equal(m.sales.total,27200000);
});

test('sold vehicles leave the inventory, projected profit, loans and cash at once',()=>{
 const f=fixture(),before=f.run('snoteDealerFinanceModel()');
 f.run("cars.find(c=>c.id===2).status='판매완료';cars.find(c=>c.id===2).soldAt='2026-12-15';cars.find(c=>c.id===2).soldPrice=9600000;");
 const after=f.run('snoteDealerFinanceModel()');
 assert.equal(after.inventoryCount,before.inventoryCount-1);assert.equal(after.loans.total,before.loans.total-4000000);
 assert.equal(after.sales.count,before.sales.count+1);
 assert.equal(after.projected,before.projected-(9500000-8000000-33000));
});

test('cards render six figures, four of them as buttons, with the same numbers as the model',()=>{
 const f=fixture(),m=f.run('snoteDealerFinanceModel()');f.run('buildStats()');
 const html=f.nodes.get('stats').innerHTML;
 assert.equal((html.match(/class="stat(?: stat-detail)?"/g)||[]).length,6);
 assert.deepEqual([...html.matchAll(/data-finance-detail="(\w+)"/g)].map(x=>x[1]),['sales','profit','loans','cash']);
 assert.equal((html.match(/<button type="button"/g)||[]).length,4);
 const text=plain(html);
 for(const value of [m.inventoryCount+' 대',f.run('num')(m.projected)+' 원',m.sales.count+' 대',f.run('num')(m.profit.total)+' 원',f.run('num')(m.loans.total)+' 원',f.run('num')(m.cash.total)+' 원'])assert(text.includes(value),value);
 assert.equal(f.world.analytics,1);
});

test('detail views escape vehicle text and show an empty state instead of a blank table',()=>{
 const rows=[sold(1,A,'2026-12-02',{model:'<img src=x onerror=alert(1)>',plate:'"><script>'})];
 const f=fixture({rows}),m=f.run('snoteDealerFinanceModel()');
 for(const kind of ['sales','profit']){const html=f.run('snoteFinanceDetailHTML')(kind,m);assert(!html.includes('<img'));assert(!html.includes('<script>'));assert(html.includes('&lt;img'));}
 for(const kind of ['cash','loans'])assert.match(f.run('snoteFinanceDetailHTML')(kind,m),/snote-fd-empty/);
 const none=fixture({rows:[]}),empty=none.run('snoteDealerFinanceModel()');
 for(const kind of ['sales','profit','cash','loans'])assert.match(none.run('snoteFinanceDetailHTML')(kind,empty),/snote-fd-empty/);
});

test('the detail lines show exactly the totals of the cards',()=>{
 const f=fixture(),m=f.run('snoteDealerFinanceModel()'),num=f.run('num');
 const cash=plain(f.run('snoteFinanceDetailHTML')('cash',m)),profit=plain(f.run('snoteFinanceDetailHTML')('profit',m)),loans=plain(f.run('snoteFinanceDetailHTML')('loans',m)),sales=plain(f.run('snoteFinanceDetailHTML')('sales',m));
 assert(cash.includes('현금 투자금 '+num(m.cash.total)+'원'));assert(cash.includes('재고대출금 차감 − '+num(m.cash.loans)+'원'));
 assert(profit.includes('이번달 수익 '+num(m.profit.total)+'원'));assert(loans.includes('합계 '+m.loans.count+'대 '+num(m.loans.total)+'원'));
 assert(sales.includes('합계 '+m.sales.count+'대 '+num(m.sales.total)+'원'));
});

test('an open detail closes when the account or page changes and redraws for the same owner',()=>{
 const f=fixture();let closed=0,rendered=0;
 assert.equal(typeof f.run('snoteCloseFinanceDetail'),'function');
 f.world.__close=()=>closed++;f.world.__render=()=>rendered++;
 f.run('snoteCloseFinanceDetail=()=>{__close();snoteFinanceDetailState=null};snoteRenderFinanceDetail=()=>__render();');
 f.run(`snoteFinanceDetailState={kind:'cash',owner:'${A}',opener:null}`);f.run('snoteSyncFinanceDetail()');assert.equal(rendered,1);assert.equal(closed,0);
 f.world.currentUser={username:B,role:'dealer'};f.run('snoteSyncFinanceDetail()');assert.equal(closed,1);assert.equal(f.run('snoteFinanceDetailState'),null);
 f.world.currentUser={username:A,role:'dealer'};f.run(`snoteFinanceDetailState={kind:'cash',owner:'${A}',opener:null}`);f.world.route='buy';f.run('snoteSyncFinanceDetail()');assert.equal(closed,2);
 assert.equal(f.run("route='finance';currentUser={username:'acct',role:'accountant'};snoteOpenFinanceDetail('cash',null)"),false,'an accountant cannot open the dealer detail');
 assert.equal(f.run(`currentUser={username:'${A}',role:'dealer'};snoteOpenFinanceDetail('nope',null)`),false);
});

test('the page wiring keeps the table, pager, filter bar and cache keys on the owner scope',()=>{
 const alt=between('function buildAlt(){','\n$(\'alt-title\')');
 assert.match(alt,/isAccountant\(\)\?cars\.filter\(c=>c\.status!=='판매완료'&&\(accountantFilter\(\)==='all'\|\|c\.ownerId===accountantFilter\(\)\)\):snoteFinanceScopeCars\(\)\.filter\(c=>c\.status!=='판매완료'\)/);
  assert.match(alt,/if\(route==='finance'\)\{if\(!isAccountant\(\)\)buildStats\(\);/,'entering the finance page redraws cards and the report from the latest vehicles');
 assert.match(core,/JSON\.stringify\(\[currentUser\?\.username,isAccountant\(\)\?accountantFilter\(\):'own'\]\)/);
 assert.match(core,/\|\|route==='finance'&&!isAccountant\(\);/,'the dealer filter bar is hidden on an admin’s own finance page');
 assert.match(core,/if\(next!=='finance'\)window\.snoteCloseFinanceDetail\?\.\(\);/,'navigate works even where only navigate is loaded');
 assert.equal((core.match(/window\.snoteCloseFinanceDetail\?\.\(\)/g)||[]).length>=2,true,'logout resets close the detail');
 const coreKeys=[...index.matchAll(/(?:href|src)="snote-app-core\.js\?v=(\d+\.\d+)"/g)].map(m=>m[1]);
 assert.deepEqual(coreKeys,['2.425','2.425'],'the preload and runtime script must both point to the refreshed core');
 assert.match(index,/assets\/dealer-finance-detail\.css\?v=2\.373/);
  // The edited core is refreshed; unchanged finance styles keep their cache key.
  const release = index.match(/data-snote-release="(\d+\.\d+)"/)?.[1];
  const [major, minor] = release.split('.').map(Number);
  assert.ok(major > 2 || (major === 2 && minor >= 373));
  assert.ok(index.includes('<meta name="snote-deployment" content="' + release + '" />'));
  assert.ok(index.includes('assets/release-info.js?v=' + release + '"'));
 assert(fs.existsSync(path.join(ROOT,'assets/dealer-finance-detail.css')));
});

test('the dealer filter bar is hidden on an admin’s own finance page by navigate and by every redraw',()=>{
 const nav=core.match(/if\(accBar\)accBar\.hidden=[^;]*;/)[0];
 const redraw=core.match(/bar\.hidden=!isFinanceManager\(\)[^;]*;/)[0];
 const run=(statement,role,page)=>{const bar={hidden:false},world={accBar:bar,bar,next:page,route:page,isFinanceManager:()=>['admin','accountant'].includes(role),isAccountant:()=>role==='accountant',snote239AccountantPage:()=>false};vm.runInNewContext(statement,world);return bar.hidden;};
 for(const statement of [nav,redraw]){
  assert.equal(run(statement,'admin','finance'),true,'admin: acctFinance → finance hides the filter');
  assert.equal(run(statement,'admin','acctFinance'),false,'admin: the company view keeps its filter');
  assert.equal(run(statement,'accountant','finance'),false,'accountant: the purchase summary keeps its filter');
  assert.equal(run(statement,'dealer','finance'),true);
 }
});
