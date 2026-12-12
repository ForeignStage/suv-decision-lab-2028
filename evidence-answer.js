import {askEvidence,evidenceFacets} from './retrieval.js';
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
const action=(text,fn)=>{const b=make('button',text,'btn secondary');b.type='button';b.addEventListener('click',fn);return b;};
const value=c=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:6}).format(c.value)+' '+c.unit;
function phrase(c){const x=evidenceFacets(c).fact_type;return x==='forecast'?'预测数据':x==='target'?'经营目标':x==='unknown'?'事实类型待核':'已选资料中的读数';}
function row(c,readSource,context){
 const block=make('div',null,'hit');if(context)block.dataset.context=context;
 block.append(make('strong',c.id+' · '+c.metric+' '+value(c)),make('p',c.period+' ｜ '+c.report),make('p','定位：'+(c.verified_locator||c.locator)),readSource(c,'核对出处'));return block;
}
/** Answer within the chosen scope. Finding or adding an unselected card always takes
 * an explicit action; reading a result never removes the rest of the consultant's sources. */
export function presentEvidence({root,question,evidence,pool,selectedIds,disputed,readSource,includeCard,isCurrent,openLibrary}){
 const direct=evidence.status==='supported',hits=(direct?evidence.matches:evidence.related||[]).filter(x=>x.card).slice(0,3);
 const contested=hits.filter(x=>disputed.has(x.card.id));
 if(evidence.incompatible&&!contested.length){
   root.append(make('h4','统计口径不支持这一推算'),make('p',evidence.reason,'answer-lead'));
   for(const {card} of hits)root.append(row(card,readSource,'related'));
   return;
 }
 if(direct){
  if(contested.length){root.append(make('h4','读数有分歧，请先核对原文'),make('p','数值冲突的引用已从市场图排除。'));}
  else if(hits.length===1){
   const c=hits[0].card,periodAsk=/覆盖|哪几天|哪几日|哪段|哪几号|时间范围|统计期间/.test(question);
   root.append(make('h4',periodAsk?'这条读数覆盖的时期':phrase(c)),make('p',periodAsk?c.period+'。':c.period+'，'+c.metric+'为 '+value(c)+'。','answer-lead'));
  }else root.append(make('h4','本次引用中的匹配证据'));
  for(const {card} of hits)root.append(row(card,readSource,'selected'));
  // The result rows already identify each cited card.
  return;
 }
 if(!selectedIds.size){
   root.append(make('h4',pool.length?'还没有选用资料':'尚未添加市场资料'),make('p',pool.length?'资料库中有 '+pool.length+' 张可用资料，可从中查找并选用。':'导入 TXT 或带文字层的 PDF。'));
   if(!pool.length&&openLibrary)root.append(action('进入资料范围',openLibrary));
 }else root.append(make('h4',evidence.status==='ambiguous'?'需要先明确口径':'当前已选资料不能直接回答'),make('p',evidence.reason||'尚未找到同时符合要求的证据。'));
 const remaining=pool.filter(c=>!selectedIds.has(c.id));
 if(remaining.length&&evidence.status!=='ambiguous'){
  const holder=make('div',null,'scope-discovery');const search=action('在未选的 '+remaining.length+' 张资料中查找',async()=>{
   if(!isCurrent())return;search.disabled=true;let found;
   try{
    if(evidence.missingIds?.length){
      const missing=new Set(evidence.missingIds);
      const candidates=remaining.filter(c=>missing.has(c.id.toLowerCase())&&Number.isFinite(c.value)&&!c.excluded&&evidenceFacets(c).citation_status==='usable');
      found={status:'supported',matches:candidates.map(card=>({card}))};
    }else found=await askEvidence(question,remaining);
   }catch{if(isCurrent()){search.disabled=false;msg.textContent='未完成查找，请重试或打开资料范围。';}return;}
   if(!isCurrent())return;
   holder.replaceChildren();
   if(found.status!=='supported'||!found.matches?.length){
    holder.append(make('p','未选资料也无匹配。请明确口径或补充报告。','scope-note'));return;
   }
   holder.append(make('h4','找到尚未引用的资料'),make('p','核对后可加入本次汇报。','footnote'));
   for(const {card} of found.matches.slice(0,3)){
    const block=row(card,readSource,'candidate');
    const add=action('将 '+card.id+' 加入本次引用',async()=>{if(!isCurrent())return;add.disabled=true;await includeCard(card);});add.dataset.includeEvidence=card.id;
    block.append(add);holder.append(block);
   }
  });search.dataset.searchOutside='true';const msg=make('p','','footnote');
  holder.append(search,msg);root.append(holder);
 }
 if(hits.length){const detail=make('details',null,'answer-context');detail.append(make('summary','查看 '+hits.length+' 条相关资料'));for(const {card} of hits)detail.append(row(card,readSource,'related'));root.append(detail);}
}
