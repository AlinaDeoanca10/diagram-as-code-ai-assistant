# LAB 3 — Protocol experimental pentru extragerea arhitecturii C4

**Status:** Protocol experimental propus și documentat înainte de evaluarea algoritmului inteligent. **Nu există încă măsurători sau rezultate experimentale AI.**

Cele 24 de adnotări au fost revizuite manual de Membrul 1, conform `data/lab3/annotation_review_checklist.md`, la data de 2026-10-31.

Aceasta reprezintă o verificare internă realizată de un membru al echipei, nu o verificare independentă de doi evaluatori. Setul de date trebuie înghețat și identificat printr-un commit sau hash înainte de evaluarea finală.

---

## 1. Întrebare de cercetare și formalizare

Pentru un text natural de arhitectură software `T`, se estimează un model arhitectural `M = (E, R, H)`, unde:

- `E`: mulțimea elementelor arhitecturale tipizate (`person`, `software_system`, `external_system`, `container`, `component`), cu nume și atribute.
- `R ⊆ E × E`: mulțimea relațiilor **orientate** dintre elemente, cu descriere și tehnologie opțională.
- `H ⊆ E × E`: asocierea `child → parent`, derivată din `parent_id` (containerul aparține sistemului, iar componenta aparține containerului).

Obiectivul este extragerea corectă a informațiilor arhitecturale din limbaj natural, cu păstrarea fidelității față de textul original și fără introducerea unor elemente sau relații nejustificate.

`ArchitectureModel`, definit în Lab 2, reprezintă contractul comun pentru modelele prezise și modelele de referință (*gold models*).

### Întrebarea principală de cercetare

În ce măsură un algoritm de extragere arhitecturală bazat pe un model lingvistic preantrenat (LLM) identifică mai corect elementele, relațiile și ierarhiile C4 decât un parser determinist bazat pe reguli?

---

## 2. Metode comparate

Vor fi comparate două abordări.

### A — Baseline ne-AI

`RuleBasedArchitectureParser` existent în Lab 2.

Acesta utilizează reguli deterministe și recunoaște un vocabular limitat de tehnologii, actori și relații arhitecturale.

Parserul existent va fi folosit ca metodă de referință (*baseline*), fără optimizarea regulilor pe setul de test.

### B — Algoritm LLM preantrenat

Un algoritm de extragere arhitecturală bazat pe un model lingvistic preantrenat, care va fi implementat de Membrul 2.

Vor fi documentate înainte de evaluare:

- Modelul LLM și versiunea utilizată.
- Configurația modelului (temperatură, număr maxim de tokeni și seed, dacă este disponibil).
- Promptul utilizat.
- Numărul de exemple few-shot.
- API-ul sau infrastructura de inferență.
- Regulile de validare și eventualele încercări de reparare a răspunsurilor JSON.
- Timeout-urile și politica de retry.

Nu se presupune antrenarea unui model LLM de la zero.

### Condiții comune de evaluare

Ambele metode vor primi aceeași descriere `T` și vor utiliza aceeași schemă Pydantic și același validator arhitectural.

Comparația principală se va realiza pe cele 18 exemple *held-out test*, după stabilirea și înghețarea configurației algoritmului.

Cele șase exemple `dev` pot fi utilizate pentru proiectarea prompturilor, debugging și exemple few-shot.

---

## 3. Date, proveniență și separare

Datasetul este disponibil în:

`data/lab3/examples.jsonl`

Acesta conține 24 de descrieri sintetice distincte, redactate în limba engleză.

### Împărțirea datasetului

| Split | Număr de exemple | Utilizare |
|---|---:|---|
| Development (`dev`) | 6 | Dezvoltarea și ajustarea algoritmului |
| Held-out test (`test`) | 18 | Evaluarea finală |
| Total | 24 | Dataset complet |

Exemplele provin din domenii diferite, inclusiv:

- Rezervări hoteliere.
- Comerț electronic.
- Educație online.
- Sisteme medicale.
- Servicii financiare.
- Livrări.
- IoT.
- Evenimente.
- Logistică.
- Aplicații sociale.

Fiecare exemplu conține metadate privind dificultatea: `easy`, `medium` sau `hard`.

Nu presupunem că acest dataset este reprezentativ pentru toate arhitecturile software reale.

### Proveniența și verificarea adnotărilor

Modelele de referință au fost propuse automat/asistat și revizuite ulterior manual de Membrul 1, conform regulilor din `annotation_guidelines.md`.

Revizuirea fiecărui exemplu este documentată în `data/lab3/annotation_review_checklist.md`, cu data de 2026-10-31.

Aceasta reprezintă o verificare internă a echipei, nu o adnotare independentă realizată de doi evaluatori.

Înainte de evaluarea experimentală finală, se va consemna commit-ul Git sau hash-ul SHA-256 al datasetului înghețat.

Persoana care optimizează promptul **nu trebuie să consulte descrierile, modelele și erorile din setul de test** înainte de finalizarea configurației experimentale.

Un evaluator desemnat poate accesa modelele gold din test exclusiv pentru realizarea evaluării finale.

---

## 4. Procedură deterministă de matching (fără dependență de ID)

Modelele generate de algoritm pot avea identificatori diferiți de modelele gold.

Prin urmare, evaluarea nu presupune că ID-urile elementelor prezise sunt identice cu cele de referință.

### 4.1. Normalizarea numelor

Pentru fiecare nume de element se aplică următorii pași:

1. Normalizare Unicode NFKC.
2. Transformare prin Unicode `casefold`.
3. Înlocuirea secvențelor consecutive de spații cu un singur spațiu.
4. Eliminarea spațiilor de la începutul și sfârșitul textului.

Nu eliminăm automat tokeni cu semnificație arhitecturală, precum `API`, `database` sau `service`.

Nu traducem și nu aplicăm stemming arbitrar.

Punctuația care face parte din nume tehnologice, precum `.NET` sau `Node.js`, este păstrată.

Înainte de evaluare poate fi definit un dicționar global, versionat, de sinonime și alias-uri neambigue.

Exemplu: `postgres` și `postgresql` pot fi considerate echivalente dacă desemnează aceeași tehnologie.

Nu se introduc alias-uri noi după vizualizarea rezultatelor de test.

Numele generice, precum `API` sau `Web App`, nu sunt considerate automat echivalente cu orice serviciu arhitectural.

### 4.2. Potrivirea elementelor

O pereche `(gold, predicted)` este considerată candidată numai dacă:

- Tipurile elementelor sunt identice.
- Numele normalizate sunt identice sau aparțin aceleiași clase de alias-uri preînregistrate.

Se construiește un graf bipartit de candidați și se determină o potrivire unu-la-unu, de cardinalitate maximă.

Pentru determinism:

1. Se prioritizează egalitatea exactă a numelor normalizate.
2. Apoi se acceptă egalitatea prin alias-uri.
3. În caz de egalitate, se aplică ordonarea lexicografică a perechilor `(nume_gold, nume_pred)`.

Algoritmul de matching implementat ulterior trebuie să respecte o regulă stabilă de departajare.

Nu presupunem identitatea ID-urilor generate.

Dacă există mai multe elemente cu același nume și tip, dezambiguizarea se realizează folosind contextul părintelui, când acesta este cunoscut.

Cazurile rămase ambigue sunt documentate și nu sunt rezolvate prin introducerea unor sinonime arbitrare.

Definim:

- `TP_E`: numărul elementelor prezise potrivite corect.
- `FP_E`: numărul elementelor prezise fără corespondent gold.
- `FN_E`: numărul elementelor gold neidentificate.

### 4.3. Potrivirea relațiilor orientate

Fiecare capăt al unei relații prezise este asociat cu elementul gold corespunzător folosind matching-ul definit anterior.

O relație este considerată corectă dacă:

1. Ambele elemente sunt potrivite.
2. Direcția relației este identică cu cea din modelul gold.
3. Perechea orientată `(source_gold, destination_gold)` există în modelul de referință.

Comparația principală utilizează perechi orientate distincte.

Câmpurile text libere `description` și `technology` nu influențează direct numărul de relații corecte, dar pot fi evaluate separat.

Relațiile multiple dintre aceleași două elemente, cu aceeași direcție, sunt reduse la o singură pereche pentru a evita dublarea rezultatelor.

- Relațiile prezise fără corespondent sunt `FP`.
- Relațiile gold neidentificate sunt `FN`.
- Relațiile potrivite corect sunt `TP`.

Evaluarea secundară a descrierii și tehnologiei relațiilor poate fi adăugată ulterior, dar nu va modifica definiția metricii principale după începerea evaluării pe test.

### 4.4. Ierarhie și potrivire exactă

Pentru fiecare element gold cu `parent_id` nenul, verificăm dacă:

1. Elementul gold a fost potrivit cu un element prezis.
2. Părintele gold a fost potrivit.
3. Părintele elementului prezis corespunde părintelui gold.

Numărătorul este numărul asocierilor părinte corecte.

Numitorul este numărul total al asocierilor părinte nenule din modelul gold.

Elementele lipsă și asocierile părinte incorecte sunt considerate erori.

Dacă modelul gold nu conține nicio asociere părinte, rezultatul metricii este `N/A`, nu 100%.

### Exact-model match

`Exact-model match = 1` dacă există o potrivire bijectivă pentru:

- Toate elementele, cu tipuri corecte.
- Toate relațiile orientate distincte.
- Toate legăturile ierarhice.

În caz contrar, `Exact-model match = 0`.

Pentru această metrică, numele trebuie să corespundă după normalizare sau aplicarea alias-urilor predefinite.

Nu influențează decizia:

- ID-urile generate.
- Ordinea elementelor în liste.
- Ordinea relațiilor.
- Câmpurile text libere.
- Tehnologiile opționale.

Tehnologiile pot fi analizate separat printr-o metrică secundară.

---

## 5. Metrici și reguli de margine

### 5.1. Element Precision, Recall și F1

Pentru elemente folosim:

`Precision = TP / (TP + FP)`

`Recall = TP / (TP + FN)`

`F1 = 2 × Precision × Recall / (Precision + Recall)`

Aceleași formule se folosesc separat pentru relațiile orientate.

### 5.2. Agregarea rezultatelor

Se vor raporta:

- **Micro-average:** calculat din sumele TP, FP și FN pentru toate cele 18 exemple test.
- **Macro-average:** media metricilor calculate individual pentru fiecare exemplu, utilizată exploratoriu.

Convenții pentru mulțimi goale:

- Dacă gold și predicția sunt ambele goale, `P = R = F1 = 1` pentru acel exemplu.
- Dacă numai una este goală, `P = R = F1 = 0`.
- Valorile brute TP, FP și FN vor fi păstrate.

Pentru agregarea micro, dacă numitorul este zero, rezultatul se raportează `N/A`.

Nu se inventează valori pentru cazuri nedefinite.

### 5.3. Hierarchical Parent Accuracy

Reprezintă proporția asocierilor `parent_id` gold identificate corect, conform secțiunii 4.4.

### 5.4. Architecture Model Validation Success Rate

Reprezintă proporția predicțiilor care:

1. Pot fi interpretate drept JSON valid.
2. Trec `ArchitectureModel.model_validate`.
3. Trec `ArchitectureModelValidator.validate_or_raise`.

Numitorul este numărul total de exemple test: 18.

Validitatea structurală nu trebuie confundată cu fidelitatea semantică față de descriere.

### 5.5. Exact-Model Match Rate

Reprezintă media indicatorului `Exact-model match` calculat pentru cele 18 exemple test.

### 5.6. Per-Example Inference Latency

Timpul de inferență se măsoară utilizând `time.perf_counter()`.

Măsurarea începe la invocarea parserului sau a modelului LLM și se termină la obținerea modelului arhitectural.

Include:

- Procesarea cererii.
- Transferul de rețea, când este cazul.
- Generarea răspunsului.
- Parsarea rezultatului.

Exclude:

- Generarea Structurizr DSL.
- Afișarea în interfața React.

Se vor raporta:

- Timpul fiecărui exemplu, în milisecunde.
- Mediana.
- Percentila 95 (p95).
- Intervalul minim–maxim.

Dacă sunt necesare încercări repetate (*retries*), durata acestora este inclusă în latența totală și numărul încercărilor este înregistrat separat.

Se documentează hardware-ul, versiunile software, condițiile de rețea și configurația LLM.

Nu presupunem că latența reprezintă o comparație independentă de diferențele hardware sau de infrastructură.

### 5.7. Predicții invalide și predicții goale

Pentru predicțiile invalide:

- Se stochează mesajul de eroare.
- Validation success = 0.
- Exact-model match = 0.
- Precision, Recall și F1 = 0.
- Parent accuracy = 0, dacă gold conține asocieri părinte.
- Exemplul rămâne inclus în evaluare.

Predicțiile invalide nu sunt eliminate din numitor.

Pentru predicțiile valide, dar goale, în cazul unui gold nevid:

- `TP = 0`.
- `FP = 0`.
- `FN` este egal cu numărul elementelor sau relațiilor gold corespunzătoare.

Cazurile în care gold este gol se tratează conform convențiilor din secțiunea 5.2.

Nu presupunem că toate modelele gold sunt complete în raport cu arhitectura reală, ci doar că reflectă informațiile disponibile în descriere.

---

## 6. Planul de experiment și reproductibilitate

1. Confirmarea revizuirii manuale documentate pentru cele 24 de exemple, cu posibilitatea unei a doua revizuiri independente. Se înregistrează commit-ul sau hash-ul SHA-256 al datasetului înghețat.

2. Validarea datasetului prin `python scripts/validate_lab3_dataset.py` și executarea testelor pytest. Datasetul invalid conduce la oprirea experimentului. Testarea datasetului rămâne independentă de frontend.

3. Fixarea configurațiilor baseline și LLM înainte de evaluarea finală: model, versiune, prompt ID, temperatură, seed dacă este disponibil, număr maxim de tokeni, timeout, retries, data rulării și cost. Nu se ajustează prompturile folosind setul test.

4. Utilizarea setului `dev` pentru debugging și ajustări. După fixarea configurației, se realizează o singură evaluare finală prestabilită pe test. Dacă există aleatorism, numărul de replicări este stabilit înainte de test, iar rezultatele sunt raportate pentru toate replicările, fără selectarea artificială a celui mai bun rezultat.

5. Salvarea artefactelor experimentale: ID-ul exemplului, split, metodă, configurație, versiuni, predicție brută, predicție validată Pydantic, erori, avertismente, latență și valorile TP/FP/FN. Nu se publică parole sau chei API.

6. Raportarea exploratorie a rezultatelor în funcție de dificultate și tipul elementelor: persoane, sisteme, containere și componente. Se precizează numărul de cazuri din fiecare categorie.

7. Opțional, se pot realiza ablații zero-shot/few-shot sau cu/fără validarea rezultatului. Acestea trebuie proiectate utilizând setul `dev` sau raportate separat. Nu se modifică retrospectiv experimentul principal după analiza testului.

---

## 7. Amenințări la validitate

Datasetul conține doar **24 de exemple sintetice**, dintre care **18 sunt rezervate evaluării finale**.

Această dimensiune redusă implică:

- Incertitudine statistică ridicată.
- Acoperire limitată a domeniilor software.
- Generalizare limitată la sisteme reale.
- Posibilitatea ca anumite formulări să favorizeze parserul bazat pe reguli.
- Posibile erori sau ambiguități în adnotările de referință.

Deși adnotările au fost revizuite manual de un membru al echipei, nu există încă o a doua verificare independentă.

Matching-ul exact normalizat poate subestima sinonimele semantice autentice și poate supraestima alias-urile prea permisive.

Modelele LLM pot produce rezultate diferite între rulări sau între versiuni.

Latența poate fi influențată de rețea, infrastructură și încărcarea serviciului utilizat.

Rezultatele nu vor fi generalizate automat la arhitecturi industriale complexe.

De asemenea, nu se vor formula concluzii cauzale ferme pe baza unor ablații exploratorii.

### Analiză statistică propusă

Fără introducerea unor rezultate experimentale inventate, propunem:

- Intervale de încredere bootstrap pe exemple.
- Re-eșantionare pereche baseline/LLM.
- Diferențe pereche pentru F1-score.
- Mediană și interval intercuartilic (IQR).
- Numărul exemplelor câștigate, pierdute sau egale între metode.

Având doar 18 exemple test, rezultatele testelor de semnificație statistică trebuie interpretate cu prudență.

---

## 8. Responsabilități și TODO

### Membrul 1 — Dataset și fundament științific

**Responsabilități realizate:**

- Pregătirea datasetului cu 24 de exemple.
- Împărțirea în development și held-out test.
- Definirea adnotărilor arhitecturale.
- Revizuirea internă documentată a adnotărilor.
- Crearea ghidului de adnotare.
- Crearea checklistului de revizuire.
- Implementarea validatorului datasetului.
- Testarea structurii și consistenței modelelor.
- Definirea protocolului experimental.
- Pregătirea fundației raportului LaTeX.

**TODO:** Înregistrarea hash-ului datasetului înghețat înainte de evaluarea finală.

### Membrul 2 — Algoritmul inteligent

**Responsabilități viitoare:**

- Implementarea algoritmului de extragere arhitecturală bazat pe LLM.
- Alegerea modelului preantrenat.
- Configurarea promptului și parametrilor de inferență.
- Integrarea rezultatului cu `ArchitectureModel`.
- Implementarea scriptului de evaluare conform secțiunilor 4 și 5.
- Înregistrarea predicțiilor, erorilor și latențelor.
- Compararea rezultatelor cu baseline-ul determinist.

**TODO:** Alegerea modelului și stabilirea promptului final.

### Membrul 3 — Integrare și rezultate experimentale

**Responsabilități viitoare:**

- Integrarea funcționalității AI în frontend.
- Adaptarea interfeței pentru rezultatele noului extractor.
- Suport pentru executarea experimentelor.
- Interpretarea rezultatelor obținute.
- Completarea tabelelor experimentale din LaTeX.
- Documentarea ablațiilor și concluziilor.

**TODO:** Măsurători reale, analiză statistică, ablații și concluzii.

---

## 9. Stadiul actual al experimentului

| Componentă | Status |
|---|---|
| Dataset cu 24 de exemple | COMPLETED |
| Separare 6 dev / 18 test | COMPLETED |
| Validare Pydantic | PASSED |
| Validare arhitecturală | PASSED |
| Revizuire manuală internă | COMPLETED |
| A doua revizuire independentă | NOT PERFORMED |
| Înghețarea și identificarea datasetului prin hash | TODO |
| Protocol experimental | COMPLETED |
| Algoritm LLM | TODO — Member 2 |
| Implementare metrici automate | TODO — Member 2 |
| Integrare AI în frontend | TODO — Member 3 |
| Rezultate experimentale | NOT AVAILABLE |
| Analiză statistică | TODO |
| Concluzii experimentale | TODO |

**Notă:** Nu sunt raportate scoruri sau performanțe AI în acest document. Metricile reprezintă definiții metodologice, nu rezultate experimentale obținute.

Protocolul constituie baza pentru evaluarea comparativă ulterioară a parserului determinist și a algoritmului inteligent de extragere a arhitecturilor C4.
