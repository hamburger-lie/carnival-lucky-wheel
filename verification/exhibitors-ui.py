from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
 b=p.chromium.launch();page=b.new_page(viewport={'width':1440,'height':950});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:5174/');page.get_by_placeholder('管理员手机号').fill('13800000001');page.get_by_placeholder('密码',exact=True).fill('Carnival2027!');page.get_by_role('button',name='登录',exact=True).click();page.wait_for_url('**/#/welcome')
 page.goto('http://127.0.0.1:5174/#/work/2-2');expect(page.get_by_role('heading',name='展商列表')).to_be_visible();page.screenshot(path='verification/exhibitors.png',full_page=True)
 page.get_by_role('button',name='新增展位').click();expect(page.get_by_text('按当前规则预计可发放')).to_be_visible();page.get_by_role('button',name='创建展位').click();expect(page.get_by_text('请填写企业名称、正确的展商手机号、展位号和有效面积')).to_be_visible();page.get_by_role('button',name='取消').click()
 page.get_by_role('button',name='调整额度').first.click();expect(page.get_by_role('dialog').get_by_text('已发放',exact=False)).to_be_visible();page.get_by_role('button',name='取消').click()
 page.get_by_role('textbox',name='搜索展商').fill('不存在的企业xyz');expect(page.get_by_text('暂无匹配的展商')).to_be_visible()
 assert not errors,errors
 print('PASS layout, add validation, edit dialog and search');b.close()
