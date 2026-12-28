from pathlib import Path
import os,json,secrets,re,shutil,subprocess
d=Path(__file__).parent
b=d/'bundle'
w=d/'stack/packages'
acc=re.search(r'"account_id": "(\w+)"',(d/'product/packages/monitor/wrangler.jsonc').read_text())[1]
dbs=['archive','fixture','monitor']
rid='hm-'+secrets.token_hex(16)
def save(p,val): p.write_text(json.dumps(val,indent=2)+'\n')
names={k:rid+'-'+k for k in dbs}
def config(k,dbid,domain):
 n=names[k]
 a='https://'+names['archive']+'.'+domain+'.workers.dev/mcp'
 f='https://'+names['fixture']+'.'+domain+'.workers.dev'
 conf=dict(name=n,account_id=acc,main='index.js' if k=='fixture' else 'src/index.ts',compatibility_date='2026-07-22',workers_dev=k!='monitor',preview_urls=k=='archive',limits=dict(cpu_ms=100),observability=dict(enabled=False),d1_databases=[dict(binding='DB',database_name=n,database_id=dbid)],triggers={'crons':[]})
 if k=='fixture':conf.update(services=[dict(binding='READER',service=names['archive'],entrypoint='PublicReader')])
 if k=='archive':conf.update(vars=dict(DOOR_URL=a,PUBLIC_DOCS_ORIGIN=f,DOOR_MODE='read-only'))
 if k=='monitor':conf.update(compatibility_flags=['global_fetch_strictly_public'],vars=dict(DOOR_PROBE_URL=a,CANARY_MARKER='holocron-canary-serving',HEARTBEAT_CRON='0 15 * * *',HEARTBEAT_EVERY_MINUTES='1440'))
 if k!='fixture':conf['d1_databases'][0]['migrations_dir']='migrations'
 save(w/k/'wrangler.jsonc',conf)
if __name__=='__main__':
 for k in dbs:config(k,'00000000-0000-4000-8111-000000000000','dryrun')
