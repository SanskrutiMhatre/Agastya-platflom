#!/usr/bin/env python3
# Builds the four SOPs' PDFs and Word copies from their HTML, and puts the PDFs where the application serves them (its SOP page).
# Needs LibreOffice (soffice) for the Word copies and Chrome for the PDFs (or CHROME_PATH, see print.cjs).  Run:  python3 docs/sop/build.py
import re, base64, os, shutil, subprocess, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); os.chdir(HERE)
NAMES = ['Agastya-Platform-SOP', 'Agastya-SOP-2-S1000D', 'Agastya-SOP-3-JSS', 'Agastya-SOP-4-JSG']
T = tempfile.mkdtemp()
def img(m):
    d=open(m.group(1),'rb').read(); w=int.from_bytes(d[16:20],'big'); H=int.from_bytes(d[20:24],'big')
    return f'src="data:image/png;base64,{base64.b64encode(d).decode()}" width="560" height="{round(560*H/w)}"'
for name in NAMES:
    h=open(name+'.html').read()
    h=re.sub(r'src="(images/[^"]+)" width="560"',img,h)
    h=re.sub(r'<figure>(<img[^>]*>)<figcaption>(.*?)</figcaption></figure>',r'<p align="center">\1</p><p align="center"><i>\2</i></p>',h)
    h=h.replace('<table>','<table border="1" cellspacing="0" cellpadding="4" width="100%">')
    h=re.sub(r'<div class="(?:note|tip)[^"]*">(.*?)</div>',r'<table border="1" cellspacing="0" cellpadding="6" width="100%"><tr><td>\1</td></tr></table><p></p>',h,flags=re.S)
    h=re.sub(r'<(h[123])([^>]*)>(.*?)</\1>',r'<\1\2><font face="Arial">\3</font></\1>',h)
    h=h.replace('<style>','<style>\n@page { size: 21cm 29.7cm; margin: 1.8cm; }\nh1,h2,h3,p,li,td,th { font-family: Arial; }',1)
    open(T+'/'+name+'.html','w').write(h)
    subprocess.run(['soffice','--headless','--infilter=HTML (StarWriter)','--convert-to','docx:MS Word 2007 XML','--outdir',HERE,T+'/'+name+'.html'], check=True, stdout=subprocess.DEVNULL)
subprocess.run(['node', os.path.join(HERE,'print.cjs')], check=True)
served = os.path.join(ROOT,'frontend','public','sop'); os.makedirs(served, exist_ok=True)
for name in NAMES: shutil.copy(name+'.pdf', served)
shutil.rmtree(T)
print('built the PDFs, the Word copies and', served)
