import {analyzeVolumeBridge} from './volume-bridge.js';
import {validateCase, evaluate} from "./engine.js";
import {reviewBinding} from "./release.js";

// Working records stay in memory until someone explicitly saves to disk/storage.
const POLICY="carryover-volume-and-evidence-1", FORMAT="hengyan.review-handoff", VERSION=2, STORE="hengyan.review-handoff.v1";
const STATES=["待核","已核","需补证"], ROLES=["顾问","项目经理","产品委员会"];
const assumptionKeys=["evidence_id","kind","launch_year","currency","one_time_cost_yuan","contribution_per_unit_yuan","sales_horizon","expected_incremental_units","downside_incremental_units","active_incremental_units","min_net_yuan","sales_horizon_years","sales_basis"];
const cardKeys=["id","report","metric","period","value","unit","source_url","locator","quote","scope","status","measure","object","period_kind","verified_locator","excluded","keywords","image_url","evidence_level","limitation","region","channel","fact_type","metric_kind","body_type","powertrain","price_band","section","section_locator","source_text","fact_basis","fact_origin","file_sha256","citation_status"];
const MAX_FILE=30*1024*1024, MAX_REVISIONS=60, MAX_EVENTS=1600,MAX_CARDS=1000,MAX_NOTE=3000;
const BASE_TASKS=[
  ["sales","三年增量销量是否有对照组支持","销售与渠道","核对目标价格带和区域订单，扣除维持现款也会售出的销量。"],
  ["economics","单辆贡献和一次投入是否经财务确认","财务与采购","核对优惠、返利、追加改款投入，必要时修改假设并重算。"],
  ["segment","市场证据是否适用于燃油 SUV","项目经理","核对目标价位的燃油 SUV 交叉数据。"],
  ["budget","委员会是否接受建议和成立条件","产品委员会","根据已核事项、仍缺的证据及三年回本线记录预算意见。"]
];
const ledgers=new Map();
// Form edits stay separate from decisions and handoffs. Only explicit opt-in
// recovery may store these fields, and it always restores them as drafts.
const reviewEdits=new Map();
function editMap(scope){return reviewEdits.get(scope);}
function putEdit(scope,key,value){
 if(value){let m=editMap(scope);if(!m){m=new Map();reviewEdits.set(scope,m);}m.set(key,value);}
 else{const m=editMap(scope);if(m){m.delete(key);if(!m.size)reviewEdits.delete(scope);}}
}

const fail=m=>{throw Error(m);};
const obj=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const str=(v,n,label,allowEmpty=false)=>{if(typeof v!=="string"||v.length>n||(!allowEmpty&&!v.trim()))fail(label+"为空、类型不符或过长。");return v.trim();};
const when=v=>{if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v)||!Number.isFinite(Date.parse(v)))fail("记录缺少有效的 UTC 时间。");return v;};
const select=(v,opts,msg)=>opts.includes(v)?v:fail(msg);
const copy=x=>JSON.parse(JSON.stringify(x));
function pick(o,keys){
  if(!obj(o))fail("业务字段类型不正确。");
  const result={};
  for(const k of keys)if(Object.hasOwn(o,k)){
    const v=o[k];
    if(v===null||typeof v==="boolean"||typeof v==="number"&&Number.isFinite(v)){result[k]=v;continue;}
    if(typeof v==="string"&&v.length<=100000){result[k]=v;continue;}
    if(k==="keywords"&&Array.isArray(v)&&v.length<=100&&v.every(x=>typeof x==="string"&&x.length<=120)){result[k]=v.slice();continue;}
    fail(k+" 不是支持的业务字段值。");
  }
  return result;
}
function businessCase(source){
  validateCase(source);
  if(source.market_cards.length>MAX_CARDS)fail("单个委托最多支持 "+MAX_CARDS+" 张资料卡。");
  if(source.question.length>20000||source.case_id.length>200||source.brief_outline.some(s=>s.length>1000))fail("委托编号、研究问题或页标题过长。");
  const v={case_id:source.case_id,question:source.question,assumptions:pick(source.assumptions,assumptionKeys),
    market_cards:source.market_cards.map(x=>pick(x,cardKeys)),brief_outline:source.brief_outline.slice()};
  if(source.volume_bridge!==undefined)v.volume_bridge=analyzeVolumeBridge(source.volume_bridge).canonical;
  validateCase(v);return v;
}
const sig=raw=>JSON.stringify(businessCase(raw));
function labelID(identity){
  let h=2166136261;for(let i=0;i<identity.length;i++)h=Math.imul(h^identity.charCodeAt(i),16777619);
  return "HY-"+(h>>>0).toString(16).toUpperCase().padStart(8,"0");
}
function specs(raw){
  return [
    ...BASE_TASKS.map(([id,label,owner,hint])=>({key:"task:"+id,kind:"decision",targetId:id,label,owner,
      hint:id==='sales'&&raw.volume_bridge?'本次采用销量底稿 '+raw.assumptions.active_incremental_units.toLocaleString('zh-CN')+' 辆。逐年核对改款、维持现款与净分流的来源，确认统计组不重复。':hint})),
    ...raw.market_cards.map(c=>({key:"card:"+c.id,kind:"evidence",targetId:c.id,label:c.id+" · "+c.metric,owner:"项目经理",
      hint:c.period+" ｜ "+(c.value===null?"数值待核":c.value+" "+c.unit)+" ｜ "+c.report+" ｜ "+(c.verified_locator||c.locator)}))
  ];
}
function newBook(id){return {caseId:id,revisions:[],events:[]};}
function bookFor(raw,write=false){
  let b=ledgers.get(raw.case_id);
  if(!b){b=newBook(raw.case_id);if(write)ledgers.set(raw.case_id,b);}
  return b;
}
const findRevision=(book,identity)=>book.revisions.find(x=>x.identity===identity);
function ensureRevision(b,raw){
  const identity=sig(raw),old=findRevision(b,identity);
  if(old)return old;
  if(b.revisions.length>=MAX_REVISIONS)fail("此委托达到 "+MAX_REVISIONS+" 个已审版本上限。请保留交接文件后另建委托编号。");
  const r={number:b.revisions.length+1,identity,code:labelID(identity),raw:businessCase(raw)};b.revisions.push(r);return r;
}
function makeView(raw,b=bookFor(raw),scopeId=reviewBinding(raw)){
  const identity=sig(raw), rev=findRevision(b,identity), seq=rev?.number||0, defs=specs(raw);
  const events=b.events, latest=new Map(),latestAny=new Map();
  let stage="顾问";
  for(const e of events){
    if(e.type==="route"){if(e.revision===seq&&e.scopeId===scopeId)stage=e.to;continue;}
    latestAny.set(e.target,e);if(e.revision===seq&&e.scopeId===scopeId&&!e.legacy)latest.set(e.target,e);
  }
  const items=defs.map(d=>{
    const cur=latest.get(d.key),prev=latestAny.get(d.key),stale=!cur&&!!prev;
    return {...d, owner:cur?.owner||d.owner,status:cur?.status||"待核",note:cur?.note||"",at:cur?.at||"",reviewerRole:cur?.role||"",
      stale, previous:stale?{status:prev.status,note:prev.note,owner:prev.owner,at:prev.at,revision:prev.revision,legacy:!!prev.legacy}:null};
  });
  const counts={"待核":0,"已核":0,"需补证":0};items.forEach(x=>counts[x.status]++);
  const history=events.map(e=>({...e,current:e.revision===seq&&e.scopeId===scopeId&&!e.legacy,contextId:b.revisions[e.revision-1].code}));
  return {stage,scopeId,items,counts,staleCount:items.filter(x=>x.stale).length,contextId:labelID(identity),revision:seq,history,total:items.length,
    hasEarlierVersion:b.revisions.some(r=>r.identity!==identity),snapshotCount:b.revisions.length};
}
export function getReviewSnapshot(raw){const scope=reviewBinding(raw);return {...makeView(businessCase(raw),bookFor(raw),scope),pendingKeys:[...(editMap(scope)?.keys()||[])]};}
function eventSpace(book){if(book.events.length>=MAX_EVENTS)fail("当前审阅日志已满，请保留交接文件并另建委托编号。");}
export function saveReview(raw,{target,owner,status,note,role}){
  const data=businessCase(raw),b=bookFor(data,true);eventSpace(b);
  if(!specs(data).some(x=>x.key===target))fail("此事项不在当前资料范围内。");
  owner=str(owner,120,"负责人");status=select(status,STATES,"审阅状态无效。");
  role=select(role,ROLES,"审阅角色无效。");note=str(note,MAX_NOTE,"核验记录",status==="待核");
  const rev=ensureRevision(b,data);
  const scopeId=reviewBinding(raw);
  b.events.push({type:"review",revision:rev.number,scopeId,target,owner,status,note,role,at:new Date().toISOString()});
  return makeView(data,b,scopeId);
}
export function routeReview(raw,{to,note}){
  const data=businessCase(raw),b=bookFor(data,true);eventSpace(b);
  const scopeId=reviewBinding(raw),from=makeView(data,b,scopeId).stage;select(to,ROLES,"接手角色无效。");if(to===from)fail("请选择不同的接手角色。");
  note=str(note,MAX_NOTE,"交接说明");
  const rev=ensureRevision(b,data);
  b.events.push({type:"route",revision:rev.number,scopeId,from,to,note,at:new Date().toISOString()});
  return makeView(data,b,scopeId);
}
const numericKeys=["units","cost","per","net","threshold","baseUnits","downUnits","baseNet","downNet"];
function decision(raw,legacyHandoffText=false){
  const r=evaluate(raw,raw.market_cards,{legacyHandoffText}),out=Object.fromEntries([...numericKeys,"advice","condition","decisionSummary","marketFinding"].filter(k=>r[k]!==undefined).map(k=>[k,r[k]]));
  for(const k of ["maxBudgetYuan","minPerYuan","volumeGap"])if(r.gates&&Object.hasOwn(r.gates,k))out[k]=r.gates[k];
  if(r.target){out.min_net_yuan=r.target.amount;out.committee_required_units=r.target.units;out.committee_net_gap_yuan=r.target.gapYuan;out.committee_target_met=r.target.met;}
  return out;
}
function encode(buffer){
  const a=new Uint8Array(buffer), pieces=[];
  for(let start=0;start<a.length;start+=32768)pieces.push(String.fromCharCode(...a.subarray(start,start+32768)));
  return btoa(pieces.join(""));
}
function trimTemplate(name,bytes){
  if(bytes==null)return {name:"赛题四页基础模板",bytes:null};
  let a;
  if(bytes instanceof ArrayBuffer)a=new Uint8Array(bytes);else if(ArrayBuffer.isView(bytes))a=new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength);else fail("自定义模板二进制格式无效。");
  if(!/\.pptx$/i.test(name)||a.byteLength<22||a.byteLength>16*1024*1024||a[0]!==80||a[1]!==75||a[2]!==3||a[3]!==4)fail("自定义模板不是支持的 PPTX 文件。");
  return {name:str(name,220,"模板名称"),bytes:a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength)};
}
function inputContext(raw,ctx={}){
  if(!obj(ctx))fail("交接上下文格式无效。");
  const source=businessCase(ctx.sourceCase||raw);
  if(source.case_id!==raw.case_id)fail("原始委托和当前快照的编号不同。");
  const all=businessCase({...raw,market_cards:ctx.availableCards||raw.market_cards}).market_cards;
  const ids=ctx.selectedIds||raw.market_cards.map(x=>x.id);
  if(!Array.isArray(ids)||ids.length!==raw.market_cards.length||new Set(ids).size!==ids.length)fail("交接资料勾选状态无效。");
  const selected=new Set(ids);
  const selectedCards=all.filter(c=>selected.has(c.id));
  if(JSON.stringify(selectedCards)!==JSON.stringify(raw.market_cards))fail("交接资料池与当前已选证据的内容或顺序不一致。");
  const tpl=trimTemplate(ctx.templateName,ctx.templateBytes);
  return {sourceCase:source,availableCards:all,selectedIds:ids.slice(),templateName:tpl.name,templateBytes:tpl.bytes};
}
export function createHandoff(source,ctx={}){
  const raw=businessCase(source),context=inputContext(raw,ctx), existing=bookFor(raw);
  // Capturing a copy must not manufacture a revision or modify audit history.
  const b={...existing,revisions:existing.revisions.slice()};
  const rev=ensureRevision(b,raw);
  return {format:FORMAT,version:VERSION,decision_policy:POLICY,wording_revision:1,exportedAt:new Date().toISOString(),caseId:raw.case_id,currentRevision:rev.number,
    sourceCase:context.sourceCase,workingCase:raw,decisionSnapshot:decision(raw),contextId:labelID(rev.identity),
    availableCards:context.availableCards,selectedIds:context.selectedIds,
    template:{name:context.templateName,encoding:context.templateBytes?"base64":"builtin",...(context.templateBytes?{data:encode(context.templateBytes)}:{})},
    revisions:b.revisions.map(r=>({number:r.number,contextId:r.code,workingCase:copy(r.raw)})),events:copy(b.events)};
}
/** Validated business snapshot only. A custom template is stored as a local
 * binary object in IndexedDB instead of repeatedly encoding it as base64. */
export function captureRecoveryCase(raw,ctx={}){
  const pack=createHandoff(raw,{...ctx,templateName:"赛题四页基础模板",templateBytes:null});
  const t=ctx.templateBytes;
  if(t==null)return {pack,template:null};
  let bytes=t instanceof ArrayBuffer?new Uint8Array(t):ArrayBuffer.isView(t)?new Uint8Array(t.buffer,t.byteOffset,t.byteLength):null;
  if(!bytes||bytes.byteLength<22||bytes.byteLength>16*1024*1024||bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4||typeof ctx.templateName!=="string"||!ctx.templateName.toLowerCase().endsWith(".pptx"))fail("本机续作模板格式不正确。");
  const name=str(ctx.templateName,220,"模板名称");
  return {pack,template:{name,bytes:t instanceof ArrayBuffer?t:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
}
export function validateRecoveryReview(raw,drafts){
  if(!obj(drafts)||drafts.scope!==reviewBinding(raw)||!Array.isArray(drafts.items)||drafts.items.length>MAX_CARDS+4)fail("未提交审阅编辑与当前工作快照不匹配。");
  const keys=new Set(specs(raw).map(d=>d.key)),seen=new Set();
  const items=drafts.items.map(d=>{
    if(!obj(d)||!keys.has(d.key)||seen.has(d.key))fail("未提交审阅关联的事项无效。");seen.add(d.key);
    if(typeof d.owner!=="string"||d.owner.length>120||typeof d.note!=="string"||d.note.length>MAX_NOTE)fail("未提交审阅字段超出限制。");
    return {key:d.key,owner:d.owner,status:select(d.status,STATES,"未提交审阅状态无效。"),note:d.note};
  });
  let route=null;
  if(drafts.route!=null){
    const d=drafts.route;if(!obj(d)||typeof d.note!=="string"||d.note.length>MAX_NOTE)fail("未提交交接说明无效。");
    route={to:select(d.to,ROLES,"未提交交接角色无效。"),note:d.note};
  }
  return {scope:drafts.scope,selectedKey:keys.has(drafts.selectedKey)?drafts.selectedKey:null,items,route};
}
export function parseHandoff(pkg){
  if(!obj(pkg)||pkg.format!==FORMAT||![1,VERSION].includes(pkg.version))fail("不是受支持的衡研交接文件。支持 hengyan.review-handoff 的第 1、2 版。");
  when(pkg.exportedAt);
  const raw=businessCase(pkg.workingCase), original=businessCase(pkg.sourceCase);
  if(pkg.caseId!==raw.case_id||original.case_id!==raw.case_id)fail("交接文件中的委托编号不一致。");
  if(!Array.isArray(pkg.revisions)||pkg.revisions.length<1||pkg.revisions.length>MAX_REVISIONS||!Array.isArray(pkg.events)||pkg.events.length>MAX_EVENTS)fail("审阅快照或事件数量无效。");
  const b=newBook(raw.case_id);
  for(const [i,v] of pkg.revisions.entries()){
    if(!obj(v)||v.number!==i+1)fail("快照序号不连续。");
    const r=businessCase(v.workingCase),identity=sig(r);
    if(r.case_id!==raw.case_id||v.contextId!==labelID(identity)||findRevision(b,identity))fail("历史快照编号、内容编号或重复性校验未通过。");
    b.revisions.push({number:i+1,raw:r,identity,code:v.contextId});
  }
  const i=pkg.currentRevision;
  if(!Number.isSafeInteger(i)||!b.revisions[i-1]||b.revisions[i-1].identity!==sig(raw)||pkg.contextId!==labelID(sig(raw)))fail("当前快照与审阅记录未正确关联。");
  if(pkg.wording_revision!==undefined&&pkg.wording_revision!==1)fail("不支持此交接文件的文案版本。");
  const recomputed=decision(raw,pkg.wording_revision===undefined),oldRules=pkg.version===1||pkg.decision_policy!==POLICY;
  // Text summaries are recalculated. Prior-rule files can keep source inputs and history,
  // but never receive approval credit under a ruleset they could not have reviewed.
  const snapshotKeys=pkg.version===1?numericKeys:oldRules?Object.keys(recomputed).filter(k=>typeof recomputed[k]!=="string"):Object.keys(recomputed);
  if(!obj(pkg.decisionSnapshot)||snapshotKeys.some(k=>pkg.decisionSnapshot[k]!==recomputed[k]))fail("文件中保存的试算与按输入重新计算的结果不一致。");
  const roleAt=new Map();
  for(const e of pkg.events){
    if(!obj(e)||!Number.isInteger(e.revision)||!b.revisions[e.revision-1])fail("审阅记录指向未知快照。");
    const at=when(e.at),rev=e.revision,scopeId=e.scopeId??reviewBinding(b.revisions[rev-1].raw);
    if(typeof scopeId!=="string"||!/^[a-f0-9]{64}$/.test(scopeId))fail("审阅记录关联的输入标识无效。");
    const routeKey=rev+"/"+scopeId,stage=roleAt.get(routeKey)||"顾问";
    if(e.type==="review"){
      const target=str(e.target,380,"复核对象");
      if(!specs(b.revisions[rev-1].raw).some(x=>x.key===target))fail("历史审阅引用的证据或事项不存在。");
      const status=select(e.status,STATES,"审阅状态无效。");
      b.events.push({type:"review",revision:rev,scopeId,target,at,role:select(e.role,ROLES,"审阅角色无效。"),owner:str(e.owner,120,"负责人"),status,note:str(e.note,MAX_NOTE,"核验记录",status==="待核"),...(oldRules||e.legacy===true?{legacy:true}:{})});
    }else if(e.type==="route"){
      if(e.from!==stage||e.from===e.to)fail("角色交接链不连续。");
      const to=select(e.to,ROLES,"目标角色无效。");
      b.events.push({type:"route",revision:rev,scopeId,at,from:stage,to,note:str(e.note,MAX_NOTE,"交接说明")});roleAt.set(routeKey,to);
    }else fail("发现不支持的审阅事件类型。");
  }
  if(!obj(pkg.template))fail("缺少模板上下文。");
  let bytes=null;
  if(pkg.template.encoding==="base64"){
    const src=pkg.template.data;
    if(typeof src!=="string"||src.length>Math.ceil(16*1024*1024/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(src))fail("模板编码无效或过大。");
    const bin=atob(src);bytes=Uint8Array.from(bin,c=>c.charCodeAt(0)).buffer;
  }else if(pkg.template.encoding!=="builtin")fail("不支持这种模板编码。");
  if(!Array.isArray(pkg.availableCards)||!Array.isArray(pkg.selectedIds))fail("交接文件缺少资料池或选中范围。");
  const context=inputContext(raw,{sourceCase:original,availableCards:pkg.availableCards,selectedIds:pkg.selectedIds,templateName:pkg.template.name,templateBytes:bytes});
  return {raw,context,book:b};
}
export async function restoreHandoff(pkg,onRestore){
  const restored=parseHandoff(pkg);
  if(typeof onRestore!=="function")fail("此界面未连接委托恢复功能。");
  // A file transfer is a sequential handoff, not a collaborative editor.
  // Never overwrite an independently advanced, incompatible local history.
  const existing=ledgers.get(restored.raw.case_id);
  let keepExisting=false;
  if(existing?.events.length){
    const eventFields=e=>JSON.stringify(e.type==="review"?[e.type,e.target,e.owner,e.status,e.role,e.note,e.at,e.scopeId]:[e.type,e.from,e.to,e.note,e.at,e.scopeId]);
    const local=existing.events,imported=restored.book.events;
    const shared=Math.min(local.length,imported.length);
    const pairMatches=new Map();
    if(local.slice(0,shared).some((v,i)=>{
      const other=imported[i],key=v.revision+"/"+other.revision;
      if(!pairMatches.has(key))pairMatches.set(key,existing.revisions[v.revision-1].identity===restored.book.revisions[other.revision-1].identity);
      return !pairMatches.get(key)||eventFields(v)!==eventFields(other);
    }))fail("此委托的两份审阅日志已分别被修改。为保留两边记录，当前页未覆盖。请先下载本页交接文件，再在另一个标签页打开收到的文件，比对后由接手人确认。");
    keepExisting=local.length>imported.length;
  }
  // Commit reviews only after the integrator validates and restores the case,
  // available sources, selected cards and any embedded template successfully.
  await onRestore(copy(restored.raw),restored.context);
  if(!keepExisting)ledgers.set(restored.raw.case_id,restored.book);
  return getReviewSnapshot(restored.raw);
}
/** The current revision in a checkpoint can be merely a view. Restoring an
 * untouched view must not add audit revisions on every refresh. */
export async function restoreRecoveryCase(pkg,onRestore){
  const v=await restoreHandoff(pkg,onRestore),b=ledgers.get(pkg.caseId);
  if(b){const used=new Set(b.events.map(e=>e.revision));while(b.revisions.length&&!used.has(b.revisions.at(-1).number))b.revisions.pop();}
  return v;
}

function node(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;}
function button(t,fn,primary=false){const b=node("button",t,primary?"ho-button ho-main":"ho-button");b.type="button";b.addEventListener("click",fn);return b;}
function selectControl(labelText,ops,sel){
  const label=node("label",undefined,"ho-field");label.append(node("span",labelText));const s=node("select");
  for(const [val,label] of ops){const opt=node("option",label);opt.value=val;s.append(opt);}
  if(sel!==undefined)s.value=sel;label.append(s);return {label,control:s};
}
function textControl(labelText,v="",multi=false){
  const l=node("label",undefined,"ho-field"),c=node(multi?"textarea":"input"); l.append(node("span",labelText));
  c.value=v;c.maxLength=multi?MAX_NOTE:120;if(multi)c.rows=2;else c.type="text";l.append(c);return {label:l,control:c};
}
function readableTime(s){try{return new Intl.DateTimeFormat("zh-CN",{dateStyle:"short",timeStyle:"short"}).format(new Date(s));}catch{return s;}}
function downloadJSON(payload){
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json;charset=utf-8"});
  if(blob.size>MAX_FILE)fail("交接文件超过 30 MB，请减少资料条目或改用基础模板。");
  const url=URL.createObjectURL(blob),a=node("a");
  a.href=url;a.download=payload.caseId.replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").slice(0,60)+"_"+payload.contextId+"_审阅交接.json";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);
}
export function mountHandoff({container,getCase,getResult,getContext=()=>({}),onRestore}){
  container=typeof container==="string"?document.querySelector(container):container;
  if(!container||typeof getCase!=="function")fail("交接组件需要容器及读取当前委托的接口。");
  if(!document.querySelector("link[data-hengyan-handoff]")){
    const link=node("link");link.rel="stylesheet";link.href=new URL("./handoff.css",import.meta.url).href;link.dataset.hengyanHandoff="";document.head.append(link);
  }
  container.classList.add("ho-root","surface");
  const title=node("h2","审阅与交接"),desc=node("p","登记负责人和核验依据，再将底稿交给下一位。","ho-intro");
  const live=node("p",undefined,"ho-message");live.setAttribute("role","status");live.setAttribute("aria-live","polite");
  const view=node("div",undefined,"ho-view"), controls=node("div",undefined,"ho-tools");
  const f=node("input");f.type="file";f.accept=".json,application/json";f.hidden=true;
  let previousIdentity=null,selectedKey=null,disposed=false,renderTimer=null;
  const routeDrafts=new Map();
  const speak=(s,bad=false)=>{live.textContent=s;live.classList.toggle("ho-error",bad);};
  const guarded=fn=>async()=>{try{await fn();}catch(e){speak(e?.message||"业务操作未完成。",true);}};
  const current=()=>{const raw=getCase();if(!raw||(typeof getResult==="function"&&!getResult()))fail("请先补全当前委托和试算假设。");businessCase(raw);return raw;};
  const announce=raw=>window.dispatchEvent(new CustomEvent("suv:reviewchange",{detail:{caseId:raw.case_id,contextId:getReviewSnapshot(raw).contextId}}));
  const send=()=>{const x=current();if(routeDrafts.has(reviewBinding(x)))fail("交接说明尚未登记。请先登记角色交接，或放弃未登记的说明，再保存或下载底稿。");if(getReviewSnapshot(x).pendingKeys.length)fail("当前有尚未保存的审阅编辑。请在对应事项中保存或放弃编辑，再交接底稿。");return createHandoff(x,getContext()||{});};
  const restore=async pkg=>{const open=getCase();if(open&&pkg?.caseId===open.case_id&&(getReviewSnapshot(open).pendingKeys.length||routeDrafts.has(reviewBinding(open))))fail("这份委托还有未保存的编辑。请先保存、登记或放弃编辑，再恢复同一委托的底稿。");const snapshot=await restoreHandoff(pkg,onRestore);selectedKey=null;previousIdentity=null;render();announce(current());speak("已恢复委托、选中资料、模板设置与审阅日志。当前接手人为"+snapshot.stage+"。");};
  controls.append(button("下载交接 JSON",guarded(()=>{downloadJSON(send());speak("交接文件已生成。请在另一个浏览器导入，核对情景、证据和审阅记录。");}),true),
    button("导入交接 JSON",()=>f.click()),f);
  const local=node("details",undefined,"ho-local"),localSum=node("summary","仅在此浏览器保存或恢复");local.append(localSum,
    node("p","保存会用当前委托、资料、模板和意见，替换此浏览器中的上一份底稿。","ho-hint"));
  const localBtns=node("div",undefined,"ho-tools");localBtns.append(
    button("保存到此浏览器",guarded(()=>{const data=JSON.stringify(send());try{localStorage.setItem(STORE,data);}catch{fail("浏览器空间不足或禁用了本地存储，请下载交接 JSON。");}speak("已把本次委托保存到此浏览器。");})),
    button("恢复本机草稿",guarded(async()=>{const s=localStorage.getItem(STORE);if(!s)fail("此浏览器还没有本产品保存的交接草稿。");await restore(JSON.parse(s));})),
    button("清除此处的草稿",guarded(()=>{localStorage.removeItem(STORE);speak("已清除此浏览器保存的交接草稿；当前打开的审阅记录仍在内存。");})));
  local.append(localBtns);
  f.addEventListener("change",async()=>{const file=f.files?.[0];f.value="";if(!file)return;try{if(file.size>MAX_FILE)fail("请导入不超过 30 MB 的交接文件。");await restore(JSON.parse((await file.text()).replace(/^\uFEFF/,"")));}catch(e){speak("交接文件未恢复。"+(e.message||"请检查文件内容。"),true);}});
  const hasSectionHeading=!!container.parentElement?.querySelector("h2");
  container.replaceChildren(...(hasSectionHeading?[]:[title,desc]),live,view,controls,local);
  function render(){
    if(disposed)return;
    let raw;try{raw=current();}catch{previousIdentity=null;view.replaceChildren(node("p","完成有效的委托与试算后，可在此建立审阅记录。","ho-hint"));return;}
    const data=getReviewSnapshot(raw),identity=data.scopeId,id=data.contextId;
    const changing=previousIdentity!==null&&previousIdentity!==identity; previousIdentity=identity;
    if(changing)speak("委托内容已变更，请按当前假设和证据重新确认。");
    const top=node("div",undefined,"ho-top"),badge=node("div",undefined,"ho-badge");
    badge.append(node("span","当前接手人"),node("strong",data.stage)); top.append(badge);
    const meter=node("div",undefined,"ho-counts");for(const status of STATES){const span=node("span",status+" "+data.counts[status]);span.dataset.status=status;meter.append(span);}
    top.append(meter);
    const n=raw.assumptions.active_incremental_units;
    const legend=node("p","本次快照 "+id+" · 增量销量 "+n.toLocaleString("zh-CN")+" 辆 · "+raw.market_cards.length+" 张选用证据","ho-hint");
    const stageTrail=node("ol",undefined,"ho-steps");stageTrail.setAttribute("aria-label","业务交接流程");
    for(const r of ROLES){const l=node("li",r);if(data.stage===r){l.setAttribute("aria-current","step");}stageTrail.append(l);}
    const fragments=[top,legend,stageTrail];
    if(data.staleCount||data.hasEarlierVersion){fragments.push(node("p",data.staleCount?("有 "+data.staleCount+" 项在其他假设或证据组合下留过意见。当前标为待核，须在本次快照重新确认。"):"历史意见可在审阅日志中查看。","ho-warning"));}
    const form=node("div",undefined,"ho-form"),head=node("h3","记录核验事项");
    if(!data.items.some(x=>x.key===selectedKey))selectedKey=data.items.find(x=>x.kind==="evidence")?.key||data.items[0].key;
    const selectItem=selectControl("复核对象",data.items.map(x=>[x.key,(x.kind==="evidence"?"证据 · ":"判断 · ")+x.label+" ["+x.status+"]"]),selectedKey);
    selectItem.control.id="review-target-select";form.append(head,selectItem.label);const body=node("div",undefined,"ho-formbody");form.append(body);
    const drawItem=()=>{
      selectedKey=selectItem.control.value;const item=data.items.find(v=>v.key===selectedKey);
      const hint=node("p",item.hint,"ho-target"),fields=node("div",undefined,"ho-fields");
      const draft=editMap(identity)?.get(item.key),owner=textControl("事项负责人",draft?.owner??item.owner), status=selectControl("核验状态",STATES.map(s=>[s,s]),draft?.status??item.status),
        note=textControl("核验记录或补证要求",draft?.note??item.note,true);
      note.control.placeholder=item.kind==="evidence"?"填入核对过的原文位置、口径差异，或还缺哪项证据。":"记录核过的依据，以及这个结果会如何改变预算决定。";
      fields.append(owner.label,status.label);
      const save=button("保存本项记录",guarded(()=>{
        const now=current();if(reviewBinding(now)!==identity){render();fail("表单打开后委托已改变，请在当前快照重新核验。");}
        saveReview(now,{target:item.key,owner:owner.control.value,status:status.control.value,note:note.control.value,role:data.stage});
        putEdit(identity,item.key,null);render();announce(now);speak("已保存「"+item.label+"」的核验记录。");
      }),true);
      const dirtyHint=node("p","有未保存的编辑。切页后可继续；保存前不会写入汇报。","ho-hint");
      const discard=button("放弃本项未保存的编辑",()=>{putEdit(identity,item.key,null);drawItem();announce(current());speak("已恢复本项上次保存的内容。");});
      function syncDirty(){
        const v={owner:owner.control.value,status:status.control.value,note:note.control.value};
        const dirty=v.owner!==item.owner||v.status!==item.status||v.note!==item.note;
        const was=!!editMap(identity)?.has(item.key);putEdit(identity,item.key,dirty?v:null);dirtyHint.hidden=discard.hidden=!dirty;
        if(was!==dirty)announce(current());
      }
      for(const c of [owner.control,status.control,note.control]){c.addEventListener("input",syncDirty);c.addEventListener("change",syncDirty);}
      dirtyHint.hidden=discard.hidden=!draft;
      const children=[hint,fields,note.label,dirtyHint,save,discard];
      if(item.at)children.push(node("p","最近记录 "+readableTime(item.at)+" · "+item.reviewerRole,"ho-hint"));
      if(item.previous)children.push(node("p",(item.previous.legacy?"旧交接格式的核验":"其他快照的核验")+"曾记为「"+item.previous.status+"」。"+(item.previous.note||"未填写说明")+"（历史记录）","ho-warning"));
      body.replaceChildren(...children);
    };
    selectItem.control.addEventListener("change",drawItem);drawItem();
    const route=node("div",undefined,"ho-route"),routeHead=node("h3","交给下一位接手人");
    const targets=ROLES.filter(r=>r!==data.stage),defaultTo=ROLES[(ROLES.indexOf(data.stage)+1)%ROLES.length];
    const routeDraft=routeDrafts.get(identity);
    const receiver=selectControl("接手角色",targets.map(x=>[x,x]),targets.includes(routeDraft?.to)?routeDraft.to:defaultTo),memo=textControl("交接说明",routeDraft?.note||"",true);
    const routeNotice=node("p","说明尚未登记。切页可继续，下载前请登记交接。","ho-hint");
    const dropRoute=button("放弃未登记的交接说明",()=>{routeDrafts.delete(identity);render();speak("已放弃尚未登记的交接说明。");});
    function rememberRoute(){const dirty=receiver.control.value!==defaultTo||!!memo.control.value;
      if(dirty)routeDrafts.set(identity,{to:receiver.control.value,note:memo.control.value});else routeDrafts.delete(identity);
      routeNotice.hidden=dropRoute.hidden=!dirty;}
    memo.control.addEventListener("input",rememberRoute);receiver.control.addEventListener("change",rememberRoute);rememberRoute();
    memo.control.placeholder="说明已核事实、未解决的问题，以及希望接手人做出的决定。";
    route.append(routeHead,receiver.label,memo.label,routeNotice,button("登记角色交接",guarded(()=>{
      const now=current();if(reviewBinding(now)!==identity){render();fail("委托已改变，请按当前快照重新交接。");}
      if(getReviewSnapshot(now).pendingKeys.length)fail("有尚未保存的审阅意见。请先保存或放弃，再登记交给下一位。");
      routeReview(now,{to:receiver.control.value,note:memo.control.value});routeDrafts.delete(identity);
      render();announce(now);speak("已登记交给"+receiver.control.value+"。下载 JSON 后，可由对方在另一台设备继续。");
    })));
    route.append(dropRoute);
    const columns=node("div",undefined,"ho-columns");columns.append(form,route);fragments.push(columns);
    const log=node("details",undefined,"ho-log");log.append(node("summary","审阅日志（"+data.history.length+" 条）"));
    if(!data.history.length)log.append(node("p","本委托还没有人工核验记录。","ho-hint"));
    else{const ul=node("ol");for(const e of data.history.slice().reverse().slice(0,100)){
      const s=e.type==="route"?e.from+" → "+e.to:e.role+" · "+(e.target.startsWith("card:")?e.target.slice(5):BASE_TASKS.find(x=>"task:"+x[0]===e.target)?.[1]||e.target)+" · "+e.status+" · "+e.owner;
      const li=node("li");li.append(node("strong",s),node("p",e.note||"未填写说明"),node("small",readableTime(e.at)+" · "+e.contextId+" · "+(e.current?"当前快照":"其他快照")));ul.append(li);
    }log.append(ul);if(data.history.length>100)log.append(node("p","界面显示最近 100 条，交接文件包含完整历史。","ho-hint"));}
    fragments.push(log);view.replaceChildren(...fragments);
  }
  const refresh=()=>{clearTimeout(renderTimer);renderTimer=setTimeout(()=>{if(disposed)return;let currentSig;try{currentSig=reviewBinding(current());}catch{currentSig=null;}if(currentSig!==previousIdentity)render();},0);};
  const openReview=e=>{const key=e.detail?.key;const select=container.querySelector("#review-target-select");
    if(!select||![...select.options].some(o=>o.value===key))return;select.value=key;select.dispatchEvent(new Event("change"));select.focus({preventScroll:true});select.scrollIntoView({block:"center",behavior:"instant"});};
  window.addEventListener("suv:open-review-target",openReview);
  window.addEventListener("suv:casechange",refresh);render();
  return {refresh:render,getReviewSnapshot,
    captureDrafts(raw){
      const scope=reviewBinding(raw),rows=editMap(scope)||new Map();
      return validateRecoveryReview(raw,{scope,selectedKey,items:[...rows].map(([key,v])=>({key,...v})),route:routeDrafts.get(scope)||null});
    },
    restoreDrafts(raw,value){
      const d=validateRecoveryReview(raw,value),scope=d.scope;
      reviewEdits.delete(scope);for(const {key,...v} of d.items)putEdit(scope,key,v);
      if(d.route)routeDrafts.set(scope,d.route);else routeDrafts.delete(scope);
      selectedKey=d.selectedKey;previousIdentity=null;render();announce(raw);
    },
    destroy(){disposed=true;clearTimeout(renderTimer);window.removeEventListener("suv:open-review-target",openReview);window.removeEventListener("suv:casechange",refresh);container.replaceChildren();}
  };
}
