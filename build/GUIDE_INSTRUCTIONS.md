# Writing the formation guide (one batch)

You are writing part of a field guide to Israel's geological map units for an offline app.
A user standing on a unit sees: GSI's map unit name, then YOUR entry (age, rock types, fossils, thickness, ...).

## Input
`build/guide-in/<BATCH>.json`:
- `units50k`: GSI 1:50,000 legend units `{code, symbol, name, name_he}`. `name_he` is GSI's Hebrew name where present (may be blank).
- `units200k`: GSI 1:200,000 legend units `{code, symbol, name, name_he}`. These are often composites ("Bina Fm.; Derorim, Shivta and Nezer fms.; ...").

## Output
Write `build/guide-out/<BATCH>.json`, valid JSON, UTF-8:

```json
{
  "formations": {
    "<key>": {
      "name_en": "Weradim Formation",
      "name_he": "תצורת ורדים",
      "rank": "group | formation | member | unit | lithology | intrusion | volcanic | anthropogenic",
      "group": "Judea Group",
      "age": "Late Cenomanian",
      "age_ma": [95, 93.9],
      "lithology": "Hard, massive, karstic dolostone; ...",
      "thickness_m": "60–100 m in the Judean Hills; thins southward",
      "fossils": "Rare; dolomitization destroyed most fossils. ...",
      "environment": "Shallow carbonate platform (tidal flat to lagoon)",
      "type_locality": "Nahal Weradim, ...",
      "notes": "Forms cliffs; the classic 'Mizi Ahmar' building stone. ...",
      "sources": ["..."],
      "confidence": "high | medium | low"
    }
  },
  "map50k": { "<code>": ["<key>", ...] },
  "map200k": { "<code>": ["<key>", ...] }
}
```

## Keys (shared across all batches — follow exactly)
- Lowercase ASCII slug of the formation/unit name, without "Fm."/"Formation"/"Group"/"Mbr."; hyphens for spaces; drop apostrophes/backticks; strip diacritics.
  Examples: `weradim`, `en-yorqeam`, `kefar-shaul`, `givat-yearim`, `mount-scopus-group`, `judea-group`, `avedat-group`, `bet-guvrin`, `nabi-said`, `ein-el-assad`, `beer-sheva`, `amudei-shelomo`.
- Groups get a `-group` suffix (`judea-group`, `kurnub-group`, `dead-sea-group`, `kurkar-group`, `yam-suf-group`, `mount-scopus-group`, `avedat-group`, `saqiye-group`, `arad-group`, `ramon-group`) so they don't collide with formations.
- Members: map a member symbol to its PARENT formation key (e.g. Bina lower Mbr. → `bina`) and describe the members inside the parent's `notes`. Only create a separate member entry when the member is a distinct, well-known unit (e.g. Sedom salt members, Menuha Fm. Kabri Marl is fine to fold into `menuha`).
- Composite units ("Mor & Nizzana fms.", "Hevyon & En Yorqeam fms.") map to a LIST of keys, one per formation. You may reference keys owned by another batch (use the same slug rules); only write entries for formations that belong to your batch.
- Landslides of a formation ("Landslide of Tamar beds") → `["landslide", "tamar"]`.
- Every `code` in your `units50k` and `units200k` must appear in `map50k`/`map200k` with ≥1 key. Units that are pure lithology/surficial (gravel, soil, sinkholes, mine tailings) still get a short entry.

## Quality rules — read carefully
- **Accuracy beats completeness.** If you don't know a field with reasonable confidence, set it to `null`. Never invent fossils, thicknesses, type localities or citations.
- Use Israeli/GSI stratigraphic nomenclature and the 2020 ICS time scale for `age_ma` ([older, younger] in Ma). Ages may be ranges; give `age_ma` only if you can bracket it.
- `thickness_m`: a range with where it applies, e.g. "~300 m in the Negev, up to 700 m in Galilee".
- `fossils`: the characteristic, field-visible fossils a hiker could find (ammonites, rudists, oysters, nummulites, gastropods, echinoids, plants, bones...), plus key microfossils only if diagnostic. Say "rare" or "unfossiliferous" when true (e.g. volcanics, dolomitized units, granites — write "None (igneous rock)").
- `notes`: 1–3 short sentences of field-useful info: how it looks/weathers, landforms, economic use (phosphate, building stone, aquifer), famous exposures.
- `sources`: only real, well-known references you are confident exist, e.g.
  - "Sneh, A., Bartov, Y., Rosensaft, M., 1998. Geological Map of Israel, 1:200,000. Geological Survey of Israel."
  - The GSI 1:50,000 sheet explanatory notes for the relevant sheet (name the sheet, no page numbers).
  - Standard reviews (e.g. Hall, J.K., Krasheninnikov, V.A., Hirsch, F., Benjamini, C., Flexer, A. (eds.), 2005. Geological Framework of the Levant, Vol. II).
  Do not fabricate article titles, years or DOIs. If unsure of a specific paper, cite the 1:200,000 map / sheet notes instead.
- `confidence`: your honest confidence in the entry as a whole.
- `name_he`: Hebrew name of the formation (e.g. "תצורת ורדים"). Use GSI's `name_he` from the input where it fits; otherwise null if unsure.
- You MAY use WebSearch/WebFetch to verify uncertain facts (thickness, age, fossils). Prefer GSI (gsi.gov.il), Israel Journal of Earth Sciences, peer-reviewed papers. Don't spend more than ~15 searches.

## Done check
Before finishing, run:
`python3 -I -c "import json,sys; d=json.load(open('build/guide-out/<BATCH>.json')); i=json.load(open('build/guide-in/<BATCH>.json')); m5=set(map(str,[u['code'] for u in i['units50k']])); m2=set(map(str,[u['code'] for u in i['units200k']])); print('missing50k',sorted(m5-set(d['map50k']))); print('missing200k',sorted(m2-set(d['map200k']))); print('entries',len(d['formations']))"`
(from `~/projects/geoformation`). Both missing lists must be empty.

Reply with: entry count, keys you referenced but did not define (owned by other batches), and any units you were unsure how to map.
