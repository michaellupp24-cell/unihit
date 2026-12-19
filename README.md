# UNIHIT – Das Musik-Ratespiel mit Welthits

Ein Handy liegt in der Mitte, ein Welthit läuft, alle raten Titel, Interpret und Jahr. Danach wird die Karte aufgedeckt.

- 500 weltweit bekannte Hits von 1954 bis 2024, vor allem aus den US- und UK-Charts: Elvis, Beatles, ABBA, Queen, Michael Jackson, Madonna, Whitney Houston, Nirvana, Britney Spears, Eminem, Beyoncé, Adele, Taylor Swift, The Weeknd, Billie Eilish …
- 30-Sekunden-Hörproben werden live von Apple gestreamt, ohne Konto und ohne Download, dazu ein Link zum ganzen Lied in Apple Music
- Läuft als Web-App im Browser und lässt sich auf den Startbildschirm legen

## Spielen

https://michaellupp24-cell.github.io/unihit/

## Eigene Hintergründe

Die Bilder in `assets/` durch eigene ersetzen (gleicher Dateiname):

- `orbit-tall.webp` / `orbit-wide.webp` – Hintergrund hochkant und quer
- `vinyl.webp` – Kartenrückseite im Spiel, `tape.webp` – Karten im Hauptmenü

## Lieder ändern

Die Liste steht in `lieder.csv` (Titel;Interpret;Jahr;Farbe). Nach Änderungen `python tools/lieder_aktualisieren.py` starten.

Basiert auf RUSHIT und GERHIT.
