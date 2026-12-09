import {validateCase} from './engine.js';

// Convert a decimal number of 万元/元/辆 via integers. Never accept a unit
// suffix or a rounded floating-point result as though the original unit fit.
function scaled(s,places,label){
  let v=String(s??'').trim().normalize('NFKC').replace(/，/g,',');
  if(!v)throw Error('请填写'+label+'。');
  if(v.includes(',')&&!/^\d{1,3}(,\d{3})+(?:\.\d+)?$/.test(v))throw Error(label+'的千位分隔符不正确。');
  v=v.replace(/,/g,'');if(!/^\d+(?:\.\d+)?$/.test(v))throw Error(label+'请填写非负数值，不要附加单位。');
  const [whole,frac='']=v.split('.');if(frac.length>places)throw Error(label+(places?'最多支持 '+places+' 位小数。':'须按整辆填写。'));
  const n=BigInt(whole)*10n**BigInt(places)+BigInt((frac+'0'.repeat(places)).slice(0,places)||'0');
  if(n>BigInt(Number.MAX_SAFE_INTEGER))throw Error(label+'超出可精确计算的范围。');
  return n;
}
const number=v=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:6}).format(v);
export function makeNewBrief(fields){
  const question=String(fields.question??'').trim();if(!question)throw Error('请填写委托名称或研究问题。');
  const cost=Number(scaled(fields.costWan,6,'一次性投入（万元）'))/100;
  const per=Number(scaled(fields.per,2,'单辆增量贡献（元/辆）'))/100;
  if(per<=0)throw Error('单辆增量贡献必须大于 0 元/辆。');
  const base=Number(scaled(fields.base,0,'基准销量')),down=Number(scaled(fields.down,0,'下行销量'));
  const localId='BRIEF-'+(typeof globalThis.crypto?.randomUUID==='function'?globalThis.crypto.randomUUID().slice(0,12).toUpperCase():Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,8).toUpperCase());
  const raw={case_id:localId,question,market_cards:[],assumptions:{evidence_id:'自填假设',kind:'顾问自行填写，仍需核实',currency:'CNY',one_time_cost_yuan:cost,contribution_per_unit_yuan:per,expected_incremental_units:base,downside_incremental_units:down,active_incremental_units:base,min_net_yuan:0,sales_horizon_years:3,sales_basis:'incremental_vs_carryover',sales_horizon:'上市后 3 年，较维持现款的累计增量销量'},brief_outline:['预算建议与前提','市场证据与口径局限','改款测算与盈亏平衡','客户应补的证据与下一步']};
  validateCase(raw);return raw;
}

export function mountNewBrief({opener,getSwitchState=()=>({}),create,returnToCurrent}){
  if(!opener||typeof create!=='function')throw Error('新建委托入口尚未就绪。');
  if(document.getElementById('new-brief-dialog'))return;
  const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./new-brief.css',import.meta.url).href;document.head.append(css);
  const el=(tag,attrs={},txt='')=>{const x=document.createElement(tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,v);x.textContent=txt;return x;};
  const dialog=el('dialog',{id:'new-brief-dialog','aria-labelledby':'brief-title','aria-describedby':'brief-intro'});document.body.append(dialog);
  const form=el('form',{class:'nb-form',novalidate:''});dialog.append(form);
  const head=el('header',{class:'nb-header'}),body=el('div',{class:'nb-body'}),foot=el('div',{class:'nb-footer'});
  head.append(el('h2',{id:'brief-title'},'新建委托'),el('p',{id:'brief-intro'},'填写自己的改款假设。新委托从空的市场资料和四页基础模板开始。'));
  form.append(head,body,foot);
  const fields={};
  function field(key,id,title,placeholder,mode='decimal'){
    const wrap=el('div',{class:'nb-field'}),label=el('label',{for:id},title),input=el('input',{id,name:key,type:'text',autocomplete:'off',required:'',inputmode:mode,placeholder,maxlength:mode==='text'?'1000':'32'});
    wrap.append(label,input);fields[key]=input;return wrap;
  }
  const question=field('question','brief-question','委托名称或研究问题','例如：更新动力总成后，新增订单能否收回改款投入？','text');
  body.append(question);
  const economics=el('div',{class:'nb-pair'});body.append(economics);
  economics.append(field('costWan','brief-cost-wan','一次性改款投入（万元）','例如 8,000'),field('per','brief-per','单辆增量贡献（元/辆）','例如 3,500'));
  const converted=el('p',{id:'brief-conversion',class:'nb-caption','aria-live':'polite'},'投入按万元填写，单辆贡献按元填写。');body.append(converted);
  fields.costWan.setAttribute('aria-describedby','brief-conversion');
  const sales=el('fieldset',{class:'nb-sales'});sales.append(el('legend',{},'三年累计增量销量'),el('p',{id:'brief-horizon',class:'nb-caption'},'均指上市后三年相对维持现款多卖的车辆数。初次试算采用基准销量。'));
  const pair=el('div',{class:'nb-pair'});pair.append(field('base','brief-base','基准估计（辆）','填整辆数','numeric'),field('down','brief-down','下行估计（辆）','填整辆数','numeric'));sales.append(pair);body.append(sales);
  fields.base.setAttribute('aria-describedby','brief-horizon');fields.down.setAttribute('aria-describedby','brief-horizon');
  const salesCheck=el('p',{class:'nb-caption',hidden:''});sales.append(salesCheck);
  body.append(el('p',{class:'nb-caption'},'最低净贡献先按 0 元测算，可在“情景试算”修改。来源与引用可在“研究取证”导入。'));
  const guard=el('section',{class:'nb-switch',hidden:''}),warning=el('p',{id:'brief-switch-note'}),guardActions=el('div',{class:'nb-guard-actions'}),back=el('button',{type:'button',id:'brief-return-current',class:'textbtn'},'返回处理当前委托');
  const checkLabel=el('label',{class:'nb-ack'}),ack=el('input',{type:'checkbox',id:'brief-risk-ack'});checkLabel.append(ack,document.createTextNode('我已处理需保留的内容，仍要切换'));guardActions.append(back,checkLabel);guard.append(warning,guardActions);body.append(guard);
  const error=el('p',{id:'brief-error',class:'nb-error',role:'alert',hidden:''});body.append(error);
  const cancel=el('button',{type:'button',id:'brief-cancel',class:'btn secondary'},'取消'),submit=el('button',{type:'submit',id:'brief-submit',class:'btn primary'},'创建并试算');foot.append(cancel,submit);
  let info={},operating=false,keep=false;
  function err(msg){error.textContent=msg;error.hidden=!msg;if(msg)error.scrollIntoView({block:'nearest'});}
  function updateInfo(){
    info=getSwitchState()||{};guard.hidden=!info.hasCurrent;warning.textContent=info.message||(info.hasCurrent?'创建后将切换当前委托。需保留现有工作时，可先到“审阅交接”下载底稿。':'');
    back.textContent=info.returnLabel||'先处理当前委托';back.hidden=typeof returnToCurrent!=='function';checkLabel.hidden=!info.pending;
  }
  function update(){
    try{const cents=scaled(fields.costWan.value,6,'投入');converted.textContent='换算为 '+number(Number(cents)/100)+' 元人民币。';}catch{converted.textContent='投入按万元填写，单辆贡献按元填写。';}
    try{salesCheck.hidden=scaled(fields.down.value,0,'下行')<=scaled(fields.base.value,0,'基准');salesCheck.textContent='下行销量高于基准，请核对两项估计。';}catch{salesCheck.hidden=true;}
  }
  opener.setAttribute('aria-haspopup','dialog');opener.setAttribute('aria-controls',dialog.id);
  opener.addEventListener('click',()=>{if(dialog.open)return;if(!keep){form.reset();update();}keep=false;ack.checked=false;err('');updateInfo();dialog.showModal();fields.question.focus({preventScroll:true});});
  function close(){if(dialog.open)dialog.close();}
  dialog.addEventListener('cancel',e=>{if(operating)e.preventDefault();});
  cancel.addEventListener('click',close);back.addEventListener('click',()=>{keep=true;close();returnToCurrent?.(info);});
  form.addEventListener('input',()=>{err('');update();});
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(operating)return;err('');updateInfo();
    let raw;
    try{raw=makeNewBrief(Object.fromEntries(Object.entries(fields).map(([k,x])=>[k,x.value])));}catch(ex){
      err(ex.message);const bad=Object.entries(fields).find(([k,x])=>!x.value.trim()||({costWan:/投入/,per:/单辆/,base:/基准/,down:/下行/,question:/研究问题/}[k]).test(ex.message));bad?.[1].focus();return;}
    if(info.pending&&!ack.checked){err('当前还有需保留的工作。请先处理，或明确确认切换。');ack.focus();return;}
    operating=true;submit.disabled=true;cancel.disabled=true;
    try{await create(raw,raw.question);close();form.reset();keep=false;}
    catch(ex){err(ex?.message||'创建失败，当前委托保持不变。');}
    finally{operating=false;submit.disabled=false;cancel.disabled=false;}
  });
  opener.disabled=false;return {dialog,close};
}
