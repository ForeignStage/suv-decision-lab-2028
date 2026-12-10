import {evidenceFacets,citationStatus} from "./retrieval.js";

const words={observed:"实绩",forecast:"预测",target:"目标"};
function explicitTypes(s){
 const t=String(s||"").normalize("NFKC").toLowerCase()
   .replace(/(?:并非|非|不含)(?:市场|销量|销售)?预测|目标(?:车型|价位|价格带|客户)/g,"");
 const kinds=[];
 if(/预计|预估|预计|预测|预判|预期|估计|展望|情景假设|模拟测算|forecast|projected/i.test(t))kinds.push("forecast");
 if(/经营目标|销售目标|销量目标|零售目标|批发目标|交付目标|经营计划|年度计划|月度计划|计划(?:销量|量|达到|完成|销售|零售|批发|交付)|(?:^|[、.：:\s])(?:目标|计划)(?:$|[：:\s])|target\s*(?:volume|sales)/i.test(t))kinds.push("target");
 if(/实绩|实际(?:零售|批发|完成|交付|售出|销量|成交|销售|发生)|已完成|已实现|实销量|actual\s*(?:volume|sales)/i.test(t))kinds.push("observed");
 return kinds;
}
/** Record an explicit human interpretation, without altering source text or
 *  satisfying any independent review/release requirement. Runs locally. */
export function annotateFact(card,type,basis){
 if(!card||typeof card!=="object"||Array.isArray(card))throw Error("请先选择一张业务证据卡。");
 if(citationStatus(card)!=="usable")throw Error("来源已撤回该读数，或尚未明确勘误后的有效值。人工分类不能恢复其引用资格，请另选明确的现行记录。");
 if(!Object.hasOwn(words,type))throw Error("请选择实绩、预测或目标。");
 if(typeof basis!=="string"||!basis.trim()||basis.length>1500)throw Error("请填写可追溯的标注依据，例如原报告章节、台账位置或核对说明（最多 1,500 字）。");
 const src=[card.section,card.quote,card.source_text,card.metric,card.report].flatMap(explicitTypes);
 if(card.fact_origin!=="human"&&Object.hasOwn(words,card.fact_type))src.push(card.fact_type);
 const contradict=[...new Set(src)].filter(t=>t!==type);
 if(contradict.length)throw Error("原文、其上级标题或来源已给出"+contradict.map(t=>words[t]).join("／")+"限定，不能把该卡直接标为"+words[type]+"。请另附支持此判断的材料。");
 const out=structuredClone(card);
 out.fact_type=type;out.fact_basis=basis.trim();out.fact_origin="human";
 if(evidenceFacets(out).fact_type!==type)throw Error("人工标注与原始来源限定不一致，已保留原卡。");
 return out;
}
