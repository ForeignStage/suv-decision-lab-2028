import {evaluate,getOutline,validateCase} from './engine.js';
import {makeDeck} from './slides.js';
import {getReviewSnapshot} from './handoff.js';
import {checkExport} from './release.js';
import {STANDARD_TEMPLATE_SHA256,BUILD_ID} from './build-info.js';
import {contentHash} from './delivery.js';
import {zipSync,strToU8} from './vendor/slides/fflate.mjs';

const n=(v,d=0)=>v.toLocaleString('zh-CN',{maximumFractionDigits:d});
const net=y=>(y>0?'+':y<0?'−':'')+n(Math.abs(y)/10000,6);

// Freeze both snapshots before any I/O. Each review must bind to that scenario,
// even if the user edits the open case while the slide generator is running.
export function snapshots(raw,digest='base'){
  validateCase(raw);
  return [['base','基准','expected_incremental_units'],['downside','下行','downside_incremental_units']].map(([dir,label,key])=>{
    const copy=structuredClone(raw),a=copy.assumptions;
    if(a.active_incremental_units!==a[key])delete copy.volume_bridge;
    a.active_incremental_units=a[key];
    const result=evaluate(copy);
    result.review=getReviewSnapshot(copy);
    result.exportMode='draft';
    result.templateDigest=digest;
    result.release=checkExport(copy,result);
    return {dir,label,copy,result};
  });
}
export async function makePair(raw,template=null){
  const custom=template!=null;
  let tpl=custom?new Uint8Array(template).slice():null;
  const pair=snapshots(raw,custom?contentHash(tpl):'base');
  if(!custom){
    const res=await fetch(new URL('./assets/template.pptx',import.meta.url));
    if(!res.ok)throw Error('四页模板读取失败，请重新加载应用。');
    tpl=new Uint8Array(await res.arrayBuffer());
    if(contentHash(tpl)!==STANDARD_TEMPLATE_SHA256)throw Error('默认模板与应用版本不一致，请重新加载应用。');
  }
  const fields={'四页模板.pptx':tpl};
  const manifest={format:'hengyan.scenario-pair',schema_version:1,mode:'draft',build:BUILD_ID,
    template:custom?'custom':'base',scenarios:[],files:[]};
  const a=pair[0].copy.assumptions;
  const lines=['# 基准与下行复议记录','两套方案共用研究问题、证据、报价、单辆贡献、回报目标和四页模板，对照三年增量销量的影响。','上市后三年相对维持现款的增量销量 × 单辆贡献 − 一次性投入 ＝ 三年净贡献。按整辆向上取整计算回本和达标销量。',
    '投入 '+n(a.one_time_cost_yuan,2)+' 元，单辆贡献 '+n(a.contribution_per_unit_yuan,2)+' 元，最低净贡献 '+n(a.min_net_yuan??0,2)+' 元。','',
    '| 情景 | 增量（辆） | 净贡献（万元） | 回本（辆） | 达标（辆） | 建议 | 草稿编号 |',
    '|---|---:|---:|---:|---:|---|---|'];
  for(const {dir,label,copy,result:r} of pair){
    const deck=await makeDeck(copy,r,tpl);
    fields[dir+(dir==='base'?'/public.json':'/public_downside.json')]=strToU8(JSON.stringify(copy,null,2));
    fields[dir+'/四页决策汇报.pptx']=new Uint8Array(await deck.arrayBuffer());
    fields[dir+'/汇报提纲.md']=strToU8(getOutline(copy,r));
    manifest.scenarios.push({folder:dir,id:r.release.id,units:r.units,net_yuan:r.net,threshold_units:r.threshold,target_units:r.target.units,
      advice:r.advice,basis:copy.volume_bridge?'volume_bridge':'assumption'});
    lines.push('| '+[label,n(r.units),net(r.net),n(r.threshold),n(r.target.units),r.advice,r.release.id].join(' | ')+' |');
  }
  const [b,d]=pair.map(p=>p.result);
  const diff=(Math.round(d.net*100)-Math.round(b.net*100))/100;
  lines.push('',b.units===d.units?'这份委托的基准与下行销量相同，结论相同。':
    '从基准到下行，增量销量变化 '+n(d.units-b.units)+' 辆，三年净贡献变化 '+net(diff)+' 万元。'+
    (d.advice===b.advice?'建议未改变。':'建议由“'+b.advice+'”变为“'+d.advice+'”。'),
    '', '复现时导入 base 或 downside 目录内的 JSON。'+(custom?'请在「文件外发」替换为包内四页模板。':'使用随附版本的默认模板。')+
    '检查第 2 页的统计对象、期间与来源，第 3 页的可编辑图表和工作簿，第 1、4 页及提纲的复议条件。','',
    '销量底稿与情景一致时采用底稿，其余情景采用委托估计。自定义试算可下载本次审阅包。项目经理在“审阅交接”中移交核验记录，完成核验后在“文件外发”中生成正式稿。');
  fields['复议记录.md']=strToU8(lines.join('\n')+'\n');
  manifest.files=Object.entries(fields).map(([name,bytes])=>({name,bytes:bytes.length,sha256:contentHash(bytes)}));
  fields['对照清单.json']=strToU8(JSON.stringify(manifest,null,2));
  return new Blob([zipSync(fields,{level:3})],{type:'application/zip'});
}
