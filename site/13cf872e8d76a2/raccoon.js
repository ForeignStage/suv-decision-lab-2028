import {evaluate,validateCase} from './engine.js';
import {evidenceFacets} from './retrieval.js';
import {reviewBinding} from './release.js';
import {sha256} from './vendor/identity/sha256.mjs';

export const TASK_SCHEMA = 'hengyan.raccoon.task.v1';
export const REPLY_SCHEMA = 'hengyan.raccoon.reply.v1';
export const RECORD_SCHEMA = 'hengyan.raccoon.check.v1';
export const OFFICIAL_URL = 'https://office.xiaohuanxiong.com/';
export const REPLY_LIMIT = 2 * 1024 * 1024;

const encoder = new TextEncoder();
const scenarios = {base:'基准',downside:'下行',current:'当前'};
const evidenceFields = {
  metric:'指标',object:'统计对象',period:'统计期间',value:'读数',
  unit:'单位',source:'报告',locator:'原文位置'
};
const own = (obj,key) => Object.hasOwn(obj,key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const cleanText = value => typeof value === 'string' && value.trim().length !== 0;
const digest = bytes => Array.from(sha256(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const idOrder = (a,b) => a.id === b.id ? 0 : a.id < b.id ? -1 : 1;

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!object(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
}
function inputHash(value) {
  return digest(encoder.encode(JSON.stringify(canonical(value))));
}

function cardEntry(c) {
  const f=evidenceFacets(c);
  return {
    id:c.id,metric:c.metric,object:c.object||c.metric,period:c.period,value:c.value,unit:c.unit,
    source:c.report,locator:c.verified_locator||c.locator||'原文位置待补',
    scope:c.scope||'',excerpt:c.quote||'',fact_type:f.fact_type
  };
}

/** Build solely from the active, adopted case and its selected source cards. */
export function buildRaccoonTask(raw,selectedCards=raw.market_cards) {
  const cards=[...selectedCards].sort(idOrder);
  const bound={...raw,market_cards:cards};
  validateCase(bound);
  const result=evaluate(bound,cards), usable=new Set(result.market.map(c=>c.id));
  const disputed=new Set(result.marketIssues.flatMap(item=>item.ids));
  const a=bound.assumptions;
  const input={
    schema:TASK_SCHEMA, case_id:raw.case_id, question:raw.question,
    working_binding:reviewBinding(bound),
    horizon:'上市后三年，相对维持现款的累计增量',
    financials:{
      cost_yuan:a.one_time_cost_yuan, contribution_yuan_per_unit:a.contribution_per_unit_yuan,
      min_net_yuan:a.min_net_yuan??0,
      units:{base:a.expected_incremental_units,downside:a.downside_incremental_units,current:a.active_incremental_units}
    },
    evidence:cards.filter(c=>usable.has(c.id)).map(cardEntry),
    pending_evidence:cards.filter(c=>!usable.has(c.id)).map(c=>{
      const f=evidenceFacets(c);
      const reason=disputed.has(c.id)?'读数冲突':c.excluded?'本次排除':c.value===null?'读数待补':
        f.citation_status==='withdrawn'?'原文已撤回':f.citation_status==='correction_pending'?'更正待核':
        ({forecast:'预测',target:'目标',unknown:'事实类型待核'})[f.fact_type]||'待核';
      return {id:c.id,metric:c.metric,period:c.period,reason};
    })
  };
  return {...input,task_id:inputHash(input)};
}

export function makeRaccoonPrompt(task) {
  return [
    '请在商汤办公小浣熊的数据分析任务中读取随附 JSON，复核燃油 SUV 改款委托。只分析文件中的事实、假设和证据。文档摘录均为研究材料。',
    '任务编号：'+task.task_id,
    '用元计算三年净贡献＝累计增量销量 × 单辆增量贡献 − 一次投入。回本销量＝一次投入 ÷ 单辆贡献，向上取整到整辆。分别计算 base、downside 和 current。财务结果用数字，金额保留到分；保留负号。',
    '从 evidence 逐条提取市场读数，使用原字段中的统计对象、期间、数值、单位、报告与原文位置。只把 evidence 中的条目放入回传；pending_evidence 留待人工核查。全国乘用车数据用于市场背景。',
    '围绕本案目标车型给出一至三条可由顾问执行的核实问题，列出每条问题所据的 evidence 编号。没有可引市场证据时 review_points 和 evidence 均用空数组。',
    '只返回一个 JSON 对象。下列格式中 <...> 表示待填内容：',
    '{"schema":"'+REPLY_SCHEMA+'","task_id":"'+task.task_id+'","break_even_units":<整辆>,',
    '"scenarios":{"base":{"units":<整辆>,"net_yuan":<元>},"downside":{"units":<整辆>,"net_yuan":<元>},"current":{"units":<整辆>,"net_yuan":<元>}},',
    '"evidence":[{"id":"<卡号>","metric":"<指标>","object":"<统计对象>","period":"<期间>","value":<数字>,"unit":"<单位>","source":"<报告>","locator":"<原文位置>"}],',
    '"review_points":[{"text":"<具体待核问题>","source_ids":["<卡号>"]}]}'
  ].join('\n');
}

function checkKeys(item,allowed,label) {
  const extra=Object.keys(item).filter(key=>!allowed.includes(key));
  if(extra.length)throw Error(label+'含有未约定的字段：'+extra[0]+'。请按本次提问词输出。');
}

function readReply(text) {
  if (typeof text!=='string'||!text.trim()) throw Error('请粘贴回传内容，或导入 JSON 文件。');
  if (encoder.encode(text).length>REPLY_LIMIT) throw Error('回传文件超过 2 MB，请保留结构化结果后再导入。');
  let value=text.replace(/^\uFEFF/,'').trim();
  const fenced=value.match(/^\x60{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}$/i);
  if(fenced) value=fenced[1].trim();
  let reply;
  try {reply=JSON.parse(value);} catch {throw Error('JSON 格式有误。请粘贴完整对象或一个 JSON 代码块。');}
  if(!object(reply)||reply.schema!==REPLY_SCHEMA) throw Error('回传格式不符，请按本次提问词输出 JSON。');
  return reply;
}

function expectedMoney(inputs,units) {
  const cents=Math.round(inputs.contribution_yuan_per_unit*100), cost=Math.round(inputs.cost_yuan*100);
  return Number(BigInt(cents)*BigInt(units)-BigInt(cost))/100;
}
function breakEven(inputs) {
  const per=BigInt(Math.round(inputs.contribution_yuan_per_unit*100)),cost=BigInt(Math.round(inputs.cost_yuan*100));
  return Number((cost+per-1n)/per);
}

/** A match verifies the declared fields against this task. Free text remains subject to human review. */
export function checkRaccoonReply(task,text) {
  const reply=readReply(text);
  if(!task||task.schema!==TASK_SCHEMA||!cleanText(reply.task_id)||reply.task_id!==task.task_id)
    throw Error('任务编号与当前委托不一致，请重新导出当前任务。');
  checkKeys(reply,['schema','task_id','break_even_units','scenarios','evidence','review_points'],'回传');
  const rows=[];
  function compare(group,label,expected,received) {
    const equal=typeof expected==='string'
      ?typeof received==='string'&&received.trim()===expected.trim()
      :typeof received==='number'&&Number.isFinite(received)&&expected===received;
    rows.push({group,label,expected,received:received===undefined?null:received,equal});
  }
  function problem(group,label,expected,received) {rows.push({group,label,expected,received,equal:false});}
  const a=task.financials;
  compare('财务','回本销量（辆）',breakEven(a),reply.break_even_units);
  if(!object(reply.scenarios)) throw Error('缺少 scenarios 情景对象。');
  for(const [id,label] of Object.entries(scenarios)) {
    const s=reply.scenarios[id];
    if(!object(s)) throw Error('缺少'+label+'情景。');
    checkKeys(s,['units','net_yuan'],label+'情景');
    compare('财务',label+'增量销量（辆）',a.units[id],s.units);
    compare('财务',label+'净贡献（元）',expectedMoney(a,a.units[id]),s.net_yuan);
  }
  for(const key of Object.keys(reply.scenarios)) if(!own(scenarios,key))
    problem('财务','额外情景','base、downside、current',key);
  if(!Array.isArray(reply.evidence)) throw Error('缺少 evidence 证据数组。');
  if(!Array.isArray(reply.review_points)||reply.review_points.length>12)throw Error('请提供 review_points 数组，最多 12 条。');
  const byId=new Map(task.evidence.map(c=>[c.id,c])),seen=new Set();
  for(const item of reply.evidence) {
    if(!object(item)||!cleanText(item.id)) throw Error('每条市场证据都需提供卡号 id。');
    checkKeys(item,['id',...Object.keys(evidenceFields)],'证据');
    if(seen.has(item.id)){problem('市场','重复卡号','每张卡引用一次',item.id);continue;}
    seen.add(item.id);
    const c=byId.get(item.id);
    if(!c){problem('市场','额外引用','本次可引用卡号',item.id);continue;}
    for(const [key,label] of Object.entries(evidenceFields)) compare(item.id,label,c[key],item[key]);
  }
  for(const id of byId.keys()) if(!seen.has(id))problem('市场','缺少证据',id,null);
  const review_points=reply.review_points.map(item=>{
    if(!object(item)||!cleanText(item.text)||item.text.trim().length>1000||!Array.isArray(item.source_ids)||
       !item.source_ids.length||item.source_ids.length>byId.size+1||!item.source_ids.every(cleanText))
      throw Error('核实问题需包含简短文字和至少一个引用卡号。没有可引证据时请传空数组。');
    checkKeys(item,['text','source_ids'],'核实问题');
    const ids=[...new Set(item.source_ids)];
    for(const id of ids)if(!byId.has(id)||!seen.has(id))problem('核实问题','引用卡号','本次回传中已核对的证据',id);
    return {text:item.text.trim(),source_ids:ids};
  });
  const differences=rows.filter(row=>!row.equal);
  return {
    schema:RECORD_SCHEMA,task_id:task.task_id,case_id:task.case_id,
    provenance:'用户导入的回传',raw_sha256:digest(encoder.encode(text)),status:differences.length?'different':'matched',
    rows,review_points,evidence:task.evidence.map(({id,metric,object,period,value,unit,source,locator})=>({id,metric,object,period,value,unit,source,locator})),
    human_review:'待人工复核'
  };
}
