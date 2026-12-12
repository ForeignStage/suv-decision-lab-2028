// Only the finance engine produces decisions. These controls re-use the ordinary
// unit-change path, so changed assumptions also invalidate previous reviews.
const byId=id=>document.getElementById(id);
const number=(n,d=0)=>n.toLocaleString('zh-CN',{maximumFractionDigits:d});
const wan=n=>(n<0?'−':n>0?'+':'')+number(Math.abs(n)/10000,6)+' 万元';
const choices=[['base','基准','baseUnits'],['threshold','回本线','threshold'],['down','下行','downUnits']];

export function recheck(r){
  const goal=r.target.amount>0, label=goal?'达到客户目标':'回本';
  const budget=r.target.maxBudgetYuan,per=r.target.minPerYuan;
  if(!r.units)return budget===null?'增量为零，即使免除投入也达不到目标。先向渠道核实有效订单。':
    '增量为零，只有零投入才可持平。请核实改款能带来的新增订单。';
  if(r.net===0&&!goal)return '三年贡献刚好覆盖投入。销量再少 1 辆就会亏损 '+number(r.per,2)+' 元。请比较其他项目回报后再表决。';
  if(!r.target.met){
    const terms=budget===null?'即使免除投入也有缺口':'投入上限为 '+number(budget/10000,6)+' 万元';
    return '按当前销量'+label+'，若单辆贡献不变，'+terms+'。若保持原投入，单辆贡献须提高到至少 '+number(per,2)+' 元。';
  }
  const start=goal?'达标至少需 ':'回本至少需 ';
  return start+number(r.target.units)+' 辆。若按下行估计 '+number(r.downUnits)+' 辆，净贡献为 '+wan(r.downNet)+'，'+
    (r.downNet<r.target.amount?'应暂缓原预算。':r.downNet===0?'仅能回本，需复审。':'仍需核实订单与单辆贡献。');
}

export function wireChoices(state,adopt){
  for(const [id,,key] of choices){
    byId('adopt-'+id).addEventListener('click',()=>{
      const r=state.result;
      if(!r||state.pendingQuestion||state.busy||r[key]===r.units)return;
      if(r.volumeBasis&&!window.confirm('切换后将改用手动销量。原底稿仍保留在“情景试算”，可重新采用。继续？'))return;
      adopt(r[key]);
    });
  }
}

export function refreshChoices(state){
  const r=state.result;
  byId('meeting-strip').hidden=!r;
  for(const [id,label,key] of choices){
    const b=byId('adopt-'+id);
    b.disabled=!r||!!state.pendingQuestion||state.busy;
    if(!r)continue;
    b.textContent=label+' '+number(r[key])+' 辆';
    b.setAttribute('aria-pressed',String(r.units===r[key]));
    b.title='只改三年累计增量，保持本次投入、单辆贡献和引用不变';
  }
  const pair=r?'基准 '+number(r.baseUnits)+' 辆、下行 '+number(r.downUnits)+' 辆':'完成有效试算后可下载';
  byId('decision-pair-info').textContent='对照包按'+(r?pair+'生成，含两套输入、PPTX、提纲和共用模板。':'已确认的基准与下行销量生成。');
  byId('pair-info').textContent=pair+'。沿用当前报价、单辆贡献、目标、引用和模板。仅供内部审阅，不替代当前试算。';
  if(!r)return;
  byId('switch-note').textContent=r.volumeBasis?'正在使用底稿':'仅改三年增量';
  const diff=Math.round(r.net*100)-Math.round(r.baseNet*100);
  byId('meeting-delta').textContent=r.units===r.baseUnits?
    '若切到下行，三年净贡献'+(r.downNet===r.baseNet?'不变':(r.downNet<r.baseNet?'将减少 ':'将增加 ')+number(Math.abs(Math.round(r.baseNet*100)-Math.round(r.downNet*100))/1e6,6)+' 万元'):
    r.advice+'，净贡献较基准'+(diff<0?'少 ': '多 ')+number(Math.abs(diff)/1e6,6)+' 万元';
}

// Comparisons use only intact public cards present in the active library.
// A client file may re-use a public ID, so the ID alone is never sufficient.
export function refreshContext(state,sameCard){
  const check=byId('market-check'),target=byId('market-context');
  const card=id=>state.cards.find(c=>c.id===id&&!c.excluded&&state.supplement.some(ref=>sameCard(c,ref)&&
    ['quote','body_type','powertrain','metric_kind','region','period_kind','channel','object','price_band'].every(k=>c[k]===ref[k]))&&
    !['withdrawn','correction_pending'].includes(c.citation_status)&&(!c.fact_type||c.fact_type==='observed')&&
    !state.result?.marketIssues?.some(issue=>issue.ids?.includes(id)));
  const partial=card('M03'),month=card('M04'),fuel=card('M06'),suv=card('M08');
  target.replaceChildren();
  check.hidden=!(state.result&&partial&&month);
  if(check.hidden){check.open=false;return;}
  const row=(a,b,conclusion)=>{
    const band=document.createElement('div');
    for(const item of [a,b]){
      const line=document.createElement('div'),link=document.createElement('a'),value=document.createElement('strong');
      link.href='#ev-source-'+item.id;
      link.textContent=item.id+' · '+(state.selected.has(item.id)?'已选':'库内备查');
      value.textContent=number(item.value,2)+item.unit;
      const name=document.createElement('span');
      name.textContent=item===partial?'10 月 1–18 日':item===month?'10 月整月':item===fuel?'燃油乘用车同比':'全动力 SUV 同比';
      line.append(link,value,name);band.append(line);
    }
    const explain=document.createElement('p');explain.textContent=conclusion;
    band.append(explain);target.append(band);
  };
  row(partial,month,'2026 年全国乘用车零售。周报的统计起点是 10 月 1 日。月报已包含这 18 天，两项不能相加，也不能据此计算环比。');
  if(fuel&&suv)row(fuel,suv,'2026 年 10 月零售同比。燃油乘用车覆盖多种车身，SUV 覆盖多种动力。两项不能相乘推算燃油 SUV 的变化。');
  const note=document.createElement('p');
  note.textContent='决策还缺同地区、同价位燃油 SUV 的订单与退订数据。对照维持现款的销量，扣除同系分流后再试算。库内备查项不会自动进入汇报。';
  target.append(note);
}
