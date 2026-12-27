# Skiflug

**Spielen: https://detlev-funke.github.io/skischanze/**

Skisprung-Simulator auf sieben echten Schanzen, gebaut mit WebGL (three.js) als installierbare Web-App (PWA). Läuft auf dem Handy mit zwei Touchpoints und am Computer mit Tastatur, nach dem ersten Laden auch ohne Internet.

## Was drin ist

- **Schanzen:** Heini-Klopfer-Skiflugschanze und Schattenbergschanze (Oberstdorf), Große Olympiaschanze (Garmisch-Partenkirchen), Bergisel (Innsbruck), Paul-Außerleitner-Schanze (Bischofshofen), Letalnica (Planica) und Vikersundbakken, jeweils im echten Gelände. Weitere Schanzen werden bei der ersten Auswahl geladen und bleiben dann offline verfügbar.
- **Einführung:** ein geführter Übungssprung mit 15 kurzen Schritten. In Anlauf und Luft bleibt der Springer stehen, bis jede Bewegung ausprobiert ist.
- **Trainer-Hinweise:** kurze Zurufe im Sprung und danach eine Auswertung mit geschätztem Meterverlust. Dafür rechnet das Spiel denselben Sprung mit einzelnen Verbesserungen nach. In den Einstellungen und in der Pause abschaltbar.
- **Kameras:** Ich-Perspektive, Außenperspektive, TV-Kameras und ein freier Drohnenflug. Nach jedem Sprung läuft eine Wiederholung mit Zeitlupe.
- **Wettkampf:** beliebig viele Menschen an einem Gerät, dazu Computergegner, ein oder zwei Durchgänge.
- **Springerinnen und Springer:** eigene Wettkämpfe für Damen und Herren oder gemischt. Einstellbar sind Name, Nation, Farben, Absprungkraft, Anfahrt, Fluggefühl, Landung, Hocke, Absprungstil, H- oder V-Stil, Zug nach links oder rechts, ruhiger oder wilder Ablauf.
- **Material:** Anzug, Schuhe, Ski und Wachs. Was passt, hängt von Wetter, Schnee und Springer ab.
- **Wetter:** Sonne, Sonne und Wind, Regen, Schneefall, Sturm, Regen und Sturm, Zufall. Wind als Aufwind, Rückenwind, fast windstill oder wechselnd.
- **Ablauf wie im Weltcup:** Windkorridor, Ampel, Trainer mit Fahne, Luke der Jury, fünf Punktrichter, Weiten-, Wind- und Lukenpunkte. Ein Sturz nach der Sturzlinie kostet nichts.

## Steuerung

| | Handy | Tastatur |
|---|---|---|
| Los | Taste im Bild | Leertaste |
| Absprung | rechter Touchpoint schnell nach oben (oder neu antippen) | Leertaste |
| Balance über Neigen des Handys (Einstellungen) | Handy wie ein Lenkrad kippen | – |
| Telemark | rechter Touchpoint schnell nach unten | Leertaste |
| Bremsen hinter der Sturzlinie | rechter Touchpoint nach unten, seitlich als Schwung | Pfeil runter, links, rechts |
| Beidbeinig landen | beide Touchpoints schnell nach unten | X |
| Körper vor, zurück, links, rechts | rechter Touchpoint | Pfeiltasten |
| Hocke höher, tiefer (Anlauf) | linker Touchpoint hoch, runter | W, S |
| Skispitzen hoch, tief (Flug) | linker Touchpoint hoch, runter | W, S |
| V schmaler, weiter (Flug) | linker Touchpoint links, rechts | A, D |
| Kamera, Pause | Tasten im Bild | C, P |

Drohne: links Höhe und Drehen, rechts Fliegen, in der Mitte wischen zum Umschauen (Tastatur: WASD, Pfeiltasten, Umschalt für schnell).

## Entwickeln

```sh
npm install
npm run dev      # Entwicklungsserver
npm test         # Tests für Physik, Wind und Wertung
npm run build    # fertige App in dist/
```

Jeder Push auf `main` testet, baut und veröffentlicht das Spiel über den Workflow „GitHub Pages“ (einmalig nötig: *Settings > Pages > Source: GitHub Actions*).

`src/hills.ts` enthält die Daten aller Schanzen, `src/hill.ts` das Profil, `src/physics.ts` den Sprung, `src/scoring.ts` die Wertung, `src/render/` die Darstellung. In `tools/` liegen die Skripte, mit denen Gelände, Himmel, Bäume und Figuren erzeugt wurden.

## Was echt ist und was nicht

Echt sind Hillsize, K-Punkt, Anlauflänge und -neigung, Tischneigung und -höhe, Aufsprungneigung, Lage und Ausrichtung sowie Gelände und Wald. Quellen: FIS-Zertifikate auf [skisprungschanzen.com](https://www.skisprungschanzen.com), [Wikipedia](https://de.wikipedia.org/wiki/Heini-Klopfer-Skiflugschanze) und OpenStreetMap. Das berechnete Profil trifft Höhe und Länge am K-Punkt der sechs neuen Schanzen auf wenige Dezimeter.

Angenommen sind die Radien der Übergänge, Details der Bauten (Bauform und Lage folgen den Vorbildern), die Wirkung des Materials und die genauen Stilabzüge. Die Namen der Computergegner sind erfunden. Weiter weg stehende Häuser sind zufällig auf bebaute Flächen verteilt. Das Spiel ist kein offizielles Produkt der Schanze oder eines Verbands.

## Daten und Lizenzen

- Höhenmodell: [Terrain Tiles auf AWS](https://registry.opendata.aws/terrain-tiles/) (Tilezen Joerd; darin enthalten u. a. SRTM und EU-DEM, erstellt mit Mitteln der EU und Copernicus-Daten)
- Wald und bebaute Flächen: © ESA WorldCover 2021, enthält veränderte Copernicus-Sentinel-Daten, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Lage der Bauten: © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL
- Häuser nahe der Schanzen: Grundrisse © OpenStreetMap-Mitwirkende, weitere Häuser erzeugt
- Himmel, Wolken, Schnee, Beton, Fichten: [Poly Haven](https://polyhaven.com), CC0
- Figuren: aus [MakeHuman](http://www.makehumancommunity.org)-Daten, CC0
- Schriften: Barlow und Barlow Condensed, SIL Open Font License
- Bibliothek: three.js, MIT
