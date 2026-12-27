/** Alle Schanzen. Quellen: FIS-Zertifikate, skisprungschanzen.com, OpenStreetMap (Lage). Siehe README. */
export interface HillDef {
  id: string; name: string; place: string; nation: string; fly: boolean; text: string;
  HS: number; K: number; record: [number, string, number]; recordW: [number, string, number] | null;
  inrunLen: number; gamma: number; alpha: number; tableLen: number; tableH: number; r1: number; gates: number; gateSpan: number;
  /** Zertifikat: Winkel an P, K, L (Grad), Übergangsradius, Auslauf (out = Gefälle, a = Länge). */
  cert?: { P: number; L: number; bP: number; bK: number; bL: number; b0: number; e: number; r2: number; out: number; a: number };
  keys?: [number, number][];
  /** Halbe Hangbreite bei K und U. */ halfW: [number, number];
  /** Höhe der Tischkante über dem Meer. */ alt: number;
  /** Bauart des Anlaufs. */ style: 'kragarm' | 'pfeiler' | 'fachwerk' | 'bergisel' | 'hang' | 'fluegel';
  judges: { side: -1 | 1; w: number; off: number }; coach: -1 | 1; lift: -1 | 1; banner: [string, string, string, string]; stands: [number, number];
  /** Punkte je Luke, aus der Simulation (siehe Test). */ gateFactor: number;
}
export const HILLS: HillDef[] = [
  { id: 'klopfer', name: 'Heini-Klopfer-Skiflugschanze', place: 'Oberstdorf', nation: 'GER', fly: true, text: 'Der schiefe Turm im Stillachtal', HS: 235, K: 200, record: [242.5, 'Domen Prevc', 2022], recordW: null,
    inrunLen: 118, gamma: 38.7, alpha: 11.2, tableLen: 8.5, tableH: 3.4, r1: 112, gates: 30, gateSpan: 30, halfW: [15.5, 20], alt: 994, style: 'kragarm',
    keys: [[0, 9], [18, 14], [40, 21.5], [65, 28.5], [90, 33], [115, 35.4], [140, 36.2], [170, 35.8], [200, 33.9], [235, 28], [255, 21.5], [275, 13.6], [295, 5.8], [310, 0.8], [322, -1.2], [345, -2.6], [375, -4], [420, -5], [470, -5]],
    judges: { side: 1, w: 116, off: 28 }, coach: -1, lift: 1, banner: ['OBERSTDORF', 'SKIFLIEGEN', 'ALLGÄU', 'HEINI-KLOPFER-SCHANZE'], stands: [30, 17], gateFactor: 5.2 },
  { id: 'oberstdorf', name: 'Schattenbergschanze', place: 'Oberstdorf', nation: 'GER', fly: false, text: 'Auftakt der Vierschanzentournee', HS: 137, K: 120, record: [143.5, 'Sigurd Pettersen', 2003], recordW: [141.5, 'Chiara Hölzl', 2020],
    inrunLen: 106, gamma: 35, alpha: 11, tableLen: 6.5, tableH: 3.38, r1: 115, gates: 54, gateSpan: 27, halfW: [12, 13.2], alt: 936, style: 'pfeiler',
    cert: { P: 108.85, L: 137.42, bP: 37.43, bK: 35.5, bL: 33.56, b0: -3, e: 3.1, r2: 100, out: 0, a: 95 },
    judges: { side: -1, w: 97, off: 44 }, coach: 1, lift: 1, banner: ['OBERSTDORF', 'SKISPRINGEN', 'ALLGÄU', 'SCHATTENBERG'], stands: [30, 22], gateFactor: 4.2 },
  { id: 'garmisch', name: 'Große Olympiaschanze', place: 'Garmisch-Partenkirchen', nation: 'GER', fly: false, text: 'Neujahrsspringen unter der Alpspitze', HS: 142, K: 125, record: [145.5, 'Stephan Embacher', 2025], recordW: [143.5, 'Nika Prevc', 2024],
    inrunLen: 96, gamma: 35, alpha: 11, tableLen: 6.9, tableH: 3.2, r1: 103, gates: 49, gateSpan: 24, halfW: [12.5, 13.8], alt: 819, style: 'fachwerk',
    cert: { P: 110.35, L: 142, bP: 37.2, bK: 34.7, bL: 31.7, b0: -2.5, e: 3.2, r2: 109, out: 0, a: 100 },
    judges: { side: -1, w: 95, off: 42 }, coach: -1, lift: 1, banner: ['GARMISCH', 'NEUJAHRSSPRINGEN', 'PARTENKIRCHEN', 'OLYMPIASCHANZE'], stands: [28, 26], gateFactor: 3.5 },
  { id: 'innsbruck', name: 'Bergiselschanze', place: 'Innsbruck', nation: 'AUT', fly: false, text: 'Sprung über die Dächer der Stadt', HS: 128, K: 120, record: [138, 'Michael Hayböck', 2015], recordW: [136, 'Sara Takanashi', 2022],
    inrunLen: 96.4, gamma: 35, alpha: 10.75, tableLen: 6.5, tableH: 3.08, r1: 100, gates: 34, gateSpan: 20.1, halfW: [12, 13.4], alt: 733.5, style: 'bergisel',
    cert: { P: 109, L: 128, bP: 36.6, bK: 34.5, bL: 30.2, b0: -3.75, e: 3.7, r2: 138, out: -7.5, a: 67 },
    judges: { side: 1, w: 95, off: 34 }, coach: 1, lift: 1, banner: ['INNSBRUCK', 'SKISPRINGEN', 'TIROL', 'BERGISEL'], stands: [30, 30], gateFactor: 4.5 },
  { id: 'bischofshofen', name: 'Paul-Außerleitner-Schanze', place: 'Bischofshofen', nation: 'AUT', fly: false, text: 'Finale am Dreikönigstag, langer flacher Anlauf', HS: 142, K: 125, record: [145, 'Dawid Kubacki', 2019], recordW: [140.5, 'Chiara Hölzl', 2020],
    inrunLen: 123.85, gamma: 27, alpha: 11, tableLen: 6.5, tableH: 4.5, r1: 130, gates: 47, gateSpan: 21.7, halfW: [12.1, 13.2], alt: 677, style: 'hang',
    cert: { P: 110.7, L: 142, bP: 37.5, bK: 35.8, bL: 31.6, b0: -4, e: 3, r2: 113, out: 0, a: 91 },
    judges: { side: -1, w: 93, off: 52 }, coach: -1, lift: 1, banner: ['BISCHOFSHOFEN', 'DREIKÖNIGSSPRINGEN', 'PONGAU', 'SEPP-BRADL-STADION'], stands: [34, 18], gateFactor: 2.8 },
  { id: 'planica', name: 'Letalnica bratov Gorišek', place: 'Planica', nation: 'SLO', fly: true, text: 'Skifliegen mit Weltrekord, Tal der Schanzen', HS: 240, K: 200, record: [254.5, 'Domen Prevc', 2025], recordW: [242.5, 'Nika Prevc', 2026],
    inrunLen: 124.7, gamma: 35, alpha: 11.5, tableLen: 8.55, tableH: 3.55, r1: 130, gates: 30, gateSpan: 28.1, halfW: [18, 20], alt: 1092, style: 'hang',
    cert: { P: 183, L: 240, bP: 35.9, bK: 33.4, bL: 28.7, b0: -2.75, e: 5, r2: 97, out: 4.5, a: 128 },
    judges: { side: -1, w: 130, off: 32 }, coach: -1, lift: -1, banner: ['PLANICA', 'POLETI', 'SLOVENIJA', 'LETALNICA'], stands: [32, 24], gateFactor: 5.9 },
  { id: 'vikersund', name: 'Vikersundbakken', place: 'Vikersund', nation: 'NOR', fly: true, text: 'Skifliegen in Norwegen, mitten im Fichtenwald', HS: 240, K: 200, record: [253.5, 'Stefan Kraft', 2017], recordW: [236, 'Nika Prevc', 2025],
    inrunLen: 128.9, gamma: 36, alpha: 11, tableLen: 8, tableH: 2.64, r1: 120, gates: 42, gateSpan: 34.9, halfW: [18.1, 20.8], alt: 261.5, style: 'fluegel',
    cert: { P: 165, L: 240, bP: 38, bK: 34, bL: 28, b0: 4.75, e: 2.7, r2: 101, out: 5, a: 116.5 },
    judges: { side: -1, w: 102, off: 38 }, coach: -1, lift: -1, banner: ['VIKERSUND', 'SKIFLYGING', 'MODUM', 'VIKERSUNDBAKKEN'], stands: [30, 18], gateFactor: 4.9 },
];
