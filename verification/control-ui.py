from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
 b=p.chromium.launch();page=b.new_page();page.goto('http://127.0.0.1:5174/');page.get_by_placeholder('管理员手机号').fill('13800000001');page.get_by_placeholder('密码',exact=True).fill('Carnival2027!');page.get_by_role('button',name='登录',exact=True).click();page.wait_for_url('**/#/welcome')
 page.goto('http://127.0.0.1:5174/#/work/3-0');expect(page.get_by_role('heading',name='抽奖控制')).to_be_visible();expect(page.get_by_text('按日期设置抽奖时段')).to_be_visible()
 page.goto('http://127.0.0.1:5174/#/work/2-2');expect(page.get_by_role('heading',name='展商管理')).to_be_visible();expect(page.get_by_text('每平方米发放次数')).to_be_visible();expect(page.get_by_text('企业专属码',exact=False).first).to_be_visible();print('PASS draw control and exhibitor management pages');b.close()
