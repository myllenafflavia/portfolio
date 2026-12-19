#!/usr/bin/env python3
"""Gera apps-script/index.html (arquivo único) a partir de ../styles.css e ../app.js."""
import pathlib
d = pathlib.Path(__file__).resolve().parent.parent
css, js = (d / 'styles.css').read_text(), (d / 'app.js').read_text()
assert '</script' not in js and '<?' not in js
html = f'''<!DOCTYPE html>
<html lang="pt-BR"><head><base target="_top"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Entre Refeições</title>
<link href="https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>{css}</style></head><body>
<div id="app" aria-live="polite"></div><nav id="nav" aria-label="Navegação principal"></nav><div id="sheet" class="sheet" hidden></div>
<script>{js}</script></body></html>
'''
(pathlib.Path(__file__).parent / 'index.html').write_text(html)
print('ok', len(html))
