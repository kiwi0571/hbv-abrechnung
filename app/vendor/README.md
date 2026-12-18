# Fremdbibliotheken für die E-Rechnung (ZUGFeRD / Factur-X)

Die Dateien werden nur geladen, wenn in den Einstellungen „Abrechnungen als E-Rechnung erzeugen“ eingeschaltet ist.

| Datei | Herkunft | Lizenz |
|---|---|---|
| `fontkit.umd.min.js` | npm-Paket `@pdf-lib/fontkit` 1.1.1 (Schriften in pdf-lib einbetten) | MIT |
| `fonts/LiberationSans-*.ttf` | Liberation Sans 2.1 (gleiche Laufweiten wie Helvetica/Arial, das Layout bleibt gleich) | SIL Open Font License 1.1, siehe `fonts/LICENSE-OFL.txt` |
| `sRGB.icc` | sRGB-Farbprofil, erzeugt mit LittleCMS (Pillow `ImageCms.createProfile("sRGB")`) | frei |

PDF/A-3 verlangt eingebettete Schriften und ein Farbprofil; die Standardschriften von pdf-lib werden nicht eingebettet.
