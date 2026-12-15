#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
音频素材处理：解压 -> 解析曲名/变体 -> 静音检测 -> 切片 -> 转码 96kbps 单声道
输出：audio/<册>/<曲名>[（变体）].mp3  以及  audio/manifest.json
"""
import zipfile, os, re, json, subprocess, shutil, sys, collections

ZIP = "/Users/mac/Desktop/音乐音频.zip"
SRC = "/tmp/au_src"
OUT = "/Users/mac/WorkBuddy/音乐中考模拟试题/audio"
FF = subprocess.check_output(
    [sys.executable, "-c", "import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"]
).decode().strip()

BOOK = {"七年级上册": "7A", "七年级下册": "7B", "八年级上册": "8A", "八年级下册": "8B", "九年级上册": "9A"}
BOOK_CN = {"7A": "七上", "7B": "七下", "8A": "八上", "8B": "八下", "9A": "九上"}


def dec(raw, flag):
    if flag & 0x800:
        return raw
    cands = []
    for enc in ("utf-8", "gbk"):
        try:
            cands.append(raw.encode("cp437").decode(enc))
        except Exception:
            pass
    def sc(s):
        return sum(1 for c in s if "\u4e00" <= c <= "\u9fff")
    return max(cands, key=sc) if cands else raw


def extract():
    if os.path.isdir(SRC) and len(os.listdir(SRC)) > 100:
        print("[skip] 已解压")
        return
    os.makedirs(SRC, exist_ok=True)
    z = zipfile.ZipFile(ZIP)
    n = 0
    for i in z.infolist():
        if i.is_dir() or i.file_size == 0:
            continue
        name = dec(i.filename, i.flag_bits).replace("\\", "/")
        if "__MACOSX" in name or "/._" in name or ".DS_Store" in name:
            continue
        if not name.lower().endswith(".mp3"):
            continue
        parts = name.split("/")
        book = BOOK.get(parts[1] if len(parts) > 1 else "", "?")
        base = parts[-1]
        dst = os.path.join(SRC, book + "__" + base)
        with z.open(i) as f, open(dst, "wb") as o:
            shutil.copyfileobj(f, o)
        n += 1
    print("[extract] 解压 %d 首 -> %s" % (n, SRC))


# ---------- 曲名 / 变体解析 ----------
MARK = re.compile(r"[（(](?:范唱|欣赏|听赏)[)）]$")
PARENS = re.compile(r"[（(]([^（）()]+)[)）]")
VARIANT_KW = ("主题", "引子", "插部", "尾声", "乐段", "片段", "民歌", "选段", "选曲",
              "序曲", "第一乐章", "第二乐章", "独奏", "合奏", "协奏", "古琴", "二胡",
              "唢呐", "琵琶", "古筝", "钢琴", "管弦", "京胡", "钟磬", "评弹", "舞剧", "歌剧", "电影")


VAR_EXACT = {"基本主题", "第一插部主题", "第二插部主题", "第三插部主题", "爱情主题",
             "引子", "尾声", "第一乐段", "片段", "选段"}
VAR_RE = re.compile(r"(基本主题|第一插部主题|第二插部主题|第三插部主题|爱情主题|音乐主题\s*\d*|主题\s*[一二三1-9]|引子|尾声|第一乐段|片段|选段)")


def parse(base):
    """返回 (曲名, 变体, 编制说明)。曲名保留《》与乐章等限定成分，变体为主题/引子/版本。"""
    s = base[:-4].strip() if base.lower().endswith(".mp3") else base.strip()
    m = MARK.search(s)
    if m:
        s = s[: m.start()].strip()
    ps = PARENS.findall(s)
    keep, vps, ips = [], [], []
    for p in ps:
        if p.startswith("选自") or p.startswith("根据"):
            ips.append(p)
        elif "《" in p or "乐章" in p or "协奏曲" in p:
            keep.append(p)
        elif "民歌" in p or p in VAR_EXACT:
            vps.append(p)
        else:
            ips.append(p)
    R = PARENS.sub(" ", s)
    vk = VAR_RE.findall(R)
    R = VAR_RE.sub(" ", R)
    variant = "·".join([x for x in vps + [v.strip() for v in vk] if x]) or "整首"
    core = re.sub(r"\s+", " ", R).strip()
    toks = [t for t in core.split(" ") if t]
    inst = "·".join(ips)
    if len(toks) > 1:
        extra = [t for t in toks[1:] if any(k in t for k in VARIANT_KW)]
        if extra:
            inst = (inst + "·" if inst else "") + "·".join(extra)
        core = toks[0]
    if keep:
        core += "（" + "）（）".join(keep) + "）" if len(keep) > 1 else "（%s）" % keep[0]
    return core, variant, inst


def dur(path):
    try:
        r = subprocess.run([FF, "-i", path], capture_output=True, text=True, timeout=60)
        m = re.search(r"Duration:\s*(\d+):(\d+):([\d.]+)", r.stderr)
        if m:
            return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    except Exception:
        pass
    return 0.0


def first_sound(path, maxan=150):
    """静音检测：返回第一个持续有声的起点秒"""
    try:
        r = subprocess.run(
            [FF, "-t", str(maxan), "-i", path, "-af",
             "silencedetect=noise=-38dB:d=0.35", "-f", "null", "-"],
            capture_output=True, text=True, timeout=180)
        ends = [float(x) for x in re.findall(r"silence_end:\s*([\d.]+)", r.stderr)]
        starts = [float(x) for x in re.findall(r"silence_start:\s*([\d.]+)", r.stderr)]
        if not ends and not starts:
            return 0.0
        if ends:
            return max(0.0, ends[0] - 0.25)
        # 文件开头就是有声，第一段 silence_start 之后才是下一段静音 -> 起点为0
        return 0.0
    except Exception:
        return 0.0


def slice_one(src, dst, start, length, whole=False):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    cmd = [FF, "-y", "-hide_banner", "-loglevel", "error"]
    if not whole:
        cmd += ["-ss", "%.2f" % start, "-t", "%.2f" % length]
    cmd += ["-i", src, "-ac", "1", "-ar", "44100", "-b:a", "96k", "-map_metadata", "-1", dst]
    subprocess.run(cmd, capture_output=True, timeout=600)


def main():
    extract()
    files = sorted(f for f in os.listdir(SRC) if f.endswith(".mp3"))
    print("[parse] 待处理 %d" % len(files))
    mani = []
    for f in files:
        book = f.split("__")[0]
        core, variant, inst = parse(f.split("__", 1)[1])
        path = os.path.join(SRC, f)
        d = dur(path)
        # 短素材（<=50s）整首保留；长素材切片
        if d <= 50:
            start, length, whole = 0.0, d, True
        else:
            start = first_sound(path)
            length = 30.0
            whole = False
        outname = core + ("" if variant == "整首" else "（%s）" % variant) + ".mp3"
        dst = os.path.join(OUT, BOOK_CN.get(book, book), outname)
        mani.append({
            "book": book, "bookCn": BOOK_CN.get(book, book), "song": core,
            "variant": variant, "inst": inst, "srcName": f,
            "srcDur": round(d, 1), "start": round(start, 2), "len": round(length, 1) if not whole else round(d, 1),
            "out": os.path.relpath(dst, OUT)
        })
        slice_one(path, dst, start, length, whole)
        print("  %-4s %-28s %-14s 原%6.1fs -> %ss  %s" %
              (BOOK_CN.get(book, book), core, variant, d,
               ("%.0f" % d) if whole else "%.0f" % length, os.path.basename(dst)))
    json.dump(mani, open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    tot = sum(os.path.getsize(os.path.join(OUT, m["out"])) for m in mani if os.path.exists(os.path.join(OUT, m["out"])))
    print("\n[done] %d 条素材, 合计 %.1f MB -> %s/manifest.json" % (len(mani), tot / 1024 / 1024, OUT))


if __name__ == "__main__":
    main()
