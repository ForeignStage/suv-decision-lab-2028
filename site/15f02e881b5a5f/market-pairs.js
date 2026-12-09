import {evidenceFacets,isHistoricalEvidence} from './retrieval.js';
// Numbers and card IDs never determine whether two series can be compared.
function context(c){
 if(!Number.isFinite(c.value)||c.unit!=='%'||!isHistoricalEvidence(c))return null;
 const f=evidenceFacets(c),period=String(c.period||'');
 if(f.region!=='全国'||f.channel!=='retail'||f.metric_kind!=='yoy'||!['all','unknown'].includes(f.price_band)||!['all','unknown'].includes(f.body_type))return null;
 if(!/整月|全月/.test(period)&&c.period_kind!=='整月')return null;
 if(/部分月|前\d+日|累计|周|旬/.test(period))return null;
 const ym=period.match(/((?:19|20)\d{2})\s*(?:[-/.年])\s*(\d{1,2})/);if(!ym)return null;
 const subject=String(c.object||'').replace(/\s/g,'');
 const role=subject==='全国乘用车'&&f.powertrain==='all'?'agg':
  (['燃油乘用车','全国燃油乘用车'].includes(subject)||subject==='燃油车'&&/全国乘用车/.test(c.section||c.report||''))&&f.powertrain==='fuel'?'sub':null;
 return role?{key:ym[1]+'-'+ym[2].padStart(2,'0'),role}:null;
}
export function selectComparableFuelYoyPair(cards){
 const bins=new Map();for(const c of cards||[]){const info=context(c);if(!info)continue;const g=bins.get(info.key)||{agg:[],sub:[]};g[info.role].push(c);bins.set(info.key,g);}
 for(const key of [...bins.keys()].sort().reverse()){const g=bins.get(key);if(g.agg.length&&g.sub.length&&[g.agg,g.sub].every(xs=>new Set(xs.map(c=>c.value)).size===1))return {agg:g.agg[0],sub:g.sub[0]};}
 return null;
}
