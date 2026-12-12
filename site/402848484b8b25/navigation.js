/* Five persistent DOM workspaces. History stores navigation only, never case data. */
const names=Object.freeze({decision:'预算决议',assumptions:'情景试算',evidence:'研究取证',review:'审阅交接',deliver:'文件外发'});
const pages=Object.keys(names),home='decision',byId=id=>document.getElementById(id);
let current=null,installed=false,lastSignature='';

function readFragment(value){
  try{return decodeURIComponent(String(value||'').replace(/^#/,''));}catch{return null;}
}
function ownerOf(id){
  const node=id&&byId(id);
  if(!node)return null;
  if(id==='scenario-preview')return node.closest('#meeting-slot')?'decision':node.closest('#scenario-home-slot')?'assumptions':'evidence';
  if(node.closest('#scenario-study-slot,#evidence-reader')||['question','query','card-list','search-results','open-query','open-scope'].includes(id))return 'evidence';
  return pages.find(key=>byId(key)?.contains(node))||null;
}
function resolve(id){
  if(id===''||id==='main')return {page:home,focusId:id==='main'?'main':null};
  if(pages.includes(id))return {page:id,focusId:null};
  if(/^ev-source-.+/.test(id||''))return {page:'evidence',focusId:id};
  const owner=ownerOf(id);
  if(owner)return {page:owner,focusId:id};
  if(id&&byId(id)?.closest('main')&&!byId(id).closest('main > section'))return {page:current||home,focusId:id};
  return {page:home,focusId:null,unknown:true};
}
function stateKey(id,focusId){return location.href+'|'+id+'|'+(focusId||'');}
export function activeSection(){return current||home;}

function show(page,focusId,{scroll=true,focus=true,source='api'}={}){
  const section=byId(page);if(!section)return;
  const from=current;current=page;document.documentElement.dataset.view=page;
  for(const key of pages){
    const el=byId(key);if(!el)continue;
    const inactive=key!==page;el.hidden=inactive;el.inert=inactive;
    const heading=el.querySelector(':scope > .section-title h2, :scope > .decision-heading h2');
    if(heading){if(!heading.id)heading.id='view-heading-'+key;heading.tabIndex=-1;el.setAttribute('aria-labelledby',heading.id);}
  }
  for(const a of document.querySelectorAll('.headrow nav a')){
    if(a.hash==='#'+page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  const skip=document.querySelector('.skip');if(skip)skip.href='#'+page;
  const crumb=byId('current-workspace');if(crumb)crumb.textContent=names[page];
  document.title=names[page]+'｜衡研 · 车企改款决策';
  // Readers can synchronously show the appropriate dialog or dismiss a previous view.
  window.dispatchEvent(new CustomEvent('app:navigate',{detail:{from,to:page,sectionId:page,focusId,changed:from!==page,source}}));
  const heading=byId('view-heading-'+page)||section;
  let target=focusId?byId(focusId):null;
  if(target){
    for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
    // A temporary preview is not restored by a browser reload.
    if(!target.getClientRects().length)target=focusId==='scenario-preview'?(page==='assumptions'?byId('scenario-input'):byId('question')):null;
    if(target&&(!target.getClientRects().length||target.disabled||target.closest('[inert]')))target=null;
  }
  const inDialog=!!target?.closest('dialog[open]');
  if(scroll){
    if(target&&target.id!=='main')target.scrollIntoView({block:'center',behavior:'instant'});
    else if(!document.querySelector('dialog[open]'))window.scrollTo({top:0,left:0,behavior:'instant'});
  }
  if(focus){
    const aim=target||heading;
    if(!aim.matches('button,input,textarea,select,a[href],summary,[tabindex]'))aim.tabIndex=-1;
    if(inDialog||!document.querySelector('dialog[open]'))aim.focus({preventScroll:true});
  }
}
function address(fragment,page,focusId,replace){
  const dest=new URL(location.href);dest.hash=fragment?encodeURIComponent(fragment):'';
  const meta=history.state&&typeof history.state==='object'?history.state:{};
  const value={...meta,workbenchRoute:{page,focusId:focusId||null}};
  if(replace||dest.href===location.href)history.replaceState(value,'',dest);
  else history.pushState(value,'',dest);
}
function fromLocation(source,force=false){
  const id=readFragment(location.hash),which=resolve(id);
  const focusId=which.focusId||(pages.includes(id)&&history.state?.workbenchRoute?.page===which.page?history.state.workbenchRoute.focusId:null);
  if(which.unknown)address(home,home,null,true);
  const test=stateKey(which.page,focusId);if(!force&&lastSignature===test)return current;
  lastSignature=test;show(which.page,focusId,{scroll:!(source==='initial'&&!id),focus:source!=='initial'||!!id,source});return current;
}
/** Navigates synchronously. An optional control receives focus after the panel is visible. */
export function navigateTo(sectionId,{focusId=null,scroll=true,replace=false}={}){
  const id=readFragment(sectionId),which=resolve(id),leaf=focusId||which.focusId;
  address(which.unknown?home:(id||home),which.page,leaf,replace||!!which.unknown);
  lastSignature=stateKey(which.page,leaf);show(which.page,leaf,{scroll,source:'api'});return which.page;
}
export function initNavigation(){
  if(installed)return;installed=true;
  if('scrollRestoration' in history)history.scrollRestoration='manual';
  document.addEventListener('click',e=>{
    if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const a=e.target.closest?.('a[href^="#"]');if(!a||a.hasAttribute('download')||a.target&&a.target!=='_self')return;
    e.preventDefault();navigateTo(a.getAttribute('href'));
  });
  window.addEventListener('popstate',()=>fromLocation('history'));
  window.addEventListener('hashchange',()=>fromLocation('hash'));
  fromLocation('initial',true);
}
