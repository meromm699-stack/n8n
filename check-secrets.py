#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""حارس البناء: بيفشل لو ظهر آيدي شيت حقيقي أو توكن/شات تيليجرام حقيقي في ملفات التطبيق.
الاستخدام: python3 check-secrets.py   (0 = نضيف، 1 = فيه تسريب)
"""
import re, sys, os

FILES = ["engine.js", "templates.js", "app.js", "index.html", "sw.js", "links.js", "gym-catalog.js"]

# قيم حقيقية معروفة اتسربت قبل كده — ممنوع ترجع تاني
KNOWN_BAD = [
    "1AqfGoUq7-PPlMSXKC8aJQU_fw_mBG6BKX3F_vuZ2Ylw",  # آيدي شيت حقيقي من تصديرات n8n
    "1009288355",                                     # رقم شات تيليجرام حقيقي
]

SHEET_ID = re.compile(r"\b1[A-Za-z0-9_-]{42,43}\b")
BOT_TOKEN = re.compile(r"\b\d{8,10}:[A-Za-z0-9_-]{35}\b")
CHAT_ID = re.compile(r"""(?:chat_?id|chatId|CHAT_ID|telegram_chat)\s*[:=]\s*['"]?(\d{7,13})""")
PLACEHOLDER_NUMS = {"123456789", "1234567890", "0000000000", "1111111111"}

def fake_number(n):
    if n in PLACEHOLDER_NUMS:
        return True
    if len(set(n)) == 1:          # 000000000 / 111111111
        return True
    return n == "1234567890123"[:len(n)]

def main():
    fail = 0
    for f in FILES:
        if not os.path.isfile(f):
            continue
        text = open(f, encoding="utf-8", errors="replace").read()
        for bad in KNOWN_BAD:
            if bad in text:
                line = text[:text.index(bad)].count("\n") + 1
                print(f"LEAK[{f}:{line}] قيمة حقيقية معروفة رجعت: {bad}")
                fail = 1
        for i, line in enumerate(text.split("\n"), 1):
            for m in SHEET_ID.finditer(line):
                print(f"LEAK[{f}:{i}] شكل آيدي شيت حقيقي: {m.group(0)[:14]}…")
                fail = 1
            for m in BOT_TOKEN.finditer(line):
                print(f"LEAK[{f}:{i}] شكل توكن بوت تيليجرام: {m.group(0)[:8]}…")
                fail = 1
            for m in CHAT_ID.finditer(line):
                if not fake_number(m.group(1)):
                    print(f"LEAK[{f}:{i}] رقم شات تيليجرام: {m.group(1)}")
                    fail = 1
    if fail == 0:
        print("OK: مفيش آيدي شيت ولا توكن/شات تيليجرام حقيقي في ملفات التطبيق.")
    return fail

if __name__ == "__main__":
    sys.exit(main())
