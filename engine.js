/* Committee decision model. Money is calculated in integer fen; display uses yuan. */
const N = new Intl.NumberFormat("zh-CN",{maximumFractionDigits:2});
export const fmt = n => N.format(n);
const money=(yuan)=>Math.abs(yuan)>=10000 ? fmt(yuan/10000)+" 万元" : fmt(yuan)+" 元";
const signedMoney=n=>(n>0?"+":n<0?"−":"")+money(Math.abs(n));
const unitsKeys=["active_incremental_units","expected_incremental_units","downside_incremental_units"];
function textField(x,key,where=""){if(typeof x!=="string" || !x.trim()) throw Error(where+key+" 不能为空");}
function moneyOK(x){return Number.isFinite(x)&&x>=0&&Number.isSafeInteger(Math.round(x*100))&&Math.abs(x-Math.round(x*100)/100)<1e-8;}
export function validateCase(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("输入应为一个 JSON 对象");
 textField(raw.question,"question（研究问题）");textField(raw.case_id,"case_id（案例编号）");
 const a=raw.assumptions;if(!a||typeof a!=="object")throw Error("缺少 assumptions（客户假设）");
 if(a.currency!=="CNY")throw Error("assumptions.currency 须为 CNY；请先统一换算为人民币");
 if(!moneyOK(a.one_time_cost_yuan))throw Error("one_time_cost_yuan（一次性投入）须为非负人民币金额，最多两位小数");
 if(!moneyOK(a.contribution_per_unit_yuan)||Math.round(a.contribution_per_unit_yuan*100)===0)throw Error("contribution_per_unit_yuan（单辆贡献）须大于零，最多两位小数；当前模型不适用非正单辆贡献");
 for(const k of unitsKeys){if(!Number.isSafeInteger(a[k])||a[k]<0)throw Error(k+" 须为非负整辆数");if(!Number.isSafeInteger(a[k]*Math.round(a.contribution_per_unit_yuan*100)))throw Error(k+" 超出安全计算范围");}
 if(!Array.isArray(raw.market_cards))throw Error("market_cards 应为证据卡数组，可为空");
 const ids=new Set();for(const [i,c] of raw.market_cards.entries()){if(!c||typeof c!=="object")throw Error("market_cards["+i+"] 不是证据卡");for(const k of ["id","report","metric","period","unit","locator"])textField(c[k],k,"market_cards["+i+"].");if(!Number.isFinite(c.value) && !(c.value===null && c.status && /待核|未确认|人工/.test(c.status)))throw Error("market_cards["+i+"].value 须为有限数值");if(ids.has(c.id))throw Error("证据卡编号重复："+c.id);ids.add(c.id);}
 if(!Array.isArray(raw.brief_outline)||raw.brief_outline.length!==4||raw.brief_outline.some(x=>typeof x!=="string"||!x.trim()))throw Error("brief_outline 须包含四个非空页标题");
 return raw;
}
export function evaluate(raw,selectedCards=raw.market_cards){
 validateCase(raw);const a=raw.assumptions,units=a.active_incremental_units,cost=a.one_time_cost_yuan,per=a.contribution_per_unit_yuan,baseUnits=a.expected_incremental_units,downUnits=a.downside_incremental_units;
 const C=BigInt(Math.round(cost*100)),P=BigInt(Math.round(per*100)),calc=n=>Number(BigInt(n)*P-C)/100;
 const threshold=Number((C+P-1n)/P),net=calc(units),baseNet=calc(baseUnits),downNet=calc(downUnits);
 const advice=net>0?"有条件推进":net===0?"持平，提交复审":"按当前预算暂缓";
 const condition=net>0?"当前预计比回本线多 "+fmt(units-threshold)+" 辆。核实现款基线、真实增量和单辆贡献后，再决定是否拨付预算。":net===0?"按当前试算刚好回本，没有安全余量。确认销量及贡献有上行空间，或取得更低预算后再审。":"距离回本线还差 "+fmt(threshold-units)+" 辆。若销量和单辆贡献维持当前假设，一次性投入最高为 "+money(Number(BigInt(units)*P)/100)+" 才能回本。";
 const actions=[
 {owner:"销售与渠道",check:"按目标价位、地区核对燃油 SUV 零售、有效订单和转化率。",impact:"三年增量低于 "+fmt(threshold)+" 辆，暂缓或重谈预算。"},
 {owner:"产品与研究",check:"用维持现款作为对照，剔除竞品促销、季节性与自家车型替代。",impact:"剔除替代后重算真实增量；仅回本则提交复审。"},
 {owner:"财务与采购",check:"复核优惠、返利后的单辆贡献及一次性改款报价。",impact:"按新贡献和报价重算，净贡献为负则不按原预算立项。"},
 {owner:"产品委员会",check:"对照维持现款及下一次产品机会，明确预算占用与最低回报要求。",impact:"仅回本或低于委员会门槛，保留预算并提交复议。"}];
 const market=(Array.isArray(selectedCards)?selectedCards:[]).filter(c=>c&&Number.isFinite(c.value)&&!c.excluded);
 return {units,cost,per,net,threshold,baseUnits,downUnits,baseNet,downNet,advice,condition,actions,market};
}
const plain=x=>String(x??"").replace(/[\r\n]+/g," ").replace(/[|]/g,"／").replace(/</g,"〈").replace(/>/g,"〉");
function safeURL(v){try{const u=new URL(v);return ["http:","https:"].includes(u.protocol)?u.href:"";}catch{return "";}}
export function getOutline(raw,r){const a=raw.assumptions,t=raw.brief_outline;
 const cards=r.market.map(c=>"- **"+plain(c.id)+"**　"+plain(c.metric)+" "+fmt(c.value)+" "+plain(c.unit)+"。期间为 "+plain(c.period)+"。来源为《"+plain(c.report)+"》，"+plain(c.locator)+"。"+(c.status?" 核验状态为"+plain(c.status)+"。":"")+(c.quote?" 原文摘录：“"+plain(c.quote)+"”。":"")+(safeURL(c.source_url)?" [打开出处]("+safeURL(c.source_url)+")":""));
 return ["# 燃油 SUV 改款预算委员会汇报提纲","案例 "+plain(raw.case_id)+"　｜　"+plain(raw.question),
 "## 1　"+plain(t[0]),"**"+r.advice+"。** 当前按上市后三年、相对维持现款累计增量 "+fmt(r.units)+" 辆测算，三年净贡献 "+signedMoney(r.net)+"。"+r.condition,
 "## 2　"+plain(t[1]),...(cards.length?cards:["未选取可用于定量展示的市场证据。本页不作市场趋势判断。"]),
 "全国乘用车零售仅描述市场背景。部分月数据不得当作整月，零售与批发不能混用。燃油 SUV 的车身、价位、地区和竞品改款增量仍须补证。",
 "## 3　"+plain(t[2]),"客户试算 "+plain(a.evidence_id||"A01")+"。"+plain(a.sales_horizon||"上市后三年相对维持现款的累计增量销量")+"。一次性投入 "+money(r.cost)+"，单辆贡献 "+fmt(r.per)+" 元。",
 "三年净贡献（元）＝累计增量销量（辆）×单辆贡献（元/辆）－一次性投入（元）。回本销量＝向上取整（一次性投入÷单辆贡献）＝"+fmt(r.threshold)+" 辆。",
 "| 情景 | 三年累计增量（辆） | 三年净贡献 |\n| --- | ---: | ---: |\n| 基准 | "+fmt(r.baseUnits)+" | "+signedMoney(r.baseNet)+" |\n| 下行 | "+fmt(r.downUnits)+" | "+signedMoney(r.downNet)+" |\n| 本次汇报 | "+fmt(r.units)+" | "+signedMoney(r.net)+" |",
 "## 4　"+plain(t[3]),...r.actions.map(x=>"- **"+x.owner+"**　"+x.check+" "+x.impact),
 "本试算未折现，未计税、残值和其他投资机会的回报。正净贡献只说明在已列假设下覆盖投入。"].join("\n\n")+"\n";
}
