from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
 b=p.chromium.launch();page=b.new_page();page.goto('http://127.0.0.1:5174/')
 page.get_by_placeholder('管理员手机号').fill('13800000001');page.get_by_placeholder('密码',exact=True).fill('Carnival2027!');page.get_by_role('button',name='登录',exact=True).click();page.wait_for_url('**/#/welcome')
 page.goto('http://127.0.0.1:5174/#/work/2-0');expect(page.get_by_text('库存总数',exact=True).first).to_be_visible();page.get_by_role('button',name='新增奖品').click();expect(page.get_by_role('dialog')).to_be_visible();page.get_by_role('button',name='取消',exact=True).click();page.get_by_role('button',name='中奖记录').first.click();expect(page.get_by_text('中奖时间',exact=True)).to_be_visible();print('PASS prize screen, create form, winner records');b.close()
