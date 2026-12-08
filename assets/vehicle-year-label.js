/* Vehicle model-year labels only. Dates, editing values and exports keep full years. */
(function(root){'use strict';if(root.SnoteVehicleYear)return;
 const MONTH=/^([0-9]{4})-(0[1-9]|1[0-2])$/;
 function value(car){
  if(car===null||car===undefined)return '';
  if(typeof car!=='object')return String(car);
  const year=car.year===null||car.year===undefined?'':String(car.year),month=String(car.yearMonth??'');
  return MONTH.test(month)&&year!==''&&Number(month.slice(0,4))===Number(year)?month:year;
 }
 function label(car,{empty='-',yearSuffix='년식'}={}){
  const raw=value(car).trim();if(!raw||raw==='0')return String(empty);
  const matched=/^([0-9]{4})(?:[-/.](0?[1-9]|1[0-2]))?$/.exec(raw);
  if(!matched)return raw+String(yearSuffix);
  const year=matched[1].startsWith('20')?matched[1].slice(2):matched[1];
  return matched[2]?year+'년'+Number(matched[2])+'월':year+String(yearSuffix);
 }
 const api=Object.freeze({value,label});root.SnoteVehicleYear=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis==='object'?globalThis:window);
