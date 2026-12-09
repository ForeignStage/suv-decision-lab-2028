// The comparison belongs to the current commission. Picking a row only applies
// its unit estimate through the same calculation path as the editable graph.
const labels={base:'基准',down:'下行'};

export function attachScenarioAction(row,{kind,units,currentUnits,sameAsBase=false},apply){
  if(!Object.hasOwn(labels,kind))return row;
  const cell=row.cells[0],doc=row.ownerDocument;
  cell.append(doc.createTextNode('　'));
  if(sameAsBase&&kind==='down'){
    const text=doc.createElement('small');text.textContent='同基准销量';cell.append(text);return row;
  }
  const chosen=units===currentUnits,label='采用'+labels[kind]+'销量',b=doc.createElement('button');
  b.type='button';b.className='textbtn';b.dataset.scenarioChoice=kind;
  b.textContent=chosen?'当前采用':label;
  b.setAttribute('aria-label',chosen?'当前采用'+labels[kind]+'销量':label);
  b.setAttribute('aria-disabled',String(chosen));
  b.title=chosen?'本次已使用这一销量':'仅替换本次累计增量销量为 '+units.toLocaleString('zh-CN')+' 辆，保留其余假设和资料';
  b.addEventListener('click',()=>{
    if(chosen)return;
    const parent=row.parentElement, hadFocus=doc.activeElement===b;
    apply(units);
    // Recalculation rebuilds the body of this same native table. Restore the
    // activated control, which now announces that its value is the one in use.
    if(hadFocus)parent?.querySelector('[data-scenario-choice="'+kind+'"]')?.focus({preventScroll:true});
  });
  cell.append(b);return row;
}
