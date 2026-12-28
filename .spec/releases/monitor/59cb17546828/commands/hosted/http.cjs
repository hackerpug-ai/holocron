const fs = require('node:fs');
const {addr,method,headers,data,timeout}=JSON.parse(fs.readFileSync(0,'utf8'));
async function main(){
 const r=await fetch(addr,{method,headers,body:data===null?undefined:JSON.stringify(data),redirect:"manual",signal:AbortSignal.timeout(timeout*1000)});
 process.stdout.write(JSON.stringify([r.status,await r.text()]));
}
main().catch(e=>{process.stderr.write(e.name);process.exitCode=1});
