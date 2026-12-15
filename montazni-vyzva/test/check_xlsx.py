# python3 test/check_xlsx.py export.xlsx expected.json – otevře .xlsx a ověří listy, řazení a formát času
import sys, json, zipfile, datetime
from openpyxl import load_workbook
xl, exp = sys.argv[1], json.load(open(sys.argv[2]))
assert zipfile.ZipFile(xl).testzip() is None
wb = load_workbook(xl); print('Listy:', wb.sheetnames); assert wb.sheetnames == ['Žebříček', 'Soutěžící']
ws = wb['Žebříček']; print('Záhlaví:', [c.value for c in ws[1]])
print('Zmrazení:', ws.freeze_panes, '| autofiltr:', ws.auto_filter.ref, '| šířky:', {k: v.width for k, v in ws.column_dimensions.items()})
assert ws.freeze_panes == 'A2' and ws.auto_filter.ref
cells = list(ws.iter_rows(min_row=2)); head = [c.value for c in ws[1]]; ti = head.index('Čas'); di = [i for i, h in enumerate(head) if 'Datum' in h or h == 'Kdy'][0]
print('Formát času:', cells[0][ti].number_format, '| formát data:', cells[0][di].number_format); assert cells[0][ti].number_format == '[m]:ss.00'
def secs(t):
    if isinstance(t, datetime.timedelta): return t.total_seconds()
    if isinstance(t, datetime.datetime): return (t - datetime.datetime(1899, 12, 30)).total_seconds()
    if isinstance(t, datetime.time): return t.hour*3600 + t.minute*60 + t.second + t.microsecond/1e6
    return t * 86400
s = [round(secs(r[ti].value), 2) for r in cells]
for r, v in zip(cells, s): print('  ', [c.value for c in r][:3], v, [c.value for c in r][di])
assert all(isinstance(r[di].value, datetime.datetime) for r in cells) and s == sorted(s)
want = sorted(int(x['ms']) // 10 / 100 for x in exp); print('Očekávané:', want); assert s == want
ws2 = wb['Soutěžící']; print('Soutěžící:', [c.value for c in ws2[1]], ws2.max_row - 1, 'řádků', ws2.freeze_panes, ws2.auto_filter.ref)
print('XLSX OK')
