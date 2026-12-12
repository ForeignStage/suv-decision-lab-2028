import {selectComparableFuelYoyPair} from './market-pairs.js';
import {analyzeVolumeBridge} from './volume-bridge.js';
/* Monetary arithmetic uses integer fen; presentation converts to yuan/wan only at the edge. */
import {evidenceFacets,isHistoricalEvidence} from './retrieval.js';
import {checkExport} from './release.js';
import validateStructure from './schema/validate-case.js';
const N=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
export const fmt=n=>N.format(n);
const W=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:6});
const money=n=>Math.abs(n)>=10000?W.format(n/10000)+' 万元':fmt(n)+' 元';
const signed=n=>(n>0?'+':n<0?'−':'')+money(Math.abs(n));
const labels={question:'研究问题',case_id:'案例编号',assumptions:'客户假设',currency:'人民币币种',market_cards:'市场证据',brief_outline:'四页标题',one_time_cost_yuan:'一次性投入',contribution_per_unit_yuan:'单辆贡献',expected_incremental_units:'基准增量销量',downside_incremental_units:'下行增量销量',active_incremental_units:'当前增量销量'};
const numKeys=['active_incremental_units','expected_incremental_units','downside_incremental_units'];
function unitMoney(x){return Number.isFinite(x)&&Number.isSafeInteger(Math.round(x*100))&&Math.abs(x-Math.round(x*100)/100)<1e-9;}
export function assumptionOrigin(a={}){
 const id=String(a.evidence_id||'').trim(),kind=String(a.kind||'').trim();
 if(/顾问自行填写|自填/.test(kind)||id==='自填假设')return '顾问自填假设';
 if(kind==='客户模拟测算，非市场预测'||kind==='全部数据为流程模拟，无真实批准'||kind==='练习用模拟试算')return (id?id+' ':'')+'客户模拟试算';
 return (id?id+' ':'')+'委托试算';
}
export const defaultHorizon='上市后三年，相对维持现款的累计增量销量';
export function validateScope(a){
 const input=a.sales_horizon;
 if(input==null)return; // The public contest schema uses this stated default when omitted.
 const t=input.normalize('NFKC').replace(/\s/g,'').toLowerCase();
 // Reject an explicitly different counterfactual. Silence still follows the contest contract;
 // a mention that explicitly excludes discontinuation does not by itself change that contract.
 const other='(?:停产(?:停售)?|停售|停销|退出市场|放弃生产|不再销售|取消(?:该)?车型|零销量|无销售|竞争(?:对手|车型)|竞品|行业平均|其他车型)';
 const avoid=new RegExp('(?:而非|不是|并非|不与|不对比|不以|不是与|并非与|非)(?:与|以|相对)?'+other+'(?:方案|情形|情况)?(?:相比|比较|为对照|为基线|为基准)?','g');
 const reference=t.replace(avoid,'');
 const wrong=new RegExp('(?:相比于|相对于|相对|对比|较|与|比|以|基线(?:为|是|取)?|基准(?:为|是|取)?|对照(?:为|是|取)?)[^，,。；;]{0,12}'+other+'|'+other+'(?:方案|情形|情况)?(?:作|作为|为)(?:比较)?(?:对照|基线|基准)|(?:versus|relativeto|comparedto|vs\.?)(?:discontinuation|shutdown|zero(?:sales)?|competitors?)','i');
 const notIncremental=/(?:未|没有|不)(?:扣除|剔除|减去|扣减|对比|考虑)[^，,。；;]{0,15}(?:维持现款|维持原款|现款原有|现款仍|自然销量|维持原车型|不改款仍)|(?:对照|比较基线|基准方案)(?:并非|不是)(?:维持现款|继续销售现款)/.test(t);
 const named=[...reference.matchAll(/(?:与|和)([^，,。；;]{1,28}?)(?:相比|作比较|做比较|相比较)/g)].map(m=>m[1]);
 const current=b=>/维持现款|维持原款|现款|现售|现有车型|当前车型|原车型|原款|不改款|原方案|沿用现|继续销售|保持原/.test(b);
 if(wrong.test(reference)||notIncremental||named.some(b=>!current(b)))throw Error('assumptions.sales_horizon 的对照方案不符。请先扣除维持现款仍可实现的销量，再输入上市后三年累计增量。');
 const incompatible=/(?:每年|年均|平均每年|每月|月均|单年|单月|首年|次年|第[一二三123]年|同比|环比|较[去上]年|年化|annualaverage|peryear|annualsales)/.test(t)
  ||/(?:销量总量|总销量|全车型销量|绝对销量|累计销售总数|totalvehiclesales)/.test(t.replace(/(?:不是|非|不含)(?:总销量|绝对销量)/g,''))
  ||Array.from(t.matchAll(/(?:上市后|投产后|^|[，,、])(?:第)?(\d+(?:\.\d+)?|[一二两三四五六七八九十]+)(?:个)?(年|月|季度)/g)).some(m=>!['3年','三年','36月','三十六月','12季度','十二季度'].includes(m[1]+m[2]));
 const three=/(?:[3三]年|36个月|36月|三十六个月|12个?季度|十二个?季度|3years?|threeyears?)/.test(t);
 const inc=/增量|增销|多卖|多售|新增销量|增售|incremental|additionalunits/.test(t);
 if(incompatible||!three||!inc)throw Error('assumptions.sales_horizon 与三年增量模型不符。请确认输入为“'+defaultHorizon+'”，不要用单年销量、总销量或相对其他对照的变化代入。');
}
export function validateCase(raw){
 if(!validateStructure(raw)){
  const e=validateStructure.errors[0],key=e.params.missingProperty||e.instancePath.split('/').pop()||'输入',path=e.instancePath+(e.params.missingProperty?'/'+e.params.missingProperty:'');
  const reason={required:'缺少必填字段',pattern:'须为非空文字',minItems:'需提供四个页标题',maxItems:'需提供四个页标题',const:(key==='currency'?'须使用人民币 CNY':key==='sales_horizon_years'?'须为 3 年':key==='sales_basis'?'须为相对维持现款的累计增量（incremental_vs_carryover）':'不符合约定值'),exclusiveMinimum:'须大于零',minimum:'不能为负数',maximum:'超出安全计算范围',type:'需要'+({integer:'整辆或整数',array:'数组',string:'文字',object:'对象',number:'数值'}[e.params.type]||'正确的数据类型')};
  throw Error((labels[key]||key)+'（'+(path||'/')+'）'+(reason[e.keyword]||'格式不符合业务输入约定'));
 }
 const a=raw.assumptions;validateScope(a);
 for(const k of ['one_time_cost_yuan','contribution_per_unit_yuan']) if(!unitMoney(a[k])||(k==='contribution_per_unit_yuan'&&!Math.round(a[k]*100)))throw Error(k+' 须为有效人民币金额，最多两位小数');
 if(a.min_net_yuan!==undefined&&(!unitMoney(a.min_net_yuan)||!Number.isSafeInteger(Math.round(a.min_net_yuan*100)+Math.round(a.one_time_cost_yuan*100))))throw Error('min_net_yuan 须为可精确到分的非负人民币金额。');
 for(const k of numKeys)if(!Number.isSafeInteger(a[k]*Math.round(a.contribution_per_unit_yuan*100)))throw Error(k+' 超出精确到分的计算范围');
 const ids=new Set();for(const [i,c] of raw.market_cards.entries()){
  if(c.value===null&&!(typeof c.status==='string'&&/待核|未确认|人工/.test(c.status)))throw Error('market_cards['+i+'].value 缺数时须标明待核');
  if(ids.has(c.id))throw Error('证据卡编号重复：'+c.id);ids.add(c.id);
 }
 if(raw.volume_bridge!==undefined){
  const b=analyzeVolumeBridge(raw.volume_bridge);
  if(!b.applicable)throw Error('volume_bridge 销量底稿不能采用：'+(b.issues?.[0]?.message||'请核对完整性、来源及净增量。'));
  if(b.net_units!==a.active_incremental_units)throw Error('volume_bridge 的三年净增量与 active_incremental_units 不一致，请重新采用底稿或移除旧底稿。');
 }
 return raw;
}
function fullDate(c){if(!/整月|全月/.test(c.period))return null;const x=c.period.match(/(\d{4})[-年./]\s*(\d{1,2})/);return x?[Number(x[1]),Number(x[2])]:null;}
const norm=v=>String(v??'').normalize('NFKC').replace(/[\s，,]/g,'').toLowerCase();
export function auditMarket(cards){
 const groups=new Map(),issues=[],omit=new Set();
 for(const c of cards){
  const d=fullDate(c),period=d?d[0]+'-'+d[1]+'(整月)':norm(c.period);
  const metric=norm(c.metric),object=norm(c.object)||(['全国乘用车','燃油乘用车','全国燃油车'].find(x=>metric.includes(x))||'');
  const unit=norm(c.unit),spec=({辆:['辆',1],万辆:['辆',10000],元:['元',1],万元:['元',10000]})[unit]||[unit,1];
  const f=evidenceFacets(c);const k=JSON.stringify([metric,object,period,spec[0],f.region,f.channel,f.fact_type,f.metric_kind,f.body_type,f.powertrain,f.price_band]),v=c.value*spec[1];if(!groups.has(k))groups.set(k,[]);groups.get(k).push([c,v]);
 }
 for(const g of groups.values()){
  if(!g.some(e=>Math.abs(e[1]-g[0][1])>1e-8*Math.max(1,Math.abs(e[1]),Math.abs(g[0][1]))))continue;
  const ids=g.map(e=>e[0].id);ids.forEach(x=>omit.add(x));
  issues.push({ids,message:ids.join('、')+' 的统计对象、指标与期间相同，但读数不一致（'+g.map(([c])=>c.id+' '+fmt(c.value)+c.unit).join(' / ')+'）。暂不用于市场图；核对原文后保留可信来源。'});
 }
 return {issues,eligible:cards.filter(c=>!omit.has(c.id))};
}
// Earlier v2 handoffs compare these three derived text fields byte for byte.
// Keep the original wording available exclusively for that format.
function previousMarketText(cards){
 if(!cards.length)return '未选取定量市场证据。可以复算客户假设，暂不能判断市场是否支持销量预期。';
 const pair=selectComparableFuelYoyPair(cards),agg=pair?.agg,fuel=pair?.sub||cards.find(c=>/燃油/.test(c.object||'')&&evidenceFacets(c).metric_kind==='yoy'&&c.unit==='%');
 const suv=cards.find(c=>/SUV/i.test(c.object||c.metric)&&!/燃油/.test(c.object||c.metric));
 if(pair){const d=fuel.value-agg.value;return agg.period+'，燃油乘用车零售同比增速'+(d===0?'与整体持平':(d<0?'低于':'高于')+'乘用车整体 '+fmt(Math.abs(d))+' 个百分点')+'（'+fuel.id+'、'+agg.id+'）。'+(suv?'同为 SUV 的观测含多种动力，两个分类不能相乘。':'应单独验证目标价位燃油 SUV 的订单与转化。');}
 if(suv&&fuel)return suv.id+' 描述全部动力 SUV，'+fuel.id+' 描述燃油乘用车。两项统计有交叉，无法据此算出燃油 SUV 销量。';
 const full=cards.filter(c=>fullDate(c)).sort((a,b)=>fullDate(a)[0]-fullDate(b)[0]);
 for(const a of full){const b=full.findLast(x=>x.metric===a.metric&&x.unit===a.unit&&(x.object||'')===(a.object||'')&&['region','channel','metric_kind','body_type','powertrain','price_band','fact_type'].every(k=>evidenceFacets(a)[k]===evidenceFacets(x)[k])&&fullDate(a)[1]===fullDate(x)[1]&&fullDate(x)[0]>fullDate(a)[0]);if(b){const d=+(b.value-a.value).toFixed(6),u=a.unit==='%'?'个百分点':a.unit;return fullDate(b)[0]+' 年 '+fullDate(b)[1]+' 月'+b.metric+'较 '+fullDate(a)[0]+' 年同月'+(d===0?'持平':(d<0?'少 ':'多 ')+fmt(Math.abs(d))+' '+u)+'（'+a.id+'、'+b.id+'）。两次观测不构成连续趋势，也不能预测单车增量。';}}
 const c=suv||cards[0];return c.id+' 记录'+c.period+'的'+c.metric+'为 '+fmt(c.value)+' '+c.unit+'。'+(/部分月/.test(c.period)?'仅覆盖所列日期，不得外推整月。':suv?'SUV 统计含多种动力，需补目标价格带与动力交叉数据。':'用作市场背景，仍须核对目标车型的适用范围。');
}
export function describeMarket(cards){
 if(!cards.length)return '尚未选取市场证据。';
 const old=previousMarketText(cards);
 for(const suffix of ['两次观测不构成连续趋势，也不能预测单车增量。','同为 SUV 的观测含多种动力，两个分类不能相乘。','应单独验证目标价位燃油 SUV 的订单与转化。'])
  if(old.endsWith(suffix))return old.slice(0,-suffix.length);
 return old.replace('两项统计有交叉，无法据此算出燃油 SUV 销量。','两项分别按车身与动力汇总。')
   .replace('仅覆盖所列日期，不得外推整月。','').replace('SUV 统计含多种动力，需补目标价格带与动力交叉数据。','')
   .replace('用作市场背景，仍须核对目标车型的适用范围。','');
}
export function describeLimits(cards){
 if(!cards.length)return '补充目标车型或同价位市场资料。';
 const kind=c=>(String(c.object||'')+' '+String(c.metric||'')).normalize('NFKC');
 const direct=cards.find(c=>/(燃油|汽油).{0,12}suv|suv.{0,12}(燃油|汽油)/i.test(kind(c)));
 if(direct)return direct.id+' 覆盖燃油 SUV。用现款销量作对照，扣除同系替代与促销影响。';
 const body=cards.some(c=>/suv/i.test(kind(c))),fuel=cards.some(c=>/燃油|汽油/.test(kind(c)));
 if(body&&fuel)return 'SUV 按车身统计，燃油车按动力统计。请补目标价位燃油 SUV 的交叉数据。';
 if(body)return '按目标价位和动力拆分 SUV 订单，再与现款对照。';
 if(fuel)return '燃油车涵盖多种车身。请核对同价位、同地区的燃油 SUV 订单。';
 return '用同价位燃油 SUV 的有效订单和现款销量核实改款增量。';
}
export function evaluate(raw,selectedCards=raw.market_cards,{legacyHandoffText=false}={}){
 validateCase(raw);const a=raw.assumptions,units=a.active_incremental_units,cost=a.one_time_cost_yuan,per=a.contribution_per_unit_yuan,baseUnits=a.expected_incremental_units,downUnits=a.downside_incremental_units;
 const C=BigInt(Math.round(cost*100)),P=BigInt(Math.round(per*100)),U=BigInt(units),calc=n=>Number(BigInt(n)*P-C)/100;
 const threshold=Number((C+P-1n)/P),net=calc(units),baseNet=calc(baseUnits),downNet=calc(downUnits);
 const gates={maxBudgetYuan:Number(U*P)/100,minPerYuan:U?Number((C+U-1n)/U)/100:C===0n?0:null,volumeGap:units-threshold,costHeadroomYuan:net,cushionPct:units?(units-threshold)/units*100:null,netPer1000:Number(1000n*P)/100};
 const goal=a.min_net_yuan??0,G=BigInt(Math.round(goal*100)),required=Number((C+G+P-1n)/P),target={amount:goal,units:required,gapYuan:Number(U*P-C-G)/100,gapUnits:units-required,met:U*P-C>=G,maxBudgetYuan:U*P>=G?Number(U*P-G)/100:null,minPerYuan:U?Number((C+G+U-1n)/U)/100:(C+G===0n?0:null)};
 const notMet=goal>0&&!target.met;
 const advice=notMet?'未达门槛，暂缓':net>0?'有条件推进':net===0?'持平，提交复审':'按当前预算暂缓';
 const condition=notMet?'当前净贡献 '+signed(net)+'，比客户要求少 '+money(-target.gapYuan)+'。至少需 '+fmt(required)+' 辆增量，当前还差 '+fmt(-target.gapUnits)+' 辆。':goal>0?'达到客户 '+money(goal)+' 净贡献要求；拨款前仍须核实销量、贡献及替代用途。':net>0?'预计高出回本线 '+fmt(units-threshold)+' 辆。先验证相对现款的真实增量及净单车贡献，通过后再拨款。':net===0?'三年贡献恰好覆盖投入，没有安全余量。取得更低报价或更充分的增量证据后再审。':'距离回本线还差 '+fmt(threshold-units)+' 辆。销量与单辆贡献不变时，投资降至 '+money(gates.maxBudgetYuan)+' 才能覆盖。';
 const decisionSummary=notMet?'按已确认的客户最低净贡献，当前不进入拨款环节。回本销量 '+fmt(threshold)+' 辆，仅代表覆盖投入。':goal>0?'按已确认财务门槛可进入立项验证；是否占用改款机会仍由委员会表决。':net>0?'保留改款机会，先验证销量与单辆贡献；按本次假设可覆盖投入，尚不能据此承诺全额预算。':net===0?'暂不承诺预算。当前没有承担预测误差的空间，应比较维持现款与其他可选投入。':'不按当前预算立项。可带着可验证的新报价、贡献或销量预期重提，而无需改写市场事实。';
 const actions=[
 {owner:'销售与渠道',check:'按地区汇总同价位燃油 SUV 的订单、退订量和成交率。',impact:'三年净增量低于 '+fmt(threshold)+' 辆，按原预算暂缓。'},
 {owner:'项目经理',check:'用同价位燃油 SUV 与现款作对照，扣除同系替代和促销拉动。',impact:'用核实后的销量重算。收支持平时，提交委员会复审。'},
 {owner:'财务与采购',check:'复核实际成交价、返利和新增成本，取得一次性投入报价。',impact:units?'按当前销量，每辆至少贡献 '+fmt(gates.minPerYuan)+' 元才能覆盖现有投入。':'先核实新增订单，再复核单辆贡献。'},
 {owner:'产品委员会',check:'比较维持现款及其他产品机会的收益和占用资源。',impact:'当前投入上限为 '+money(gates.maxBudgetYuan)+'。持平时，优先比较其他项目的回报。'}];
 if(goal>0){
  actions[0].impact='按当前价格与成本，增量销量须至少达到 '+fmt(required)+' 辆才能满足客户净贡献门槛。';
  actions[2].impact=target.minPerYuan===null?'先确认新增订单，再测算达标所需的单辆贡献。':'按当前销量，每辆至少贡献 '+fmt(target.minPerYuan)+' 元才能达到客户目标。';
  actions[3].impact='客户要求三年净贡献至少 '+money(goal)+'。'+(target.met?'本次已达标，提交委员会比较投资回报。':'本次低于目标，重新核价或补充订单依据。');
 }
 const marketAll=(Array.isArray(selectedCards)?selectedCards:[]).filter(c=>c&&Number.isFinite(c.value)&&!c.excluded);
 const historical=marketAll.filter(isHistoricalEvidence),nonHistorical=marketAll.filter(c=>!isHistoricalEvidence(c)).map(c=>{const f=evidenceFacets(c);return {...c,fact_type:f.fact_type,citation_status:f.citation_status||'usable'};});
 const {issues:marketIssues,eligible:market}=auditMarket(historical);
 let marketFinding=marketIssues.length?marketIssues[0].message+(market.length?' 其余无冲突证据可单独使用。':'') : (legacyHandoffText?previousMarketText:describeMarket)(market);
 if(nonHistorical.length)marketFinding+=' '+nonHistorical.slice(0,3).map(c=>c.id+'（'+({withdrawn:'原文已撤回，不能引用',correction_pending:'更正口径待核'}[c.citation_status]||{forecast:'预测',target:'目标',unknown:'事实类型待核'}[c.fact_type]||'待核')+'）').join('、')+'未计为历史实绩。';
 const volumeBasis=raw.volume_bridge?analyzeVolumeBridge(raw.volume_bridge):null;
 if(volumeBasis){actions[0].check='按销量底稿逐年核对改款、维持现款及同系净分流，检查统计组是否重叠。';}
 const conciseCondition=notMet?'达到客户目标还差 '+money(-target.gapYuan)+'，销量需再增 '+fmt(-target.gapUnits)+' 辆。':
  goal>0?'净贡献已达 '+money(goal)+'。拨款前核实销量与单辆贡献。':
  net>0?'预计高出回本线 '+fmt(units-threshold)+' 辆。':net===0?'净贡献为零，需复核报价或销量。':'距回本线还差 '+fmt(threshold-units)+' 辆。当前销量下回本投入上限为 '+money(gates.maxBudgetYuan)+'。';
 const conciseDecision=notMet?'重谈报价，或核实能否达到 '+fmt(target.units)+' 辆增量。':
  net>0?'先核实增量销量与单辆贡献，再由委员会决定是否拨款。':
  net===0?'先比较维持现款的收益，再决定是否占用预算。':'保留预算，取得新报价或新的销量依据后复议。';
 return {volumeBasis,nonHistorical,units,cost,per,net,threshold,baseUnits,downUnits,baseNet,downNet,advice,condition:legacyHandoffText?condition:conciseCondition,actions,market,marketAll,marketIssues,gates,decisionSummary:legacyHandoffText?decisionSummary:conciseDecision,marketFinding,target,marketLimits:describeLimits(market)};
}
const plain=x=>String(x??'').replace(/[\r\n]+/g,' ').replace(/[|]/g,'／').replace(/</g,'〈').replace(/>/g,'〉');
function safeURL(v){try{const u=new URL(v);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}}
export function getOutline(raw,r){
 const release=checkExport(raw,r),a=raw.assumptions,t=raw.brief_outline,rv=r.review;
 const details=(rv?.items||[]).filter(x=>x.note||x.status==='已核'||x.status==='需补证'||x.stale);
 const disputed=new Set((r.marketIssues||[]).flatMap(x=>x.ids)),all=r.marketAll||r.market;
 const cards=all.map(c=>{
   const item=rv?.items?.find(i=>i.key==='card:'+c.id),project=item?.stale?'需重新复核':rv?.pendingKeys?.includes('card:'+c.id)?'编辑未登记':item?.status||'待核';
   const f=evidenceFacets(c);
   if(f.citation_status==='withdrawn'||f.citation_status==='correction_pending')return '- **'+plain(c.id)+'**　'+(f.citation_status==='withdrawn'?'原文已撤回':'更正口径待核')+'，未作数值引用。请核对《'+plain(c.report)+'》'+plain(c.verified_locator||c.locator).replace(/。+$/u,'')+'。项目审阅：'+plain(project)+'。';
   const fact=({observed:'实绩',forecast:'预测，未入历史图',target:'目标，未入历史图',unknown:'性质待核，未入历史图'}[evidenceFacets(c).fact_type]||'性质待核');
   return '- **'+plain(c.id)+'**　'+plain(c.metric)+' '+fmt(c.value)+' '+plain(c.unit)+'（'+plain(c.period)+'；'+fact+'）。'+(disputed.has(c.id)?'【数值冲突，未入图】':'')+
     '\n  来源：《'+plain(c.report)+'》，'+plain(c.verified_locator||c.locator).replace(/。+$/u,'')+'。'+(safeURL(c.source_url)?' [查看原文]('+safeURL(c.source_url)+')':'')+
     (c.quote?'\n  原文摘录：“'+plain(c.quote)+'”。':'')+'\n  '+(c.status&&!/核|原文/.test(c.status)?'资料说明：':'原文核对：')+plain(c.status||'待核对原文')+'。项目审阅：'+plain(project)+'。';
 });
 const comparisons=[['基准',r.baseUnits,r.baseNet],['下行',r.downUnits,r.downNet]];
 if(!comparisons.some(([,u])=>u===r.units))comparisons.push(['自定义',r.units,r.net]);
 const vb=r.volumeBasis;
 const basisNames={forecast:'预测',observed:'实绩',simulation:'模拟',mixed:'混合口径'};
 const workpaper=vb?['### 本次采用的销量依据',
  '分组净增量＝改款销量 − 维持现款销量 − 同系净分流。各组独立统计，分流只扣一次。',
  '| 年度 | 统计组 | 改款（辆） | 现款（辆） | 净分流（辆） | 净增量（辆） | 依据 |\n| --- | --- | ---: | ---: | ---: | ---: | --- |\n'+vb.row_results.map(x=>'| 第 '+x.year+' 年 | '+plain(x.group)+' | '+fmt(x.refresh_units)+' | '+fmt(x.carryover_units)+' | '+fmt(x.diversion_units)+' | '+fmt(x.net_units)+' | '+basisNames[x.basis]+' · '+plain(x.source)+' |').join('\n'),
  '三年净增量 '+fmt(vb.net_units)+' 辆，已用于本次试算。']: [];
 const keys=['sales','segment','economics','budget'];
 return ['# 燃油 SUV 改款预算委员会汇报提纲',(release.mode==='final'?'正式外发':'审阅草稿')+'　｜　'+release.id+'　｜　'+release.summary,'委托 '+plain(raw.case_id)+'　｜　'+plain(raw.question),
 '## 1　'+plain(t[0]),'**'+r.advice+'。** 本次三年累计增量 '+fmt(r.units)+' 辆，净贡献 '+signed(r.net)+'。'+(r.target.amount>0&&r.net===r.target.amount?'恰达客户门槛，拨款前核实销量与单辆贡献。':r.condition),
 '## 2　'+plain(t[1]),r.marketFinding,...cards,r.marketLimits,
 '## 3　'+plain(t[2]),plain(assumptionOrigin(a))+'：'+plain(a.sales_horizon||defaultHorizon)+'。投入 '+money(r.cost)+'，单辆贡献 '+fmt(r.per)+' 元。',
 '三年净贡献（元）＝累计增量销量（辆）× 单辆贡献（元/辆）− 一次性投入（元）。回本销量＝向上取整（投入 ÷ 单辆贡献）＝'+fmt(r.threshold)+' 辆。',
 ...(r.target.amount>0?['客户要求三年净贡献至少 '+money(r.target.amount)+'，需 '+fmt(r.target.units)+' 辆。当前'+(r.target.met?'已达标。':'距目标少 '+money(-r.target.gapYuan)+'。')]:[]),
 '| 情景 | 三年累计增量（辆） | 三年净贡献 |\n| --- | ---: | ---: |\n'+comparisons.map(([k,u,n])=>'| '+k+(u===r.units?'（本次）':'')+' | '+fmt(u)+' | '+signed(n)+' |').join('\n'),
 ...workpaper,
 '采购与财务可分别核价。保持销量和单辆贡献，回本预算上限为 '+money(r.gates.maxBudgetYuan)+'。保持销量和投入，'+(r.gates.minPerYuan===null?'先确认新增订单，再测算单辆贡献门槛。':'单辆贡献至少 '+fmt(r.gates.minPerYuan)+' 元（向上取到分）。'),
 ...(r.target.amount>0?['要达到客户净贡献门槛，'+(r.target.maxBudgetYuan==null?'零投入也无法达标。':'可承担的投入上限为 '+money(r.target.maxBudgetYuan)+'。')+'保持投入和销量不变时，'+(r.target.minPerYuan==null?'请先核实新增销量。':'单辆贡献须至少 '+fmt(r.target.minPerYuan)+' 元。')]:[]),
 '## 4　'+plain(t[3]),...r.actions.map((x,i)=>'- **'+plain(rv?.items?.find(a=>a.key==='task:'+keys[i])?.owner||x.owner)+'**　'+x.check+' '+x.impact),
 ...(details.length?['### 本次审阅记录',...details.map(x=>'- '+plain(x.label||x.key)+' ｜ '+plain(x.owner)+' ｜ '+(x.stale?'需重新复核':plain(x.status))+(x.note?' ｜ '+plain(x.note):''))]:[]),
 '采用三年未折现净贡献。财务另计税费和残值，委员会比较各项目的投资回报。'].join('\n\n')+'\n';
}
