import {mountRaccoonPanel} from './raccoon-ui.js';
import {wireChoices,refreshChoices,refreshContext,recheck} from './meeting.js';
import {mountBriefing} from './briefing.js';
import {mountVolumeBridge} from './volume-bridge-ui.js';
import { validateCase, evaluate, getOutline, assumptionOrigin } from './engine.js';
import { askEvidence, importEvidence, evidenceFacets } from './retrieval.js';
import { mountFinanceChart, renderMarketChart } from './charts.js';
import {attachScenarioAction} from './scenario-actions.js';
import { mountHandoff, getReviewSnapshot } from './handoff.js';
import { assessRelease, reviewBinding } from './release.js';
import { parseScenario } from './scenario.js';
import { mountEvidenceReader } from './reader.js';
import {initNavigation,navigateTo,activeSection} from './navigation.js';
import { reviewIssueRow } from './review-links.js';
import {presentEvidence} from './evidence-answer.js';
import {mountNewBrief} from './new-brief.js';

const makeDeck = async (...args) => (await import('./slides.js')).makeDeck(...args);

// No uploaded material is sent to a server. DOM text nodes are used for all user content.
const $ = id => document.getElementById(id);
const fmt = (n, digits=2) => new Intl.NumberFormat('zh-CN',{maximumFractionDigits:digits}).format(n);
const signed = n => (n > 0 ? '+' : '') + fmt(n, 6);
const element = (tag,text,cls) => { const el=document.createElement(tag); if(text!==undefined) el.textContent=String(text); if(cls) el.className=cls; return el; };
const set = (id,v) => { $(id).textContent=v; };
const state = {raw:null,cards:[],selected:new Set(),supplement:[],result:null,template:null,templateLabel:'赛题四页基础模板',caseKey:'',busy:false,seq:0,querySeq:0,lastQuery:'',error:''};
let recentlyImported=new Set();
const fields = {units:'active_incremental_units',cost:'one_time_cost_yuan',per:'contribution_per_unit_yuan',target:'min_net_yuan'};
const fieldLabels={active_incremental_units:'三年增量销量',one_time_cost_yuan:'一次性投入',contribution_per_unit_yuan:'单辆贡献',min_net_yuan:'最低三年净贡献'};
const formats={active_incremental_units:x=>fmt(x)+' 辆',one_time_cost_yuan:x=>fmt(x/10000,6)+' 万元',contribution_per_unit_yuan:x=>fmt(x)+' 元/辆',min_net_yuan:x=>fmt(x/10000,6)+' 万元'};
const capture = r=>r?{units:r.units,per:r.per,cost:r.cost,net:r.net,target:r.target?.amount||0,advice:r.advice}:null;
let lastComparison=null;
const fireCase=(reason)=>window.dispatchEvent(new CustomEvent('suv:casechange',{detail:{reason,caseId:state.raw?.case_id||'',valid:!!state.result}}));
const reader=mountEvidenceReader({
  info:()=>({selected:state.selected.size,total:state.cards.length,question:state.acceptedQuestion||state.raw?.question||'',
    conflicts:state.result?.marketIssues?.length||0,nonHistory:state.result?.nonHistorical?.length||0}),
  hasSource:id=>state.cards.some(c=>c.id===id),
  renderSource:id=>{const card=state.cards.find(c=>c.id===id);if(card)$('reader-source-content').replaceChildren(citeDetails(card,true));}
});
const drawFinance=mountFinanceChart($('finance-chart'),$('finance-legend'),v=>applyUnits(v));
function applyUnits(v){if(!state.result||!Number.isFinite(v))return;lastComparison=capture(state.result);$('units').value=String(v);calculate();checkResearch();refreshQuery();}
function focusSource(id,trigger){reader.openSource(id,trigger);}
function readSourceButton(c,text='阅读原文'){const b=element('button',text,'ev-source-action');b.type='button';b.dataset.readSource=c.id;b.setAttribute('aria-label',text+'，'+c.id);b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-controls','evidence-reader');b.addEventListener('click',()=>focusSource(c.id,b));return b;}
function renderGateCards(r){
  const box=$('gate-row');box.replaceChildren();const g=r.gates;if(!g)return;
  const values=[['仅按回本，投入上限',fmt(g.maxBudgetYuan/10000,6)+' 万元','保持销量和单辆贡献不变'],['仅按回本，单辆贡献下限',g.minPerYuan==null?'无有限解':fmt(g.minPerYuan,2)+' 元/辆','保持销量和投入不变，按分向上取整'],['每增减 1,000 辆',fmt(g.netPer1000/10000,6)+' 万元','净贡献同向变化，保持单辆贡献不变']];
  for(const [i,[name,value,note]] of values.entries()){const div=element('div');div.append(element('span',name),element('strong',value),element('small',note));
    if(r.target.amount>0&&i<2){const target=element('div',undefined,'gate-extra');target.append(element('span',i===0?'满足客户门槛的投入上限':'满足客户门槛的单辆贡献下限'),element('strong',i===0?(r.target.maxBudgetYuan==null?'无可行的非负投入':fmt(r.target.maxBudgetYuan/10000,6)+' 万元'):(r.target.minPerYuan==null?'无有限解':fmt(r.target.minPerYuan,2)+' 元/辆')));div.append(target);}
    if(i===0){
      const cap=r.target.amount>0?r.target.maxBudgetYuan:g.maxBudgetYuan;
      if(cap!=null&&cap<r.cost){const b=element('button',r.target.amount>0?'按达标报价试算':'按回本报价试算','textbtn');b.type='button';b.id='preview-budget-limit';
        b.addEventListener('click',()=>{const q='一次性投入改为'+fmt(cap,2)+'元';$('scenario-input').value=q;
         if(stageProposal({kind:'proposal',changes:{one_time_cost_yuan:cap},message:'只把一次性投入改到谈判上限，其余假设不变。该上限须与供应商实际报价核实。'},q,'meeting')&&!state.pendingQuestion){
           $('scenario-preview').focus({preventScroll:true});$('scenario-preview').scrollIntoView({block:'center',behavior:'instant'}); }});div.append(b);}
    }
    box.append(div);}
}
function renderComparison(r){
  const p=lastComparison;
  if(!p){set('change-summary','首次试算。调整假设后可查看差额。');return;}
  const parts=[];if(p.units!==r.units)parts.push('销量 '+fmt(p.units)+' → '+fmt(r.units)+' 辆');if(p.cost!==r.cost)parts.push('投入 '+fmt(p.cost/10000,6)+' → '+fmt(r.cost/10000,6)+' 万元');if(p.per!==r.per)parts.push('单辆贡献 '+fmt(p.per)+' → '+fmt(r.per)+' 元');
  if(p.target!==r.target?.amount)parts.push('净贡献门槛 '+fmt(p.target/10000,6)+' → '+fmt((r.target?.amount||0)/10000,6)+' 万元');
  if(!parts.length){set('change-summary','当前假设与上一试算相同，预算建议保持不变。');return;}
  set('change-summary',parts.join('，')+'。三年净贡献由 '+signed(p.net/10000)+' 万元变为 '+signed(r.net/10000)+' 万元，'+(r.net===p.net?'金额未变':(r.net>p.net?'增加 ':'减少 ')+fmt(Math.abs(r.net-p.net)/10000,6)+' 万元')+'。'+(p.advice===r.advice?'建议维持“'+r.advice+'”。':'“'+p.advice+'” → “'+r.advice+'”。'));
}
function evidenceLimits(r){
  if(typeof r?.marketLimits==='string'&&r.marketLimits.trim())return r.marketLimits;
  if(!r?.market?.length)return '请补充同价位车型的现款销量与改款表现。';
  const objects=[...new Set(r.market.map(c=>c.object||c.metric).filter(Boolean))].slice(0,3);
  return '已选资料直接覆盖'+(objects.length?'“'+objects.join('”、“')+'”':'卡片注明的统计对象和时期')+'。判断本车型相对维持现款的改款增量，还须核对对照基线、促销影响与车系内替代。';
}
const pdfURLs = [];
function clearPDFPreviews(){
  pdfURLs.splice(0).forEach(x=>URL.revokeObjectURL(x.url));
  $('pdf-list').replaceChildren();$('local-pdfs').hidden=true;
}
function attachPDFPreview(file,digest){
  if(pdfURLs.some(x=>x.digest===digest))return;
  const url=URL.createObjectURL(new Blob([file],{type:'application/pdf'}));
  pdfURLs.push({name:file.name,digest,url});const li=element('li');li.append(href(file.name+' · '+digest.slice(0,8)+' ↗',url));
  $('pdf-list').append(li);$('local-pdfs').hidden=false;
}

async function readJSON(path) {
  const res=await fetch(new URL(path,import.meta.url)); if(!res.ok) throw new Error('无法读取 '+path+'（HTTP '+res.status+'）');
  return res.json();
}
let supplementRequest=null;
async function ensureSampleSources(){
 if(state.supplement.length)return;
 if(!supplementRequest)supplementRequest=readJSON('./data/sources.json').then(v=>{if(Array.isArray(v))state.supplement=v;}).catch(()=>{}).finally(()=>{supplementRequest=null;});
 await supplementRequest;
}
function notice(text,error=false) { set('notice',text); $('notice').classList.toggle('error',error); }
function exportMessage(text,error=false) { set('export-status',text); $('export-status').classList.toggle('error',error); }
function errText(e) { return e?.message || String(e); }
function selectedCards() {return state.cards.filter(c=>state.selected.has(c.id));}
function workingRaw() {return {...state.raw, question:state.acceptedQuestion||state.raw.question,market_cards:selectedCards()};}
const externalCheck = mountRaccoonPanel(() => state.result && !state.pendingQuestion ? workingRaw() : null, focusSource);
const exportsUI=['decision-deck','decision-pair','decision-current','current-pack','pair','deck','md','json','final-deck','final-md','final-pack'];
const briefing=mountBriefing({state,workingRaw,stageProposal,clearProposal,runSearch,setExportButtons,
  restore(previous){
    lastComparison=capture(state.result);
    const a=previous.assumptions;
    for(const [id,key] of Object.entries(fields))$(id).value=String(a[key]??0);
    state.raw.assumptions=structuredClone(a);
    if(previous.volume_bridge)state.raw.volume_bridge=structuredClone(previous.volume_bridge);
    else delete state.raw.volume_bridge;
    state.lastQuery='';clearProposal();calculate();checkResearch();
    notice('已恢复上次采用的假设，汇报和图表已重算。');
  },
  correct:()=>navigateTo('assumptions',{focusId:'units'})
});
function setExportButtons(){
  refreshChoices(state);
  externalCheck.refresh();
  const canPrepare=!!state.result&&!state.pendingQuestion,ready=canPrepare&&state.release?.ready===true;
  for(const id of exportsUI)$(id).disabled=state.busy||!canPrepare||(id.startsWith('final-')&&!ready)||state.proposal?.source==='briefing';
  briefing.refresh();
  const formal=$('formal-ready-actions');if(formal)formal.hidden=!ready;
}
function clearProposal(){
  state.proposal=null;const box=$('scenario-preview');box.hidden=true;box.replaceChildren();$('scenario-home-slot').append(box);
}
function acceptedBanner(){
  const pending=!!state.pendingQuestion,txt='新条件待确认。当前显示上次已采用的试算。';
  $('pending-banner').hidden=!pending;$('question-confirmation').hidden=!pending;
  if(pending){set('pending-banner',txt);const a=element('a','处理待确认条件 →');a.href=state.pendingQuestion==='empty'?'#question':'#scenario-preview';$('pending-banner').append(' ',a);set('question-confirmation',txt);set('summary-release','研究口径待确认');}
  setExportButtons();
}
function confirmOriginal(){const pending=state.pendingQuestion;clearProposal();state.lastQuery='';if(pending){$('question').value=state.acceptedQuestion;state.pendingQuestion=null;state.questionBeforeEdit=state.acceptedQuestion;calculate();}acceptedBanner();notice('已保留原有口径，本次提议未进入汇报。');}
function stageProposal(parsed,text,source){
  if(parsed.kind==='none')return false;
  if(source!=='research'&&state.pendingQuestion){notice('本次研究问题中已有待确认的条件，请先确认或忽略。',true);navigateTo('evidence',{focusId:state.pendingQuestion==='empty'?'question':'scenario-preview'});return true;}
  state.proposal={parsed,text,source};
  const study=source==='research'||source==='query';
  const quick=source==='briefing',scope=reviewBinding(workingRaw());
  const box=$('scenario-preview');$(study?'scenario-study-slot':quick?'meeting-slot':'scenario-home-slot').append(box);box.hidden=false;box.replaceChildren();
  const raw=workingRaw(),changes=parsed.changes||{},entries=Object.entries(changes).filter(([k])=>Object.hasOwn(formats,k));
  box.append(element('h4',parsed.kind==='clarify'?'条件需要澄清':'仅预览 · 尚未采用本次条件'),element('p',parsed.message||'确认以下变化，再更新已采用口径。'));
  if(parsed.kind==='proposal'&&entries.length){
    try{
      const trial={...raw,assumptions:{...raw.assumptions,...changes}};
      if(trial.assumptions.active_incremental_units!==raw.assumptions.active_incremental_units)delete trial.volume_bridge;
      const r=evaluate(trial,trial.market_cards);
      const lines=element('div',undefined,'preview-fields');
      for(const [key,next] of entries)lines.append(element('span',fieldLabels[key]+' '+formats[key](raw.assumptions[key]??0)+' → '+formats[key](next)));
      const before=state.result;
      const change=before?(Math.round(r.net*100)-Math.round(before.net*100))/1e6:0;
      const comparison=quick&&before?'净贡献从 '+signed(before.net/10000)+' 万元变为 '+signed(r.net/10000)+' 万元，'+(change===0?'金额不变':(change>0?'增加 ':'减少 ')+fmt(Math.abs(change),6)+' 万元')+'。'+
        '新建议为「'+r.advice+'」。回本需 '+fmt(r.threshold)+' 辆。'+(r.target.amount>0?'客户目标需 '+fmt(r.target.units)+' 辆。':''):'';
      box.append(lines,element('p',comparison||'预览结果：'+r.advice+'。三年净贡献 '+signed(r.net/10000)+' 万元；回本需 '+fmt(r.threshold)+' 辆，达到客户门槛需 '+fmt(r.target.units)+' 辆。'));
      if(raw.volume_bridge&&!trial.volume_bridge)box.append(element('p','采用后改用手动销量，原销量底稿仍可在情景试算中重新采用。'));
      const apply=element('button','采用本次条件','btn primary');apply.type='button';apply.id='scenario-apply';apply.addEventListener('click',()=>{
        if(!state.result||scope!==reviewBinding(workingRaw())){clearProposal();acceptedBanner();notice('本次条件已变化，请按新数据重新试算。',true);return;}
        if(quick)briefing.begin();
        lastComparison=capture(state.result);for(const [id,key] of Object.entries(fields))if(Object.hasOwn(changes,key))$(id).value=String(changes[key]);
        if(source==='research'){const fixed=parsed.absoluteQuestion||text;state.acceptedQuestion=fixed;state.questionBeforeEdit=fixed;state.raw.question=fixed;$('question').value=fixed;state.pendingQuestion=null;}
        state.lastQuery='';clearProposal();calculate();if(source!=='research')checkResearch();acceptedBanner();notice(quick?'':'已采用新条件。预算建议、图表及汇报使用同一套假设。');
        if(quick)briefing.finish();
      });const actions=element('div',undefined,'preview-actions');actions.append(apply);box.append(actions);
    }catch(err){box.append(element('p','不能采用这组条件。'+errText(err),'field-error'));}
  }
  const wrap=box.querySelector('.preview-actions')||box.appendChild(element('div',undefined,'preview-actions'));
  const ignore=element('button',source==='research'?'忽略提议，保留原研究问题':'关闭预览，保持当前口径','btn secondary');ignore.type='button';ignore.id='scenario-ignore';ignore.addEventListener('click',confirmOriginal);wrap.append(ignore);acceptedBanner();return true;
}
function checkResearch(initial=false,editing=false){
  if(!state.raw)return;const text=$('question').value.trim();
  if(!text){state.pendingQuestion='empty';clearProposal();acceptedBanner();set('question-confirmation','请填写研究问题。当前仍保留上次已采用的口径。');return;}
  const parsed=parseScenario(text,workingRaw()),changes=parsed.changes||{};
  if(parsed.kind!=='none'&&(parsed.kind==='clarify'||Object.entries(changes).some(([k,v])=>(state.raw.assumptions[k]??0)!==v))){
    const fallback=editing&&state.questionBeforeEdit?state.questionBeforeEdit:state.acceptedQuestion;
    if(initial||fallback===text)state.acceptedQuestion='按已确认的结构化假设，评估改款是否达到预算条件。';else state.acceptedQuestion=fallback;
    state.raw.question=state.acceptedQuestion;state.pendingQuestion=text;calculate();stageProposal(parsed,text,'research');set('meeting-question',state.acceptedQuestion);return;
  }
  state.pendingQuestion=null;clearProposal();state.acceptedQuestion=text;state.raw.question=text;calculate();acceptedBanner();
}
function refreshRelease(){
  if(!state.result){set('release-state','等待试算');set('release-summary','有效试算完成后检查正式外发条件。');set('summary-release','等待试算');set('release-id','');$('release-list').replaceChildren();$('release-issues').hidden=true;setExportButtons();return;}
  const raw=workingRaw(),r=state.result,review=getReviewSnapshot(raw);
  const release=assessRelease(raw,{...r,pendingQuestion:!!state.pendingQuestion,exportMode:'draft',templateDigest:state.templateDigest||'base'},review);
  state.release=release;set('release-state',state.pendingQuestion?'研究口径待确认':release.ready?'可正式外发':'仅可出审阅草稿');set('summary-release',state.pendingQuestion?'研究口径待确认':release.ready?'外发检查通过':'审阅草稿 · '+release.issues.length+' 项待处理');
  set('release-summary',state.pendingQuestion?'请先确认研究问题中的新条件，当前不能导出。':release.summary);set('release-id',(state.pendingQuestion?'上次采用口径的草稿编号 ':'当前草稿编号 ')+release.id+' · 内容追溯标识');
  $('release-list').replaceChildren(...release.issues.map(reviewIssueRow));$('release-issues').hidden=!release.issues.length;
  const statuses=new Map((review.items||[]).filter(i=>i.kind==='evidence'||i.key?.startsWith('card:')).map(i=>[i.targetId||i.key.slice(5),i.stale?'待复核':i.status]));
  for(const row of $('card-list').children){let pill=row.querySelector('.review-state');if(!state.selected.has(row.dataset.id)){pill?.remove();continue;}if(!pill){pill=element('span',undefined,'review-state');row.querySelector('label')?.append(pill);}const st=statuses.get(row.dataset.id)||'待核';pill.textContent='人工'+st;pill.classList.toggle('confirmed',st==='已核');}
  // The paper remains a short briefing when a large client file is selected.
  // Limit only the rendered preview; calculations and exports use the full set.
  const MARKET_PREVIEW=6,preview=r.market.slice(0,MARKET_PREVIEW);
  renderMarketChart($('market-chart'),preview,focusSource,evidenceLimits(r),statuses,new Set(release.cautionIds||[]));
  if(state.selected.size>MARKET_PREVIEW){
    const root=$('market-chart'),stamp=root.querySelector('.stamp');if(stamp)stamp.textContent=r.market.length>MARKET_PREVIEW?'预览 '+MARKET_PREVIEW+' / '+r.market.length+' 项历史读数':r.market.length+' 项历史读数 · 已选 '+state.selected.size+' 张';
    const bar=element('div',undefined,'ev-chart-more');
    bar.append(element('p',r.market.length>MARKET_PREVIEW?'此处展示资料顺序中的前 '+MARKET_PREVIEW+' 项历史读数。完整选用范围保留用于核验与导出。':'全部引用见资料范围。'));
    const more=element('button','查看全部已选资料（'+state.selected.size+' 张）','btn secondary');more.type='button';more.id='open-selected-sources';
    more.addEventListener('click',()=>{setScopeFilter('selected');reader.show('scope',{trigger:more});});bar.append(more);root.append(bar);
  }
  setExportButtons();
  const other=$('other-observations'),nonHistorical=r.nonHistorical||[];other.replaceChildren();other.hidden=!nonHistorical.length;
  if(nonHistorical.length){other.append(element('strong','未列入历史市场图的资料'));for(const c of nonHistorical){const f=evidenceFacets(c),warning=citationWarning(c,f),kind=({forecast:'预测',target:'目标'})[f.fact_type]||'性质待确认',p=element('p',warning?c.id+' · '+warning+'。'+c.metric+'，原记录见出处。':c.id+' · '+kind+' · '+c.metric+' '+cardValue(c)+'。');const jump=element('button','核对出处','textbtn');jump.type='button';jump.addEventListener('click',()=>focusSource(c.id));p.append(' ',jump);other.append(p);}}
}
function keyNumber(n) { return Number.isFinite(n)? n.toString() : ''; }
function safeSource(url) {
  if(!url)return null;
  try{const parsed=new URL(url);return ['http:','https:'].includes(parsed.protocol) ? parsed.href:null;}catch{return null;}
}
function href(label,url) { const a=element('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a; }
function metricVal(id,value,unit) {const root=$(id);root.replaceChildren(document.createTextNode(value),element('small',unit));}
function caseButtons(k) {for (const id of ['base','down']) $(id).setAttribute('aria-pressed',String(id===k));}
function sameCard(a,b) {return ['id','report','metric','period','value','unit','source_url'].every(key=>a[key]===b[key]);}
function cardValue(c) {return Number.isFinite(c.value)?fmt(c.value,6)+' '+c.unit:'数值待核';}

function setCase(input,k,name='') {
  validateCase(input);
  briefing.reset();
  recentlyImported=new Set();setScopeFilter('all');
  lastComparison=state.raw&&input.question===state.raw.question?capture(state.result):null;
  clearPDFPreviews();
  set('source-status','');
  const raw=structuredClone(input);
  const seen=new Set(raw.market_cards.map(c=>c.id));
  const cards=raw.market_cards.map(c=>{
    const ref=state.supplement.find(x=>sameCard(c,x));
    return ref?{...ref,...c,verified_locator:ref.locator}:c;
  });
  // Only attach compatible supplemental public material as an explicit opt-in.
  const hasPublic=cards.some(c=>state.supplement.some(s=>sameCard(c,s)));
  if(hasPublic) for(const c of state.supplement) {
    if(!seen.has(c.id)&&!['M01','M02','M03'].includes(c.id)) cards.push(c);
  }
  Object.assign(state,{raw,lastVolumeBridge:raw.volume_bridge?structuredClone(raw.volume_bridge):null,sourceCase:structuredClone(input),cards,selected:seen,caseKey:k,result:null,error:'',lastQuery:'',acceptedQuestion:raw.question,questionBeforeEdit:raw.question,pendingQuestion:null});clearProposal();$('scenario-input').value='';
  state.querySeq++;
  $('query').value=''; set('search-results','检索后会显示匹配的证据及原文位置。');
  $('question').value=raw.question;
  set('finance-source',assumptionOrigin(raw.assumptions));
  set('launch-phase',Number.isInteger(raw.assumptions.launch_year)?raw.assumptions.launch_year+' 年上市项目':'上市前预算评审');
  for(const [id,key] of Object.entries(fields)) $(id).value=keyNumber(raw.assumptions[key]??(key==='min_net_yuan'?0:undefined));
  set('case-id',(k==='upload'?'已导入 · '+name+' · ':'案例编号 · ')+raw.case_id);
  set('horizon',raw.assumptions.sales_horizon?.trim()?'销量口径为'+raw.assumptions.sales_horizon+'。':'销量时期未填写，默认按上市后三年相对维持现款的累计增量计算。');
  $('outline-labels').replaceChildren(...raw.brief_outline.map(t=>element('li',t)));
  caseButtons(k); $('open-query').disabled=false;$('open-scope').disabled=false;document.querySelector('.ev-entries')?.setAttribute('aria-busy','false');renderCards(); calculate(); checkResearch(true);notice(''); fireCase('setCase');
}
async function loadCase(k) {
  const seq=++state.seq;
  try {
    const name=k==='base'?'public.json':'public_downside.json';
    const [data]=await Promise.all([readJSON('./data/'+name),ensureSampleSources()]);
    if(seq===state.seq) setCase(data,k);
  }catch(e){if(seq===state.seq) notice('载入样例失败。'+errText(e)+'。本地体验请按 README 启动服务。',true);}
}
function tableRow(label,units,net) {
  const tr=element('tr');
  const th=element('td',label);tr.append(th,element('td',fmt(units)),element('td',signed(net/10000),net<0?'negative':''));
  return tr;
}
function renderActions(list) {
  const box=$('review-list');box.replaceChildren();
  for(const a of list||[]){const p=element('p');p.append(element('strong',(a.owner||'复核')+' · '+a.check),document.createElement('br'),document.createTextNode(a.impact||''));box.append(p);}
}
function clearResult(msg) {
  $('market-check').hidden=true;
  state.result=null; state.error=msg; $('deck').disabled=true;$('md').disabled=true;$('json').disabled=true;
  set('input-error',msg);set('advice','待补充有效输入');set('condition','更正下方提示后，页面将重新生成建议。');set('net','—');set('threshold','—');set('margin','—');
  set('scenario-label','当前情景');$('scenario-rows').replaceChildren();$('review-list').replaceChildren();
  set('target-units','—');set('metric-third','—');set('target-status','');refreshRelease();
  set('decision-downside','修正输入后，重新计算下行估计。');set('decision-sources','修正输入后，按当前所选范围核对市场依据。');
  $('other-observations').hidden=true;
  drawFinance(null);$('gate-row').replaceChildren();$('market-issues').hidden=true;$('market-chart').replaceChildren(element('p','请先更正输入，再查看本次汇报可引用的市场读数。','explain'));set('decision-summary','当前假设需要更正。');set('market-summary','请在研究区核对证据。');set('market-limits','更正输入后，将按本次选中的资料显示适用范围。');set('change-summary','当前输入尚不能形成一次有效试算。');document.querySelector('.summary').dataset.sign='';exportMessage('当前输入不完整，暂不能导出。',true);fireCase('invalid');
}
function calculate() {
  if(!state.raw)return;
  try {
    const values={};
    for(const [id,key] of Object.entries(fields)) {
      const input=$(id), val=input.valueAsNumber;
      if(input.value.trim()===''||!Number.isFinite(val)||val<0||(id==='units'&&!Number.isSafeInteger(val))||(id==='per'&&val<=0)){
        throw new Error(({units:'累计增量销量须为非负整辆。',cost:'一次性投入须为非负数。',per:'单辆贡献须大于零。',target:'最低三年净贡献须为非负数。'})[id]);
      } values[key]=val;
    }
    const draftAssumptions={...state.raw.assumptions,...values};
    const active={...workingRaw(),assumptions:draftAssumptions};
    const leavesBasis=!!active.volume_bridge&&draftAssumptions.active_incremental_units!==state.raw.assumptions.active_incremental_units;
    if(leavesBasis)delete active.volume_bridge;
    if(!active.question)throw new Error('请填写本次研究问题。');
    validateCase(active);
    const r=evaluate(active,active.market_cards);
    if(leavesBasis){state.lastVolumeBridge=structuredClone(state.raw.volume_bridge);delete state.raw.volume_bridge;}
    state.raw.assumptions=draftAssumptions;state.result=r;state.error='';
    set('input-error','');set('advice',r.advice);set('condition',r.condition);
    const match=r.units===r.baseUnits&&r.units===r.downUnits?'两种估计相同':r.units===r.baseUnits?'当前 · 基准销量':r.units===r.downUnits?'当前 · 下行销量':'当前 · 自定义销量';
    set('scenario-label',match);
    metricVal('net',signed(r.net/10000),'万元');metricVal('threshold',fmt(r.threshold),'辆');
    metricVal('target-units',fmt(r.target.units),'辆');set('target-status',r.target.amount>0?'客户门槛 '+fmt(r.target.amount/10000)+' 万元 · '+(r.target.met?'已达到':'仍差 '+fmt(-r.target.gapYuan/10000,6)+' 万元'):'客户净贡献门槛为 0 元，按回本条件表决');
    document.querySelector('.summary').dataset.sign=r.net<0?'negative':r.net>0?'positive':'even';
    const gap=r.units-r.threshold;
    set('metric-third-label',r.target.amount>0?'客户达标销量':gap>=0?'销量安全余量':'回本销量缺口');
    metricVal('metric-third',fmt(r.target.amount>0?r.target.units:Math.abs(gap)),'辆');
    $('margin').replaceChildren('拟投 ',element('span',fmt(r.cost/10000,6)+' 万元','amount-unit'),'，单辆贡献 ',element('span',fmt(r.per)+' 元','amount-unit'),(r.volumeBasis?'，按底稿采用三年增量 ':'，采用三年增量 '),element('span',fmt(r.units)+' 辆','amount-unit'),'。');
    const bridgeTag=$('volume-bridge-state');if(bridgeTag)bridgeTag.textContent=r.volumeBasis?'当前采用底稿：'+fmt(r.units)+' 辆':state.lastVolumeBridge?'已改用手动销量，先前底稿未用于当前试算。':'';
    drawFinance(r);renderComparison(r);renderGateCards(r);set('meeting-question',active.question);
    set('decision-downside',recheck(r));
    refreshContext(state,sameCard);
    set('decision-sources','本次选用 '+active.market_cards.length+' 张资料卡，包括 '+r.market.length+' 项历史观测。');
    set('decision-summary',r.decisionSummary||r.condition);set('market-summary',r.marketFinding||evidenceLimits(r));set('market-limits',evidenceLimits(r));
    briefing.showEvidence(r);
    refreshRelease();
    const issues=$('market-issues');issues.hidden=!r.marketIssues?.length;issues.replaceChildren();
    if(!issues.hidden){issues.append(element('strong','存在口径冲突，以下证据暂不用于市场图表'));for(const issue of r.marketIssues){const row=element('p',issue.message);for(const id of issue.ids||[]){const btn=element('button','核对 '+id,'textbtn');btn.type='button';btn.addEventListener('click',()=>focusSource(id));row.append(' ',btn);}issues.append(row);}}
    const estimateRow=(kind,label,u,n)=>attachScenarioAction(tableRow(label,u,n),{kind,units:u,currentUnits:r.units,sameAsBase:r.baseUnits===r.downUnits},applyUnits);
    $('scenario-rows').replaceChildren(estimateRow('base','基准估计',r.baseUnits,r.baseNet),estimateRow('down','下行估计',r.downUnits,r.downNet),tableRow('当前试算',r.units,r.net));
    renderActions(r.actions);
    setExportButtons();
    exportMessage(r.market.length?'':'当前没有可引用的定量市场证据。导出汇报会标记缺口。');
    fireCase('evaluate');
  }catch(e){clearResult(errText(e));}
}

function field(dl,name,value) {
  if(!value&&value!==0)return;
  dl.append(element('dt',name));const dd=element('dd');if(value instanceof Node)dd.append(value);else dd.textContent=String(value);dl.append(dd);
}
function citationWarning(card,facets=evidenceFacets(card)){
  const flags=[card.citation_status,facets?.citation_status];
  return flags.includes('withdrawn')?'已撤回，不能引用':flags.includes('correction_pending')?'更正口径待核':'';
}
function citeDetails(c,canAnnotate=false) {
  const d=element('article',undefined,'ev-source-cite'),lead=element('div',undefined,'ev-source-lead');
  const warning=citationWarning(c);
  lead.append(element('span',c.id,'source-id'));if(warning)lead.append(element('strong',warning,'ev-citation-state'));
  lead.append(element('h3',c.metric+' · '+(warning?'原记录 ':'')+cardValue(c)),element('p',c.period));d.append(lead);
  d.append(element('h4','原文摘录'));if(c.quote)d.append(element('blockquote',c.quote));else d.append(element('p','此卡未附原文摘录。请按下方出处核对后引用。','footnote'));
  if(c.source_text&&c.source_text!==c.quote){const line=element('details',undefined,'ev-origin-line');line.append(element('summary','展开所在文本行'),element('p',c.source_text));d.append(line);}
  d.append(element('h4','来源与统计口径'));
  const dl=element('dl');field(dl,'报告',c.report);field(dl,'统计指标',c.metric);field(dl,'覆盖时期',c.period);field(dl,'资料定位',c.locator);if(c.verified_locator!==c.locator)field(dl,'原文定位',c.verified_locator);
  if(warning)field(dl,'引用限制',warning);field(dl,'来源核对',c.status||'据输入文件，须核对原文');
  field(dl,'来源',safeSource(c.source_url)?href('打开来源网页 ↗',safeSource(c.source_url)):c.source_url||'本地资料');
  field(dl,'使用范围',c.scope);d.append(dl);
  const facets=evidenceFacets(c),meta=[['地区','region'],['渠道','channel'],['事实性质','fact_type'],['动力','powertrain'],['车身','body_type'],['价格带','price_band'],['原文章节','section']];
  const vocabulary={observed:'历史实绩',forecast:'预测',target:'经营目标',unknown:'未确认',retail:'零售',wholesale:'批发',delivery:'交付',all:'全部',suv:'SUV',sedan:'轿车',mpv:'MPV',fuel:'燃油',ice:'纯燃油',nev:'新能源',bev:'纯电',phev:'插混',erev:'增程',hybrid:'混合动力'};
  for(const [label,k] of meta){const v=facets?.[k];if(v&&v!=='unknown')field(dl,label,vocabulary[v]||v);}
  if(c.fact_origin==='human')field(dl,'分类依据（人工）',c.fact_basis);
  if(c.section_locator)field(dl,'章节位置',c.section_locator);
  const localRef=c.file_sha256&&pdfURLs.find(v=>v.digest===c.file_sha256);
  if(localRef){const page=String(c.locator||'').match(/第\s*(\d+)\s*页/);field(dl,'本机 PDF',href('打开来源 PDF'+(page?'（第 '+page[1]+' 页）':'')+' ↗',localRef.url+(page?'#page='+page[1]:'')));}
  else if(c.file_sha256&&/\.pdf$/i.test(c.report))field(dl,'本机 PDF','重新选择同一份 PDF 即可打开原页。');
  if(canAnnotate&&!warning&&(facets.fact_type==='unknown'||c.fact_origin==='human')){
    const form=element('form',undefined,'fact-edit'),group=element('fieldset'),legend=element('legend',c.fact_origin==='human'?'修订事实类型':'补充事实类型');group.append(legend,element('p','先查原表或上下文。分类只说明数字的性质，仍需另行核验。','footnote'));
    const sl=element('label','资料中的数字属于'),sel=element('select');sel.className='fact-type';sel.required=true;
    for(const [val,lbl] of [['','请选择'],['observed','历史实绩'],['forecast','预测'],['target','经营目标']]){const opt=element('option',lbl);opt.value=val;sel.append(opt);}sl.append(sel);
    if(c.fact_origin==='human')sel.value=facets.fact_type;
    const bl=element('label','判定依据（必填）'),basis=element('textarea');basis.className='fact-basis';basis.rows=2;basis.maxLength=1500;basis.required=true;basis.value=c.fact_origin==='human'?String(c.fact_basis||''):'';basis.placeholder='例如：引用报告第 2 页的范围说明，表中列示本期已成交数量。';bl.append(basis);
    const submit=element('button','保存分类依据','btn secondary fact-save');submit.type='submit';const info=element('p',undefined,'fact-status');info.setAttribute('role','status');group.append(sl,bl,submit,info);form.append(group);
    form.addEventListener('submit',async e=>{e.preventDefault();try{const {annotateFact}=await import('./fact-annotation.js'),i=state.cards.findIndex(x=>x===c);if(i<0)throw Error('当前资料已变化，请重新打开证据卡。');const updated=annotateFact(c,sel.value,basis.value.trim());state.cards=state.cards.map((x,j)=>j===i?updated:x);renderCards();calculate();refreshQuery();const message=c.id+' 的分类依据已保存，原文未改变。本次证据仍须单独核验。';set('source-status',message);fireCase('fact');focusSource(c.id);const ack=element('p',message,'ev-status');ack.setAttribute('role','status');ack.tabIndex=-1;$('reader-source-content').prepend(ack);ack.focus({preventScroll:true});$('reader-scroll').scrollTop=0;}catch(err){info.classList.add('error');info.textContent=errText(err);}});
    d.append(form);
  }
  return d;
}
function renderCards() {
  const list=$('card-list');list.replaceChildren();
  for(const c of state.cards) {
    const wrap=element('div',undefined,'sourcecard'),label=element('label'),cb=document.createElement('input');wrap.dataset.id=c.id;cb.type='checkbox';cb.checked=state.selected.has(c.id);
    cb.addEventListener('change',()=>{
      if(cb.checked)state.selected.add(c.id);else state.selected.delete(c.id);
      updateCount();calculate();refreshQuery();
    });
    const warning=citationWarning(c);label.append(cb,element('span',c.id,'source-id'),element('span',c.metric+' · '+(warning?'原记录 ':'')+cardValue(c)));
    if(warning)label.append(element('strong',warning,'ev-citation-state'));
    const brief=element('div',c.period);brief.style.cssText='margin:2px 0 0 24px;font-size:12px;color:var(--soft)';
    brief.className='ev-card-meta';brief.removeAttribute('style');
    const read=readSourceButton(c);read.classList.add('ev-card-reading');read.id='ev-source-'+c.id;
    wrap.append(label,brief,read);list.append(wrap);
  }
  updateCount();
}
function setScopeFilter(value){const control=$('reader-scope-filter');if(control)control.value=value;applyScopeFilter();}
function applyScopeFilter(){
  const control=$('reader-scope-filter'),value=control?.value||'all',rows=[...$('card-list').children],focused=document.activeElement?.closest('#card-list .sourcecard');
  const idx=rows.indexOf(focused);let count=0;
  for(const row of rows){row.hidden=value==='selected'?!state.selected.has(row.dataset.id):value==='new'?!recentlyImported.has(row.dataset.id):false;if(!row.hidden)count++;}
  const fresh=control?.querySelector('option[value="new"]');if(fresh)fresh.disabled=!recentlyImported.size;
  const empty=$('reader-filter-empty');if(empty){empty.hidden=count!==0;empty.textContent=value==='selected'?'尚未选用证据。切换到“全部可用资料”即可添加引用。':value==='new'?'本次没有新增可展示的证据。':'当前委托没有可用证据，可以导入本地资料。';}
  if(idx>=0&&focused.hidden){
    const next=rows.slice(idx+1).find(r=>!r.hidden)||rows.slice(0,idx).reverse().find(r=>!r.hidden);
    (next?.querySelector('input[type=checkbox]')||control)?.focus({preventScroll:true});
  }
}
function tailorSourceQuestion(){
  const button=$('source-example'),cards=state.cards;
  const selected=cards.filter(c=>state.selected.has(c.id)),c=selected.find(c=>c.id==='M03'&&Number.isFinite(c.value))||selected.find(c=>Number.isFinite(c.value))||cards.find(c=>Number.isFinite(c.value));
  button.hidden=!c;
  $('period-example').hidden=true;
  if(!c)return;
  button.textContent=c.id==='M03'?'M03 覆盖区间':'核对资料覆盖期';
  button.dataset.query=c.id+' 的 '+cardValue(c)+' 覆盖哪几天？';
  const multi=$('period-example');
  multi.hidden=!cards.some(c=>c.id==='M03'&&state.supplement.some(ref=>sameCard(c,ref)))||!cards.some(c=>c.id==='M04'&&state.supplement.some(ref=>sameCard(c,ref)));
}
function updateCount(){tailorSourceQuestion();set('selected-count',state.cards.length?'已选 '+state.selected.size+' / '+state.cards.length+' 张证据卡':'当前委托未附市场证据。可导入报告以补充来源。');applyScopeFilter();reader.refresh();}
function refreshQuery(){if(state.lastQuery)runSearch(state.lastQuery);}
function financeQuery(q) {return /(回本|盈亏|平衡点|净贡献|预算|立项|改变建议|建议何时|还值得|投不投|改款收益|最多.{0,6}投|单[车辆]贡献|不(?:会)?亏|销量.{0,8}改判)/.test(q)&&!/(M\d\d|覆盖区间|原文位置)/i.test(q);}
async function runSearch(q,{reveal=false}={}) {
  q=q.trim();const seq=++state.querySeq,root=$('search-results');root.replaceChildren();state.lastQuery=q;
  if(!state.raw){root.textContent='正在准备本次委托，完成载入后即可提问。';return;}
  if(!q){root.textContent='请输入核对问题或点击一个示例问题。';return;}
  const cards=selectedCards();
  if(state.raw){const parsed=parseScenario(q,workingRaw());if(parsed.kind!=='none'&&(parsed.kind==='clarify'||Object.entries(parsed.changes||{}).some(([k,v])=>(state.raw.assumptions[k]??0)!==v))){if(stageProposal(parsed,q,state.pendingQuestion===q?'research':'query')){root.textContent='该提问包含试算条件。请核对预览后再决定是否采用。';if(reveal)reader.readPreview();return;}}}
  root.textContent='正在检索已选资料…';
  try{
    const evidence=await askEvidence(q,cards);
    if(seq!==state.querySeq)return;
    root.replaceChildren();
    const demand=/(目标|这款|本车|车型|燃油\s*SUV)/i.test(q)&&/(能.{0,4}卖|证明|需求|预测|支持.{0,4}销量|卖多少)/.test(q);
    if(demand){root.append(element('h4','这组观测能支持哪项销量判断'),element('p',state.result?.marketFinding||'目前没有足以定量引用的市场观测。'),element('p',evidenceLimits(state.result)),element('p',state.result?.volumeBasis?'本次销量取自已采用的三年底稿。':'本次销量采用客户估计。'));}
    if(!demand&&financeQuery(q)&&state.result){const r=state.result,g=r.gates||{};
      let answer='按当前投入 '+fmt(r.cost)+' 元和每辆 '+fmt(r.per)+' 元贡献，至少需要 '+fmt(r.threshold)+' 辆累计增量销量才能收回投入。当前 '+fmt(r.units)+' 辆对应净贡献 '+signed(r.net/10000)+' 万元。';
      if(/(?:下调|减少|少卖|下滑|下降|降到).{0,9}(?:辆|亏|改判|建议|回本)|不(?:会)?亏/.test(q)&&!/单[辆车]贡献|预算|投入|报价/.test(q)){
        answer+=r.units>=r.threshold?' 在当前销量上还可减少 '+fmt(r.units-r.threshold)+' 辆而不亏损。':' 还需增加 '+fmt(r.threshold-r.units)+' 辆才能回本。';
        if(r.threshold>0)answer+=' 降至 '+fmt(r.threshold-1)+' 辆即出现亏损。';
      }else if(/(最多|上限|最高|能投|可投|投入能到|预算.{0,6}多少|预算.{0,6}降到)/.test(q)&&!/贡献.{0,8}(最低|降到)/.test(q)){
        answer='保持当前销量 '+fmt(r.units)+' 辆和单辆贡献 '+fmt(r.per)+' 元不变，仅按回本，投入上限为 '+fmt(g.maxBudgetYuan/10000,6)+' 万元。';
        if(r.target.amount>0)answer+=r.target.maxBudgetYuan==null?' 即使零投入，也低于客户净贡献目标。':' 达到客户净贡献目标的投入上限为 '+fmt(r.target.maxBudgetYuan/10000,6)+' 万元。';
      }else if(/单[辆车]贡献/.test(q)&&/降到|低于|至少|下限|最低|多少|改判/.test(q)){
        answer=g.minPerYuan==null?'零销量无法覆盖当前投入。':g.minPerYuan===0?'当前投入为零，回本所需贡献为零；试算时请填正值。':'保持销量 '+fmt(r.units)+' 辆和投入 '+fmt(r.cost/10000,6)+' 万元不变，仅按回本，单辆贡献至少为 '+fmt(g.minPerYuan)+' 元/辆。下限按分向上取整。';
        if(r.target.amount>0)answer+=r.target.minPerYuan==null?' 零销量无法达到正净贡献目标。':' 达到客户净贡献目标的单辆贡献至少为 '+fmt(r.target.minPerYuan,2)+' 元/辆（向上取到分）。';
      }
      if(r.target.amount>0)answer+=' 本次客户净贡献门槛为 '+fmt(r.target.amount/10000)+' 万元，需累计增量 '+fmt(r.target.units)+' 辆，当前'+(r.target.met?'已达到。':'仍差 '+fmt(-r.target.gapYuan/10000,6)+' 万元。');
      root.append(element('h4','按客户试算回答'),element('p',answer),
        element('p','试算来源：'+assumptionOrigin(state.raw.assumptions)+'。','footnote'));return;}
    presentEvidence({root,question:q,evidence,pool:state.cards,selectedIds:state.selected,
      disputed:new Set((state.result?.marketIssues||[]).flatMap(i=>i.ids||[])),readSource:readSourceButton,
      isCurrent:()=>seq===state.querySeq&&root.isConnected,openLibrary:()=>reader.show('scope',{focusTarget:$('add-source')}),
      includeCard:async card=>{
        if(seq!==state.querySeq||!state.cards.some(c=>c===card)||state.selected.has(card.id))return;
        state.selected.add(card.id);renderCards();calculate();fireCase('evidence');
        await runSearch(q,{reveal:true});
      }});
  }catch(e){if(seq===state.querySeq)root.textContent='检索失败。'+errText(e);}
  finally{if(reveal&&seq===state.querySeq)reader.readResult();}
}
function saveBlob(blob,name) {
  const url=URL.createObjectURL(blob),a=element('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function deliver(kind,mode='draft') {
  if(!state.result||state.busy)return;
  if(state.proposal?.source==='briefing'||(kind==='current'&&state.proposal)){
    navigateTo('scenario-preview');notice('请先采用或关闭本次预览，再下载会议文件。',true);return;
  }
  if(state.pendingQuestion){exportMessage('研究问题含有未确认条件，请先确认采用口径。',true);return;}
  const snapshot=structuredClone(workingRaw()),res=structuredClone(state.result),template=state.template;
  res.review=getReviewSnapshot(snapshot);res.exportMode=mode;res.templateDigest=state.templateDigest||'base';res.release=assessRelease(snapshot,res,res.review);
  if(mode==='final'&&!res.release.ready){$('release-issues').open=true;exportMessage('正式外发未通过检查。'+res.release.summary+' 可先下载标明审阅状态的草稿。',true);return;}
  const modeName=mode==='final'?'正式外发':'审阅草稿';
  const id=String(snapshot.case_id||'决策汇报').replace(/[\\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,75);
  const name=id+'_'+res.units+'辆';state.busy=true;setExportButtons();
  try{
    if(kind==='current'){
      exportMessage('正在生成本次复议单和审阅稿…');
      const {makeCurrentPack}=await import('./current-pack.js');
      saveBlob(await makeCurrentPack(snapshot,res,template),name+'_本次审阅包_'+res.release.id+'.zip');
      exportMessage('已下载 '+fmt(res.units)+' 辆的会议材料。解压后先看「委员会复议单.html」。'+res.release.id);
      return;
    }
    if(kind==='pair'){
      exportMessage('正在分别计算基准与下行，生成两套四页审阅稿…');
      const {makePair}=await import('./pair.js');
      const pack=await makePair(snapshot,template);
      saveBlob(pack,id+'_基准与下行_审阅对照.zip');
      exportMessage('已按点击时的假设生成基准 '+fmt(res.baseUnits)+' 辆与下行 '+fmt(res.downUnits)+' 辆两套审阅稿。请仅向获授权的人员分享其中的原始输入和模板。');
      return;
    }
    if(kind==='deck'){exportMessage('正在生成四页可编辑 PPTX…');const blob=await makeDeck(snapshot,res,template);saveBlob(blob,name+'_'+modeName+'_'+res.release.id+'.pptx');}
    if(kind==='md')saveBlob(new Blob([getOutline(snapshot,res)],{type:'text/markdown;charset=utf-8'}),name+'_'+modeName+'_'+res.release.id+'_提纲.md');
    if(kind==='pack'){exportMessage('正在生成正式交付包与文件清单…');const {makeDeliveryPack}=await import('./delivery.js');saveBlob(await makeDeliveryPack(snapshot,res,template),name+'_'+res.release.id+'_正式交付包.zip');}
    if(kind==='json')saveBlob(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}),name+'_当前输入.json');
    exportMessage(kind==='json'?'已生成当前输入文件，浏览器将开始下载。':modeName+'已生成，编号 '+res.release.id+'。浏览器将开始下载。');
  }catch(e){exportMessage('导出失败。'+errText(e),true);}
  finally{state.busy=false;setExportButtons();}
}
for(const k of ['base','down'])$(k).addEventListener('click',()=>{
  if(state.raw){
    const review=getReviewSnapshot(workingRaw()),hasOwnCase=['upload','new','resumed'].includes(state.caseKey);
    const unfinished=!!(state.pendingQuestion||state.proposal||review.pendingKeys?.length||state.template||state.cards.some(c=>c.file_sha256));
    const source=state.sourceCase?.assumptions||{};
    const privateChanges=$('remember-work')?.checked&&(review.history?.length||Object.values(fields).some(key=>(state.raw.assumptions[key]??0)!==(source[key]??0)));
    if((hasOwnCase||unfinished||privateChanges)&&!window.confirm('加载示例将切换委托。请先下载需保留的交接底稿。只比较销量可用“情景试算”。继续加载？'))return;
  }
  loadCase(k);
});
for(const [trigger,file] of [['import-json','case-file'],['add-source','source-file'],['choose-template','template-file']]) $(trigger).addEventListener('click',()=>$(file).click());
$('decision-deck').addEventListener('click',()=>deliver('deck','draft'));
for(const id of ['decision-pair','pair'])$(id).addEventListener('click',()=>deliver('pair'));
for(const id of ['decision-current','current-pack'])$(id).addEventListener('click',()=>deliver('current'));
wireChoices(state,v=>{briefing.begin();applyUnits(v);briefing.finish();});
for(const k of ['deck','md','json'])$(k).addEventListener('click',()=>deliver(k));
$('final-deck').addEventListener('click',()=>deliver('deck','final'));$('final-md').addEventListener('click',()=>deliver('md','final'));
$('final-pack').addEventListener('click',()=>deliver('pack','final'));$('verify-pack').addEventListener('click',()=>$('verify-pack-file').click());
$('verify-pack-file').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const el=$('verify-pack-status');el.classList.remove('error');el.textContent='正在本机核对文件…';try{const {verifyDeliveryPack}=await import('./delivery.js'),v=await verifyDeliveryPack(f);el.classList.toggle('error',!v.ok);el.textContent=(v.ok?'文件摘要全部一致。':'发现不一致的文件。')+' 交付编号 '+v.id+'。'+v.files.map(x=>x.name+'（'+(x.match?'一致':'不一致')+'）').join('、')+'。摘要核对不等同于电子签名。';}catch(err){el.classList.add('error');el.textContent='未通过核对。'+errText(err);}});
$('scenario-jump').addEventListener('click',()=>navigateTo('assumptions',{focusId:'scenario-input'}));
for(const id of Object.keys(fields)) $(id).addEventListener('input',()=>{calculate();if(state.result)checkResearch();refreshQuery();});
for(const id of Object.keys(fields)) $(id).addEventListener('focus',()=>{lastComparison=capture(state.result);});
let lastKeystroke=0;
for(const id of Object.keys(fields)) $(id).addEventListener('beforeinput',e=>{const now=performance.now();if(state.result&&(now-lastKeystroke>650||String(e.data||'').length>1))lastComparison=capture(state.result);lastKeystroke=now;});
$('try-threshold').addEventListener('click',()=>{if(state.result)applyUnits(state.result.threshold);});
let questionTimer;
$('question').addEventListener('focus',()=>{if(!state.pendingQuestion)state.questionBeforeEdit=state.acceptedQuestion;});
$('question').addEventListener('input',()=>{checkResearch(false,true);clearTimeout(questionTimer);questionTimer=setTimeout(()=>{if(!state.pendingQuestion&&$('question').value.trim())runSearch($('question').value);},400);});
$('scenario-form').addEventListener('submit',e=>{e.preventDefault();if(!state.raw)return;const q=$('scenario-input').value.trim(),parsed=parseScenario(q,workingRaw());if(!stageProposal(parsed,q,'meeting')){if(state.pendingQuestion){notice('请先处理研究问题中待确认的条件。',true);return;}clearProposal();const box=$('scenario-preview');box.hidden=false;box.append(element('h4','未识别到可计算的条件'),element('p','请输入指标、数值和单位，如“销量降到 2.4 万辆”。'));}});
window.addEventListener('suv:reviewchange',refreshRelease);
$('formula-btn').addEventListener('click',()=>{const detail=$('formula-detail');detail.hidden=!detail.hidden;$('formula-btn').setAttribute('aria-expanded',String(!detail.hidden));set('formula-btn',detail.hidden?'查看公式':'收起公式');});
$('query').addEventListener('input',()=>{if(state.lastQuery&&$('query').value.trim()!==state.lastQuery){state.querySeq++;state.lastQuery='';$('search-results').textContent='问题已修改。按 Enter 或点“检索”查看答案。';}});
$('ask').addEventListener('submit',e=>{e.preventDefault();runSearch($('query').value,{reveal:true});});
for(const btn of document.querySelectorAll('[data-query]'))btn.addEventListener('click',()=>{$('query').value=btn.dataset.query;runSearch(btn.dataset.query,{reveal:true});});
$('use-question').addEventListener('click',()=>{$('query').value=$('question').value;runSearch($('question').value,{reveal:true});});
$('reader-scope-filter').addEventListener('change',applyScopeFilter);
$('case-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  const seq=++state.seq;
  try{
    if(file.size>12*1024*1024)throw new Error('请使用不超过 12 MB 的案例 JSON。');
    const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
    if(Array.isArray(data?.market_cards)&&data.market_cards.some(c=>/^M0[1-3]$/.test(c?.id)&&/cada\.cn/.test(String(c?.source_url||''))))await ensureSampleSources();
    if(seq===state.seq){setCase(data,'upload',file.name);notice('已使用导入的 JSON 重新生成试算。');}
  }catch(err){if(seq===state.seq){const keep=state.raw?(state.result?'原委托「'+state.raw.case_id+'」和当前试算仍然有效，可继续操作。':'原委托「'+state.raw.case_id+'」及当前输入保持不变。'):'当前尚未载入有效委托。';notice('导入失败。'+keep+' '+errText(err),true);}}
});
$('source-file').addEventListener('change',async e=>{
  const files=[...e.target.files];e.target.value='';if(!files.length||!state.raw)return;
  const original=state.raw,seq=state.seq;set('selected-count','正在读取本地报告…');
  const failures=[],added=[];let count=0,known=0;
  for(const f of files){
    try{
      if(f.size>24*1024*1024)throw Error('单份资料最多 24 MB，请分章节导入。');
      const digest=await templateHash(await f.arrayBuffer());
      if(state.raw!==original||state.seq!==seq)return;
      if(/\.pdf$/i.test(f.name))attachPDFPreview(f,digest);
      const found=await importEvidence(f);
      if(state.raw!==original||state.seq!==seq)return;
      if(!found?.length)throw new Error('未识别到可引用数字。扫描版 PDF 可提供带原句与数字的 TXT。');
      for(const card of found){
        const existing=state.cards.find(old=>old.file_sha256===digest&&['metric','period','unit','value','locator','quote'].every(k=>old[k]===card[k]));
        if(existing){known++;continue;}
        const base=String(card.id||'LOCAL'),used=new Set(state.cards.map(c=>c.id));
        let id=base,n=2;while(used.has(id))id=base+'-'+(n++);
        state.cards.push({...card,id,file_sha256:digest});added.push(id);count++;
      }
    }catch(err){failures.push(f.name+'：'+errText(err));}
  }
  if(added.length){recentlyImported=new Set(added);$('reader-scope-filter').value='new';}
  renderCards();calculate();const msg=(count?'已列出最近导入的 '+count+' 张证据。请核对出处，再勾选要用于汇报的卡片。':'')+(known?'已有 '+known+' 条相同来源的读数，保留原选择和审阅，没有重复添加。':'')+failures.join('；');
  set('source-status',msg);$('source-status').classList.toggle('field-error',failures.length>0);notice(msg,failures.length>0);
});
let templateSeq=0;
async function templateHash(buf){if(!crypto.subtle)throw Error('模板编号需在本机服务或 HTTPS 连接下生成。');const dig=await crypto.subtle.digest('SHA-256',buf);return [...new Uint8Array(dig)].map(b=>b.toString(16).padStart(2,'0')).join('');}
$('template-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  const seq=++templateSeq;
  try{
    if(!/\.pptx$/i.test(file.name)||file.size>16*1024*1024)throw new Error('请使用不超过 16 MB 的兼容四页 .pptx。');
    if(!state.result)throw new Error('请先补充有效输入和证据卡。');
    exportMessage('正在核查模板结构…');const buf=await file.arrayBuffer(),digest=await templateHash(buf);await makeDeck(workingRaw(),{...state.result,exportMode:'draft',review:getReviewSnapshot(workingRaw()),templateDigest:digest},buf);
    if(seq!==templateSeq)return;
    state.template=buf;state.templateDigest=digest;state.templateLabel=file.name;set('template-name',file.name);$('reset-template').hidden=false;refreshRelease();exportMessage('模板结构已核查，可以导出。');
    window.dispatchEvent(new Event('suv:workspacechange'));
  }catch(err){if(seq===templateSeq)exportMessage('未替换当前模板。'+errText(err),true);}
});
$('reset-template').addEventListener('click',()=>{templateSeq++;state.template=null;state.templateDigest='base';state.templateLabel='赛题四页基础模板';set('template-name',state.templateLabel);$('reset-template').hidden=true;refreshRelease();exportMessage('已恢复基础模板。');window.dispatchEvent(new Event('suv:workspacechange'));});

async function start(){
  window.addEventListener('app:navigate',e=>{if(e.detail.to==='assumptions')requestAnimationFrame(()=>{if(activeSection()==='assumptions'&&state.result)drawFinance(state.result);});});
  initNavigation();
  const online=location.hostname==='foreignstage.github.io';$('offline-link').hidden=!online;$('offline-tip').hidden=online;
  const getCase=()=>state.raw?structuredClone(workingRaw()):null;
  const getContext=()=>({sourceCase:state.sourceCase,availableCards:state.cards,selectedIds:[...state.selected],templateName:state.templateLabel,templateBytes:state.template});
  const onRestoreCase=async(input,ctx,kind='handoff')=>{
      validateCase(input);const selected=new Set(ctx?.selectedIds||input.market_cards.map(c=>c.id));
      const pool=structuredClone(ctx?.availableCards||input.market_cards);validateCase({...input,market_cards:pool});const active=pool.filter(c=>selected.has(c.id));
      if(selected.size!==active.length)throw Error('交接包所选卡与可用资料不一致。');
      const template=ctx?.templateBytes||null,digest=template?await templateHash(template):'base';if(template)await makeDeck({...input,market_cards:active},{...evaluate({...input,market_cards:active},active),exportMode:'draft',templateDigest:digest},template);
      if(ctx?.sourceCase)validateCase(ctx.sourceCase);
      setCase(input,kind==='recovery'?'resumed':'upload',kind==='recovery'?'本机续作':'审阅交接');state.sourceCase=structuredClone(ctx?.sourceCase||input);state.cards=pool;state.selected=selected;state.template=template;state.templateDigest=digest;state.templateLabel=ctx?.templateName||'赛题四页基础模板';set('template-name',state.templateLabel);$('reset-template').hidden=!template;
      renderCards();calculate();notice(kind==='recovery'?'':('已恢复委托、所选资料和模板。'+(pool.some(c=>c.file_sha256&&/\.pdf$/i.test(c.report))?'原始 PDF 不在交接件中，查看原页时请重新选择文件。':'')));fireCase('restore');
  };
  mountVolumeBridge({opener:$('open-volume-bridge'),getCase:()=>state.raw&&state.result?structuredClone(workingRaw()):null,
    getResult:()=>state.result,getPrevious:()=>state.lastVolumeBridge?structuredClone(state.lastVolumeBridge):null,
    onApply:(bridge,analysis)=>{
      if(!state.raw||!state.result||!analysis?.applicable)throw Error('请先完成可用的试算与底稿。');
      if(state.pendingQuestion)throw Error('请先处理研究问题中的待确认条件。');
      const raw=workingRaw(),chosen=structuredClone(bridge),units=analysis.net_units;
      const candidate={...raw,volume_bridge:chosen,assumptions:{...raw.assumptions,active_incremental_units:units}};
      validateCase(candidate);lastComparison=capture(state.result);clearProposal();state.lastQuery='';
      state.raw.assumptions={...candidate.assumptions};state.raw.volume_bridge=chosen;state.lastVolumeBridge=structuredClone(chosen);
      $('units').value=String(units);calculate();checkResearch();acceptedBanner();fireCase('volume-bridge');notice('已采用销量底稿：'+fmt(units)+' 辆三年累计增量。');
    }});
  const handoff=mountHandoff({container:$('review-handoff'),getCase,getResult:()=>state.result,getContext,onRestore:onRestoreCase});
  mountNewBrief({opener:$('new-brief'),
    getSwitchState:()=>{
      if(!state.raw)return {hasCurrent:false,pending:false};
      const raw=workingRaw(),source=state.sourceCase||raw,review=getReviewSnapshot(raw),edits=handoff.captureDrafts(raw);
      const started=state.caseKey==='new'||state.caseKey==='resumed',working=Object.values(fields).some(key=>(raw.assumptions[key]??0)!==(source.assumptions[key]??0))||
        raw.question!==source.question||!!state.template||state.cards.some(c=>c.file_sha256||c.fact_origin==='human')||state.selected.size!==source.market_cards.length||source.market_cards.some(c=>!state.selected.has(c.id));
      const pending=!!(started||working||review.history?.length||review.pendingKeys?.length||edits?.route||state.pendingQuestion||state.proposal);
      return {hasCurrent:true,pending,currentName:raw.case_id,returnLabel:state.pendingQuestion?'先处理待确认问题':'先保留当前底稿',
        message:pending?'创建将切换委托。需保留当前工作，请先下载交接底稿。':'创建后将离开当前示例。示例可随时从“示例与下载”重新打开。'};
    },
    returnToCurrent:()=>state.pendingQuestion?navigateTo('evidence',{focusId:state.pendingQuestion==='empty'?'question':'scenario-preview'}):navigateTo('review'),
    create:(raw,name)=>{
      validateCase(raw);++state.seq;++templateSeq;clearTimeout(questionTimer);state.template=null;state.templateDigest='base';state.templateLabel='赛题四页基础模板';
      set('template-name',state.templateLabel);$('reset-template').hidden=true;setCase(raw,'new',name);lastComparison=null;calculate();navigateTo('decision');
      notice('委托已创建，尚未选用市场资料。');
      const next=element('a','选择自己的市场资料','textbtn');next.href='#add-source';$('notice').append(' ',next);
      fireCase('new-brief');
    }
  });
  let mountRecovery;
  try{({mountRecovery}=await import('./recovery.js'));}catch{
    const el=$('recovery-control');if(el){el.textContent='本机恢复暂不可用';el.title='仍可通过审阅交接页的文件保存工作。';}
    await loadCase('base');return;
  }
  const recovery=mountRecovery({container:$('recovery-control'),getCase,getContext,handoff,onRestoreCase:(input,ctx)=>onRestoreCase(input,ctx,'recovery'),
    getEdits:()=>({
      question:$('question').value,query:$('query').value,scenario:$('scenario-input').value,
      inputs:Object.fromEntries(Object.keys(fields).map(key=>[key,$(key).value])),
      pendingQuestion:state.pendingQuestion||null,
      proposal:state.proposal?{source:state.proposal.source==='briefing'?'meeting':state.proposal.source,text:state.proposal.text}:null
    }),
    onRestoreEdits:(draft,raw)=>{
      clearProposal();state.lastQuery='';state.acceptedQuestion=raw.question;state.questionBeforeEdit=raw.question;state.raw.question=raw.question;
      $('question').value=draft.question??raw.question;$('query').value=draft.query??'';$('scenario-input').value=draft.scenario??'';
      if($('query').value.trim())set('search-results','已恢复上次问题，按 Enter 重新检索。');
      state.pendingQuestion=null;
      const fieldsFromSnapshot=()=>{for(const [id,key] of Object.entries(fields))$(id).value=String(raw.assumptions[key]??0);};
      fieldsFromSnapshot();
      const inputs=draft.inputs||{},candidate={...raw.assumptions};
      for(const [id,key] of Object.entries(fields)){if(typeof inputs[id]==='string')$(id).value=inputs[id];candidate[key]=$(id).valueAsNumber;}
      let valid=true;try{validateCase({...raw,assumptions:candidate});}catch{valid=false;}
      const changed=Object.fromEntries(Object.entries(fields).map(([,key])=>[key,candidate[key]]).filter(([key,v])=>v!==(raw.assumptions[key]??0)));
      const uncertainFields=valid&&Object.keys(changed).length>0;
      if(uncertainFields)fieldsFromSnapshot();
      calculate();const pending=draft.pendingQuestion;
      if(pending==='empty'||!$('question').value.trim()){state.pendingQuestion='empty';acceptedBanner();set('question-confirmation','请填写研究问题。当前仍保留上次已采用的口径。');}
      else if(pending||$('question').value.trim()!==raw.question){
        const text=$('question').value.trim(),parsed=parseScenario(text,workingRaw());
        state.pendingQuestion=text;
        stageProposal(parsed.kind==='none'?{kind:'clarify',changes:{},message:'研究条件尚未采用，请确认或编辑。'}:parsed,text,'research');
      }
      if(!state.pendingQuestion&&draft.proposal&&['meeting','query'].includes(draft.proposal.source)){
        const pp=parseScenario(draft.proposal.text,workingRaw());if(pp.kind!=='none')stageProposal(pp,draft.proposal.text,draft.proposal.source);
      }else if(!state.pendingQuestion&&uncertainFields){
        stageProposal({kind:'proposal',changes:changed,message:'输入与最后采用的试算不一致，已保留原假设。请核对后再采用。'},'从本机恢复的字段','meeting');
      }
      acceptedBanner();refreshRelease();
    }});
  let resumed=false;
  try{resumed=await recovery.boot();}catch{notice('未能自动恢复本机工作，可以载入委托或在审阅页导入交接文件。',true);}
  if(!resumed)await loadCase('base');
  recovery.start();
}
start();
