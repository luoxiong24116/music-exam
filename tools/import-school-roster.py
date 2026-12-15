#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
导入「社港中学」学生名单 + 归并「赤马中学」既有学生。

用法：
  1) 先确保 students 表已有 school 列（见 migrate-school.sql，需主账号执行）
  2) 运行本脚本：python3 tools/import-school-roster.py

行为：
  - 读取 tools/school-roster.json（社港中学 6 个班 274 人）
  - 读取云端现有 students（97 人，2401/2402 班）
  - 给现有学生补 school='赤马中学'（update，按 sid）
  - 插入社港中学学生（school='社港中学'，cls='九年级215班'~'九年级220班'）
  - 在九年级215班插入一名测试学生「测试学生」
  - 全部通过 REST 接口（upsert onConflict=sid）幂等执行，可重复运行
"""
import json
import urllib.request
import urllib.error
import sys
import time

BASE = 'https://music-exam-24321.app.workbuddy.host'
KEY = 'wbpk_j9xIitf0fu2Te1TKVMpTEU_q3Zn48nXQO8ryo4CM4G1Wl9OYuvoBaYs'
HDR = {'x-wb-webapp-access-key': KEY, 'Content-Type': 'application/json'}


def rest(method, path, body=None, hdr_extra=None):
    url = BASE + path
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    h = dict(HDR)
    if hdr_extra:
        h.update(hdr_extra)
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            ct = r.headers.get('Content-Type', '')
            if 'json' in ct and raw:
                return json.loads(raw)
            return None
    except urllib.error.HTTPError as e:
        return {'error': True, 'code': e.code, 'body': e.read().decode('utf-8', 'replace')[:300]}


def fetch_all(table, select='*'):
    out, off = [], 0
    while True:
        d = rest('GET', f'/.cloud/database/rest/{table}?select={select}&limit=1000&offset={off}')
        if isinstance(d, dict) and d.get('error'):
            return d
        if not isinstance(d, list):
            break
        out += d
        if len(d) < 1000:
            break
        off += 1000
    return out


def main():
    # 1) 读取本地名单
    roster = json.load(open('tools/school-roster.json', encoding='utf-8'))
    school = '社港中学'
    rows = []
    for cls in ['215', '216', '217', '218', '219', '220']:
        cls_name = '九年级' + cls + '班'
        for name in roster[cls]:
            rows.append({'name': name, 'cls': cls_name, 'school': school})
    # 测试学生
    rows.append({'name': '测试学生', 'cls': '九年级215班', 'school': school})
    print(f'[1] 社港中学待导入 {len(rows)} 人（含 1 名测试学生）')

    # 2) 读取现有学生
    existing = fetch_all('students', 'sid,name,cls,school')
    if isinstance(existing, dict) and existing.get('error'):
        print('读取现有学生失败：', existing)
        sys.exit(1)
    print(f'[2] 现有学生 {len(existing)} 人')
    missing_school = [s for s in existing if not s.get('school')]
    print(f'    其中缺 school 字段 {len(missing_school)} 人（将归入赤马中学）')

    # 3) 给现有学生补 school='赤马中学'
    #    REST update 一条一条（Supabase REST 不支持按条件批量 update 全部，但支持 eq）
    updated = 0
    for s in missing_school:
        r = rest('PATCH',
                 f'/.cloud/database/rest/students?sid=eq.{urllib.request.quote(s["sid"])}',
                 {'school': '赤马中学'})
        if isinstance(r, dict) and r.get('error'):
            print('   更新 school 失败:', s['sid'], r)
        else:
            updated += 1
    print(f'[3] 已将 {updated} 名现有学生标记为「赤马中学」')

    # 4) 插入社港中学学生（upsert onConflict=sid，幂等）
    #    生成稳定 sid：学校拼音缩写 + 班级数字 + 序号，保证重复运行不产生新行
    def gen_sid(cls_name, i):
        cls_digits = ''.join(ch for ch in cls_name if ch.isdigit())
        return 'sg_' + cls_digits + '_' + str(i + 1).zfill(3)

    insert_rows = []
    for cls in ['215', '216', '217', '218', '219', '220']:
        cls_name = '九年级' + cls + '班'
        for i, name in enumerate(roster[cls]):
            insert_rows.append({'sid': gen_sid(cls_name, i), 'name': name, 'cls': cls_name, 'school': school})
    # 测试学生固定 sid
    insert_rows.append({'sid': 'sg_215_test', 'name': '测试学生', 'cls': '九年级215班', 'school': school})

    # 4a) 先按 sg_ 前缀清理旧社港学生，保证重复运行不产生重复行
    d = rest('DELETE', '/.cloud/database/rest/students?sid=like.sg_*')
    if isinstance(d, dict) and d.get('error'):
        print('[4a] 清理旧社港学生失败：', d)
        sys.exit(1)
    print('[4a] 已清理旧的社港学生数据')

    # 4b) 纯插入（清理后不会有 sid 冲突）
    r = rest('POST', '/.cloud/database/rest/students',
             insert_rows,
             hdr_extra={'Prefer': 'return=minimal'})
    if isinstance(r, dict) and r.get('error'):
        print('[4b] 插入社港中学学生失败：', r)
        sys.exit(1)
    print(f'[4b] 已插入社港中学 {len(insert_rows)} 人')

    # 5) 校验
    all_now = fetch_all('students', 'sid,name,cls,school')
    if isinstance(all_now, dict) and all_now.get('error'):
        print('校验读取失败：', all_now)
        sys.exit(1)
    import collections
    by_school = collections.Counter(s.get('school') or '(空)' for s in all_now)
    print('[5] 校验：')
    print('    总学生数', len(all_now))
    print('    按学校分布', dict(by_school))
    sg = [s for s in all_now if s.get('school') == '社港中学']
    print('    社港中学人数', len(sg))
    print('    测试学生存在', any(s.get('name') == '测试学生' for s in sg))


if __name__ == '__main__':
    main()
