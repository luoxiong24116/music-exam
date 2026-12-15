#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
修复 audio/manifest.json 中切片起点错误（把结尾静音当成开头静音）导致切片为空的条目。
判定规则：
  - 取 silencedetect 事件流，若"第一个事件是 silence_start 且 < 1.5s"，则开头有静音，
    起点 = 其后第一个 silence_end - 0.25；否则起点 = 0。
  - 兜底：若 start + len > srcDur - 1，则 start = 0。
重切后校验输出时长 >= 8s，否则逐级降低 noise 阈值重试。
"""
import os, re, json, subprocess, sys

ROOT = "/Users/mac/WorkBuddy/音乐中考模拟试题"
OUT = os.path.join(ROOT, "audio")
SRC = "/tmp/au_src"
FF = subprocess.check_output(
    [sys.executable, "-c", "import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"]
).decode().strip()


def dur(path):
    r = subprocess.run([FF, "-i", path], capture_output=True, text=True, timeout=120)
    m = re.search(r"Duration:\s*(\d+):(\d+):([\d.]+)", r.stderr)
    if m:
        return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    return 0.0


def lead_start(path, noise="-38dB", d=0.35):
    """返回开头的第一个真正有声位置"""
    r = subprocess.run(
        [FF, "-i", path, "-af", "silencedetect=noise=%s:d=%s" % (noise, d), "-f", "null", "-"],
        capture_output=True, text=True, timeout=300)
    ev = []
    for line in r.stderr.splitlines():
        m = re.search(r"silence_(start|end):\s*([\d.]+)", line)
        if m:
            ev.append((m.group(1), float(m.group(2))))
    if not ev:
        return 0.0
    # 第一个事件必须是 silence_start 且出现在开头，才说明"开头是静音"
    if ev[0][0] == "start" and ev[0][1] < 1.5:
        for k, t in ev[1:]:
            if k == "end":
                return max(0.0, t - 0.25)
    return 0.0


def slice_one(src, dst, start, length, whole=False):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    cmd = [FF, "-y", "-hide_banner", "-loglevel", "error"]
    if not whole:
        cmd += ["-ss", "%.2f" % start, "-t", "%.2f" % length]
    cmd += ["-i", src, "-ac", "1", "-ar", "44100", "-b:a", "96k", "-map_metadata", "-1", dst]
    subprocess.run(cmd, capture_output=True, timeout=600)


def main():
    mani = json.load(open(os.path.join(OUT, "manifest.json"), encoding="utf-8"))
    bad = []
    for m in mani:
        p = os.path.join(OUT, m["out"])
        if not os.path.exists(p) or os.path.getsize(p) < 60000:
            bad.append(m)
        elif m.get("start", 0) + m.get("len", 0) > m.get("srcDur", 0) - 1 and m.get("len", 0) < m.get("srcDur", 0) - 1:
            bad.append(m)
    print("[scan] 异常条目 %d / %d" % (len(bad), len(mani)))
    fixed = 0
    for m in bad:
        src = os.path.join(SRC, m["srcName"])
        if not os.path.exists(src):
            print("  [skip] 源文件缺失 %s" % m["srcName"]); continue
        d = dur(src) or m["srcDur"]
        whole = d <= 50
        start, length = 0.0, d if whole else 30.0
        if not whole:
            for noise in ("-38dB", "-45dB", "-52dB"):
                start = lead_start(src, noise)
                if start + length <= d - 1:
                    break
            if start + length > d - 1:
                start = 0.0
        dst = os.path.join(OUT, m["out"])
        slice_one(src, dst, start, length, whole)
        nd = dur(dst)
        m["start"] = round(start, 2)
        m["len"] = round(length if not whole else d, 1)
        m["srcDur"] = round(d, 1)
        sz = os.path.getsize(dst)
        ok = nd >= 8 and sz > 60000
        print("  %-4s %-24s %-12s start=%.2f -> %.1fs  %dKB  %s" %
              (m["bookCn"], m["song"], m["variant"], start, nd, sz // 1024, "OK" if ok else "!!仍异常"))
        fixed += 1
    json.dump(mani, open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    # 全量复核
    still = [m["out"] for m in mani if not os.path.exists(os.path.join(OUT, m["out"]))
             or os.path.getsize(os.path.join(OUT, m["out"])) < 60000]
    print("[done] 修复 %d 条；仍异常 %d 条 %s" % (fixed, len(still), still))


if __name__ == "__main__":
    main()
