'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../snote-app-cloud.js'),'utf8');
const extract=name=>{const line=source.split('\n').find(value=>value.startsWith('function '+name+'('));assert(line,name);if(line.endsWith('}'))return line;const found=source.match(new RegExp('^function '+name+'\\([^\\n]*\\n[\\s\\S]*?^}','m'));assert(found,name);return found[0];};
const USER='11111111-1111-4111-8111-111111111111',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const alias=id=>'cld_'+id.replaceAll('-','').slice(0,18);
function fixture(){
 const S={ready:true,loading:false,client:{},user:{id:USER},company:{id:COMPANY},members:[{user_id:USER,company_id:COMPANY,active:true,role:'dealer'}]},currentUser={username:alias(USER),role:'dealer'},car={id:'synthetic-car',ownerId:alias(USER),plate:'12가3456',vin:' wby41du02ps123456 ',status:'판매중'};
 const state={S,currentUser,cars:[car],car,visible:true,route:'buy',snote224VehicleOpen:1,snoteEncarLinksEpoch:1,activeCarId:null,snoteEncarLinksOverlay:{classList:{contains:()=>false}},ownerAlias:alias,snoteCompanyOwnerRows:()=>S.members,isPurchaseListRoute:()=>true,snotePurchaseCarVisible:()=>state.visible};
 vm.createContext(state);vm.runInContext(['snoteEncarLinksPlate','snote145EncarContext','snote145EncarCurrent'].map(extract).join('\n'),state);
 return{...state,state,context:()=>state.snote145EncarContext(car.id,'list'),current:base=>state.snote145EncarCurrent(base)};
}
test('optional VIN is normalized in the real authenticated context without changing the vehicle',()=>{
 const f=fixture(),base=f.context();assert.equal(base.vin,'WBY41DU02PS123456');assert.equal(base.plate,'12가3456');assert.equal(f.car.vin,' wby41du02ps123456 ');assert(f.current(base));f.car.vin='WBY41DU02PS123456';assert(f.current(base));
 for(const value of ['',null,'INVALID','WBY41DU02PS12345I']){f.car.vin=value;assert.equal(f.context().vin,'');assert(!f.current(base));}
});
test('VIN, actor, role, client, company and visibility changes invalidate an earlier advertisement lookup',()=>{
 const changes=[f=>{f.car.vin='WBY41DU02PS654321';},f=>{f.car.plate='34나5678';},f=>{f.car.status='판매완료';},f=>{f.S.client={};},f=>{f.S.user={id:USER};},f=>{f.S.company={id:COMPANY};},f=>{f.state.currentUser={...f.currentUser};},f=>{f.S.members[0].active=false;},f=>{f.currentUser.role='admin';},f=>{f.S.ready=false;},f=>{f.S.loading=true;},f=>{f.state.visible=false;}];
 for(const change of changes){const f=fixture(),base=f.context();assert(base);change(f);assert.equal(f.current(base),false);}
});
