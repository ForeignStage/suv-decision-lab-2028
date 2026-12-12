import {buildRaccoonTask,checkRaccoonReply,makeRaccoonPrompt,REPLY_LIMIT} from './raccoon.js';

const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
const grouped=n=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:8}).format(n);
const show=v=>v===null||v===undefined?'缺失':typeof v==='number'?grouped(v):typeof v==='string'?v:'字段格式有误';

function save(name,content,type) {
  const href=URL.createObjectURL(new Blob([content],{type}));
  const link=el('a');link.href=href;link.download=name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
}
function list(items) {
  const ul=el('ul');
  for(const text of items)ul.append(el('li',text));
  return ul;
}
function expandable(title,child) {
  const details=el('details');details.append(el('summary',title),child);return details;
}

// Byte-for-byte copy of samples/小浣熊配套/06_商汤官方实测/02_官方答复.json.
// Only the original public commission can be compared against this archive.
const archivedTask='62ad4f908244fe785c43fe77751dd6c5bcc22a500f82fc50a691e68377c84932';
const archivedDigest='100c7e96754ed16e44a6833e00deb2f3dc594c532494f14ce0b88363d15e62d0';

function renderChecks(out,result,openSource) {
  const diff=result.rows.filter(r=>!r.equal);
  const summary=el('h3',diff.length?'发现差异':'数值与来源均匹配');
  summary.className='raccoon-summary';out.append(summary);
  out.append(el('p','任务 '+result.task_id.slice(0,12)+' · '+(result.rows.length-diff.length)+' 项匹配，'+diff.length+' 项差异。'));
  if(diff.length)out.append(list(diff.slice(0,20).map(r=>r.group+' · '+r.label+'：工作台 '+show(r.expected)+'；回传 '+show(r.received))));
  const finance=result.rows.filter(r=>r.group==='财务');
  out.append(expandable('财务逐项对照',list(finance.map(r=>r.label+'：工作台 '+show(r.expected)+' / 回传 '+show(r.received)))));
  if(result.evidence.length){
    const sources=el('ul');
    for(const c of result.evidence){
      const li=el('li',c.id+'　'+c.metric+' '+show(c.value)+c.unit+'，'+c.period+'。');
      const b=el('button','查看 '+c.id+' 原文');b.type='button';b.className='textbtn';
      b.addEventListener('click',()=>openSource(c.id,b));
      li.append(b);sources.append(li);
    }
    out.append(expandable('市场读数与原文',sources));
  }
  if(!diff.length&&result.review_points.length){
    // Summarise only the checked, fixed public answer. Custom replies and the
    // downloadable original are kept verbatim for the consultant.
    const archiveSummary=result.raw_sha256===archivedDigest;
    const actions=[
      '销售核对未来三年有效订单，先验证 30,000 辆回本线，再复核 36,000 辆基准估计。',
      '对照 2023 年和 2025 年 12 月的零售变化，核实目标地区的订单转化率。',
      '用 10 月月报核对 1–18 日的 78.9 万辆，再按价位和动力拆分 SUV 零售量。'
    ];
    out.append(el('h4',archiveSummary?'顾问核实清单（据回传整理）':'回传提出的核实问题'),
      list(result.review_points.map((q,i)=>(archiveSummary?actions[i]:q.text)+'（'+q.source_ids.join('、')+'）')));
  }
}

// The demo has separate controls, results and downloads. It never writes to the live reply editor.
function mountReplay(panel,current,openSource) {
  const demo=el('section'),heading=el('h3','公开基准 · 离线复核'),note=el('p');
  const controls=el('div'),status=el('p'),output=el('div');
  const replay=el('button','回放小浣熊答复'),fault=el('button','试查两处错误');
  demo.className='raccoon-demo';heading.id='raccoon-demo-title';
  demo.setAttribute('aria-labelledby',heading.id);
  note.className='raccoon-help';controls.className='raccoon-actions';
  replay.id='raccoon-replay';fault.id='raccoon-fault';
  replay.disabled=fault.disabled=true;
  replay.type=fault.type='button';replay.className='btn primary';fault.className='btn secondary';
  status.id='raccoon-demo-status';status.setAttribute('role','status');
  output.id='raccoon-demo-output';controls.append(replay,fault);demo.append(heading,note,controls,status,output);
  panel.querySelector('.raccoon-lead').after(demo);
  let activeId='',generation=0;
  function sync(task){
    if(activeId===task?.task_id)return;
    activeId=task?.task_id;++generation;
    output.replaceChildren();status.textContent='';
    replay.disabled=fault.disabled=activeId!==archivedTask;
    note.textContent=!task?'请先确认委托和试算条件。':activeId===archivedTask?
      '回放 2026 年 12 月 11 日的小浣熊答复，或试查两处模拟错误。':
      '委托已更新。请下载本次任务，用对应的小浣熊答复复核。';
  }
  async function run(simulated){
    const task=current();
    if(task?.task_id!==archivedTask)return;
    const ticket=++generation;
    output.replaceChildren();status.textContent='正在核对包内样例…';status.dataset.error='false';
    try{
      const response=await fetch(new URL('./data/raccoon-20261211.json',import.meta.url),{mode:'same-origin',redirect:'error'});
      if(!response.ok)throw Error('样例文件不可用');
      let raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await response.arrayBuffer());
      if(ticket!==generation)return;
      let result=checkRaccoonReply(task,raw);
      if(result.raw_sha256!==archivedDigest)throw Error('文件与历史记录不符');
      if(simulated){
        const test=JSON.parse(raw);
        test.scenarios.downside.net_yuan*=-1;
        test.evidence.find(c=>c.id==='M03').period='2026-10，整月';
        test.review_points=[];
        raw=JSON.stringify(test,null,2);
        result=checkRaccoonReply(task,raw);
      }
      const label=simulated?'本地模拟错例':'小浣熊历史答复回放';
      const record={...result,provenance:label,checked_at:new Date().toISOString(),input_method:'离线样例',
        archived_reply_sha256:archivedDigest,raw_reply:raw};
      status.textContent=simulated?'模拟错例 · 核对下行金额符号与 M03 统计期。':
        '小浣熊历史答复 · 2026 年 12 月 11 日';
      status.dataset.error=String(result.status!=='matched');
      renderChecks(output,result,openSource);
      if(result.status==='matched'){
        const s=JSON.parse(raw),m=s.evidence.find(c=>c.id==='M03'),facts=el('dl');
        const amount=n=>(n<0?'−':'+')+grouped(Math.abs(n)/10000)+' 万元';
        const period=m.period.replace(/^(\d{4})-(\d\d)-0?(\d+) 至 \1-\2-0?(\d+)，部分月$/,'$1 年 $2 月 $3–$4 日');
        facts.className='raccoon-facts';
        for(const [title,value] of [
          ['回本销量',grouped(s.break_even_units)+' 辆'],
          ['三年净贡献 · 基准 → 下行',amount(s.scenarios.base.net_yuan)+' → '+amount(s.scenarios.downside.net_yuan)],
          ['M03 · '+m.metric+'（部分月）',show(m.value)+' '+m.unit+' · '+period]
        ]){
          const item=el('div');item.append(el('dt',title),el('dd',value));facts.append(item);
        }
        output.querySelector('p').after(facts);
      }
      const download=el('button','下载'+label+'记录');
      download.type='button';download.id='raccoon-demo-record';download.className='textbtn';
      download.addEventListener('click',()=>{
        if(ticket===generation&&current()?.task_id===task.task_id)save(label+'.json',JSON.stringify(record,null,2),'application/json;charset=utf-8');
      });
      output.append(download);
    }catch{
      if(ticket!==generation)return;
      output.replaceChildren();status.dataset.error='true';
      status.textContent='包内历史答复无法读取或不符合原始记录，请检查文件。下方仍可手动核对。';
    }
  }
  replay.addEventListener('click',()=>run(false));fault.addEventListener('click',()=>run(true));
  return sync;
}

export function mountRaccoonPanel(getCase,openSource) {
  const $=id=>document.getElementById('raccoon-'+id), panel=$('panel'),input=$('text');
  let task=null,checked=null,original='',sourceName='',importVersion=0,draft=null;
  const syncReplay=mountReplay(panel,()=>{refresh(true);return task;},openSource);
  function feedback(text,error=false){
    $('status').textContent=text;$('status').dataset.error=String(error);
  }
  function clearResult(){
    checked=null;$('output').replaceChildren();$('downloads').hidden=true;
    $('record').disabled=true;$('original').disabled=true;
  }
  function refresh(force=false) {
    if(!force&&!panel.open&&!task)return;
    const active=getCase();
    const next=active?buildRaccoonTask(active):null;
    if(task?.task_id!==next?.task_id){
      const hadWork=!!checked||!!input.value;
      // Keep one unsent draft in memory, visible only to the exact same task.
      if(task&&!checked&&input.value.trim())draft={id:task.task_id,value:input.value,original,sourceName};
      ++importVersion;clearResult();input.value='';original='';sourceName='';$('file').value='';
      if(draft&&draft.id===next?.task_id){
        input.value=draft.value;original=draft.original;sourceName=draft.sourceName;draft=null;
        feedback('已恢复当前任务上次未核对的输入，请确认后再核对。');
      }else feedback(hadWork?'委托或资料范围已变更，请导出新任务后再核对。':'');
    }
    task=next;
    syncReplay(task);
    $('scope').textContent=task?('委托 '+task.case_id+' · '+task.evidence.length+' 条可引证据'+
      (task.pending_evidence.length?' · '+task.pending_evidence.length+' 条待核资料':'')+' · 任务 '+task.task_id.slice(0,12)):
      '请先确认委托条件并完成有效试算。';
    for(const id of ['task','prompt','pick','text'])$(id).disabled=!task;
    $('check').disabled=!task||!input.value.trim();
  }
  function current() {refresh(true);if(!task)throw Error('请先完成有效试算。');return task;}
  function fileName(label,ext){return label+'_'+task.task_id.slice(0,12)+'.'+ext;}
  function safe(handler){
    return async ()=>{try{await handler();}catch(e){feedback(e.message||String(e),true);}};
  }
  panel.addEventListener('toggle',()=>{if(panel.open)refresh(true);});
  $('task').addEventListener('click',safe(()=>{
    const t=current();save(fileName('小浣熊任务','json'),JSON.stringify(t,null,2),'application/json;charset=utf-8');
    feedback('已生成任务 JSON，可与提问词一起使用。');
  }));
  $('prompt').addEventListener('click',safe(()=>{
    const t=current();save(fileName('小浣熊提问词','txt'),makeRaccoonPrompt(t),'text/plain;charset=utf-8');
    feedback('已生成本次提问词。');
  }));
  input.addEventListener('input',()=>{
    ++importVersion;clearResult();original='';sourceName='';$('file').value='';feedback('');$('check').disabled=!task||!input.value.trim();
  });
  $('pick').addEventListener('click',safe(()=>{current();$('file').click();}));
  $('file').addEventListener('change',safe(async()=>{
    const file=$('file').files[0];if(!file)return;
    const t=current(),ticket=++importVersion;
    if(file.size>REPLY_LIMIT)throw Error('请选择 2 MB 以内的回传文件。');
    let decoded;
    try{decoded=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());}
    catch{throw Error('请将回传文件另存为 UTF-8 后导入。');}
    if(ticket!==importVersion||task?.task_id!==t.task_id)return;
    clearResult();
    input.value=decoded;original=decoded;sourceName=file.name;$('check').disabled=!input.value.trim();
    feedback('已载入 '+file.name+'。点击“核对回传”查看结果。');
  }));
  $('check').addEventListener('click',safe(()=>{
    const t=current();clearResult();
    const raw=sourceName?original:input.value;
    const result=checkRaccoonReply(t,raw);
    checked={...result,checked_at:new Date().toISOString(),input_method:sourceName?'用户导入文件':'用户粘贴',original_filename:sourceName||null,raw_reply:raw};
    renderChecks($('output'),result,openSource);
    $('downloads').hidden=false;$('record').disabled=false;$('original').disabled=false;
    feedback(result.status==='different'?'请按差异修订回传，再次核对。':'可下载核对记录交给项目经理复核。');
  }));
  $('original').addEventListener('click',safe(()=>{
    current();if(!checked)return;save(fileName('原始回传','txt'),checked.raw_reply,'text/plain;charset=utf-8');
  }));
  $('record').addEventListener('click',safe(()=>{
    current();if(!checked)return;save(fileName('核对记录','json'),JSON.stringify(checked,null,2),'application/json;charset=utf-8');
  }));
  return {refresh};
}
