# Translate formation-guide entries to Hebrew (one chunk)

Translate the field-guide descriptions of Israeli geological map units from English to Hebrew, for hikers and geology students using an offline map app.

## Input / output
- Input: `build/he-in/chunk-N.json` — `{ key: { name_en, name_he, age, group, lithology, thickness_m, fossils, environment, type_locality, notes } }` (fields may be missing).
- Output: `build/he-out/chunk-N.json` — `{ key: { name_he, age, group, lithology, thickness_m, fossils, environment, type_locality, notes } }`
  - Include exactly the fields present in the input (except `name_en`). Same keys, same set of entries.
  - `name_he`: keep the input value if present. If null, give the standard Hebrew name (e.g. "תצורת גדות") — or null if you don't know it. Don't invent.
  - Valid UTF-8 JSON.

## Rules
- **Translate, don't add.** No new facts, no removed facts, no softened or sharpened uncertainty. Keep hedges ("I assume", "possibly", "~") as Hebrew equivalents ("כנראה", "ייתכן", "כ-").
- Natural, concise Hebrew as written in Israeli geology (GSI reports, university courses). Not word-for-word.
- Numbers, ranges and units: keep digits; metres → מ׳ (e.g. "60–90 מ׳"), Ma → מיליון שנה (e.g. "95–94 מיליון שנה"), km → ק״מ.
- Formation/group names: Hebrew form ("תצורת ורדים", "חבורת יהודה", "חבורת הר הצופים"). If unsure of a Hebrew spelling, write the Hebrew transliteration followed by the English in parentheses once.
- Geographic names: standard Hebrew names (מכתש רמון, ים המלח, הגליל, הנגב, ערבה, רמת הגולן, כרמל, הרי יהודה, שומרון).
- Latin taxon names (genus/species, e.g. *Exogyra*, *Nummulites*) stay in Latin letters.
- Stratigraphic ages: Hebrew terms (קנומן עליון, טורון, סנון, קמפן, מאסטריכט, פלאוקן, אאוקן, אוליגוקן, מיוקן, פליוקן, פלייסטוקן, הולוקן, יורה, טריאס, קרטיקון תחתון/עליון, קמבריון, פרה-קמבריון). Early/Middle/Late → תחתון/תיכון/עליון for epochs/stages (e.g. "Late Cenomanian" → "קנומן עליון").

## Glossary (use consistently)
limestone גיר · dolostone/dolomite דולומיט · chalk קירטון · marl חוואר · chert צור · flint צור · sandstone אבן חול · conglomerate קונגלומרט · shale/claystone פצלים / טין · clay חרסית · siltstone אבן סילט · gypsum גבס · halite/rock salt הליט / מלח סלעי · phosphorite פוספוריט · basalt בזלת · tuff טוף · scoria סקוריה · granite גרניט · gneiss גנייס · schist שסט · diorite דיוריט · porphyry פורפיר · rhyolite ריוליט · travertine/tufa טרוורטין · aragonite ארגוניט · kurkar כורכר · hamra חמרה · loess לס · alluvium סחף (אלוביום) · colluvium קולוביום · beach rock סלע חוף · oolitic אואידי · bioclastic ביוקלסטי · karstic קרסטי · dolomitized מדולמט · cross-bedded בעל שכוב צולב · bedded שכבתי · massive מסיבי · lens עדשה · nodules פקעות · ammonite אמוניט · rudist רודיסט · oyster צדפת (צדפה) · gastropod חלזון · echinoid קיפוד ים · bivalve צדפה · foraminifera פורמיניפרים · nummulites נומוליטים · coral אלמוג · reef שונית · ostracods אוסטרקודים · diatoms דיאטומים · fossil wood עץ מאובן · vertebrates בעלי חוליות · shallow carbonate platform משטח קרבונטי רדוד · lagoon לגונה · tidal flat מישור גאות · shelf מדף · basin אגן · fluvial נהרי · lacustrine אגמי · deltaic דלתאי · aeolian אאולי · evaporitic אוופוריטי · aquifer אקוויפר / אקוות · cliff-former יוצר מצוקים · slope-former יוצר מדרונות · unconformity אי-התאמה · facies פציאס · member פרט · formation תצורה · group חבורה · type locality אתר טיפוס · thickness עובי.

## Done check
From `~/projects/geoformation` run:
`python3 -I -c "import json;i=json.load(open('build/he-in/chunk-N.json'));o=json.load(open('build/he-out/chunk-N.json'));print('missing',sorted(set(i)-set(o)));print('fieldgaps',[(k,f) for k in i for f in i[k] if f!='name_en' and f not in o.get(k,{})])"`
Both lists must be empty. Reply with: entry count, any `name_he` you added, and anything you weren't sure how to translate.
