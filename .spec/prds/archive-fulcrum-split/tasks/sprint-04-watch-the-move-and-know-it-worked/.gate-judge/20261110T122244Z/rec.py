import json,sys,hashlib,os
n=int(sys.argv[1]); result=sys.argv[2]; observed=sys.argv[3]; notes=sys.argv[4] if len(sys.argv)>4 else ""
p=f"step-{n}.pane.txt"
sha=hashlib.sha256(open(p,'rb').read()).hexdigest()
rec={"n":n,"result":result,"observed":observed,"pane_capture":p,"pane_capture_sha256":sha,"notes":notes}
with open('run.jsonl','a',encoding='utf-8') as f:
    f.write(json.dumps(rec,ensure_ascii=False)+"\n")
print("recorded",n,result,sha)
