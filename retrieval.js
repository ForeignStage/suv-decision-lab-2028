import model from "./data/retrieval-model.js";

/** Offline retrieval. No network requests, prompts or model service. */
const termIndex = new Map(model.vocab.map((t, i) => [t, i]));
const clean = v => String(v ?? "").normalize("NFKC").toLowerCase();
function cal(s){
  const ds={〇:0,零:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};
  return clean(s).replace(/[〇零一二三四五六七八九]{4}(?=年)/g,t=>[...t].map(ch=>ds[ch]).join(""))
    .replace(/[一二两三四五六七八九十]{1,3}(?=月|日|号|天)/g,t=>{const a=t.split("十");return String(a.length===2?(ds[a[0]]||1)*10+(ds[a[1]]||0):ds[t]??t);});
}
const words = s => {
  const out = [];
  for (const w of clean(s).match(/[\u3400-\u9fff]+|[a-z]+|\d+(?:\.\d+)?/g) || []) {
    if (w.length > 1 && /[\u3400-\u9fff]/.test(w[0])) {
      for (let i=0; i<w.length-1; i++) out.push(w.slice(i,i+2));
    } else out.push(w);
  }
  return out;
};
function embed(w) {
  const counts=new Map(), v=new Float64Array(model.dimensions);
  for(const t of w) if(termIndex.has(t)) counts.set(t,(counts.get(t)||0)+1);
  for(const [t,n] of counts) {
    const idx=termIndex.get(t), factor=(1+Math.log(n))*model.idf[idx], row=model.projection[idx];
    for(let j=0;j<v.length;j++) v[j]+=factor*row[j];
  }
  const norm=Math.hypot(...v)||1;
  return v.map(el=>el/norm);
}
const dot=(a,b)=>a.reduce((acc,v,i)=>acc+v*b[i],0);
// Ranking proposes candidates. Typed compatibility decides whether a number
// answers a question. A high vector score never overrides a conflicting facet.
const U="unknown";
const regions=("呼和浩特 乌鲁木齐 克拉玛依 哈尔滨 石家庄 张家口 齐齐哈尔 张家界 连云港 盘锦 日照 舟山 佛山 泉州 银川 临沂 西宁 赤峰 鄂尔多斯 太原 大同 哈密 大庆 珠海 温州 嘉兴 金华 南通 盐城 徐州 无锡 常州 台州 绍兴 金昌 漳州 襄阳 宜昌 柳州 桂林 洛阳 遵义 唐山 保定 包头 湛江 烟台 威海 淮安 宿迁 泰州 南阳 邯郸 石嘴山 阿拉善盟 长沙 株洲 宁波 西安 兰州 大连 成都 重庆 昆明 贵阳 苏州 北京 上海 天津 广州 深圳 杭州 武汉 南京 郑州 合肥 济南 青岛 沈阳 长春 海口 三亚 福州 厦门 南宁 南昌 香港 澳门 新疆 内蒙古 广西 宁夏 西藏 黑龙江 吉林 辽宁 河北 河南 山东 山西 陕西 甘肃 青海 四川 贵州 云南 浙江 江苏 海南 江西 安徽 湖北 湖南 福建 广东 台湾 东北 华东 华南 华北 华中 西南 西北 全国").split(" ");
function regionOf(s){
  s=clean(s);let place="";
  for(const v of regions)if(s.includes(v)){place=v;break;}
  if(place)return place;
  const m=s.match(/(?:^|[\d年月日的在于问，,：:\s])([\u3400-\u9fff]{2,6})(?:省|市(?!场)|自治州|地区|大区|新区|县|区)(?=燃油|新能源|纯电|车辆|轿车|suv|市场|零售|批发|实际|的|在|[,，\s]|$)/);
  if(m&&!/目标|本地|项目|本次|哪个|报告/.test(m[1]))return m[1];
  return /全国|中国境内|全国范围|全中国/.test(s)?"全国":U;
}
function channelOf(s){
  s=clean(s);
  if(/批发|批售|批销量|渠道进货|经销商拿车|向经销商发货/.test(s))return "wholesale";
  if(/零售|终端销售|终端卖|终端实销|终端顾客|消费者买走|消费者购车/.test(s))return "retail";
  if(/交付|交车/.test(s))return "delivery";
  return U;
}
function factOf(s){
  s=clean(s).replace(/目标价[格位带]*|目标车型|目标客户|非[市销]场?预测/g,"");
  const target=/经营目标|销售目标|销量目标|零售目标|批发目标|交付目标|预算目标|计划(?:量|完成|达到|达成|销售|零售|批发|交付|增长)|目标(?:量|为|值|是多少)|(?:年度|月度|经营|销量|经营会|渠道)计划|目标计划|力争(?:完成|达到|销售)|^(?:第?[一二三四五六七八九十\d]+[.、)）章节]\s*)?(?:目标|计划)(?:表|汇总|明细|数据)?(?:\s*[:：]|$)/.test(s);
  const forecast=/预[测估计判期]|估计|预测值|销量预测|测算|展望|情景|模拟/.test(s);
  const actual=/实际|实绩|实销|已实现|已完成|财务快报|财务核实|历史观测|历史实绩|追溯实绩/.test(s);
  if([target,forecast,actual].filter(Boolean).length>1)return "mixed";
  return target?"target":forecast?"forecast":actual?"observed":U;
}
function kindOf(s,unit=""){
  s=clean(s);
  if(/同比|去年同期|上年同期|上年同月|去年同月/.test(s))return "yoy";
  if(/环比|上月|上个月/.test(s))return "mom";
  if(/渗透率|占比|份额|增长率|百分点|增速|降幅|增幅/.test(s)||/%|％|百分点/.test(unit))return "rate";
  if(/数量|销量|零售|批发|批售|交付|交车|进货|几辆|多少辆|多少台|卖出|卖了|买走|购车/.test(s)||/^(?:万)?辆$/.test(unit))return "volume";
  return U;
}
function bodyOf(s){s=clean(s);return /suv|运动型多用途/.test(s)?"suv":/mpv|多用途乘用车/.test(s)?"mpv":/轿车/.test(s)?"sedan":/所有车身|全部车身|全部车型|各类乘用车|乘用车/.test(s)?"all":U;}
function powerOf(s){s=clean(s);return /插电混|插混|phev/.test(s)?"phev":/增程|erev/.test(s)?"erev":/纯电|bev/.test(s)?"bev":/普通混合动力|普通混动|油电混|非插电混合|hev/.test(s)?"hybrid":/混动|混合动力/.test(s)?"hybrid_unspecified":/纯燃油/.test(s)?"ice":/燃油|烧油的车|油车|汽油车/.test(s)?"fuel":/新能源/.test(s)?"nev":/全部动力|所有动力|各种动力|乘用车整体|全国乘用车/.test(s)?"all":U;}
function priceOf(s){
 s=clean(s).replace(/[–—−～~]/g,"-");let p;
 if((p=s.match(/(\d+(?:\.\d+)?)\s*(?:万元?)?\s*(?:-|到|至)\s*(\d+(?:\.\d+)?)\s*万(?:元)?(?!辆)/)))return Number(p[1])+"-"+Number(p[2]);
 if((p=s.match(/(\d+(?:\.\d+)?)\s*万(?:元)?(以上|及以上|以下|及以下|以内)/)))return (/上/.test(p[2])?">=":"<=")+Number(p[1]);
 if((p=s.match(/(低于|低过|高于|超过|不超过|不低于)\s*(\d+(?:\.\d+)?)\s*万(?:元)?(?!辆)/)))return ({"低于":"<","低过":"<","高于":">","超过":">","不超过":"<=","不低于":">="}[p[1]])+Number(p[2]);
 if(/全价[位格]|所有价[位格]|全部价[位格]/.test(s))return "all";
 if((p=s.match(/(\d+(?:\.\d+)?)\s*万元?\s*(?:级|左右|附近|价位)/)))return "~"+Number(p[1]);
 return U;
}
const factAliases={"实际":"observed","实绩":"observed","历史":"observed","预测":"forecast","目标":"target","未定":"unknown"};
const explicit=(v,allowed,aliases={})=>allowed.includes(aliases[v]||v)?aliases[v]||v:U;
function choose(explicitV,detected,allowed,aliases={}){
 if(explicitV===undefined||explicitV===null||explicitV==="")return detected;
 return explicit(explicitV,allowed,aliases);
}
const histSource=s=>/月报|年报|监测|统计|分析|扫描|回顾|实绩|实际|观测|零售报表/.test(s);
// Document status is independent of what kind of figure was reported. An
// "observed" label must never reinstate a value the source has withdrawn.
function editorialText(x){
 return clean(x).replace(/(?:并?未|没有|无|不存在|未发现)(?:被|发生|发现)?(?:作废|撤回|撤销|误录|误报|错报|误植|错误)|核对无误|核实无误|确认无误/g,"")
   .replace(/(?:扣除|剔除|不含|排除|含)?(?:已)?(?:作废|撤回|撤销)(?:的)?(?:申请|订单|预约|预订)|(?:订单|申请|预约)(?:已)?(?:撤回|撤销|作废)/g,"");
}
const stale=/作废|废止|撤回|撤销|误录|误报|错报|误植|错录|错误值|原数有误|数据有误|数值有误|读数有误|数字有误|(?:该数|此数|原值|原稿|该值|上表)[^，,。；;]{0,6}有误|请勿引用|不得引用|勿再引用|不可引用|不予采信|停止引用|不再使用|废弃数据|并未(?:发生|达到|零售|售出|批发|交付)|(?:并非|不是|并未达到|未达到)\s*[+-]?\d/;
const revised=/更正(?:后|为|值|数据|结果)|更正如下|现(?:核定|确认为)|修(?:正|订)(?:后|为|值)|订正(?:后|为)|核准值|有效值|正确(?:值|数据|读数|实绩)|(?:复核后|核实后|实际)为|实为|应为|以此为准/;
const errata=/勘误|更正|修订|订正|待校正/;
const oldRef=/原报|原值|旧值|误录|误报|错报|原先记为|先前公布的|上版读数|上一版读数/;
const noteNumbers=/[+-]?\d+(?:,\d{3})*(?:\.\d+)?\s*(?:万辆|万台|辆|台|亿元|万元|元|%|个百分点)/g;
function figureTokens(s){
 return [...s.matchAll(noteNumbers)].map(x=>{
  const m=x[0].match(/^([+-]?\d[\d,]*(?:\.\d+)?)\s*(.*)$/),u=m[2].replace('台','辆');
  return {start:x.index,end:x.index+x[0].length,n:normalizedVal(Number(m[1].replace(/,/g,'')),u),family:family(u)};
 });
}
function editorialLine(card,x){
 const s=editorialText(x);
 if(!s||!(stale.test(s)||errata.test(s)||oldRef.test(s)||revised.test(s)))return '';
 const val=normalizedVal(card.value,String(card.unit||'').replace('台','辆')), fam=family(String(card.unit||'').replace('台','辆'));
 const parts=s.split(/[。;；\n!?]/),marks=[];
 for(const [k,part] of parts.entries()){
  const nums=figureTokens(part);
  for(let i=0;i<nums.length;i++){
   const n=nums[i];if(n.family!==fam||Math.abs(Math.abs(n.n)-Math.abs(val))>1e-7)continue;
   let l=part.slice(i?nums[i-1].end:0,n.start),r=part.slice(n.end,nums[i+1]?.start??part.length);const next=nums[i+1];
   // A different explicitly named measure starts its own claim, including
   // when its predecessor carried a parenthesized withdrawal.
   const separate=/[,，][^,，()]{0,34}(?:零售|批发|交付|同比|环比)/;
   if(i&&separate.test(l))l=l.slice(l.search(separate)+1);
   if(next&&separate.test(r))r=r.slice(0,r.search(separate));
   const follow=parts[k+1]||'',note=(!next&&/^\s*(?:以上|上述|该项|该数|此数|该值|该条|本数据|此项|前述)/.test(follow)&&!figureTokens(follow).length)?follow:'';
   const specificallyCorrect=revised.test(l)||/^\s*[(（]?(?:更正后|修订后|有效值|核定值|现行值)/.test(r);
   const tail=specificallyCorrect?(r+note).replace(/(?:原值|旧值|原读数|旧读数|旧数据|上版数字)[^,。;]{0,8}?(?:作废|撤回|撤销|误录)/g,''):r+note;
   if(stale.test(tail)||next?.family===fam&&revised.test(r)&&!/(?:零售|批发|交付|同比|环比|份额|累计)/.test(r))marks.push('withdrawn');
   else if(revised.test(l)||/^\s*[（(]?(?:经核实[，,]?)?以此为准/.test(r))marks.push('corrected');
   else if(stale.test(l)||oldRef.test(l)&&errata.test(s))marks.push('withdrawn');
   else if(errata.test(part))marks.push('correction_pending');
  }
 }
 if(marks.includes('withdrawn')&&marks.includes('corrected'))return 'correction_pending';
 if(marks.includes('withdrawn'))return 'withdrawn';
 if(marks.includes('corrected'))return 'corrected';
 if(marks.includes('correction_pending'))return 'correction_pending';
 // A free-standing provenance note may explicitly withdraw the figure
 // without repeating it. Do not borrow another numbered clause's status.
 return !figureTokens(s).length&&stale.test(s)?'withdrawn':'';
}
export function citationStatus(card={}){
 if(card.citation_status==='withdrawn'||card.citation_status==='correction_pending')return card.citation_status;
 const status=editorialText(card.status),section=editorialText(card.section),report=editorialText(card.report);
 if(stale.test(status))return 'withdrawn';
 const raw=editorialLine(card,card.source_text),quote=editorialLine(card,card.quote),text=raw||quote;
 if(text==='withdrawn'||text==='correction_pending')return text;
 if(stale.test(section)&&!revised.test(section)||stale.test(report)&&!revised.test(report)&&!errata.test(report))return 'withdrawn';
 if(text==='corrected'||revised.test(section))return 'usable';
 if(errata.test(section)||errata.test(report)||errata.test(status))return 'correction_pending';
 return 'usable';
}
export function evidenceFacets(c={}){
 const metric=String(c.metric||""), obj=String(c.object||""),measure=String(c.measure||""),section=String(c.section||""), heading=section+" "+String(c.report||""),source=String(c.quote||"");
 const local=[obj,metric].join(" "),f0=factOf(source), f1=factOf(section), f2=factOf(c.report||""),f3=factOf(metric);
 const inferred=[f3,f0,f1,f2].find(v=>v!==U)||(histSource(heading)&&kindOf(metric,c.unit)!==U?"observed":U);
 let fact=choose(c.fact_type,inferred,["observed","forecast","target","unknown"],factAliases);
 // An explicit optimistic label cannot turn a forecast line into historical evidence.
 if(fact==="mixed"||(fact==="observed"&&[f3,f0].some(v=>["forecast","target","mixed"].includes(v)))||
    (fact==="observed"&&f0===U&&f3!== "observed"&&["forecast","target","mixed"].includes(f1!==U?f1:f2)))fact=U;
 const citation=citationStatus(c);if(citation!=='usable')fact=U;
 const reg=regionOf(local),b=bodyOf(local),p=powerOf(local);
 const pk=c.period_kind||(/部分月/.test(c.period)?"部分月":/整月|全月/.test(c.period)?"整月":/年内累计|多月累计|年度|周度/.exec(c.period||"")?.[0]||U);
 return {citation_status:citation,region:c.region?String(c.region):reg!==U?reg:regionOf(section),
 channel:choose(c.channel,channelOf(measure+" "+metric),["retail","wholesale","delivery","unknown"],{零售:"retail",批发:"wholesale",交付:"delivery"}),
 fact_type:fact,metric_kind:choose(c.metric_kind,kindOf(measure||metric,c.unit),["volume","yoy","mom","rate","unknown"]),
 body_type:choose(c.body_type,b,["all","suv","sedan","mpv","unknown"]),
 powertrain:choose(c.powertrain,p,["all","fuel","ice","nev","bev","phev","erev","hybrid","hybrid_unspecified","unknown"]),
 price_band:c.price_band?String(c.price_band):priceOf(local)!==U?priceOf(local):priceOf(section),
 section,section_locator:String(c.section_locator||""),period_kind:pk};
}
export const isHistoricalEvidence=c=>evidenceFacets(c).fact_type==="observed";
const normalizedVal=(n,u)=>n*({"万辆":10000,"亿元":1e8,"万元":10000}[u]||1);
const family=u=>(/辆$/.test(u)?"辆":/元$/.test(u)?"元":u);
function refAmounts(q){return [...q.matchAll(/(下降|减少|增长|上升|[+-])?\s*(\d+(?:\.\d+)?)\s*(万辆|辆|%|亿元|万元|元)/g)]
 .map(z=>({n:Number(z[2])*(/下降|减少|-/.test(z[1]||"")?-1:1),unit:z[3],signed:!!z[1]}));}
function valMatch(refs,c){return Number.isFinite(c.value)&&refs.some(r=>family(r.unit)===family(c.unit)&&(r.signed?Math.abs(normalizedVal(r.n,r.unit)-normalizedVal(c.value,c.unit))<1e-6:Math.abs(Math.abs(normalizedVal(r.n,r.unit))-Math.abs(normalizedVal(c.value,c.unit)))<1e-6));}
const months=s=>[...cal(s).matchAll(/(?:\d{4}[-./年]\s*)?(1[0-2]|0?[1-9])\s*月|(?:19|20)\d\d[-./](1[0-2]|0?[1-9])(?=[^\d]|$)/g)].map(x=>Number(x[1]||x[2]));
function spanOf(s){
 s=cal(s).replace(/[–—−～~]/g,"-");let m;
 if((m=s.match(/(?:\d{4}-)?(\d{1,2})-(\d{1,2})\s*(?:至|到)\s*(?:\d{4}-)?(\d{1,2})-(\d{1,2})/)))return [+m[1],+m[2],+m[3],+m[4]];
 if((m=s.match(/(\d{1,2})月\s*(\d{1,2})日?\s*(?:-|至|到)\s*(?:(\d{1,2})月)?\s*(\d{1,2})日/)))return [+m[1],+m[2],+(m[3]||m[1]),+m[4]];
 if((m=s.match(/前\s*(\d{1,2}|十八|十二|十五|十|二十)\s*[天日]/))){const n=Number(m[1])||({"十八":18,"十二":12,"十五":15,"十":10,"二十":20})[m[1]];return [0,1,0,n];}
 return null;
}
const withUnknown=(a,b)=>a!==U&&a!==b;
// Unknown names are not a wildcard. Preserve a leading unparsed location,
// company or model qualifier and require the same literal in source scope.
function specificTerms(q){
 let s=q.replace(/^(?:请问|请查|查询|核对|我想知道|请告诉我|告诉我|想查|查一下|查找|我想查|请提供|请给出|关于|在|按)*/,"");
 s=s.replace(/(?:19|20)?\d{1,4}\s*[年./-]\s*\d{1,2}(?:月)?(?:\s*\d{1,2}日?\s*[-–至到]\s*(?:\d{1,2}月)?\d{1,2}日)?/g," ").replace(/(?:\d{1,2})月(?:第[一二三四五六\d]+周|上旬|中旬|下旬)?/g," ");
 for(const r of regions)s=s.split(r).join(" ");
 s=s.replace(/\d+(?:\.\d+)?(?:万?元)?\s*[-～~至到]\s*\d+(?:\.\d+)?万?元?/g," ").replace(/(?:超过|低于|高于|不超过)?\d+(?:\.\d+)?万元?(?:以上|以下|以内)?/g," ");
 const m=s.match(/(?:^|[\s，,：:])([\u3400-\u9fff]{2,15}?)(?=\s*(?:油车|燃油|纯燃油|纯电|插电|新能源|混合动力|suv|mpv|轿车|乘用车|实际零售|实际批发|终端零售|零售|批发|交付))/);
 if(!m)return [];
 const t=m[1].replace(/(?:全国|国内|终端|厂商|厂家|整体|所有|全部|全价位|全月|整月|前半月|下半月|消费者|请问|国内市场|当地|地区|本地|市场|全体|实际|预计|预测|估计|销量|累计|经营目标|上月|同比|环比|数量|部分月|车市扫描|我国|分别|前十八天|前十八日|的|上旬|下旬|中旬|纯燃油|燃油|油车|烧油的车|汽油车|新能源|纯电|插电混动|插混|普通混动|增程|全部动力|轿车|乘用车|全省|全市|本月|年度|全年|截至|年初至今|同期)/g,"");
 return t.length>=2?[t]:[];
}
const names={region:"地区",channel:"零售／批发／交付口径",fact_type:"实绩／预测／目标",metric_kind:"数量／同比／环比",body_type:"车身类别",powertrain:"动力类型",price_band:"价格区间",period:"覆盖期间",basis:"原文",unit:"数值或单位",object:"对象或统计范围",other:"所问业务指标",direction:"增长或下降方向",editorial:"可引用的现行记录（原文撤回或勘误待核）"};
function quarterOf(q){const x=cal(q).match(/(?:第?([一二三四1-4])季度|q([1-4]))/);return x?String(({一:1,二:2,三:3,四:4})[x[1]]||x[1]||x[2]):"";}
function askScope(q){
 const b=bodyOf(q), p=powerOf(q),year=(q.match(/(?:19|20)\d{2}(?=\s*年|[-/.]\d)/)||[])[0],mm=months(q),span=spanOf(q);
 const periodWord=(q.match(/上旬|中旬|下旬|第[一二三四五六七八九\d]+周/)||[])[0]||"";
 const qt=quarterOf(q),half=/上半年|下半年/.exec(q)?.[0]||"",multi=/\d{1,2}月?\s*[-—–至到]\s*\d{1,2}月/.test(q);
 const pk=span||/部分月|半月|旬报|月内快报|车市扫描/.test(q)?"部分月":qt||/季度/.test(q)?"季度":half?"半年":/全年|整年|年度/.test(q)?"全年":multi||/累计|年初至今/.test(q)?"累计":/整月|全月|完整自然月/.test(q)?"整月":mm.length&&!periodWord?"整月":U;
 let fact=factOf(q);if(fact==="mixed")fact=U;
 const channel=channelOf(q),kind=kindOf(q),isMeasure=kind!==U||/多少钱|多少|有没有销量|成交量/.test(q);
 const basis=/出处|来源|哪来|来自|原文|哪里|核对哪个/.test(q),refs=refAmounts(q);
 const ids=[...q.matchAll(/(?:^|[^a-z\d])(u[a-f\d]{8}(?:-\d+)?|[a-z]{1,5}\d{2,6})(?=$|[^a-z\d])/g)].map(x=>x[1]);
 const genericDecision=/是否值得|值得(?:预算)?投入|值得立项|回本|盈亏平衡|改款.*(?:建议|预算|立项|机会)|证明.*(?:增量|多卖)|目标车型.*(?:增量|预测|多卖|能卖)/.test(q);
 const broad=/相关资料|哪些证据|列出|分别|对比|比较|各自|各地区|各月|哪些数据/.test(q);
 const terms=isMeasure&&!basis?specificTerms(q):[];
 return {region:regionOf(q),channel,fact_type:fact!==U?fact:isMeasure&&!basis&&!/^(?:同比|环比|零售|批发|交付)$/.test(q)?"observed":U,metric_kind:isMeasure?kind:U,body_type:b,powertrain:p,price_band:priceOf(q),
 year,mm,span,periodWord,pk,qt,half,strictYear:!!year&&!mm.length&&!qt&&!half&&!span&&!periodWord&&pk===U&&isMeasure&&!basis&&!broad,
 other:q.match(/日均|月均|周均|均价|渗透率|份额|占比|出口|上牌|订单|退订|转化率|库存|新增客户|增量销量/g)||[],
 direction:/同比(?:下降|下跌|减少)|环比(?:下降|下跌|减少)/.test(q)?-1:/同比(?:增长|上升|增加)(?!率)|环比(?:增长|上升|增加)(?!率)/.test(q)?1:0,
 unpriced:/目标价[位格]|同价位|特定价位/.test(q)&&priceOf(q)===U,isMeasure,basis,refs,ids,genericDecision,broad,terms,one:isMeasure&&!broad&&/多少|几辆|几万|数值是|达到几/.test(q)};
}
function reasons(s,c,f){
 const out=[];
 for(const k of ["region","channel","fact_type","metric_kind","body_type","powertrain","price_band"])if(withUnknown(s[k],f[k]))out.push(k);
 if(s.terms.length){const observed=clean([c.object,c.metric,c.region,f.region===U?c.section:""].join(" "));if(s.terms.some(t=>!observed.includes(t)))out.push("object");}
 if(s.isMeasure&&!s.broad&&!s.basis&&!s.ids.length){
  if(s.price_band===U&&f.price_band!==U&&f.price_band!=="all"&&(s.one||s.region!==U))out.push("price_band");
  if(s.body_type!==U&&s.powertrain===U&&![U,"all"].includes(f.powertrain))out.push("powertrain");
  if(s.powertrain!==U&&s.body_type===U&&![U,"all"].includes(f.body_type))out.push("body_type");
 }
 // National aggregate quantities cannot be supplied by a single segment.
 if(s.region==="全国" && s.isMeasure && !s.broad && (s.body_type==="all"&&f.body_type!=="all"||s.powertrain==="all"&&f.powertrain!=="all"))out.push("object");
 const p=clean(c.period),cm=months(p);
 if(s.strictYear&&f.period_kind!=="全年"||s.qt&&s.qt!==quarterOf(p)||s.half&&!p.includes(s.half))out.push("period");
 if(s.unpriced)out.push("price_band");
 if(s.other.some(term=>!clean([c.metric,c.measure].join(" ")).includes(term)))out.push("other");
 if(s.direction&&["yoy","mom"].includes(f.metric_kind)&&Math.sign(c.value)!==s.direction)out.push("direction");
 if(s.year&&!p.includes(s.year)||s.mm.length&&!s.mm.every(n=>cm.includes(n))||s.pk!==U&&!(s.pk==="累计"?/累计/.test(f.period_kind):s.pk===f.period_kind)||
 s.periodWord&&!p.includes(s.periodWord))out.push("period");
 if(s.span){const a=spanOf(p);if(!a||s.span.some((n,i)=>n&&n!==a[i]))out.push("period");}
 if(s.basis&&s.refs.length&&!valMatch(s.refs,c))out.push("unit");
 if(c.excluded===true||!Number.isFinite(c.value))out.push("basis");
 if(f.citation_status!=='usable')out.push('editorial');
 return [...new Set(out)];
}
function scoreAll(q,cards,s){
 const aliases=[[/买走|终端.*买|消费者购车/,"终端零售量"],[/上年同月|去年同月|上年同期|去年同期/,"同比增速"],[/上月相比|上月同期|上个月比较/,"环比增速"],[/油车|汽油车/,"燃油乘用车"],[/前十八|前18/,"部分月"],[/渠道进货|经销商拿车/,"厂商批发量"]].filter(([r])=>r.test(q)).map(x=>x[1]);
 const qw=words([q,...aliases].join(" ")),qs=new Set(qw),qv=embed(qw),res=[];
 for(const c of cards.filter(c=>c&&typeof c==="object")){
  const f=evidenceFacets(c),t=[c.id,c.report,c.metric,c.period,c.object,c.measure,c.quote,c.section,c.keywords,f.region].filter(Boolean).join(" "),w=words(t),set=new Set(w);
  let den=0,com=0;for(const v of qs){const wt=(v.length===1?.35:1)*(termIndex.has(v)?model.idf[termIndex.get(v)]:2);den+=wt;if(set.has(v))com+=wt;}
  const l=den?com/den:0,sim=Math.max(0,dot(qv,embed(w))),id=s.ids.includes(clean(c.id)),val=valMatch(s.refs,c);
  const matched=["region","channel","metric_kind","body_type","powertrain","price_band"].filter(k=>s[k]!==U&&s[k]===f[k]).length;
  const score=id?1:Math.min(.995,.45*l+.37*sim+.04*Math.min(matched,4)+(s.genericDecision ? .22 : 0)+(val?.45:0));
  if(id||val||score>=.14&&(l>=.035||sim>=.4||matched>=2||s.genericDecision))res.push({card:c,score:+score.toFixed(4),f,id,miss:reasons(s,c,f)});
 }
 return res.sort((a,b)=>b.score-a.score||String(a.card.id).localeCompare(String(b.card.id)));
}
const listed=x=>({card:x.card,score:x.score});
function signals(c,f){
 return JSON.stringify([clean(c.period).replace(/\s+/g,""),f.region,f.channel,f.fact_type,f.metric_kind,f.body_type,f.powertrain,f.price_band,clean(c.object||c.metric).replace(/实际|实绩|预测|预估|计划|目标/g,""),family(c.unit)]);
}
export async function askEvidence(question,cards){
 const q=cal(question).trim().slice(0,2000);
 if(!q||!Array.isArray(cards)||!cards.length)return {status:"insufficient",matches:[],related:[],reason:"没有可检索的问题或已选资料。"};
 const s=askScope(q),rank=scoreAll(q,cards,s);
 const badContext=s.genericDecision&&!s.ids.length;
 const genericOffTopic=!s.ids.length&&!s.basis&&!s.isMeasure&&!s.genericDecision&&!/车市|市场|销售|行业|需求|证据|扫描|月报|走势|报告/.test(q);
 if(genericOffTopic)return {status:"insufficient",matches:[],related:[],reason:"问题超出当前汽车市场证据范围。"};
 const pool=s.ids.length?rank.filter(x=>x.id):rank;
 const pass=badContext?[]:pool.filter(x=>!x.miss.length);
 // Never report a successful comparison when only one requested source is available.
 const ids=[...new Set(s.ids)];
 if(ids.length>1){
   const missing=ids.filter(id=>!pool.some(v=>clean(v.card.id)===id));
   if(missing.length)return {status:"insufficient",matches:[],related:pass.slice(0,4).map(listed),
     missingIds:missing,reason:"还缺 "+missing.map(id=>id.toUpperCase()).join("、")+"，请先补齐指定资料再比较。"};
   const valid=pool.filter(v=>!v.miss.includes('editorial')&&v.f.fact_type==='observed');
   if(/相乘|乘以|交叉|推算|燃油\s*suv/i.test(q)&&valid.some(v=>v.f.powertrain==='fuel'&&v.f.body_type==='all')&&valid.some(v=>v.f.powertrain==='all'&&v.f.body_type==='suv')&&valid.length===2)
     return {status:"insufficient",incompatible:true,matches:[],related:valid.map(listed),reason:"燃油乘用车按动力汇总，SUV 按车身汇总。两项不能相乘推算燃油 SUV。请补充交叉统计。"};
   if(ids.some(id=>!pass.some(v=>clean(v.card.id)===id)))return {status:"insufficient",matches:[],
     related:pool.filter(v=>!v.miss.includes('editorial')).slice(0,4).map(listed),
     reason:"指定资料并非全部符合所问条件，不能只凭其中一条作答。请核对期间、指标与引用状态。"};
   const scopes=pass.map(v=>v.f);
   if(/相加|合计|加在一起|求和|叠加|环比|能否比较|可以比较|可比/.test(q)&&scopes.some(f=>f.period_kind==='部分月')&&scopes.some(f=>f.period_kind==='整月'))
     return {status:"insufficient",incompatible:true,matches:[],related:pass.slice(0,4).map(listed),reason:"部分月和整月的窗口不同。同一月份的整月数已包含月内读数，不能相加，也不能直接计算环比。"};
 }
 if(ids.length===1&&!pass.length&&pool.length===1&&pool[0].miss.length===1&&pool[0].miss[0]==='period'&&pool[0].f.period_kind==='部分月'&&/整月|全月/.test(q)){
   const c=pool[0].card;
   return {status:"insufficient",incompatible:true,matches:[],related:[listed(pool[0])],reason:c.id+" 仅覆盖 "+c.period+"。不能当作整月销量或按天数直接外推，请另查对应月份的月报。"};
 }
 const related=pool.filter(x=>!pass.includes(x)||badContext).slice(0,4).map(listed);
 if(!pass.length){
   const mismatch=[...new Set(pool.slice(0,3).flatMap(x=>x.miss))].map(k=>names[k]);
   return {status:"insufficient",matches:[],related,reason:badContext?"核实车型增量需现款对照；立项与回本见客户试算。":s.ids.length&&!pool.length?"已选资料未包含所问卡号。":mismatch.length?"未找到同时符合"+mismatch.join("、")+"的直接证据。":"已选资料没有足以回答此问题的证据。"};
 }
 const buckets=new Map();for(const v of pass){const k=signals(v.card,v.f);if(!buckets.has(k))buckets.set(k,new Set());buckets.get(k).add(normalizedVal(v.card.value,v.card.unit).toPrecision(12));}
 const conflicting=[...buckets.values()].some(v=>v.size>1);
 if(conflicting||s.one&&!s.ids.length&&buckets.size>1){
  return {status:"ambiguous",matches:[],related:pass.slice(0,6).map(listed),reason:conflicting?"同一口径存在不同数值，请核对原始记录后再引用。":"匹配到多种口径。请指定地区、时期、车型或指标。"};
 }
 return {status:"supported",matches:pass.map(listed),related,reason:"已找到符合口径的原始记录。"};
}
// Old API for ranked browsing. It must not turn incompatible evidence into a
// numeric answer. Broad topic browsing can still list explicitly scoped cards.
export async function searchEvidence(question,cards){
 const found=await askEvidence(question,cards);if(found.status==="supported")return found.matches;
 const q=clean(question);
 if(askScope(q).genericDecision&&!/多少|几辆|证明/.test(q))return found.related;
 return [];
}

const DIG="(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?";
const amountPat=new RegExp("^(?:市场)?(终端零售|终端销售|终端售出|厂商批售|批售|零售|批发|交付)(?:总?销量|总量|量)?(?:实际|目标|预测|预计|估计|计划)?(?:更正后?为|修订后?为|修正为|核定为|确认为|为|达到|达|约为|共计|为约)?\\s*("+DIG+")\\s*(万辆|辆)(?![\\u4e00-\\u9fff]*日均)");
const amendPat=new RegExp("^(?:[\\s(（:：]*)(?:(?:现|经核实|经复核)\\s*)?(?:更正后?为|修正为|订正为|核定为|修订后?为|核实后为|复核后为|实际为|实为|应为|正确值(?:为|是|[:：])|有效值(?:为|是|[:：]))\\s*(下降|增长|[+-])?\\s*("+DIG+")\\s*(万辆|辆|%)");
const growthPat=new RegExp("^(同比(?:去年(?:\\d{1,2}月)?同期)?|环比|较上月同期|较去年同期|较上年同期|较上年同月)\\s*(?:计划|预计|实际|为|约)?\\s*(下降|减少|下跌|下滑|降低|增长|增加|上升|上涨|提升|[+-])?\\s*("+DIG+")\\s*%(?!点)");
const channelPattern=/(?:市场)?(终端零售|终端销售|终端售出|厂商批售|批售|零售|批发|交付)(?!占比|渗透率|份额)/;
const upOrDown=dir=>/下降|减少|下跌|下滑|降低|-/.test(dir||"")?-1:1;
function slug(s) { let h=2166136261; for(const c of s) h=Math.imul(h^c.charCodeAt(0),16777619); return (h>>>0).toString(16).padStart(8,"0"); }
const p2=x=>String(x).padStart(2,"0");
function inferPeriod(text,contextYear) {
  const s=cal(text).replace(/[–−‐‑]/g,"-");
  const years=[...s.matchAll(/\b(20\d{2})\s*年/g)].map(v=>v[1]);
  const year=years[0]||contextYear||"年份待核";
  let a;
  if((a=s.match(/(20\d{2})-(\d{1,2})-(\d{1,2})\s*[至到~—]\s*(20\d{2})-(\d{1,2})-(\d{1,2})/))) return {text:a[1]+"-"+p2(a[2])+"-"+p2(a[3])+" 至 "+a[4]+"-"+p2(a[5])+"-"+p2(a[6])+"，指定区间",kind:"指定区间"};
  if((a=s.match(/(\d{1,2})月\s*(\d{1,2})\s*日?\s*[-~—至到]\s*(?:(\d{1,2})月)?\s*(\d{1,2})日/))) return {text:year+"-"+p2(a[1])+"-"+p2(a[2])+" 至 "+year+"-"+p2(a[3]||a[1])+"-"+p2(a[4])+"，部分月",kind:"部分月"};
  if((a=s.match(/(\d{1,2})月?\s*[-~—至到]\s*(\d{1,2})月/))) return {text:year+"-"+p2(a[1])+" 至 "+year+"-"+p2(a[2])+"，多月累计",kind:"多月累计"};
  if(quarterOf(s))return {text:year+"-Q"+quarterOf(s)+"，季度",kind:"季度"};
  if((a=s.match(/上半年|下半年/)))return {text:year+"年"+a[0],kind:"半年"};
  if(/全年|年度/.test(s)&&!/月/.test(s))return {text:year+"年，全年",kind:"全年"};
  if(/今年以来|年内累计|年初至今/.test(s)) return {text:year+" 年初至文中统计截止日，年内累计",kind:"年内累计"};
  if((a=s.match(/(\d{1,2})月第([一二三四五六七八九十\d]+)(?:周|至[^，。]{1,5}周)/))) return {text:year+"-"+p2(a[1])+" "+a[0]+"，周度",kind:"周度"};
  if((a=s.match(/(\d{1,2})月(\d{1,2})日/))) return {text:year+"-"+p2(a[1])+"-"+p2(a[2])+"（单日或截至该日，待核）",kind:"单日或截至日"};
  if((a=s.match(/(\d{1,2})月(上旬|中旬|下旬|月初|月末|前半月|下半月|初|底|末|前\d+(?:天|日))/))) return {text:year+"-"+p2(a[1])+" "+a[0]+"，部分月",kind:"部分月"};
  if((a=s.match(/(?:^|[^\d])(\d{1,2})月/)) && !/同期|上月|去年|年内|累计|截至|前\d+|本周|\d+日|\d+天|季度|\d{1,2}月\d/.test(s)) return {text:year+"-"+p2(a[1])+"，整月",kind:"整月"};
  return null;
}
function getSubject(s) {
  let t=s.replace(/^.*[：:]/,"").replace(/^\s*(?:统计显示|其中|据统计|约|同期|届时|而|与之相比|及)\s*/,"").trim();
  t=t.replace(/^.*?(?:\d{1,2}月(?:\s*\d{1,2}\s*日?\s*[-~—至到]\s*(?:\d{1,2}月)?\s*\d{1,2}日|第[一二三四五六七八九十\d]+周|\d{1,2}日)?|20\d{2}年)\s*/,"");
  t=t.replace(/^.*?(?:\d{1,2}月)\s*/,"").replace(/^(?:今年以来|年内累计|累计|全国市场回顾)/,"").trim();
  if(!t || t.length>38 || /[。；;！?。]/.test(t)) return "";
  if(!/车|品牌|厂商|企业|经销商|厂家|行业/.test(t)&&bodyOf(t)===U&&powerOf(t)===U) return "";
  return t.replace(/(?:市场|厂商|累计)$/,"").replace(/实际完成|实际|实绩|预计|预测|计划|预估|经核实/g,"").trim()||t;
}
function fileYear(filename, firstRows) {
  const head=clean(filename), m=head.match(/(20\d\d)\s*年|(?:^|[^\d])(\d\d)年/);
  if(m) return m[1]||("20"+m[2]);
  const candidates=[...new Set(firstRows.flatMap(r=>[...clean(r.text).matchAll(/(20\d{2})\s*年/g)].map(x=>x[1])))];
  return candidates.length===1?candidates[0]:null;
}
function extractRows(rows,filename) {
  const year=fileYear(filename,rows.slice(0,6));
  const out=[], seen=new Set();
  let heading="",headingLoc="",headerFact=U,headerPeriod=null,parentHeading="",parentLoc="",sectionStart=0,lastDataStart=0;
  const add=(row,subj,ch,period,measure,amount,unit,quote)=>{
    if(!subj||!ch||!Number.isFinite(amount)||!quote.trim()||out.length>300) return;
    const periodText=period?.text||"时期未注明（待核）", metric=subj+ch+"量"+measure;
    const lineFact=factOf(quote),fileFact=factOf(filename);
    const fact=[lineFact,headerFact,fileFact].find(x=>x!==U)||(histSource(heading+" "+filename)?"observed":U);
    const factType=fact==="mixed"?U:fact;
    const fullHeading=[parentHeading,heading].filter((s,i,a)=>s&&a.indexOf(s)===i).join("／");
    const fullHeadingLoc=[parentLoc,headingLoc].filter((s,i,a)=>s&&a.indexOf(s)===i).join("、");
    const dedup=[metric,periodText,amount,unit,fullHeading,factType].join("|");
    if(seen.has(dedup)) return;
    seen.add(dedup);
    const card={id:"U"+slug(filename+"|"+row.loc+"|"+dedup),report:filename,metric,period:periodText,value:amount,unit,source_url:"",
      locator:row.loc,quote:quote.trim().slice(0,260),scope:"口径以所列原句的对象、地区和时期为准。",
      section:fullHeading,section_locator:fullHeadingLoc,source_text:String(row.text).slice(0,1400),fact_type:factType,
      object:subj,measure:ch+"量"+measure,period_kind:period?.kind||"时期待核",status:"本地原文已定位，待人工复核"};
    out.push({...card,...evidenceFacets(card)});
  };
  for(const row of rows) {
    if(out.length>300) break;
    const normalized=String(row.text).normalize("NFKC").replace(/(?<=\d),(?=\d{3}(?:\D|$))/g,"");
    const title=normalized.trim();
    const hasMeasureNumber=/(?:\d(?:\.\d+)?\s*(?:万?辆|%|万台))/.test(title);
    if(!hasMeasureNumber&&/^(?:注[:：]?\s*|备注[:：]?\s*)?(?:以上|上述|前述|该数|该值|此数|上一行|前一条|本节数据)/.test(title)&&stale.test(editorialText(title))){
      const from=/以上|上述|前述|本节数据/.test(title)?sectionStart:lastDataStart;
      for(const c of out.slice(from)){c.citation_status='withdrawn';c.fact_type=U;c.status="原文已撤回，不可引用。"+row.loc+"："+title.slice(0,180);}
      continue;
    }
    if(title.length>0&&title.length<=100&&!hasMeasureNumber&&!/[。！？?!]/.test(title)&&
       (/^[一二三四五六七八九十\d]+[.、)）]\s*/.test(title)||stale.test(editorialText(title))||errata.test(title)||revised.test(title)||/实绩|预测|市场回顾|销量目标|经营目标|实际完成|实际交付|财务核实|监测|走势|展望|经营计划|市场分析|地区汇总|数据概述|实销|^实际到店/.test(title))){
      const ff=factOf(title);
      if(ff!==U||stale.test(editorialText(title))||revised.test(title)||errata.test(title)||/^[一二三四五六七八九十\d]+[.、)）]/.test(title)||!heading){parentHeading="";parentLoc="";headerFact=ff;}
      else if(headerFact!==U&&!parentHeading){parentHeading=heading;parentLoc=headingLoc;}
      heading=title;headingLoc=row.loc;headerPeriod=inferPeriod(title,year);sectionStart=out.length;continue;
    }
    const rowStart=out.length;
    for(const sentence of normalized.split(/[。；;！？!?]/)) {
      let period=headerPeriod,subject="",channel="",lastEvidence="",srcContext=[],lastNumber=null;
      const accept=(sub,ch,per,measure,value,unit,quote)=>{add(row,sub,ch,per,measure,value,unit,quote);lastNumber={sub,ch,per,measure,unit,quote};};
      function amend(clause){
        const a=clause.match(amendPat),l=lastNumber;if(!l||!a||family(a[3])!==family(l.unit)||a[3]==='%'&&!a[1])return false;
        accept(l.sub,l.ch,l.per,l.measure,upOrDown(a[1])*Number(a[2].replace(/,/g,'')),a[3],l.quote+"，"+clause);return true;
      }
      for(const part of sentence.split(/[，,]/)) {
        const c=part.trim().replace(/^(?:零售|批发|交付|乘用车|新能源|渗透率)\s*[:：]\s*/,"");
        if(!c)continue;
        if(amend(c))continue;
        const relative=growthPat.test(c);
        if(!relative) {
          const np=inferPeriod(c,year);
          if(np) period=np;
          else if(/^(?:去年|上年|上月|上周|本周|前\d+天|截至)/.test(c)) period=null;
        }
        if(/渗透率|份额|毛利率|占比|百分点|日均|周均|月均|年均/.test(c)) {subject="";channel="";lastEvidence="";srcContext=[];continue;}
        const cm=c.match(channelPattern);
        if(cm) {
          const rawPrefix=c.slice(0,cm.index);
          const candidate=getSubject(rawPrefix);
          // A noun phrase before the measure must bind explicitly. A simple
          // temporal qualifier may carry forward the previous subject.
          if(candidate) subject=candidate;
          else if(rawPrefix && !/累计|^[\d年月日\s-]+$/.test(rawPrefix) && !/[:：]$/.test(rawPrefix)) subject="";
          channel=/批发|批售/.test(cm[1])?"批发":/交付/.test(cm[1])?"交付":"零售"; lastEvidence="";
          let tail=c.slice(cm.index), am=tail.match(amountPat);
          const quote=srcContext.length ? srcContext.join("，")+"，"+c : c;
          if(am) {accept(subject,channel,period,"",Number(am[2].replace(/,/g,"")),am[3],quote);lastEvidence=quote;amend(tail.slice(am[0].length));}
          const gm=tail.slice((am?.[0]||cm[0]).length).replace(/^(?:量|增速|变化|降幅|增幅)/,"").match(growthPat);
          if(gm && (gm[2] || /^[+-]/.test(gm[3]))) {
            const label=/环比|上月/.test(gm[1])?"环比增速":"同比增速";
            accept(subject,channel,period,label,upOrDown(gm[2])*Number(gm[3].replace(/,/g,"")),"%",quote); lastEvidence=quote;
          }
          srcContext=[];
        } else if(relative && channel && subject && lastEvidence) {
          const gm=c.match(growthPat);
          if(gm && gm[2]) accept(subject,channel,period,/环比|上月/.test(gm[1])?"环比增速":"同比增速",upOrDown(gm[2])*Number(gm[3].replace(/,/g,"")),"%",lastEvidence+"，"+c);
        } else if(/^(?:(?:20\d\d年)?\d{1,2}月|20\d{2}年|今年以来)/.test(c)&&!/[\u3400-\u9fff]{5}/.test(c)) {
          srcContext=[c];lastEvidence="";
        } else {
          if(!stale.test(editorialText(c)))lastNumber=null;
          subject="";channel="";lastEvidence="";srcContext=[];
        }
      }
    }
    if(out.length>rowStart)lastDataStart=rowStart;
  }
  if(out.length>300)throw Error("单份文件识别出超过 300 个数字。请按章节拆分导入，以便逐项核对。");
  return out;
}
async function pdfRows(file) {
  const pdfjs=await import("./vendor/retrieval/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc=new URL("./vendor/retrieval/pdf.worker.mjs",import.meta.url).href;
  const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,disableFontFace:true,
    useSystemFonts:false,useWorkerFetch:false,cMapUrl:new URL("./vendor/retrieval/cmaps/",import.meta.url).href,cMapPacked:true});
  const doc=await task.promise;
  try {
    if(doc.numPages>120)throw Error("单次支持最多 120 页 PDF，请选择与决策有关的章节。");
    const rows=[];
    for(let n=1;n<=doc.numPages;n++) {
      const page=await doc.getPage(n), txt=await page.getTextContent();
      let line="",row=1;
      const flush=()=>{if(line.trim())rows.push({text:line,loc:"第 "+n+" 页，文本行 "+row++});line="";};
      for(const it of txt.items) if(typeof it.str==="string") {
        // Keep Chinese glyphs adjacent. Preserve a separator between ASCII words.
        let t=it.str; if(/[a-z]$/i.test(line)&&/^[a-z]/i.test(t))line+=" ";
        line+=t; if(it.hasEOL)flush();
      }
      flush(); page.cleanup();
    }
    if(!rows.some(r=>r.text.trim())) throw Error("这份 PDF 仅含图像或没有可提取文字。请人工核对图表，或导入带原文和口径的 TXT。");
    return rows;
  } finally { await task.destroy(); }
}
export async function importEvidence(file) {
  if(!file || typeof file.name!=="string")throw Error("请选择本地 TXT 或 PDF 资料。");
  if(file.size>24*1024*1024)throw Error("单份资料最多 24 MB，请分章节导入。");
  let rows;
  if(/\.pdf$/i.test(file.name)){
    try{rows=await pdfRows(file);}catch(e){
      if(e?.name==="PasswordException")throw Error("受密码保护的 PDF 无法导入。请自行提供可用于评审的无密码文本。");
      throw e;
    }
  } else if(/\.txt$/i.test(file.name)) {
    const buf=await file.arrayBuffer();
    let txt;
    try{txt=new TextDecoder("utf-8",{fatal:true}).decode(buf);}catch{
      try{txt=new TextDecoder("gb18030",{fatal:true}).decode(buf);}catch{throw Error("文本编码无法识别，请将文件另存为 UTF-8 TXT。");}
    }
    rows=txt.split(/\r\n|\n|\r/).map((text,i)=>({text,loc:"第 "+(i+1)+" 行"}));
  } else throw Error("资料导入支持 TXT 和带文字层的 PDF。案例 JSON 请从案例入口读取。");
  const out=extractRows(rows,file.name);
  if(!out.length)throw Error("未识别到零售、批发或交付读数。请导入含对象、时期、数值和单位的 TXT。");
  return out;
}
export const retrievalInfo=Object.freeze({name:"本地 LSA 与关键词检索",version:model.version,dimensions:model.dimensions,trainingDocuments:model.training_documents});
