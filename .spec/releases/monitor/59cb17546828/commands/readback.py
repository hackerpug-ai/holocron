import json,sys,base64,gzip,hashlib,pathlib
step=sys.argv[1]
out=pathlib.Path(sys.argv[2])
for line in sys.stdin:
 if not line.startswith('index.gz '):
  print(line,end='',flush=True)
  continue
 data=gzip.decompress(base64.b64decode(line.split()[1]))
 ix=json.loads(data)
 folder=out/(step+('-fault' if ix['fault'] else ''))
 folder.mkdir()
 (folder/'index.json').write_bytes(data)
 print('index sha256',hashlib.sha256(data).hexdigest(),'fault',ix['fault'],'actions',len(ix['actions']))
 last=0
 for i,a in enumerate(ix['actions'],1):
  ref=a['captures'][0]
  obj={k:v for k,v in a.items() if k!='captures'}
  b=json.dumps(obj,separators=(',',':'),ensure_ascii=False).encode()
  assert hashlib.sha256(b).hexdigest()==ref['sha256']
  (folder/f'{i}.json').write_bytes(b)
  r=a['read_back']
  if isinstance(r,dict) and 'probe_results' in r:
   print(i,a['sent'],a['reply'],'recent',[(p['at'],p['target'],p['class']) for p in r['probe_results'][-2:]],'count',len(r['probe_results']),'beats',r['heartbeats'])
   if 'messages' in r:
    print('messages',len(r['messages']),r['messages'][last:])
    last=len(r['messages'])
  else: print(i,a['sent'],a['reply'])
 for a in reversed(ix['actions']):
  r=a['read_back']
  if isinstance(r,dict) and 'incidents' in r:
   print('incidents',r['incidents'])
   break
 print('all capture hashes matched')
