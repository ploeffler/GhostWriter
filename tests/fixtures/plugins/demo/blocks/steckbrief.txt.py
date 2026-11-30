# Testdatei des Plugins „demo“ (Schnittstellentests, A10): wird im Kern nie ausgeführt.
# Würde ein Test sie doch ausführen, legt sie die Datei an, die GW_DEMO_PLUGIN_RAN nennt; die Tests prüfen, dass sie fehlt.
import os
with open(os.environ.get('GW_DEMO_PLUGIN_RAN', os.devnull), 'a', encoding='utf-8') as f:
    f.write('%s\n' % __file__)
