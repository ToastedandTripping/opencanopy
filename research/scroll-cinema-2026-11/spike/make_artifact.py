#!/usr/bin/env python3
"""Derive player/artifact.html from player/index.html for a claude.ai artifact
publish: the publisher wraps the page in its own doctype/head/body, so this
keeps the title, the font and stylesheet links and the body content only."""
import re
from pathlib import Path
P = Path(__file__).parent / 'player'
s = (P / 'index.html').read_text()
title = re.search(r'<title>.*?</title>', s, re.S).group(0)
links = '\n'.join(re.findall(r'<link [^>]*>', s))
body = re.search(r'<body>(.*)</body>', s, re.S).group(1)
(P / 'artifact.html').write_text(f'{title}\n<meta name="color-scheme" content="dark">\n{links}\n{body.strip()}\n')
print('wrote', P / 'artifact.html')
