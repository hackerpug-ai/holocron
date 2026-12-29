import json,hashlib,datetime as dt
from pathlib import Path
b=Path(__file__).parent
def rows(f):return [json.loads(l) for l in (b/f).read_text().splitlines() if l.strip()]
def save(f,o):(b/f).write_text(json.dumps(o,indent=2)+'\n')
s=rows('S9.log')
ui,home=[[json.loads(l) for l in x['output'].splitlines()] for x in s if x['event']=='browser']
q=[x['ids'] for x in s if x['event']=='door list']
a={x['event']:x['ids'] for x in ui if 'ids' in x}
obs={'first':a['first page']==q[1][:50],'next':a['next page']==q[1],'reload':a['reload']==q[1][:50],'combined':a['Share state']==q[2],'cleared':a['cleared']==q[0][:50],'home':home[-1]['ids']==q[0][:50],'distinct':len(set(q[1]))}
print(obs)
calls=rows('hosted/calls.jsonl')
mat={}
for x in calls:
 if x.get('args',{}).get('documentId')=='00000000-0000-4000-8000-000000000001':continue
 if x['event']=='matrix on isolated door':stage=x['stage'];bucket=mat[stage]={}
 if x['event']=='hosted call' and mat:
  body=x['body']
  bucket[x['tool']]=dict(http=x['http'],isError=x['error'],code=body.get('code','success'),**({'message':body['message']} if body.get('code') in ('TOOL_MOVED','NOT_FOUND') else {}))
 if x['event']=='revoked':bucket=None

save('matrix.json',mat)
for k,v in mat.items():print(k,len(v),{code:sum(1 for y in v.values() if y['code']==code) for code in set(y['code'] for y in v.values())})
print('same replies by status, error code and destination',mat['before']==mat['after'])
save('comparison.json',dict(paging=obs,sameStatus=mat['before']==mat['after'],controlPolls=[x['http'] for x in rows('S12.log') if x['event']=='never-issued reader control']))
if (b/'cron/cleanup.json').is_file():
 s=rows('cron/S13.log')
 receipts=[x for x in s if x['event']=='receiver'][-1]['receipts']
 probes=[x for x in s if x['event']=='final D1'][-1]['probes']
 clock=[]
 for key in ['wrong','down','door interrupted']:
  first=next(r for r in s if r.get('stage')==key and r['event']=='cron')
  failed=next(r for r in first['probes'] if r['class']!='ok')
  t=failed['at']
  origin=next((dt.datetime.fromisoformat(r['at']).timestamp()*1000 for r in s if r.get('mode')==key),None)
  if key=='door interrupted':
   origin=dt.datetime.fromisoformat(next(r['at'] for r in rows('cron/S14.log') if r['event']=='D1 revoke')).timestamp()*1000
  alert=next(r for r in receipts if r['at']>=t)
  recovery=next(r for r in receipts if r['at']>alert['at'])
  clock.append(dict(mode=key,first=failed,title=alert['title'],alert=alert['at'],fromFirstProbeSeconds=(alert['at']-t)/1000,fromModeReadSeconds=round((alert['at']-origin)/1000,3),next=recovery['title'],at=recovery['at']))
 save('timing.json',clock)
 print(clock)
