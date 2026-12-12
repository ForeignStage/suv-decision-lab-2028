import {assumptionOrigin, evaluate, getOutline, validateCase} from './engine.js';
import {getReviewSnapshot} from './handoff.js';
import {citationStatus} from './retrieval.js';
import {checkExport} from './release.js';
import {makeDeck} from './slides.js';
import {contentHash} from './delivery.js';
import {STANDARD_TEMPLATE_SHA256} from './build-info.js';
import {strToU8, strFromU8, unzipSync, zipSync} from './vendor/slides/fflate.mjs';

const numeric = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:8});
const n = v => numeric.format(v);
const signed = v => (v>0?'+':v<0?'−':'') + n(Math.abs(v));
const money = (v,sign=false) => {
  const wan = Math.abs(v)>=10000;
  return (sign?signed:n)(wan?v/10000:v)+(wan?' 万元':' 元');
};
const text = (value,limit=90) => {
  const chars=Array.from(String(value??'').replace(/[\s\u0000-\u001f\u202a-\u202e\u2066-\u2069]+/g,' ').trim());
  const brief=chars.length>limit?chars.slice(0,limit-1).join('')+'…':chars.join('');
  return brief.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'","&#39;");
};
const json = obj => strToU8(JSON.stringify(obj,null,2)+'\n');

// Export only the adopted business input. Don't carry history, draft forms, document
// bodies, the unselected card pool or unknown import metadata into the review copy.
function replayInput(raw,r){
  const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
  const assumptions=pick(raw.assumptions,'evidence_id kind launch_year currency one_time_cost_yuan contribution_per_unit_yuan sales_horizon expected_incremental_units downside_incremental_units active_incremental_units min_net_yuan sales_horizon_years sales_basis');
  const market_cards=raw.market_cards.map(card=>{
    const c=pick(card,'id report metric period value unit source_url locator quote scope status measure object period_kind verified_locator evidence_level limitation region channel fact_type metric_kind body_type powertrain price_band section section_locator fact_basis fact_origin file_sha256 citation_status');
    // Preserve a correction or withdrawal detected from a longer line even after omitting it.
    const status=citationStatus(card);
    if(status!==citationStatus(c))c.citation_status=status;
    return c;
  });
  const input={case_id:raw.case_id,question:raw.question,assumptions,market_cards,brief_outline:raw.brief_outline};
  if(r.volumeBasis)input.volume_bridge=r.volumeBasis.canonical;
  return validateCase(input);
}

function checkTemplate(bytes){
  if(bytes.length>16*1024*1024)throw Error('请使用 16 MB 以内的四页模板。');
  let total=0, count=0;
  const parts=unzipSync(bytes,{filter(f){
    if(++count>2200||(total+=f.originalSize)>72*1024*1024||f.originalSize>32*1024*1024)
      throw Error('模板过大，无法随会议材料附送。');
    if(/^(?:ppt\/(?:embeddings|activeX|comments|people)\/|customXml\/)|vbaProject\.bin$/i.test(f.name))
      throw Error('请先移除模板中的嵌入对象、批注或附加数据，再生成会议包。');
    return /\.rels$|^ppt\/slides\/slide\d+\.xml$/i.test(f.name);
  }});
  for(const [file,data] of Object.entries(parts)){
    const xml=strFromU8(data);
    if(file.endsWith('.rels')&&/\bTargetMode\s*=\s*["']External["']/i.test(xml))
      throw Error('会议包需要离线模板，请移除模板中的外部链接。');
    if(/<p:sld\b[^>]*\bshow\s*=\s*["'](?:0|false)["']/i.test(xml))
      throw Error('模板存在隐藏页，请先确认四页均可见。');
  }
}

function evidenceLine(r){
  if(!r.market.length)return '尚无可采用的历史市场读数。请核实原始报告后再引用。';
  const c=r.market.find(x=>/部分月/.test(x.period))||r.market[0];
  const value=c.id+' · '+c.metric+' '+n(c.value)+' '+c.unit+'（'+c.period+'）';
  return text(value,72)+'。'+(/部分月/.test(c.period)?'只代表所列时段。':'')+'见提纲第 2 节。';
}

const style = [
  '*{box-sizing:border-box}html{background:#e9edef;color:#162d3f;font:15px/1.5 "Microsoft YaHei","PingFang SC",sans-serif;font-variant-numeric:tabular-nums}',
  'body{margin:0}main{margin:28px auto;width:min(100%,810px);padding:38px 44px;background:white;overflow-wrap:anywhere}',
  'header,footer,.intro,.head,.row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}',
  'header{border-bottom:3px solid #203a50;padding-bottom:10px}h1,h2,p{margin:0}h1{font-size:21px}h1 i{font-style:normal;color:#895326;margin-right:12px;letter-spacing:.08em}',
  'small,footer,.muted{color:#4c6172;font-size:13px}header small{font-family:Consolas,monospace}',
  '.subject{margin:12px 0 15px;font-weight:600}.intro{border-left:4px solid #92602b;background:#f8f5ee;padding:13px 16px;align-items:center}',
  '.intro strong{display:block;font-size:25px;line-height:1.28}.intro div:first-child{flex:1}.intro p{margin-top:4px;font-size:14px}.total{text-align:right;max-width:48%}.total b{display:block;font-size:26px;color:#13614e}.total.loss b{color:#943d22}',
  '.head{margin-top:18px;border-bottom:1.5px solid #243e54;padding-bottom:6px}h2{font-size:16px}.head small{text-align:right}',
  'table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:7px 5px;text-align:left;border-bottom:1px solid #d7dfe3;font-size:14px}th{font-weight:600;color:#465e70}th:first-child,td:first-child{padding-left:0}td:last-child{padding-right:0}',
  '.amounts td:not(:first-child),.amounts th:not(:first-child){text-align:right}.amounts th:nth-child(3),.amounts td:nth-child(3){background:#edf3f5;font-weight:700}.amounts th:first-child{width:20%}',
  '.formula{font-size:13px;margin-top:8px;color:#41586b}.row{margin:10px 0 0;align-items:stretch}.row>div{flex:1;min-width:0}.row b{display:block;font-size:16px}.row p{font-size:13px}',
  '.checks th:first-child{width:21%}.checks th:nth-child(2){width:36%}.checks td{font-size:13px;vertical-align:top}.checks td:first-child{font-weight:650}.checks small{display:block;color:#804e1c;font-size:12px}',
  '.source{padding:8px 0 0;font-size:13px}.status{padding:9px 11px;border-left:3px solid #8ca2af;background:#eff3f5;margin-top:12px;font-size:13px}',
  'footer{padding-top:10px;border-top:1px solid #7e909d;margin-top:14px;font-size:12px}footer span:last-child{text-align:right}',
  '@media screen and (max-width:640px){main{margin:0;padding:18px 14px}.intro,.row,header,.head,footer{display:block}.total,.head small,footer span:last-child{text-align:left;max-width:100%}.total,.row>div+div{margin-top:8px}.amounts td,.amounts th{font-size:12px;padding:6px 3px}footer span{display:block}.checks th:first-child{width:24%}}',
  '@page{size:A4 portrait;margin:12mm 14mm}@media print{html{background:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}main{width:100%;margin:0;padding:0}header{padding-bottom:6px}.subject{margin:8px 0}.intro{padding:10px 14px}.head{margin-top:13px}th,td{padding-block:5px}footer,.status{margin-top:10px}.row{margin-top:7px}}'
].join('\n');

function minute(raw,r){
  const {release,review,target:t}=r;
  const pending=new Set(review.pendingKeys);
  const checked=item=>item.status==='已核'&&!item.stale&&!pending.has(item.key)&&item.note?.trim()&&item.owner?.trim();
  const done=review.items.filter(checked).length;
  const status=release.ready?'本次核验通过，仍需委员会表决。':text(release.summary,72);
  const gap=t.gapUnits;
  const room=t.maxBudgetYuan;
  const taskKeys=['sales','segment','economics','budget'];
  const actions=r.actions.map(({owner,check,impact},i)=>{
    const item=review.items.find(x=>x.key==='task:'+taskKeys[i]);
    const state=pending.has(item.key)?'有未保存编辑':item.stale?'旧意见待重核':checked(item)?'已核':item.status==='需补证'?'需补证':'待核';
    if(i===2&&r.units===0)impact='先补充有效的新增订单，再估算单辆贡献。';
    return '<tr><td>'+text(item.owner||owner,14)+'<small>'+state+'</small></td><td>'+text(check)+'</td><td>'+text(impact)+'</td></tr>';
  }).join('');
  const delta=Number((BigInt(r.units)-BigInt(r.baseUnits))*BigInt(Math.round(r.per*100)))/100;
  const row=(label,base,current,change)=>'<tr><td>'+label+'</td><td>'+base+'</td><td>'+current+'</td><td>'+change+'</td></tr>';
  return [
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
    '<title>委员会复议单 · '+release.id+'</title><style>'+style+'</style></head><body><main>',
    '<header><h1><i>衡研</i>委员会复议单</h1><small>内部审阅稿　'+release.id+'</small></header>',
    '<p class="subject">'+text(raw.question,76)+'</p>',
    '<div class="intro"><div><strong>'+text(r.advice)+'</strong><p>'+text(r.decisionSummary)+'</p></div>',
    '<div class="total'+(r.net<0?' loss':'')+'"><small>本次三年净贡献</small><b>'+money(r.net,true)+'</b></div></div>',
    '<div class="head"><h2>本次与基准的差异</h2><small>上市后三年 · 相对维持现款</small></div>',
    '<table class="amounts"><thead><tr><th>测算项</th><th>基准</th><th>本次</th><th>变化</th></tr></thead><tbody>',
    row('累计增量',n(r.baseUnits)+' 辆',n(r.units)+' 辆',signed(r.units-r.baseUnits)+' 辆'),
    row('净贡献',money(r.baseNet,true),money(r.net,true),money(delta,true))+'</tbody></table>',
    '<p class="formula">'+text(assumptionOrigin(raw.assumptions),24)+'　'+n(r.units)+' 辆 × '+n(r.per)+' 元/辆 − '+money(r.cost)+' ＝ '+money(r.net,true)+'</p>',
    '<div class="head"><h2>重新表决的条件</h2><small>保持其余假设不变，销量向上取整</small></div>',
    '<div class="row"><div><small>回本销量</small><b>'+n(r.threshold)+' 辆</b><p>刚好持平仍需复审。</p></div>',
    '<div><small>'+(t.amount?'达到净贡献 '+money(t.amount):'相对回本线')+'</small><b>'+(gap<0?'还差 '+n(-gap)+' 辆':gap===0?'达到整辆门槛':'高出 '+n(gap)+' 辆')+'</b>',
    '<p>'+(t.amount?'合计需 '+n(t.units)+' 辆。':'低于回本线则暂缓。')+'</p></div>',
    '<div><small>按本次销量'+(t.amount?'达标':'回本')+'的投入上限</small><b>'+(room===null?'无可行报价':money(room))+'</b>',
    '<p>'+(room===null?'零投入也达不到目标。':room<r.cost?'需至少压降 '+money(-t.gapYuan)+'。':'仍需复核供应商报价。')+'</p></div></div>',
    '<div class="head"><h2>复议前的核实分工</h2><small>已核 '+done+' / '+review.items.length+' 项，含引用</small></div>',
    '<table class="checks"><thead><tr><th>责任人</th><th>须带回的证据</th><th>何时调整建议</th></tr></thead><tbody>'+actions+'</tbody></table>',
    '<p class="source"><b>证据边界　</b>'+evidenceLine(r)+' '+text(r.marketLimits,64)+'</p>',
    '<p class="status"><b>审阅状态　</b>'+status+' 本单仅供内部复议，不代表拨款批准。</p>',
    '<footer><span>委托 '+text(raw.case_id,32)+'</span><span>简化试算未折现，未计税和残值。详见同编号汇报与提纲。</span></footer>',
    '</main></body></html>'
  ].join('\n');
}

/** Internal review only. Capture the adopted scenario before the first asynchronous step. */
export async function makeCurrentPack(snapshot,result,template=null){
  const raw=structuredClone(snapshot);
  validateCase(raw);
  if(!result||result.exportMode&&result.exportMode!=='draft')throw Error('请从当前有效试算生成内部审阅稿。');
  if(result.pendingQuestion||result.proposal)throw Error('请先处理未确认的试算条件。');
  if(raw.market_cards.some(c=>c.excluded))throw Error('请取消勾选已排除的资料后再导出，以免携带未采用材料。');
  const tpl=template==null?null:new Uint8Array(template).slice();
  const digest=tpl?contentHash(tpl):'base';
  if(result.templateDigest!=null&&result.templateDigest!==digest)throw Error('模板已变化，请重新导出。');
  if(tpl)checkTemplate(tpl);
  checkExport(raw,result);
  const r=evaluate(raw);
  r.review=getReviewSnapshot(raw);
  r.exportMode='draft';
  r.templateDigest=digest;
  r.release=checkExport(raw,r);
  if(result.release?.id&&result.release.id!==r.release.id)throw Error('审阅状态或委托已变化，请确认后重新导出。');
  if(result.review?.scopeId&&result.review.scopeId!==r.review.scopeId)throw Error('审阅快照与本次委托不符。');
  const copy=replayInput(raw,r);
  const outline=getOutline(raw,r)
    .replace(/\[查看原文\]\((https?:\/\/[^\s]+)\)/g,'原文 $1')
    .replace(/[<>\[\]]/g,c=>({'<':'〈','>':'〉','[':'［',']':'］'})[c]);
  const files={
    '委员会复议单.html':strToU8(minute(raw,r)),
    '当前输入.json':json(copy),
    '汇报提纲.md':strToU8(outline),
    '四页决策汇报.pptx':new Uint8Array(await (await makeDeck(raw,r,tpl)).arrayBuffer())
  };
  if(tpl)files['四页模板.pptx']=tpl;
  files['文件清单.json']=json({
    format:'hengyan.current-review',schema_version:1,mode:'draft',build:r.release.build,id:r.release.id,
    case_id:raw.case_id,advice:r.advice,active_incremental_units:r.units,net_yuan:r.net,
    threshold_units:r.threshold,min_net_yuan:r.target.amount,target_units:r.target.units,
    review_pending:r.release.issues.length,template:tpl?'custom':'base',template_sha256:tpl?digest:STANDARD_TEMPLATE_SHA256,
    files:Object.entries(files).map(([name,bytes])=>({name,bytes:bytes.length,sha256:contentHash(bytes)})),
    notice:'内部审阅稿。导入当前输入 JSON 可恢复试算，另附模板时请在文件外发页重新选择。审阅历史与未保存编辑不随输入恢复。'
  });
  return new Blob([zipSync(files,{level:3})],{type:'application/zip'});
}
