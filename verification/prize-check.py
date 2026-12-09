import requests, subprocess, tempfile, os, time
with tempfile.TemporaryDirectory() as d:
 env=dict(os.environ,CARNIVAL_LOCAL_DB='1',CARNIVAL_API_PORT='3092',CARNIVAL_DB_FILE=d+'/a.db',CARNIVAL_META_FILE=d+'/b.db')
 proc=subprocess.Popen(['node','dist/main.js'],cwd='api',env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 try:
  time.sleep(2); base='http://127.0.0.1:3092/'; r=requests.post(base+'login',json={'phone':'13800000001','password':'Carnival2027!'});r.raise_for_status();h={'Authorization':'Bearer '+r.json()['token']}
  prize=dict(name='测试奖品',pool='qualification',total=4,weight=0,probability=1,image='')
  r=requests.post(base+'prizes',json=prize,headers=h);r.raise_for_status();s=requests.get(base+'state',headers=h).json();p=next(x for x in s['prizes'] if x['name']=='测试奖品');assert p['remaining']==4
  prize.update(id=p['id'],name='测试修改',total=2);requests.post(base+'prizes',json=prize,headers=h).raise_for_status();s=requests.get(base+'state',headers=h).json();p=next(x for x in s['prizes'] if x['id']==p['id']);assert (p['name'],p['total'],p['remaining'])==('测试修改',2,2);assert any(x['name']=='测试修改' for x in requests.get(base+'activity').json()['prizes']);print('PASS create, edit, persistent inventory, frontend activity')
 finally:proc.terminate();proc.wait()
