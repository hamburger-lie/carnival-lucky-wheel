import os,subprocess,tempfile,time,requests
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as d:
 env=dict(os.environ,CARNIVAL_LOCAL_DB='1',CARNIVAL_API_PORT='3094',CARNIVAL_DB_FILE=d+'/db.sqlite',CARNIVAL_META_FILE=d+'/meta.sqlite')
 api=subprocess.Popen(['node','dist/main.js'],cwd='api',env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 env2=dict(os.environ,VITE_CARNIVAL_API='http://127.0.0.1:3094')
 ui=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5184','--strictPort'],cwd='admin',env=env2,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 try:
  for i in range(100):
   try:
    if requests.get('http://127.0.0.1:5184').ok and requests.get('http://127.0.0.1:3094/activity').ok:break
   except requests.RequestException:time.sleep(.3)
  with sync_playwright() as p:
   b=p.chromium.launch();page=b.new_page(viewport={'width':1100,'height':900});page.goto('http://127.0.0.1:5184/');page.get_by_placeholder('管理员手机号').fill('13800000001');page.get_by_placeholder('密码',exact=True).fill('Carnival2027!');page.get_by_role('button',name='登录',exact=True).click();page.wait_for_url('**/#/welcome');page.goto('http://127.0.0.1:5184/#/work/2-2')
   page.get_by_role('button',name='调整规则').click();dialog=page.get_by_role('dialog');dialog.get_by_label('每平方米发放次数').fill('0.5');dialog.get_by_role('button',name='保存规则').click();expect(page.get_by_text('面积换算规则已保存')).to_be_visible()
   page.get_by_role('button',name='新增展位').click();dialog=page.get_by_role('dialog');dialog.get_by_placeholder('请输入企业名称').fill('交互测试企业');dialog.get_by_placeholder('请输入已登记的展商手机号').fill('13800000003');dialog.get_by_placeholder('例如 A08').fill('Z99');dialog.get_by_label('展位面积').fill('20');expect(dialog.locator('.estimate')).to_contain_text('10');dialog.get_by_role('button',name='创建展位').click();expect(page.get_by_text('展位已创建')).to_be_visible();expect(page.get_by_text('邀约码')).to_be_visible();expect(page.get_by_text('成交码')).to_be_visible()
   row=page.get_by_role('row').filter(has_text='交互测试企业');expect(row).to_contain_text('Z99');expect(row).to_contain_text('/ 10');expect(row.locator('.pub-code')).to_have_count(2)
   row.get_by_role('button',name='修改展位号').click();dialog=page.get_by_role('dialog');dialog.get_by_placeholder('请输入展位号').fill('Z100');dialog.get_by_role('button',name='保存',exact=True).click();expect(row).to_contain_text('Z100')
   row.get_by_role('button',name='调整额度').click();dialog=page.get_by_role('dialog');dialog.get_by_label('总发放额度').fill('12');dialog.get_by_role('button',name='保存',exact=True).click();expect(row).to_contain_text('/ 12')
   page.reload();expect(page.get_by_role('row').filter(has_text='交互测试企业')).to_contain_text('Z100');expect(page.get_by_role('row').filter(has_text='交互测试企业')).to_contain_text('/ 12')
   print('PASS rule, create, edit booth number, edit quota and persistence');b.close()
 finally:
  ui.terminate();api.terminate();ui.wait();api.wait()
