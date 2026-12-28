from layout import *
import datetime as dt, time,signal,sys,urllib.request as url,urllib.error,threading,hashlib,uuid
now=lambda:dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds')
inv=b/'inventory.json'
events=b/'resources.jsonl'
token=os.environ['CLOUDFLARE_API_TOKEN']
def event(what,**fields):
 with events.open('a') as f:print(json.dumps(dict(at=now(),action=what,**fields)),file=f,flush=True);os.fsync(f.fileno())
class NoRedirect(url.HTTPRedirectHandler):
 def redirect_request(self,*a):return None
def request(addr,method='GET',data=None,headers={},timeout=12):
 req=url.Request(addr,data=None if data is None else json.dumps(data).encode(),headers=headers,method=method)
 try: r=url.build_opener(NoRedirect).open(req,timeout=timeout)
 except urllib.error.HTTPError as e:r=e
 with r:return r.code,r.read(2000000).decode(errors='replace')
def api(route,method='GET',data=None):
 status,body=request('https://api.cloudflare.com/client/v4/accounts/'+acc+'/'+route,method,data,{'Authorization':'Bearer '+token,'Content-Type':'application/json'})
 try:j=json.loads(body)
 except:raise RuntimeError('Cloudflare non-JSON '+str(status))
 if status//100!=2 or not j['success']:raise RuntimeError('Cloudflare '+method+' '+route.split('?')[0]+' '+str(status)+' codes '+str([e.get('code') for e in j.get('errors',[])]))
 return j['result']
def dbfind(n):return [x['uuid'] for x in api('d1/database?name='+n) if x['name']==n]
def workers():return {x['id'] for x in api('workers/scripts')}
def sync():
 save(d/'inventory.tmp',state);os.replace(d/'inventory.tmp',inv)
def start():
 global state
 assert not inv.exists()
 assert re.fullmatch('hm-[0-9a-f]{32}',rid)
 assert not workers().intersection(names.values())
 for n in names.values():assert not dbfind(n)
 state=dict(run=rid,created=now(),names=names,databases={},planned=['one cron','two read-only test clients','one test article','receiver and page controls','archive candidate version'],deadline=time.time()+1500)
 sync();event('preflight all names absent')
def cleanup():
 j=json.loads(inv.read_text());run=j['run']
 assert re.fullmatch('hm-[0-9a-f]{32}',run)
 scoped={k:run+'-'+k for k in dbs}
 assert j['names']==scoped
 for attempt in range(1,5):
  try:
   live=workers()
   for k in reversed(dbs):
    n=scoped[k]
    if n in live:
     api('workers/scripts/'+n,'DELETE')
     event('delete Worker',name=n)
   assert not workers().intersection(scoped.values())
   for k in reversed(dbs):
    n=scoped[k];ids=dbfind(n)
    if ids:
     assert len(ids)==1 and j['databases'].get(k,ids[0])==ids[0]
     assert str(uuid.UUID(ids[0]))==ids[0]
     api('d1/database/'+ids[0],'DELETE');event('delete D1',name=n,id=ids[0])
   time.sleep(3)
   live=workers()
   proof={n:dict(worker=n in live,databases=dbfind(n)) for n in scoped.values()}
   if any(x['worker'] or x['databases'] for x in proof.values()):raise RuntimeError('removal pending')
   save(b/'cleanup.json',dict(at=now(),resources=proof,attempt=attempt,remaining=0));event('absence confirmed by fresh lists')
   return
  except Exception as e:
   event('cleanup retry',attempt=attempt,error=type(e).__name__,reason=str(e)[:140] if isinstance(e,RuntimeError) else '')
   time.sleep(attempt*4)
 raise RuntimeError('cleanup needs attention')
def watch():
 pid=int(sys.argv[2]);limit=json.loads(inv.read_text())['deadline']
 (d/'watch-ready').touch()
 while time.time()<limit:
  if (b/'cleanup.json').exists():return
  try:os.kill(pid,0)
  except ProcessLookupError:break
  time.sleep(2)
 if not (b/'cleanup.json').exists():
  event('backup cleanup triggered')
  cleanup()
if __name__=='__main__':
 if sys.argv[1]=='watch':watch()
 elif sys.argv[1]=='cleanup':cleanup()
