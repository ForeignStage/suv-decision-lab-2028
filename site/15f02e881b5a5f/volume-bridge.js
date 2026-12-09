/* Three-year, model-level incremental volume worksheet. No DOM, network,
   persistence or mutable global state. Persist the inputs, not derived totals. */
export const VOLUME_BRIDGE_FORMAT='hengyan.volume-bridge';
export const VOLUME_BRIDGE_VERSION=1;
export const VOLUME_BRIDGE_COLUMNS=Object.freeze(['year','group','refresh_units','carryover_units','diversion_units','basis','source']);
export const VOLUME_BRIDGE_HEADERS=Object.freeze(['上市后年度','统计组','改款销量（辆）','维持现款销量（辆）','同系净分流（辆）','依据性质','来源与口径']);
export const VOLUME_BASIS_LABELS=Object.freeze({forecast:'预测',observed:'实绩',simulation:'模拟',mixed:'混合'});
// 3,000 bounded rows remain representable after CSV escaping or JSON formatting.
const MAX=BigInt(Number.MAX_SAFE_INTEGER),MAX_ROWS=3000,MAX_CHARS=16_000_000;
const ROOT_KEYS=['format','version','groups_disjoint','diversion_net','rows'];
const BASIS=Object.freeze({forecast:'forecast',预测:'forecast',经营预测:'forecast',客户预测:'forecast',observed:'observed',实绩:'observed',历史实绩:'observed',simulation:'simulation',模拟:'simulation',比赛模拟:'simulation',合成:'simulation',mixed:'mixed',混合:'mixed',混合依据:'mixed'});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const plain=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const norm=s=>String(s).normalize('NFKC').trim();
const groupKey=s=>norm(s).replace(/\s+/gu,'').toLowerCase();
const tidyText=s=>s.replace(/\r\n?/g,'\n').trim();
const label=(f)=>VOLUME_BRIDGE_HEADERS[VOLUME_BRIDGE_COLUMNS.indexOf(f)]||f;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const issue=(level,code,field,message,line)=>({level,code,field,...(line==null?{}:{line}),message:(line==null?'':'第 '+line+' 行：')+message});
function problem(i){const e=new Error(i.message);e.code=i.code;e.field=i.field;if(i.line!=null)e.line=i.line;e.issue=i;return e;}
function reject(code,field,message,line){throw problem(issue('error',code,field,message,line));}
function throwFirst(result){const first=result.issues.find(i=>i.level==='error');if(first)throw problem(first);return result.canonical;}
function uint(v,field,line){
  let n;
  if(typeof v==='number'){if(Number.isSafeInteger(v)&&v>=0)return v===0?0:v;}
  else if(typeof v==='string'){
    const s=norm(v);
    if(!s)reject('required',field,label(field)+'不能为空。确实没有时请填写 0。',line);
    if(s.length<=24&&/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)){n=BigInt(s.replace(/,/g,''));if(n<=MAX)return Number(n);}
  }
  reject('invalid_units',field,label(field)+'须为非负、安全范围内的整辆数，不接受小数、负数、科学计数法或“万辆”。',line);
}
function yearOf(v,line){
  if(typeof v==='number'&&[1,2,3].includes(v))return v;
  if(typeof v==='string'){const s=norm(v),m=s.match(/^(?:(?:上市后)?第)?(0?[123]|[一二三])年?$/);if(m)return ({一:1,二:2,三:3}[m[1]]||Number(m[1]));}
  reject('invalid_year','year','上市后年度只能为 1、2、3，分别对应上市后的连续三个年度。',line);
}
function requiredText(v,field,max,line){
  if(typeof v!=='string'||!v.trim())reject('required',field,label(field)+'不能为空。',line);
  if(v.length>max||/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/.test(v))reject('invalid_text',field,label(field)+'过长或含无法识别的字符。最多 '+max+' 个字符。',line);
  if(/^(?:[-—–?./\\]+|无|无来源|未知|暂无(?:依据|来源)?|待定|待补(?:充)?(?:来源|依据)?|tbd|n\/a|null|undefined)$/iu.test(norm(v)))reject('placeholder',field,label(field)+'仍是占位文字，请填写可辨认的实际内容。',line);
  return tidyText(v);
}
function canonicalRow(row,line){
  if(!plain(row))reject('invalid_row','rows','须提供含年度、统计组、三项销量和来源的记录。',line);
  const extra=Object.keys(row).find(k=>!VOLUME_BRIDGE_COLUMNS.includes(k));
  if(extra)reject('unknown_column',extra,'未识别字段“'+extra+'”。底稿不接收外填的计算结果。',line);
  const el=yearOf(row.year,line),group=requiredText(row.group,'group',100,line);
  const refresh=uint(row.refresh_units,'refresh_units',line),carry=uint(row.carryover_units,'carryover_units',line),div=uint(row.diversion_units,'diversion_units',line);
  if(div>refresh)reject('diversion_exceeds_sales','diversion_units','同系净分流不能超过同组改款销量。请核对车辆归属，以及是否重复扣减。',line);
  const b=typeof row.basis==='string'?norm(row.basis).toLowerCase():'';
  if(!own(BASIS,b))reject('invalid_basis','basis','依据性质请填“预测”“实绩”“模拟”或“混合”。',line);
  const source=requiredText(row.source,'source',2000,line);
  return {year:el,group,refresh_units:refresh,carryover_units:carry,diversion_units:div,basis:BASIS[b],source};
}
function net(r){return BigInt(r.refresh_units)-BigInt(r.carryover_units)-BigInt(r.diversion_units);}
/** Validate one row and compute its signed result. Throws on a malformed row. */
export function calculateVolumeRow(raw){const r=canonicalRow(raw);return {...r,net_units:Number(net(r))};}
const globalGroup=k=>/^(?:全(?:部|国|市场|区域|地区|渠道|项目|部市场|部地区|国市场|国全渠道)|总体|整体|总计|合计|汇总|单一市场|所有地区|all(?:markets?)?|grandtotal)(?:总计|合计|汇总)?$/.test(k.replace(/[()]/g,''))||/\((?:单一统计组|单一市场|全国合计)\)$/.test(k);
const baseGroup=k=>k.replace(/(?:组内)?(?:小计|合计|汇总|总计)$/,'').replace(/[\/>＞|｜·:：-]+$/u,'');
function overlap(rows){
  if(rows.length<2)return null;
  const all=rows.find(r=>globalGroup(groupKey(r.group)));
  if(all)return [all.group,rows.find(r=>r!==all).group];
  const map=new Map();
  for(const row of rows){const key=groupKey(row.group).replace(/[\/>＞|｜→:：]+/gu,'/'),base=baseGroup(key)||key;if(map.has(base))return [map.get(base),row.group];map.set(base,row.group);}
  for(const row of rows){const key=groupKey(row.group),segments=key.split(/[\/>＞|｜→:：]+/u);
    for(let i=1;i<segments.length;i++){const ancestor=segments.slice(0,i).join('/');if(map.has(ancestor))return [map.get(ancestor),row.group];}
    // Recognize literal prefix boundaries without assuming corporate regions
    // have standard geographic membership, or silently inferring a split.
    for(let i=1;i<key.length;i++)if(/[\/>＞|｜→:：]/u.test(key[i])&&map.has(key.slice(0,i)))return [map.get(key.slice(0,i)),row.group];
  }
  return null;
}
function sumRows(rows,where){
  const s={refresh_units:0n,carryover_units:0n,diversion_units:0n,net_units:0n};
  for(const r of rows){s.refresh_units+=BigInt(r.refresh_units);s.carryover_units+=BigInt(r.carryover_units);s.diversion_units+=BigInt(r.diversion_units);s.net_units+=net(r);}
  const bad=Object.keys(s).find(k=>s[k]>MAX||s[k]<-MAX);
  if(bad)reject('unsafe_total',bad,where+'的'+(bad==='net_units'?'净增量':label(bad))+'超过可精确表示的整辆范围，不能合计或应用。');
  return Object.fromEntries(Object.entries(s).map(([k,v])=>[k,Number(v)]));
}
function blank(){return {canonical:null,valid:false,complete:false,applicable:false,issues:[],row_results:[],by_year:[],totals:null,net_units:null,basis_counts:{forecast:0,observed:0,simulation:0,mixed:0}};}
function analyze(input,locations){
  const result=blank();
  try{
    if(!plain(input))reject('invalid_root','volume_bridge','请提供销量底稿对象。');
    if(input.format!==VOLUME_BRIDGE_FORMAT||input.version!==VOLUME_BRIDGE_VERSION)reject('unsupported_version','version','底稿格式须为 hengyan.volume-bridge，版本须为 1。');
    const unknown=Object.keys(input).find(k=>!ROOT_KEYS.includes(k));
    if(unknown)reject('unknown_field',unknown,'未识别顶层字段“'+unknown+'”。销量统一为整辆。');
    for(const k of ['groups_disjoint','diversion_net'])if(typeof input[k]!=='boolean')reject('invalid_confirmation',k,'口径确认字段 '+k+' 必须是布尔值 true 或 false。');
    if(!Array.isArray(input.rows)||input.rows.length>MAX_ROWS)reject('invalid_rows','rows','底稿 rows 须为数组，最多 '+MAX_ROWS+' 行。');
    const rows=[],seen=new Map(),firstLines=new Map();
    for(let i=0;i<input.rows.length;i++){
      const line=locations?.[i]??i+1;
      try{
        const r=canonicalRow(input.rows[i],line),key=JSON.stringify([r.year,groupKey(r.group)]);
        if(seen.has(key))reject('duplicate_year_group','group','第 '+r.year+' 年的统计组“'+r.group+'”与第 '+seen.get(key)+' 行重复；仅大小写或空白不同也视为同组。',line);
        seen.set(key,line);rows.push(r);firstLines.set(r,line);
      }catch(e){result.issues.push(e.issue||issue('error','invalid_row','rows','无法读取该行。',line));}
    }
    if(result.issues.length)return result;
    rows.sort((a,b)=>a.year-b.year||cmp(groupKey(a.group),groupKey(b.group))||cmp(a.group,b.group));
    const yearly=[1,2,3].map(y=>rows.filter(r=>r.year===y));
    for(const set of yearly){const bad=overlap(set);if(bad)result.issues.push(issue('error','overlapping_groups','group','第 '+set[0].year+' 年同时出现“'+bad[0]+'”和“'+bad[1]+'”。请删除合计行或覆盖明细的上级组，避免重复计数。',firstLines.get(set.find(r=>r.group===bad[1]))));}
    if(result.issues.length)return result;
    const byYear=yearly.filter(set=>set.length).map(set=>({year:set[0].year,row_count:set.length,...sumRows(set,'第 '+set[0].year+' 年')}));
    const totals=rows.length?sumRows(rows,'全表'):null;
    result.valid=true;result.canonical={format:VOLUME_BRIDGE_FORMAT,version:VOLUME_BRIDGE_VERSION,groups_disjoint:input.groups_disjoint,diversion_net:input.diversion_net,rows};
    result.row_results=rows.map(r=>({...r,net_units:Number(net(r))}));result.by_year=byYear;result.totals=totals;result.net_units=totals?.net_units??null;
    for(const r of rows)result.basis_counts[r.basis]++;
    const missing=[1,2,3].filter((_,i)=>!yearly[i].length);
    if(missing.length)result.issues.push(issue('block','missing_years','year','缺少上市后第 '+missing.join('、')+' 年。当前最多是已填行小计，不能作为完整三年销量。'));
    const universe=new Map(rows.map(r=>[groupKey(r.group),r.group]));
    const unequal=yearly.some(set=>set.length>0&&set.length!==universe.size);
    if(unequal){
      const detail=yearly.flatMap((set,i)=>{if(!set.length)return [];const have=new Set(set.map(r=>groupKey(r.group))),absent=[...universe].filter(([k])=>!have.has(k)).map(([,v])=>v);return absent.length?['第 '+(i+1)+' 年缺“'+absent.slice(0,5).join('、')+'”'+(absent.length>5?'等 '+absent.length+' 组':'')]:[];});
      result.issues.push(issue('block','inconsistent_groups','group','各年覆盖的统计组不一致：'+detail.join('；')+'。请用同一分组口径补齐，实际为零也须显式填写。'));
    }
    result.complete=!missing.length&&!unequal;
    if(!input.groups_disjoint)result.issues.push(issue('block','disjoint_unconfirmed','groups_disjoint','请确认各统计组不重叠，且未同时填入小计及其明细。'));
    if(!input.diversion_net)result.issues.push(issue('block','diversion_unconfirmed','diversion_net','请确认分流只包含前两列尚未扣过的同系销量。前两列已经扣除的部分不能再填一次。'));
    if(totals&&totals.net_units<0)result.issues.push(issue('block','negative_total','net_units','净增量合计为负，已原样保留。当前财务模型只接收非负累计增量，不能将其改为零后应用。'));
    const negative=result.row_results.filter(r=>r.net_units<0).length;
    if(negative)result.issues.push(issue('warning','negative_rows','net_units','有 '+negative+' 行净增量为负，已按负数参与合计。'));
    if(rows.some(r=>/^[A-Za-z]+\d{1,8}(?:[\s,，、/]+[A-Za-z]+\d{1,8})*$/.test(r.source)))result.issues.push(issue('warning','reference_only','source','部分来源仅列卡号。请复核统计对象、时期、对照及分流；市场卡本身不能证明目标车型的因果增量。'));
    if(result.basis_counts.observed||result.basis_counts.mixed)result.issues.push(issue('warning','counterfactual_review','basis','“实绩”或“混合”是填表者对输入依据的分类。请确认两方案的可比条件及分流归因，差额不会自动成为已经验证的改款效果。'));
    result.applicable=result.complete&&!result.issues.some(i=>i.level==='block'||i.level==='error');
  }catch(e){result.issues.push(e.issue||issue('error','invalid_input','volume_bridge','底稿格式无法读取。'));}
  return result;
}
/** Never throws for malformed business input. Partial totals are not three-year
 * forecasts. Arithmetic errors yield no totals; incomplete coverage is flagged. */
export function analyzeVolumeBridge(input){return analyze(input);}
export function normalizeVolumeBridge(input){return throwFirst(analyze(input));}
export function requireApplicableVolumeBridge(input){
  const v=analyze(input);if(!v.applicable)throw problem(v.issues.find(x=>x.level!=='warning')||issue('block','cannot_apply','volume_bridge','底稿不可应用。'));return v;
}

function decode(data){
  let s=data;
  if(data instanceof ArrayBuffer||data instanceof Uint8Array){
    if(data.byteLength>MAX_CHARS*4)reject('too_large','table','文件过大，请拆分资料后导入。');
    try{s=new TextDecoder('utf-8',{fatal:true}).decode(data);}catch{reject('encoding','table','无法按 UTF-8 解码，请另存为 UTF-8 CSV 或 TSV。');}
  }
  if(typeof s!=='string')reject('invalid_table','table','请输入 UTF-8 CSV、TSV 或粘贴文本。');
  if(s.length>MAX_CHARS||/[\u0000\uFFFD]/u.test(s))reject('invalid_table','table','表格过大或包含编码错误。请使用 UTF-8 文本，最多 '+MAX_CHARS+' 个字符。');
  return s.replace(/^\uFEFF/u,'').replace(/\r\n?/g,'\n');
}
function delimiterOf(d){if(d===','||d==='csv')return ',';if(d==='\t'||d==='tsv')return '\t';reject('delimiter','table','分隔符只能是逗号（CSV）或制表符（TSV）。');}
function sniff(s){
  const lead=s.match(/^(?:[ \t]*\n)*/u)?.[0].length||0;let quoted=false,comma=0,tab=0;
  for(let i=lead;i<s.length;i++){
    const c=s[i];if(c==='"'){if(quoted&&s[i+1]==='"')i++;else quoted=!quoted;continue;}if(quoted)continue;
    if(c==='\n')break;if(c===',')comma++;if(c==='\t')tab++;
  }
  if(comma&&tab)reject('delimiter','table','表头混用了逗号和制表符，请统一为一种七列表格。');
  if(!comma&&!tab)reject('delimiter','table','未找到七列表头。请从示例表头开始，使用逗号或制表符分隔。');
  return tab?'\t':',';
}
// Strict RFC 4180-style quoting, with tab as an optional delimiter. Fields
// are never evaluated. Errors report a physical line, including multiline
// quoted fields and CRLF input. Very long rows are rejected before expansion.
function scan(s,sep){
  const records=[];let fields=[],value='',line=1,start=1,quoted=false,after=false,touched=false;
  function pushField(){fields.push(value);if(fields.length>7)reject('column_count','table','列数大于 7。含逗号的数字或依据须用双引号包住。',start);value='';after=false;}
  function pushRow(){
    if(touched||fields.length||value.trim()){pushField();records.push({line:start,fields});if(records.length>MAX_ROWS+1)reject('too_many_rows','table','超过 '+MAX_ROWS+' 行。',start);}
    fields=[];value='';after=false;touched=false;
  }
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(quoted){
      if(c==='"'){if(s[i+1]==='"'){value+='"';i++;}else{quoted=false;after=true;}}
      else{value+=c;if(c==='\n')line++;}
      continue;
    }
    if(c===sep){touched=true;pushField();continue;}
    if(c==='\n'){pushRow();line++;start=line;continue;}
    if(after){if(c===' '||(sep!== '\t'&&c==='\t'))continue;reject('invalid_quoting','table','关闭引号后只能接分隔符或行尾。',line);}
    if(c==='"'){if(value.trim()!=='')reject('invalid_quoting','table','字段中出现未转义的双引号。字段内的引号应写为两个双引号。',line);value='';quoted=true;touched=true;}
    else value+=c;
  }
  if(quoted)reject('unclosed_quote','table','引号没有闭合，请检查跨行的来源或统计组。',start);
  pushRow();return records;
}
const sheetHeader='来源与口径（文本转义v1）';
const headerKey=s=>norm(s).replace(/\s+/g,'').toLowerCase();
const extraHeaders={year:['年度','上市后第几年'],group:['统计分组'],refresh_units:['改款销量','改款销量(辆)'],carryover_units:['维持现款销量','维持现款销量(辆)'],diversion_units:['同系净分流','同系净分流(辆)'],basis:['数据性质'],source:['来源','依据来源']};
// Prefix risky text cells, and mark the protocol in their header so a literal
// leading apostrophe in an external CSV is never silently stripped.
const sheetRisk=s=>/^\s*[=+\-@'＝＋－＠]/u.test(s);
export function parseVolumeTable(data,{delimiter='auto',groups_disjoint=false,diversion_net=false}={}){
  const s=decode(data),sep=delimiter==='auto'?sniff(s):delimiterOf(delimiter),records=scan(s,sep),header=records.shift();
  if(!header)reject('missing_header','table','缺少七列表头。');
  if(header.fields.length!==7)reject('column_count','table','表头必须有 7 列。',header.line);
  const escaped=header.fields.some(h=>headerKey(h)===headerKey(sheetHeader)),headers=header.fields.map(h=>{
    const k=headerKey(h);
    for(let i=0;i<7;i++){const f=VOLUME_BRIDGE_COLUMNS[i],aliases=[f,VOLUME_BRIDGE_HEADERS[i],...(extraHeaders[f]||[]),...(f==='source'?[sheetHeader]:[])];if(aliases.some(a=>headerKey(a)===k))return f;}
    reject('unknown_header','table','无法识别表头“'+String(h).slice(0,100)+'”。表头必须声明整辆，不能把“万辆”当成“辆”。',header.line);
  });
  if(new Set(headers).size!==7)reject('duplicate_header','table','有重复表头或缺失字段。',header.line);
  const rows=records.map(({fields,line})=>{
    if(fields.length!==7)reject('column_count','table','本行有 '+fields.length+' 列，预期 7 列。来源中的逗号或千位分隔符应放在成对双引号里。',line);
    const row={};headers.forEach((k,i)=>{let v=fields[i];if(escaped&&['source','group'].includes(k)&&v.startsWith("'")&&sheetRisk(v.slice(1)))v=v.slice(1);row[k]=v;});return row;
  });
  return throwFirst(analyze({format:VOLUME_BRIDGE_FORMAT,version:1,groups_disjoint,diversion_net,rows},records.map(r=>r.line)));
}
export function formatVolumeTable(input,{delimiter=',',bom=true}={}){
  const c=normalizeVolumeBridge(input),sep=delimiterOf(delimiter),risky=c.rows.some(r=>sheetRisk(r.group)||sheetRisk(r.source));
  const header=[...VOLUME_BRIDGE_HEADERS];if(risky)header[6]=sheetHeader;
  function encode(x){const s=String(x);return s.includes(sep)||/["\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
  const body=c.rows.map(r=>VOLUME_BRIDGE_COLUMNS.map(k=>k==='basis'?VOLUME_BASIS_LABELS[r.basis]:risky&&['source','group'].includes(k)&&sheetRisk(r[k])?"'"+r[k]:r[k]));
  return (bom?'\uFEFF':'')+[header,...body].map(row=>row.map(encode).join(sep)).join('\r\n')+'\r\n';
}
export function stringifyVolumeBridge(input){return JSON.stringify(normalizeVolumeBridge(input),null,2)+'\n';}
export function parseVolumeBridgeJSON(data){
  const s=decode(data);
  // All numbers in this schema are nonnegative integers. Inspect original
  // number lexemes before JSON.parse can round a decimal into a safe integer.
  const pieces=s.matchAll(/"(?:\\[\s\S]|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g);
  for(const hit of pieces){const x=hit[0];if(x.startsWith('"'))continue;
    if(!/^\d+$/.test(x)||x.length>16||BigInt(x)>MAX)reject('invalid_json_number','volume_bridge','JSON 数字须以安全范围内的非负十进制整数表示，不能从小数或指数形式近似取整。');}
  let obj;try{obj=JSON.parse(s);}catch{reject('invalid_json','volume_bridge','JSON 无法解析，请检查引号和逗号。');}return normalizeVolumeBridge(obj);
}
export function exampleVolumeBridge(){
  return {format:VOLUME_BRIDGE_FORMAT,version:1,groups_disjoint:false,diversion_net:false,rows:[
    {year:1,group:'目标市场（单一统计组）',refresh_units:36000,carryover_units:25000,diversion_units:1000,basis:'simulation',source:'演示试算表 / 第1年。改款与维持现款是同一统计组的两个方案，分流尚未扣过。'},
    {year:2,group:'目标市场（单一统计组）',refresh_units:40000,carryover_units:27000,diversion_units:1000,basis:'simulation',source:'演示试算表 / 第2年。该表只用于复算。'},
    {year:3,group:'目标市场（单一统计组）',refresh_units:43000,carryover_units:28000,diversion_units:1000,basis:'simulation',source:'演示试算表 / 第3年。销量均为合成数据，没有实际客户订单。'}
  ]};
}
