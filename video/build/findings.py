"""Prints the errors and warnings of `hyperframes check --json` output (stdin, progress lines and all)."""
import json, sys
text = sys.stdin.read()
d = json.loads(text[text.index('\n{') + 1:] if not text.startswith('{') else text)
print({k: v for k, v in d.items() if not isinstance(v, (list, dict))})
seen = set()
def walk(x):
    if isinstance(x, dict):
        if x.get('severity') in ('error', 'warning'):
            line = f"{x.get('severity')} {x.get('code') or x.get('rule') or x.get('id')} {(x.get('message') or '')[:220]} {x.get('file') or ''} {x.get('selector') or ''} {x.get('time') or ''}"
            if line not in seen:
                seen.add(line); print(line)
        for v in x.values(): walk(v)
    elif isinstance(x, list):
        for v in x: walk(v)
walk(d)
