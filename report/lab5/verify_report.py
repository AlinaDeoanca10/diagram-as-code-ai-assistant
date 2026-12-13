"""Document verification only; run after compilation and page rendering."""
from pathlib import Path
import argparse
import hashlib
import json
import re
import subprocess
import unicodedata
from pypdf import PdfReader
from PIL import Image, ImageDraw

parser=argparse.ArgumentParser()
parser.add_argument('--visual-reviewed',action='store_true')
args=parser.parse_args()
root=Path(__file__).resolve().parents[2];out=root/'report/lab5'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
reader=PdfReader(root/'report/main.pdf')
texts=[unicodedata.normalize('NFC',p.extract_text() or '') for p in reader.pages]
alltext='\n'.join(texts)
for phrase in ['Mara Dorhoi','Alina Deoanca','Sorana Bacila','Concluzii','Stripe','U-VERIFY']:
    assert phrase in alltext,phrase
assert '??' not in alltext,'Unresolved PDF reference'
log=(root/'report/main.log').read_text(encoding='utf-8',errors='replace')
for pattern in [r'Missing character:',r'Citation .* undefined',r'Reference .* undefined',r'Hyper reference .* undefined',r'^! ']:
    assert not re.search(pattern,log,re.M),pattern
overfull=[float(x) for x in re.findall(r'Overfull \\[hv]box \(([\d.]+)pt',log)]
assert not overfull,overfull
keys=re.findall(r'@\w+\{([^,]+),',(root/'report/references.bib').read_text(encoding='utf-8'))
assert len(keys)==len(set(keys))
baseline_path=out/'corrections-baseline.json'
protected=json.loads(baseline_path.read_text(encoding='utf-8')) if baseline_path.exists() else {}
for path,expected in protected.items():
    assert sha(root/path)==expected,path
cited=set()
for p in (root/'report/sections').glob('*.tex'):
    for group in re.findall(r'\\cite\w*\{([^}]+)\}',p.read_text(encoding='utf-8')):cited.update(group.split(','))
assert cited<=set(keys),cited-set(keys)
shots=json.loads((out/'screenshot-manifest.json').read_text())
for row in shots:
    assert sha(root/row['source'])==sha(root/row['output'])==row['sha256']
manifest=json.loads((out/'input-manifest.json').read_text())
for identity,expected in manifest.items():
    match=re.match(r'^([0-9a-f]{40}):(.*)$',identity)
    raw=subprocess.check_output(['git','show',match[1]+':'+match[2]],cwd=root) if match else (root/identity).read_bytes()
    assert hashlib.sha256(raw).hexdigest()==expected,identity
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
stash=subprocess.check_output(['git','rev-parse','stash@{0}'],cwd=root,text=True).strip()
assert head=='e02b119919de20fc92f90a6b51bade72d09877a7'
assert stash=='695d148a3d23a9511b687429b196cf4ccbd0279a'
changed=subprocess.check_output(['git','diff','--name-only'],cwd=root,text=True).splitlines()
assert all(p.startswith('report/') for p in changed),changed
renders=sorted((out/'verification/final').glob('page-*.png'))
assert len(renders)==len(reader.pages),(len(renders),len(reader.pages))
for start in range(0,len(renders),12):
    group=renders[start:start+12];sheet=Image.new('RGB',(1000,355*((len(group)+3)//4)),'#d7dce2');draw=ImageDraw.Draw(sheet)
    for i,p in enumerate(group):
        im=Image.open(p).convert('RGB');im.thumbnail((240,326));x=i%4*250+(250-im.width)//2;y=i//4*355+22
        sheet.paste(im,(x,y));draw.text((i%4*250+10,i//4*355+5),p.stem,fill='black')
    sheet.save(out/'verification/final'/('sheet-'+str(start//12+1)+'.png'))
png=Image.open(out/'figures/graphical-abstract.png')
assert min(png.info.get('dpi',(0,0)))>=599
result={'date':'2026-12-13','pdf_pages':len(reader.pages),'bibliography_entries':len(keys),'cited_keys':len(cited),'missing_citations':[],
 'missing_references':[],'missing_glyphs':False,'overfull_boxes':overfull,'underfull_box_warnings':len(re.findall(r'Underfull',log)),
 'rendered_pages':len(renders),'visual_review_all_pages':args.visual_reviewed,'screenshot_copies_byte_identical':True,
 'graphical_abstract_pixels':png.size,'graphical_abstract_dpi':png.info.get('dpi'),'source_files_hash_verified':len(manifest),
 'head':head,'lab4_stash':stash,'application_files_changed':False,'model_inference_rerun':False,'training_rerun':False,
 'main_pdf_sha256':sha(root/'report/main.pdf'),'graphical_abstract_pdf_sha256':sha(out/'figures/graphical-abstract.pdf'),
 'sources_archive_sha256':sha(out/'evidence-originals.zip')}
if protected:
    compact=[re.sub(r'\s+','',t) for t in texts]
    table_pages=[i+1 for i,t in enumerate(compact) if 'Lab.3:evaluareastrictăpetest.Relațiiorientate.' in t]
    table_pages=[i for i in table_pages if all(v in compact[i-1] for v in ['0/1/76','1/16/75','31/31/45'])]
    assert len(table_pages)==1,table_pages
    convergence_pages=[i+1 for i,t in enumerate(texts) if i>=4 and 'Qwen: pierderi train/validation' in t and 'CodeT5: curbe ale candidaților' in t]
    assert len(convergence_pages)==1,convergence_pages
    demo_pages=[i+1 for i,t in enumerate(texts) if i>=4 and 'Scenariul Hotel Booking System' in t and 'Captura reală Context' in t]
    assert len(demo_pages)==1,demo_pages
    result.update({'correction':'LAB.02.1','protected_documentary_artifacts_unchanged':len(protected),
        'table7_kept_together_on_page':table_pages[0],
        'convergence_figures_share_page':convergence_pages[0],
        'demo_input_and_context_share_page':demo_pages[0],
        'professor_bibliography_entries':5,'professor_entry_unverified':'clementecandea2019unverified',
        'professor_doi_discrepancy_record':'lab5/bibliography-doi-verification.json'})
(out/'verification.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps(result,indent=2))
for i,t in enumerate(texts):
    if any(v in t for v in ['Captura reală Context','Container: captura completă','Component: captura și detaliu','Deployment: captura completă','Distribuția corpusului','App V5: îmbogățire deterministă']):
        print('Visual target page',i+1)
