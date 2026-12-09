import {makeDeck} from './slides.js';
import {getOutline} from './engine.js';
import {checkExport} from './release.js';
import {sha256} from './vendor/identity/sha256.mjs';
import {zipSync,unzipSync,strToU8,strFromU8} from './vendor/slides/fflate.mjs';
const CN='交付清单.json',PPT='决策汇报.pptx',MD='汇报提纲.md',max=50*1024*1024;
export const contentHash=u8=>Array.from(sha256(u8),b=>b.toString(16).padStart(2,'0')).join('');
export async function makeDeliveryPack(raw,result,template=null){
 const r={...result,exportMode:'final',templateDigest:template?contentHash(new Uint8Array(template)):'base'};
 const gate=checkExport(raw,r);r.release=gate;
 const deck=new Uint8Array(await (await makeDeck(raw,r,template)).arrayBuffer()),outline=strToU8(getOutline(raw,r));
 const fields={[PPT]:deck,[MD]:outline};
 const manifest={format:'hengyan.delivery',schema_version:1,app_build:gate.build,mode:'final',id:gate.id,case_id:raw.case_id,decision:r.advice,active_incremental_units:r.units,net_yuan:r.net,min_net_yuan:r.target.amount,net_target_units:r.target.units,breakeven_units:r.threshold,template:r.templateDigest,files:Object.entries(fields).map(([name,x])=>({name,bytes:x.length,sha256:contentHash(x)})),notice:'校验文件与包中清单的一致性。本清单不是发送人签名或真实拨款授权。'};
 fields[CN]=strToU8(JSON.stringify(manifest,null,2));return new Blob([zipSync(fields,{level:3})],{type:'application/zip'});
}
export async function verifyDeliveryPack(file){
 if(typeof file?.size!=='number'||file.size<=0||file.size>max)throw Error('请选择不超过 50 MB 的交付 ZIP 文件。');
 let z,seen=0,sum=0;try{z=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter(e){if(++seen>5||(sum+=e.originalSize)>max||![CN,PPT,MD].includes(e.name))throw Error('交付包结构不符');return true;}});}catch{throw Error('无法读取此交付包的三份文件。请使用工作台导出的正式交付 ZIP。');}
 if(!z[CN]||!z[MD]||!z[PPT]||z[CN].length>20000||seen!==3)throw Error('清单、PPT 或提纲缺失，或包结构不符合要求。');
 let m;try{m=JSON.parse(strFromU8(z[CN]));}catch{throw Error('交付清单无法读取。');}
 if(m?.format!=='hengyan.delivery'||m.schema_version!==1||m.mode!=='final'||!/^HY-F-[0-9A-F]{16}$/.test(m.id)||!Array.isArray(m.files)||m.files.length!==2)throw Error('不是本工作台支持的正式交付清单。');
 const files=[PPT,MD].map(name=>{const f=m.files.find(x=>x?.name===name);if(!f||!Number.isSafeInteger(f.bytes)||!(/^[a-f0-9]{64}$/).test(f.sha256))throw Error('清单的文件记录不完整。');return {name,match:z[name].length===f.bytes&&contentHash(z[name])===f.sha256};});
 const receipt=strFromU8(z[MD]).includes(m.id);return {id:m.id,files,ok:receipt&&files.every(f=>f.match)};
}
