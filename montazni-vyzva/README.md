# Montážní výzva ZRO

`Montážní výzva ZRO.html` je jediný samostatný soubor (HTML, CSS, JS, font Roboto a logo Roto jako base64). Funguje offline po dvojkliku v Chrome nebo Edge.

Vychází z dodané první verze. Klíče v localStorage (`rotoZro.v1.data`, `live`, `set`, `rev`, `beat`) a jejich struktura jsou beze změny, uložená data zůstávají.

Úpravy oproti první verzi:
- klávesa tlačítka se zachytává (keydown i keyup, preventDefault) vždy mimo zadávání jmen, tedy i v klidovém stavu, aby omylem neklikla na tlačítko s fokusem;
- konfety jsou pixelové čtverečky na mřížce (zlatá, Roto červená, bílá), ne deformované obdélníky;
- font je jen Roboto bez záložního Arialu;
- ukázková data jsou rozložená do dvou dnů, aby šel vyzkoušet filtr dnů.

## Testy
- `node test/verify.cjs`: celé ověření v headless Chrome se dvěma okny (Playwright), `OUT=složka` pro stažené soubory.
- `python3 test/check_xlsx.py export.xlsx expected.json`: otevře export v openpyxl.
- `node test/screenshots.cjs`: screenshoty do `test/screenshots/`.
