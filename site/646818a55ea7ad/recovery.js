import {captureRecoveryCase,parseHandoff,restoreRecoveryCase,validateRecoveryReview} from './handoff.js';
import {sha256} from './vendor/identity/sha256.mjs';

// Deliberately fixed product-owned names. Never enumerate browser databases
// or localStorage keys. The existing manual handoff draft is a separate item.
export const RECOVERY_KEYS=Object.freeze({db:'hengyan.suv-decision.local-recovery',store:'workspace',head:'current',template:'pptx',consent:'hengyan.suv-decision.remember-work.v1'});
const K=RECOVERY_KEYS, DOC='hengyan.private-device-work', V=1;
const enc=new TextEncoder(),hash=b=>Array.from(sha256(b),x=>x.toString(16).padStart(2,'0')).join('');
const text=(v,max,label)=>{if(typeof v!=='string'||v.length>max)throw Error(label+'格式无效或过长。');return v;};
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const abort=(m,code='invalid')=>Object.assign(new Error(m),{code});
const conflict=()=>abort('另一个标签页已保存或清除此工作。此页已暂停自动写入，请先保留需要的内容，再刷新读取已保存进度。','conflict');
const generation=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
function errText(e){
  if(e?.name==='QuotaExceededError')return '浏览器空间不足，本次更改未保存。可移除大型模板，或下载交接 JSON。';
  if(e?.name==='SecurityError'||e?.name==='NotAllowedError')return '浏览器禁止本机存储，本次更改未保存。可改用私人浏览器配置或下载交接 JSON。';
  return e?.message||'本机存储不可用，更改仍保留在当前页面。';
}
export function validateRecoveryEdits(value){
  if(!plain(value)||!plain(value.inputs))throw Error('工作文本格式无效。');
  const question=text(value.question,2200,'研究问题'),query=text(value.query,2200,'检索输入'),scenario=text(value.scenario,2200,'情景输入');
  const inputs=Object.fromEntries(['units','cost','per','target'].map(k=>[k,text(value.inputs[k],120,'试算输入')]));
  const pendingQuestion=value.pendingQuestion==null?null:text(value.pendingQuestion,2200,'待确认问题');
  let proposal=null;
  if(value.proposal!=null){
    const p=value.proposal;if(!plain(p)||!['research','meeting','query'].includes(p.source))throw Error('待确认提议来源无效。');
    proposal={source:p.source,text:text(p.text,2200,'待确认提议')};if(!proposal.text.trim())throw Error('待确认提议为空。');
  }
  return {question,query,scenario,inputs,pendingQuestion,proposal};
}
function invalidInputs(edits){return Object.entries(edits.inputs).some(([k,s])=>!s.trim()||!Number.isFinite(Number(s))||Number(s)<0||k==='per'&&Number(s)<=0||k==='units'&&!Number.isSafeInteger(Number(s))||k!=='units'&&Math.abs(Number(s)*100-Math.round(Number(s)*100))>1e-7);}
function checksum(work){
  // The time of taking a copy is not a change to the actual work.
  return hash(enc.encode(JSON.stringify({...work,pack:{...work.pack,exportedAt:undefined}})));
}
function factStamp(c){return hash(enc.encode(JSON.stringify(['id','report','period','metric','unit','value','locator','quote','section','source_text','fact_type','fact_basis','file_sha256'].map(k=>c[k]??null))));}
function checkFactDrafts(rows,available){
  if(rows==null)return [];
  if(!Array.isArray(rows)||rows.length>available.length)throw Error('未提交的资料判定数量无效。');
  const map=new Map(available.map(c=>[c.id,c])),seen=new Set();
  return rows.map(d=>{
    const c=plain(d)&&map.get(d.id);
    if(!c||seen.has(d.id)||d.stamp!==factStamp(c)||!['','observed','forecast','target'].includes(d.type))throw Error('未提交的资料判定与原始证据不匹配。');
    seen.add(d.id);return {id:d.id,stamp:d.stamp,type:d.type,basis:text(d.basis,1500,'未提交的判定依据')};
  });
}
function dbOpen(){
  return new Promise((resolve,reject)=>{
    let req,finished=false;
    const stop=(e)=>{if(!finished){finished=true;clearTimeout(timer);reject(e);}};
    const timer=setTimeout(()=>stop(Error('等待本机数据库超时。请关闭其他正在升级本应用的标签，再重试。')),5000);
    try{req=indexedDB.open(K.db,1);}catch(e){stop(e);return;}
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(K.store))req.result.createObjectStore(K.store);};
    req.onblocked=()=>stop(Error('其他标签正在占用本应用数据库。请关闭相关标签后重试。'));
    req.onerror=()=>stop(req.error||Error('无法打开本机数据库。'));
    req.onsuccess=()=>{const db=req.result;if(finished){db.close();return;}finished=true;clearTimeout(timer);db.onversionchange=()=>db.close();resolve(db);};
  });
}
function transaction(db,mode,action){
  return new Promise((resolve,reject)=>{
    let tx,reason,result;
    try{if(mode==='readwrite')try{tx=db.transaction(K.store,mode,{durability:'strict'});}catch(e){if(e.name!=='TypeError')throw e;}
      tx??=db.transaction(K.store,mode);}catch(e){reject(e);return;}
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(reason||tx.error||Error('本机写入已中止。'));
    tx.onerror=()=>{}; // Keep the default abort; a request success is not a commit.
    const fail=e=>{reason=e;try{tx.abort();}catch{reject(e);}};
    try{action(tx.objectStore(K.store),v=>{result=v;},fail);}catch(e){fail(e);}
  });
}
function readRecord(db){return transaction(db,'readonly',(store,done,fail)=>{
  const h=store.get(K.head);h.onsuccess=()=>{try{const head=h.result;if(!head?.work?.template){done({head,bytes:null});return;}
    const t=store.get(K.template);t.onsuccess=()=>done({head,bytes:t.result||null});
  }catch(e){fail(e);}};
});}
function writeRecord(db,head,expected,bytes,initial=false){
  return transaction(db,'readwrite',(s,done,fail)=>{
    const check=s.get(K.head);
    check.onsuccess=()=>{try{
      const before=check.result;
      if(initial&&before!=null){const e=conflict();e.occupied=typeof before.generation==='string'?before.generation:null;throw e;}
      if(!initial&&(!before||before.generation!==head.generation||before.revision!==expected))throw conflict();
      if(!initial&&localStorage.getItem(K.consent)!==head.generation)throw conflict();
      if(head.work.template){
        if(before?.work?.template?.sha256!==head.work.template.sha256||initial){if(!(bytes instanceof ArrayBuffer))throw Error('模板缺失，未覆盖原进度。');s.put(bytes,K.template);}
      }else if(initial||before?.work?.template)s.delete(K.template);
      s.put(head,K.head);done(head.revision);
    }catch(e){fail(e);}};
  });
}
function forgetRecord(db,epoch,{forceCorrupt=false}={}){
  return transaction(db,'readwrite',(s,done,fail)=>{
    const q=s.get(K.head);q.onsuccess=()=>{try{
      let pref;try{pref=localStorage.getItem(K.consent);}catch{pref=epoch;}
      if(pref&&epoch&&pref!==epoch)throw conflict();
      if(q.result?.generation&&epoch&&q.result.generation!==epoch&&!forceCorrupt)throw conflict();
      s.delete(K.template);s.delete(K.head);done(true);
    }catch(e){fail(e);}};
  });
}
export function verifyRecovery(head,bytes,epoch){
  if(!plain(head)||head.format!==DOC||head.version!==V||head.generation!==epoch||!Number.isSafeInteger(head.revision)||head.revision<1||!plain(head.work))throw Error('本机进度缺失、版本不兼容或结构有误。');
  if(head.checksum!==checksum(head.work))throw Error('本机进度内容校验未通过。');
  const {pack,template}=head.work,parsed=parseHandoff(pack),edits=validateRecoveryEdits(head.work.edits),review=validateRecoveryReview(parsed.raw,head.work.review);
  if(pack.template?.encoding!=='builtin')throw Error('续作文件有重复的模板引用。');
  if(template!=null){
    if(!plain(template)||typeof template.name!=='string'||!template.name.toLowerCase().endsWith('.pptx')||template.name.length>220||
      !(bytes instanceof ArrayBuffer)||bytes.byteLength!==template.size||bytes.byteLength<22||bytes.byteLength>16*1024*1024||
      hash(new Uint8Array(bytes))!==template.sha256)throw Error('保存的模板缺失或校验失败。');
  }
  const factDrafts=checkFactDrafts(head.work.factDrafts,parsed.context.availableCards);
  return {pack,raw:parsed.raw,edits,review,factDrafts,templateName:template?.name||null,templateBytes:bytes};
}

export function mountRecovery({container,getCase,getContext=()=>({}),getEdits,handoff,onRestoreCase,onRestoreEdits}){
  if(!container||![getCase,getEdits,handoff?.captureDrafts,handoff?.restoreDrafts,onRestoreCase,onRestoreEdits].every(x=>typeof x==='function'))throw Error('本机续作尚未连接当前委托。');
  const doc=container.ownerDocument;
  const el=(tag,cls,txt)=>{const e=doc.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e;};
  const line=el('div','recovery-bar'),label=el('label','recovery-setting'),check=el('input');check.id='remember-work';check.type='checkbox';check.disabled=true;
  label.append(check,doc.createTextNode('在此设备记住工作'));const note=el('span','recovery-note','仅限私人设备。关闭会清除自动续作数据。');note.id='recovery-note';
  const msg=el('span','recovery-status');msg.id='recovery-status';msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');check.setAttribute('aria-describedby',note.id+' '+msg.id);
  const retry=el('button','textbtn','重试保存');retry.type='button';retry.id='recovery-retry';retry.hidden=true;
  line.append(label,note,msg,retry);container.replaceChildren(line);
  let mode='boot',epoch=null,rev=0,lastHash='',db=null,dbOpening=null,dirty=false,running=false,dead=false,pending=null,scheduled=false,good=null,clearConfirmed=false;
  const templateHashes=new WeakMap(),factForms=new Map(),listeners=[],busyModes=['boot','enabling','disabling'];
  const ffKey=(caseId,id)=>JSON.stringify([caseId,id]);
  function factForm(){
    const area=doc.querySelector('#reader-source-content'),id=area?.querySelector('.ev-source-lead .source-id')?.textContent,type=area?.querySelector('.fact-edit .fact-type'),basis=area?.querySelector('.fact-edit .fact-basis');
    if(!id||!type||!basis)return null;
    const c=getContext()?.availableCards?.find(c=>c.id===id),raw=getCase();if(!c||!raw)return null;
    return {id,card:c,key:ffKey(raw.case_id,id),type,basis,stamp:factStamp(c),area};
  }
  function recordFact(){
    const f=factForm();if(!f)return;
    const baseType=f.card.fact_origin==='human'?f.card.fact_type||'':'',baseText=f.card.fact_origin==='human'?f.card.fact_basis||'':'';
    if(f.type.value===baseType&&f.basis.value===baseText)factForms.delete(f.key);
    else factForms.set(f.key,{id:f.id,stamp:f.stamp,type:f.type.value,basis:f.basis.value});
  }
  function showFact(){
    if(!factForms.size)return;const f=factForm();if(!f)return;const d=factForms.get(f.key);
    if(d&&d.stamp===f.stamp){f.type.value=d.type;f.basis.value=d.basis;
      const note=f.area.querySelector('.fact-status');if(note)note.textContent='已恢复这张卡的编辑草稿。点击“保存分类依据”后才会改变证据。';}
  }
  function mark(next,message=''){
    // The user's selection changes immediately. During deletion keep the
    // control disabled and report progress; only a committed deletion is off.
    mode=next;container.dataset.state=next;check.checked=!['off','unavailable','disabling'].includes(mode);
    check.disabled=busyModes.includes(mode)||!running&&mode!=='active'&&mode!=='failed'&&mode!=='corrupt'&&mode!=='conflict';
    retry.hidden=mode!=='failed';if(msg.textContent!==message)msg.textContent=message;
    msg.classList.toggle('field-error',['failed','corrupt','conflict','unavailable'].includes(mode));
    container.setAttribute('aria-busy',String(busyModes.includes(mode)||mode==='saving'));
  }
  const open=async()=>{if(db)return db;if(!dbOpening)dbOpening=dbOpen().then(x=>(db=x)).finally(()=>{dbOpening=null;});return dbOpening;};
  const sayTime=(at,lead='已存于此设备')=>lead+' · '+new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  function capture(){
    const raw=getCase(),edits=validateRecoveryEdits(getEdits());if(!raw)throw Error('委托尚未载入。');
    let snapshot,review;
    try{snapshot=captureRecoveryCase(raw,getContext());review=handoff.captureDrafts(raw);
      // Do not report success if silently omitted input fields would attach
      // the restored uncommitted form to a different signed business scope.
      validateRecoveryReview(snapshot.pack.workingCase,review);
    }catch(e){
      if(!good||good.snapshot.pack.caseId!==raw.case_id||!invalidInputs(edits))throw e;
      snapshot=good.snapshot;review=good.review;
    }
    good={snapshot,review};
    let template=null;
    if(snapshot.template){const t=snapshot.template,buf=t.bytes;
      let sum=templateHashes.get(buf);if(!sum){sum=hash(new Uint8Array(buf));templateHashes.set(buf,sum);}
      template={name:t.name,size:buf.byteLength,sha256:sum};
    }
    const factDrafts=[];
    for(const c of snapshot.pack.availableCards){const k=ffKey(snapshot.pack.caseId,c.id),d=factForms.get(k);if(!d)continue;
      if(d.stamp===factStamp(c))factDrafts.push(d);else factForms.delete(k);}
    const work={pack:snapshot.pack,template,edits,review,factDrafts};
    return {work,checksum:checksum(work),bytes:snapshot.template?.bytes||null};
  }
  function makeHead(s,g,n){return {format:DOC,version:V,generation:g,revision:n,savedAt:new Date().toISOString(),work:s.work,checksum:s.checksum};}
  // Changes in the same event are folded into one transaction. A second edit
  // during an IDB transaction gets its own capture as soon as the first commits.
  async function pump(){
    if(pending||!dirty||!['active','saving'].includes(mode)||!running||dead)return;
    const operation=(async()=>{
      while(dirty&&['active','saving'].includes(mode)&&!dead){
        dirty=false;const c=capture();
        if(c.checksum===lastHash){if(mode==='saving')mark('active',sayTime(Date.now(),'已核对此设备保存的进度'));continue;}
        mark('saving','正在保存到此设备…');
        const h=makeHead(c,epoch,rev+1),d=await open();
        await writeRecord(d,h,rev,c.bytes);rev=h.revision;lastHash=h.checksum;
        if(mode==='saving')mark('active',sayTime(h.savedAt));
      }
    })();
    pending=operation;
    try{await operation;}catch(e){if(['saving','active'].includes(mode)){dirty=true;mark(e.code==='conflict'?'conflict':'failed',errText(e));}}
    finally{pending=null;if(dirty&&mode==='active'&&!dead)changed();}
  }
  function changed(){
    if(!running||dead||!['active','saving'].includes(mode))return;dirty=true;
    if(!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;pump();});}
  }
  async function enable(){
    if(!running||!['off','unavailable'].includes(mode))return;
    mark('enabling','正在保存并开启本机续作…');let initialWritten=false;
    try{
      if(localStorage.getItem(K.consent)){epoch=localStorage.getItem(K.consent);throw conflict();}
      recordFact();
      const c=capture(),d=await open();epoch=generation();const h=makeHead(c,epoch,1);
      await writeRecord(d,h,0,c.bytes,true);initialWritten=true;
      try{localStorage.setItem(K.consent,epoch);if(localStorage.getItem(K.consent)!==epoch)throw Error('本机续作偏好未写入。');}
      catch(e){await forgetRecord(d,epoch);initialWritten=false;throw e;}
      rev=1;lastHash=h.checksum;dirty=false;mark('active',sayTime(h.savedAt));changed();
    }catch(e){
      if(e.code==='conflict'){if(Object.hasOwn(e,'occupied'))epoch=e.occupied;mark('conflict',errText(e));return;}
      if(initialWritten){mark('corrupt','开启未完成，无法确认自动续作数据已清除。请取消勾选后重试。');}
      else{epoch=null;rev=0;lastHash='';mark('off','尚未开启。'+errText(e));}
    }
  }
  async function disable(){
    if(!running||busyModes.includes(mode))return;
    const was=mode,g=epoch;mark('disabling','正在清除此功能的本机数据…');dirty=false;
    try{
      if(pending)try{await pending;}catch{/* cleanup still required */}
      let current=null;try{current=localStorage.getItem(K.consent);}catch{/* Still try to remove this known generation's IDB data. */}
      if(current&&g&&current!==g)throw conflict();
      const d=await open();await forgetRecord(d,g||current,{forceCorrupt:was==='corrupt'&&current===g});
      localStorage.removeItem(K.consent);
      if(localStorage.getItem(K.consent)!==null)throw Error('偏好开关尚未成功清除。');
      clearConfirmed=true;epoch=null;rev=0;lastHash='';good=null;dirty=false;mark('off','已关闭并清除自动续作数据；当前工作及另行手动保存的交接底稿不变。');
    }catch(e){mark(e.code==='conflict'?'conflict':'corrupt','未能确认清除完成。'+errText(e));}
  }
  async function boot(){
    if(mode!=='boot')throw Error('本机续作已初始化。');
    try{
      epoch=localStorage.getItem(K.consent);
      if(!epoch){mark('off','默认不保存。');return false;}
      mark('boot','正在读取此设备上已记住的工作…');const d=await open(),{head,bytes}=await readRecord(d);
      const v=verifyRecovery(head,bytes,epoch);
      await restoreRecoveryCase(v.pack,(raw,c)=>onRestoreCase(raw,{...c,...(v.templateBytes?{templateName:v.templateName,templateBytes:v.templateBytes}:{})}));
      handoff.restoreDrafts(v.raw,v.review);await onRestoreEdits(v.edits,v.raw);
      for(const row of v.factDrafts)factForms.set(ffKey(v.raw.case_id,row.id),row);showFact();
      rev=head.revision;lastHash=head.checksum;
      good={snapshot:{pack:v.pack,template:v.templateBytes?{name:v.templateName,bytes:v.templateBytes}:null},review:v.review};
      mark('active',sayTime(head.savedAt,'已恢复本机工作')+(v.factDrafts.length?' · '+v.factDrafts.length+' 项未提交资料判定':''));return true;
    }catch(e){mark(epoch?'corrupt':'unavailable',epoch?'未恢复已保存进度，未覆盖原数据。'+errText(e)+' 如需重新开始记住工作，请先关闭并清除此功能。':errText(e));return false;}
  }
  const watch=(target,event,fn,opt)=>{target.addEventListener(event,fn,opt);listeners.push(()=>target.removeEventListener(event,fn,opt));};
  check.addEventListener('change',()=>{if(check.checked)enable();else disable();});
  retry.addEventListener('click',()=>{if(mode==='failed'){mark('active','正在重试…');changed();}});
  function start(){
    if(running)return;running=true;mark(mode,msg.textContent);if(busyModes.includes(mode))return;
    const selectors='#question,#query,#scenario-input,#units,#cost,#per,#target,#review-handoff .ho-fields input,#review-handoff .ho-form select,#review-handoff .ho-form textarea,#review-handoff .ho-route select,#review-handoff .ho-route textarea';
    const event=e=>{if(e.target?.matches?.('#reader-source-content .fact-type,#reader-source-content .fact-basis')&&['active','saving'].includes(mode)){recordFact();changed();}
      else if(e.target?.matches?.(selectors))changed();};
    watch(doc,'input',event);watch(doc,'change',event);
    watch(doc,'submit',e=>{if(e.target?.matches?.('#scenario-form,#ask'))changed();});
    const sourceArea=doc.getElementById('reader-source-content');
    if(sourceArea){const observer=new MutationObserver(showFact);observer.observe(sourceArea,{childList:true});listeners.push(()=>observer.disconnect());}
    for(const type of ['suv:casechange','suv:reviewchange','suv:workspacechange'])watch(window,type,changed);
    watch(doc,'click',e=>{if(e.target?.closest?.('#scenario-parse,#scenario-apply,#scenario-ignore,#use-question,#ask button,[data-query],#reset-template,#review-handoff .ho-form button,#review-handoff .ho-route button'))changed();});
    watch(doc,'visibilitychange',()=>{if(doc.hidden&&dirty)pump();});watch(window,'pagehide',()=>{if(dirty)pump();});
    watch(window,'storage',e=>{
      if(e.key!==K.consent||dead)return;
      if(e.newValue===null&&epoch&&mode!=='disabling'){dirty=false;epoch=null;rev=0;lastHash='';good=null;mark('off','另一标签已关闭并清除自动续作。当前工作仍在此页。');}
      else if(e.newValue&&e.newValue!==epoch&&mode!=='enabling'){epoch=e.newValue;dirty=false;mark('conflict','另一标签已开启本机续作。此页不会覆盖它，请刷新读取其进度。');}
    });
  }
  return {boot,start,changed,async flush(){changed();await Promise.resolve();await pump();if(pending)try{await pending;}catch{}return mode==='active'&&!dirty;},
    state:()=>({mode,revision:rev,clearConfirmed}),destroy(){dead=true;listeners.forEach(f=>f());db?.close();}};
}
