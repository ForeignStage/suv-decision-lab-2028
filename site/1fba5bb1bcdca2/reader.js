// One native modal keeps question → citation → library transitions in the
// same focus context. No focusable copies of the source or query form exist.
export function mountEvidenceReader({info,renderSource,hasSource}) {
  const $=id=>document.getElementById(id),dlg=$('evidence-reader'),scroll=$('reader-scroll');
  const panels=[...dlg.querySelectorAll('[data-reader-panel]')],switches=[...dlg.querySelectorAll('[data-reader-switch]')];
  const names={query:'向资料提问',scope:'指定资料范围',source:'核对原文与出处'};
  let sourceId='',fromPanel='scope',opener=null,originCard='',previousItem=null,skipRestore=false,pendingSource='';
  const savedScroll={query:0,scope:0,source:0};
  const mode=()=>dlg.dataset.view||'query';
  const visible=el=>el?.isConnected&&el.getClientRects().length>0&&!el.disabled;
  const focus=(el,preventScroll=true)=>{if(visible(el))el.focus({preventScroll});};
  function describe() {
    const v=mode(),s=info(),current=s.selected+' / '+s.total;
    $('scope-count-preview').textContent=s.selected+' 张已选，共 '+s.total+' 张可用证据。';
    $('query-preview').textContent=s.question||'输入研究问题，再从选定资料中检索依据。';
    const warnings=[s.conflicts?s.conflicts+' 处口径冲突':'',s.nonHistory?s.nonHistory+' 项未列入历史图表':''].filter(Boolean);
    const alert=$('scope-alert');alert.hidden=true;if(warnings.length)$('scope-count-preview').textContent+=' '+warnings.join(' · ')+'。';
    if(!dlg.open)return;
    $('reader-title').textContent=v==='source'?(sourceId+' · 核对出处'):names[v];
    $('reader-path').textContent=v==='query'?'资料检索':v==='scope'?'资料库':'来源核对';
    $('reader-description').textContent=v==='query'?'在本次选定的 '+s.selected+' 张证据中查找答案，或核对客户试算。':v==='scope'?'勾选即用于本次汇报，取消勾选即移出引用范围。':'按报告和原始位置核对数字，再判断它能支持哪项结论。';
    $('reader-footnote').textContent=v==='scope'?'已选 '+current+' 张 · 变更即时生效':v==='source'?'来源记录保留在本机浏览器。':'当前检索范围 '+s.selected+' 张证据。';
    $('reader-back').hidden=v!=='source';$('reader-back').textContent=fromPanel==='query'?'返回检索结果':'返回资料列表';
  }
  function show(view,{trigger=null,id='',focusTarget=null,restoreScroll=false}={}){
    if(!Object.hasOwn(names,view)||view==='source'&&(!id||!hasSource(id)))return false;
    const open=dlg.open,prev=mode();
    if(open)savedScroll[prev]=scroll.scrollTop;
    if(!open){
      const active=document.activeElement;
      opener=visible(trigger)&&!dlg.contains(trigger)?trigger:visible(active)&&active!==document.body&&!dlg.contains(active)?active:$(view==='query'?'open-query':'open-scope');
      if(!opener?.closest('#evidence'))opener=$(view==='query'?'open-query':'open-scope');
      originCard=view==='source'&&opener?.closest('#market-chart')?id:'';
      skipRestore=false;previousItem=null;
    }
    if(view==='source'){
      if(!open||prev!=='source'){fromPanel=open?prev:'scope';previousItem=open&&(trigger||document.activeElement)?.closest('[data-read-source]')||null;}
      sourceId=id;renderSource(id);
    }
    dlg.dataset.view=view;
    for(const p of panels)p.hidden=p.dataset.readerPanel!==view;
    for(const b of switches){b.setAttribute('aria-pressed',String(b.dataset.readerSwitch===view));}
    if(!open){document.documentElement.classList.add('ev-modal-open');dlg.showModal();}
    describe();
    scroll.scrollTop=restoreScroll?savedScroll[view]||0:0;
    focus(focusTarget||$('reader-title'),!focusTarget);
    return true;
  }
  function restore() {
    if(dlg.open)return;
    document.documentElement.classList.remove('ev-modal-open');
    if(skipRestore)return;
    let el=opener;
    if(!visible(el)&&opener?.id)el=document.getElementById(opener.id);
    if(!visible(el)&&originCard)el=[...document.querySelectorAll('#market-chart .reading-row')].find(x=>x.title==='展开 '+originCard+' 的原文出处');
    if(!visible(el))el=$(mode()==='query'?'open-query':'open-scope');
    focus(el);
  }
  function close(returnFocus=true){
    if(!dlg.open)return;
    skipRestore=!returnFocus;savedScroll[mode()]=scroll.scrollTop;
    dlg.close();document.documentElement.classList.remove('ev-modal-open');
    if(returnFocus)restore();
  }
  function back(){
    const id=sourceId,prev=previousItem,view=fromPanel;
    show(view,{restoreScroll:true});
    const selector=view==='query'?'#search-results [data-read-source]':'#card-list [data-read-source]';
    focus(visible(prev)?prev:[...document.querySelectorAll(selector)].find(b=>b.dataset.readSource===id)||$('reader-title'));
  }
  $('open-query').addEventListener('click',e=>show('query',{trigger:e.currentTarget}));
  $('open-scope').addEventListener('click',e=>show('scope',{trigger:e.currentTarget}));
  for(const b of switches)b.addEventListener('click',()=>show(b.dataset.readerSwitch,{restoreScroll:true}));
  $('reader-back').addEventListener('click',back);
  for(const id of ['reader-close','reader-done'])$(id).addEventListener('click',()=>close());
  dlg.addEventListener('cancel',e=>{e.preventDefault();close();});
  dlg.addEventListener('close',restore);
  dlg.addEventListener('keydown',e=>{
    // Chromium clears search fields on Escape before the native dialog cancel.
    // Closing the reader must preserve an unsubmitted query for the next visit.
    if(e.key==='Escape'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();close();return;}
    if(e.key!=='Tab')return;
    const all=[...dlg.querySelectorAll('button,input,select,textarea,summary,a[href],[tabindex="0"]')].filter(visible);
    if(!all.length){e.preventDefault();return;}
    if(!e.shiftKey&&document.activeElement===all.at(-1)){e.preventDefault();focus(all[0],false);}
    else if(e.shiftKey&&(document.activeElement===all[0]||document.activeElement===$('reader-title'))){e.preventDefault();focus(all.at(-1),false);}
  });
  let backdropPress=false;
  function outside(e){const r=dlg.getBoundingClientRect();return e.target===dlg&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);}
  dlg.addEventListener('pointerdown',e=>{backdropPress=outside(e);});
  dlg.addEventListener('click',e=>{if(backdropPress&&outside(e))close();backdropPress=false;});
  function route(detail){
    if(detail.to!=='evidence'){pendingSource='';close(false);return;}
    const id=String(detail.focusId||'').replace(/^#/,'');
    if(!id){pendingSource='';if(dlg.open)close(false);return;}
    if(id.startsWith('ev-source-')){
      const key=id.slice('ev-source-'.length);
      if(hasSource(key)){pendingSource='';show('source',{id:key});}else{pendingSource=key;show('scope');}
    }else if(['question','query','scenario-preview','question-confirmation'].includes(id))show('query',{focusTarget:$(id)});
    else if(['card-list','add-source','source-file','selected-count'].includes(id))show('scope',{focusTarget:id==='add-source'?$(id):null});
  }
  window.addEventListener('app:navigate',e=>route(e.detail||{}));
  window.addEventListener('suv:casechange',e=>{
    if(e.detail?.reason==='setCase'||e.detail?.reason==='restore'){
      if(pendingSource&&hasSource(pendingSource)){const id=pendingSource;pendingSource='';show('source',{id});}
      else if(pendingSource&&dlg.open){$('source-status').textContent='当前委托未包含链接中的证据卡 '+pendingSource.slice(0,160)+'。可以在全部可用资料中核对，或载入对应的案例。';}
      else if(dlg.open&&mode()==='source'){if(hasSource(sourceId))renderSource(sourceId);else show('scope');}
    }
    describe();
  });
  return {show,refresh:describe,openSource:(id,trigger)=>show('source',{id,trigger}),isQueryOpen:()=>dlg.open&&mode()==='query',
    readResult(){if(dlg.open&&mode()==='query'){const result=$('search-results');focus(result,false);result.scrollIntoView({block:'nearest'});}},
    readPreview(){if(dlg.open&&mode()==='query'){const preview=$('scenario-preview');focus(preview,false);preview.scrollIntoView({block:'nearest'});}}};
}
