from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
 b=p.chromium.launch();page=b.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:5174/');page.get_by_placeholder('管理员手机号').fill('13800000001');page.get_by_placeholder('密码',exact=True).fill('Carnival2027!');page.get_by_role('button',name='登录',exact=True).click();page.wait_for_url('**/#/welcome')
 for path,heading in [('welcome','数据看板'),('work/people','报名名单'),('work/0-0','资质审核'),('work/ranking','裂变管理'),('work/3-0','抽奖控制'),('work/2-2','展位与额度'),('work/2-3','成交核验记录'),('work/2-0','奖池库存'),('work/3-1','数据导出'),('work/staff','账号管理')]:
  page.goto('http://127.0.0.1:5174/#/'+path);expect(page.get_by_role('heading',name=heading,exact=True).first).to_be_visible()
 page.goto('http://127.0.0.1:5174/#/work/3-1')
 for idx in range(6):
  with page.expect_download() as download:page.get_by_role('button',name='导出 CSV').nth(idx).click()
  assert download.value.suggested_filename.endswith('.csv')
 assert not errors,errors
 print('PASS ten pages and six CSV downloads');b.close()

