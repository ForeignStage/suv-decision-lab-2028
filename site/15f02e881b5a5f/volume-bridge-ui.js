/* All pasted values, files and calculations stay in the current browser. */
import {evaluate} from './engine.js';
import {analyzeVolumeBridge,exampleVolumeBridge,formatVolumeTable,parseVolumeTable} from './volume-bridge.js';

const fmt=(n,d=2)=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:d}).format(n);
const signed=(n,d=2)=>(n>0?'+':'')+fmt(n,d);
const typeName={forecast:'预测',observed:'实绩',simulation:'模拟',mixed:'混合'};
const el=(tag,text,props={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);for(const[k,v] of Object.entries(props))n.setAttribute(k,String(v));return n;};
const b=(id,label,cls='textbtn')=>el('button',label,{id,type:'button',class:cls});
const cloned=x=>x==null?x:structuredClone(x);
const mounted=new WeakMap();
const caseKey=raw=>JSON.stringify([raw?.case_id,raw?.question,raw?.assumptions,raw?.market_cards]);
function saveCSV(source,name){
  const content=formatVolumeTable(source,{delimiter:',',bom:true});
  const blob=new Blob([content],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=el('a',null,{href:url,download:name});
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function makeCheck(id,title,detail){
  const label=el('label',null,{class:'vb-check'}),cb=el('input',null,{id,type:'checkbox'}),copy=el('span');
  copy.append(el('strong',title),el('small',detail));label.append(cb,copy);return {label,cb};
}
function showRows(table,analysis){
  const byYear=analysis?.by_year||[],rows=analysis?.row_results||[];
  table.replaceChildren();if(!byYear.length)return;
  const cap=el('caption','逐年销量与依据（销量单位为辆）'),head=el('thead'),hr=el('tr');
  for(const name of ['上市后','维持现款','实施改款','净分流','净增量'])hr.append(el('th',name,{scope:'col'}));
  head.append(hr);table.append(cap,head);
  for(const yr of byYear){
    const group=el('tbody'),row=el('tr');row.append(el('th','第 '+yr.year+' 年',{scope:'row'}));
    for(const key of ['carryover_units','refresh_units','diversion_units','net_units']){
      const n=yr[key];row.append(el('td',Number.isSafeInteger(n)?(key==='net_units'?signed(n,0):fmt(n,0)):'—',{class:key==='net_units'?'vb-net':''}));
    }
    group.append(row);const rr=rows.filter(r=>r.year===yr.year),sourceRow=el('tr');
    const cell=el('td',null,{colspan:5,class:'vb-evidence-cell'}),details=el('details',null,{class:'vb-row-evidence'});
    const titles=[...new Set(rr.map(r=>typeName[r.basis]||r.basis).filter(Boolean))].join('、');
    details.append(el('summary','查看第 '+yr.year+' 年的 '+rr.length+' 组依据'+(titles?' · '+titles:'')));
    for(const r of rr){const line=el('p');line.append(el('strong',(r.group||'统计组')+' · '+(typeName[r.basis]||r.basis||'性质未填')),el('span',r.source||'缺少来源。请补充能回查该数的账表、调查或原文位置。'));
      if(rr.length>1)line.append(el('small','现款 '+fmt(r.carryover_units,0)+' / 改款 '+fmt(r.refresh_units,0)+' / 净分流 '+fmt(r.diversion_units,0)+' / 净增量 '+signed(r.net_units,0)+' 辆'));
      details.append(line);}
    cell.append(details);sourceRow.append(cell);group.append(sourceRow);table.append(group);
  }
}
const why=e=>e instanceof Error?e.message:String(e);

/** onApply(canonical, analysis) is the sole commit point. getPrevious returns a detached prior bridge, if any. */
export function mountVolumeBridge({opener,getCase,onApply,getPrevious=()=>null}={}){
  if(!opener||typeof getCase!=='function'||typeof onApply!=='function')throw Error('缺少销量底稿的委托或采用接口。');
  if(mounted.has(opener))return mounted.get(opener);
  const dlg=el('dialog',null,{id:'volume-bridge-dialog','aria-labelledby':'vb-title','aria-describedby':'vb-intro'}),layout=el('div',null,{class:'vb-layout'});
  const head=el('header',null,{class:'vb-head'}),heading=el('h2','三年增量销量底稿',{id:'vb-title',tabindex:-1}),intro=el('p','比较同一统计范围内的两种销量，再扣除从同系其他车型转来的净销量。',{id:'vb-intro'});
  head.append(heading,intro);
  const body=el('div',null,{class:'vb-body',id:'vb-body'}),origin=el('p',null,{id:'vb-origin',class:'vb-origin'});
  const inputLabel=el('label','粘贴含表头的销量表',{for:'vb-table-input',class:'vb-label'});
  const input=el('textarea',null,{id:'vb-table-input',rows:5,wrap:'off',spellcheck:'false','aria-describedby':'vb-format-hint',placeholder:'可直接粘贴从电子表格复制的表头和数据行。'});
  const hint=el('p','CSV / TSV，每组每年一行，销量按整辆填写。来源会进入汇报备注及交接底稿，仅填可披露的定位。',{id:'vb-format-hint',class:'vb-hint'});
  const tools=el('div',null,{class:'vb-tools'}),load=b('vb-import','导入本机 CSV / TSV','btn secondary'),file=el('input',null,{id:'vb-file',type:'file',accept:'.csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain',hidden:''});
  const sample=b('vb-example','填入模拟示例'),downloadSample=b('vb-download-example','下载示例 CSV'),downloadWork=b('vb-download-work','下载当前底稿');
  const shape=el('details',null,{class:'vb-shape'}),shapeTitle=el('summary','查看表头与填写口径');
  shape.append(shapeTitle,el('p','上市后年度、统计组、改款销量（辆）、维持现款销量（辆）、同系净分流（辆）、依据性质、来源与口径。'),
    el('p','第 1、2、3 年须采用同一组别范围。来源可填写账表位置、调研记录或报告章节；请区分实绩、预测和比赛模拟。'),
    el('p','取消或刷新不会保存未采用的编辑。格式可读取时，可以先下载当前底稿。'));
  tools.append(load,file,sample,downloadSample,downloadWork);
  const checks=el('fieldset',null,{class:'vb-checks'});checks.append(el('legend','核实可相加的口径'));
  const disjoint=makeCheck('vb-groups-disjoint','这些统计组互不重叠','同一客户或订单不会同时出现在多个地区、渠道组内。');
  const net=makeCheck('vb-diversion-net','已按净额扣除同系车型分流','分流只扣一次；维持现款的基线和改款估计采用相同范围。');
  checks.append(disjoint.label,net.label,el('p','各组沿用本次单辆贡献。若口径不同，请先统一或分案测算。',{class:'vb-common-basis'}));
  const issues=el('div',null,{id:'vb-issues',class:'vb-issues','aria-live':'polite'});
  const tableWrap=el('div',null,{class:'vb-scroll-table',role:'region','aria-label':'三年销量和逐年依据',tabindex:0}),table=el('table',null,{id:'vb-year-table'});tableWrap.append(table);
  const outcome=el('div',null,{id:'vb-outcome',class:'vb-outcome','aria-live':'polite'});
  const message=el('p',null,{id:'vb-message',class:'vb-message',role:'status'});
  body.append(origin,inputLabel,hint,input,tools,shape,checks,issues,tableWrap,outcome,message);
  const footer=el('footer',null,{class:'vb-foot'}),cancel=b('vb-cancel','取消','btn secondary'),apply=b('vb-apply','采用底稿合计','btn primary'),summary=el('span','采用前不会修改当前销量。',{id:'vb-ready-summary'});
  footer.append(summary,cancel,apply);layout.append(head,body,footer);dlg.append(layout);document.body.append(dlg);
  let seenCase='',trial=null,version=0,fileSeq=0,busy=false,returnFocus=true,renderTimer=null;
  const setMessage=(text,error=false)=>{message.textContent=text;message.classList.toggle('vb-error',error);};
  const read=()=>parseVolumeTable(input.value,{groups_disjoint:disjoint.cb.checked,diversion_net:net.cb.checked});
  function resetChecks(){disjoint.cb.checked=false;net.cb.checked=false;}
  function clearView(){
    clearTimeout(renderTimer);trial=null;apply.disabled=true;downloadWork.disabled=true;issues.replaceChildren();table.replaceChildren();tableWrap.hidden=true;outcome.replaceChildren();summary.textContent='取消不会改动销量，未采用的编辑不会自动保存。';setMessage('');
  }
  function preview(){
    clearView();const text=input.value.trim();
    if(!text){outcome.append(el('p','尚未载入底稿。可以粘贴自己的表格，或主动选择模拟示例了解格式。'));return;}
    let canonical,analysis;
    try{canonical=read();analysis=analyzeVolumeBridge(canonical);}catch(e){issues.append(el('strong','暂不能读取这张底稿'),el('p',why(e)));return;}
    downloadWork.disabled=false;
    if(analysis.issues?.length){issues.append(el('strong',analysis.applicable?'底稿核验提示':'还需处理以下事项'));const list=el('ul');
      for(const item of analysis.issues){list.append(el('li',item.message||String(item)));}issues.append(list);}
    showRows(table,analysis);tableWrap.hidden=!analysis.by_year?.length;
    const n=analysis.net_units;
    if(Number.isSafeInteger(n)){
      outcome.append(el('strong','底稿合计 '+signed(n,0)+' 辆'),el('p','净增量 = 实施改款销量 − 维持现款销量 − 同系净分流。'));
      if(n<0){outcome.append(el('p','这份底稿显示净销量减少，按此材料没有可覆盖投入的正增量。请保留原数，下载底稿带回复议。当前试算没有改变。',{class:'vb-caution'}));return;}
    }
    if(!analysis.applicable){outcome.append(el('p','尚未满足采用条件，当前委托不变。'));return;}
    try{
      const raw=cloned(getCase());if(!raw?.assumptions)throw Error('请先载入可试算的委托。');
      const snapshot=caseKey(raw),from=raw.assumptions.active_incremental_units;
      raw.volume_bridge=cloned(analysis.canonical);raw.assumptions.active_incremental_units=n;
      const result=evaluate(raw,raw.market_cards);
      outcome.append(el('h3','采用后的试算预览'),el('p','本次累计增量由 '+fmt(from,0)+' 辆变为 '+fmt(n,0)+' 辆；三年净贡献 '+signed(result.net/10000,6)+' 万元。'),
        el('p','预算建议：'+result.advice+'。回本需 '+fmt(result.threshold,0)+' 辆'+(result.target.amount>0?'，达到客户净贡献门槛需 '+fmt(result.target.units,0)+' 辆':'')+'。'));
      summary.textContent='仅预览 · '+fmt(n,0)+' 辆 / 净贡献 '+signed(result.net/10000,6)+' 万元 · '+result.advice;
      trial={canonical:cloned(analysis.canonical),analysis,snapshot,version};apply.disabled=busy;
    }catch(e){issues.append(el('p','暂不能生成该委托的预算预览。'+why(e)));apply.disabled=true;}
  }
  function inputChanged(){
    ++version;++fileSeq;resetChecks();clearView();origin.textContent='当前为待核的输入，未写入委托。';renderTimer=setTimeout(preview,160);
  }
  function close(refocus=true){
    if(!dlg.open||busy)return;returnFocus=refocus;clearTimeout(renderTimer);++fileSeq;dlg.close();input.value='';trial=null;resetChecks();
  }
  function open(){
    const raw=getCase();if(!raw?.assumptions)return;seenCase=raw.case_id||'';busy=false;returnFocus=true;clearView();resetChecks();
    const attached=raw.volume_bridge,previous=attached?null:getPrevious?.(),initial=attached||previous;
    input.value='';origin.textContent='空白底稿。当前委托仍采用 '+fmt(raw.assumptions.active_incremental_units,0)+' 辆。';
    if(initial){
      try{input.value=formatVolumeTable(initial,{delimiter:'\t',bom:false});
        if(attached){disjoint.cb.checked=!!attached.groups_disjoint;net.cb.checked=!!attached.diversion_net;origin.textContent='已采用这份底稿。修改后需重新核实，并再次明确采用。';}
        else origin.textContent='上次的底稿已与当前销量脱离。保留原始行供复核；只有重新确认并采用才会生效。';
      }catch{origin.textContent='上一份底稿当前无法读取。原委托未变，可重新选择本地文件。';}
    }
    ++version;preview();dlg.showModal();body.scrollTop=0;heading.focus({preventScroll:true});
  }
  input.addEventListener('input',inputChanged);
  for(const check of [disjoint.cb,net.cb])check.addEventListener('change',()=>{++version;preview();});
  load.addEventListener('click',()=>file.click());file.addEventListener('change',async()=>{
    const f=file.files?.[0];file.value='';if(!f)return;
    const seq=++fileSeq;clearView();setMessage('正在读取本机文件…');
    try{const buf=await f.arrayBuffer(),text=new TextDecoder('utf-8',{fatal:true}).decode(buf).replace(/^\uFEFF/,'');
      if(seq!==fileSeq||!dlg.open)return;input.value=text;++version;resetChecks();origin.textContent='已载入本机文件 '+f.name+'。尚未采用。';preview();
    }catch(e){if(seq===fileSeq&&dlg.open){preview();setMessage('文件未载入，请确认文件使用 UTF-8 编码。原输入保持不变。',true);}}
  });
  sample.addEventListener('click',()=>{++fileSeq;++version;resetChecks();input.value=formatVolumeTable(exampleVolumeBridge(),{delimiter:'\t',bom:false});origin.textContent='比赛模拟示例 · 仅用于演示格式，尚未采用为客户假设。';preview();});
  downloadSample.addEventListener('click',()=>{try{saveCSV(exampleVolumeBridge(),'三年销量底稿_模拟示例.csv');setMessage('已生成模拟示例 CSV，当前输入未改变。');}catch(e){setMessage(why(e),true);}});
  downloadWork.addEventListener('click',()=>{try{saveCSV(read(),'三年销量底稿_当前输入.csv');setMessage('已生成当前底稿 CSV。确认项不会随 CSV 自动采用。');}catch(e){setMessage('无法导出当前底稿。'+why(e),true);}});
  cancel.addEventListener('click',()=>close());dlg.addEventListener('cancel',e=>{e.preventDefault();close();});
  dlg.addEventListener('close',()=>{if(returnFocus&&opener.isConnected&&opener.getClientRects().length)opener.focus({preventScroll:true});});
  apply.addEventListener('click',async()=>{
    const selected=trial;if(busy||!selected||selected.version!==version)return;
    if(caseKey(getCase())!==selected.snapshot){preview();setMessage('委托或用于试算的假设已变化。请核对以上预览，再决定是否采用。',true);return;}
    busy=true;apply.disabled=true;cancel.disabled=true;dlg.setAttribute('aria-busy','true');const locked=[input,file,load,sample,disjoint.cb,net.cb];for(const item of locked)item.disabled=true;
    try{await onApply(cloned(selected.canonical),cloned(selected.analysis));busy=false;close();}
    catch(e){busy=false;preview();setMessage('未能采用底稿。'+why(e),true);}
    finally{busy=false;cancel.disabled=false;for(const item of locked)item.disabled=false;dlg.removeAttribute('aria-busy');if(dlg.open)apply.disabled=!trial;}
  });
  window.addEventListener('app:navigate',e=>{if(e.detail?.to!=='assumptions')close(false);});
  function refreshAvailability(){const current=getCase();opener.disabled=!current?.assumptions;if(dlg.open&&!busy&&(current?.case_id||'')!==seenCase)close(false);}
  window.addEventListener('suv:casechange',refreshAvailability);
  opener.setAttribute('aria-controls',dlg.id);opener.addEventListener('click',open);refreshAvailability();
  const api={open,close};mounted.set(opener,api);return api;
}
