import {zipSync,unzipSync,strToU8,strFromU8} from './vendor/slides/fflate.mjs';

const NS='http://schemas.openxmlformats.org',A=NS+'/drawingml/2006/main',C=NS+'/drawingml/2006/chart',R=NS+'/officeDocument/2006/relationships',PKG=NS+'/package/2006/relationships',XL=NS+'/spreadsheetml/2006/main',CT=NS+'/package/2006/content-types';
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const esc=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const dec=v=>String(v).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
const num=n=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:8});
const sign=n=>(n>0?'+':n<0?'−':'')+num(Math.abs(n));
const wan=n=>sign(n/10000)+' 万元';
const attr=(tag,key)=>{const m=new RegExp('(?:^|\\s)'+key+'="([^"]*)"').exec(tag);return m?dec(m[1]):'';};
const xmlPart=(z,k)=>{if(!z[k])throw new Error('模板缺少部件 '+k);return strFromU8(z[k]);};
const renderPart=(z,k,s)=>{z[k]=strToU8(s);};
const relXml=rows=>xml+'<Relationships xmlns="'+PKG+'">'+rows.map(([id,type,target])=>'<Relationship Id="'+id+'" Type="'+R+'/'+type+'" Target="'+esc(target)+'"/>').join('')+'</Relationships>';
const rels=x=>[...x.matchAll(/<Relationship(?=\s)[^>]*\/?\s*>/g)].map(([m])=>({id:attr(m,'Id'),type:attr(m,'Type').split('/').pop(),target:attr(m,'Target')}));
const join=(base,t)=>{const arr=(t[0]==='/'?t.slice(1):base.slice(0,base.lastIndexOf('/')+1)+t).split('/'),out=[];for(const x of arr){if(x==='..')out.pop();else if(x!=='.'&&x)out.push(x);}return out.join('/');};
const relPath=f=>f.slice(0,f.lastIndexOf('/')+1)+'_rels/'+f.slice(f.lastIndexOf('/')+1)+'.rels';
const addBefore=(s,ending,extra)=>{const p=s.lastIndexOf(ending);if(p<0)throw new Error('模板 XML 结构不完整');return s.slice(0,p)+extra+s.slice(p);};
function readTemplate(bytes){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 if(b.length>16*1024*1024)throw new Error('模板超过 16 MB，请压缩图片后重试。');
 let total=0,files=0,z;try{z=unzipSync(b,{filter(f){total+=f.originalSize;files++;if(total>72*1024*1024||files>2200||f.originalSize>32*1024*1024)throw Error('模板解压大小超限');return true;}});}catch(e){throw Error('无法读取 PPTX 模板。请使用未加密的四页 .pptx 文件。'+(e.message?.includes('超限')?e.message:''));}
 if(Object.keys(z).some(n=>/vbaproject\.bin$|^ppt\/activeX\//i.test(n)))throw Error('此模板包含宏或 ActiveX，请另存为不含活动代码的 PPTX。');
 return z;
}
function chartWorkbook(spec){
 const sheet='数据',items=spec.items;
 const st=(col,row,val)=>'<c r="'+col+row+'" t="inlineStr"><is><t xml:space="preserve">'+esc(val)+'</t></is></c>';
 const nr=(col,row,val)=>'<c r="'+col+row+'"><v>'+val+'</v></c>';
 const row=(r,c)=>'<row r="'+r+'">'+c+'</row>';
 const data=row(1,st('A',1,'时期或情景')+st('B',1,spec.metric+'（'+spec.unit+'）'))+items.map((d,i)=>row(i+2,st('A',i+2,d.label)+nr('B',i+2,d.v))).join('')+row(items.length+4,st('A',items.length+4,'来源')+st('B',items.length+4,spec.source));
 const w={'[Content_Types].xml':xml+'<Types xmlns="'+CT+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':relXml([['rId1','officeDocument','xl/workbook.xml']]),
 'xl/workbook.xml':xml+'<workbook xmlns="'+XL+'" xmlns:r="'+R+'"><sheets><sheet name="'+sheet+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':relXml([['rId1','worksheet','worksheets/sheet1.xml'],['rId2','styles','styles.xml']]),
 'xl/worksheets/sheet1.xml':xml+'<worksheet xmlns="'+XL+'"><cols><col min="1" max="1" width="36" customWidth="1"/><col min="2" max="2" width="62" customWidth="1"/></cols><sheetData>'+data+'</sheetData></worksheet>',
 'xl/styles.xml':xml+'<styleSheet xmlns="'+XL+'"><fonts count="1"><font><sz val="11"/><name val="Microsoft YaHei"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'};
 return zipSync(Object.fromEntries(Object.entries(w).map(([k,v])=>[k,strToU8(v)])),{level:4});
}
const rgb=c=>'<a:solidFill><a:srgbClr val="'+c+'"/></a:solidFill>';
const txp=(sz=1050,col='48645D')=>'<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="'+sz+'">'+rgb(col)+'<a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/></a:defRPr></a:pPr><a:endParaRPr lang="zh-CN"/></a:p></c:txPr>';
const titleP=(txt,sz,b)=>'<a:p><a:r><a:rPr lang="zh-CN" sz="'+sz+'" b="'+b+'">'+rgb('183833')+'<a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/></a:rPr><a:t>'+esc(txt)+'</a:t></a:r></a:p>';
function chartXml(s){
 const n=s.items.length, last=n+1,precision=Math.min(6,Math.max(0,...s.items.map(x=>String(Math.abs(x.v)).split('.')[1]?.length||0))),fmt='#,##0'+(precision?'.'+'0'.repeat(precision):''),f='数据!';
 const pts=(a)=>a.map((v,i)=>'<c:pt idx="'+i+'"><c:v>'+esc(v)+'</c:v></c:pt>').join('');
 const dpts=s.items.map((d,i)=>'<c:dPt><c:idx val="'+i+'"/><c:invertIfNegative val="0"/><c:spPr>'+rgb(d.color||'168674')+'<a:ln><a:noFill/></a:ln></c:spPr></c:dPt>').join('');
 const grid='<c:majorGridlines><c:spPr><a:ln w="6350">'+rgb('D8E4DB')+'</a:ln></c:spPr></c:majorGridlines>';
 const valmin=Math.min(0,...s.items.map(x=>x.v)),valmax=Math.max(0,...s.items.map(x=>x.v));
 const target=(valmax-valmin||1)*1.28/5,decade=10**Math.floor(Math.log10(target)),step=( [1,2,2.5,5,10].find(x=>x>=target/decade)||10)*decade;
 const min=valmin<0?-Math.ceil(Math.abs(valmin)*1.2/step)*step:0,max=valmax>0?Math.ceil(valmax*1.2/step)*step:(valmin===0?1:0);
 return xml+'<c:chartSpace xmlns:c="'+C+'" xmlns:a="'+A+'" xmlns:r="'+R+'"><c:lang val="zh-CN"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/>'+titleP(s.metric+'（'+s.unit+'）',1350,1)+titleP(s.chartSource,850,0)+'</c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>'+f+'$B$1</c:f><c:strCache><c:ptCount val="1"/>'+pts([s.metric+'（'+s.unit+'）'])+'</c:strCache></c:strRef></c:tx><c:spPr>'+rgb('168674')+'<a:ln><a:noFill/></a:ln></c:spPr><c:invertIfNegative val="0"/>'+dpts+'<c:cat><c:strRef><c:f>'+f+'$A$2:$A$'+last+'</c:f><c:strCache><c:ptCount val="'+n+'"/>'+pts(s.items.map(x=>x.label))+'</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>'+f+'$B$2:$B$'+last+'</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="'+n+'"/>'+pts(s.items.map(x=>x.v))+'</c:numCache></c:numRef></c:val></c:ser><c:dLbls><c:numFmt formatCode="'+fmt+'" sourceLinked="0"/>'+txp(1150,'183833')+'<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls><c:gapWidth val="78"/><c:axId val="1001"/><c:axId val="1002"/></c:barChart><c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>'+txp()+'<c:crossAx val="1002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/><c:max val="'+max+'"/><c:min val="'+min+'"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>'+grid+'<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'+txp(900)+'<c:crossAx val="1001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/><c:majorUnit val="'+step+'"/></c:valAx></c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>';
}
function embedChart(z,slideFile,shape,s,idx){
 let part='suvChart'+idx;while(z['ppt/charts/'+part+'.xml']||z['ppt/embeddings/'+part+'.xlsx'])part=part+'x';
 const re=relPath(slideFile),existing=xmlPart(z,re);let rid='rIdSUV'+idx;while(existing.includes('"'+rid+'"'))rid+='x';
 renderPart(z,re,addBefore(existing,'</Relationships>','<Relationship Id="'+rid+'" Type="'+R+'/chart" Target="../charts/'+part+'.xml"/>'));
 renderPart(z,'ppt/charts/'+part+'.xml',chartXml(s));renderPart(z,'ppt/charts/_rels/'+part+'.xml.rels',relXml([['rId1','package','../embeddings/'+part+'.xlsx']]));z['ppt/embeddings/'+part+'.xlsx']=chartWorkbook(s);
 let cts=xmlPart(z,'[Content_Types].xml');cts=addBefore(cts,'</Types>','<Override PartName="/ppt/charts/'+part+'.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/><Override PartName="/ppt/embeddings/'+part+'.xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>');renderPart(z,'[Content_Types].xml',cts);
 const id=attr(shape.match(/<p:cNvPr\b[^>]*>/)?.[0]||'','id'),xy=shape.match(/<a:off\b[^>]*>/)?.[0],wh=shape.match(/<a:ext\b[^>]*\bcx="[^"]+"[^>]*>/)?.[0];
 if(!id||!xy||!wh)throw Error('图表占位符缺少独立的位置或尺寸。请从模板复制原始图表占位文本框。');
 return '<p:graphicFrame xmlns:a="'+A+'"><p:nvGraphicFramePr><p:cNvPr id="'+esc(id)+'" name="'+esc(s.metric)+'"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="'+attr(xy,'x')+'" y="'+attr(xy,'y')+'"/><a:ext cx="'+attr(wh,'cx')+'" cy="'+attr(wh,'cy')+'"/></p:xfrm><a:graphic><a:graphicData uri="'+C+'"><c:chart xmlns:c="'+C+'" xmlns:r="'+R+'" r:id="'+rid+'"/></a:graphicData></a:graphic></p:graphicFrame>';
}

const short=(s,max)=>[...String(s||'')].length>max?[...String(s)].slice(0,max-1).join('')+'…':String(s||'');
const cite=c=>c.id+'《'+c.report+'》'+(c.locator?'，'+c.locator:'');
const clean=x=>String(x??'').replace(/[\r\n]+/g,' ').trim();
function readablePeriod(text){const p=clean(text),m=p.match(/^(\d{4})-(\d{2})-(\d{2})\s*至\s*(\d{4})-(\d{2})-(\d{2})(.*)$/);return m&&m[1]===m[4]&&m[2]===m[5]?m[1]+' 年 '+Number(m[2])+' 月 '+Number(m[3])+'–'+Number(m[6])+' 日'+m[7]:p;}
function periodKey(c){
 // Only two separately identified full months with the same calendar month may share a chart.
 // All unsupported periods and partial windows get an individual plot.
 const p=clean(c.period);const y=p.match(/(?:19|20)\d{2}\s*[-年.\/]\s*(\d{1,2})/);
 const isFull=/整月|全月/.test(p)||c.period_kind==='整月';
 return isFull&&y?[c.metric,c.unit,c.object||'',c.measure||'',y[1].padStart(2,'0')].join('~'):'one:'+c.id;
}
function marketContent(cards){
 const list=cards.filter(c=>c&&Number.isFinite(c.value)&&c.unit&&c.period);
 if(!list.length)return {chart:null,lead:'当前没有可用于定量展示的市场证据。',note:'未选取可核对的数值。',limit:'先指定资料并确认统计对象、期间和单位，再判断市场背景。',caption:'未生成市场图表，以免把缺失数据当作零。',source:'本页没有用于定量展示的市场来源。',notes:'未选择通过校验的定量市场证据。'};
 const groups=new Map();for(const c of list){const k=periodKey(c);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
 const agg=list.find(c=>c.object==='全国乘用车'&&c.measure==='零售量同比'&&c.unit==='%');
 const sub=agg&&list.find(c=>c.object==='燃油乘用车'&&c.measure===agg.measure&&c.unit===agg.unit&&c.period===agg.period);
 const cross=Boolean(agg&&sub);
 const chosen=cross?[agg,sub]:[...groups.values()].sort((a,b)=>b.length-a.length)[0].slice(0,4);
 const extra=list.find(c=>!chosen.includes(c)&&/部分月/.test(c.period))||list.find(c=>!chosen.includes(c)), display=extra||chosen[0],first=chosen[0];
 const upper=chosen.every(c=>/整月|全月/.test(c.period)||c.period_kind==='整月');
 const source=chosen.map(cite).join('；');
 return {
  chart:{metric:cross?'乘用车零售量同比增速':first.metric,unit:first.unit,items:chosen.map(c=>({label:cross?c.object:clean(c.period).replace(/[，,]\s*整月$/,'').replace(/^(\d{4})-(\d{2})$/,'$1年$2月'),v:c.value})),chartSource:(cross?first.period+'　':'')+'来源 '+chosen.map(c=>c.id).join('、')+'　报告与定位见页脚',source},
  lead:cross?'同月同比增速分别描述全国乘用车总体和其中的燃油乘用车。两者的统计对象有包含关系。':chosen.length>1?'图中分别列出不同年份同一月份的读数。两次观测不足以判断连续趋势。':'只展示当前所选口径的一个观测值，不据此推断走势。',
  note:display.id+'　'+readablePeriod(display.period)+'。'+display.metric+' '+num(display.value)+' '+display.unit+'。',
  limit:'全国乘用车资料可说明行业背景。目标价位的燃油 SUV 表现和本次改款增量仍须单独核实。',
  caption:cross?'两项均为整月同比增速。燃油乘用车包含多种车身类型，不能据此推算燃油 SUV 销量。':upper?'图中采用整月数据。其他统计期间的读数单独说明。':'图表严格按所列覆盖期间展示。部分月读数不能外推为整月销量。',
  source:'图表来源　'+short(source,155)+(extra?'。补充读数　'+short(cite(extra),65):''),
  notes:list.map(c=>[cite(c),c.metric+' '+num(c.value)+' '+c.unit,c.period,c.source_url||'',c.status||'',c.quote||''].filter(Boolean).join('。')).join('\n')
 };
}
function getContent(raw,r){
 const a=raw.assumptions,m=marketContent(r.market||[]),id=a.evidence_id||'客户模拟试算',gap=r.units-r.threshold;
 const n0=Number.isInteger(r.cost/r.per),table=r.actions||[];
 const finance={metric:'三年净贡献',unit:'万元',signed:true,items:[{label:'基准',v:r.baseNet/10000,color:'70AA97'},{label:'下行',v:r.downNet/10000,color:'BC8068'},{label:'本次汇报',v:r.net/10000,color:r.net<0?'AE563D':'097D68'}],chartSource:'上市后三年相对维持现款　来源 '+id+' 客户模拟试算',source:id+'。'+(a.sales_horizon||'上市后三年相对维持现款累计增量销量')+'。假设为人民币，未经折现。'};
 const currTurn=n0?'销量等于 '+num(r.threshold)+' 辆时持平，低于该销量时暂缓。':'覆盖投入至少需 '+num(r.threshold)+' 辆，低于该销量时暂缓。';
 const commonNote='假设来源 '+id+'。上市后三年相对维持现款的累计增量销量。金额单位为人民币；未折现，未计税、残值和机会成本。';
 const audit=[raw.question,'一次性投入 '+num(r.cost)+' 元。单辆增量贡献 '+num(r.per)+' 元。',currTurn].join(' ');
 const slides=[
 {v:{question:raw.question,net:wan(r.net),active:'当前假设　'+num(r.units)+' 辆累计增量',advice:r.advice,condition:r.condition,turn:currTurn,source:'来源　'+id+' 客户模拟试算。按上市后三年相对维持现款的增量计算，未折现。'},notes:commonNote+' '+audit},
 {v:{marketLead:m.lead,marketNote:m.note,limit:m.limit,marketCaption:m.caption,marketSource:m.source,marketChart:m.chart?null:'证据不足，暂无可核对的市场图表。'},chart:m.chart,slot:'marketChart',notes:m.notes},
 {v:{calcLead:'客户模拟假设　一次性投入 '+num(r.cost/10000)+' 万元，单辆增量贡献 '+num(r.per)+' 元。',threshold:num(r.threshold)+' 辆',gap:gap===0?(r.net===0?'当前销量恰好回本。':'当前销量恰好达到最低整辆门槛。'):(gap>0?'当前高出门槛 ':'当前低于门槛 ')+num(Math.abs(gap))+' 辆。',baseDown:'基准 '+num(r.baseUnits)+' 辆，'+wan(r.baseNet)+'。下行 '+num(r.downUnits)+' 辆，'+wan(r.downNet)+'。',formula:num(r.units)+' 辆 × '+num(r.per)+' 元/辆 − '+num(r.cost/10000)+' 万元 ＝ '+wan(r.net),calcSource:'来源　'+id+' 客户模拟试算。回本销量为一次性投入除以单辆贡献后，按整辆向上取整。',financeChart:null},chart:finance,slot:'financeChart',notes:commonNote+' '+audit},
 {v:{actionLead:'在承诺预算前，请各团队提交可复查的依据，并用更新后的假设重算。',next:'复议条件　核实增量销量、净单辆贡献和一次性支出后，按新结果重新决定。',actionSource:'分工为拟议安排。销量须以维持现款为对照，财务口径须经客户确认。'},notes:'建议委员会指定各项负责人。'+table.map(t=>[t.owner,t.check,t.impact].join('。')).join('\n')}
 ];
 for(let i=0;i<4;i++){
   for(const k of ['owner','check','impact'])slides[3].v[k+i]=table[i]?.[k]||'';
   slides[i].v.title=raw.brief_outline?.[i]||['预算建议与前提','市场证据与口径局限','改款测算与盈亏平衡','客户应补的证据与下一步'][i];
 }
 return slides;
}
function fillText(shape,value){
 const parts=shape.match(/<a:t(?:\s[^>]*)?>[\s\S]*?<\/a:t>/g);
 if(!parts?.length)throw Error('命名文本框没有文字。请在原框中输入一个示例词，再另存模板。');
 let first=true;return shape.replace(/<a:t(?:\s[^>]*)?>[\s\S]*?<\/a:t>/g,()=>{const v=first?esc(clean(value)):'';first=false;return '<a:t>'+v+'</a:t>';});
}
/** Returns a real four-slide PowerPoint file. Input may be ArrayBuffer or Uint8Array. */
export async function makeDeck(raw,result,templateArrayBufferOrNull=null){
 if(!result||!raw?.assumptions)throw Error('先载入试算与研究问题，再生成汇报。');
 let src=templateArrayBufferOrNull;if(src==null){const res=await fetch(new URL('./assets/template.pptx',import.meta.url));if(!res.ok)throw Error('未能加载四页模板。请检查本地运行包或网络连接。');src=await res.arrayBuffer();}
 const z=readTemplate(src),slides=getContent(raw,result);
 const pp='ppt/presentation.xml',doc=xmlPart(z,pp),rr=rels(xmlPart(z,relPath(pp)));
 const ids=[...doc.matchAll(/<p:sldId(?=\s)[^>]*>/g)].map(([m])=>attr(m,'r:id'));
 if(ids.length!==4)throw Error('模板必须恰有四页（当前 '+ids.length+' 页）。请下载并编辑基础模板。');
 for(const [idx,id] of ids.entries()){
  const link=rr.find(x=>x.id===id&&x.type==='slide');if(!link)throw Error('模板内的幻灯片关系损坏。');
  const f=join(pp,link.target),s=slides[idx],seen=new Set(),input=xmlPart(z,f);
  let out=input.replace(/<p:sp(?:\s[^>]*)?>[\s\S]*?<\/p:sp>/g,shape=>{
   const tag=shape.match(/<p:cNvPr\b[^>]+>/)?.[0]||'',name=attr(tag,'name');
   if(!name.startsWith('SUV.'))return shape;const slot=name.slice(4);
   if(!Object.hasOwn(s.v,slot))return shape;
   if(seen.has(slot))throw Error('第 '+(idx+1)+' 页有重名占位符 '+name+'。');seen.add(slot);
   return slot===s.slot&&s.chart?embedChart(z,f,shape,s.chart,idx+1):fillText(shape,s.v[slot]??'');
  });
  const required=Object.keys(s.v).filter(k=>!seen.has(k));
  if(required.length)throw Error('第 '+(idx+1)+' 页缺少占位符：'+required.map(k=>'SUV.'+k).join('、')+'。请使用兼容模板。');
  renderPart(z,f,out);
  const notes=rels(xmlPart(z,relPath(f))).find(x=>x.type==='notesSlide');if(notes){const nf=join(f,notes.target);if(z[nf]){const nx=xmlPart(z,nf),marker='SUV_NOTES_'+(idx+1);if(nx.includes(marker))renderPart(z,nf,nx.replace(marker,()=>esc(s.notes)));}}
 }
 return new Blob([zipSync(z,{level:4})],{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'});
}
