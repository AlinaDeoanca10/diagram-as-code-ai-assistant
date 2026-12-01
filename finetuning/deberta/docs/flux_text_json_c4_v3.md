# Flux text → JSON C4 — DeBERTa + reguli lexicale (V3)

**Proiect:** Diagram-as-Code AI Assistant (MIRPR)  
**Scop:** generarea unui model arhitectural C4 din descrieri în limbaj natural, independent de integrarea frontend/backend a Etapei 5.

## Arhitectura fluxului

1. O descriere textuală este tokenizată și trimisă către checkpointul DeBERTa-v3-small pentru NER (etichete BIO: `person`, `software_system`, `external_system`, `container`, `component`).
2. Sunt aplicate reguli de postprocesare pentru recuperarea unor actori expliciți, eliminarea fragmentelor redundante, tratarea unor indicii de sistem extern și stabilirea ierarhiei C4.
3. Pentru perechi ordonate de elemente candidate, checkpointul DeBERTa pentru relații (varianta *balanced*) este apelat folosind **aceeași funcție `pair_description()` ca la antrenare** și pragul selectat anterior pe validare.
4. Regulile de evidență direcțională din text pot confirma sau respinge relațiile propuse și, pentru un set limitat de verbe explicite, pot accepta o relație și fără trecerea pragului clasificatorului. **Astfel, rezultatul este al sistemului hibrid**, nu al modelului DeBERTa izolat.
5. Se construiește `ArchitectureModel`, se verifică prin `ArchitectureModelValidator` și se exportă JSON. Opțional, se produce Structurizr DSL.

Fișiere principale:
- `finetuning/deberta/c4_from_text.py` — pipeline V3;
- `finetuning/deberta/evaluate_c4_end_to_end.py` — evaluare;
- `finetuning/deberta/input/small_data_150.zip` — corpus înghețat;
- `finetuning/deberta/config/relation_threshold_balanced.json` — pragul de relații;
- `finetuning/deberta/reports/c4_end_to_end_val_v3.json` — raport validare;
- `finetuning/deberta/reports/c4_end_to_end_test_v3.json` — raport test.

## Protocol de evaluare

Dataset sintetic Small Data: 110 descrieri train, 20 validation, 20 test. V3 a fost ajustată prin analiza erorilor pe **validation**, apoi rulată pe **test** fără ajustări ulterioare. Evaluatorul primește la inferență numai câmpul `description`, cu `project_name=None`, și folosește `gold_model` exclusiv după generare pentru calculul metricilor.

Elementele se potrivesc unu-la-unu după **tip C4 identic** și **nume normalizat** (NFKC, casefold, spații). Relațiile se potrivesc după perechi orientate de elemente asociate; ID-urile locale nu sunt comparate direct. F1 este micro-agregat. `Parent recall` verifică toate relațiile părinte nenule din gold. `Exact match` impune potrivirea completă a proiectului, elementelor, relațiilor și ierarhiei.

## Rezultate pe 20 de exemple per split

| Metrică | Validation V2 | Validation V3 | Test V3 |
|---|---:|---:|---:|
| Precision elemente | 86,99% | 97,27% | 96,33% |
| Recall elemente | 100,00% | 100,00% | 99,06% |
| **F1 elemente** | **93,04%** | **98,62%** | **97,67%** |
| TP / FP / FN elemente | 107 / 16 / 0 | 107 / 3 / 0 | 105 / 4 / 1 |
| Precision relații | 40,31% | 91,30% | 97,62% |
| Recall relații | 69,33% | 56,00% | 56,94% |
| **F1 relații** | **50,98%** | **69,42%** | **71,93%** |
| TP / FP / FN relații | 52 / 77 / 23 | 42 / 4 / 33 | 41 / 1 / 31 |
| Parent recall | 58/58 | 58/58 | **53/56 (94,64%)** |
| JSON valid structural | 20/20 | 20/20 | **20/20** |
| Exact match complet | 0/20 | 4/20 | **0/20** |

**Interpretare:** V3 reduce substanțial relațiile false, însă omite multe relații adevărate. Pe test are precision ridicat (97,62%) și recall modest (56,94%) la relații. Toate ieșirile respectă schema structurală, dar **niciuna dintre cele 20 de arhitecturi testate nu corespunde integral referinței**.

## Reproducere

Din rădăcina repository-ului, în PowerShell:

```powershell
& ".\finetuning\deberta\.venv\Scripts\python.exe" `
  ".\finetuning\deberta\evaluate_c4_end_to_end.py" `
  --split val `
  --output "finetuning\deberta\reports\c4_end_to_end_val_v3.json"

& ".\finetuning\deberta\.venv\Scripts\python.exe" `
  ".\finetuning\deberta\evaluate_c4_end_to_end.py" `
  --split test `
  --output "finetuning\deberta\reports\c4_end_to_end_test_v3.json"
```

Nu rula din nou testul pentru a alege alte reguli: setul de test a fost deja consultat. Dacă versiunea algoritmului se schimbă, folosește un nou set de evaluare independent.

## Limitări

- Corpus mic și sintetic; scorurile nu certifică performanța pe descrieri arhitecturale reale.
- Reguli lexicale specializate în structuri de propoziții și verbe uzuale în engleză; pot rata parafraze, relații indirecte sau fraze complexe.
- Clasificatorul relațiilor este doar o componentă a sistemului; regulile explicite pot genera relații și în afara pragului DeBERTa.
- Descrierile relațiilor produse din verb și câmpurile `technology` nu sunt validate semantic prin F1-ul de relații.
- Validitatea JSON nu echivalează cu acuratețea arhitecturală. Rezultatul `exact match = 0/20` trebuie raportat explicit.
- Evaluarea presupune compatibilitatea checkpointurilor și a versiunii de tokenizer din timpul antrenării; avertismentele despre regex trebuie investigate separat, fără a schimba retroactiv configurația experimentului.
