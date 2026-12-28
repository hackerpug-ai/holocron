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
def sample():
 deadline=time.monotonic()
 for i in range(140):
  if stop.wait(max(0,deadline-time.monotonic())):return
  t=now()
  try:
   code,txt=call(base[F]+'/reader',timeout=8)
   log(9,'reader',start=t,http=code,body=txt[:100])
  except Exception as e:log(9,'reader',start=t,error=type(e).__name__)
  deadline+=10
def inspect(stage):
 rec=sql(F,'select * from receipts order by id')
 log(9,'receiver',stage=stage,receipts=rec)
def version(stage):
 deployments=api('workers/scripts/'+names[A]+'/deployments')['deployments']
 log(9,'archive serving',stage=stage,deployments=[dict(id=x['id'],versions=x['versions']) for x in deployments])
def probeRows():
 return sql(M,'select * from probe_results order by id')
def minute(stage,total=1,timeout=190):
 global last
 begin=last
 until=time.monotonic()+timeout
 while time.monotonic()<until:
  rows=[x for x in probeRows() if x['id']>begin]
  if all(sum(x['target']==k for x in rows)>=total for k in ['door','pages']):
   last=rows[-1]['id']
   log(9,'cron',stage=stage,probes=rows);echo(stage+' '+','.join(r['class'] for r in rows))
   time.sleep(4);inspect(stage)
   return rows
  time.sleep(7)
 raise RuntimeError('cron observation timeout '+stage)
def mode(x):
 sql(F,'update control set mode=? where id=1',x)
 code,txt=call(base[F]+'/'+page)
 log(9,'canary',mode=x,http=code,body=txt[:180])
def testtools():
 code,obj=rpc(cred)
 tools=obj.get('result',{}).get('tools',[])
 log(10,'catalog',status=code,names=[t['name'] for t in tools])
 tests={'list_documents':{},'get_document':{'documentId':'demo'},'search_fts':{'query':'holocron'},'hybrid_search':{'query':'holocron'},'search':{'query':'holocron'},'search_knowledge_base':{'query':'holocron'},'search_vector':{'vector':[0.1]},'search_research':{'query':'holocron'},'get_research_session':{}}
 for t in tools:
  tests.setdefault(t['name'],{})
 for name in ['subscribe','unsubscribe','create_plan','shop_search','whats_new','assimilate']:tests[name]={}
 for name,args in tests.items():
  code,o=rpc(cred,'tools/call',dict(name=name,arguments=args))
  r=o.get('result',o)
  log(10,'call',tool=name,http=code,error=r.get('isError',False),reply=json.dumps(r.get('content',r),ensure_ascii=False)[:430])
def replay(stage):
 code,o=rpc(cred)
 log(10,'revoked client',stage=stage,name=client,http=code,elapsed_s=round(time.monotonic()-revoked,3),response=json.dumps(o)[:600])
def run():
 global base,last,revoked
 domain=api('workers/subdomain')['subdomain']
 assert re.fullmatch('[a-z0-9-]+',domain)
 base={k:'https://'+names[k]+'.'+domain+'.workers.dev' for k in dbs}
 for k in dbs:
  n=names[k];event('creating D1',name=n)
  db=api('d1/database','POST',{'name':n})
  assert db['name']==n
  uid=db['uuid'];assert str(uuid.UUID(uid))==uid
  c.state['databases'][k]=uid;sync();event('created D1',name=n,id=uid)
  assert dbfind(n)==[uid]
  config(k,uid,domain)
  if k!=F:wr(k,['d1','migrations','apply','DB','--remote'])
 echo('migrations finished')
 sql(F,'create table control(id integer primary key,mode text)')
 sql(F,"insert into control values (1,'ok')")
 sql(F,'create table receipts(id integer primary key, at integer,title text,body text)')
 for name,secret in [(client,cred),(probe,observer)]:
  sql(A,'insert into client_keys(clientId,name,scopes,key_hash,key_hint) values(?,?,?,?,?)',str(uuid.uuid4()),name,'["archive:read"]',hashlib.sha256(secret.encode()).hexdigest(),'imported')
  event('private client',name=name)
 sql(A,"insert into documents(id,title,content,is_public,share_token,created_at) values ('demo','isolated','holocron-canary-serving',1,?,?)",share,now())
 for k in dbs:
  assert names[k] not in workers()
  event('creating Worker',name=names[k])
  wr(k,['deploy','--name',names[k]])
  event('uploaded Worker',name=names[k])
  if k==F:wr(k,['secret','bulk','--name',names[k]],json.dumps(dict(HOOK=hook,PAGE=page,SHARE=share)))
  if k==M:wr(k,['secret','bulk','--name',names[k]],json.dumps(dict(ALERT_WEBHOOK_URL=base[F]+'/'+hook,CANARY_URL=base[F]+'/'+page,DOOR_PROBE_KEY=observer)))
  echo('deployed temporary '+k)
 for i in range(12):
  try:
   code,txt=call(base[F]+'/reader');s,o=rpc(observer)
   if code==200 and 'holocron-canary-serving' in txt and s==200 and o.get('result',{}).get('tools'):break
   event('propagation',reader=code,door=s)
  except Exception as e:event('propagation',error=type(e).__name__)
  time.sleep(5)
 else:raise RuntimeError('initial reader or door not reachable')
 mode('ok');last=0
 route='workers/scripts/'+names[M]+'/schedules'
 api(route,'PUT',[dict(cron='* * * * *')]);event('trigger installed',name=names[M])
 log(9,'cron configuration',schedule=api(route))
 version('before');threading.Thread(target=sample,daemon=True).start()
 wr(A,['--name',names[A],'--config',str(w/A/'wrangler.jsonc'),'--var','PUBLIC_DOCS_ORIGIN: '],env={'PROMOTE_KEY':observer},promote=True)
 version('after refusal')
 echo('promotion attempt recorded')
 testtools()
 first=minute('baseline',timeout=480)
 if any(x['class']!='ok' for x in first):raise RuntimeError('baseline targets not healthy')
 mode('wrong');minute('single wrong');mode('ok');minute('reset')
 mode('wrong');minute('wrong content',3,260);mode('ok');minute('page recovery')
 revoked=time.monotonic()
 sql(A,"update client_keys set revoked_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') where name in (?,?)",client,probe)
 log(10,'D1 revoke',clients=sql(A,'select name, revoked_at from client_keys'))
 replay('before recovery')
 minute('door interrupted',3,260)
 sql(A,'update client_keys set revoked_at=NULL where name=?',probe)
 log(10,'restore only watch',clients=sql(A,'select name, revoked_at from client_keys'))
 minute('door recovery');replay('after recovery')
 version('end')
def abort(*args):raise TimeoutError('interrupted or reached run deadline')
if __name__=='__main__':
 for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT,signal.SIGALRM):signal.signal(sig,abort)
 start()
 try:
  signal.alarm(1380)
  guard=subprocess.Popen([sys.executable,str(d/'control.py'),'watch',str(os.getpid())],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
  time.sleep(1);assert (d/'watch-ready').exists() and guard.poll() is None
  run()
 except BaseException as e:
  err=str(e) if type(e) in (RuntimeError,TimeoutError) else type(e).__name__
  event('halted',reason=clean(err),line=traceback.extract_tb(e.__traceback__)[-1].lineno)
  echo('stopped '+clean(err));sys.exit(3)
 finally:
  stop.set();signal.alarm(0)
  for sig in (signal.SIGTERM,signal.SIGHUP,signal.SIGINT):signal.signal(sig,signal.SIG_IGN)
  try:
   if any('trigger installed' in x for x in events.read_text().splitlines()):
    api('workers/scripts/'+names[M]+'/schedules','PUT',[])
    log(9,'final D1',probes=probeRows(),incidents=sql(M,'select * from incidents order by id'))
    inspect('end')
  finally:
   save(b/'usage.json',usage);cleanup();echo('removal verified')
