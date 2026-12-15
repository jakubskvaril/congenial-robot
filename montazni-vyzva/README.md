# Montážní výzva ZRO

Hotový soubor: **`Montážní výzva ZRO.html`** (jediný soubor, funguje offline po dvojkliku v Chrome/Edge).

- Okno Obsluha: otevři soubor normálně. Okno Obrazovka: tlačítko „Otevřít obrazovku“ (nebo stejný soubor s `#obrazovka`), pak ho přetáhni na TV a dej „Celá obrazovka“.
- Tabulka: `#tabulka` (odkaz vpravo nahoře v Obsluze).

## Logo Roto
Logo nebylo dodáno, v souboru je zatím zástupný rámeček. Dva způsoby:
1. Ulož soubor loga jako `src/logo.svg` (nebo `.png/.jpg/.webp`) a spusť `node build.mjs`. Vloží se beze změny jako data URI.
2. Bez sestavování: Obsluha > Nastavení > Logo Roto, soubor se uloží v prohlížeči.

## Sestavení a testy
- `node build.mjs`: složí `src/` (šablona, CSS, JS, font Roboto jako base64 woff2) do jednoho HTML.
- `node test/verify.cjs`: kompletní ověření v headless Chrome se dvěma okny (Playwright).
- `python3 test/check_xlsx.py export.xlsx expected-times.json`: otevře exportované .xlsx v openpyxl.
- `node test/screenshots.cjs`: screenshoty do `test/screenshots/`.

## Data (localStorage, klíče `rotoZro.v1.*`)
`players`, `rounds`, `results`, `state`, `draft`, `settings`, `hb`, `logo`.
Font: Roboto (SIL OFL 1.1, `src/fonts/OFL-Roboto.txt`), subset Latin + Latin Extended-A, variabilní osy wght a wdth.
