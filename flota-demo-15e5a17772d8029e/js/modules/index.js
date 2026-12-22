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
import potrosnjaVozila from "./potrosnja-vozila.js";
import izvjestajMjesecni from "./izvjestaj-mjesecni.js";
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
import postavke from "./postavke.js";
import pin from "./pin.js";
import poslovnice from "./poslovnice.js";
import uvoz from "./uvoz.js";
import prava from "./prava.js";
import potvrde from "./potvrde.js";
import poruke from "./poruke.js";
import zahtjevi from "./zahtjevi.js";
import zadaci from "./zadaci.js";
import danas from "./danas.js";

export const MODULES = [
  vozila, poslovnice, rokovi, servisi, kilometraza, troskovi, potrosnjaVozila, izvjestajMjesecni, kvarovi, dokumenti,
  nalozi, rezervacije, primopredaja, stete, vozacirokovi, gume, potrosnja, kazne, servisveza,
  pregled, upozorenja, uvoz, pin, postavke, prava, potvrde, poruke, zahtjevi, zadaci, danas,
];
