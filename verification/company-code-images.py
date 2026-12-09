import base64
import io
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import time
import zipfile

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


def preview_import(extension, data, token, expected=200):
    return post('preview-booth-import', {
        'extension': extension,
        'content': base64.b64encode(data).decode(),
    }, token, expected)


def verify_booth_import(admin, buyer, phone):
    headers = ['企业名称', '展商手机号', '展位号', '展位面积']
    cells = ['批量导入测试企业', phone, 'I-01', '18']
    csv_text = '\r\n'.join(','.join(row) for row in [headers, cells])
    txt_text = '\n'.join('\t'.join(row) for row in [headers, cells])
    word = io.BytesIO()
    with zipfile.ZipFile(word, 'w', zipfile.ZIP_DEFLATED) as document:
        document.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        document.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>'
                          + ''.join('<w:tr>' + ''.join('<w:tc><w:p><w:r><w:t>' + cell + '</w:t></w:r></w:p></w:tc>' for cell in row) + '</w:tr>' for row in [headers, cells])
                          + '</w:tbl></w:body></w:document>')
    expected = {'name': cells[0], 'phone': phone, 'boothNumber': cells[2], 'area': cells[3]}
    for extension, data in [('csv', csv_text.encode('utf-8-sig')), ('txt', txt_text.encode('gb18030')), ('docx', word.getvalue())]:
        assert preview_import(extension, data, admin)['rows'] == [expected], extension
    excel_script = """
      const fs = require('node:fs');
      const xlsx = require('@e965/xlsx');
      const book = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(JSON.parse(fs.readFileSync(0, 'utf8'))), '展商');
      process.stdout.write(xlsx.write(book, { type: 'buffer', bookType: process.argv[1] }));
    """
    for extension in ['xlsx', 'xls']:
        data = subprocess.check_output(['node', '-e', excel_script, extension],
                                       input=json.dumps([headers, cells]).encode(), cwd=ROOT / 'api')
        assert preview_import(extension, data, admin)['rows'] == [expected], extension

    preview_import('csv', csv_text.encode(), buyer, expected=403)
    preview_import('csv', b'wrong,headers', admin, expected=400)
    row = dict(expected, area=18)
    batch = [row, row, dict(row, boothNumber='I-02'), dict(row, name='另一家批量企业', boothNumber='I-03'),
             dict(row, name='失败企业', phone='10000000000'), dict(row, area=0)]
    post('import-booths', {'rows': [row]}, buyer, expected=403)
    results = post('import-booths', {'rows': batch}, admin)['results']
    assert [result['status'] for result in results] == ['created', 'skipped', 'created', 'created', 'failed', 'failed']
    assert results[0]['code'] == results[1]['code'] == results[2]['code']
    assert results[3]['code'] != results[0]['code']
    assert all(re.fullmatch(r'(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{6}', result['code']) for result in results[:4])
    assert post('lookup-deal-code', {'dealCode': results[0]['code']})['boothName'] == row['name']
    assert post('import-booths', {'rows': [row]}, admin)['results'][0]['code'] == results[0]['code']
    assert sum(booth['name'] == row['name'] for booth in state(admin)['booths']) == 2
    print('PASS CSV, XLSX, XLS, TXT, DOCX preview and authorized idempotent import')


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
        verify_booth_import(admin, buyer['token'], booth['contact_phone'])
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
