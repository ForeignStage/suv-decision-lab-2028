import {decodeChinese} from './vendor/numbers/zh-number.mjs';
import {parseRelative} from './relative-scenario.js';
const C='one_time_cost_yuan',U='active_incremental_units',P='contribution_per_unit_yuan',G='min_net_yuan';
const names={[C]:'一次性投入',[U]:'三年累计增量销量',[P]:'单辆净贡献',[G]:'最低三年净贡献'};
const nun='零〇一二两三四五六七八九十百千万亿点';
const amountRe=new RegExp('[-−]?(?:\\d+(?:\\.\\d+)?(?:[亿万千百](?:\\d+(?:\\.\\d+)?[万千百]?)*)?|['+nun+']+)(?:人民币)?(?:元(?:[/／]辆)?|辆|台|块(?:钱)?|万)?','g');
const defs=new Map([
 [P,/单(?:辆|车|台)(?:新增|增量|净)?(?:净)?贡献|每(?:一)?(?:辆|台|车)(?:新增|增量|净)?(?:车)?(?:净)?贡献|每辆(?:多赚|毛利)/g],
 [G,/(?:最低|至少|目标|要求的?)?(?:三年|项目|累计)?(?:最低|目标)?净贡献(?:目标|门槛|要求)?|净收益目标|盈利门槛/g],
 [C,/(?:一次性|改款|项目)?(?:预算|投入|投资)(?:额|金额)?|(?:改款)?报价/g],
 [U,/(?:累计)?(?:增量销量|新增销量|增量辆数|销量|三年增量|多卖|多售)/g]
]);
function values(t){return [...t.matchAll(amountRe)].map(m=>({s:m[0],i:m.index,end:m.index+m[0].length})).filter(o=>{
 const rest=t.slice(o.end);if(/^[年月日次页%成级]/.test(rest)||['一','三'].includes(o.s)&&/^(?:次性|年|款|项)/.test(rest))return false;
 return /[\d亿万千百元辆台块]/.test(o.s)||o.s.length>1;
});}
function number(s){
 let n=s.replace(/人民币|元(?:[/／]辆)?|辆|台|块钱|块/g,'').replace(/两/g,'二').replace(/〇/g,'零');
 if(/[-−]/.test(n))return NaN;
 if(/[0-9]/.test(n)){
  let sum=0;const re=/(\d+(?:\.\d+)?)([亿万千百]?)/g;let consumed='',m;while((m=re.exec(n))){consumed+=m[0];sum+=Number(m[1])*({'亿':1e8,'万':1e4,'千':1e3,'百':100}[m[2]]||1);}
  return consumed===n?Math.round(sum*1000000)/1000000:NaN;
 }
 if(/[亿万千百][一二三四五六七八九]$/.test(n))return NaN; // 一万二 is ambiguous.
 if(n.includes('点')){const q=n.match(/^(.+点[零一二三四五六七八九]+)([亿万千百]?)$/);if(!q)return NaN;return Math.round(decodeChinese(q[1])*({'亿':1e8,'万':1e4,'千':1e3,'百':100}[q[2]]||1)*1000000)/1000000;}
 return Number(decodeChinese(n));
}
const none=()=>({kind:'none',changes:{},message:''});
const clarify=msg=>({kind:'clarify',changes:{},message:msg||'这组条件不能唯一换算。请分别写明一次性投入（元）、单辆贡献（元/辆）、三年增量销量（辆）或最低三年净贡献（元）。当前试算没有改变。'});
/** Reads proposals only. Never mutates a case or silently applies a constraint. */
export function parseScenario(input,raw){
 if(!raw?.assumptions||typeof input!=='string')return none();
 const relative=parseRelative(input,raw);if(relative)return relative;
 const t=input.normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?:\D|$))/g,'').replace(/\s/g,'').replace(/大于或等于|大于等于|≥/g,'至少').slice(0,3000)
  .replace(/^(?:按|按增量|按销量)(\d+(?:\.\d+)?万?[辆台])(?:测算|计算|算)?[,。]?(?=(?:还|能|会|值得|可以|是否|要|亏|赚|建议|净贡献|回本|立项|投))/,'三年增量销量改为$1,');
 if(!t)return none();
 const changed=/如果|假如|假设|若|调整|调[增降高低整]|上调|下调|提高|降低|从|改[为成到]|变[为成到]|降[为到至]|升[为到至]|增加|减少|压[低至到]|按|设为|至少|不低于|门槛|要求|须达|要达到|维持|预算为|投入为|销量为/;
 if(!/[\d零一二两三四五六七八九十百千万亿]/.test(t))return none();
 // Ordinary source questions about statistics are not budget changes.
 if(/(?:[a-z]{1,5}\d{2,6}|市场|零售|月报|车市扫描)/i.test(t)&&/全月|整月|月度|哪几天|时间段|统计期|期间|口径|部分月|覆盖|相加|相乘/.test(t)
    &&!/(?:投入|投资|预算|单[车辆]贡献|净贡献|增量销量|多卖|销量(?:改|降|调|设|升|变))/.test(t))return none();
 if(/同比|环比|市场零售|出处|来源|覆盖区间|原文|统计对象/.test(t)&&!/(?:投入|投资|预算|单[车辆]贡献|净贡献门槛)/.test(t))return none();
 if(![...defs.values()].some(re=>new RegExp(re.source).test(t))){
  if(/回本|亏|赚|立项|贡献|预算|改款|拨款/.test(t)&&values(t).some(x=>/[元辆台万亿]/.test(x.s)))return clarify();
  return none();
 }
 if(/全年销量|车型总销量|总销量|年均销量|单月销量|首年|第一年|第1年|一年(?:的|内|累计|销量)|五年|5年|四年|4年/.test(t)&&changed.test(t))return clarify('当前模型只支持上市后三年相对维持现款的累计增量。请先统一时期及对照。');
 if(/美元|欧元|美金|港币|折现|税后|所得税|增值税|税率|税费|通胀|残值|折旧|融资成本|现金流|内部收益率|净现值|\b(?:IRR|NPV)\b/i.test(t))return clarify('当前试算仅支持人民币三年未折现增量贡献。币种、税费或折现条件请另行确认。');
 if(/不要(?:改|调|降|升)|不(?:调|改)(?:整|为)|严格(?:高于|超过)|净贡献(?:必须|须|要)?(?:大于|超过)|二选一|分别按|或者|方案[甲乙AB]|不超过|不高于|上限为|最多为|[<>≤≥]/.test(t)&&changed.test(t))return clarify('这里包含否定、范围、上限或多种条件。请明确要试算的一组确定值；“最低净贡献”按大于等于判断。');
 let canonical=t.replace(/(至少(?:需要|达到|实现|获得|赚取|有)?|不低于|最低(?:要求)?|最少(?:要|有)?)([零一二两三四五六七八九十百千万亿点\d.]+(?:亿|万)?(?:元)?)(?:的)?(?:三年)?(?:项目)?净贡献/g,'最低净贡献至少$2');
 canonical=canonical.replace(/([零一二两三四五六七八九十百千万亿点\d.]+(?:元))(?:的)?(?:最低)?(?:三年|累计)?(?:最低)?净贡献(?:要求|门槛|目标)/g,'净贡献门槛为$1');
 canonical=canonical.replace(/([0-9.零一二两三四五六七八九十百千万亿点]+元)(?:的)?(?:一次性)?(投入|预算|报价)/g,'$2为$1').replace(/([0-9.零一二两三四五六七八九十百千万亿点]+辆)(?:的)?(?:三年)?(?:累计)?(?:增量销量|新增销量)/g,'增量销量为$1');
 const norm=canonical.replace(/(?:，|,)?(?:同时|并将|并且|且将|并把)/g,'，');
 const chunks=norm.split(/[，,。；;？！?!\n]/).filter(Boolean);
 const output={},used=new Set(),a=raw.assumptions;
 let economic=false,uncertain=false,explicitGoal=false;
 for(const chunk of chunks){
  const slots=[];
  for(const [key,re] of defs){for(const m of chunk.matchAll(new RegExp(re.source,'g'))){const j=m.index,e=j+m[0].length;if(slots.some(v=>j<v.end&&e>v.i))continue;slots.push({key,i:j,end:e});}}
  slots.sort((x,y)=>x.i-y.i);
  let taken=false;
  for(let j=0;j<slots.length;j++){
   const {key,i,end}=slots[j],stop=slots[j+1]?.i??chunk.length,part=chunk.slice(end,stop),pref=chunk.slice(0,i);
   if(key===G&&!/至少|门槛|要求|低于|起码|最低|目标|须达|要达到|不小于/.test(chunk.slice(Math.max(0,i-12),stop)))continue;
   const ns=values(part);
   if(key!==G&&/至少|不低于|最低|高于|低于|大于|小于|不超过|最多|上限|下限|门槛/.test(part)&&ns.length){uncertain=true;economic=true;continue;}
   const relative=part.match(/^(?:假如|如果)?(下调|上调|下降|上升|提高|降低|增加|减少|削减|追加|压缩)(?:了)?([0-9.]+)(%|亿?元|万元|万辆|辆|万|亿)(?![至到为])/);
   if(relative&&!/至|到|为/.test(part.slice(0,relative[0].length))){
    if(used.has(key)||key===G){economic=true;uncertain=true;continue;}
    const old=Number(a[key]??0),dir=/下调|下降|降低|减少|削减|压缩/.test(relative[1])?-1:1,unit=relative[3],n=Number(relative[2]),v=unit==='%'?old*(1+dir*n/100):old+dir*n*({'亿元':1e8,'万元':1e4,'万辆':1e4,'万':1e4,'亿':1e8}[unit]||1);
    if(!Number.isFinite(v)||v<0||key===P&&v<=0||key===U&&(unit.includes('元')||!Number.isInteger(v))||key!==U&&unit.includes('辆')||Math.abs(v-Math.round(v*100)/100)>1e-7||values(part.slice(relative[0].length)).length){economic=true;uncertain=true;continue;}
    output[key]=Math.round(v*100)/100;used.add(key);economic=true;taken=true;continue;
   }
   if(!ns.length){if(/%|[一二两三四五六七八九十\d]成/.test(part)){uncertain=true;economic=true;}continue;}
   if(key===G)explicitGoal=true;
   if(/[-−]\d|[~～]|[\d万亿千百万元辆台]至[\d零一二两三四五六七八九十]|[\d万元辆台]-[\d]|范围|区间|约为|大概|左右|大约|增加|减少|提高了|降低了|上涨|下降|[％%]|[一二两三四五六七八九十\d]成/.test(part)&&!/从.+(?:到|至)|(?:增加|减少|提高|降低|下降|上涨)(?:至|到|为)/.test(part)){economic=true;uncertain=true;continue;}
   let v;
   if(ns.length===1)v=ns[0];else if(ns.length===2&&/从|原为|原是|原本为|原先/.test(part.slice(0,ns[0].i))&&/到|至|改为|变为|降为/.test(part.slice(ns[0].end,ns[1].i)))v=ns[1];else{economic=true;uncertain=true;continue;}
   if(/^(?:年|月|日|%|成|倍)/.test(part.slice(v.end)))continue;
   if(!/[元块辆台万亿]/.test(v.s)){uncertain=true;economic=true;continue;}
   if(key===U&&/元|块/.test(v.s)||key!==U&&/辆|台/.test(v.s)&&!/元[/／]辆/.test(v.s)){uncertain=true;economic=true;continue;}
   const val=number(v.s);if(!Number.isFinite(val)||val<0||key===U&&!Number.isSafeInteger(val)||key===P&&val<=0||Math.abs(val-Math.round(val*100)/100)>1e-9){uncertain=true;economic=true;continue;}
   if(used.has(key)&&output[key]!==val){uncertain=true;economic=true;continue;}
   // A historical observation with no change/assignment language is not a what-if.
   if(!changed.test(t)&&!/元|辆|台|万|亿/.test(v.s))continue;
   output[key]=val;used.add(key);economic=true;taken=true;
  }
  if(!taken&&slots.length===0&&/[%％]|[一二两三四五六七八九十\d]成/.test(chunk)&&changed.test(t))uncertain=true;
  if(!taken&&slots.length===0&&values(chunk).some(v=>/[元辆台亿万]/.test(v.s))&&changed.test(t))uncertain=true;
 }
 if(uncertain&&economic)return clarify();
 if(!economic){return (changed.test(t)||/回本|亏损|净贡献|预算|投入|销量/.test(t))&&values(t).some(v=>/[元辆台]/.test(v.s))?clarify():none();}
 const changes=Object.fromEntries(Object.entries(output).filter(([k,v])=>v!==Number(a[k]??0)));
 if(!Object.keys(changes).length)return {...none(),recognized:output};
 return {kind:'proposal',changes,message:'拟采用'+Object.keys(changes).map(k=>names[k]).join('、')+'的新值。其余客户假设保持不变。'};
}
