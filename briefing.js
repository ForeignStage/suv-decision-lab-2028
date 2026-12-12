import {parseScenario} from './scenario.js';
import {assumptionOrigin} from './engine.js';
import {navigateTo} from './navigation.js';
import {reviewBinding} from './release.js';
const $=id=>document.getElementById(id);
const n=(v,d=0)=>v.toLocaleString('zh-CN',{maximumFractionDigits:d});
const wan=v=>(v<0?'−':v>0?'+':'')+n(Math.abs(v)/10000,6)+' 万元';

export function answerAtMeeting(text,r){
  // A question about a cited number must go through the evidence reader.
  if(!r||/[a-z]{1,5}\d{2,}|市场|零售|月报|来源|出处|研报|哪几天|证据|同比|环比|出口|批发|燃油\s*SUV.*销量/i.test(text))return '';
  const g=r.target;
  if(/单[辆车]贡献|每辆(?:要赚|至少)/.test(text)&&/多少|至少|下限|改判|降到/.test(text)){
    const floor=r.gates.minPerYuan;
    return floor==null?'当前增量为零，提高单辆贡献也无法覆盖投入。':'按 '+n(r.units)+' 辆和 '+n(r.cost/10000,6)+' 万元投入试算，单辆贡献至少 '+n(floor,2)+' 元才能回本。'+
       (g.amount&&g.minPerYuan!=null?'达到客户目标则至少需要 '+n(g.minPerYuan,2)+' 元。':'')+'按分向上取整。';
  }
  if(/少卖|下调多少辆|下滑多少|下降多少|安全余量|亏损线|回本线|盈亏平衡|多少辆.*回本|跌到|降到多少辆/.test(text)){
    const gap=r.units-r.threshold;
    const answer=gap>=0?'按当前条件，最多可少卖 '+n(gap)+' 辆，仍能收回投入。':'按当前条件，已低于回本线 '+n(-gap)+' 辆。';
    return answer+'回本需 '+n(r.threshold)+' 辆'+(r.threshold>0?'，降到 '+n(r.threshold-1)+' 辆就会亏损。':'。')+
       (g.amount?'若要满足最低净贡献，还需达到 '+n(g.units)+' 辆。':'');
  }
  if(/报价|预算|最多.*投|投入上限/.test(text)&&/多少|上限|能投|最多|谈到/.test(text)){
    return '按 '+n(r.units)+' 辆和 '+n(r.per,2)+' 元/辆试算，回本投入上限为 '+n(r.gates.maxBudgetYuan/10000,6)+' 万元。'+
      (g.amount?(g.maxBudgetYuan==null?'即使零投入也达不到客户目标。':'若同时满足客户目标，投入上限为 '+n(g.maxBudgetYuan/10000,6)+' 万元。'):'')+
      (g.maxBudgetYuan!=null&&g.maxBudgetYuan<r.cost?'需比当前报价至少下调 '+n((r.cost-g.maxBudgetYuan)/10000,6)+' 万元。':'');
  }
  if(/值得|改判|建议|立项|投吗|投不投|推进|拨款|净贡献|赚多少|亏多少|回本/.test(text)){
    return '按本次 '+n(r.units)+' 辆估计，三年净贡献 '+wan(r.net)+'，建议「'+r.advice+'」。'+r.condition+' '+r.decisionSummary;
  }
  return '';
}
export function mountBriefing({state,workingRaw,stageProposal,clearProposal,runSearch,setExportButtons,restore,correct}){
  const input=$('meeting-input'),reply=$('meeting-response'),undo=$('undo-decision'),offer=$('preview-offer');
  let before=null,previous=null,responseTo=null;
  const hide=()=>{reply.hidden=true;reply.replaceChildren();responseTo=null;};
  function reset(){before=previous=null;input.value='';undo.hidden=true;hide();$('market-check').open=false;}
  function begin(){
    before=state.result?{assumptions:structuredClone(state.raw.assumptions),volume_bridge:structuredClone(state.raw.volume_bridge)}:null;
    hide();input.value='';
  }
  function finish(){
    if(!state.result||state.pendingQuestion||!before){before=null;return;}
    previous={before,after:reviewBinding(workingRaw())};before=null;refresh();
    if(!document.activeElement?.closest('.meeting-switch')){
      $('advice').tabIndex=-1;$('advice').focus({preventScroll:true});
    }
    if($('advice').getBoundingClientRect().top<75)$('advice').scrollIntoView({block:'center',behavior:'instant'});
  }
  function refresh(){
    const r=state.result,locked=state.busy||!r||!!state.pendingQuestion;
    if(previous&&(!r||previous.after!==reviewBinding(workingRaw())))previous=null;
    if(responseTo&&responseTo!==r)hide();
    undo.hidden=!previous;undo.disabled=locked;
    for(const b of document.querySelectorAll('#meeting-ask button,.brief-quick button,#audit-units,#preview-offer'))b.disabled=locked;
    input.disabled=locked;
    if(!r){
      $('market-boundary').textContent='请先在详细试算中检查输入。';$('brief-citations').replaceChildren();
      $('brief-export-label').textContent='输入待修正';offer.hidden=true;return;
    }
    $('brief-export-label').textContent='本次会议稿 · '+n(r.units)+' 辆';
    const cap=r.target.maxBudgetYuan;
    offer.hidden=cap==null||cap>=r.cost;
    if(!offer.hidden)offer.textContent='试算 '+n(cap/10000,6)+' 万元报价 →';
  }
  function showEvidence(r){
    $('market-boundary').textContent=r.marketLimits;
    const box=$('brief-citations');box.replaceChildren();
    for(const card of r.market.slice(0,3)){
      const a=document.createElement('a');
      a.textContent=card.id+' · '+n(card.value,6)+' '+card.unit;
      a.href='#ev-source-'+encodeURIComponent(card.id);
      a.title=card.period+' '+card.metric;
      a.setAttribute('aria-label',a.textContent+'，查看原文，'+card.period+'，'+card.metric);
      box.append(a);
    }
  }
  function say(message,origin=false){
    hide();reply.hidden=false;responseTo=state.result;
    const line=document.createElement('p');line.textContent=message;reply.append(line);
    if(origin){
      const source=document.createElement('small');source.textContent='依据 '+assumptionOrigin(state.raw.assumptions)+' · 三年未折现增量试算';reply.append(source);
    }
    reply.focus({preventScroll:true});
  }
  function handle(text){
    if(!state.result)return correct();
    if(state.busy||state.pendingQuestion)return;
    if(!text)return say('请输入问题，或点下方的示例试算。');
    hide();input.value=text;
    const parsed=parseScenario(text,workingRaw());
    if(parsed.kind!=='none'){
      stageProposal(parsed,text,'briefing');
      const panel=$('scenario-preview');panel.focus({preventScroll:true});
      const box=panel.getBoundingClientRect();
      if(box.bottom>innerHeight||box.top<60)panel.scrollIntoView({block:'center',behavior:'instant'});
      return;
    }
    if(state.proposal?.source==='briefing'){clearProposal();setExportButtons();}
    if(parsed.recognized)return say('这组条件与当前试算相同，三年净贡献仍为 '+wan(state.result.net)+'。',true);
    const line=answerAtMeeting(text,state.result);
    if(line)return say(line,true);
    $('query').value=text;navigateTo('query');runSearch(text,{reveal:true});
  }
  input.addEventListener('input',()=>{
    hide();
    if(state.proposal?.source==='briefing'){clearProposal();setExportButtons();}
  });
  $('meeting-ask').addEventListener('submit',e=>{e.preventDefault();handle(input.value.trim());});
  for(const b of document.querySelectorAll('[data-brief]'))b.addEventListener('click',()=>handle(b.dataset.brief));
  offer.addEventListener('click',()=>{
    if(!offer.hidden&&state.result)handle('一次性投入改为 '+n(state.result.target.maxBudgetYuan,2)+' 元');
  });
  undo.addEventListener('click',()=>{
    if(!previous||previous.after!==reviewBinding(workingRaw())||state.pendingQuestion||state.busy)return;
    const old=previous.before;previous=null;hide();input.value='';restore(old);
    $('advice').tabIndex=-1;$('advice').focus({preventScroll:true});
  });
  $('audit-units').addEventListener('click',()=>{
    navigateTo('assumptions',{focusId:'open-volume-bridge'});$('open-volume-bridge').click();
  });
  return {refresh,showEvidence,reset,begin,finish};
}
