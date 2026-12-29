export STEP=12
set -eu
umask 077
cd packages/archive
export HOLO_ARCHIVE_PERSIST_TO="$(mktemp -d "$TMPDIR/archive.XXXXXX")"
temp=$HOLO_ARCHIVE_PERSIST_TO
w=../../node_modules/.bin/wrangler
export WRANGLER_SEND_METRICS=false
cleanup() {
 if [ -n "${pid:-}" ]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi
 rm -rf -- "$temp"
}
trap cleanup EXIT
"$w" d1 migrations apply DB --local --persist-to "$temp" > "$temp/bootstrap.log" 2>&1 || { echo 'Local D1 setup failed'; exit 2; }
port=$(python3 -c 'import socket
with socket.socket() as s:
 s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
export ORIGIN="http://127.0.0.1:$port"
"$w" dev --local --ip 127.0.0.1 --port "$port" --inspector-port 0 --persist-to "$temp" --var DOOR_MODE:live --var DOOR_URL:"$ORIGIN/mcp" --var PUBLIC_DOCS_ORIGIN:"$ORIGIN" >"$temp/boot.log" 2>&1 &
pid=$!
for i in {1..100}; do
 if grep -q "Ready on .*:$port" "$temp/boot.log"; then break; fi
 kill -0 "$pid" 2>/dev/null || break
 sleep 0.2
done
grep -q "Ready on .*:$port" "$temp/boot.log" || { echo "Local preview not ready"; grep -i error "$temp/boot.log" |cut -c1-180; exit 2; }
echo "Disposable candidate preview $ORIGIN, local D1 and R2. No Vectorize or Workers AI."
node --input-type=module <<'NODE'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const step=Number(process.env.STEP), run=randomUUID().slice(0,8)
const live=new Set(), connections=[]
const redact=x=>String(x).replace(/holo_\S+/g,'[masked]').replace(/Bearer\s+\S+/gi,'[masked]').replace(/\/d\/[^"\s]+/g,'/d/[masked]')
function log(data){console.log(redact(JSON.stringify(data,(k,v)=>/shareToken|shareUrl|secret|^token$/i.test(k)&&v?'[present]':v)))}
function operator(...args){
 if(!process.env.HOLO_ARCHIVE_PERSIST_TO)throw Error('Missing local D1')
 const r=spawnSync('../../bin/holo',['clients',...args,'--local'],{encoding:'utf8',timeout:40000})
 const secrets=Array.from((r.stdout||'').matchAll(/^secret: (\S+)/gm),x=>x[1])
 log({args,exit:r.status,secretLines:secrets.length,text:redact((r.stdout||'').replace(/^door: .*$/gm,'')+(r.stderr||'')).trim()})
 if(r.status===0 && args[0]==='issue')live.add(args[1])
 if(r.status===0 && args[0]==='revoke')live.delete(args[1])
 return secrets[0]
}
const restricted='archive:read,archive:write',full=restricted+',share:manage,research:request,research:operate'
const issue=(name,scopes)=>operator('issue',name,'--scopes',scopes)
async function connect(key){
 if(!key)throw Error('No issued local client')
 const c=new Client({name:'archive-check',version:'1.0'})
 await c.connect(new StreamableHTTPClientTransport(new URL(process.env.ORIGIN+'/mcp'),{requestInit:{headers:{authorization:'Bearer '+key}}}))
 connections.push(c);return c
}
async function call(c,name,args={}){
 try{
 const reply=await c.callTool({name,arguments:args})
 let value=reply.structuredContent??reply.content?.[0]?.text
 if(typeof value==='string')try{value=JSON.parse(value)}catch{}
 log({name,args,isError:!!reply.isError,value})
 return value??{}
 }catch(e){log({name,error:redact(e.message)});return {}}
}
const one=step>=7?'fulcrum':'verify-'+run, two=step>=7?'laptop':'other-'+run
const doc={title:'Asterfield 2026-05-25',content:'Luminous orchid.\n\nSpring garden — on the terrace.'}
const read=(c,documentId)=>call(c,'get_document',{documentId})
try{
 if(step===2)operator('list')
 const key=issue(one,step===5?'archive:read':step<=3?restricted:full)
 const a=await connect(key)
 const b=step===5?null:await connect(issue(two,full))

 function archive(verb,...flags){
 const r=spawnSync('../../bin/holo',['archive',verb,'--local','--json',...flags],{encoding:'utf8',timeout:40000})
 log({verb,exit:r.status,summary:r.stdout.trim()||r.stderr.trim()})
 if(r.status!==0)throw Error('Could not '+verb)
 }
 archive('status');archive('journal-start')
 const {documentId}=await call(a,'store_document',doc)
 await call(a,'update_document',{documentId,content:'before pause'})
 operator('revoke',two)
 archive('pause');await call(a,'update_document',{documentId,content:'paused attempt'});await read(a,documentId)
 archive('collect','--out',process.env.HOLO_ARCHIVE_PERSIST_TO+'/collection')
 archive('resume');await new Promise(resolve=>setTimeout(resolve,2500));const fresh=await connect(key);await call(fresh,'update_document',{documentId,content:'after resume'});await read(fresh,documentId)
 archive('status')
}catch(e){log({interrupted:redact(e.message)});process.exitCode=2}
finally{
 for(const c of connections)await c.close()
 for(const name of live)operator('revoke',name)
 if(step<=3)operator('list')
}
NODE
