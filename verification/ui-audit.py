from playwright.sync_api import sync_playwright

paths = [
    ("welcome", "数据看板"),
    ("work/people", "报名名单"),
    ("work/0-0", "资质审核"),
    ("work/0-1", "邀请记录"),
    ("work/ranking", "裂变管理"),
    ("work/2-0", "奖池库存"),
    ("work/2-2", "展位与额度"),
    ("work/2-3", "成交核验"),
    ("work/3-0", "抽奖控制"),
    ("work/3-1", "数据导出"),
    ("work/staff", "账号管理"),
]
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto("http://127.0.0.1:5174/")
    page.get_by_placeholder("管理员手机号").fill("13800000001")
    page.get_by_placeholder("密码", exact=True).fill("Carnival2027!")
    page.get_by_role("button", name="登录", exact=True).click()
    page.wait_for_url("**/#/welcome")
    menu = page.locator(".sidebar-container, .el-menu").inner_text()
    print("MENU:\n" + menu)
    for path, title in paths:
        page.goto("http://127.0.0.1:5174/#/" + path)
        page.wait_for_timeout(400)
        overflow = page.evaluate(
            "() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2"
        )
        headings = page.evaluate(
            """() => [...document.querySelectorAll('h2,h3,h4')].map(el => el.innerText.trim()).filter(Boolean).slice(0, 8)"""
        )
        print(f"{path} overflow={overflow} headings={headings}")
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto("http://127.0.0.1:5174/#/work/people")
    page.wait_for_timeout(400)
    narrow = page.evaluate(
        "() => ({overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2, menu: !!document.querySelector('.el-menu')})"
    )
    print("narrow", narrow)
    print("errors", errors)
    browser.close()