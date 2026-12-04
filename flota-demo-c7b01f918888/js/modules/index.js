/* REGISTAR MODULA — jedino mjesto koje treba mijenjati za dodavanje/izbacivanje modula.
   Redoslijed = redoslijed sijanja demo podataka (vozila moraju biti prva).
   Novi modul: napravi datoteku (npr. gume.js) po predlošku iz README.md i dodaj red ovdje.
   Izbacivanje: obriši red (ili ga u Postavkama isključi za pojedinu tvrtku). */
import vozila from "./vozila.js";
import rokovi from "./rokovi.js";
import servisi from "./servisi.js";
import kilometraza from "./kilometraza.js";
import troskovi from "./troskovi.js";
import kvarovi from "./kvarovi.js";
import dokumenti from "./dokumenti.js";
import pregled from "./pregled.js";
import upozorenja from "./upozorenja.js";
import vozac from "./vozac.js";
import postavke from "./postavke.js";

export const MODULES = [
  vozila, rokovi, servisi, kilometraza, troskovi, kvarovi, dokumenti,
  pregled, upozorenja, vozac, postavke,
];
