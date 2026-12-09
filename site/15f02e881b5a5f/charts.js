/* SVG scales, ticks, axes and inverse pointer mapping use the pinned local D3 distribution. */
import {evidenceFacets} from './retrieval.js';
const d3=globalThis.d3;
const F=(n,dp=2)=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:dp}).format(n);
const signed=(n,dp=2)=>(n>0?'+':'')+F(n,dp);
const node=(tag,txt,cls)=>{const v=document.createElement(tag);if(txt!==undefined)v.textContent=txt;if(cls)v.className=cls;return v;};
function svgLabel(sel,x,y,text,anchor='start',cls='axis-label'){return sel.append('text').attr('class',cls).attr('x',x).attr('y',y).attr('text-anchor',anchor).text(text);}
const dotColors={base:'#275a81',down:'#a56b2b',current:'#172d43'};

export function mountFinanceChart(root,legend,onUnits){
  let data=null,handler=null,hover=null,keyboard=null;
  root.tabIndex=0;root.setAttribute('role','slider');root.setAttribute('aria-label','在图中试算累计增量销量。左右键每次一百辆，按住 Shift 每次一辆。');
  root.addEventListener('click',e=>handler?.(e));root.addEventListener('pointermove',e=>hover?.(e));
  root.addEventListener('pointerleave',()=>root.querySelector('.float-tip')?.setAttribute('hidden',''));
  root.addEventListener('keydown',e=>keyboard?.(e));
  function draw(){
    const r=data;root.replaceChildren();legend.replaceChildren();handler=hover=keyboard=null;
    if(!r){root.setAttribute('aria-disabled','true');root.textContent='填写有效假设后显示销量与净贡献曲线。';return;}
    root.setAttribute('aria-disabled','false');
    const w=Math.max(240,Math.round(root.getBoundingClientRect().width)),small=w<450,h=small?257:253;
    const pad={l:small?57:65,r:small?12:22,t:32,b:47},x0=pad.l,x1=w-pad.r,y0=h-pad.b,y1=pad.t;
    const target=r.target||{amount:0,units:r.threshold},anchors=[r.baseUnits,r.downUnits,r.threshold,target.units],min0=Math.min(...anchors),max0=Math.max(1,...anchors);
    let lo=Math.max(0,Math.floor(Math.min(min0*.7,r.units===0?0:r.units<min0*.7?r.units*.86:Infinity))),hi=Math.max(1,Math.ceil(Math.max(max0*1.13,r.units>max0*1.13?r.units*1.07:0)));
    // Limits describe the illustrative chart viewport only. The numeric input accepts the full valid range.
    const x=d3.scaleLinear().domain([lo,hi]).nice(small?4:6).range([x0,x1]);[lo,hi]=x.domain();
    const net=u=>(u*r.per-r.cost);const yu=Math.max(Math.abs(net(lo)),Math.abs(net(hi)))>=100000?10000:1;
    const y=d3.scaleLinear().domain([Math.min(0,net(lo)/yu),Math.max(net(hi)/yu,1/yu)]).nice(5).range([y0,y1]);
    const xu=hi>=10000?10000:1, xname=xu===10000?'万辆':'辆',yname=yu===10000?'万元':'元';
    root.setAttribute('aria-valuemin',String(lo));root.setAttribute('aria-valuemax',String(hi));root.setAttribute('aria-valuenow',String(r.units));root.setAttribute('aria-valuetext',F(r.units)+' 辆，三年净贡献 '+signed(r.net/10000,6)+' 万元');
    const svg=d3.select(root).append('svg').attr('viewBox','0 0 '+w+' '+h).attr('width','100%').attr('height',h).attr('aria-hidden','true');
    const ny=y(0),tx=x(r.threshold);
    svg.append('rect').attr('x',x0).attr('y',y1).attr('width',x1-x0).attr('height',Math.max(0,ny-y1)).attr('fill','#edf2f6');
    svg.append('rect').attr('x',x0).attr('y',ny).attr('width',x1-x0).attr('height',Math.max(0,y0-ny)).attr('fill','#f8f3eb');
    svg.append('g').attr('class','v-axis').attr('transform','translate('+x0+',0)').call(d3.axisLeft(y).ticks(small?4:5).tickSize(-(x1-x0)).tickFormat(d=>F(d,5)).tickPadding(7));
    svg.append('g').attr('class','h-axis').attr('transform','translate(0,'+y0+')').call(d3.axisBottom(x).ticks(small?4:6).tickSize(4).tickPadding(6).tickFormat(v=>F(v/xu,4)));
    svgLabel(svg,x0,15,'三年净贡献（'+yname+'）');svgLabel(svg,x1,h-4,'累计增量销量（'+xname+'）','end');
    svg.append('line').attr('class','zero-line').attr('x1',x0).attr('x2',x1).attr('y1',ny).attr('y2',ny);
    svg.append('line').attr('class','threshold-line').attr('x1',tx).attr('x2',tx).attr('y1',y1).attr('y2',y0);
    const tl=svgLabel(svg,Math.min(x1-2,Math.max(x0+45,tx)),y1+12,'回本 '+F(r.threshold)+' 辆','middle','threshold-text');
    // Right/left anchoring keeps long break-even captions inside the chart viewport.
    if(tx>x1-55)tl.attr('text-anchor','end').attr('x',x1-3);else if(tx<x0+55)tl.attr('text-anchor','start').attr('x',x0+3);
    if(target.amount>0){
      const xx=x(target.units),yy=y(target.amount/yu);
      svg.append('line').attr('class','target-line').attr('x1',x0).attr('x2',xx).attr('y1',yy).attr('y2',yy);
      svg.append('line').attr('class','target-line').attr('x1',xx).attr('x2',xx).attr('y1',yy).attr('y2',y0);
      svg.append('circle').attr('cx',xx).attr('cy',yy).attr('r',4).attr('fill','#fff').attr('stroke','#9f661f').attr('stroke-width',2);
      svgLabel(svg,Math.min(x1-2,xx-3),Math.max(y1+29,yy-8),'达标 '+F(target.units)+' 辆','end','target-text');
    }
    svg.append('path').attr('class','sensitivity-line').attr('d','M'+x(lo)+','+y(net(lo)/yu)+'L'+x(hi)+','+y(net(hi)/yu));
    const points=[{key:'base',label:'基准',u:r.baseUnits,n:r.baseNet},{key:'down',label:'下行',u:r.downUnits,n:r.downNet},{key:'current',label:'当前',u:r.units,n:r.net}];
    const grouped=d3.group(points,p=>p.u);
    for(const [u,list] of grouped){
      const isCurrent=list.some(s=>s.key==='current'),p=list[0],g=svg.append('g').attr('transform','translate('+x(u)+','+y(p.n/yu)+')');
      if(isCurrent)g.append('circle').attr('r',8).attr('fill','white').attr('stroke',dotColors.current).attr('stroke-width',2.5);
      if(p.key==='down')g.append('path').attr('d','M0,-5 L5,0 L0,5 L-5,0 Z').attr('fill',dotColors.down);
      else g.append('circle').attr('r',4.5).attr('fill',dotColors[p.key]);
      g.append('title').text(list.map(i=>i.label).join(' / ')+' · '+F(u)+' 辆 · '+signed(p.n/10000,6)+' 万元');
      if(w>465){const positions=[...grouped.keys()],crowded=positions.some(v=>v!==u&&Math.abs(x(v)-x(u))<45);if(!crowded||isCurrent){const xx=x(u),yy=y(p.n/yu),above=yy-y1>24&&(!target.amount||Math.abs(xx-x(target.units))>55);svgLabel(svg,Math.min(x1-10,Math.max(x0+10,xx)),above?yy-11:Math.min(y0-3,yy+17),list.map(t=>t.label).join(' / '),xx<x0+30?'start':xx>x1-30?'end':'middle','point-caption');}}
    }
    for(const p of points){const item=node('span',undefined,'key-point key-'+p.key),glyph=node('i');glyph.setAttribute('aria-hidden','true');item.append(glyph,document.createTextNode(p.label+' '+F(p.u)+' 辆'));legend.append(item);}
    if([...grouped.values()].some(g=>g.length>1))legend.append(node('span','重合点以外圈标出当前情景','coincident'));
    const tip=node('output',undefined,'float-tip');tip.hidden=true;root.append(tip);
    const project=e=>{
      const rect=svg.node().getBoundingClientRect(),px=(e.clientX-rect.left)*w/rect.width,py=(e.clientY-rect.top)*h/rect.height;
      if(px<x0||px>x1||py<y1||py>y0)return null;
      // Snap within six screen pixels to an existing scenario or the integer break-even point.
      const snap=[r.threshold,target.units,r.baseUnits,r.downUnits,r.units].reduce((b,v)=>Math.abs(x(v)-px)<Math.abs(x(b)-px)?v:b,r.threshold);
      return Math.abs(x(snap)-px)<=6?snap:Math.max(0,Math.round(x.invert(px)));
    };
    handler=e=>{const u=project(e);if(u!==null){root.focus({preventScroll:true});onUnits(u);}};
    hover=e=>{const u=project(e);if(u===null){tip.hidden=true;return;}tip.textContent=F(u)+' 辆 · '+signed(net(u)/10000,4)+' 万元';tip.hidden=false;tip.style.left=Math.max(1,Math.min(w-168,x(u)-65))+'px';tip.style.top=Math.max(0,Math.min(y0-31,y(net(u)/yu)-34))+'px';};
    keyboard=e=>{const keys={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1};if(Object.hasOwn(keys,e.key)){e.preventDefault();onUnits(Math.max(0,Math.min(hi,r.units+(e.shiftKey?1:100)*keys[e.key])));}else if(e.key==='Home'||e.key==='End'){e.preventDefault();onUnits(e.key==='Home'?lo:hi);}};
  }
  const observer=new ResizeObserver(entries=>{const now=Math.round(entries[0].contentRect.width);if(root.dataset.lastWidth!==String(now)){root.dataset.lastWidth=String(now);draw();}});observer.observe(root);
  return r=>{data=r;draw();};
}

function periodGroup(c){
  const p=String(c.period||''),month=p.match(/(?:20\d{2})\s*(?:年|[-/])\s*(\d{1,2})/);
  const partial=/部分月|至|[0-9]日[-–—]|旬|周/.test(p)||c.period_kind==='部分月';
  const full=!partial&&(/整月|全月/.test(p)||c.period_kind==='整月');
  const m=month?Number(month[1]):null;
  const f=evidenceFacets(c),dimensions=[f.region,f.channel,f.fact_type,f.metric_kind,f.body_type,f.powertrain,f.price_band];
  return {key:full&&m?JSON.stringify([c.metric,c.unit,c.object||'',c.measure||'',m,...dimensions]):'single:'+c.id,tag:full?(m?m+' 月整月':'整月'):partial?'部分月 / 短窗口':'独立观测',partial};
}
export function renderMarketChart(root,cards,onSource,scope='',reviewStates=new Map(),cautionIds=new Set()){
  root.replaceChildren();const head=node('div',undefined,'subhead');head.append(node('h3','已选市场读数'),node('span',cards.length+' 项定量证据','stamp'));root.append(head);
  if(!cards.length){root.append(node('p','尚无可引用的定量资料。选取证据前，无法形成市场趋势判断。','explain'));return;}
  const groups=[...d3.group(cards,c=>periodGroup(c).key).values()].sort((a,b)=>b.length-a.length);
  const grid=node('div',undefined,'market-grid');root.append(grid);
  groups.forEach((items,i)=>{
    const c=items[0],g=periodGroup(c),box=node('section',undefined,'market-reading'+(g.partial?' partial':''));
    const rawVals=items.map(it=>it.value),lo=Math.min(0,...rawVals),hi=Math.max(0,...rawVals),max=hi===lo?hi+1:hi;
    const scale=d3.scaleLinear().domain([lo,max]).range([0,100]);
    const cap=node('div',undefined,'reading-cap');cap.append(node('span',g.tag,'reading-tag'),node('b',c.metric+'（'+c.unit+'）'));box.append(cap);
    for(const item of items){
      const row=node('button',undefined,'reading-row');row.type='button';row.title='展开 '+item.id+' 的原文出处';
      const label=node('span',undefined,'reading-label');label.append(node('span',item.period),node('strong',F(item.value,6)+' '+item.unit));
      row.append(label);
      if(items.length>1){const track=node('span',undefined,'reading-track'),bar=node('i'),zero=node('b');bar.style.left=Math.min(scale(0),scale(item.value))+'%';bar.style.width=Math.abs(scale(0)-scale(item.value))+'%';zero.style.left=scale(0)+'%';track.append(bar,zero);row.append(track);}
      row.append(node('span','来源 '+item.id+' · '+item.report+' ↗','reading-src'));
      const st=reviewStates.get(item.id);if(st||cautionIds.has(item.id))row.append(node('span',cautionIds.has(item.id)?'审阅草稿 · '+(st||'待核'):'人工'+st,'review-state'+(st==='已核'?' confirmed':'')));
      row.addEventListener('click',()=>onSource(item.id));box.append(row);
    }
    box.append(node('p',g.partial?'覆盖区间与整月不同，不能外推整月总量。':items.length>1?'同一指标、月份与单位。跨年观测不代表逐年连续趋势。':'单项读数，不能据此判断连续走势。','reading-note'));
    if(i>=4)box.hidden=true;grid.append(box);
  });
  if(groups.length>4){const btn=node('button','展开其余 '+(groups.length-4)+' 组口径','textbtn');btn.type='button';btn.addEventListener('click',()=>{for(const el of grid.children)el.hidden=false;btn.remove();});root.append(btn);}
  if(scope)root.append(node('p',scope,'market-scope'));
}
