# DeBERTa-v3-small — MIRPR Diagram-as-Code AI Assistant

## Descriere

Acest modul implementeaza fine-tuning pentru modelul
microsoft/deberta-v3-small in cadrul proiectului MIRPR.

Au fost investigate trei sarcini:
1. Recunoasterea entitatilor C4.
2. Clasificarea relatiilor directionate C4.
3. Trasabilitatea dintre documentatia software si componente (ArDoCo).

## Tehnologii

- Python
- PyTorch
- Hugging Face Transformers
- DeBERTa-v3-small
- Scikit-learn
- Seqeval
- Google Colab — NVIDIA Tesla T4

## Partea 2 — Date sintetice C4

Dataset: 150 descrieri de arhitectura software.

Impartire:
- Train: 110 descrieri
- Validation: 20 descrieri
- Test: 20 descrieri

### Recunoasterea entitatilor

Model: DeBERTa cu token classification si etichete BIO.

Rezultate pe TEST:
- Precision: 0.97516
- Recall: 0.98125
- F1-score: 0.97819

Evaluare pe 20 de descrieri, cu 160 de mentiuni etichetate.

### Clasificarea relatiilor C4

Model: DeBERTa cu clasificator binar.

Au fost comparate:
- Antrenarea initiala, pe toate perechile.
- Balanced sampling.
- Hard-negative sampling structural.

Configuratia selectata:
- Balanced sampling: 403 pozitive + 403 negative.
- Prag ales pe validation: 0.8282180428504944.

Rezultate pe TEST:
- Precision: 0.4043
- Recall: 0.5278
- F1-score: 0.4578
- ROC-AUC: 0.8619
- TP: 38
- FP: 56
- FN: 34
- TN: 366

Evaluarea relatiilor foloseste elemente candidate corecte
(gold candidates), nu un pipeline C4 end-to-end.

## Partea 3 — ArDoCo, date reale

Sarcina: clasificarea legaturilor dintre propozitii
din documentatia software si componentele candidate.

Model: DeBERTa cu clasificator binar.
Antrenare: 4 epoci, batch size 8.
Ponderea clasei pozitive: 12.

Date:
- Train: 2057 perechi
- Validation: 78 perechi
- Test: 1044 perechi din 87 de propozitii

Checkpoint selectat: epoca 4.
Prag ales pe validation: 0.9615342020988464.

Rezultate pe TEST:
- Precision: 0.87500
- Recall: 0.56452
- F1-score: 0.68627
- Accuracy: 0.96935
- Average Precision: 0.76806
- ROC-AUC: 0.93985
- TP: 35
- FP: 5
- FN: 27
- TN: 977

Testul ArDoCo provine din proiectul BigBlueButton,
fara suprapunere de proiecte cu train sau validation.

## Fisiere principale

- prepare_data.py — pregatirea si validarea datelor
- train_small_entities.py — antrenare entitati C4
- train_small_relations.py — antrenare relatii C4
- train_ardoco.py — antrenare ArDoCo
- config/ — praguri si configuratii selectate
- reports/ — rezultatele finale pe test

## Rulare

Verificarea datelor pentru entitati:
python finetuning/deberta/train_small_entities.py

Verificarea datelor pentru relatii:
python finetuning/deberta/train_small_relations.py

Verificarea datelor ArDoCo:
python finetuning/deberta/train_ardoco.py

Antrenarea se activeaza cu argumentul --train.
Scripturile necesita datele pregatite local si bibliotecile instalate.

## Limitari

- Datasetul C4 sintetic nu are inca verificarea umana independenta completa.
- Clasificarea relatiilor C4 are performanta mai scazuta decat recunoasterea entitatilor.
- Setul ArDoCo validation este mic; scorul pe test este mai redus.
- Rezultatele celor trei sarcini nu sunt direct comparabile.
- Nu a fost evaluata o solutie C4 end-to-end.

## Reproductibilitate

Modelul si hiperparametrii au fost selectati pe validation.
Setul de test a fost folosit pentru evaluarea finala, fara
modificarea ulterioara a pragurilor.

Datele de intrare, datele pregatite, mediul virtual si
checkpointurile antrenate sunt pastrate local si ignorate de Git.

Rapoartele JSON includ valorile metricilor si hash-uri SHA-256.
