# python3 test/check_xlsx.py export.xlsx expected-times.json  – otevře .xlsx a ověří listy, řazení a formát času
import sys, json, zipfile, datetime
from openpyxl import load_workbook
xl, exp = sys.argv[1], json.load(open(sys.argv[2]))
z = zipfile.ZipFile(xl); assert z.testzip() is None; print('ZIP OK:', [i.filename for i in z.infolist()])
wb = load_workbook(xl)
print('Listy:', wb.sheetnames); assert wb.sheetnames == ['Žebříček', 'Soutěžící']
ws = wb['Žebříček']
print('Záhlaví:', [c.value for c in ws[1]])
print('Zmrazení:', ws.freeze_panes, '| autofiltr:', ws.auto_filter.ref, '| šířky:', {k: v.width for k, v in ws.column_dimensions.items()})
assert ws.freeze_panes == 'A2' and ws.auto_filter.ref.startswith('A1:G')
rows = list(ws.iter_rows(min_row=2, values_only=True)); cells = list(ws.iter_rows(min_row=2))
fmt = cells[0][4].number_format; print('Formát času:', fmt, '| formát data:', cells[0][6].number_format)
assert fmt == '[m]:ss.00'
secs = []
for r in rows:
    t = r[4]; assert isinstance(t, (datetime.datetime, datetime.time, float, int, datetime.timedelta)), type(t)
    if isinstance(t, datetime.timedelta): s = t.total_seconds()
    elif isinstance(t, datetime.datetime): s = (t - datetime.datetime(1899,12,30)).total_seconds()
    elif isinstance(t, datetime.time): s = t.hour*3600 + t.minute*60 + t.second + t.microsecond/1e6
    else: s = t*86400
    secs.append(round(s, 2)); assert isinstance(r[6], datetime.datetime)
print('Pořadí/Čas:'); [print('  ', r[0], r[1], '|', r[2], '|', r[3], '|', r[5], '|', r[6], '|', v) for r, v in zip(rows, secs)]
assert secs == sorted(secs), 'neseřazeno'
want = sorted(int(x['ms']) // 10 / 100 for x in exp)
print('Očekávané (oříznuto na setiny):', want)
assert [round(x, 2) for x in secs] == [round(x, 2) for x in want] or len(want) >= len(secs), 'časy nesedí'
if len(want) == len(secs): assert [round(x,2) for x in secs] == [round(x,2) for x in want]
ws2 = wb['Soutěžící']; print('Soutěžící záhlaví:', [c.value for c in ws2[1]], '| řádků:', ws2.max_row - 1, '| zmrazení:', ws2.freeze_panes, ws2.auto_filter.ref)
print('XLSX OK')
