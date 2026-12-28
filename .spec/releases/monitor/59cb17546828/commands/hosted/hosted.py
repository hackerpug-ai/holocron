import control as c
from control import *
import traceback
A,F,M=dbs
client='s10-'+rid[3:15]
probe='watch-'+rid[3:15]
key=lambda:'holo_'+secrets.token_hex(32)
cred,observer=key(),key()
share=str(uuid.uuid4());page=secrets.token_hex(32);hook=secrets.token_hex(32)
private=[cred,observer,token,share,page,hook]
stop=threading.Event()
def clean(t):
 for x in private:t=t.replace(x,'[private]')
 return re.sub(r'holo_[A-Za-z0-9_-]{12,}','[redacted]',t)
def log(n,what,**fields):
 with (b/f'S{n}.log').open('a') as f:print(clean(json.dumps(dict(at=now(),event=what,**fields))),file=f,flush=True)
def echo(what):print(now(),what,flush=True)
usage=dict(api_sql=0,rows_read=0,rows_written=0,http=0)
def sql(k,stmt,*params):
 usage['api_sql']+=1
 assert usage['api_sql']<420 and usage['rows_read']<500000 and usage['rows_written']<10000
 records=api('d1/database/'+c.state['databases'][k]+'/query','POST',dict(sql=stmt,params=list(params)))
 for row in records:
  assert row['success']
  for field in ['rows_read','rows_written']:usage[field]+=row['meta'].get(field,0)
 return records[-1]['results']
def wr(k,args,stdin=None,env={},promote=False):
 command=['node','scripts/promote-archive.mjs',*args] if promote else [str(w.parent/'node_modules/.bin/wrangler'),*args,'--config','wrangler.jsonc']
 extra={i:os.environ[i] for i in ['PATH','HOME','TMPDIR','CLOUDFLARE_API_TOKEN'] if i in os.environ}
 extra.update(CI='1',WRANGLER_SEND_METRICS='false',WRANGLER_LOG_PATH='/dev/null',WRANGLER_LOG_SANITIZE='true',**env)
 proc=subprocess.Popen(command,cwd=w/k,env=extra,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,start_new_session=True,text=True)
 try:out=proc.communicate(stdin,timeout=145 if promote else 90)[0]
 finally:
  if proc.poll() is None:
   try:os.killpg(proc.pid,signal.SIGKILL)
   except ProcessLookupError:pass
   proc.wait()
 txt=clean(re.sub(r'\x1b\[[0-9;]*m','',out))
 if promote:log(9,'promotion',exit=proc.returncode,output=txt[-4500:])
 if stdin is None:
  with (d/'commands.log').open('a') as f:print(k,args[0],proc.returncode,txt[-2600:],file=f)
 if not promote and proc.returncode:raise RuntimeError(k+' '+args[0]+' exit '+str(proc.returncode))
def call(addr,method="GET",data=None,headers={},timeout=12):
 assert addr.startswith((base[A]+'/',base[F]+'/'))
 usage['http']+=1;assert usage['http']<=300
 payload=json.dumps(dict(addr=addr,method=method,data=data,headers=headers,timeout=timeout))
 p=subprocess.run(["node",str(d/'http.cjs')],input=payload,text=True,capture_output=True,timeout=timeout+4,env={'PATH':os.environ['PATH']})
 if p.returncode:raise RuntimeError('fixture fetch unavailable')
 return json.loads(p.stdout)
def rpc(secret,method='tools/list',params={}):
 code,txt=call(base[A]+'/mcp','POST',dict(jsonrpc='2.0',method=method,id=1,params=params),{'Authorization':'Bearer '+secret,'Content-Type':'application/json','Accept':'application/json, text/event-stream','MCP-Protocol-Version':'2025-06-18'})
 for line in txt.splitlines():
  if line.startswith('data: '):txt=line[6:];break
 try:obj=json.loads(txt)
 except:obj={'body':txt[:240]}
 return code,obj
folder=b/'hosted'
n='hm-s10-'+secrets.token_hex(10)
vec='vectorize/v2/indexes'
r2='r2/buckets'
def record(kind,**fields):
 with (folder/'audit.jsonl').open('a') as f:
  print(clean(json.dumps(dict(at=now(),kind=kind,**fields))),file=f,flush=True);os.fsync(f.fileno())
 print(now(),kind,flush=True)
def exists(route):
 status,body=request('https://api.cloudflare.com/client/v4/accounts/'+acc+'/'+route,headers={'Authorization':'Bearer '+token})
 if status==404:return False
 if status==410 and route.startswith(vec+"/") and "index.deleted" in body:return False
 if status==200 and json.loads(body)['success']: return True
 raise RuntimeError('read '+route+' '+str(status))
def inventory():
 return dict(worker=n in workers(),index=exists(vec+'/'+n),bucket=exists(r2+'/'+n),database=dbfind(n))
def wipe():
 assert re.fullmatch(r'hm-s10-[a-f0-9]{20}',n)
 for i in range(5):
  try:
   state=inventory()
   for k,route in [('worker','workers/scripts/'+n),('index',vec+'/'+n),('bucket',r2+'/'+n),('database','d1/database/'+(state['database'] or [''])[0])]:
    if not state[k]:continue
    if k=='database': assert len(state[k])==1
    status,body=request('https://api.cloudflare.com/client/v4/accounts/'+acc+'/'+route,'DELETE',headers={'Authorization':'Bearer '+token},timeout=30)
    record('cleanup '+k,status=status)
   time.sleep(3)
   snapshot=inventory()
   if not any(snapshot.values()):
    save(folder/'cleanup.json',dict(name=n,at=now(),remaining=0,inventory=snapshot,usage=usage))
    record('fresh absence confirmed',name=n)
    return
  except Exception as e:record('cleanup retry',reason=clean(str(e))[:120])
  time.sleep(5)
 raise RuntimeError('cleanup pending')
def emit(event,**fields):
 obj=dict(event=event,at=now(),instance=n,**fields)
 def scrub(o):
  if isinstance(o,dict):return {k:'[redacted]' if re.search('token|shareUrl|publicUrl|controlRequestKey',k,re.I) else scrub(v) for k,v in o.items()}
  if isinstance(o,list):return [scrub(v) for v in o]
  return o
 with (folder/'calls.jsonl').open('a') as f:print(clean(json.dumps(scrub(obj))),file=f,flush=True)
def tool(name,**args):
 code,obj=rpc(cred,'tools/call',dict(name=name,arguments=args))
 r=obj.get('result',{})
 body=r.get('structuredContent') or (r.get('content') or [{}])[0].get('text') or obj.get('error') or obj
 if isinstance(body,str):
  try:body=json.loads(body)
  except:pass
 if 'embedding' in args:
  v=args['embedding'];args['embedding']=dict(dimensions=len(v),sha256=hashlib.sha256(json.dumps(v).encode()).hexdigest())
 error=r.get('isError',bool(obj.get('error')))
 emit('hosted call',tool=name,args=args,http=code,error=error,body=body)
 print(name,code,error,flush=True)
 return body
def read_jobs():
 rows=sql(A,'select status,count(*) as count from embedding_jobs group by status')
 emit('hosted jobs',rows=rows)
 return rows
def run_hosted():
 global base
 names[A]=n
 domain=api('workers/subdomain')['subdomain']
 assert re.fullmatch('[a-z0-9-]+',domain)
 base={A:'https://'+n+'.'+domain+'.workers.dev',F:'https://fixture.invalid'}
 db=api('d1/database','POST',{'name':n})
 assert db['name']==n and dbfind(n)==[db['uuid']]
 c.state={'databases':{A:db['uuid']}}
 record('D1',name=n,id=db['uuid'])
 index=api(vec,'POST',dict(name=n,config=dict(dimensions=1024,metric='cosine')))
 assert index['name']==n
 record('Vectorize',name=n,config=index.get('config'))
 bucket=api(r2,'POST',dict(name=n))
 assert bucket['name']==n
 record('R2',name=n)
 config(A,db['uuid'],domain)
 path=w/A/'wrangler.jsonc'
 conf=json.loads(path.read_text())
 conf.update(preview_urls=False,ai={'binding':'AI'},vectorize=[dict(binding='VECTORIZE',index_name=n,remote=True)],r2_buckets=[dict(binding='FILES',bucket_name=n)],vars=dict(DOOR_URL=base[A]+'/mcp',PUBLIC_DOCS_ORIGIN='https://reader.invalid'))
 save(path,conf)
 save(folder/'config.json',conf)
 wr(A,['d1','migrations','apply','DB','--remote'])
 scopes=['archive:read','archive:write','share:manage','research:operate','research:request']
 sql(A,'insert into client_keys(clientId,name,scopes,key_hash,key_hint) values(?,?,?,?,?)',str(uuid.uuid4()),client,json.dumps(scopes),hashlib.sha256(cred.encode()).hexdigest(),'imported')
 assert n not in workers()
 wr(A,['deploy','--name',n])
 versions=api('workers/scripts/'+n+'/deployments')['deployments'][0]['versions']
 record('Worker',name=n,versions=versions)
 emit('isolated hosted supplement',revision=os.environ['REV'],versions=versions,bindings=['DB','FILES','AI','VECTORIZE'],index=index.get('config'),publicReader=False,scopes=scopes,share_case='well-formed absent ID, no public sharing authorized',synthetic=True)
 for i in range(15):
  try:
   code,obj=rpc(cred)
   if code==200 and obj.get('result',{}).get('tools'):break
  except RuntimeError:pass
  time.sleep(3)
 else:raise RuntimeError('Worker unavailable')
 time.sleep(30)
 listing=[t['name'] for t in obj['result']['tools']]
 emit('hosted catalog',http=code,names=listing)
 fresh=lambda:str(uuid.uuid4())
 doc=tool('store_document',title='Orchard field notes',content='Honeybees pollinate apple blossoms in the spring orchard.')['documentId']
 for i in range(12):
  if any(x['status']=='complete' for x in read_jobs()):break
  time.sleep(2)
 tool('update_document',documentId=doc,title='Spring orchard field notes')
 missing=fresh()
 assert not sql(A,'select id from documents where id=?',missing)
 tool('share_document',documentId=missing)
 tool('unshare_document',documentId=doc)
 tool('research_deliver',deliveryId=fresh(),localRunId=fresh(),document=dict(title='Weather report',content='Winter snow covers the mountain.'),sources=[dict(url='https://example.invalid/snow',title='Winter')],figures=[])
 session=tool('deep_research',topic='Orchard pollination')['sessionId']
 tool('quick_research',topic='Winter weather')
 tool('deep_research_result',sessionId=session,waitMs=0)
 tool('deep_research_control',sessionId=session,action='cancel')
 tool('get_document',documentId=doc)
 tool('list_documents')
 tool('search_fts',query='orchard')
 for i in range(18):
  if any(x['status']=='complete' and x['count']>=2 for x in read_jobs()):break
  time.sleep(2)
 for i in range(20):
  info=api(vec+'/'+n+'/info')
  emit('hosted index',info=info)
  if info.get('vectorCount',0)>=2:break
  time.sleep(4)
 query='Which insects help fruit trees reproduce?'
 for toolname in ['hybrid_search','search','search_knowledge_base']:tool(toolname,query=query)
 try:
  v=api('ai/run/@cf/baai/bge-large-en-v1.5','POST',dict(text=['Represent this sentence for searching relevant passages: '+query]))['data'][0]
  emit('query vector source',source='Workers AI BGE large en v1.5',dimensions=len(v))
 except Exception as e:
  v=[1.0]+[0.0]*1023
  emit('query vector source',source='unit vector shape test only',dimensions=len(v),reason=type(e).__name__)
 tool('search_vector',embedding=v,embeddingSpaceId='cf-bge-large-en-v1.5')
 emit('hosted D1',documents=sql(A,'select id,title,is_public from documents'),research=sql(A,'select status,count(*) as count from research_requests group by status'))
 sql(A,'update client_keys set revoked_at=? where name=?',now(),client)
 code,reply=rpc(cred)
 emit('supplement client retired',name=client,http=code,body=reply)
if __name__=='__main__':
 if sys.argv[1]=='cleanup':
  n=(folder/'name').read_text().strip()
  wipe()
 else:
  assert sys.argv[1]=='start'
  assert not any(inventory().values())
  with (folder/'name').open('x') as f:print(n,file=f)
  record('absent before creation',name=n)
  try:run_hosted()
  finally:wipe()
