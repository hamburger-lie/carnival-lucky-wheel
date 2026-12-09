from playwright.sync_api import sync_playwright, expect
with sync_playwright() as p:
 b=p.chromium.launch();page=b.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:5174/');page.get_by_placeholder('管理员手机号').fill('13800000001');page.get_by_placeholder('密码',exact=True).fill('Carnival2027!');page.get_by_role('button',name='登录',exact=True).click();page.wait_for_url('**/#/welcome')
 expect(page.get_by_text('活动趋势',exact=True)).to_be_visible();expect(page.get_by_text('报名审核状态')).to_be_visible();expect(page.get_by_text('奖池表现')).to_be_visible()
 page.screenshot(path='verification/dashboard.png',full_page=True)
 assert not errors,errors
 print('PASS dashboard charts and no page errors')
 b.close()
