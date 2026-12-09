from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
 b=p.chromium.launch();page=b.new_page(viewport={'width':823,'height':850});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:5174/');page.get_by_placeholder('管理员手机号').fill('13800000001');page.get_by_placeholder('密码',exact=True).fill('Carnival2027!');page.get_by_role('button',name='登录',exact=True).click();page.wait_for_url('**/#/welcome')
 page.get_by_placeholder('开始日期').fill('2027-03-10');page.get_by_placeholder('结束日期').fill('2027-03-10');page.get_by_placeholder('结束日期').press('Enter')
 expect(page.get_by_text('所选日期',exact=True)).to_be_visible()
 expect(page.locator('.metric').filter(has_text='报名数').locator('strong')).to_have_text('0')
 expect(page.locator('.metric').filter(has_text='抽奖次数').locator('strong')).to_have_text('10')
 expect(page.locator('.table-card tbody tr').first.locator('td').nth(1)).to_have_text('10')
 assert not errors,errors
 page.screenshot(path='verification/dashboard-narrow.png',full_page=True)
 print('PASS date filtering, metrics, table and narrow layout')
 b.close()
