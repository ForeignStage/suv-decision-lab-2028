import {assumptionOrigin} from './engine.js';
import {zipSync,unzipSync,strToU8,strFromU8} from './vendor/slides/fflate.mjs';
import {checkExport} from './release.js';
import {STANDARD_TEMPLATE_SHA256} from './build-info.js';
import {sha256} from './vendor/identity/sha256.mjs';
import {evidenceFacets} from './retrieval.js';
import {selectComparableFuelYoyPair} from './market-pairs.js';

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
 const xy=spec.kind==='xy';
 const data=row(1,st('A',1,xy?'上市后三年累计增量销量（万辆）':'时期或统计对象')+st('B',1,spec.metric+'（'+spec.unit+'）')+(xy?st('C',1,'情景与本次选择'):''))+items.map((d,i)=>row(i+2,(xy?nr('A',i+2,d.x):st('A',i+2,d.label))+nr('B',i+2,d.v)+(xy?st('C',i+2,d.label):''))).join('')+row(items.length+4,st('A',items.length+4,'来源')+st('B',items.length+4,spec.source));
 const w={'[Content_Types].xml':xml+'<Types xmlns="'+CT+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':relXml([['rId1','officeDocument','xl/workbook.xml']]),
 'xl/workbook.xml':xml+'<workbook xmlns="'+XL+'" xmlns:r="'+R+'"><sheets><sheet name="'+sheet+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':relXml([['rId1','worksheet','worksheets/sheet1.xml'],['rId2','styles','styles.xml']]),
 'xl/worksheets/sheet1.xml':xml+'<worksheet xmlns="'+XL+'"><cols><col min="1" max="1" width="36" customWidth="1"/><col min="2" max="2" width="62" customWidth="1"/></cols><sheetData>'+data+'</sheetData></worksheet>',
 'xl/styles.xml':xml+'<styleSheet xmlns="'+XL+'"><fonts count="1"><font><sz val="11"/><name val="Microsoft YaHei"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'};
 return zipSync(Object.fromEntries(Object.entries(w).map(([k,v])=>[k,strToU8(v)])),{level:4});
}
const rgb=c=>'<a:solidFill><a:srgbClr val="'+c+'"/></a:solidFill>';
const txp=(sz=1200,col='47596A')=>'<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="'+sz+'">'+rgb(col)+'<a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/></a:defRPr></a:pPr><a:endParaRPr lang="zh-CN"/></a:p></c:txPr>';
const titleP=(txt,sz,b)=>'<a:p><a:r><a:rPr lang="zh-CN" sz="'+sz+'" b="'+b+'">'+rgb('192F45')+'<a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/></a:rPr><a:t>'+esc(txt)+'</a:t></a:r></a:p>';
function chartXml(s){
 if(s.kind==='xy')return scatterXml(s);
 const n=s.items.length, last=n+1,precision=Math.min(6,Math.max(0,...s.items.map(x=>String(Math.abs(x.v)).split('.')[1]?.length||0))),fmt='#,##0'+(precision?'.'+'0'.repeat(precision):''),f='数据!';
 const pts=(a)=>a.map((v,i)=>'<c:pt idx="'+i+'"><c:v>'+esc(v)+'</c:v></c:pt>').join('');
 const dpts=s.items.map((d,i)=>'<c:dPt><c:idx val="'+i+'"/><c:invertIfNegative val="0"/><c:spPr>'+rgb(d.color||'375C77')+'<a:ln><a:noFill/></a:ln></c:spPr></c:dPt>').join('');
 const grid='<c:majorGridlines><c:spPr><a:ln w="6350">'+rgb('D6DADD')+'</a:ln></c:spPr></c:majorGridlines>';
 const valmin=Math.min(0,...s.items.map(x=>x.v)),valmax=Math.max(0,...s.items.map(x=>x.v));
 const target=(valmax-valmin||1)*1.28/5,decade=10**Math.floor(Math.log10(target)),step=( [1,2,2.5,5,10].find(x=>x>=target/decade)||10)*decade;
 const min=valmin<0?-Math.ceil(Math.abs(valmin)*1.2/step)*step:0,max=valmax>0?Math.ceil(valmax*1.2/step)*step:(valmin===0?1:0);
 return xml+'<c:chartSpace xmlns:c="'+C+'" xmlns:a="'+A+'" xmlns:r="'+R+'"><c:lang val="zh-CN"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/>'+titleP(s.metric+'（'+s.unit+'）',1500,1)+titleP(s.chartSource,1200,0)+'</c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>'+f+'$B$1</c:f><c:strCache><c:ptCount val="1"/>'+pts([s.metric+'（'+s.unit+'）'])+'</c:strCache></c:strRef></c:tx><c:spPr>'+rgb('375C77')+'<a:ln><a:noFill/></a:ln></c:spPr><c:invertIfNegative val="0"/>'+dpts+'<c:cat><c:strRef><c:f>'+f+'$A$2:$A$'+last+'</c:f><c:strCache><c:ptCount val="'+n+'"/>'+pts(s.items.map(x=>x.label))+'</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>'+f+'$B$2:$B$'+last+'</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="'+n+'"/>'+pts(s.items.map(x=>x.v))+'</c:numCache></c:numRef></c:val></c:ser><c:dLbls><c:numFmt formatCode="'+fmt+'" sourceLinked="0"/>'+txp(1300,'192F45')+'<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls><c:gapWidth val="78"/><c:axId val="1001"/><c:axId val="1002"/></c:barChart><c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>'+txp()+'<c:crossAx val="1002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/><c:max val="'+max+'"/><c:min val="'+min+'"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>'+grid+'<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>'+txp(1200)+'<c:crossAx val="1001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/><c:majorUnit val="'+step+'"/></c:valAx></c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>';
}
function scatterXml(s){
 const pts=s.items,n=pts.length,ct='数据!',final=n+1;
 const title=(one,two='')=>'<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/>'+titleP(one,two?1550:1200,two?1:0)+(two?titleP(two,1200,0):'')+'</c:rich></c:tx><c:overlay val="0"/></c:title>';
 const ref=(col,values)=>'<c:numRef><c:f>'+ct+'$'+col+'$2:$'+col+'$'+final+'</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="'+n+'"/>'+values.map((v,i)=>'<c:pt idx="'+i+'"><c:v>'+v+'</c:v></c:pt>').join('')+'</c:numCache></c:numRef>';
 const marker=(sym,fill,size)=>'<c:marker><c:symbol val="'+sym+'"/><c:size val="'+size+'"/><c:spPr>'+rgb(fill)+'<a:ln w="21000">'+rgb('163750')+'</a:ln></c:spPr></c:marker>';
 const ptShapes=pts.map((p,i)=>'<c:dPt><c:idx val="'+i+'"/>'+marker(p.current?'diamond':p.goal?'square':'circle',p.current?'D49B5C':p.goal?'DED0BA':p.gate?'FAFAF6':'597D93',p.current?13:9)+'</c:dPt>').join('');
 function limits(nums,zero,floorAtZero=false){
   let lo=Math.min(...nums),hi=Math.max(...nums);if(zero){lo=Math.min(0,lo);hi=Math.max(0,hi);}
   const range=hi-lo||Math.max(Math.abs(hi)*.12,.1),target=range/4;
   const decade=10**Math.floor(Math.log10(target)),step=([1,2,2.5,5,10].find(v=>v>=target/decade)||10)*decade;
   let min=Math.floor((lo-range*.08)/step)*step,max=Math.ceil((hi+range*.08)/step)*step;
   if(floorAtZero)min=Math.max(0,min);if(min===max)max+=step;
   return {min:Number(min.toPrecision(12)),max:Number(max.toPrecision(12)),step:Number(step.toPrecision(12))};
 }
 const xax=limits(pts.map(p=>p.x),false,true),yax=limits(pts.map(p=>p.v),true);
 const priority=p=>p.current?3:p.gate?2:1; const hidden=pts.flatMap((p,i)=>pts.some((q,j)=>i!==j&&Math.abs(p.x-q.x)<(xax.max-xax.min)*.065&&(priority(q)>priority(p)||priority(q)===priority(p)&&j<i))?['<c:dLbl><c:idx val="'+i+'"/><c:delete val="1"/></c:dLbl>']:[]).join('');
 const axis=(id,which,lim,cross)=>'<c:valAx><c:axId val="'+id+'"/><c:scaling><c:orientation val="minMax"/><c:max val="'+lim.max+'"/><c:min val="'+lim.min+'"/></c:scaling><c:delete val="0"/><c:axPos val="'+which+'"/>'+(which==='l'?'<c:majorGridlines><c:spPr><a:ln w="5800">'+rgb('D6DADD')+'</a:ln></c:spPr></c:majorGridlines>':'')+(which==='b'?title('相对维持现款的累计增量销量（万辆）'):'')+'<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>'+txp(1200)+'<c:crossAx val="'+cross+'"/><c:crosses val="'+(which==='b'?'min':'autoZero')+'"/><c:majorUnit val="'+lim.step+'"/></c:valAx>';
 const ser='<c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>'+ct+'$B$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>三年净贡献（万元）</c:v></c:pt></c:strCache></c:strRef></c:tx><c:spPr><a:ln w="30000">'+rgb('284C69')+'</a:ln></c:spPr>'+marker('circle','375C77',8)+ptShapes+'<c:xVal>'+ref('A',pts.map(p=>p.x))+'</c:xVal><c:yVal>'+ref('B',pts.map(p=>p.v))+'</c:yVal><c:smooth val="0"/></c:ser>';
 return xml+'<c:chartSpace xmlns:c="'+C+'" xmlns:a="'+A+'" xmlns:r="'+R+'"><c:lang val="zh-CN"/><c:chart>'+title('上市后三年净贡献（万元）','菱形为本次估计'+(s.hasTarget?(s.goalAtCurrent?'，与客户门槛重合':'，方形为客户门槛'):'')+'　来源 '+s.chartSource)+'<c:plotArea><c:layout/><c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>'+ser+'<c:dLbls>'+hidden+'<c:numFmt formatCode="General" sourceLinked="0"/>'+txp(1200,'192F45')+'<c:dLblPos val="t"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls><c:axId val="2001"/><c:axId val="2002"/></c:scatterChart>'+axis(2001,'b',xax,2002)+axis(2002,'l',yax,2001)+'</c:plotArea><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>';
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
const cite=c=>c.id+'《'+c.report+'》'+(c.verified_locator||c.locator?'，'+String(c.verified_locator||c.locator).replace(/。+$/u,''):'');
function compactSources(cards){
 const groups=new Map(),compact=x=>String(x||'').replace(/\s+/g,' ').trim();
 for(const c of cards){
  const loc=compact(c.verified_locator||c.locator);
  // A short, complete pinpoint is more usable than cutting a filename in half.
  const fileLoc=loc.match(/([^\s，。、《》「」]+\.txt)\s*第\s*(\d+(?:\s*[、,，至–-]\s*\d+)*)\s*行/i);
  const ref=fileLoc?fileLoc[1]+' 第'+fileLoc[2]+'行':loc.replace(/[。；;]+$/,'');
  if(!groups.has(ref))groups.set(ref,[]);groups.get(ref).push(c);
 }
 const s=[...groups].map(([ref,set])=>set.map(c=>c.id+'《'+compact(c.report)+'》').join('、')+(ref?'，'+(set.length>1?'均见':'见')+ref:'')).join('。');
 // Large, unbounded third-party titles/locators still appear in full in the
 // notes and outline. Keep the slide locator complete, never a dangling "…".
 return [...s].length<=132?s:cards.map(c=>c.id).join('、')+' 的完整报告名与原文定位见本页备注';
}
const clean=x=>String(x??'').replace(/[\r\n]+/g,' ').trim();
function readablePeriod(text){const p=clean(text),m=p.match(/^(\d{4})-(\d{2})-(\d{2})\s*至\s*(\d{4})-(\d{2})-(\d{2})(.*)$/);return m&&m[1]===m[4]&&m[2]===m[5]?m[1]+' 年 '+Number(m[2])+' 月 '+Number(m[3])+'–'+Number(m[6])+' 日'+m[7]:p;}
const dimensions=(c,skip)=>{const f=evidenceFacets(c);return ['region','channel','metric_kind','body_type','powertrain','price_band','fact_type'].filter(k=>k!==skip).map(k=>f[k]||'').join('|');};
function periodKey(c){
 // Only two separately identified full months with the same calendar month may share a chart.
 // All unsupported periods and partial windows get an individual plot.
 const p=clean(c.period);const y=p.match(/(?:19|20)\d{2}\s*[-年.\/]\s*(\d{1,2})/);
 const isFull=/整月|全月/.test(p)||c.period_kind==='整月';
 return isFull&&y?[c.metric,c.unit,c.object||'',c.measure||'',dimensions(c),y[1].padStart(2,'0')].join('~'):'one:'+c.id;
}
function marketContent(cards){
 const list=cards.filter(c=>c&&Number.isFinite(c.value)&&c.unit&&c.period);
 if(!list.length)return {title:'用区域订单验证改款需求',chart:null,lead:'销售团队按目标价位和地区汇总零售数据。',note:'优先核对有效订单和退订量。',limit:'由销售团队补充目标价位燃油 SUV 的零售和有效订单，再提交销量区间。',caption:'导入月报并选定统计期后生成市场图。',source:'',notes:'下一步是选入同一时期、同一地区的市场实绩。'};
 const groups=new Map();for(const c of list){const k=periodKey(c);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
 const pair=selectComparableFuelYoyPair(list),agg=pair?.agg,sub=pair?.sub;
 const cross=Boolean(agg&&sub);
 const chosen=cross?[agg,sub]:[...groups.values()].sort((a,b)=>b.length-a.length)[0].slice(0,4).sort((a,b)=>clean(a.period).localeCompare(clean(b.period)));
 const extra=list.find(c=>!chosen.includes(c)&&/部分月/.test(c.period))||list.find(c=>!chosen.includes(c)), display=extra||chosen[0],first=chosen[0];
 const upper=chosen.every(c=>/整月|全月/.test(c.period)||c.period_kind==='整月');
 const source=chosen.map(cite).join('；');
 const suv=list.find(c=>/SUV/i.test(c.object||c.metric)&&/全部动力|全动力/.test((c.object||'')+c.metric)&&/同比/.test(c.metric)&&c.unit==='%'&&c.period===agg?.period);
 const diff=(a,b)=>Number((a-b).toFixed(6));
 const spread=cross?diff(sub.value,agg.value):0, change=chosen.length>1?diff(chosen.at(-1).value,chosen[0].value):0;
 const last=chosen.at(-1),edition=c=>clean(c.period).split(/[，,]/)[0].replace(/^(\d{4})-(\d{2})$/,'$1 年 $2 月');
 const coll=chosen.length===2?'两次':'这些';
 const dec=chosen.every(c=>/^(?:19|20)\d{2}\s*[-年]\s*12(?:月|[，,])/.test(c.period));
 const deltaUnit=String(first.unit).normalize('NFKC').trim()==='%'?'个百分点':first.unit;
 const fullMeasure=first.measure||first.metric.replace(/^全国乘用车/,'');
 const titleMeasure=[...fullMeasure].length<=11?fullMeasure:(/同比/.test(fullMeasure)?'同比增速':/环比/.test(fullMeasure)?'环比增速':'观测值');
 const headline=cross?(spread===0?'燃油乘用车和总体的同比增速相同':'燃油乘用车同比增速比总体'+(spread<0?'低 ':'高 ')+num(Math.abs(spread))+' 个百分点'):
    chosen.length>1&&upper?(dec&&chosen.length===2?'两个 12 月':'首末两个整月')+'的'+titleMeasure+(change===0?'持平':'相差 '+num(Math.abs(change))+' '+deltaUnit):'当前市场观测及其决策含义';
 return {
  title:headline,chartCards:chosen,sideCard:extra||null,
  chart:{crossSection:cross,metric:cross?'乘用车零售量同比增速':first.metric,unit:first.unit,items:chosen.map((c,i)=>({label:cross?(c.object==='燃油车'?'其中：燃油车':c.object):clean(c.period).replace(/[，,]\s*整月$/,'').replace(/^(\d{4})-(\d{2})$/,'$1年$2月'),v:c.value,color:cross&&i===1?'8F5936':'375C77'})),chartSource:(cross?first.period+'　':'')+'来源 '+chosen.map(c=>c.id).join('、')+'　报告与定位见页脚',source},
  lead:cross?edition(agg)+'，全国乘用车零售同比 '+sign(agg.value)+'%，其中燃油乘用车 '+sign(sub.value)+'%。':chosen.length>1?edition(first)+'为 '+num(first.value)+' '+first.unit+'，'+edition(last)+'为 '+num(last.value)+' '+last.unit+'。':'当前有一条同口径观测。',
  note:display.id+'　'+display.metric+' '+num(display.value)+' '+display.unit+'。'+readablePeriod(display.period)+'。',
  limit:'请核对目标价位订单与现款基线。',
  caption:cross?(suv?'同月全部动力 SUV 同比 '+sign(suv.value)+'%（'+suv.id+'）。分别按动力与车身统计。':'燃油乘用车涵盖多种车身类型。'):upper?(chosen.length>1?'比较两个年份的同月读数。':'统计范围为所列对象与月份。'):/部分月|短窗口/.test(first.period)?'部分月维持原统计窗口。':'统计期间见原文。',
  source:'图据　'+compactSources(chosen)+(extra?'。补充　'+compactSources([extra]):''),
  notes:list.map(c=>[cite(c),c.metric+' '+num(c.value)+' '+c.unit,c.period,c.source_url||'',c.status||'',c.quote||''].filter(Boolean).join('。')).join('\n')
 };
}
function getContent(raw,r,release,mode){
 const a=raw.assumptions,m=marketContent(r.market||[]),id=a.evidence_id||'客户试算',g=r.gates||{},gap=r.units-r.threshold;
 const downCap=r.downUnits*r.per,cap=g.maxBudgetYuan??r.units*r.per,minPer=g.minPerYuan??(r.units>0?Math.ceil(r.cost*100/r.units)/100:null);
 const money=v=>num(Math.abs(v)>=10000?v/10000:v)+(Math.abs(v)>=10000?' 万元':' 元');
 const n0=BigInt(Math.round(r.cost*100))%BigInt(Math.round(r.per*100))===0n;
 const cc=BigInt(Math.round(r.cost*100)),pp=BigInt(Math.round(r.per*100)),at=u=>Number(BigInt(u)*pp-cc)/100;
 const points=new Map();
 function put(u,l){const p=points.get(u)||{x:u/10000,v:at(u)/10000,roles:[]};p.roles.push(l);p.label=p.roles.join(' / ');p.current=p.roles.includes('本次');p.gate=p.roles.includes('回本门槛');p.goal=p.roles.includes('客户门槛');points.set(u,p);}
 put(r.downUnits,'下行');put(r.threshold,'回本门槛');put(r.baseUnits,'基准');put(r.units,'本次');
 const t=r.target,hasTarget=Number.isFinite(t?.amount)&&t.amount>0,missed=hasTarget&&!t.met;
 const targetCap=hasTarget?t.maxBudgetYuan:null,targetPer=hasTarget?t.minPerYuan:null;
 const downTargetFen=hasTarget?BigInt(r.downUnits)*pp-BigInt(Math.round(t.amount*100)):0n;
 const downTargetCap=downTargetFen>=0n?Number(downTargetFen)/100:null;
 const capClause=v=>v==null?'即使零投入也无法达标':'达标投入上限 '+money(v);
 if(hasTarget)put(t.units,'客户门槛');
 if(points.size===1){const cushion=Math.max(1,Math.ceil(r.threshold/10));if(r.threshold>0)put(Math.max(0,r.threshold-cushion),'敏感性参考');put(r.threshold+cushion,'敏感性参考');}
 const finance={metric:'三年净贡献',unit:'万元',kind:'xy',items:[...points.values()].sort((x,y)=>x.x-y.x),hasTarget,goalAtCurrent:hasTarget&&t.units===r.units,chartSource:assumptionOrigin(a),source:id+'，'+(a.sales_horizon||'上市后三年、相对维持现款的累计增量销量')+'。横轴为万辆，纵轴为万元。相同销量合并，当前用菱形标出。'};
 const currTurn=r.threshold===0?'本次一次性投入为零。':n0?'回本线 '+num(r.threshold)+' 辆，低于此线则暂缓。':'覆盖投入至少要 '+num(r.threshold)+' 辆，低于此线则暂缓。';
 const downSentence=hasTarget?'当前 '+num(r.units)+' 辆，'+capClause(targetCap)+'。'+(r.units!==r.downUnits?'下行 '+num(r.downUnits)+' 辆，'+capClause(downTargetCap)+'。':targetCap!=null&&targetCap<r.cost?'现报价至少下调 '+money(r.cost-targetCap)+' 才能达标。':''):'下行按 '+num(r.downUnits)+' 辆计，回本预算上限 '+money(downCap)+'。'+(downCap<r.cost?'原预算至少下调 '+money(r.cost-downCap)+'才能回本。':downCap===r.cost?'现报价刚好回本，提交复审。':'现预算低于上限，销售团队核实订单转化。');
 const gapSentence=gap>0?'高出回本线 '+num(gap)+' 辆。':gap<0?'距回本线还差 '+num(-gap)+' 辆。':r.net===0?'当前销量恰好回本。':'当前销量刚达到整辆回本门槛。';
 const pending=r.review?.items||[];
 const isStale=x=>x?.stale??!!r.review?.stale;
 const decisionKeys=['sales','segment','economics','budget'];
 const byTask=k=>pending.find(x=>x.key==='task:'+k||(!x.key&&x.kind!=='evidence'&&x.targetId===k));
 const taskItems=decisionKeys.map(byTask).filter(Boolean),stale=taskItems.some(isStale);
 const state=x=>({pending:'待核实',verified:'已核实',confirmed:'已核实',blocked:'有异议',disputed:'有异议',pass:'已核实',fail:'有异议',done:'已核实'}[x]||clean(x)||'待核实');
 const isConfirmed=x=>/已核|已确认|通过|已验证|verified|confirmed|^pass$|^done$/.test(String(x))&&!/未|不通过/.test(String(x));
 const done=taskItems.filter(v=>!isStale(v)&&isConfirmed(v.status)).length;
 const reviewNote=stale?'假设已更新，复核 '+taskItems.filter(isStale).length+' 项立项条件。':done===4?'四项立项条件已核实。':done?'立项条件已核实 '+done+' 项，待核实 '+(4-done)+' 项。':'核实销量、细分市场、成本和预算。';
 const commonNote='客户假设 '+id+'。按上市后三年相对维持现款的净增量试算。采用未折现口径，税费、残值和替代项目回报由财务另计。';
 const verdict=missed?(r.net>0?'项目可回本，须提高收益以达到客户目标':'保留预算，按客户回报目标重议报价'):r.net>0?(r.downNet<0?'本次预计盈利，下行情景转亏':'预计三年增量贡献可覆盖投入'):r.net<0?'暂缓原预算，按回本上限重谈报价':'项目刚好回本，复审后再定预算';
 const ask=missed?'未达门槛，暂缓拨款':r.net>0?(mode==='final'?'有条件提交表决':'先核销量，再审拨款'):r.net<0?'保留预算，暂缓拨款':'复审，等待正回报';
 const releaseMark=(mode==='final'?'正式外发':'审阅草稿')+'   /   '+release.id;
 const releaseIssues=release.issues||[],cautions=release.cautionIds||[];
 const reviewCard=cardId=>pending.find(x=>x.key==='card:'+cardId||x.kind==='evidence'&&x.targetId===cardId);
 const riskText=cardId=>{const v=reviewCard(cardId),related=releaseIssues.filter(x=>(x.ids||[]).includes(cardId)).map(x=>x.code+' '+x.label+' '+x.detail).join(' ');
   const hint=/冲突|矛盾|conflict/i.test(related)?'数值冲突':v&&isStale(v)?'待复核':v?.status==='需补证'||/待补证|需补证/.test(related)?'待补证':/缺少可用定位或数值/.test(related)?'缺少定位或数值':/核验依据不完整/.test(related)?'核验依据不完整':'待核';return cardId+' '+hint;};
 const riskCards=[...new Set(cautions)].sort((a,b)=>Number(/待补证|冲突/.test(riskText(b)))-Number(/待补证|冲突/.test(riskText(a))));
 const riskRibbon=riskCards.slice(0,4).map(riskText).join('、')+(riskCards.length>4?' 等 '+riskCards.length+' 项':'');
 const releaseBrief=release.ready?(mode==='draft'?'核验通过，可生成正式稿。':'已通过本次外发检查。'):'外发前复核　'+(riskRibbon||short(releaseIssues[0]?.label||release.summary||'核实记录',53))+'。';
 const issuesForNotes=releaseIssues.map(i=>i.code==='task'?i.label:[i.label,i.detail].filter(Boolean).join('，')).join('\n');
 const targetTurn=hasTarget?'回本需 '+num(r.threshold)+' 辆，达到 '+money(t.amount)+' 目标需 '+num(t.units)+' 辆。'+(missed?'本次还差 '+num(Math.abs(t.gapUnits))+' 辆。':'当前达到客户门槛。'):'';
 // The decision engine is shared with the web view and outline. Keep its scope wording
 // in visible text; chart-specific captions identify the actual plotted observations.
 if(typeof r.marketFinding==='string'&&r.marketFinding.trim())m.lead=r.marketFinding;
 if(typeof r.marketLimits==='string'&&r.marketLimits.trim())m.limit=r.marketLimits;
 const marketText=[m.lead,m.limit,m.caption].join(' ');
 const issues=r.marketIssues||[];
 if(issues.length){
   const reason=issues[0].message||r.marketFinding||'相同统计口径出现不同数值，请核对原文。';
   m.caption='未采信　'+short(reason,120);
   m.notes+='\n冲突记录　'+issues.map(x=>(x.ids||[]).join('、')+' '+x.message).join('\n');
   if(!m.chart){m.title='先核对来源，再更新销量判断';m.note='争议记录　'+(issues[0].ids||[]).join('、');}
 }
 const future=r.nonHistorical||[];
 const heldType=c=>({withdrawn:'已撤回',correction_pending:'更正待核'}[c.citation_status]||'');
 const futureLabel=c=>heldType(c)?c.id+'（'+heldType(c)+'，未引用）':[c.id,'（'+({forecast:'预测',target:'目标',unknown:'事实类型待核'}[c.fact_type]||'事实类型待核')+'）',c.metric,Number.isFinite(c.value)?num(c.value)+' '+c.unit:'',c.period].filter(Boolean).join(' ');
 if(future.length){
    if(!m.chart)m.title='用历史实绩核对销量预期';
    m.caption=(future.every(heldType)?'未引用　':'未计入历史观测图　')+short(future.map(futureLabel).join('。'),110)+'。';
    if(issues.length)m.note='未入图　'+short(issues[0].message||r.marketFinding,96);
    m.notes+='\n非历史资料　'+future.map(c=>heldType(c)?futureLabel(c):futureLabel(c)+'。'+cite(c)+'。'+(c.source_url||'')).join('\n');
 }
 const shown=m.chartCards||[],aside=m.sideCard;
 const projectTag=c=>cautions.includes(c.id)?riskText(c.id).slice(c.id.length).trim():(release.ready||isConfirmed(reviewCard(c.id)?.status))?'已核':'待核';
 const projectGroups=new Map();for(const c of shown){const tag=projectTag(c);if(!projectGroups.has(tag))projectGroups.set(tag,[]);projectGroups.get(tag).push(c.id);}
 const reviewParts=[...projectGroups],namedReview=reviewParts.map(([tag,ids])=>ids.join('、')+' '+tag).join('，');
 // Imported card IDs are long hashes. Keep the exact references in the chart,
 // citation and notes; this narrow status field should convey the review state.
 const useCounts=shown.some(c=>Array.from(String(c.id)).length>6)||Array.from(namedReview).length>23;
 const countReview=reviewParts.map(([tag,ids])=>ids.length+' 项'+tag).join('，');
 const chartReview=!useCounts?namedReview:countReview.length<=20?countReview:
  shown.length+' 项引用，'+shown.filter(c=>projectTag(c)!=='已核').length+' 项待处理';
 const marketAudit=m.chart?'引用核验　'+chartReview:'补充同口径历史实绩';
 const sourceStamp=cs=>cs.length&&cs.every(c=>/已核对.*原文|原文已核对|已比对.*原文/.test(c.status||''))?'（原文已核对）':'';
 if(m.chart){
  m.chart.chartSource=(m.chart.crossSection?shown[0].period+'　':'')+'历史观测　图表出处 '+shown.map(c=>c.id).join('、');
  if(aside)m.note='旁注 '+aside.id+'（项目'+projectTag(aside)+'）　'+aside.metric+' '+num(aside.value)+' '+aside.unit+'。'+readablePeriod(aside.period)+'。';
  else if(shown.length===1)m.note='本图展示一条观测。';
  else m.note='图中各柱的单位均为'+m.chart.unit+'。横轴区分'+(m.chart.crossSection?'统计对象':'观察对象或时期')+'。';
  const method=m.caption;
  m.caption='图表出处'+sourceStamp(shown)+'　'+compactSources(shown)+'。';
  m.source=aside?'旁注出处'+sourceStamp([aside])+'　'+compactSources([aside])+'。':'';
  if(issues.length||future.length){m.source=method+(aside?'　旁注出处 '+aside.id+' 见本页备注。':'');}
  // The market finding already identifies the observations being compared.
  m.notes+='\n原文与项目核验记录　'+shown.map(c=>[c.id,'资料记录 '+(c.status||'待核对原文'),'项目审阅 '+projectTag(c)].join('，')).join('。');
  if(aside)m.notes+='\n旁注 '+aside.id+'，资料记录 '+(aside.status||'待核对原文')+'，项目审阅 '+projectTag(aside)+'。';
 }
 const actionRows=[
 {owner:'销售与渠道',check:'汇总目标地区同价位燃油 SUV 的零售和订单转化，测算三年增量。',impact:'若增量低于 '+num(r.threshold)+' 辆，保留预算并重谈范围。'},
 {owner:'项目经理',check:'对照同价位竞品改款前后的销量，核实动力与车身交叉数据。',impact:'用区域订单校准单车销量，扣除同系分流后重算。'},
 {owner:'财务与采购',check:'用净成交价、返利、可变成本和供应商报价重算单辆贡献与投入。',impact:r.units>0&&minPer!=null?'本次每辆至少贡献 '+num(minPer)+' 元方能回本。低于此值须降预算。':'先确认新增订单，再测算单辆贡献。'},
 {owner:'产品委员会',check:'比较维持现款与其他预算用途，确定一次机会要求的最低回报。',impact:'收益持平或低于备选方案时，保留改款机会。'}
 ];
 const rawTable=r.actions||[];
 const slides=[
 {v:{title:verdict,question:raw.question,net:wan(r.net),active:'三年增量 '+num(r.units)+' 辆，相对维持现款',advice:ask,condition:downSentence,turn:hasTarget?targetTurn:gapSentence+' '+currTurn,source:'试算来源　'+assumptionOrigin(a)+'。三年未折现净贡献＝增量贡献－一次性投入。'},notes:[r.advice,r.condition,commonNote,'按本次销量，回本预算上限为 '+money(cap)+'。',downSentence,targetTurn,reviewNote,issuesForNotes].join(' ')},
 {v:{title:m.title,marketLead:m.lead,marketAudit,marketNote:m.note,limit:m.limit,marketCaption:m.caption,marketSource:m.source,marketChart:m.chart?null:'请选入市场实绩。'},chart:m.chart,slot:'marketChart',notes:m.notes+'\n解释　'+(r.marketFinding||marketText)+'　'+marketAudit},
 {v:{title:hasTarget?'满足客户回报要求，至少要多卖 '+num(t.units)+' 辆':r.threshold===0?'零增量已可覆盖本次零投入':!n0?'至少多卖 '+num(r.threshold)+' 辆才能覆盖投入':'多卖 '+num(r.threshold)+' 辆回本，再少一辆即亏',calcLead:'一次性投入 '+money(r.cost)+'，单辆增量贡献 '+num(r.per)+' 元。少卖 1,000 辆，净贡献减少 '+money(r.per*1000)+'。',threshold:hasTarget?'回本 '+num(r.threshold)+' 辆，客户门槛 '+num(t.units)+' 辆':num(r.threshold)+' 辆',gap:hasTarget?(missed?'本次较客户门槛少 '+num(Math.abs(t.gapUnits))+' 辆，净贡献还差 '+money(Math.abs(t.gapYuan))+'。':'本次净贡献已达 '+money(t.amount)+' 要求。'):gapSentence,baseDown:'下行 '+num(r.downUnits/10000)+' 万辆，'+wan(r.downNet)+'。基准 '+num(r.baseUnits/10000)+' 万辆，'+wan(r.baseNet)+'。',formula:'本次测算　'+num(r.units)+' 辆 × '+num(r.per)+' 元/辆 − '+money(r.cost)+' ＝ '+wan(r.net),calcSource:'回本销量＝投入÷单辆贡献，按整辆向上取整。'+(hasTarget?'达标销量＝（投入＋客户目标净贡献）÷单辆贡献，向上取整。':'')+'来源　'+id+' 客户试算。',financeChart:null},chart:finance,slot:'financeChart',notes:commonNote+' '+downSentence+' '+targetTurn+' 回本所需单辆贡献为 '+(minPer==null?'无有限值':num(minPer)+' 元/辆')+'。'},
 {v:{title:stale?'假设已有变化，重新核实后再表决':'用订单和报价确定是否立项',actionLead:stale?reviewNote+' 请更新核验记录。':reviewNote,next:'复议材料　订单对照、单辆净贡献及供应商报价。',actionSource:'分工依据　客户委托与 '+id+'。'},notes:'核实记录　'+reviewNote+'\n'+pending.map(x=>[x.key,x.label,x.owner,isStale(x)?'待复核（旧记录）':state(x.status),x.note].filter(Boolean).join('，')).join('\n')}
 ];
 for(let i=0;i<4;i++){
  const row=actionRows[i], review=byTask(decisionKeys[i]),owner=review?.owner||row.owner;
  slides[3].v['owner'+i]=owner+(review?'　'+(isStale(review)?'待复核':state(review.status)):'');
  slides[3].v['check'+i]=review?.note&&!isStale(review)?short(row.check,44)+' 记录　'+short(review.note,22):row.check;
  slides[3].v['impact'+i]=row.impact;
  slides[i].v.section=raw.brief_outline?.[i]||['预算建议','市场证据','财务测算','立项核实'][i];
  slides[i].v.releaseMark=releaseMark;
  slides[i].notes+='\n'+releaseMark;
 }
 slides[0].v.riskCue=release.ready?(mode==='final'?'外发检查通过':'核验完成，可生成正式稿'):(riskRibbon||short(releaseIssues[0]?.label||'待完成外发检查',45));
 if(!release.ready&&riskRibbon)slides[3].v.actionLead=reviewNote+' '+releaseBrief;
 if(hasTarget){
   const perClause=targetPer==null?'零销量下，提高单辆贡献也无法达标':'达标单辆贡献至少 '+num(targetPer)+' 元/辆';
   const currentTradeoffs='保持当前销量和单辆贡献，'+capClause(targetCap)+'。保持当前销量和投入，'+perClause+'。';
   slides[0].notes+='\n回本净贡献为 0 元，客户目标为 '+money(t.amount)+'。'+currentTradeoffs;
   slides[2].v.calcLead=currentTradeoffs;
   slides[2].notes+='\n单辆贡献的达标条件为（投入＋所需净贡献）÷当前销量，按分向上取整。'+currentTradeoffs;
   slides[3].v.impact0='核实后增量低于 '+num(t.units)+' 辆，按客户回报目标重谈报价。';
   slides[3].v.impact2=targetPer==null?'零销量下，提高单辆贡献也无法达标。':'按现销量和投入，'+perClause+'。';
   slides[3].v.impact3=targetCap==null?'即使零投入也无法达标，需重新核实增量或保留预算。':'按现销量和单辆贡献，'+capClause(targetCap)+'。';
   slides[3].v.next='净贡献至少 '+money(t.amount)+' 后再比较其他预算用途。'+(missed?'当前情景未达标，暂缓拨款。':'提交委员会表决。');
 }
 const bridge=r.volumeBasis,byYear=bridge?.by_year,rows=bridge?.canonical?.rows;
 if(raw.volume_bridge&&bridge?.applicable===true&&Number.isSafeInteger(bridge.net_units)&&bridge.net_units>=0&&bridge.net_units===r.units&&Array.isArray(byYear)&&byYear.length===3&&Array.isArray(rows)&&rows.length){
  const page=slides[2],origins=[...new Set(rows.map(x=>clean(x.source)).filter(Boolean))];
  const annual=byYear.map(y=>'第'+y.year+'年 '+sign(y.net_units)+' 辆').join('，');
  page.v.calcLead='本次销量按客户底稿扣除同系分流。'+annual+'，合计 '+num(bridge.net_units)+' 辆。';
  const ranges=origins.map(x=>x.match(/([^，,。!（）()\s]{1,28})!\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)/));
  // Combine contiguous references only if worksheet and column bounds agree.
  const rangeOK=ranges.length&&ranges.every((x,i)=>x&&x[1]===ranges[0][1]&&x[2]===ranges[0][2]&&x[4]===ranges[0][4]&&+x[3]<=+x[5]&&(!i||+x[3]===+ranges[i-1][5]+1));
  const cite=rangeOK?ranges[0][1]+'!'+ranges[0][2]+ranges[0][3]+':'+ranges.at(-1)[4]+ranges.at(-1)[5]:
   origins[0]&&[...origins[0]].length<=32?origins[0]+(origins.length>1?'等 '+origins.length+' 处':''):'客户年度表（'+origins.length+' 处来源）';
  page.v.calcSource='销量出处　'+cite+'。逐行依据见备注。'+(hasTarget?' '+capClause(targetCap)+'。':'');
  if(hasTarget)page.v.gap=(missed?'净贡献距目标尚差 '+money(Math.abs(t.gapYuan))+'。':'净贡献已达 '+money(t.amount)+'。')+(targetPer==null?'零销量无法达标。':'达标单辆贡献至少 '+num(targetPer)+' 元/辆。');
  const types={forecast:'预测',observed:'观察',simulation:'模拟',mixed:'混合口径'};
  page.notes+='\n本次累计增量销量由已采用的客户年度底稿生成。各行以维持现款为对照，按录入声明口径扣除同系分流。单位均为辆。'+
   '\n年度净增量　'+annual+'，三年合计 '+num(bridge.net_units)+' 辆。'+
   rows.map(x=>'\n第'+x.year+'年，'+clean(x.group)+'（'+(types[x.basis]||'来源属性待核')+'）。改款 '+num(x.refresh_units)+' − 维持现款 '+num(x.carryover_units)+' − 同系分流 '+num(x.diversion_units)+' ＝ '+sign(x.refresh_units-x.carryover_units-x.diversion_units)+' 辆。来源　'+clean(x.source)+'。').join('')+
   '\n销量明细由客户提供。';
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
 const mode=result.exportMode??'draft';if(!['draft','final'].includes(mode))throw Error('无效导出类型，只支持 draft 和 final。');
 const custom=templateArrayBufferOrNull!=null;
 const suppliedDigest=custom?Array.from(sha256(templateArrayBufferOrNull instanceof Uint8Array?templateArrayBufferOrNull:new Uint8Array(templateArrayBufferOrNull)),b=>b.toString(16).padStart(2,'0')).join(''):'base';
 // The pair exporter freezes the bundled template once for both drafts.
 const templateDigest=result.templateDigest==='base'&&suppliedDigest===STANDARD_TEMPLATE_SHA256?'base':suppliedDigest;
 if(result.templateDigest!=null&&result.templateDigest!==templateDigest)throw Error('模板指纹与实际文件不一致，请重新选择模板。');
 const release=checkExport(raw,{...result,exportMode:mode,templateDigest});
 if(!release?.id)throw Error('外发检查未产生可复核的输出标识。');
 if(mode==='final'&&!release.ready)throw Error('不能正式外发。'+(release.summary||'请完成全部核实。')+' '+(release.issues||[]).map(i=>[i.label,...(i.ids||[])].filter(Boolean).join(' ')).join('。'));
 let src=templateArrayBufferOrNull;if(src==null){const res=await fetch(new URL('./assets/template.pptx',import.meta.url));if(!res.ok)throw Error('未能加载四页模板。请检查本地运行包或网络连接。');src=await res.arrayBuffer();}
 const z=readTemplate(src),slides=getContent(raw,result,release,mode);
 const pp='ppt/presentation.xml',doc=xmlPart(z,pp),rr=rels(xmlPart(z,relPath(pp)));
 const ids=[...doc.matchAll(/<p:sldId(?=\s)[^>]*>/g)].map(([m])=>attr(m,'r:id'));
 if(ids.length!==4)throw Error('模板必须恰有四页（当前 '+ids.length+' 页）。请下载并编辑基础模板。');
 for(const [idx,id] of ids.entries()){
  const link=rr.find(x=>x.id===id&&x.type==='slide');if(!link)throw Error('模板内的幻灯片关系损坏。');
  const f=join(pp,link.target),s=slides[idx],seen=new Set(),input=xmlPart(z,f);
  // Pre-v3 templates predate the release stamp and market review annotation.
  // Append them to existing editable shapes without changing the source layout.
  if(!/name="SUV\.releaseMark"/.test(input)){const fallback=['source','marketSource','calcSource','actionSource'][idx];s.v[fallback]=s.v.releaseMark+'　'+s.v[fallback]+(idx===0?'　'+s.v.riskCue:'');}
  if(idx===1&&!/name="SUV\.marketAudit"/.test(input))s.v.marketNote=s.v.marketAudit+'。'+s.v.marketNote;
  let out=input.replace(/<p:sp(?:\s[^>]*)?>[\s\S]*?<\/p:sp>/g,shape=>{
   const tag=shape.match(/<p:cNvPr\b[^>]+>/)?.[0]||'',name=attr(tag,'name');
   if(!name.startsWith('SUV.'))return shape;const slot=name.slice(4);
   if(!Object.hasOwn(s.v,slot))return shape;
   if(seen.has(slot))throw Error('第 '+(idx+1)+' 页有重名占位符 '+name+'。');seen.add(slot);
   return slot===s.slot&&s.chart?embedChart(z,f,shape,s.chart,idx+1):fillText(shape,s.v[slot]??'');
  });
  const optional=new Set(['section','releaseMark','marketAudit','riskCue']);const required=Object.keys(s.v).filter(k=>!optional.has(k)&&!seen.has(k));
  if(required.length)throw Error('第 '+(idx+1)+' 页缺少占位符：'+required.map(k=>'SUV.'+k).join('、')+'。请使用兼容模板。');
  renderPart(z,f,out);
  const notes=rels(xmlPart(z,relPath(f))).find(x=>x.type==='notesSlide');if(notes){const nf=join(f,notes.target);if(z[nf]){const nx=xmlPart(z,nf),marker='SUV_NOTES_'+(idx+1);if(nx.includes(marker))renderPart(z,nf,nx.replace(marker,()=>esc(s.notes)));}}
 }
 return new Blob([zipSync(z,{level:4})],{type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'});
}
