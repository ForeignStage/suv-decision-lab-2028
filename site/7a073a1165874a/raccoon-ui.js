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

export function mountRaccoonPanel(getCase,openSource) {
  const $=id=>document.getElementById('raccoon-'+id), panel=$('panel'),input=$('text');
  let task=null,checked=null,original='',sourceName='',importVersion=0;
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
      ++importVersion;clearResult();input.value='';original='';sourceName='';$('file').value='';
      feedback(hadWork?'委托或资料范围已变更，请导出新任务后再核对。':'');
    }
    task=next;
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
    const ticket=++importVersion,t=current();
    clearResult();input.value='';sourceName='';original='';$('check').disabled=true;
    if(file.size>REPLY_LIMIT)throw Error('请选择 2 MB 以内的回传文件。');
    let decoded;
    try{decoded=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());}
    catch{throw Error('请将回传文件另存为 UTF-8 后导入。');}
    if(ticket!==importVersion||task?.task_id!==t.task_id)return;
    input.value=decoded;original=decoded;sourceName=file.name;$('check').disabled=!input.value.trim();
    feedback('已载入 '+file.name+'。点击“核对回传”查看结果。');
  }));
  $('check').addEventListener('click',safe(()=>{
    const t=current();clearResult();
    const raw=sourceName?original:input.value;
    const result=checkRaccoonReply(t,raw);
    checked={...result,checked_at:new Date().toISOString(),input_method:sourceName?'用户导入文件':'用户粘贴',original_filename:sourceName||null,raw_reply:raw};
    const out=$('output'),diff=result.rows.filter(r=>!r.equal);
    const summary=el('h3',diff.length?'发现差异':'数值与来源均匹配');summary.className='raccoon-summary';out.append(summary);
    out.append(el('p','任务 '+t.task_id.slice(0,12)+' · '+result.rows.filter(r=>r.equal).length+' 项匹配，'+diff.length+' 项差异。'));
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
      out.append(el('h4','回传提出的核实问题'),list(result.review_points.map(q=>q.text+'（'+q.source_ids.join('、')+'）')));
    }
    $('downloads').hidden=false;$('record').disabled=false;$('original').disabled=false;
    feedback(diff.length?'请按差异修订回传，再次核对。':'可下载核对记录交给项目经理复核。');
  }));
  $('original').addEventListener('click',safe(()=>{
    current();if(!checked)return;save(fileName('原始回传','txt'),checked.raw_reply,'text/plain;charset=utf-8');
  }));
  $('record').addEventListener('click',safe(()=>{
    current();if(!checked)return;save(fileName('核对记录','json'),JSON.stringify(checked,null,2),'application/json;charset=utf-8');
  }));
  return {refresh};
}
