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

## Notebook + displej v síti (Android infodisplej, televize)
Notebook spustí malý server (`server.ps1`, je ve Windows vestavěný v PowerShellu, nic se neinstaluje):
- `Spustit.bat` spustí server a otevře obsluhu na `http://localhost:8765/`; data se dál ukládají v prohlížeči notebooku;
- na displeji se otevře `http://<adresa notebooku>:8765/tv` (adresa je v okně serveru i v Obsluze → Nastavení);
- displej se ptá 5× za sekundu, změny se projeví do ~0,3 s; hodiny displeje se srovnávají s notebookem, stopky tak běží stejně;
- displej jen zobrazuje: nic neukládá, stav může měnit jen notebook; do sítě jdou jen jména a časy, kontakty ne;
- při výpadku displej ukáže „Čekám na spojení s notebookem…“ a po obnovení se připojí sám;
- `Povolit displej (jednou).bat` přidá pravidlo do Windows firewallu (port 8765), kdyby displej notebook neviděl.

## Displej přes internet (bez čehokoli na notebooku)
Pro firemní notebook, kde nejde spouštět skripty. Notebook jen otevře webovou stránku, displej otevře tutéž adresu s `/tv`.
- Displej ukáže 10znakový **kód**, ten se jednou opíše v Obsluze (Nastavení → Displej přes internet). Kód i displej si ho pamatují.
- Přes internet jde jen **zašifrovaný** balík (AES-GCM, klíč vzniká z kódu a na server se neposílá). Server neví, co přenáší; vidí jen náhodné číslo místnosti. Kontakty soutěžících notebook neopustí vůbec, na displej jdou jen jména a časy.
- Přenosník (`web/netlify/functions/relay.mjs`) je malá funkce na Netlify, balík v něm vyprší po 36 hodinách. Smazáním webu na Netlify zmizí i všechna uložená data.
- Hodiny displeje se srovnávají s přenosníkem, stopky na obou zařízeních běží stejně i při posunutých hodinách.
- Nasazení: `python3 tools/build_web.py`, pak nasadit složku `web` na Netlify (`netlify deploy --prod --dir public --functions netlify/functions`). Adresa webu je v konstantě `RELAY` v HTML.
- Test: `node test/internet.cjs` (místní napodobenina webu) nebo `BASE=https://adresa-webu node test/internet.cjs` (ostrý web).

Data pod `http://localhost:8765` jsou v prohlížeči oddělená od dat při otevření souboru dvojklikem; přenesou se zálohou JSON (Tabulka → Záloha / Obnovit). Dvojklik na HTML soubor funguje dál jako dřív (bez displeje v síti).

## Testy
- `node test/verify.cjs`: celé ověření v headless Chrome se dvěma okny (Playwright), `OUT=složka` pro stažené soubory.
- `python3 test/check_xlsx.py export.xlsx expected.json`: otevře export v openpyxl.
- `node test/layout.cjs`: rozložení obrazovky ve 14 rozlišeních a všech stavech (spouští ho i `verify.cjs`).
- `node test/internet.cjs`: notebook a displej přes přenosník na webu (spárování kódem, šifrování, soukromí, hodiny).
- `PWSH=cesta/k/pwsh node test/sit.cjs`: notebook a displej v síti přes server.ps1 (zpoždění, souhlas stopek při posunutých hodinách displeje, soukromí, výpadek).
- `node test/screenshots.cjs`: screenshoty do `test/screenshots/`.
