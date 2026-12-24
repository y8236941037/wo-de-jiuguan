#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生图小工具：读环境变量 IMG_API_KEY，调用 aizlapi 兼容接口，落盘 PNG。

用法:
    set IMG_API_KEY=sk-xxx
    python 插件本体/工具/ShengTu.py --model "[0.08]米/gpt-image-2" --prompt "..." --out 插件本体/公共/资源/TuBiao.png --size 1024x1024
"""
import argparse
import base64
import json
import os
import sys
import urllib.request

API_BASE = os.environ.get("IMG_API_BASE", "https://az.aizlapi.com/v1")
API_KEY = os.environ.get("IMG_API_KEY", "")


def generate(model: str, prompt: str, size: str = "1024x1024", n: int = 1, timeout: int = 300):
    payload = {
        "model": model,
        "prompt": prompt,
        "n": n,
        "size": size,
        "response_format": "b64_json",
    }
    req = urllib.request.Request(
        API_BASE + "/images/generations",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + API_KEY,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--prompt", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--size", default="1024x1024")
    ap.add_argument("--n", type=int, default=1)
    args = ap.parse_args()

    if not API_KEY:
        print("缺少环境变量 IMG_API_KEY", file=sys.stderr)
        sys.exit(2)

    data = generate(args.model, args.prompt, args.size, args.n)
    if "error" in data:
        print("API 报错: " + json.dumps(data["error"], ensure_ascii=False), file=sys.stderr)
        sys.exit(1)

    out_dir = os.path.dirname(os.path.abspath(args.out))
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    for i, item in enumerate(data.get("data", [])):
        b64 = item.get("b64_json")
        if not b64:
            print("返回体里没有 b64_json: " + json.dumps(item, ensure_ascii=False)[:300], file=sys.stderr)
            continue
        raw = base64.b64decode(b64)
        path = args.out if args.n == 1 else f"{args.out}.{i}.png"
        with open(path, "wb") as f:
            f.write(raw)
        print(f"OK {path} {len(raw)} bytes")


if __name__ == "__main__":
    main()
