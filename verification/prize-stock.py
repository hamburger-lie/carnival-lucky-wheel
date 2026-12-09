import tempfile,subprocess,os,time,requests,sqlite3
with tempfile.TemporaryDirectory() as tmp:
 env=dict(os.environ,CARNIVAL_LOCAL_DB='1',CARNIVAL_API_PORT='3088',CARNIVAL_DB_FILE=tmp+'/business.sqlite',CARNIVAL_META_FILE=tmp+'/meta.sqlite')
 p=subprocess.Popen(['node','dist/main.js'],cwd='api',env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 try:
  time.sleep(2);url='http://127.0.0.1:3088/'
  def post(t,path,data):
   r=requests.post(url+path,json=data,headers={'Authorization':'Bearer '+t});assert r.ok,(path,r.text);return r.json()
  def state(t):return requests.get(url+'state',headers={'Authorization':'Bearer '+t}).json()
  admin=post('','login',{'phone':'13800000001','password':'Carnival2027!'})['token']
  cfg=state(admin)['settings'];cfg.update(start='2027-03-10',end='2027-03-12',date='2027-03-10',simulation=True,simulationMinute=720,dailyLimit=5);post(admin,'settings',cfg)
  s=state(admin);prize=s['prizes'][0];post(admin,'prizes',{'id':prize['id'],'name':prize['name'],'pool':'qualification','total':1,'weight':0,'probability':100,'image':''})
  for n in range(2):
   user=post('','register',{'name':'库存测试','company':'测试企业','phone':'1390000000'+str(n),'credential':'STOCK'+str(n)});t=user['token'];app=state(t)['applications'][0];post(admin,'review',{'id':app['id'],'status':'approved','checks':dict.fromkeys(['材料完整清晰','凭证真实性','去重与名单核对'],'通过')});post(admin,'checkin',{'userId':user['id']});c=state(t)['coupons'][0];result=post(t,'draw',{'couponId':c['id'],'key':'stock-'+str(n)})
   assert (result['prize_id'] is not None)==(n==0),result
   public=requests.get(url+'activity').json();pr=next(x for x in public['prizes'] if x['id']==prize['id']);assert pr['remaining']==0
  print('PASS first draw decrements stock, sold-out excluded, public remaining zero')
 finally:p.terminate();p.wait()


