"""Local review-workbench regression. Only changes clearly named UI test applicants."""
import re
from pathlib import Path
import requests
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent
API = 'http://127.0.0.1:3000'
s = requests.Session()
r = s.post(API + '/login', json={'phone': '13800000001', 'password': 'Carnival2027!'})
r.raise_for_status()
s.headers['Authorization'] = 'Bearer ' + r.json()['token']
apps = s.get(API + '/state').json()['applications']
pending = [a for a in apps if a['name'].startswith('审核交互测试') and a['status'] == 'pending']
assert len(pending) == 2, 'Expected the two dedicated pending UI fixtures'

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 823, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:5174/')
    page.get_by_placeholder('管理员手机号').fill('13800000001')
    page.get_by_placeholder('密码', exact=True).fill('Carnival2027!')
    page.get_by_role('button', name='登录', exact=True).click()
    page.wait_for_url(re.compile(r'.*#/welcome.*'))
    page.goto('http://127.0.0.1:5174/#/work/0-0')
    page.get_by_role('textbox', name='搜索申请').fill('审核交互测试')
    page.get_by_role('button', name='开始审核', exact=True).click()
    drawer = page.locator('.el-drawer')
    expect(drawer).to_be_visible()
    first_name = drawer.locator('h3').inner_text()
    expect(drawer.locator('.el-image img')).to_be_visible()
    page.screenshot(path=str(ROOT / 'review-drawer.png'))
    decision = page.get_by_role('radiogroup', name='处理结果')
    decision.get_by_text('通过', exact=True).click()
    submit = page.get_by_role('button', name='提交审核结果')
    expect(submit).to_be_disabled()
    for label in ['材料完整清晰', '凭证真实性', '去重与名单核对']:
        page.get_by_role('radiogroup', name=label).get_by_text('通过', exact=True).click()
    expect(submit).to_be_enabled()
    decision.get_by_text('退回补件', exact=True).click()
    expect(submit).to_be_disabled()
    page.get_by_role('textbox', name='审核意见').fill('本地交互测试：请补充清晰凭证。')
    page.route('**/review', lambda route: route.fulfill(status=400, json={'message': '测试保存失败，请重试'}), times=1)
    submit.click()
    expect(drawer.get_by_text('测试保存失败，请重试')).to_be_visible()
    expect(drawer.locator('h3')).to_have_text(first_name)
    submit.click()
    expect(drawer.locator('h3')).not_to_have_text(first_name)
    expect(submit).to_be_disabled()
    decision.get_by_text('驳回', exact=True).click()
    page.get_by_role('textbox', name='审核意见').fill('本地交互测试：测试申请，不参与正式活动。')
    submit.click()
    expect(drawer).not_to_be_visible()
    page.get_by_role('tab', name=re.compile('待补件')).click()
    page.get_by_role('button', name='详情', exact=True).click()
    expect(drawer.get_by_text('上次审核意见 · 本地交互测试：请补充清晰凭证。')).to_be_visible()
    expect(page.get_by_role('button', name='提交审核结果')).to_have_count(0)
    page.get_by_role('button', name='关闭详情').click()
    page.reload()
    page.get_by_role('tab', name=re.compile('待补件')).click()
    page.get_by_role('textbox', name='搜索申请').fill('审核交互测试')
    expect(page.get_by_role('button', name='详情', exact=True)).to_have_count(1)
    page.screenshot(path=str(ROOT / 'review-list.png'))
    assert not errors, errors
    browser.close()

saved = s.get(API + '/state').json()['applications']
statuses = {a['status'] for a in saved if a['id'] in [x['id'] for x in pending]}
assert statuses == {'supplement', 'rejected'}, statuses
print('PASS: material preview, approval checks, required reason, failed-save recovery, auto-next, readonly details, persisted decisions, no page errors')
