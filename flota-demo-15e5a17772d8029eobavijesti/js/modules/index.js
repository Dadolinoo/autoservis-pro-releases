/* DEMO 17.12.2026: nove mogućnosti Potrošnja po vozilu i Mjesečni izvještaj (uvoz na vrhu da se ne sudara s demo Zadacima na kraju popisa). */
import potrosnjaVozila from "./potrosnja-vozila.js";
import izvjestajMjesecni from "./izvjestaj-mjesecni.js";
/* REGISTAR MODULA — jedino mjesto koje treba mijenjati za dodavanje/izbacivanje modula.
   Redoslijed = redoslijed sijanja demo podataka (vozila moraju biti prva; kazne dolaze nakon putnih naloga i rezervacija).
   Novi modul: napravi datoteku po predlošku iz README.md i dodaj red ovdje.
   Izbacivanje: obriši red (ili ga u Postavkama isključi za pojedinu tvrtku).
   `since` = verzija podataka u kojoj je modul uveden (store.js STATE_V): stariji spremljeni podaci dobivaju demo podatke tog modula pri migraciji. */
import vozila from "./vozila.js";
import rokovi from "./rokovi.js";
import servisi from "./servisi.js";
import kilometraza from "./kilometraza.js";
import troskovi from "./troskovi.js";
import kvarovi from "./kvarovi.js";
import dokumenti from "./dokumenti.js";
import nalozi from "./nalozi.js";
import rezervacije from "./rezervacije.js";
import primopredaja from "./primopredaja.js";
import stete from "./stete.js";
import vozacirokovi from "./vozacirokovi.js";
import gume from "./gume.js";
import potrosnja from "./potrosnja.js";
import kazne from "./kazne.js";
import servisveza from "./servisveza.js";
import pregled from "./pregled.js";
import upozorenja from "./upozorenja.js";
import vozac from "./vozac.js";
import postavke from "./postavke.js";
import pin from "./pin.js";
import poslovnice from "./poslovnice.js";
import uvoz from "./uvoz.js";
import zahtjevi from "./zahtjevi.js";

export const MODULES = [
  vozila, poslovnice, rokovi, servisi, kilometraza, troskovi, kvarovi, dokumenti,
  potrosnjaVozila, izvjestajMjesecni,
  nalozi, rezervacije, primopredaja, stete, vozacirokovi, gume, potrosnja, kazne, servisveza,
  pregled, upozorenja, vozac, uvoz, pin, postavke, zahtjevi,
];
