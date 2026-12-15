#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 src/ 下的分片合并成单个 HTML 交付文件。"""
import os, io, sys

BASE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(BASE, 'src')
OUT = os.path.join(BASE, '音乐中考模拟试题.html')

def read(name):
    with io.open(os.path.join(SRC, name), 'r', encoding='utf-8') as f:
        return f.read()

def main():
    html = read('shell.html')
    html = html.replace('{{CSS}}', read('style.css'))
    html = html.replace('{{DATA}}', read('data.js'))
    html = html.replace('{{EXTRA}}', read('extra.js'))
    html = html.replace('{{QBANK}}', read('qbank.js'))
    html = html.replace('{{ENGINE}}', read('engine.js'))
    html = html.replace('{{PAPERS_A}}', read('papers_a.js'))
    html = html.replace('{{PAPERS_B}}', read('papers_b.js'))
    html = html.replace('{{ZIP}}', read('zip.js'))
    html = html.replace('{{APP}}', read('app.js'))
    html = html.replace('{{PORTAL}}', read('portal.js'))
    html = html.replace('{{PRACTICE}}', read('practice.js'))
    html = html.replace('{{DASH}}', read('dash.js'))
    if '{{' in html:
        print('!! 仍有未替换的占位符')
        sys.exit(1)
    with io.open(OUT, 'w', encoding='utf-8') as f:
        f.write(html)
    size = os.path.getsize(OUT)
    print('OK -> %s (%.1f KB)' % (OUT, size / 1024.0))

if __name__ == '__main__':
    main()
