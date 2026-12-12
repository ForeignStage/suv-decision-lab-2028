import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {spawn} from "node:child_process";
const base=fileURLToPath(new URL("./web/",import.meta.url)), mime={html:"text/html; charset=utf-8",mjs:"text/javascript",js:"text/javascript",css:"text/css",json:"application/json",wasm:"application/wasm",svg:"image/svg+xml",pdf:"application/pdf",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation"};
const server=http.createServer((req,res)=>{try{if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405).end();return}
 const pathname=decodeURIComponent(new URL(req.url,"http://127.0.0.1/").pathname), f=path.resolve(base,"."+(pathname.endsWith("/")?pathname+"index.html":pathname));
 if(!f.startsWith(base)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404).end();return}
 res.writeHead(200,{"Content-Type":mime[f.split(".").pop()]||"application/octet-stream","Content-Length":fs.statSync(f).size});if(req.method==="HEAD")res.end();else fs.createReadStream(f).pipe(res);
}catch{res.writeHead(400).end();}});
server.on("error",e=>{if(e.code==="EADDRINUSE")server.listen(0,"127.0.0.1");else throw e;});
server.on("listening",()=>{const u="http://127.0.0.1:"+server.address().port+"/";console.log("Local URL: "+u+"  (Ctrl+C to stop)");if(!process.argv.includes("--no-open")&&process.platform==="win32"){spawn("rundll32.exe",["url.dll,FileProtocolHandler",u],{detached:true,stdio:"ignore",windowsHide:true}).unref();}});
server.listen(8765,"127.0.0.1");
