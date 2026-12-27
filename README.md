# Skiflug Oberstdorf

**Spielen: https://detlev-funke.github.io/skischanze/**

Skiflug-Simulator auf der Heini-Klopfer-Skiflugschanze, gebaut mit WebGL (three.js) als installierbare Web-App (PWA). Läuft auf dem Handy mit zwei Touchpoints und am Computer mit Tastatur, nach dem ersten Laden auch ohne Internet.

## Was drin ist

- **Kameras:** Ich-Perspektive, Außenperspektive, TV-Kameras und ein freier Drohnenflug. Nach jedem Sprung läuft eine Wiederholung mit Zeitlupe.
- **Wettkampf:** beliebig viele Menschen an einem Gerät, dazu Computergegner, ein oder zwei Durchgänge.
- **Springer:** Name, Nation, Farben, Absprungkraft, Anfahrt, Fluggefühl, Landung, Hocke, Absprungstil, H- oder V-Stil, Zug nach links oder rechts, ruhiger oder wilder Ablauf.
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
| Skispitzen hoch, tief | linker Touchpoint | W, S |
| V schmaler, weiter | linker Touchpoint | A, D |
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

`src/hill.ts` beschreibt das Schanzenprofil, `src/physics.ts` den Sprung, `src/scoring.ts` die Wertung, `src/render/` die Darstellung. In `tools/` liegen die Skripte, mit denen Gelände, Himmel, Bäume und Figuren erzeugt wurden.

## Was echt ist und was nicht

Echt sind Hillsize 235, K-Punkt 200, Anlauflänge und -neigung, Tischneigung und -höhe, Aufsprungneigung, Absprunggeschwindigkeit sowie Gelände, Wald und Lage der Bauten. Quellen: [skisprungschanzen.com](https://www.skisprungschanzen.com/EN/Ski+Jumps/GER-Germany/BY-Bavaria/Oberstdorf/0002-Skiflugschanze/) und [Wikipedia](https://de.wikipedia.org/wiki/Heini-Klopfer-Skiflugschanze).

Angenommen sind die Radien der Übergänge, das Aussehen der Bauten im Detail, die Wirkung des Materials und die genauen Stilabzüge. Die Computergegner sind erfunden. Das Spiel ist kein offizielles Produkt der Schanze oder eines Verbands.

## Daten und Lizenzen

- Höhenmodell: [Terrain Tiles auf AWS](https://registry.opendata.aws/terrain-tiles/) (Tilezen Joerd; darin enthalten u. a. SRTM und EU-DEM, erstellt mit Mitteln der EU und Copernicus-Daten)
- Wald: © ESA WorldCover 2021, enthält veränderte Copernicus-Sentinel-Daten, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Lage der Bauten: © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), ODbL
- Himmel, Schnee, Beton, Fichten: [Poly Haven](https://polyhaven.com), CC0
- Figuren: aus [MakeHuman](http://www.makehumancommunity.org)-Daten, CC0
- Schriften: Barlow und Barlow Condensed, SIL Open Font License
- Bibliothek: three.js, MIT
