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
 if(direct){
  if(contested.length){root.append(make('h4','读数有分歧，请先核对原文'),make('p','这些引用有同口径冲突，在处理前不会进入市场图。'));}
  else if(hits.length===1){
   const c=hits[0].card,periodAsk=/覆盖|哪几天|哪几日|哪段|哪几号|时间范围|统计期间/.test(question);
   root.append(make('h4',periodAsk?'这条读数覆盖的时期':phrase(c)),make('p',periodAsk?c.period+'。'+(/部分月/.test(c.period)?'这不是整月销量。':''):c.period+'，'+c.metric+'为 '+value(c)+'。','answer-lead'));
  }else root.append(make('h4','本次引用中的匹配证据'));
  for(const {card} of hits)root.append(row(card,readSource,'selected'));
  if(hits.length&&!contested.length)root.append(make('p','以上证据已在本次引用范围；查阅不会改变已选资料。','footnote'));
  return;
 }
 if(!selectedIds.size){
   root.append(make('h4',pool.length?'还没有选用资料':'尚未添加市场资料'),make('p',pool.length?'资料库中有 '+pool.length+' 张资料，但当前引用范围为空。先查找可能的来源，再决定是否加入。':'请先导入自己的 TXT 或 PDF，再核对需要引用的数字。'));
   if(!pool.length&&openLibrary)root.append(action('进入资料范围',openLibrary));
 }else root.append(make('h4',evidence.status==='ambiguous'?'需要先明确口径':'当前已选资料不能直接回答'),make('p',evidence.reason||'尚未找到同时符合要求的证据。'));
 const remaining=pool.filter(c=>!selectedIds.has(c.id));
 if(remaining.length&&evidence.status!=='ambiguous'){
  const holder=make('div',null,'scope-discovery');const search=action('在未选的 '+remaining.length+' 张资料中查找',async()=>{
   if(!isCurrent())return;search.disabled=true;let found;
   try{found=await askEvidence(question,remaining);}catch{if(isCurrent()){search.disabled=false;msg.textContent='未完成查找，请重试或打开资料范围。';}return;}
   if(!isCurrent())return;
   holder.replaceChildren();
   if(found.status!=='supported'||!found.matches?.length){
    holder.append(make('p','未选资料中也没有可直接引用的答案。可导入新的报告，或进一步明确统计口径。','scope-note'));return;
   }
   holder.append(make('h4','找到尚未引用的资料'),make('p','先核对口径；明确加入后才用它作答和生成汇报。','footnote'));
   for(const {card} of found.matches.slice(0,3)){
    const block=row(card,readSource,'candidate');
    const add=action('将 '+card.id+' 加入本次引用',async()=>{if(!isCurrent())return;add.disabled=true;await includeCard(card);});add.dataset.includeEvidence=card.id;
    block.append(add);holder.append(block);
   }
  });search.dataset.searchOutside='true';const msg=make('p','只在本委托的资料库中查找，不自动扩大引用范围。','footnote');
  holder.append(search,msg);root.append(holder);
 }
 if(hits.length){const detail=make('details',null,'answer-context');detail.append(make('summary','查看 '+hits.length+' 条旁证（不能直接作答）'));for(const {card} of hits)detail.append(row(card,readSource,'related'));root.append(detail);}
}
