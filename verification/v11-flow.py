import tempfile,subprocess,os,time,requests,base64,io
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
with tempfile.TemporaryDirectory() as tmp:
 env=dict(os.environ,CARNIVAL_LOCAL_DB='1',CARNIVAL_API_PORT='3089',CARNIVAL_DB_FILE=tmp+'/b.sqlite',CARNIVAL_META_FILE=tmp+'/m.sqlite')
 p=subprocess.Popen(['node','dist/main.js'],cwd='api',env=env,stdout=subprocess.DEVNULL)
 try:
  time.sleep(2);url='http://127.0.0.1:3089/'
  def post(k,path,body,ok=True):
   r=requests.post(url+path,json=body,headers={'Authorization':'Bearer '+k});assert r.ok==ok,(path,r.text);return r.json()
  def login(phone):return post('','login',dict(phone=phone,password='Carnival2027!'))['token']
  def state(k):return requests.get(url+'state',headers={'Authorization':'Bearer '+k}).json()
  a=login('13800000001');m=login('13800000003')
  post(a,'staff',dict(phone='13900000888',name='操作员测试',role='reviewer',password='Tester1234'))
  reviewer=post('','login',dict(phone='13900000888',password='Tester1234'))['token']
  assert state(reviewer)['staffRole']=='reviewer'
  assert requests.post(url+'settings',json={},headers={'Authorization':'Bearer '+reviewer}).status_code==403
  assert requests.post(url+'login',json=dict(phone='13900000888',password='Carnival2027!')).status_code==401
  cfg=state(a)['settings'];cfg.update(start='2027-03-10',end='2027-03-12',date='2027-03-10',simulation=True,simulationMinute=720,dailyLimit=0,drawSchedules=[dict(date='2027-03-10',open='13:00',close='17:00')])
  post(a,'settings',cfg)
  buyer=login('13800000002');coupon=state(buyer)['coupons'][0]
  r=post(buyer,'draw',dict(couponId=coupon['id'],key='test-key'),False);assert '时段' in r['message']
  cfg['drawSchedules'][0]['open']='09:00';post(a,'settings',cfg)
  # No checkin yet, so the attendance gate is checked before the daily limit.
  post(a,'checkin',dict(userId=3))
  r=post(buyer,'draw',dict(couponId=coupon['id'],key='test-key'),False);assert '次数' in r['message']
  cfg['dailyLimit']=2;post(a,'settings',cfg)
  phone='13900000112';u=post('','register',dict(name='TEST',company='TEST CO',credential=phone,phone=phone));k=u['token'];app=state(k)['applications'][0];aid=app['id']
  post(a,'review',dict(id=aid,status='rejected',note='blur'));im=Image.new('RGB',(850,320),'white');d=ImageDraw.Draw(im);f=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',52);d.text((40,30),'EXPO TEST',font=f,fill='black');d.text((40,150),'TOTAL: 500.00',font=f,fill='black');buf=io.BytesIO();im.save(buf,format='PNG');pic='data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode()
  post(k,'supplement',dict(image=pic));post(a,'review',dict(id=aid,status='approved',checks=dict.fromkeys(['材料完整清晰','凭证真实性','去重与名单核对'],'通过')));assert len(state(k)['coupons'])==1;assert len(state(a)['history'])==2;assert state(a)['applications'][0]['company']=='TEST CO'
  post(a,'new-booth',dict(name='EXPO TEST',phone='13800000003',area=18,boothNumber='A01'));booth=state(m)['booths'][-1];assert booth['quota']==8 and booth['booth_number']=='A01' and booth['contact_phone']=='13800000003'
  failed=post(m,'transaction',dict(phone=phone,boothId=booth['id'],amount=600,image=pic));assert not failed['ok'];assert len(state(k)['coupons'])==1
  assert post(k,'lookup-code',dict(code=booth['code']))['company']=='EXPO TEST'
  result=post(m,'transaction',dict(phone=phone,boothId=booth['id'],amount=500,image=pic));assert result['ok'],(result,state(a)['evidence']);tid=state(k)['transactions'][0]['id'];proof=requests.get(url+'evidence-image/'+str(tid)+'/0',headers={'Authorization':'Bearer '+a});assert proof.ok and proof.json()['image'].startswith('data:image/png;base64,');post(k,'confirm',dict(id=tid,code='wrong'),False);post(k,'confirm',dict(id=tid,code=booth['code']));post(k,'confirm',dict(id=tid,code=booth['code']));assert len(state(k)['coupons'])==2;print('PASS revision history, base coupon, quota, OCR, code and idempotency')
 finally:p.terminate();p.wait()

