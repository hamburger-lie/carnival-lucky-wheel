import base64,io,requests,time,concurrent.futures
from PIL import Image,ImageDraw,ImageFont
A='http://127.0.0.1:3000'
def receipt(company,amount,label=''):
 im=Image.new('RGB',(850,360),'white');d=ImageDraw.Draw(im)
 try: f=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',48)
 except OSError: f=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',52)
 d.text((40,30),company,font=f,fill='black');d.text((40,130),f'实付: {amount:.2f}',font=f,fill='black');d.text((40,230),str(label or time.time_ns()),font=f,fill='black')
 buf=io.BytesIO();im.save(buf,format='PNG')
 return 'data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode()
def login(phone):
 s=requests.Session();r=s.post(A+'/login',json={'phone':phone,'password':'Carnival2027!'});r.raise_for_status();s.headers['Authorization']='Bearer '+r.json()['token'];return s
admin=login('13800000001');merchant=login('13800000003')
def post(s,p,**b):
 r=s.post(A+'/'+p,json=b);assert r.ok,(p,r.status_code,r.text);return r.json()
def state(s):return s.get(A+'/state').json()
def buyer(inviter=None):
 phone='139'+str(time.time_ns())[-8:];b={'phone':phone,'name':'验收用户','company':'验收企业','credential':phone}
 if inviter:b['inviterId']=inviter
 r=requests.post(A+'/register',json=b);assert r.ok,r.text
 uid=r.json()['id'];s=requests.Session();s.headers['Authorization']='Bearer '+r.json()['token']
 aid=state(s)['applications'][0]['id']
 assert admin.post(A+'/review',json={'id':aid,'status':'approved'}).status_code==400
 post(admin,'review',id=aid,status='approved',checks=dict.fromkeys(['材料完整清晰','凭证真实性','去重与名单核对'],'通过'))
 return s,uid,phone
assert requests.get(A+'/state').status_code==401
booth=state(admin)['booths'][0]
post(admin,'quota',id=booth['id'],quota=max(booth['quota'],booth['used']+1))
b,uid,phone=buyer()
assert b.post(A+'/prizes',json={}).status_code==403
assert all(a['user_id']==uid for a in state(b)['applications'])
post(admin,'checkin',userId=uid)
assert admin.post(A+'/checkin',json={'userId':uid}).status_code==400
pic=receipt(booth['name'],500,phone)
result=post(merchant,'transaction',boothId=booth['id'],phone=phone,amount=500,image=pic)
assert result.get('ok'),result
t=next(t for t in state(b)['transactions'] if t['buyer_id']==uid)
assert b.post(A+'/confirm',json={'id':t['id'],'code':'wrong'}).status_code==400
post(b,'confirm',id=t['id'],code=booth['code']);post(b,'confirm',id=t['id'],code=booth['code'])
assert len([c for c in state(b)['coupons'] if c['type']=='transaction'])==1
assert merchant.post(A+'/transaction',json={'boothId':999,'phone':phone,'amount':500,'image':pic}).status_code==403
c=next(c for c in state(b)['coupons'] if c['type']=='qualification')
key=str(time.time_ns())
with concurrent.futures.ThreadPoolExecutor(2) as pool:
 rs=list(pool.map(lambda _:post(b,'draw',couponId=c['id'],key=key),range(2)))
assert rs[0]['id']==rs[1]['id']
for i in range(4):
 child,cid,_=buyer(uid)
 assert len([c for c in state(child)['coupons'] if c['source_type']=='approval'])==1
assert len([c for c in state(b)['coupons'] if c['source_type']=='invite'])==3
paper,pid,_=buyer()
number='QA-'+str(time.time_ns())
post(admin,'paper',number=number,kind='qualification',userId=pid)
post(admin,'paper',number=number,kind='qualification',userId=pid)
assert len(state(paper)['coupons'])==1
assert len(state(admin)['events'])>0
print('PASS authentication, ownership, repeated checkin, double confirm, concurrent draw, reward cap, paper idempotency, audit')
