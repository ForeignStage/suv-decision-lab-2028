import model from "./data/retrieval-model.js";

/** Offline retrieval. No network requests, prompts or model service. */
const termIndex = new Map(model.vocab.map((t, i) => [t, i]));
const clean = v => String(v ?? "").normalize("NFKC").toLowerCase();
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
const gates=[
  [/(?:前十八|前18|部分月|车市扫描|旬报|半月|1\s*[-至到]\s*18\s*日|月初至十八)/, /部分月|扫描|前18|01 至|1\s*[-至到]\s*18\s*日/,"period"],
  [/整月|全月|完整自然月/, /整月|全月/,"period"],
  [/同比|上年同期|去年同期|上年同月/,/同比|上年同期|去年同期/,"metric"],
  [/环比|上月同期|上个月相比/,/环比|上月同期/,"metric"],
  [/批发|批售|渠道进货/,/批发|批售/,"metric"],
  [/零售|终端交付/,/零售|终端交付/,"metric"]
];
/** The score is ranking strength, not factual confidence or a probability. */
export async function searchEvidence(question,cards) {
  const q=clean(question).trim().slice(0,2000);
  if(!q||!Array.isArray(cards)||!cards.length) return [];
  const aliases=[
    [/买走|终端.*买|消费者购车/,"终端零售量"],[/上年同月|去年同月|上年同期|去年同期/,"同比增速"],
    [/上月相比|上月同期|上个月比较/,"环比增速"],[/烧油的车|汽油车/,"燃油乘用车"],
    [/全月份|完整自然月/,"整月"],[/前十八|前18/,"部分月"],[/渠道进货|经销商拿车/,"厂商批发量"]
  ].filter(([r])=>r.test(q)).map(([,s])=>s);
  const queryWords=words([q,...aliases].join(" ")), qset=new Set(queryWords), qv=embed(queryWords);
  const explicitIDs=(q.match(/(?:^|[^a-z\d])(u[a-f\d]{8}|[a-z]{1,4}\d{2,6})(?=$|[^a-z\d])/g)||[]).map(x=>x.replace(/[^a-z\d]/g,""));
  const business=/改款|投资|预算|立项|投入|委员会|建议|决策|回本|盈亏|风险/.test(q);
  const fuel=/燃油|油车|烧油的车|汽油车/.test(q);
  const isMeasure=/多少|几辆|零售量|销量|同比|环比|上年同月|上年同期|去年同期/.test(q);
  const asksForVolume=/几辆|多少(?:万)?辆|销量是多少|交付多少|买[走了].*多少/.test(q) && !/增速|环比|同比|增幅|下降|增长/.test(q);
  const noSuvInferred=!business && /suv|运动型多用途车/.test(q) && isMeasure;
  const years=(q.match(/(?:19|20)\d{2}(?=年|[-/.]\d)/g)||[]);
  const months=(q.match(/(?:1[0-2]|0?[1-9])(?=\s*月)/g)||[]).map(Number);
  const wholeMarket=/全国乘用车(?:市场)?(?:零售|批发|销量|同比|环比)/.test(q) && !/燃油|油车|新能源|纯电|混合|suv|轿车/.test(q);
  const unitRefs=[...q.matchAll(/([+-]?\d+(?:\.\d+)?)\s*(万辆|辆|%|亿元|万元|元)/g)].map(z=>[Number(z[1]),z[2]]);
  const normalizedVal=(n,u)=>n*({"万辆":10000,"亿元":1e8,"万元":10000}[u]||1);
  const family=u=>(/辆$/.test(u)?"辆":/元$/.test(u)?"元":u);
  const results=[];
  for(const card of cards) {
    if(!card || typeof card!=="object") continue;
    const m=clean([card.metric,card.object,card.measure].join(" ")), p=clean(card.period);
    const exact=explicitIDs.includes(clean(card.id));
    if(explicitIDs.length && !exact) continue;
    if(!exact) {
      if(!business && years.length && !years.some(y=>p.includes(y))) continue;
      if(!business && months.length && !months.some(n=>new RegExp("(?:-|年)0?"+n+"(?:，|,|月|\\b|$)").test(p))) continue;
      const pairs=[[0,1],[2,3],[4,5]];
      if(pairs.some(ix=>{const used=ix.map(i=>gates[i]).filter(([a])=>a.test(q));return used.length && !used.some(([,b,field])=>b.test(field==="metric"?m:p));})) continue;
      if(noSuvInferred && !/suv|运动型多用途车/.test(m)) continue;
      if(fuel && isMeasure && !business && !/燃油|油车|汽油|传统燃料/.test(m)) continue;
      if(asksForVolume && /%|％|百分点/.test(String(card.unit))) continue;
      if(wholeMarket && !business && /新能源|燃油|纯电|混合|suv|轿车|合资|豪华/.test(m)) continue;
    }
    const text=[card.id,card.report,card.metric,card.period,card.object,card.measure,card.quote||"",card.keywords||""].join(" ");
    const w=words(text), s=new Set(w);
    let common=0,den=0;
    for(const t of qset) {
      const weight=(t.length===1?0.35:1)*(termIndex.has(t)?model.idf[termIndex.get(t)]:2);
      den+=weight; if(s.has(t))common+=weight;
    }
    const lexical=den?common/den:0, semantic=Math.max(0,dot(qv,embed(w)));
    const explicitValue=Number.isFinite(card.value) && unitRefs.some(([val,u])=>family(u)===family(card.unit) && Math.abs(Math.abs(normalizedVal(val,u))-Math.abs(normalizedVal(card.value,card.unit)))<1e-6);
    if(!business && !exact && unitRefs.length && /出处|来源|来自|原文|哪来|哪里|从哪|口径/.test(q) && !explicitValue)continue;
    const marketContext=business && /零售|批发|贡献|盈亏|销量|成本/.test(m);
    const score=exact?1:Math.min(.995, .48*lexical+.43*semantic+(explicitValue ? .55 : 0)+(marketContext ? .20 : 0)+(fuel && /燃油/.test(m) ? .08 : 0));
    if(exact || explicitValue || (score>=.16 && (lexical>=.035 || semantic>=.40 || business))) results.push({card,score:Number(score.toFixed(4))});
  }
  return results.sort((a,b)=>b.score-a.score||String(a.card.id).localeCompare(String(b.card.id)));
}

const DIG="(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?";
const amountPat=new RegExp("^(?:市场)?(零售|批发|交付)(?:总?销量|总量|量)?(?:为|达到|达|约为|共计|为约)?\\s*("+DIG+")\\s*(万辆|辆)(?![\\u4e00-\\u9fff]*日均)");
const growthPat=new RegExp("^(同比(?:去年(?:\\d{1,2}月)?同期)?|环比|较上月同期|较去年同期|较上年同期|较上年同月)\\s*(?:为|约)?\\s*(下降|减少|下跌|下滑|降低|增长|增加|上升|上涨|提升|[+-])?\\s*("+DIG+")\\s*%(?!点)");
const channelPattern=/(?:市场)?(零售|批发|交付)(?!占比|渗透率|份额)/;
const upOrDown=dir=>/下降|减少|下跌|下滑|降低|-/.test(dir||"")?-1:1;
function slug(s) { let h=2166136261; for(const c of s) h=Math.imul(h^c.charCodeAt(0),16777619); return (h>>>0).toString(16).padStart(8,"0"); }
const p2=x=>String(x).padStart(2,"0");
function inferPeriod(text,contextYear) {
  const s=clean(text).replace(/[–−‐‑]/g,"-");
  const years=[...s.matchAll(/\b(20\d{2})\s*年/g)].map(v=>v[1]);
  const year=years[0]||contextYear||"年份待核";
  let a;
  if((a=s.match(/(20\d{2})-(\d{1,2})-(\d{1,2})\s*[至到~—]\s*(20\d{2})-(\d{1,2})-(\d{1,2})/))) return {text:a[1]+"-"+p2(a[2])+"-"+p2(a[3])+" 至 "+a[4]+"-"+p2(a[5])+"-"+p2(a[6])+"，指定区间",kind:"指定区间"};
  if((a=s.match(/(\d{1,2})月\s*(\d{1,2})\s*日?\s*[-~—至到]\s*(?:(\d{1,2})月)?\s*(\d{1,2})日/))) return {text:year+"-"+p2(a[1])+"-"+p2(a[2])+" 至 "+year+"-"+p2(a[3]||a[1])+"-"+p2(a[4])+"，部分月",kind:"部分月"};
  if((a=s.match(/(\d{1,2})\s*[-~—至到]\s*(\d{1,2})月/))) return {text:year+"-"+p2(a[1])+" 至 "+year+"-"+p2(a[2])+"，多月累计",kind:"多月累计"};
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
  if(!/车|SUV|suv|品牌|厂商|企业|经销商|厂家|行业/.test(t)) return "";
  return t.replace(/(?:市场|厂商|累计)$/,"")||t;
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
  const add=(row,subj,ch,period,measure,amount,unit,quote)=>{
    if(!subj||!ch||!Number.isFinite(amount)||!quote.trim()||out.length>300) return;
    const periodText=period?.text||"时期未注明（待核）", metric=subj+ch+"量"+measure;
    const dedup=[metric,periodText,amount,unit].join("|");
    if(seen.has(dedup)) return;
    seen.add(dedup);
    out.push({id:"U"+slug(filename+"|"+row.loc+"|"+dedup),report:filename,metric,period:periodText,value:amount,unit,source_url:"",
      locator:row.loc,quote:quote.trim().slice(0,260),scope:"限所选文件原句中的统计对象、地区和时期。不会据此推算目标车型销量。",
      object:subj,measure:ch+"量"+measure,period_kind:period?.kind||"时期待核",status:"本地原文已定位，待人工复核"});
  };
  for(const row of rows) {
    if(out.length>300) break;
    const normalized=String(row.text).normalize("NFKC").replace(/(?<=\d),(?=\d{3}(?:\D|$))/g,"");
    for(const sentence of normalized.split(/[。；;！？!?]/)) {
      let period=null,subject="",channel="",lastEvidence="",srcContext=[];
      for(const part of sentence.split(/[，,]/)) {
        const c=part.trim().replace(/^(?:零售|批发|交付|乘用车|新能源|渗透率)\s*[:：]\s*/,"");
        if(!c)continue;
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
          channel=cm[1]; lastEvidence="";
          let tail=c.slice(cm.index), am=tail.match(amountPat);
          const quote=srcContext.length ? srcContext.join("，")+"，"+c : c;
          if(am) {add(row,subject,channel,period,"",Number(am[2].replace(/,/g,"")),am[3],quote);lastEvidence=quote;}
          const gm=tail.slice((am?.[0]||cm[0]).length).replace(/^(?:量|增速|变化|降幅|增幅)/,"").match(growthPat);
          if(gm && (gm[2] || /^[+-]/.test(gm[3]))) {
            const label=/环比|上月/.test(gm[1])?"环比增速":"同比增速";
            add(row,subject,channel,period,label,upOrDown(gm[2])*Number(gm[3].replace(/,/g,"")),"%",quote); lastEvidence=quote;
          }
          srcContext=[];
        } else if(relative && channel && subject && lastEvidence) {
          const gm=c.match(growthPat);
          if(gm && gm[2]) add(row,subject,channel,period,/环比|上月/.test(gm[1])?"环比增速":"同比增速",upOrDown(gm[2])*Number(gm[3].replace(/,/g,"")),"%",lastEvidence+"，"+c);
        } else if(/^(?:(?:20\d\d年)?\d{1,2}月|20\d{2}年|今年以来)/.test(c)&&!/[\u3400-\u9fff]{5}/.test(c)) {
          srcContext=[c];lastEvidence="";
        } else {
          subject="";channel="";lastEvidence="";srcContext=[];
        }
      }
    }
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
  if(!out.length)throw Error("没有找到可定位的零售、批发或交付指标。图像、缺少统计对象的数字和复杂表格需人工复核。可导入含对象、时期、数值、单位的 TXT 原文。");
  return out;
}
export const retrievalInfo=Object.freeze({name:"本地 LSA 与关键词检索",version:model.version,dimensions:model.dimensions,trainingDocuments:model.training_documents});
