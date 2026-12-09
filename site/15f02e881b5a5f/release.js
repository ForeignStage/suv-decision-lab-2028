import {analyzeVolumeBridge} from './volume-bridge.js';
import {BUILD_ID,STANDARD_TEMPLATE_SHA256} from './build-info.js';
import {parseScenario} from './scenario.js';
import {sha256} from './vendor/identity/sha256.mjs';
const utf8=new TextEncoder();
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,sorted(v[k])])):v;
const digest=value=>Array.from(sha256(utf8.encode(JSON.stringify(sorted(value)))),b=>b.toString(16).padStart(2,'0')).join('');
export function reviewBinding(raw){return digest({case_id:raw.case_id,question:raw.question,assumptions:raw.assumptions,brief_outline:raw.brief_outline,cards:raw.market_cards,volume_bridge:raw.volume_bridge?analyzeVolumeBridge(raw.volume_bridge).canonical:undefined});}
/** Traceability of content, never an identity assertion, digital signature or file checksum. */
export function assessRelease(raw,r,review=r?.review){
 const mode=r?.exportMode??'draft';if(!['final','draft'].includes(mode))throw Error('不支持的导出用途。');
 const scope=reviewBinding(raw),items=Array.isArray(review?.items)?review.items:[],idx=new Map(items.map(i=>[i.key,i])),issues=[],caution=new Set();
 const add=(code,label,detail,ids=[],reviewKey=null)=>{issues.push({code,label,detail,ids,reviewKey});if(code==='evidence'||code==='conflict'||code==='source')ids.forEach(x=>caution.add(x));};
 const a=raw.assumptions||{},cents=n=>Math.round(n*100);
 const expectedNet=cents(a.contribution_per_unit_yuan)*a.active_incremental_units-cents(a.one_time_cost_yuan);
 if(!r||r.units!==a.active_incremental_units||r.per!==a.contribution_per_unit_yuan||r.cost!==a.one_time_cost_yuan||cents(r.net)!==expectedNet||r.target?.amount!==(a.min_net_yuan??0)||r.baseUnits!==a.expected_incremental_units||r.downUnits!==a.downside_incremental_units){
  add('calculation','数值与当前委托不一致','请用当前客户假设重新试算后再导出。');
 }
 if(raw.volume_bridge||r?.volumeBasis){
  const vb=raw.volume_bridge&&analyzeVolumeBridge(raw.volume_bridge);
  if(!vb?.applicable||!r?.volumeBasis?.applicable||vb.net_units!==a.active_incremental_units||digest(vb.canonical)!==digest(r.volumeBasis.canonical))
   add('calculation','销量依据与本次试算不一致','请重新核实销量底稿并试算后再生成汇报。');
 }
 const passed=i=>i?.status==='已核'&&!i.stale&&typeof i.note==='string'&&i.note.trim()&&typeof i.owner==='string'&&i.owner.trim();
 const state=i=>i?.stale?'旧意见待重核':i?.status==='需补证'?'需补证':i?.status==='已核'?'核验依据不完整':'待核';
 if(review?.scopeId!==scope)add('scope','快照尚未匹配','需按本次研究问题、假设和所选资料核对审阅快照。');
 const tasks=[['sales','增量销量'],['segment','细分市场'],['economics','成本和贡献'],['budget','预算意见']];
 for(const [key,name] of tasks){const i=idx.get('task:'+key);if(!passed(i))add('task',name+' · '+state(i),'请负责人记录核验依据，保留可追问的结论。',[],'task:'+key);}
 const all=raw.market_cards||[];
 for(const c of all){
  const i=idx.get('card:'+c.id);
  if(!passed(i))add('evidence',c.id+' '+state(i),c.id+' '+state(i)+'；此引用尚未满足正式外发条件。',[c.id],'card:'+c.id);
  if(!String(c.report||'').trim()||!String(c.locator||'').trim()||!Number.isFinite(c.value))add('source',c.id+' 缺少可用定位或数值','可补齐来源、定位及数值，或取消选用。',[c.id]);
 }
 for(const c of r?.nonHistorical||[]){if(c.citation_status==='withdrawn'||c.citation_status==='correction_pending'){add('source',c.id+(c.citation_status==='withdrawn'?' 已撤回，不能引用':' 更正口径待核'),'请取消选用该记录，或取得明确的更正值并重新核验。',[c.id]);continue;}
  if(c.fact_type==='unknown')add('source',c.id+' 事实性质未确认','请明确属于实绩、预测或目标，并重新复核；或取消引用。',[c.id]);}
 if(!r?.market?.length)add('market','缺少可入图的历史观测','市场页没有可核对的历史定量证据。');
 for(const i of r?.marketIssues||[])add('conflict','同口径读数有冲突',i.message,i.ids);
 if(r?.pendingQuestion||parseScenario(raw.question,raw).kind!=='none')add('question','研究条件尚未确认','先确认拟议条件或修订研究问题。');
 for(const key of review?.pendingKeys||[]){const item=idx.get(key);if(!item)continue;
  const cid=key.startsWith('card:')?key.slice(5):null;if(cid)caution.add(cid);
  add('edit',(cid||item.label)+' · 编辑尚未保存','请先保存或放弃本项编辑；仅已登记的意见可作为外发依据。',cid?[cid]:[],key);
 }
 const ready=!issues.length,ids=[...caution];
 const id='HY-'+(mode==='final'?'F':'D')+'-'+digest({contract:'HY-FIN-3Y',build:BUILD_ID,pendingKeys:(review?.pendingKeys||[]).slice().sort(),defaultTemplate:STANDARD_TEMPLATE_SHA256,scope,mode,template:r?.templateDigest||'base',stage:review?.stage||'',items:items.map(i=>[i.key,i.owner,i.status,!!i.stale,i.note||'',i.at||'']).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),net:r?.net,target:r?.target,market:(r?.market||[]).map(c=>c.id)}).slice(0,16).toUpperCase();
 const summary=ready?'四项立项事项及本次选用的引用已逐项核对。':issues.some(i=>i.code==='evidence')?'仍有待处理的引用（'+ids.slice(0,4).join('、')+(ids.length>4?' 等':'')+'），正式外发前请逐项核对。':issues[0].detail;
 return {id,build:BUILD_ID,ready,issues,cautionIds:ids,summary,mode};
}
export function checkExport(raw,r){const check=assessRelease(raw,r,r.review);if(check.issues.some(x=>x.code==='calculation'))throw Error('当前委托与试算结果不一致，请先重新计算。');if(check.issues.some(x=>x.code==='question'))throw Error('研究问题含未确认的条件，请先采用或明确保留原委托口径。');if(r.exportMode==='final'&&!check.ready)throw Error('暂不能正式外发。'+check.summary);return check;}
