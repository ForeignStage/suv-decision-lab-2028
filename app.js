import { validateCase, evaluate, getOutline } from './engine.js';
import { searchEvidence, importEvidence } from './retrieval.js';
import { mountFinanceChart, renderMarketChart } from './charts.js';
import { mountHandoff, getReviewSnapshot } from './handoff.js';

const makeDeck = async (...args) => (await import('./slides.js')).makeDeck(...args);

// No uploaded material is sent to a server. DOM text nodes are used for all user content.
const $ = id => document.getElementById(id);
const fmt = (n, digits=2) => new Intl.NumberFormat('zh-CN',{maximumFractionDigits:digits}).format(n);
const signed = n => (n > 0 ? '+' : '') + fmt(n, 6);
const element = (tag,text,cls) => { const el=document.createElement(tag); if(text!==undefined) el.textContent=String(text); if(cls) el.className=cls; return el; };
const set = (id,v) => { $(id).textContent=v; };
const state = {raw:null,cards:[],selected:new Set(),supplement:[],result:null,template:null,templateLabel:'赛题四页基础模板',caseKey:'',busy:false,seq:0,querySeq:0,lastQuery:'',error:''};
const fields = {units:'active_incremental_units',cost:'one_time_cost_yuan',per:'contribution_per_unit_yuan'};
const capture = r=>r?{units:r.units,per:r.per,cost:r.cost,net:r.net,advice:r.advice}:null;
let lastComparison=null;
const fireCase=(reason)=>window.dispatchEvent(new CustomEvent('suv:casechange',{detail:{reason,caseId:state.raw?.case_id||'',valid:!!state.result}}));
const drawFinance=mountFinanceChart($('finance-chart'),$('finance-legend'),v=>applyUnits(v));
function applyUnits(v){if(!state.result||!Number.isFinite(v))return;lastComparison=capture(state.result);$('units').value=String(v);calculate();refreshQuery();}
function focusSource(id){const elem=[...$('card-list').children].find(x=>x.dataset.id===id);if(!elem)return;const detail=elem.querySelector('details');detail.open=true;elem.scrollIntoView({block:'center',behavior:'instant'});detail.querySelector('summary').focus({preventScroll:true});}
function renderGateCards(r){
  const box=$('gate-row');box.replaceChildren();const g=r.gates;if(!g)return;
  const values=[['按当前销量，最多可投',fmt(g.maxBudgetYuan/10000,6)+' 万元','保持单辆贡献不变'],['按当前销量，单辆贡献至少',g.minPerYuan==null?'无有限解':fmt(g.minPerYuan,2)+' 元/辆','保持投入不变，按分向上取整'],['每增减 1,000 辆',fmt(g.netPer1000/10000,6)+' 万元','净贡献同向变化，保持单辆贡献不变']];
  for(const [name,value,note] of values){const div=element('div');div.append(element('span',name),element('strong',value),element('small',note));box.append(div);}
}
function renderComparison(r){
  const p=lastComparison;
  if(!p){set('change-summary','当前为本次委托的首次试算。调整销量、投入或单辆贡献后可查看变化。');return;}
  const parts=[];if(p.units!==r.units)parts.push('销量 '+fmt(p.units)+' → '+fmt(r.units)+' 辆');if(p.cost!==r.cost)parts.push('投入 '+fmt(p.cost/10000,6)+' → '+fmt(r.cost/10000,6)+' 万元');if(p.per!==r.per)parts.push('单辆贡献 '+fmt(p.per)+' → '+fmt(r.per)+' 元');
  if(!parts.length){set('change-summary','当前假设与上一试算相同，预算建议保持不变。');return;}
  set('change-summary',parts.join('，')+'。净贡献变化 '+signed((r.net-p.net)/10000)+' 万元。'+(p.advice===r.advice?'建议维持“'+r.advice+'”。':'“'+p.advice+'” → “'+r.advice+'”。'));
}
function evidenceLimits(r){
  if(typeof r?.marketLimits==='string'&&r.marketLimits.trim())return r.marketLimits;
  if(!r?.market?.length)return '当前没有可用于定量判断的市场观测。验证本车型的改款增量，需要同口径的现款基线与可比较的改款表现。';
  const objects=[...new Set(r.market.map(c=>c.object||c.metric).filter(Boolean))].slice(0,3);
  return '已选资料直接覆盖'+(objects.length?'“'+objects.join('”、“')+'”':'卡片注明的统计对象和时期')+'。判断本车型相对维持现款的改款增量，还须核对对照基线、促销影响与车系内替代。';
}
const pdfURLs = [];
function clearPDFPreviews(){
  pdfURLs.splice(0).forEach(url=>URL.revokeObjectURL(url));
  $('pdf-list').replaceChildren();$('local-pdfs').hidden=true;
}
function attachPDFPreview(file){
  const url=URL.createObjectURL(new Blob([file],{type:'application/pdf'}));
  pdfURLs.push(url);const li=element('li');li.append(href(file.name+' ↗',url));
  $('pdf-list').append(li);$('local-pdfs').hidden=false;
}

async function readJSON(path) {
  const res=await fetch(path); if(!res.ok) throw new Error('无法读取 '+path+'（HTTP '+res.status+'）');
  return res.json();
}
function notice(text,error=false) { set('notice',text); $('notice').classList.toggle('error',error); }
function exportMessage(text,error=false) { set('export-status',text); $('export-status').classList.toggle('error',error); }
function errText(e) { return e?.message || String(e); }
function selectedCards() {return state.cards.filter(c=>state.selected.has(c.id));}
function workingRaw() {return {...state.raw, question:$('question').value.trim(),market_cards:selectedCards()};}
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
  Object.assign(state,{raw,sourceCase:structuredClone(input),cards,selected:seen,caseKey:k,result:null,error:'',lastQuery:''});
  state.querySeq++;
  $('query').value=''; set('search-results','检索后会显示匹配的证据及原文位置。');
  $('question').value=raw.question;
  set('launch-phase',Number.isInteger(raw.assumptions.launch_year)?raw.assumptions.launch_year+' 年上市项目':'上市前预算评审');
  for(const [id,key] of Object.entries(fields)) $(id).value=keyNumber(raw.assumptions[key]);
  set('case-id',(k==='upload'?'已导入 · '+name+' · ':'案例编号 · ')+raw.case_id);
  set('horizon',raw.assumptions.sales_horizon?.trim()?'销量口径为'+raw.assumptions.sales_horizon+'。':'销量时期未填写，默认按上市后三年相对维持现款的累计增量计算。');
  $('outline-labels').replaceChildren(...raw.brief_outline.map(t=>element('li',t)));
  caseButtons(k); renderCards(); calculate(); notice(''); fireCase('setCase');
}
async function loadCase(k) {
  const seq=++state.seq;
  try {
    const name=k==='base'?'public.json':'public_downside.json';
    const data=await readJSON('./data/'+name);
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
  state.result=null; state.error=msg; $('deck').disabled=true;$('md').disabled=true;$('json').disabled=true;
  set('input-error',msg);set('advice','待补充有效输入');set('condition','更正下方提示后，页面将重新生成建议。');set('net','—');set('threshold','—');set('margin','—');
  set('scenario-label','当前情景');$('scenario-rows').replaceChildren();$('review-list').replaceChildren();
  drawFinance(null);$('gate-row').replaceChildren();$('market-issues').hidden=true;$('market-chart').replaceChildren(element('p','请先更正输入，再查看本次汇报可引用的市场读数。','explain'));set('decision-summary','当前假设需要更正。');set('market-summary','请在研究区核对证据。');set('market-limits','更正输入后，将按本次选中的资料显示适用范围。');set('change-summary','当前输入尚不能形成一次有效试算。');document.querySelector('.summary').dataset.sign='';exportMessage('当前输入不完整，暂不能导出。',true);fireCase('invalid');
}
function calculate() {
  if(!state.raw)return;
  try {
    const values={};
    for(const [id,key] of Object.entries(fields)) {
      const input=$(id), val=input.valueAsNumber;
      if(input.value.trim()===''||!Number.isFinite(val)||val<0||(id==='units'&&!Number.isSafeInteger(val))||(id==='per'&&val<=0)){
        throw new Error(({units:'累计增量销量须为非负整辆。',cost:'一次性投入须为非负数。',per:'单辆贡献须大于零。'})[id]);
      } values[key]=val;
    }
    state.raw.assumptions={...state.raw.assumptions,...values};
    const active=workingRaw();
    if(!active.question)throw new Error('请填写本次研究问题。');
    validateCase(active);
    const r=evaluate(active,active.market_cards);state.result=r;state.error='';
    set('input-error','');set('advice',r.advice);set('condition',r.condition);
    const match=r.units===r.baseUnits&&r.units===r.downUnits?'两种估计相同':r.units===r.baseUnits?'当前 · 基准销量':r.units===r.downUnits?'当前 · 下行销量':'当前 · 自定义销量';
    set('scenario-label',match);
    metricVal('net',signed(r.net/10000),'万元');metricVal('threshold',fmt(r.threshold),'辆');
    document.querySelector('.summary').dataset.sign=r.net<0?'negative':r.net>0?'positive':'even';
    const gap=r.units-r.threshold;
    set('margin',gap===0?'恰好达到回本线':(gap>0?'高于':'低于')+'回本线 '+fmt(Math.abs(gap))+' 辆');
    drawFinance(r);renderComparison(r);renderGateCards(r);set('meeting-question',active.question);
    set('decision-summary',r.decisionSummary||r.condition);set('market-summary',r.marketFinding||evidenceLimits(r));set('market-limits',evidenceLimits(r));
    renderMarketChart($('market-chart'),r.market,focusSource,evidenceLimits(r));
    const issues=$('market-issues');issues.hidden=!r.marketIssues?.length;issues.replaceChildren();
    if(!issues.hidden){issues.append(element('strong','存在口径冲突，以下证据暂不用于市场图表'));for(const issue of r.marketIssues){const row=element('p',issue.message);for(const id of issue.ids||[]){const btn=element('button','核对 '+id,'textbtn');btn.type='button';btn.addEventListener('click',()=>focusSource(id));row.append(' ',btn);}issues.append(row);}}
    $('scenario-rows').replaceChildren(tableRow('基准估计',r.baseUnits,r.baseNet),tableRow('下行估计',r.downUnits,r.downNet),tableRow('当前试算',r.units,r.net));
    renderActions(r.actions);
    for(const id of ['deck','md','json'])$(id).disabled=state.busy;
    exportMessage(r.market.length?'':'当前没有可引用的定量市场证据。导出汇报会标记缺口。');
    fireCase('evaluate');
  }catch(e){clearResult(errText(e));}
}

function field(dl,name,value) {
  if(!value&&value!==0)return;
  dl.append(element('dt',name));const dd=element('dd');if(value instanceof Node)dd.append(value);else dd.textContent=String(value);dl.append(dd);
}
function citeDetails(c) {
  const d=element('details'),s=element('summary','核对出处');d.append(s);
  const dl=element('dl');field(dl,'报告',c.report);field(dl,'统计指标',c.metric);field(dl,'覆盖时期',c.period);field(dl,'资料定位',c.locator);if(c.verified_locator!==c.locator)field(dl,'原文定位',c.verified_locator);
  field(dl,'核验状态',c.status||'据输入文件，须核对原文');
  field(dl,'来源',safeSource(c.source_url)?href('打开来源网页 ↗',safeSource(c.source_url)):c.source_url||'本地资料');
  field(dl,'使用范围',c.scope);d.append(dl);
  if(c.quote)d.append(element('blockquote',c.quote));else d.append(element('p','此卡未附原文摘录。请打开来源核查后引用。','footnote'));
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
    label.append(cb,element('span',c.id,'source-id'),element('span',c.metric+' · '+cardValue(c)));
    const brief=element('div',c.period);brief.style.cssText='margin:2px 0 0 24px;font-size:12px;color:var(--soft)';
    wrap.append(label,brief,citeDetails(c));list.append(wrap);
  }
  updateCount();
}
function updateCount(){set('selected-count',state.cards.length?'已选 '+state.selected.size+' / '+state.cards.length+' 张证据卡':'当前委托未附市场证据。可导入报告以补充来源。');}
function refreshQuery(){if(state.lastQuery)runSearch(state.lastQuery);}
function financeQuery(q) {return /(回本|盈亏|平衡点|净贡献|预算|立项|改变建议|建议何时|还值得|投不投|改款收益|最多.{0,6}投|单[车辆]贡献)/.test(q)&&!/(M\d\d|覆盖区间|原文位置)/i.test(q);}
async function runSearch(q) {
  q=q.trim();const seq=++state.querySeq,root=$('search-results');root.replaceChildren();state.lastQuery=q;
  if(!q){root.textContent='请输入核对问题或点击一个示例问题。';return;}
  const cards=selectedCards();
  root.textContent='正在检索已选资料…';
  try{
    const matches=await searchEvidence(q,cards);
    if(seq!==state.querySeq)return;
    root.replaceChildren();
    const demand=/(目标|这款|本车|车型|燃油\s*SUV)/i.test(q)&&/(能.{0,4}卖|证明|需求|预测|支持.{0,4}销量|卖多少)/.test(q);
    if(demand){root.append(element('h4','这组观测能支持哪项销量判断'),element('p',state.result?.marketFinding||'目前没有足以定量引用的市场观测。'),element('p',evidenceLimits(state.result)),element('p','本次试算的累计增量销量来自客户假设。复核改款效果时须与维持现款作对照。'));}
    if(!demand&&financeQuery(q)&&state.result){const r=state.result,g=r.gates||{};
      let answer='按当前投入 '+fmt(r.cost)+' 元和每辆 '+fmt(r.per)+' 元贡献，至少需要 '+fmt(r.threshold)+' 辆累计增量销量才能收回投入。当前 '+fmt(r.units)+' 辆对应净贡献 '+signed(r.net/10000)+' 万元。';
      if(/(最多|上限|最高|能投|可投|投入能到)/.test(q)&&!/贡献.{0,8}(最低|降到)/.test(q))answer='保持当前销量 '+fmt(r.units)+' 辆和单辆贡献 '+fmt(r.per)+' 元不变，一次性投入上限为 '+fmt(g.maxBudgetYuan/10000,6)+' 万元。等于该值刚好回本，超过便亏损。';
      else if(/单[辆车]贡献/.test(q)&&/降到|低于|至少|下限|最低|多少|改判/.test(q))answer=g.minPerYuan==null?'在当前销量为零、投入大于零的情况下，没有有限的单辆贡献能够回本。':g.minPerYuan===0?'当前投入为零，按试算公式，覆盖本次投入所需的最低单辆贡献为零。试算工具只接受正的单辆贡献。':'保持销量 '+fmt(r.units)+' 辆和投入 '+fmt(r.cost/10000,6)+' 万元不变，按分计价，单辆增量贡献至少需要 '+fmt(g.minPerYuan)+' 元/辆。再低一分便不能覆盖投入。';
      root.append(element('h4','按客户试算回答'),element('p',answer),
        element('p','依据为 '+(state.raw.assumptions.evidence_id||'A01')+' 客户模拟试算。'+r.condition,'footnote'));}
    const hits=(matches||[]).filter(x=>x.card&&Number(x.score)>0).slice(0,3);
    if(!hits.length){if(!root.children.length)root.append(element('p','在已选资料中未检索到对应证据。可更换关键词、勾选相关资料或导入含原文的报告。'));return;}
    root.append(element('h4','相关证据'));
    const disputed=new Set((state.result?.marketIssues||[]).flatMap(i=>i.ids||[]));
    for(const {card:c} of hits){const div=element('div',undefined,'hit');
      div.append(element('strong',c.id+' · '+c.metric+' '+cardValue(c)),
        element('p',c.period+' ｜ '+c.report),element('p','定位：'+(c.verified_locator||c.locator)),citeDetails(c));root.append(div);}
    if(hits.some(x=>disputed.has(x.card.id))){root.append(element('p','命中证据中含同口径矛盾读数。请在资料范围核对各原文并明确取舍，再将其用于汇报。','scope-note'));return;}
    const apply=element('button','仅将上述匹配卡用于汇报','btn secondary');apply.type='button';
    apply.addEventListener('click',()=>{state.selected=new Set(hits.map(x=>x.card.id));renderCards();calculate();root.append(element('p','已更新本次汇报的资料范围。','footnote'));apply.disabled=true;});
    root.append(apply);
  }catch(e){if(seq===state.querySeq)root.textContent='检索失败。'+errText(e);}
}
function saveBlob(blob,name) {
  const url=URL.createObjectURL(blob),a=element('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function deliver(kind) {
  if(!state.result||state.busy)return;
  const snapshot=structuredClone(workingRaw()),res=structuredClone(state.result),template=state.template;
  res.review=getReviewSnapshot(snapshot);
  const id=String(snapshot.case_id||'决策汇报').replace(/[\\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,75);
  const name=id+'_'+res.units+'辆';state.busy=true;for(const k of ['deck','md','json'])$(k).disabled=true;
  try{
    if(kind==='deck'){exportMessage('正在生成四页可编辑 PPTX…');const blob=await makeDeck(snapshot,res,template);saveBlob(blob,name+'_决策汇报.pptx');}
    if(kind==='md')saveBlob(new Blob([getOutline(snapshot,res)],{type:'text/markdown;charset=utf-8'}),name+'_汇报提纲.md');
    if(kind==='json')saveBlob(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}),name+'_当前输入.json');
    exportMessage('已生成文件，浏览器将开始下载。');
  }catch(e){exportMessage('导出失败。'+errText(e),true);}
  finally{state.busy=false;for(const k of ['deck','md','json'])$(k).disabled=!state.result;}
}
for(const k of ['base','down'])$(k).addEventListener('click',()=>loadCase(k));
for(const [trigger,file] of [['import-json','case-file'],['add-source','source-file'],['choose-template','template-file']]) $(trigger).addEventListener('click',()=>$(file).click());
for(const k of ['deck','md','json'])$(k).addEventListener('click',()=>deliver(k));
for(const id of Object.keys(fields)) $(id).addEventListener('input',()=>{calculate();refreshQuery();});
for(const id of Object.keys(fields)) $(id).addEventListener('focus',()=>{lastComparison=capture(state.result);});
let lastKeystroke=0;
for(const id of Object.keys(fields)) $(id).addEventListener('beforeinput',e=>{const now=performance.now();if(state.result&&(now-lastKeystroke>650||String(e.data||'').length>1))lastComparison=capture(state.result);lastKeystroke=now;});
$('try-threshold').addEventListener('click',()=>{if(state.result)applyUnits(state.result.threshold);});
let questionTimer;
$('question').addEventListener('input',()=>{calculate();clearTimeout(questionTimer);questionTimer=setTimeout(()=>{if($('question').value.trim())runSearch($('question').value);},400);});
$('formula-btn').addEventListener('click',()=>{const detail=$('formula-detail');detail.hidden=!detail.hidden;$('formula-btn').setAttribute('aria-expanded',String(!detail.hidden));set('formula-btn',detail.hidden?'查看公式':'收起公式');});
$('ask').addEventListener('submit',e=>{e.preventDefault();runSearch($('query').value);});
for(const btn of document.querySelectorAll('[data-query]'))btn.addEventListener('click',()=>{$('query').value=btn.dataset.query;runSearch(btn.dataset.query);});
$('use-question').addEventListener('click',()=>{$('query').value=$('question').value;runSearch($('question').value);});
$('case-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  const seq=++state.seq;
  try{
    if(file.size>12*1024*1024)throw new Error('请使用不超过 12 MB 的案例 JSON。');
    const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
    if(seq===state.seq){setCase(data,'upload',file.name);notice('已使用导入的 JSON 重新生成试算。');}
  }catch(err){if(seq===state.seq){const keep=state.raw?(state.result?'原委托「'+state.raw.case_id+'」和当前试算仍然有效，可继续操作。':'原委托「'+state.raw.case_id+'」及当前输入保持不变。'):'当前尚未载入有效委托。';notice('导入失败。'+keep+' '+errText(err),true);}}
});
$('source-file').addEventListener('change',async e=>{
  const files=[...e.target.files];e.target.value='';if(!files.length||!state.raw)return;
  const original=state.raw,seq=state.seq;set('selected-count','正在读取本地报告…');
  const failures=[];let count=0;
  for(const f of files){
    try{
      if(/\.pdf$/i.test(f.name))attachPDFPreview(f);
      const found=await importEvidence(f);
      if(state.raw!==original||state.seq!==seq)return;
      if(!found?.length)throw new Error('未识别到可引用数字。扫描版 PDF 可提供带原句与数字的 TXT。');
      for(const card of found){
        const base=String(card.id||'LOCAL'),used=new Set(state.cards.map(c=>c.id));
        let id=base,n=2;while(used.has(id))id=base+'-'+(n++);
        state.cards.push({...card,id});count++;
      }
    }catch(err){failures.push(f.name+'：'+errText(err));}
  }
  renderCards();calculate();const msg=(count?'新增 '+count+' 张待核对证据卡。请核对出处，并勾选要用于汇报的卡片。':'')+failures.join('；');
  set('source-status',msg);$('source-status').classList.toggle('field-error',failures.length>0);notice(msg,failures.length>0);
});
let templateSeq=0;
$('template-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  const seq=++templateSeq;
  try{
    if(!/\.pptx$/i.test(file.name)||file.size>16*1024*1024)throw new Error('请使用不超过 16 MB 的兼容四页 .pptx。');
    if(!state.result)throw new Error('请先补充有效输入和证据卡。');
    exportMessage('正在核查模板结构…');const buf=await file.arrayBuffer();await makeDeck(workingRaw(),state.result,buf);
    if(seq!==templateSeq)return;
    state.template=buf;state.templateLabel=file.name;set('template-name',file.name);$('reset-template').hidden=false;exportMessage('模板结构已核查，可以导出。');
  }catch(err){if(seq===templateSeq)exportMessage('未替换当前模板。'+errText(err),true);}
});
$('reset-template').addEventListener('click',()=>{templateSeq++;state.template=null;state.templateLabel='赛题四页基础模板';set('template-name',state.templateLabel);$('reset-template').hidden=true;exportMessage('已恢复基础模板。');});

async function start(){
  const nav=[...document.querySelectorAll('.headrow nav a')],sections=nav.map(a=>document.querySelector(a.hash));
  function markNav(){const current=[...sections].reverse().find(s=>s.getBoundingClientRect().top<=125)||sections[0];for(const a of nav){if(a.hash==='#'+current.id)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');}}
  let queued=false;window.addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;markNav();});}},{passive:true});markNav();
  const online=location.hostname==='foreignstage.github.io';$('offline-link').hidden=!online;$('offline-tip').hidden=online;
  try{const src=await readJSON('./data/sources.json');state.supplement=Array.isArray(src)?src:[];}catch{/* Base cases carry complete source fields independently. */}
  mountHandoff({container:$('review-handoff'),getCase:()=>state.raw?structuredClone(workingRaw()):null,getResult:()=>state.result,
    getContext:()=>({sourceCase:state.sourceCase,availableCards:state.cards,selectedIds:[...state.selected],templateName:state.templateLabel,templateBytes:state.template}),
    onRestore:async (input,ctx)=>{
      validateCase(input);const selected=new Set(ctx?.selectedIds||input.market_cards.map(c=>c.id));
      const pool=structuredClone(ctx?.availableCards||input.market_cards);validateCase({...input,market_cards:pool});const active=pool.filter(c=>selected.has(c.id));
      if(selected.size!==active.length)throw Error('交接包所选卡与可用资料不一致。');
      const template=ctx?.templateBytes||null;if(template)await makeDeck({...input,market_cards:active},evaluate({...input,market_cards:active},active),template);
      if(ctx?.sourceCase)validateCase(ctx.sourceCase);
      setCase(input,'upload','审阅交接');state.sourceCase=structuredClone(ctx?.sourceCase||input);state.cards=pool;state.selected=selected;state.template=template;state.templateLabel=ctx?.templateName||'赛题四页基础模板';set('template-name',state.templateLabel);$('reset-template').hidden=!template;
      renderCards();calculate();notice('已恢复委托、所选资料和模板。');fireCase('restore');
    }});
  await loadCase('base');
}
start();
