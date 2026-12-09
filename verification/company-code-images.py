import base64
import io
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import time

import requests
from PIL import Image


ROOT = Path(__file__).resolve().parent.parent
BASE = 'http://127.0.0.1:3096/'


def start_api(environment):
    process = subprocess.Popen(
        ['node', 'dist/main.js'], cwd=ROOT / 'api', env=environment,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0,
    )
    for attempt in range(80):
        if process.poll() is not None:
            raise AssertionError('Isolated API exited during startup')
        try:
            if requests.get(BASE + 'activity', timeout=1).ok:
                return process
        except requests.RequestException:
            pass
        time.sleep(0.15)
    process.terminate()
    process.wait(timeout=10)
    raise AssertionError('Isolated API startup timed out')


def post(path, body, token='', expected=200):
    response = requests.post(BASE + path, json=body, headers={'Authorization': 'Bearer ' + token}, timeout=10)
    assert response.status_code in ([200, 201] if expected == 200 else [expected]), (path, response.status_code, response.text[:250])
    return response.json()


def state(token):
    response = requests.get(BASE + 'state', headers={'Authorization': 'Bearer ' + token}, timeout=10)
    response.raise_for_status()
    return response.json()


with tempfile.TemporaryDirectory() as temporary:
    business = str(Path(temporary) / 'business.sqlite')
    environment = dict(os.environ, CARNIVAL_LOCAL_DB='1', CARNIVAL_MP_DEV='1', CARNIVAL_API_PORT='3096',
                       CARNIVAL_DB_FILE=business, CARNIVAL_META_FILE=str(Path(temporary) / 'meta.sqlite'))
    process = start_api(environment)
    try:
        admin = post('login', {'phone': '13800000001', 'password': 'Carnival2027!'})['token']
        original = state(admin)
        booth = original['booths'][0]
        assert re.fullmatch(r'(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}', booth['code']), booth['code']
        assert booth['code'] == booth['inviteCode'] == booth['dealCode']
        assert post('lookup-invite-code', {'inviteCode': booth['code'].lower()})['boothName'] == booth['name']
        assert post('lookup-deal-code', {'dealCode': booth['code'].lower()})['boothName'] == booth['name']
        post('lookup-deal-code', {'dealCode': 'invalid'}, expected=400)
        second = post('new-booth', {'name': booth['name'], 'phone': booth['contact_phone'], 'area': 9, 'boothNumber': 'CODE-02'}, admin)
        assert second['code'] == booth['code']
        unique = post('new-booth', {'name': '专属码测试企业', 'phone': booth['contact_phone'], 'area': 9, 'boothNumber': 'CODE-03'}, admin)
        assert unique['code'] != booth['code']
        buyer = post('auth/miniprogram', {'phone': '13990960001'})
        post('buyer/application', {'name': '专属码测试', 'company': '买家测试', 'sector': '专业美容院线', 'inviteCode': booth['code']}, buyer['token'])
        assert state(buyer['token'])['exhibitorAttribution']['booth'] == booth['name']
        with sqlite3.connect(business) as connection:
            transaction = connection.execute('INSERT INTO transactions(booth_id,buyer_id,amount) VALUES (?,?,500)', (booth['id'], buyer['userId'])).lastrowid
            connection.execute('INSERT INTO evidence(transaction_id,reason) VALUES (?,?)', (transaction, ''))
        connection.close()
        post('confirm', {'id': transaction, 'code': unique['code']}, buyer['token'], expected=400)
        post('confirm', {'id': transaction, 'code': booth['code'].lower()}, buyer['token'])
        post('confirm', {'id': transaction, 'code': booth['code']}, buyer['token'])
        assert len([coupon for coupon in state(buyer['token'])['coupons'] if coupon['type'] == 'transaction']) == 1
        picture = io.BytesIO()
        Image.new('RGB', (12, 12), '#7358dd').save(picture, format='PNG')
        image = 'data:image/png;base64,' + base64.b64encode(picture.getvalue()).decode()
        prize = original['prizes'][0]
        probability = next((rate['basis_points'] / 10000 for rate in original['rates'] if rate['prize_id'] == prize['id']), 0)
        payload = dict(id=prize['id'], name=prize['name'], pool=prize['pool'], total=prize['total'], weight=prize['weight'], probability=probability, image=image)
        post('prizes', payload, admin)
        public = requests.get(BASE + 'activity', timeout=10).json()
        assert next(row for row in public['prizes'] if row['id'] == prize['id'])['image'] == image
        assert next(row for row in state(admin)['prizes'] if row['id'] == prize['id'])['image'] == image
        for invalid in ['data:image/svg+xml;base64,PHN2Zy8+', 'data:image/png;base64,YWJj', 'http://example.com/image.png']:
            post('prizes', dict(payload, image=invalid), admin, expected=400)
        old = 'abc12345-1234-4321-abcd-123456789abc'
        process.terminate()
        process.wait(timeout=10)
        with sqlite3.connect(business) as connection:
            connection.execute('UPDATE company_codes SET code=? WHERE company=?', (old, booth['name']))
            legacy = connection.execute('SELECT invite_code,deal_code FROM booth_public_codes WHERE booth_id=?', (booth['id'],)).fetchone()
        connection.close()
        process = start_api(environment)
        migrated = next(row for row in state(admin)['booths'] if row['id'] == booth['id'])
        assert re.fullmatch(r'(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}', migrated['code'])
        assert post('lookup-deal-code', {'dealCode': old})['boothName'] == booth['name']
        assert post('lookup-deal-code', {'dealCode': legacy[1]})['boothName'] == booth['name']
        assert post('lookup-invite-code', {'inviteCode': legacy[0]})['boothName'] == booth['name']
        stable = migrated['code']
        process.terminate()
        process.wait(timeout=10)
        process = start_api(environment)
        assert next(row for row in state(admin)['booths'] if row['id'] == booth['id'])['code'] == stable
        assert next(row for row in requests.get(BASE + 'activity', timeout=10).json()['prizes'] if row['id'] == prize['id'])['image'] == image
        print('PASS company-code uniqueness, same-company reuse, mixed format, lookup, application attribution, legacy migration, restart persistence, prize image save and validation')
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=10)
