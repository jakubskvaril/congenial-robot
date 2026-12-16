# Zkopíruje aplikaci do web/public/index.html (stránka pro notebook i displej na /tv)
import shutil, pathlib
r = pathlib.Path(__file__).resolve().parent.parent
shutil.copyfile(r / 'Montážní výzva ZRO.html', r / 'web' / 'public' / 'index.html')
print('web/public/index.html aktualizován')
