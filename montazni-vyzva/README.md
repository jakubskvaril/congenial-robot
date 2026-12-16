# Montážní výzva ZRO

`Montážní výzva ZRO.html` je jediný samostatný soubor (HTML, CSS, JS, font Roboto a logo Roto jako base64). Funguje offline po dvojkliku v Chrome nebo Edge.

Vychází z dodané první verze. Klíče v localStorage (`rotoZro.v1.data`, `live`, `set`, `rev`, `beat`) a jejich struktura jsou beze změny, uložená data zůstávají.

Úpravy oproti první verzi:
- klávesa tlačítka se zachytává (keydown i keyup, preventDefault) vždy mimo zadávání jmen, tedy i v klidovém stavu, aby omylem neklikla na tlačítko s fokusem;
- konfety jsou pixelové čtverečky na mřížce (zlatá, Roto červená, bílá), ne deformované obdélníky;
- font je jen Roboto bez záložního Arialu;
- ukázková data jsou rozložená do dvou dnů, aby šel vyzkoušet filtr dnů.

## Obrazovka (TV)
Arkáda 80. let, střídmě: tmavé pozadí, jemné scanlines, tvrdé pixelové stíny, pixelový rámeček žebříčku a pixelová ilustrace střešního okna s roletou ZRO. Každý prvek má funkci, dekorace navíc není.

- **Rozměry:** navrženo na 16:9 (1920 × 1080, např. 40" televize). Vše se škáluje jednou jednotkou `--u = min(1,04 vw; 1,85 vh)`, takže se obrazovka přizpůsobí i notebooku (1366 × 768, 1440 × 900, 1920 × 1200 …), 4K a orientaci na výšku.
- **Tokeny:** mezery po 8 px (při 1080p), pět velikostí písma, barvy Roto červená (akce, živý stav), lomená bílá (text), šedá (vedlejší), zlatá/stříbrná/bronzová jen pro pořadí.
- **Písmo:** jen Roboto, nadpisy tučné a zúžené, časy s tabulkovými číslicemi (stálá šířka).
- **Pohyb:** jen přechody stavů, odpočet, odhalení pořadí, konfety při rekordu (za textem) a krátké bliknutí nového řádku v Top 5. Při omezení pohybu v systému se animace vypnou.
- **Dlouhá jména:** zalomí se na dva řádky, delší se zkrátí po celých slovech s trojtečkou. Nic se nepřekrývá ani neořezává (hlídá `test/layout.cjs`).
- **Během běhu:** pole „Do rekordu“ ukazuje, kolik zbývá do nejlepšího času, a lišta ubývá.

## Testy
- `node test/verify.cjs`: celé ověření v headless Chrome se dvěma okny (Playwright), `OUT=složka` pro stažené soubory.
- `python3 test/check_xlsx.py export.xlsx expected.json`: otevře export v openpyxl.
- `node test/layout.cjs`: rozložení obrazovky ve 14 rozlišeních a všech stavech (spouští ho i `verify.cjs`).
- `node test/screenshots.cjs`: screenshoty do `test/screenshots/`.
