// Parse one explicit delta. Absolute targets and questions without a delta
// continue through the ordinary scenario parser. No input is changed here.
const U='active_incremental_units', C='one_time_cost_yuan', P='contribution_per_unit_yuan';
const fields={
  [U]:/^(?:上市后)?(?:三年|3年)?(?:累计)?(?:增量销量|新增销量|增量辆数|增量|销量)$/,
  [C]:/^(?:一次性|改款|项目)?(?:报价|预算|投入|投资)(?:金额|额)?$/,
  [P]:/^(?:每|单)(?:辆|台|车)(?:增量|新增)?(?:净)?贡献$/
};
const names={[U]:'三年累计增量销量',[C]:'一次性投入',[P]:'单辆贡献'};
const refs={基准:'expected_incremental_units',下行:'downside_incremental_units',当前:U};
const digits='零一二三四五六七八九',max=BigInt(Number.MAX_SAFE_INTEGER);
const clarify=message=>({kind:'clarify',changes:{},message:message+' 当前试算未改变。'});
const none=()=>({kind:'none',changes:{},message:''});
const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2});

// Decimal arithmetic stays in integer vehicles or fen, including percentages.
// No rounding when the proposed change cannot be represented exactly.
function fraction(text){
  const parts=/^(\d{1,20})(?:\.(\d{1,20}))?$/.exec(text);
  if(!parts)return null;
  return [BigInt(parts[1]+(parts[2]||'')),10n**BigInt(parts[2]?.length||0)];
}
function scaled(value,scale){
  if(!Number.isFinite(value)||value<0)return null;
  const f=fraction(String(value));
  if(!f||f[0]*scale%f[1])return null;
  const n=f[0]*scale/f[1];
  return n<=max?n:null;
}
function readAmount(text){
  const m=/^(百分之)?(\d+(?:\.\d+)?|[零〇一二两三四五六七八九十])([亿万千百]?)(%|成|元(?:\/辆)?|辆|台|块钱?)?$/.exec(text);
  if(!m||m[1]&&(m[3]||m[4]))return null;
  const n=m[2].replace(/两/g,'二').replace(/〇/g,'零');
  const f=fraction(n==='十'?'10':digits.includes(n)?String(digits.indexOf(n)):n);
  const unit=m[1]?'%':m[4];
  if(!f||!unit||m[3]&&(unit==='%'||unit==='成'))return null;
  const factor=({百:100n,千:1000n,万:10000n,亿:100000000n})[m[3]]||1n;
  return {num:f[0]*factor,den:f[1],unit};
}

// Only a complete clause is eligible. In particular, do not extract the
// first number from a range, a negation, or a second scenario in the tail.
const delta=/(下调|上调|调低|调高|下降|上升|降低|提高|减少|增加|削减|追加|压缩|上涨|下跌|少卖|多卖|少售|多售|(?<![至最多])少|(?<![至最])多|降|升|涨|减|加)(?:了)?(?!到|至|为|成|了)(?=[+\-−负约近超大零〇一二两三四五六七八九十百半\d.])/;
const basis=/(?:相比|相较|较|比)?(基准|下行|当前|现在|本次)(?:情景|方案|估计|试算|值)?(?:相比)?/;
const tail=/[,。?!;]*(?:(?:后|之后|的话)?[,。?!;]*(?:项目)?(?:是否|还能|还|能否|会不会|可以|能)?(?:可行|回本|盈利|亏损|立项|推进|投|值得投|值得投入|改判|通过|怎么判断|怎么办|怎么样|建议如何变化|建议会变)?(?:吗|呢|么)?)[,。?!;]*$/;
export function parseRelative(text,raw){
  if(typeof text!=='string'||!raw?.assumptions)return null;
  const t=text.normalize('NFKC').replace(/\s+/g,'')
    .replace(/(?<![\d,])\d{1,3}(?:,\d{3})+(?!\d)/g,x=>x.replaceAll(',',''));
  const match=delta.exec(t);
  const market=/\bM\d{2,}|同比|环比|零售|批发|月报|市场|车市|统计口径|乘联会|报告|原文|出处|覆盖区间/i.test(t);
  if(market&&/降|升|调|增|减|涨|跌|[多少]卖|销量/.test(t))return none();
  if(!match)return null;
  if(t.length>1000)return clarify('请将变动写成一句简短的试算条件。');
  if(/(?:首年|总销量|年均|年度|每年|单月|全年|第一年|当月|现款|税后|折现|美元|港元|欧元|税率)/.test(t))
    return clarify('只支持上市后三年相对维持现款的累计增量和人民币未折现金额。');
  const [,verb]=match;
  // A bare "多卖" may describe the original comparison against the carryover
  // vehicle. Do not reinterpret it as another uplift without a stated basis.
  const prefix=t.slice(0,match.index).replace(/^(?:假如|假设|如果|若|请|试算一下|试算)?(?:把|将|让)?/,'');
  const ref=basis.exec(prefix),label=ref?.[1]||'当前';
  const sample=['基准','下行'].includes(label)?label:'当前';
  const target=prefix.replace(basis,'').replace(/^(?:的|再)/,'').replace(/(?:再|如果|假如|若)$/,'');
  const saleVerb=/[多少][卖售]/.test(verb);
  if(saleVerb&&!ref&&!target)return clarify('请说明相对哪一档增减，或直接写出三年累计增量销量。');
  const key=Object.keys(fields).find(k=>fields[k].test(target))||
    (!target&&ref&&(saleVerb||/[辆台]/.test(t.slice(match.index)))?U:null);
  if(!key||saleVerb&&key!==U||sample!=='当前'&&key!==U)
    return clarify('请只写一项变动。销量可相对基准、下行或当前试算，报价和单辆贡献按当前值调整。');
  const after=t.slice(match.index+match[0].length).replace(tail,'');
  const amount=readAmount(after);
  if(!amount)return clarify('请写清增减方向、一个非负数和单位。多项条件请逐项试算。');
  const {num,den,unit}=amount,rate=unit==='%'||unit==='成';
  if(!rate&&((key===U)!==/^(辆|台)$/.test(unit)||key!==P&&unit==='元/辆'))
    return clarify('销量请用辆，报价请用元，单辆贡献请用元/辆。也可明确填写变动百分比。');
  const a=raw.assumptions,scale=key===U?1n:100n;
  const base=scaled(a[key===U?refs[sample]:key],scale);
  if(base===null||scaled(a[key],scale)===null||key===P&&base===0n)
    return clarify('请先核实'+sample+'的'+names[key]+'，缺少可精确计算的基数。');
  if(rate&&base===0n&&num!==0n)return clarify('当前基数为零，请直接填写变动后的绝对值。');
  const numerator=num*(rate?base:scale),divisor=den*(unit==='%'?100n:unit==='成'?10n:1n);
  const up=/^(?:上调|调高|上升|提高|增加|追加|上涨|多卖|多售|多|升|涨|加)$/.test(verb);
  const unitName=key===U?'辆':key===P?'元/辆':'元';
  const show=x=>fmt(Number(x)/Number(scale))+' '+unitName;
  const from=names[key]+'按'+(sample==='当前'?'当前试算':sample+'估计')+'的 '+show(base)+' 计算';
  if(numerator%divisor)return clarify(from+'，计算结果'+(key===U?'不是整辆，请指定整数辆。':'无法精确到分，请指定明确金额。'));
  const diff=numerator/divisor,next=up?base+diff:base-diff;
  if(next<0n||key===P&&next===0n)return clarify(from+'，'+(key===P?'单辆贡献必须大于零。':'调整后不能小于零。'));
  const value=Number(next)/Number(scale);
  const per=key===P?next:scaled(a[P],100n);
  const cost=key===C?next:scaled(a[C],100n),goal=scaled(a.min_net_yuan??0,100n);
  const volumes=[key===U?next:scaled(a[U],1n),scaled(a[refs.基准],1n),scaled(a[refs.下行],1n)];
  if(scaled(value,scale)!==next||!per||cost===null||goal===null||cost+goal>max||
     volumes.some(n=>n===null||n*per>max))
    return clarify('请检查试算输入。金额和各情景贡献须在可精确到分的范围内。');
  if(value===a[key])return {...none(),recognized:{[key]:value}};
  const message=from+'，'+(up?'增加 ':'减少 ')+(rate?after+'（'+show(diff)+'）':show(diff))+'，拟采用 '+show(next)+'。其余假设保持不变。';
  return {kind:'proposal',changes:{[key]:value},message,relative:true,
    absoluteQuestion:names[key]+'改为 '+value+(key===U?' 辆':' 元')};
}
