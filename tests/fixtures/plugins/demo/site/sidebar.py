#!/usr/bin/env python3
"""Einklinkstelle „Seitenleiste“ des Testplugins (A10, #829): JSON auf stdin, JSON auf stdout."""
import json
import sys


def run(payload):
    section = (payload.get("sections") or [{}])[0].get("id")
    return {"items": [{"sections": [section] if section else [], "title": "Steckbrief",
                       "rows": [["Ort", "Testort"], ["Stufe", "klein"]]}]}


if __name__ == "__main__":
    print(json.dumps(run(json.load(sys.stdin))))
