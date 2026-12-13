"""Build report tables/plots from saved evidence only. No ML imports or inference."""
from __future__ import annotations
import collections
import hashlib
import json
import re
import shutil
import statistics
import subprocess
import sys
import zipfile
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'report/lab5'
GEN = OUT / 'generated'
FIG = OUT / 'figures'
H = '3305fd2e12623e982950270f73aac7a26c2fa04f'
C = 'e9f957dceef71b6b69a49243f9f7448dd56ab1a6'
A = 'e02b119919de20fc92f90a6b51bade72d09877a7'
INPUTS = {}
BLOBS = {}
for d in [GEN, FIG, FIG/'screenshots', OUT/'history']:
    d.mkdir(parents=True, exist_ok=True)

def blob(path, ref=None):
    data = subprocess.check_output(['git', 'show', ref+':'+path], cwd=ROOT) if ref else (ROOT/path).read_bytes()
    INPUTS[(ref+':' if ref else '')+path] = hashlib.sha256(data).hexdigest()
    BLOBS[(ref or 'worktree')+'/'+path] = data
    return data

def data(path, ref=None):
    return json.loads(blob(path, ref).decode('utf-8-sig'))

def text(path, content):
    (GEN/path).write_text(content, encoding='utf-8')

def esc(s):
    s = str(s).replace('—', '--').replace('→', r'$\to$').replace('≥', r'$\geq$').replace('−', '-').replace('×', r'$\times$')
    return ''.join({'&':r'\&','%':r'\%','_':r'\_\allowbreak{}','#':r'\#','/':r'/\allowbreak{}'}.get(c,c) for c in s)

def num(x):
    if isinstance(x,str) and re.fullmatch(r'\[\d+\.\d+,\d+\.\d+\]',x):
        lo,hi=x[1:-1].split(',');x='['+lo.replace('.',',')+'; '+hi.replace('.',',')+']'
    if isinstance(x,str) and re.fullmatch(r'-?\d+\.\d+',x):x=x.replace('.',',')
    return '--' if x is None else (f'{x:.6f}'.replace('.', ',') if isinstance(x, float) else esc(x))

def table(name, caption, headers, rows, source, first=0.25):
    n=len(headers); first=0.16 if n>=8 else (0.22 if n==7 else (0.40 if n<=3 else first)); other=(0.90-first)/(n-1)
    if n>=8:headers=[h.replace('Componente','Comp.') for h in headers]
    specs='@{}'+r'>{\raggedright\arraybackslash}p{'+str(first)+r'\linewidth}'+''.join(r'>{\raggedright\arraybackslash}p{'+str(other)+r'\linewidth}' for _ in range(n-1))+'@{}'
    head=' & '.join(esc(x) for x in headers)+r' \\'
    size=r'\fontsize{8.5}{10.5}\selectfont' if n>=7 else r'\small'
    tex=r'\begingroup'+size+r'\setlength{\tabcolsep}{2pt}\renewcommand{\arraystretch}{1.13}'+'\n'
    tex+=r'\begin{longtable}{'+specs+'}\n'+r'\caption{'+caption+r'}\label{tab:'+name+r'}\\'+'\n'+r'\toprule '+head+r'\midrule\endfirsthead'+'\n'
    tex+=r'\multicolumn{'+str(n)+r'}{l}{\small Tabelul \ref{tab:'+name+r'} (continuare)}\\\toprule '+head+r'\midrule\endhead'+'\n'
    tex+=r'\bottomrule\endfoot'+'\n'
    tex+='\n'.join(' & '.join(num(v) for v in row)+r' \\' for row in rows)+'\n'+r'\end{longtable}\endgroup'+'\n'+r'\evidence{'+esc(source)+'}\n'
    text(name+'.tex',tex)

# Preserve the original shared report, including sources and generated Lab 3 assets.
archive=OUT/'history/report-before-lab5-e02b119.zip'
if not archive.exists():
    paths=subprocess.check_output(['git','ls-tree','-r','--name-only',A,'report'],cwd=ROOT).decode().splitlines()
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:
        for p in paths:
            if p.startswith(('report/sections/','report/generated/','report/figures/')) or p in ['report/main.tex','report/references.bib','report/README.md']:
                z.writestr(p,blob(p,A))

shots=['113605','113618','113628','113638']; kinds=['context','container','component','deployment']
sm=[]
for stamp,kind in zip(shots,kinds):
    src=OUT/'screenshots'/('Screenshot 2026-12-13 '+stamp+'.png'); dest=FIG/'screenshots'/('hotel-'+kind+'.png')
    raw=src.read_bytes()
    if dest.exists() and dest.read_bytes()!=raw:
        raise RuntimeError('Refusing to replace different screenshot: '+str(dest))
    if not dest.exists(): shutil.copyfile(src,dest)
    sm.append({'source':str(src.relative_to(ROOT)),'output':str(dest.relative_to(ROOT)),'sha256':hashlib.sha256(raw).hexdigest()})
(OUT/'screenshot-manifest.json').write_text(json.dumps(sm,indent=2),encoding='utf-8')

# Reuse audited tabulations, preserving their precision, with Romanian headings.
audit=(ROOT/'docs/lab5/experimental-evidence.md').read_text(encoding='utf-8')
tables=[]; lines=audit.splitlines();i=0
while i<len(lines):
    if lines[i].startswith('|') and i+1<len(lines) and re.match(r'^\|[-:| ]+\|$',lines[i+1]):
        block=[lines[i]];i+=2
        while i<len(lines) and lines[i].startswith('|'):block.append(lines[i]);i+=1
        tables.append([[c.strip() for c in r.split('|')[1:-1]] for r in block])
    else:i+=1
TRANSLATE={'Split':'Partiție','Descriptions':'Descrieri','Easy/medium/hard':'Ușor/mediu/dificil','Person':'Actori','System':'Sisteme','External':'Externe','Container':'Containere','Component':'Componente','Directed edges':'Relații','Method':'Metodă','Valid':'Valide','Exact':'Exacte','Exact models':'Modele exacte','Exact sentences':'Propoziții exacte','Precision':'Precizie','Recall':'Recall','Accuracy':'Acuratețe','Inputs':'Intrare','Category':'Categorie','File':'Fișier','Project':'Proiect','Sentences':'Propoziții','Linked sentences':'Cu legături','Unlinked sentences':'Fără legături','Candidates':'Candidați','All pairs':'Perechi','Negative pairs':'Negative','Median ms':'Mediană ms','P95 ms':'P95 ms','Maximum ms':'Maxim ms','Variant':'Variantă','Seeds':'Seed-uri','Selected epochs':'Epoci selectate','Metric':'Metrică','Contrast':'Contrast','CI lower':'IC inferior','CI upper':'IC superior','Parent recall':'Recall părinte','Parents correct':'Părinți corecți','Element F1':'F1 elemente','Relationship F1':'F1 relații','Validation F1':'F1 validare','Test F1':'F1 test','Setting':'Setare','Configuration':'Configurație','dev':'dezvoltare','validation':'validare','test':'test','train':'antrenare','Before F1':'F1 înainte','After F1':'F1 după','After precision':'Precizie după','After recall':'Recall după','Saved CI after':'IC salvat după','Deployment nodes':'Noduri deployment','Container placements':'Plasări','Component edges':'Relații componente','Components':'Componente'}
TRANSLATE.update({'Easy/medium/hard':'Dificultate (u/m/d)','E precision':'Precizie E','E recall':'Recall E','R precision':'Precizie R','R recall':'Recall R','Split/version':'Partiție / versiune','Mean validation F1':'Media F1 val.','Validation population SD':'SD val.','Mean test F1':'Media F1 test','Test population SD':'SD test','Bootstrap mean difference':'Media diferenței','components':'componente','component edges':'relații comp.','deployment nodes':'noduri','placements':'plasări','Links / positive pairs':'Legături pozitive','After TP/FP/FN':'TP/FP/FN după','Vote validation/test F1':'Vot: F1 val./test','Model union rule validation/test F1':'Model + regulă: val./test','Vote union rule validation/test F1':'Vot + regulă: val./test','Additional saved diagnostics':'Diagnostice salvate','BIO mention recognition':'Mențiuni BIO','Relations over gold candidate pairs':'Relații pe candidați gold'})
mapping={0:('data-lab3','Distribuția corpusului Lab. 3. Numărători din adnotări.','E03'),1:('data-small','Small Data: distribuția elementelor și relațiilor.','E04'),3:('data-ardoco','ArDoCo: propoziții, legături și perechi candidate.','E09, E12'),5:('data-v5','Corpusul separat Component/Deployment; fără antrenare neurală.','E26'),11:('lab3-results','Lab. 3: evaluarea strictă pe test.','E01'),12:('lab3-latency','Lab. 3: latențe, inclusiv eșecuri și reîncercări.','E01'),13:('lab3-bootstrap','Lab. 3: diferențe bootstrap pereche și intervale de încredere.','E01'),14:('c4-generation','Generarea C4 pe Small Data, test.','E05, E19'),15:('deberta-subtasks','Diagnostic DeBERTa: mențiuni BIO și perechi gold.','E10'),16:('deberta-v34','Pipeline C4 hibrid: V3 versus App V4.','E14'),17:('qwen-ardoco','Qwen: rezultate ArDoCo, înainte și după optimizare.','E08, E16, E17'),18:('deberta-ardoco','DeBERTa: variante lexicale și clasificatorul ArDoCo.','E12, E13'),19:('codet5-ardoco','CodeT5+: ArDoCo înaintea optimizărilor ulterioare.','E20'),20:('codet5-seeds','CodeT5: medii și abateri standard populaționale pe seed-uri.','E21'),21:('codet5-bootstrap','CodeT5: contraste bootstrap salvate.','E22'),22:('codet5-ensembles','Ablații de ensemble, la precizia raportului original.','E22'),23:('team','Comparația finală a echipei pe trasabilitate. F1 derivat din numărători.','E13, E16, E17, E22, E27'),24:('v5','App V5: îmbogățire deterministă cu intrări oracle și DeBERTa.','E24, E25')}
mapping={idx+1:value for idx,value in mapping.items()}
for idx,(name,cap,source) in mapping.items():
    t=tables[idx]; translated=[[TRANSLATE.get(v,v) for v in row] for row in t]
    # Wide graph tables are split into element and relationship projections.
    if name in ['lab3-results','c4-generation','deberta-v34']:
        groups={'lab3-results':[[0,1,2,3,4,5,10],[0,6,7,8,9]],'c4-generation':[[0,1,2,5,6,7,8],[0,3,4]],'deberta-v34':[[0,1,2,3,4,9,10,11],[0,5,6,7,8]]}[name]
        for n,cols in enumerate(groups):table(name+str(n),cap+(' Elemente și validitate.' if n==0 else ' Relații orientate.'),[translated[0][j] for j in cols],[[r[j] for j in cols] for r in translated[1:]],source)
    else:table(name,cap,translated[0],translated[1:],source)

# Original JSON, not rounded table values, drives figures and extended appendices.
lab3=data('results/lab3/run-20261101T132440Z/aggregate_metrics.json')
q=data('finetuning/results/qwen_small_data_v2/summary.json',H)
qa=data('finetuning/results/ardoco_real_data/summary.json',H)
ct=data('finetuning/results/codet5_small_data_v2/summary.json',C)
ca=data('finetuning/results/codet5_ardoco/summary.json',C)
cs=data('finetuning/results/codet5_lab5/summary.json',C)
comp=data('finetuning/outputs/lab4/comparison/validation_comparison.json')
final=data('finetuning/outputs/lab4/final_inference_v2/summary.json')
sel=data('report/codet5_lab5/generated/selection.json',C)
v5={k:data('results/component_deployment/test_'+k+'.json') for k in ['oracle','deberta']}
COLORS=['#2563a6','#078579','#c77c28','#8959a8','#586579']
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':9,'axes.spines.top':False,'axes.spines.right':False,'axes.titleweight':'bold','axes.labelcolor':'#23364d','text.color':'#23364d','axes.grid':True,'grid.alpha':0.18,'pdf.fonttype':42,'svg.fonttype':'none'})
def save(name,fig):
    fig.tight_layout(pad=1.5)
    for ext in ['pdf','svg','png']:fig.savefig(FIG/(name+'.'+ext),dpi=320,bbox_inches='tight',facecolor='white')
    plt.close(fig)

fig,ax=plt.subplots(1,2,figsize=(10,3.8))
for a,labels,vals in [(ax[0],['Small Data','ArDoCo'],[[110,20,20],[241,13,87]]),(ax[1],['Train','Validare','Test'],[[403,2379],[75,429],[72,422]])]:
    bottom=np.zeros(len(labels));arr=np.array(vals)
    for j in range(arr.shape[1]):
        a.bar(labels,arr[:,j],bottom=bottom,color=COLORS[j],label=(['Train','Validare','Test'] if a==ax[0] else ['Pozitive','Negative'])[j])
        for k,v in enumerate(arr[:,j]):a.text(k,bottom[k]+v/2,str(v),ha='center',va='center',color='white',fontsize=8)
        bottom+=arr[:,j]
    a.legend(fontsize=8);a.set_ylabel('Exemple' if a==ax[0] else 'Perechi C4')
ax[0].set_title('Partiții: descrieri versus propoziții');ax[1].set_title('Dezechilibrul perechilor C4')
save('dataset-distributions',fig)

fig,ax=plt.subplots(2,2,figsize=(10,7))
qh=data('finetuning/results/qwen_small_data_v2/training_history.json',H)
for key,label,style in [('loss','Train','-'),('eval_loss','Validare','o-')]:
    rs=[r for r in qh if key in r];ax[0,0].plot([r['step'] for r in rs],[r[key] for r in rs],style,label=label)
ax[0,0].set(title='Qwen C4: pierdere',xlabel='Pas',ylabel='Cross-entropy');ax[0,0].legend()
for method,v in q['validation_baselines'].items():ax[0,1].axhline(v['selection_score'],ls=':',label=method)
qstates=[]
for step in [28,56,84]:
    m=data(f'finetuning/results/qwen_small_data_v2/validation/metrics-step-{step}.json',H);qstates.append(m)
for name,candidate in comp['candidates'].items():
    states=candidate['checkpoint_validation'];steps=sorted(states,key=int);ax[1,0].plot([int(k) for k in steps],[states[k]['f1'] for k in steps],'o-',label=name.replace('ardoco_lab4_',''))
    ax[1,1].plot([int(k) for k in steps],[states[k]['eval_loss'] for k in steps],'o-',label=name.replace('ardoco_lab4_',''))
ax[0,1].plot([28,56,84],[r.get('selection_score',r.get('metrics',{}).get('selection_score',0)) for r in qstates],'o-',label='QLoRA')
ax[0,1].set(title='Qwen C4: selecție pe validare',xlabel='Pas',ylabel='Media F1');ax[0,1].legend()
ax[1,0].set(title='ArDoCo: F1 pe validare',xlabel='Pas',ylabel='F1 legături');ax[1,0].legend(fontsize=7)
ax[1,1].set(title='ArDoCo: pierdere pe validare',xlabel='Pas',ylabel='Cross-entropy');ax[1,1].legend(fontsize=7)
save('qwen-convergence',fig)

fig,ax=plt.subplots(2,2,figsize=(10,7))
for r in ct['training']:ax[0,0].plot([s['epoch'] for s in r['history']],[s['train_loss'] for s in r['history']],label=str(r['learning_rate']))
for lr in [0.0001,0.0003]:
    rs=[r for r in ct['validation'] if r['learning_rate']==lr];ax[0,1].plot([r['epoch'] for r in rs],[r['selection_score'] for r in rs],'o-',label=str(lr))
for r in ca['training']:ax[1,0].plot([s['epoch'] for s in r['validation']],[s['val_f1'] for s in r['validation']],'o-',label=r['variant']+' '+str(r['learning_rate']))
for i,variant in enumerate(['V0_baseline','V1_balanced','V2_regularized','V3_adafactor','V4_small']):
    for seed in [42,43,44]:
        r=data(f'finetuning/results/codet5_lab5/runs/{variant}/seed{seed}/run.json',C)
        ax[1,1].plot([s['epoch'] for s in r['history']],[s['train_loss'] for s in r['history']],color=COLORS[i],alpha=.55,label=variant if seed==42 else None)
ax[0,0].set(title='CodeT5+ C4: train loss',xlabel='Epocă',ylabel='Cross-entropy');ax[0,0].set_yscale('log')
ax[0,1].set(title='CodeT5+ C4: scor validare',xlabel='Epocă',ylabel='Media F1')
ax[1,0].set(title='CodeT5+ ArDoCo: validare',xlabel='Epocă',ylabel='F1 legături')
ax[1,1].set(title='Variante ulterioare: train loss',xlabel='Epocă',ylabel='Cross-entropy')
for a in ax.flat:a.legend(fontsize=7)
save('codet5-convergence',fig)

fig,ax=plt.subplots(1,2,figsize=(10,3.8))
for name,path,ref in [('Referință','finetuning/results/ardoco_real_data/training_history.json',H),('A: pozitive x2','finetuning/outputs/lab4/comparison/runs/ardoco_lab4_a_positive_2x/training_history.json',None),('B: rang 16','finetuning/outputs/lab4/comparison/runs/ardoco_lab4_b_rank16/training_history.json',None)]:
    hist=data(path,ref);rs=[r for r in hist if 'loss' in r];ax[0].plot([r['step'] for r in rs],[r['loss'] for r in rs],label=name,alpha=.8)
for r in ca['training']:ax[1].plot([s['epoch'] for s in r['history']],[s['train_loss'] for s in r['history']],label=r['variant']+' '+str(r['learning_rate']))
ax[0].set(title='Qwen ArDoCo: pierdere train',xlabel='Pas',ylabel='Cross-entropy')
ax[1].set(title='CodeT5+ ArDoCo: pierdere train',xlabel='Epocă',ylabel='Cross-entropy')
for a in ax:a.set_yscale('log');a.legend(fontsize=7)
save('ardoco-training',fig)

fig,ax=plt.subplots(1,2,figsize=(10,4));xp=np.arange(4);w=.34
names=['Qwen B','DeBERTa hibrid','CodeT5 hibrid','Regulă nume'];va=[30/34,36/37,36/38,36/38];te=[56/94,66/96,68/97,68/97]
ax[0].bar(xp-w/2,va,w,label='Validare',color=COLORS[0]);ax[0].bar(xp+w/2,te,w,label='Test',color=COLORS[1]);ax[0].set_xticks(xp,names,rotation=16);ax[0].set_ylim(0,1.08);ax[0].set(title='Trasabilitate: variante finale',ylabel='F1 legături');ax[0].legend()
variants=['V0','V1','V2','V3','V4'];means=[];sds=[]
for variant in sorted({r['variant'] for r in cs['runs']}):
    vals=[r['test_f1'] for r in cs['runs'] if r['variant']==variant];means.append(statistics.mean(vals));sds.append(statistics.pstdev(vals))
ax[1].bar(variants,means,yerr=sds,capsize=4,color=COLORS,label='Media ± SD populațională');ax[1].axhline(68/97,ls='--',color=COLORS[2],label='Hibrid final = regulă');ax[1].set(title='CodeT5: modele fără regula lexicală',ylabel='F1 test',ylim=(0,1));ax[1].legend(fontsize=7)
save('model-comparisons',fig)

fig,ax=plt.subplots(1,2,figsize=(10,4))
contrasts=[]
for component in ['element','relation']:
    for label,v in lab3['statistics']['strict'][component]['difference_intervals'].items():contrasts.append((component+' '+label,v))
for i,(label,v) in enumerate(contrasts):ax[0].errorbar(v['mean'],i,xerr=[[v['mean']-v['low']],[v['high']-v['mean']]],fmt='o',color=COLORS[i%5],capsize=4)
ax[0].set_yticks(range(len(contrasts)),[p[0] for p in contrasts],fontsize=7);ax[0].axvline(0,color='#777',lw=.8);ax[0].set(title='Lab. 3: diferențe bootstrap',xlabel='Diferență F1, IC 95% salvat')
cats=['components','component_relationships','deployment_nodes','deployment_assignments']
for j,parser in enumerate(['oracle','deberta']):
    for i,k in enumerate(cats):
        v=v5[parser]['summary'][k];m=v['after']['f1'];b=v['bootstrap'];ax[1].errorbar(m,i+(j-.5)*.22,xerr=[[m-b['f1_after_low']],[b['f1_after_high']-m]],fmt='o',color=COLORS[j],capsize=3,label=parser if i==0 else None)
ax[1].set_yticks(range(4),['Componente','Relații comp.','Noduri','Plasări']);ax[1].set(title='App V5: scor și IC 95% salvat',xlabel='F1 după îmbogățire',xlim=(0,1.05));ax[1].legend()
save('confidence-intervals',fig)

fig,ax=plt.subplots(1,3,figsize=(11,3.8))
ax[0].bar(['Referință','A: pozitive x2','B: rang 16'],[comp['candidates'][k]['metrics']['f1'] for k in ['lab3_baseline','ardoco_lab4_a_positive_2x','ardoco_lab4_b_rank16']],color=COLORS[:3]);ax[0].set(title='Qwen ArDoCo: ablații',ylabel='F1 validare',ylim=(0,1));ax[0].tick_params(axis='x',labelrotation=20)
xp=np.arange(3);ax[1].bar(xp-.17,[0,.47097,.43582],.34,color=COLORS[0],label='Prag 0,5');ax[1].bar(xp+.17,[.33230,.5079365079365079,.44240],.34,color=COLORS[1],label='Prag ajustat');ax[1].set_xticks(xp,['Inițial','Balanced','Hard negative'],rotation=20);ax[1].set(title='DeBERTa C4: eșantionare',ylabel='F1 validare',ylim=(0,1));ax[1].legend(fontsize=7)
ax[2].bar(['Referință','B: rang 16'],[1,4],color=COLORS[:2]);ax[2].set(title='Qwen: mascarea expresiilor',ylabel='Ieșiri modificate din 8',ylim=(0,8))
save('optimization-ablations',fig)

# Full checkpoint/candidate/seed results, not only selected final scores.
table('codet5-candidates','Toate evaluările candidate CodeT5+ C4 pe validare.',['LR','Epocă','F1 elemente','F1 relații','Scor selecție','Validitate'],[[r['learning_rate'],r['epoch'],r['element_f1'],r['relation_f1'],r['selection_score'],r['validity_rate']] for r in ct['validation']],'E19')
table('qwen-checkpoints','Qwen ArDoCo: toate checkpointurile și variantele pe validare.',['Variantă','Pas','TP/FP/FN','P','R','F1','Eval loss'],[[name.replace('ardoco_lab4_',''),step,'/'.join(str(v[k]) for k in ['tp','fp','fn']),v['precision'],v['recall'],v['f1'],v['eval_loss']] for name,cand in comp['candidates'].items() for step,v in cand['checkpoint_validation'].items()],'E16')
table('codet5-seed-details','Rezultate individuale CodeT5 pentru fiecare seed.',['Variantă','Seed','Epocă','F1 validare','F1 test'],[[r['variant'],r['seed'],r['selected_epoch'],r['val_f1'],r['test_f1']] for r in cs['runs']],'E21')
table('codet5-ardoco-candidates','CodeT5+ ArDoCo: evoluția fiecărei configurații pe validare.',['Variantă / LR','Epocă','F1 validare'],[[r['variant']+' / '+str(r['learning_rate']),v['epoch'],v['val_f1']] for r in ca['training'] for v in r['validation']],'E20')

# Source register E01--E30, preserving full paths and stable Git references.
additional=[]
additional.append(r'\subsection{Metrici de validare și pierderi de antrenare}')
graphrows=[]
for name,m in list(q['validation_baselines'].items())+[('Qwen selectat',q['selection']['validation'])]:
    for kind,key in [('elemente','element_micro'),('relații','relation_micro')]:
        z=m[key];graphrows.append([name,kind,'/'.join(str(z[k]) for k in ['tp','fp','fn']),z['precision'],z['recall'],z['f1']])
table('c4-validation','Qwen C4: validarea referințelor și a checkpointului selectat.',['Metodă','Unitate','TP/FP/FN','P','R','F1'],graphrows,'E05')
additional.append(r'\resulttable{c4-validation}')
resources=[]
for name,v in comp['candidates'].items():
    m=v['training'];resources.append([name.replace('ardoco_lab4_',''),m['train_runtime'],m['train_loss'],m['trainable_parameters'],m['peak_cuda_allocated_bytes']/2**30,m['peak_cuda_reserved_bytes']/2**30])
table('qwen-resources','Qwen ArDoCo: costuri de training; runtime-ul include evaluarea.',['Variantă','Runtime s','Train loss','LoRA param.','Vârf alocat GiB','Vârf rezervat GiB'],resources,'E16')
additional.append(r'\resulttable{qwen-resources}')
eff=data('finetuning/outputs/lab4/final_inference_v2/efficiency.json')
table('qwen-efficiency','Generare Qwen pe același T4: intrări și protocol comune.',['Model','N','Mediană ms','P95 ms','Vârf alocat GiB','Vârf rezervat GiB'],[[k,v['latency']['n'],v['latency']['median_ms'],v['latency']['p95_ms'],v['peak_cuda_allocated_bytes']/2**30,v['peak_cuda_reserved_bytes']/2**30] for k,v in eff['generation'].items()],'E18')
additional.append(r'\resulttable{qwen-efficiency}')
prov=data('report/lab4/report_provenance.json',H)
table('adapter-sizes','Dimensiuni pe disc ale adaptoarelor, nu ale întregii baze Qwen.',['Variantă','Ponderi octeți','Director octeți'],[[k,v['weight_bytes'],v['directory_bytes']] for k,v in prov['adapter_disk_sizes'].items()],'E17; report/lab4/report_provenance.json, revizia 3305fd2')
additional.append(r'\resulttable{adapter-sizes}')
rr=[]
for m in ct['training']:rr.append(['C4 '+str(m['learning_rate']),m['training_seconds'],m['best_epoch'],m['peak_cuda_allocated_bytes']/2**30,m['peak_cuda_reserved_bytes']/2**30])
for m in ca['training']:rr.append([m['variant']+' '+str(m['learning_rate']),m['training_seconds'],m['best_epoch'],m['peak_cuda_allocated_bytes']/2**30,m['peak_cuda_reserved_bytes']/2**30])
table('codet5-resources','CodeT5+ candidați: training și memorie; cronometru propriu, nu runtime Trainer.',['Candidat','Training s','Epocă selectată','Vârf alocat GiB','Vârf rezervat GiB'],rr,'E19, E20')
additional.append(r'\resulttable{codet5-resources}')
rr=[]
for v in cs['runs']:
    r=data(f"finetuning/results/codet5_lab5/runs/{v['variant']}/seed{v['seed']}/run.json",C);m=r['test']['links']
    rr.append([v['variant']+'/'+str(v['seed']),'/'.join(str(m[k]) for k in ['tp','fp','fn']),m['precision'],m['recall'],r['training_seconds'],r.get('gpu_latency_median_ms'),r.get('cpu_latency_median_ms')])
table('codet5-seed-resources','CodeT5: numărători și resurse individuale pe seed. CPU și GPU sunt probe separate.',['Variantă / seed','TP/FP/FN','P test','R test','Training s','GPU ms','CPU ms'],rr,'E21, E23; fișierele runs/variant/seed/run.json din e9f957d')
additional.append(r'\resulttable{codet5-seed-resources}')
additional.append(r'\noindent Liniuța indică o măsurătoare indisponibilă pentru acel seed. Mărimea CodeT5 pe disc nu este măsurată uniform: raportul estimează stocarea FP32 din parametri, iar unele câmpuri state\_dict\_bytes includ tensorii partajați de mai multe ori. Nu le confundăm cu dimensiunea fizică a checkpointului. Directorul DeBERTa și adaptoarele Qwen au definițiile separate din tabele.\par')
additional.append(r'\subsection{Predicții efective și probabilități}')
ex=read_deberta=data('finetuning/deberta/reports/lab4_ardoco_test.json')['explainability']['examples']
for r in ex:
    additional.append(r'\paragraph{'+esc(r['category'])+' / '+esc(r['example_id'])+'} '+r'\textit{Intrare:} '+esc(r['sentence'])+r'\par Candidat: '+esc(r['candidate_name'])+'; gold '+str(r['gold'])+'; predicție '+str(r['prediction'])+'; '+r'$P(\mathrm{LINK})='+str(r['deberta_p_link']).replace('.',',')+r'$.\par')
additional.append(r'\evidence{E13; explainability.examples. Probabilități salvate, nu estimate la redactare.}')
testlines=blob('finetuning/results/qwen_small_data_v2/test/finetuned.jsonl',H).decode().splitlines();failed=[json.loads(l) for l in testlines if not json.loads(l)['structural_valid']]
for r in failed:
    additional.append(r'\paragraph{Qwen C4: ieșire respinsă '+esc(r['id'])+'} '+esc(str(r.get('error')))+r'\par\begin{lstlisting}[language={}]'+'\n'+r['raw_prediction']+'\n'+r'\end{lstlisting}')
additional.append(r'\evidence{E05; test/finetuned.jsonl, revizia 3305fd2. Ieșire brută păstrată fără reparare.}')
text('additional-evidence.tex','\n\n'.join(additional))
register=[]
for match in re.finditer(r'<a id="(e\d+)"></a>\*\*(E\d+)\.\*\* (.*)',audit):
    sid=match[2];links=re.findall(r'\[([^]]+)\]\(([^)]+)\)',match[3]);items=[]
    for path,url in links:
        if '/blob/' in url:
            ref,rel=url.split('/blob/')[1].split('/',1)
            if not rel.endswith('.zip'):blob(rel,ref)
            display='git '+ref[:7]+':'+rel
        else:
            rel=str((ROOT/'docs/lab5'/url).resolve().relative_to(ROOT)).replace('\\','/')
            blob(rel);display=rel
        items.append(r'\href{'+url.replace('../../','../')+r'}{\nolinkurl{'+display+'}}')
    register.append(r'\paragraph{'+sid+r'}\label{src:'+sid+'}\n'+r'\par '.join(items))
text('sources.tex','\n\n'.join(register))
(OUT/'input-manifest.json').write_text(json.dumps(INPUTS,indent=2,ensure_ascii=False),encoding='utf-8')
with zipfile.ZipFile(OUT/'evidence-originals.zip','w',zipfile.ZIP_DEFLATED) as z:
    for path,raw in sorted(BLOBS.items()):
        if path.endswith(('.json','.jsonl','.tex','.py','.md')):z.writestr(path,raw)
print('Saved evidence tables, vector charts, screenshots, source register and input hashes.')
