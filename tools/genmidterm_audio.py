#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""合成期中考试完整听力音频：
开场白 + 每段（介绍语 + 音乐×2 遍，间隔 2 秒） + 结束语
介绍语用 macOS say（Tingting 中文女声）生成，最后输出一条 MP3。
"""
import json, os, subprocess, sys
import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = '/tmp/midterm_audio'
os.makedirs(TMP, exist_ok=True)

OPENING = '音乐期中考试，听力部分，现在开始。全卷共六段音频，每段音频播放两遍。'
CLOSING = '听力部分，到此结束。请检查你的答案。'

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print('FAIL', ' '.join(cmd)); print(r.stderr[-800:]); sys.exit(1)

def tts(text, out_wav):
    aiff = out_wav.replace('.wav', '.aiff')
    run(['say', '-v', 'Tingting', '-o', aiff, text])
    run([FFMPEG, '-y', '-i', aiff, '-ar', '44100', '-ac', '1', '-sample_fmt', 's16', out_wav])
    os.remove(aiff)

def to_wav(src, out_wav):
    run([FFMPEG, '-y', '-i', src, '-ar', '44100', '-ac', '1', '-sample_fmt', 's16', out_wav])

def silence(out_wav, sec):
    run([FFMPEG, '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono',
         '-t', str(sec), '-sample_fmt', 's16', out_wav])

def main():
    data = json.load(open('/tmp/midterm.json', encoding='utf-8'))
    parts = []

    # 开场白
    w = os.path.join(TMP, 'p000.wav'); tts(OPENING, w); parts.append(w)
    s2 = os.path.join(TMP, 'sil2.wav'); silence(s2, 2)
    s1 = os.path.join(TMP, 'sil1.wav'); silence(s1, 1.2)

    for i, p in enumerate(data['passages']):
        wi = os.path.join(TMP, 'p%03d_i.wav' % i); tts(p['intro'], wi)
        wm = os.path.join(TMP, 'p%03d_m.wav' % i); to_wav(os.path.join(ROOT, p['audio']), wm)
        parts.append(wi); parts.append(s1)
        parts.append(wm); parts.append(s2); parts.append(wm); parts.append(s1)

    wc = os.path.join(TMP, 'p999.wav'); tts(CLOSING, wc); parts.append(wc)

    lst = os.path.join(TMP, 'list.txt')
    with open(lst, 'w') as f:
        for w in parts:
            f.write("file '%s'\n" % w)
    out = os.path.join(TMP, '听力音频.mp3')
    run([FFMPEG, '-y', '-f', 'concat', '-safe', '0', '-i', lst,
         '-codec:a', 'libmp3lame', '-b:a', '128k', out])

    # 报告时长
    r = subprocess.run([FFMPEG, '-i', out, '-f', 'null', '-'], capture_output=True, text=True)
    for l in r.stderr.splitlines():
        if 'Duration' in l:
            print(l.strip()); break
    print('合成完成：%s（%.1f KB）' % (out, os.path.getsize(out) / 1024))
    print('共 %d 个分段（含介绍语与两遍音乐）' % len(parts))

if __name__ == '__main__':
    main()
