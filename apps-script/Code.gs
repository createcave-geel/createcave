/**
 * Create Cave – inschrijfmodule voor de opleidingen op de toestellen van Create Cave
 * (3D-printers, lasercutters en elk ander toestel dat de lesgever toevoegt)
 * Google Apps Script, gekoppeld aan de Google-spreadsheet.
 *
 * Installatie: zie README.md. Kort: plak deze code in Extensies > Apps Script,
 * voer de functie "setup" uit en publiceer als web-app (Uitvoeren als: ik,
 * Toegang: iedereen).
 */

const VERSIE = '1.3.2';
const TZ = 'Europe/Brussels';

/* Namen van de tabbladen. Wijzig je een naam in de spreadsheet, pas ze dan ook hier aan. */
const TABS = {
  OPLEIDINGEN: 'Type opleidingen',
  SESSIES: 'Geplande opleidingen',
  INSCHRIJVINGEN: 'Inschrijvingen',
  GEVOLGD: 'Gevolgde opleidingen',
  INSTELLINGEN: 'Instellingen',
  GEBRUIKERS: 'Gebruikers',
  INTERESSES: 'Interesses',
  BELEIDSTEAM: 'Kandidaten beleidsteam'
};

const KOP = {
  [TABS.OPLEIDINGEN]: ['Code', 'Naam', 'Toestel', 'Niveau', 'Voorwaarde', 'Beschrijving'],
  [TABS.SESSIES]: ['Sessie-ID', 'Opleiding', 'Datum', 'Beginuur', 'Einduur', 'Lokaal', 'Max. deelnemers', 'Lesgever', 'Status', 'Opmerking'],
  [TABS.INSCHRIJVINGEN]: ['Inschrijving-ID', 'Sessie-ID', 'Naam', 'E-mail', 'Tijdstip', 'Status', 'Toegevoegd door', 'Aanwezig'],
  [TABS.GEVOLGD]: ['Naam', 'E-mail', 'Opleiding', 'Datum opleiding', 'Opmerking', 'Sessie-ID', 'Geregistreerd op'],
  [TABS.INSTELLINGEN]: ['Instelling', 'Waarde', 'Uitleg'],
  [TABS.GEBRUIKERS]: ['E-mail', 'Voornaam', 'Familienaam', 'Eerste aanmelding', 'Laatste aanmelding'],
  [TABS.INTERESSES]: ['Interesse', 'Omschrijving'],
  [TABS.BELEIDSTEAM]: ['Naam', 'E-mail', 'Interesses', 'Opmerking', 'Aangemeld op', 'Laatst gewijzigd']
};

/* Voorbeelden: de lesgever past deze lijst aan in het tabblad Interesses. */
const STANDAARD_INTERESSES = [
  ['Planning en organisatie van de opleidingen', 'Mee beslissen welke opleidingen er komen en wanneer.'],
  ['Onderhoud en beheer van de toestellen', 'Mee zorgen dat de toestellen goed werken.'],
  ['Veiligheid en afspraken in Create Cave', 'Huisregels en veilig gebruik mee uitwerken.'],
  ['Communicatie en sociale media', 'Create Cave bekendmaken bij studenten en collega\'s.'],
  ['Nieuwe toestellen en projecten', 'Ideeën aanbrengen voor nieuwe toestellen en projecten.'],
  ['Medestudenten begeleiden', 'Helpen tijdens opleidingen of open momenten.']
];

/* Instellingen die bij een update ontbreken, worden door setup aangevuld. */
const EXTRA_INSTELLINGEN = [
  ['Uitleg beleidsteam', 'Het beleidsteam denkt mee over de werking van Create Cave: welke opleidingen er komen, ' +
    'hoe de toestellen beheerd worden en hoe we Create Cave bekendmaken. Heb je interesse? ' +
    'Vink aan waar je graag aan meewerkt en verstuur je aanmelding.',
    'Wordt getoond bovenaan de tab Beleidsteam in de app.']
];

const STANDAARD_OPLEIDINGEN = [
  ['3D-B', '3D-printer – beginner', '3D-printer', 'Beginner', '', 'Basisopleiding voor het veilig gebruik van de 3D-printers.'],
  ['3D-G', '3D-printer – gevorderd', '3D-printer', 'Gevorderd', '', 'Vervolgopleiding 3D-printen.'],
  ['LC-B', 'Lasercutter – beginner', 'Lasercutter', 'Beginner', '', 'Basisopleiding voor het veilig gebruik van de lasercutters.'],
  ['LC-G', 'Lasercutter – gevorderd', 'Lasercutter', 'Gevorderd', '', 'Vervolgopleiding lasercutten.']
];

const MAX_CODES_PER_UUR = 3;
const MAX_POGINGEN = 5;

/* ------------------------------------------------------------------ */
/* Menu en installatie                                                  */
/* ------------------------------------------------------------------ */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Create Cave')
    .addItem('Installatie uitvoeren of herstellen', 'setup')
    .addItem('Testmail naar mezelf sturen', 'testmail')
    .addSeparator()
    .addItem('Beveiliging inschakelen', 'beveiligingAan')
    .addItem('Beveiliging uitschakelen', 'beveiligingUit')
    .addToUi();
}

/**
 * Maakt alle tabbladen, kolommen, keuzelijsten en de trigger aan.
 * Mag meermaals uitgevoerd worden: bestaande gegevens blijven behouden.
 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);
  try { ss.setSpreadsheetLocale('nl_BE'); } catch (e) { /* niet kritisch */ }
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  geheim_();

  Object.keys(KOP).forEach(function (naam) {
    let sh = ss.getSheetByName(naam);
    if (!sh) sh = ss.insertSheet(naam);
    const kop = KOP[naam];
    const huidig = sh.getRange(1, 1, 1, kop.length).getValues()[0];
    if (huidig.join('') === '') sh.getRange(1, 1, 1, kop.length).setValues([kop]);
    sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#f3f3f3');
    sh.setFrozenRows(1);
  });

  // Standaardblad ("Blad1" / "Sheet1") verwijderen als het leeg is.
  ss.getSheets().forEach(function (sh) {
    if (!KOP[sh.getName()] && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });

  const opl = ss.getSheetByName(TABS.OPLEIDINGEN);
  if (opl.getLastRow() < 2) opl.getRange(2, 1, STANDAARD_OPLEIDINGEN.length, 6).setValues(STANDAARD_OPLEIDINGEN);

  const inst = ss.getSheetByName(TABS.INSTELLINGEN);
  if (inst.getLastRow() < 2) {
    const ik = Session.getEffectiveUser().getEmail();
    inst.getRange(2, 1, 9, 3).setValues([
      ['Naam van de app', 'Create Cave – opleidingen', 'Verschijnt bovenaan de app en in de mails.'],
      ['Afzendernaam', 'Create Cave', 'Naam van de afzender van de mails.'],
      ['Contact e-mail', ik, 'Adres waarop deelnemers de lesgever bereiken (antwoordadres van de mails).'],
      ['Link naar de app', '', 'Adres van de app op GitHub Pages, bv. https://gebruiker.github.io/createcave/'],
      ['Lesgevers', ik, 'E-mailadressen van lesgevers, gescheiden door komma\'s. Zij zien in de app volledige namen en e-mailadressen.'],
      ['Uitschrijftermijn (uren)', 24, 'Tot hoeveel uur voor de start een deelnemer zich zelf kan uitschrijven.'],
      ['Geldigheid aanmelding (dagen)', 30, 'Hoelang een toestel aangemeld blijft.'],
      ['Geldigheid code (minuten)', 10, 'Hoelang een aanmeldcode geldig is.'],
      ['Privacytekst', 'We bewaren je naam, je e-mailadres, je inschrijvingen, de opleidingen die je volgde en, als je je meldt voor het beleidsteam, je interesses. ' +
        'Die gegevens dienen om de opleidingen te organiseren en om aan te tonen wie opgeleid is om de toestellen te gebruiken. ' +
        'Andere deelnemers zien enkel je voornaam en de eerste letter van je familienaam. ' +
        'De gegevens worden bewaard in Google Sheets. Wil je je gegevens inzien of laten verwijderen, contacteer dan de lesgever.',
        'Wordt getoond op het scherm Info van de app.']
    ]);
    inst.getRange('C2:C').setFontColor('#666666');
    inst.getRange('B2:B').setWrap(true);
    inst.setColumnWidth(1, 220); inst.setColumnWidth(2, 380); inst.setColumnWidth(3, 420);
  }

  const intr = ss.getSheetByName(TABS.INTERESSES);
  if (intr.getLastRow() < 2) intr.getRange(2, 1, STANDAARD_INTERESSES.length, 2).setValues(STANDAARD_INTERESSES);
  intr.setColumnWidth(1, 320); intr.setColumnWidth(2, 460);

  const bt = ss.getSheetByName(TABS.BELEIDSTEAM);
  bt.setColumnWidth(1, 180); bt.setColumnWidth(2, 220); bt.setColumnWidth(3, 420); bt.setColumnWidth(4, 300);
  bt.getRange('C2:D').setWrap(true);
  bt.getRange('E2:F').setNumberFormat('dd/mm/yyyy HH:mm');

  // Ontbrekende instellingen toevoegen zonder bestaande waarden te wijzigen.
  const bestaand = inst.getLastRow() > 1 ? inst.getRange(2, 1, inst.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
  EXTRA_INSTELLINGEN.forEach(function (rij) {
    if (bestaand.indexOf(rij[0]) < 0) {
      inst.getRange(inst.getLastRow() + 1, 1, 1, 3).setValues([rij]);
      inst.getRange(inst.getLastRow(), 2).setWrap(true);
      inst.getRange(inst.getLastRow(), 3).setFontColor('#666666');
    }
  });

  zetValidaties_(ss);

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let verschoven = 0;
  try {
    verschoven = compacteer_(ss, TABS.INSCHRIJVINGEN);
  } finally {
    lock.releaseLock();
  }

  const geb = ss.getSheetByName(TABS.GEBRUIKERS);
  if (!geb.isSheetHidden()) geb.hideSheet();

  // Trigger voor bewerkingen door de lesgever (aanwezigheid, annulering, ID's).
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'bijBewerking') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('bijBewerking').forSpreadsheet(ss).onEdit().create();

  // Zorgt dat de toestemming voor e-mail mee gevraagd wordt.
  const quota = MailApp.getRemainingDailyQuota();
  CacheService.getScriptCache().put('setup_test', '1', 10);

  const melding = 'Installatie voltooid (versie ' + VERSIE + '). Resterende mails vandaag: ' + quota + '.' +
    (verschoven ? ' De inschrijvingen staan nu aaneengesloten bovenaan.' : '');
  console.log(melding);
  ss.toast(melding, 'Create Cave', 10);
}

function zetValidaties_(ss) {
  const N = 1000;
  const kol = function (tab, naam) { return KOP[tab].indexOf(naam) + 1; };
  const lijst = function (waarden) {
    return SpreadsheetApp.newDataValidation().requireValueInList(waarden, true).setAllowInvalid(false).build();
  };

  const opl = ss.getSheetByName(TABS.OPLEIDINGEN);
  // Open bereik: elke opleiding die de lesgever toevoegt, verschijnt meteen in de keuzelijst.
  const oplNamen = SpreadsheetApp.newDataValidation()
    .requireValueInRange(opl.getRange('B2:B'), true).setAllowInvalid(false).build();

  // Opleidingen: niveau en voorwaarde als hulp-keuzelijst; andere waarden blijven toegestaan.
  opl.getRange(2, kol(TABS.OPLEIDINGEN, 'Niveau'), N).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['Beginner', 'Gevorderd'], true).setAllowInvalid(true).build());
  opl.getRange(2, kol(TABS.OPLEIDINGEN, 'Voorwaarde'), N).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(opl.getRange('A2:A'), true).setAllowInvalid(true).build());
  opl.getRange(2, kol(TABS.OPLEIDINGEN, 'Toestel'), N).clearDataValidations();

  const ses = ss.getSheetByName(TABS.SESSIES);
  ses.getRange(2, kol(TABS.SESSIES, 'Opleiding'), N).setDataValidation(oplNamen);
  ses.getRange(2, kol(TABS.SESSIES, 'Datum'), N)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build())
    .setNumberFormat('dd/mm/yyyy');
  ses.getRange(2, kol(TABS.SESSIES, 'Beginuur'), N, 2).setNumberFormat('HH:mm');
  ses.getRange(2, kol(TABS.SESSIES, 'Max. deelnemers'), N)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(1, 500).setAllowInvalid(false).build());
  ses.getRange(2, kol(TABS.SESSIES, 'Status'), N).setDataValidation(lijst(['Gepland', 'Geannuleerd']));
  ses.getRange(1, 1, 1, KOP[TABS.SESSIES].length).setBackground('#f3f3f3');
  ses.setColumnWidth(kol(TABS.SESSIES, 'Opleiding'), 200);
  ses.setColumnWidth(kol(TABS.SESSIES, 'Opmerking'), 260);

  const ins = ss.getSheetByName(TABS.INSCHRIJVINGEN);
  ins.getRange(2, kol(TABS.INSCHRIJVINGEN, 'Sessie-ID'), N).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(ses.getRange('A2:A' + (N + 1)), true).setAllowInvalid(false).build());
  ins.getRange(2, kol(TABS.INSCHRIJVINGEN, 'Tijdstip'), N).setNumberFormat('dd/mm/yyyy HH:mm');
  ins.getRange(2, kol(TABS.INSCHRIJVINGEN, 'Status'), N).setDataValidation(lijst(['Ingeschreven', 'Uitgeschreven']));
  ins.getRange(2, kol(TABS.INSCHRIJVINGEN, 'Toegevoegd door'), N).setDataValidation(lijst(['deelnemer', 'lesgever']));
  ins.getRange(2, kol(TABS.INSCHRIJVINGEN, 'Aanwezig'), N)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  ins.setColumnWidth(kol(TABS.INSCHRIJVINGEN, 'Naam'), 180);
  ins.setColumnWidth(kol(TABS.INSCHRIJVINGEN, 'E-mail'), 220);
  const statusLetter = String.fromCharCode(64 + kol(TABS.INSCHRIJVINGEN, 'Status'));
  const regel = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$' + statusLetter + '2="Uitgeschreven"')
    .setFontColor('#9e9e9e')
    .setRanges([ins.getRange(2, 1, N, KOP[TABS.INSCHRIJVINGEN].length)])
    .build();
  ins.setConditionalFormatRules([regel]);

  const gev = ss.getSheetByName(TABS.GEVOLGD);
  gev.getRange(2, kol(TABS.GEVOLGD, 'Opleiding'), N).setDataValidation(oplNamen);
  gev.getRange(2, kol(TABS.GEVOLGD, 'Datum opleiding'), N).setNumberFormat('dd/mm/yyyy');
  gev.getRange(2, kol(TABS.GEVOLGD, 'Geregistreerd op'), N).setNumberFormat('dd/mm/yyyy HH:mm');
  gev.setColumnWidth(kol(TABS.GEVOLGD, 'Naam'), 180);
  gev.setColumnWidth(kol(TABS.GEVOLGD, 'E-mail'), 220);
  gev.setColumnWidth(kol(TABS.GEVOLGD, 'Opleiding'), 200);

  const geb = ss.getSheetByName(TABS.GEBRUIKERS);
  geb.getRange(2, 4, N, 2).setNumberFormat('dd/mm/yyyy HH:mm');

  // Invulcellen lichtgeel; beveiliging volgens de laatste keuze (standaard aan).
  kleurInvulcellen_(ss);
  if (PropertiesService.getScriptProperties().getProperty('BEVEILIGING') === 'uit') {
    ontgrendel_(ss);
  } else {
    beveilig_(ss);
  }
}

/* ---------- Beveiliging: enkel de lichtgele invulcellen zijn bewerkbaar ---------- */

const GEEL = '#fff2cc';
const BEVEILIGING = 'Beveiliging Create Cave';

/* Kolommen die de opleidingsverantwoordelijken en lesgevers invullen (allen dezelfde rechten).
   Andere kolommen vult het script of de app. Instellingen staat leeg: enkel de beheerder
   (het Create Cave-account) kan de instellingen wijzigen. */
const INVULKOLOMMEN = {
  [TABS.OPLEIDINGEN]: ['Code', 'Naam', 'Toestel', 'Niveau', 'Voorwaarde', 'Beschrijving'],
  [TABS.SESSIES]: ['Opleiding', 'Datum', 'Beginuur', 'Einduur', 'Lokaal', 'Max. deelnemers', 'Lesgever', 'Status', 'Opmerking'],
  [TABS.INSCHRIJVINGEN]: ['Sessie-ID', 'Naam', 'E-mail', 'Status', 'Aanwezig'],
  [TABS.GEVOLGD]: ['Naam', 'E-mail', 'Opleiding', 'Datum opleiding', 'Opmerking'],
  [TABS.INSTELLINGEN]: [],
  [TABS.INTERESSES]: ['Interesse', 'Omschrijving'],
  [TABS.BELEIDSTEAM]: [],
  [TABS.GEBRUIKERS]: []
};

/* Bereiken (rij 2 tot onderaan) van de invulkolommen, aaneengesloten kolommen samengevoegd. */
function invulBereiken_(sh, naam) {
  const N = 1000;
  if (sh.getMaxRows() < N + 1) sh.insertRowsAfter(sh.getMaxRows(), N + 1 - sh.getMaxRows());
  // Instellingen: enkel de rijen met een instelling.
  const laatste = naam === TABS.INSTELLINGEN ? Math.max(2, sh.getLastRow()) : sh.getMaxRows();
  const kolommen = (INVULKOLOMMEN[naam] || []).map(function (k) { return KOP[naam].indexOf(k) + 1; })
    .filter(function (k) { return k > 0; }).sort(function (a, b) { return a - b; });
  const bereiken = [];
  let start = null, vorige = null;
  kolommen.concat([null]).forEach(function (k) {
    if (start !== null && (k === null || k !== vorige + 1)) {
      bereiken.push(sh.getRange(2, start, laatste - 1, vorige - start + 1));
      start = null;
    }
    if (k !== null && start === null) start = k;
    vorige = k;
  });
  return bereiken;
}

function kleurInvulcellen_(ss) {
  Object.keys(INVULKOLOMMEN).forEach(function (naam) {
    const sh = ss.getSheetByName(naam);
    if (!sh) return;
    // Eerst alles wit (behalve de kopregel), dan de invulcellen lichtgeel.
    sh.getRange(2, 1, sh.getMaxRows() - 1, KOP[naam].length).setBackground(null);
    invulBereiken_(sh, naam).forEach(function (r) { r.setBackground(GEEL); });
  });
}

function beveilig_(ss) {
  const ik = Session.getEffectiveUser();
  Object.keys(INVULKOLOMMEN).forEach(function (naam) {
    const sh = ss.getSheetByName(naam);
    if (!sh) return;
    verwijderBeveiliging_(sh);
    const p = sh.protect().setDescription(BEVEILIGING);
    p.setUnprotectedRanges(invulBereiken_(sh, naam));
    // Enkel de eigenaar (het Create Cave-account) mag de rest bewerken.
    p.addEditor(ik);
    p.removeEditors(p.getEditors());
    if (p.canDomainEdit()) p.setDomainEdit(false);
  });
  PropertiesService.getScriptProperties().setProperty('BEVEILIGING', 'aan');
}

function ontgrendel_(ss) {
  Object.keys(INVULKOLOMMEN).forEach(function (naam) {
    const sh = ss.getSheetByName(naam);
    if (!sh) return;
    verwijderBeveiliging_(sh);
    // Zonder beveiliging blijft een waarschuwing op de kopregel staan.
    sh.getRange(1, 1, 1, KOP[naam].length).protect().setDescription('Kopregel Create Cave').setWarningOnly(true);
  });
  PropertiesService.getScriptProperties().setProperty('BEVEILIGING', 'uit');
}

function verwijderBeveiliging_(sh) {
  sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) {
    if (p.getDescription() === BEVEILIGING) p.remove();
  });
  sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) {
    if (p.getDescription() === 'Kopregel Create Cave') p.remove();
  });
}

/* Enkel het account dat eigenaar is van de spreadsheet mag de beveiliging wijzigen. */
function isEigenaar_(ss) {
  try {
    const eigenaar = ss.getOwner();
    const ik = Session.getEffectiveUser().getEmail();
    return !!eigenaar && !!ik && eigenaar.getEmail().toLowerCase() === ik.toLowerCase();
  } catch (e) {
    return false;
  }
}

function beveiligingAan() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!isEigenaar_(ss)) { ss.toast('Enkel het Create Cave-account kan de beveiliging wijzigen.', 'Create Cave', 8); return; }
  kleurInvulcellen_(ss);
  beveilig_(ss);
  ss.toast('Beveiliging ingeschakeld: enkel de lichtgele cellen zijn nog bewerkbaar voor andere accounts.', 'Create Cave', 8);
}

function beveiligingUit() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!isEigenaar_(ss)) { ss.toast('Enkel het Create Cave-account kan de beveiliging wijzigen.', 'Create Cave', 8); return; }
  ontgrendel_(ss);
  ss.toast('Beveiliging uitgeschakeld: alle cellen zijn bewerkbaar. Zet ze na je wijziging terug aan via het menu Create Cave.', 'Create Cave', 10);
}

function testmail() {
  const inst = instellingen_();
  const ik = Session.getEffectiveUser().getEmail();
  stuurMail_(ik, 'Testmail ' + inst.appNaam,
    mailHtml_(inst, 'Testmail', ['Als je deze mail ontvangt, kan het script mails versturen.']), null);
  console.log('Testmail verstuurd naar ' + ik);
  ss_().toast('Testmail verstuurd naar ' + ik + '.', 'Create Cave', 10);
}

/* ------------------------------------------------------------------ */
/* Web-app                                                              */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, app: 'Create Cave inschrijfmodule', versie: VERSIE });
}

function doPost(e) {
  let antwoord;
  try {
    const verzoek = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const acties = {
      sessies: apiSessies_,
      vraagCode: apiVraagCode_,
      controleerCode: apiControleerCode_,
      inschrijven: apiInschrijven_,
      uitschrijven: apiUitschrijven_,
      beleidsteam: apiBeleidsteam_,
      beleidsteamIntrekken: apiBeleidsteamIntrekken_
    };
    const actie = acties[String(verzoek.actie || '')];
    if (!actie) throw fout_('Onbekende actie.');
    antwoord = actie(verzoek);
  } catch (err) {
    if (err && err.gebruiker) {
      antwoord = { ok: false, fout: err.message, code: err.code || '' };
    } else {
      console.error(err && err.stack ? err.stack : err);
      antwoord = { ok: false, fout: 'Er liep iets mis aan de serverkant. Probeer het later opnieuw.', code: 'server' };
    }
  }
  return json_(antwoord);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fout_(bericht, code) {
  const e = new Error(bericht);
  e.gebruiker = true;
  e.code = code || '';
  return e;
}

/* ---------- Overzicht van sessies (publiek, met optionele aanmelding) ---------- */

function apiSessies_(v) {
  const inst = instellingen_();
  const opl = opleidingen_();
  const nu = Date.now();
  let email = v.token ? controleerToken_(v.token) : null;
  let profiel = null;
  if (email) {
    profiel = gebruikers_().perEmail[email] || null;
    if (!profiel) email = null;
  }
  const isLesgever = !!email && inst.lesgevers.indexOf(email) >= 0;
  const actief = inschrijvingen_().filter(function (r) { return r.actief; });
  const gevolgd = email ? gevolgd_().filter(function (g) { return g.email === email; }) : [];

  const lijst = sessies_()
    .filter(function (s) { return s.status === 'Gepland' && s.eind > nu; })
    .sort(function (a, b) { return a.start - b.start; })
    .map(function (s) {
      const deeln = actief.filter(function (r) { return r.sessieId === s.id; });
      const o = opl.perNaam[s.opleiding] || null;
      const item = {
        id: s.id,
        opleiding: s.opleiding,
        code: o ? o.code : '',
        toestel: o ? o.toestel : '',
        niveau: o ? o.niveau : '',
        start: s.start,
        eind: s.eind,
        lokaal: s.lokaal,
        lesgever: s.lesgever,
        opmerking: s.opmerking,
        max: s.max,
        bezet: deeln.length,
        deelnemers: deeln.map(function (r) {
          return isLesgever ? { naam: r.naam, email: r.email } : { naam: kortNaam_(r.naam) };
        }),
        ingeschreven: false,
        kanUitschrijven: false,
        uitschrijvenTot: s.start - inst.termijnUren * 3600000,
        blokkade: null
      };
      const mijn = email ? deeln.filter(function (r) { return r.email === email; })[0] : null;
      if (mijn) {
        item.ingeschreven = true;
        item.kanUitschrijven = nu <= item.uitschrijvenTot;
      } else {
        item.blokkade = blokkade_(s, o, deeln.length, email, gevolgd, nu);
      }
      return item;
    });

  return {
    ok: true,
    versie: VERSIE,
    app: { naam: inst.appNaam, contact: inst.contact, privacy: inst.privacy, termijnUren: inst.termijnUren },
    opleidingen: opl.lijst.map(function (o) {
      return { code: o.code, naam: o.naam, toestel: o.toestel, niveau: o.niveau, voorwaarde: o.voorwaardeNaam, beschrijving: o.beschrijving };
    }),
    sessies: lijst,
    tokenOngeldig: !!v.token && !email,
    beleidsteam: beleidsteamInfo_(inst, email),
    gebruiker: email ? {
      email: email,
      naam: profiel.voornaam + ' ' + profiel.familienaam,
      isLesgever: isLesgever,
      gevolgd: gevolgd
        .map(function (g) { return { opleiding: g.opleiding, datum: g.datum }; })
        .sort(function (a, b) { return a.datum < b.datum ? 1 : -1; })
    } : null
  };
}

function blokkade_(s, o, bezet, email, gevolgd, nu) {
  if (s.start <= nu) return { code: 'gestart', tekst: 'Deze sessie is al begonnen.' };
  if (s.max > 0 && bezet >= s.max) return { code: 'volzet', tekst: 'Volzet' };
  if (email && o && o.voorwaardeNaam) {
    const ok = gevolgd.some(function (g) { return g.opleiding === o.voorwaardeNaam; });
    if (!ok) return { code: 'voorwaarde', tekst: 'Volg eerst "' + o.voorwaardeNaam + '".' };
  }
  return null;
}

/* ---------- Aanmelden met e-mailcode ---------- */

function apiVraagCode_(v) {
  const inst = instellingen_();
  const email = normEmail_(v.email);
  if (!geldigEmail_(email)) throw fout_('Vul een geldig e-mailadres in.');
  const cache = CacheService.getScriptCache();
  const sleutel = hashKort_(email);
  const aantal = Number(cache.get('rq_' + sleutel) || 0);
  if (aantal >= MAX_CODES_PER_UUR) {
    throw fout_('Je vroeg al ' + MAX_CODES_PER_UUR + ' codes aan in het voorbije uur. Wacht even en probeer opnieuw.');
  }
  if (MailApp.getRemainingDailyQuota() < 1) {
    throw fout_('Het maximum aantal e-mails voor vandaag is bereikt. Probeer morgen opnieuw of contacteer de lesgever.');
  }
  const code = genereerCode_();
  const vervalt = Date.now() + inst.codeMinuten * 60000;
  cache.put('code_' + sleutel, JSON.stringify({ h: hash_(email + '|' + code), p: 0, v: vervalt }), inst.codeMinuten * 60);
  cache.put('rq_' + sleutel, String(aantal + 1), 3600);
  stuurMail_(email, 'Je aanmeldcode: ' + code,
    mailHtml_(inst, 'Je aanmeldcode', [
      'Gebruik deze code om je aan te melden bij ' + inst.appNaam + ':',
      { code: code },
      'De code is ' + inst.codeMinuten + ' minuten geldig. Heb je geen code aangevraagd? Dan mag je deze mail negeren.'
    ]), null);
  return { ok: true };
}

function apiControleerCode_(v) {
  const inst = instellingen_();
  const email = normEmail_(v.email);
  const code = String(v.code || '').replace(/\D/g, '');
  if (!geldigEmail_(email)) throw fout_('Vul een geldig e-mailadres in.');
  const cache = CacheService.getScriptCache();
  const sleutel = 'code_' + hashKort_(email);
  const ruw = cache.get(sleutel);
  if (!ruw) throw fout_('Deze code is vervallen. Vraag een nieuwe code aan.', 'vervallen');
  const d = JSON.parse(ruw);
  if (d.h !== hash_(email + '|' + code)) {
    d.p += 1;
    if (d.p >= MAX_POGINGEN) {
      cache.remove(sleutel);
      throw fout_('Te veel foute pogingen. Vraag een nieuwe code aan.', 'vervallen');
    }
    const rest = Math.max(1, Math.floor((d.v - Date.now()) / 1000));
    cache.put(sleutel, JSON.stringify(d), rest);
    const over = MAX_POGINGEN - d.p;
    throw fout_('Deze code klopt niet. Nog ' + over + (over === 1 ? ' poging.' : ' pogingen.'));
  }

  const voornaam = schoon_(v.voornaam, 40);
  const familienaam = schoon_(v.familienaam, 60);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let profiel;
  try {
    const g = gebruikers_();
    profiel = g.perEmail[email];
    const nu = new Date();
    if (!profiel) {
      if (!voornaam || !familienaam) return { ok: false, naamNodig: true };
      schrijfRij_(g.t, {
        'E-mail': email, 'Voornaam': veilig_(voornaam), 'Familienaam': veilig_(familienaam),
        'Eerste aanmelding': nu, 'Laatste aanmelding': nu
      });
      profiel = { email: email, voornaam: voornaam, familienaam: familienaam };
    } else {
      g.t.sh.getRange(profiel.rij, g.t.kol['Laatste aanmelding'] + 1).setValue(nu);
    }
  } finally {
    lock.releaseLock();
  }
  cache.remove(sleutel);
  return { ok: true, token: maakToken_(email, inst.dagen), naam: profiel.voornaam + ' ' + profiel.familienaam };
}

/* ---------- Inschrijven en uitschrijven ---------- */

function apiInschrijven_(v) {
  const email = vereisAanmelding_(v.token);
  const sessieId = String(v.sessieId || '').trim();
  const inst = instellingen_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let sessie, naam;
  try {
    sessie = sessies_().filter(function (s) { return s.id === sessieId; })[0];
    if (!sessie) throw fout_('Deze sessie bestaat niet (meer).');
    if (sessie.status !== 'Gepland') throw fout_('Deze sessie gaat niet door.');
    if (sessie.start <= Date.now()) throw fout_('Deze sessie is al begonnen.');
    const alle = inschrijvingen_();
    const deeln = alle.filter(function (r) { return r.actief && r.sessieId === sessieId; });
    if (deeln.some(function (r) { return r.email === email; })) throw fout_('Je bent al ingeschreven voor deze sessie.');
    if (sessie.max > 0 && deeln.length >= sessie.max) throw fout_('Deze sessie is intussen volzet.', 'volzet');
    const o = opleidingen_().perNaam[sessie.opleiding];
    if (o && o.voorwaardeNaam) {
      const ok = gevolgd_().some(function (g) { return g.email === email && g.opleiding === o.voorwaardeNaam; });
      if (!ok) throw fout_('Je kunt je pas inschrijven als je de opleiding "' + o.voorwaardeNaam + '" gevolgd hebt.', 'voorwaarde');
    }
    const p = gebruikers_().perEmail[email];
    if (!p) throw fout_('Meld je opnieuw aan.', 'aanmelden');
    naam = p.voornaam + ' ' + p.familienaam;
    const t = tabel_(TABS.INSCHRIJVINGEN);
    schrijfRij_(t, {
      'Inschrijving-ID': nieuwId_('I-', alle.map(function (r) { return r.id; }), 4),
      'Sessie-ID': sessieId,
      'Naam': veilig_(naam),
      'E-mail': email,
      'Tijdstip': new Date(),
      'Status': 'Ingeschreven',
      'Toegevoegd door': 'deelnemer'
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  const tot = new Date(sessie.start - inst.termijnUren * 3600000);
  const regels = [
    'Dag ' + naam.split(' ')[0] + ', je bent ingeschreven voor de volgende opleiding:',
    { tabel: sessieTabel_(sessie) },
    'Je kunt je zelf uitschrijven tot ' + langeDatum_(tot) + ' om ' + uur_(tot) + '. Daarna kan dat enkel nog via de lesgever.',
    'In de bijlage vind je een agenda-uitnodiging.'
  ];
  stuurMail_(email, 'Inschrijving bevestigd: ' + sessie.opleiding + ' op ' + korteDatum_(new Date(sessie.start)),
    mailHtml_(inst, 'Inschrijving bevestigd', regels), ics_(sessie, email, false));
  return { ok: true, bericht: 'Je bent ingeschreven. Je krijgt een bevestigingsmail.' };
}

function apiUitschrijven_(v) {
  const email = vereisAanmelding_(v.token);
  const sessieId = String(v.sessieId || '').trim();
  const inst = instellingen_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let sessie, naam;
  try {
    sessie = sessies_().filter(function (s) { return s.id === sessieId; })[0];
    if (!sessie) throw fout_('Deze sessie bestaat niet (meer).');
    const mijn = inschrijvingen_().filter(function (r) {
      return r.actief && r.sessieId === sessieId && r.email === email;
    })[0];
    if (!mijn) throw fout_('Je bent niet ingeschreven voor deze sessie.');
    if (Date.now() > sessie.start - inst.termijnUren * 3600000) {
      throw fout_('Uitschrijven kan tot ' + inst.termijnUren + ' uur voor de start. Neem contact op met de lesgever.', 'termijn');
    }
    const t = tabel_(TABS.INSCHRIJVINGEN);
    t.sh.getRange(mijn.rij, t.kol['Status'] + 1).setValue('Uitgeschreven');
    SpreadsheetApp.flush();
    naam = mijn.naam;
  } finally {
    lock.releaseLock();
  }

  stuurMail_(email, 'Uitschrijving bevestigd: ' + sessie.opleiding + ' op ' + korteDatum_(new Date(sessie.start)),
    mailHtml_(inst, 'Uitschrijving bevestigd', [
      'Dag ' + String(naam).split(' ')[0] + ', je bent uitgeschreven voor de volgende opleiding:',
      { tabel: sessieTabel_(sessie) },
      'Je plaats is vrijgegeven. Met de bijlage verwijder je de afspraak uit je agenda.'
    ]), ics_(sessie, email, true));
  return { ok: true, bericht: 'Je bent uitgeschreven. Je krijgt een bevestigingsmail.' };
}

function vereisAanmelding_(token) {
  const email = token ? controleerToken_(token) : null;
  if (!email) throw fout_('Je aanmelding is verlopen. Meld je opnieuw aan.', 'aanmelden');
  return email;
}

/* ---------- Beleidsteam ---------- */

function interesses_() {
  const t = tabel_(TABS.INTERESSES);
  const lijst = [];
  for (let i = 0; i < t.waarden.length; i++) {
    const naam = String(t.get(i, 'Interesse')).trim();
    if (naam && lijst.every(function (x) { return x.naam !== naam; })) {
      lijst.push({ naam: naam, omschrijving: String(t.get(i, 'Omschrijving')).trim() });
    }
  }
  return lijst;
}

function beleidsteamRij_(t, email) {
  for (let i = 0; i < t.waarden.length; i++) {
    if (normEmail_(t.get(i, 'E-mail')) === email) return i;
  }
  return -1;
}

function splitsInteresses_(tekst) {
  return String(tekst || '').split(/\s*;\s*/).map(function (x) { return x.trim(); }).filter(Boolean);
}

function beleidsteamInfo_(inst, email) {
  let mijn = null;
  if (email) {
    const t = tabel_(TABS.BELEIDSTEAM);
    const i = beleidsteamRij_(t, email);
    if (i >= 0) {
      mijn = {
        interesses: splitsInteresses_(t.get(i, 'Interesses')),
        opmerking: String(t.get(i, 'Opmerking')).replace(/^'/, ''),
        aangemeldOp: t.get(i, 'Aangemeld op') instanceof Date ? t.get(i, 'Aangemeld op').getTime() : null
      };
    }
  }
  return { uitleg: inst.uitlegBeleidsteam, interesses: interesses_(), mijn: mijn };
}

function apiBeleidsteam_(v) {
  const email = vereisAanmelding_(v.token);
  const inst = instellingen_();
  const toegelaten = interesses_().map(function (x) { return x.naam; });
  const gekozen = (Array.isArray(v.interesses) ? v.interesses : [])
    .map(function (x) { return String(x).trim(); })
    .filter(function (x, i, a) { return toegelaten.indexOf(x) >= 0 && a.indexOf(x) === i; });
  if (!gekozen.length) throw fout_('Vink minstens één interesse aan.');
  const opmerking = schoon_(v.opmerking, 500);
  let naam, nieuw;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const p = gebruikers_().perEmail[email];
    if (!p) throw fout_('Meld je opnieuw aan.', 'aanmelden');
    naam = p.voornaam + ' ' + p.familienaam;
    const t = tabel_(TABS.BELEIDSTEAM);
    const i = beleidsteamRij_(t, email);
    const nu = new Date();
    nieuw = i < 0;
    if (nieuw) {
      schrijfRij_(t, {
        'Naam': veilig_(naam), 'E-mail': email, 'Interesses': gekozen.join('; '),
        'Opmerking': veilig_(opmerking), 'Aangemeld op': nu, 'Laatst gewijzigd': nu
      });
    } else {
      const rij = i + 2;
      t.sh.getRange(rij, t.kol['Interesses'] + 1).setValue(gekozen.join('; '));
      t.sh.getRange(rij, t.kol['Opmerking'] + 1).setValue(veilig_(opmerking));
      t.sh.getRange(rij, t.kol['Laatst gewijzigd'] + 1).setValue(nu);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  const regels = [
    'Dag ' + naam.split(' ')[0] + ', ' + (nieuw ? 'bedankt voor je interesse in het beleidsteam van Create Cave.' : 'je aanmelding voor het beleidsteam is bijgewerkt.'),
    { tabel: gekozen.map(function (x, k) { return [k === 0 ? 'Interesses' : '', x]; }) }
  ];
  if (opmerking) regels.push('Je opmerking: ' + opmerking);
  regels.push('Je kunt je keuze altijd aanpassen of intrekken in de app, op het tabblad Beleidsteam.');
  stuurMail_(email, nieuw ? 'Aanmelding beleidsteam ontvangen' : 'Aanmelding beleidsteam bijgewerkt',
    mailHtml_(inst, nieuw ? 'Aanmelding ontvangen' : 'Aanmelding bijgewerkt', regels), null);
  return { ok: true, nieuw: nieuw, interesses: gekozen };
}

function apiBeleidsteamIntrekken_(v) {
  const email = vereisAanmelding_(v.token);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = tabel_(TABS.BELEIDSTEAM);
    const i = beleidsteamRij_(t, email);
    if (i < 0) throw fout_('Er staat geen aanmelding voor het beleidsteam op jouw naam.');
    t.sh.deleteRow(i + 2);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Trigger: bewerkingen door de lesgever                                 */
/* ------------------------------------------------------------------ */

function bijBewerking(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet();
  const naam = sh.getName();
  const r1 = Math.max(2, e.range.getRow());
  const rN = e.range.getLastRow();
  if (rN < 2) return;
  const k1 = e.range.getColumn();
  const kN = e.range.getLastColumn();
  try {
    if (naam === TABS.SESSIES) verwerkSessies_(r1, rN, k1, kN);
    else if (naam === TABS.INSCHRIJVINGEN) verwerkInschrijvingen_(r1, rN, k1, kN);
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
  }
}

function verwerkSessies_(r1, rN, k1, kN) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  const teMailen = [];
  try {
    const t = tabel_(TABS.SESSIES);
    const ids = t.waarden.map(function (r) { return String(r[t.kol['Sessie-ID']]).trim(); });
    const statusKol = t.kol['Status'] + 1;
    const props = PropertiesService.getScriptProperties();
    for (let rij = r1; rij <= rN; rij++) {
      const i = rij - 2;
      if (i >= t.waarden.length) break;
      const opl = String(t.get(i, 'Opleiding')).trim();
      if (!opl) continue;
      let id = ids[i];
      if (!id) {
        id = nieuwId_('S-', ids, 3);
        ids[i] = id;
        t.sh.getRange(rij, t.kol['Sessie-ID'] + 1).setValue(id);
      }
      let status = String(t.get(i, 'Status')).trim();
      if (!status) {
        status = 'Gepland';
        t.sh.getRange(rij, statusKol).setValue(status);
      }
      const statusBewerkt = statusKol >= k1 && statusKol <= kN;
      const sleutel = 'annulering_' + id;
      if (status === 'Geannuleerd' && statusBewerkt && !props.getProperty(sleutel)) {
        props.setProperty(sleutel, String(Date.now()));
        teMailen.push(id);
      } else if (status !== 'Geannuleerd' && props.getProperty(sleutel)) {
        props.deleteProperty(sleutel);
      }
    }
  } finally {
    lock.releaseLock();
  }
  teMailen.forEach(mailAnnulering_);
}

function mailAnnulering_(sessieId) {
  const inst = instellingen_();
  const sessie = sessies_().filter(function (s) { return s.id === sessieId; })[0];
  if (!sessie || sessie.start <= Date.now()) return;
  inschrijvingen_()
    .filter(function (r) { return r.actief && r.sessieId === sessieId && geldigEmail_(r.email); })
    .forEach(function (r) {
      stuurMail_(r.email, 'Geannuleerd: ' + sessie.opleiding + ' op ' + korteDatum_(new Date(sessie.start)),
        mailHtml_(inst, 'Sessie geannuleerd', [
          'Dag ' + String(r.naam).split(' ')[0] + ', de volgende opleiding gaat helaas niet door:',
          { tabel: sessieTabel_(sessie) },
          'Je kunt je in de app inschrijven voor een andere sessie. Met de bijlage verwijder je de afspraak uit je agenda.'
        ]), ics_(sessie, r.email, true));
    });
}

function verwerkInschrijvingen_(r1, rN, k1, kN) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = tabel_(TABS.INSCHRIJVINGEN);
    const ids = t.waarden.map(function (r) { return String(r[t.kol['Inschrijving-ID']]).trim(); });
    const aanwKol = t.kol['Aanwezig'] + 1;
    const aanwezigBewerkt = aanwKol >= k1 && aanwKol <= kN;
    let sessiesPerId = null;
    for (let rij = r1; rij <= rN; rij++) {
      const i = rij - 2;
      if (i >= t.waarden.length) break;
      const sessieId = String(t.get(i, 'Sessie-ID')).trim();
      const email = normEmail_(t.get(i, 'E-mail'));
      if (!sessieId || !email) continue;

      // Manueel toegevoegd door de lesgever: ontbrekende velden aanvullen.
      if (!ids[i]) {
        const id = nieuwId_('I-', ids, 4);
        ids[i] = id;
        t.sh.getRange(rij, t.kol['Inschrijving-ID'] + 1).setValue(id);
        if (!t.get(i, 'Tijdstip')) t.sh.getRange(rij, t.kol['Tijdstip'] + 1).setValue(new Date());
        if (!String(t.get(i, 'Status')).trim()) t.sh.getRange(rij, t.kol['Status'] + 1).setValue('Ingeschreven');
        if (!String(t.get(i, 'Toegevoegd door')).trim()) t.sh.getRange(rij, t.kol['Toegevoegd door'] + 1).setValue('lesgever');
      }

      if (aanwezigBewerkt) {
        if (!sessiesPerId) {
          sessiesPerId = {};
          sessies_().forEach(function (s) { sessiesPerId[s.id] = s; });
        }
        const aanwezig = t.get(i, 'Aanwezig') === true;
        werkHistoriekBij_(String(t.get(i, 'Naam')), email, sessiesPerId[sessieId], sessieId, aanwezig);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

function werkHistoriekBij_(naam, email, sessie, sessieId, aanwezig) {
  const g = tabel_(TABS.GEVOLGD);
  const rijen = [];
  for (let i = 0; i < g.waarden.length; i++) {
    if (String(g.get(i, 'Sessie-ID')).trim() === sessieId && normEmail_(g.get(i, 'E-mail')) === email) rijen.push(i + 2);
  }
  if (aanwezig && rijen.length === 0) {
    schrijfRij_(g, {
      'Naam': veilig_(naam),
      'E-mail': email,
      'Opleiding': sessie ? sessie.opleiding : '',
      'Datum opleiding': sessie ? Utilities.parseDate(sessie.datum, TZ, 'yyyy-MM-dd') : '',
      'Opmerking': sessie ? '' : 'Sessie niet gevonden',
      'Sessie-ID': sessieId,
      'Geregistreerd op': new Date()
    });
  } else if (!aanwezig && rijen.length > 0) {
    rijen.reverse().forEach(function (r) { g.sh.deleteRow(r); });
  }
}

/* ------------------------------------------------------------------ */
/* Gegevens lezen                                                        */
/* ------------------------------------------------------------------ */

function ss_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) {
    const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (!id) throw new Error('Spreadsheet niet gevonden. Voer eerst setup uit.');
    ss = SpreadsheetApp.openById(id);
  }
  return ss;
}

function tabel_(naam) {
  const sh = ss_().getSheetByName(naam);
  if (!sh) throw new Error('Tabblad ontbreekt: ' + naam + '. Voer setup uit.');
  const n = sh.getLastRow();
  const k = Math.max(sh.getLastColumn(), KOP[naam].length);
  const kop = sh.getRange(1, 1, 1, k).getValues()[0].map(function (v) { return String(v).trim(); });
  const kol = {};
  kop.forEach(function (h, i) { if (h && !(h in kol)) kol[h] = i; });
  KOP[naam].forEach(function (h) {
    if (!(h in kol)) throw new Error('Kolom "' + h + '" ontbreekt in tabblad ' + naam + '.');
  });
  let waarden = [], tekst = [];
  if (n > 1) {
    const r = sh.getRange(2, 1, n - 1, k);
    waarden = r.getValues();
    tekst = r.getDisplayValues();
  }
  return {
    sh: sh, kol: kol, breedte: k, waarden: waarden, tekst: tekst,
    get: function (i, h) { return waarden[i][kol[h]]; },
    txt: function (i, h) { return tekst[i][kol[h]]; }
  };
}

/** Een rij telt als leeg als ze enkel lege cellen of niet-aangevinkte selectievakjes bevat. */
function rijGevuld_(rij) {
  return rij.some(function (v) { return v !== '' && v !== false && v !== null; });
}

function schrijfRij_(t, obj) {
  const rij = new Array(t.breedte).fill('');
  Object.keys(obj).forEach(function (h) { rij[t.kol[h]] = obj[h]; });
  // Niet getLastRow(): lege selectievakjes tellen daar als inhoud mee.
  let laatste = -1;
  for (let i = t.waarden.length - 1; i >= 0; i--) {
    if (rijGevuld_(t.waarden[i])) { laatste = i; break; }
  }
  const index = laatste + 1;
  const nr = index + 2;
  t.sh.getRange(nr, 1, 1, t.breedte).setValues([rij]);
  t.waarden[index] = rij;
  t.tekst[index] = rij.map(String);
  return nr;
}

/** Schuift gevulde rijen aaneensluitend naar boven (volgorde blijft behouden). */
function compacteer_(ss, naam) {
  const sh = ss.getSheetByName(naam);
  const n = sh.getLastRow();
  if (n < 2) return 0;
  const k = Math.max(sh.getLastColumn(), KOP[naam].length);
  const bereik = sh.getRange(2, 1, n - 1, k);
  const waarden = bereik.getValues();
  const gevuld = waarden.filter(rijGevuld_);
  let laatste = -1;
  waarden.forEach(function (r, i) { if (rijGevuld_(r)) laatste = i; });
  if (laatste + 1 === gevuld.length) return 0;
  bereik.clearContent();
  if (gevuld.length) sh.getRange(2, 1, gevuld.length, k).setValues(gevuld);
  return gevuld.length;
}

function instellingen_() {
  const t = tabel_(TABS.INSTELLINGEN);
  const m = {};
  for (let i = 0; i < t.waarden.length; i++) m[String(t.get(i, 'Instelling')).trim()] = t.get(i, 'Waarde');
  const tekst = function (k, d) { const s = String(m[k] == null ? '' : m[k]).trim(); return s || d; };
  const getal = function (k, d) { const x = Number(m[k]); return x > 0 ? x : d; };
  return {
    appNaam: tekst('Naam van de app', 'Create Cave – opleidingen'),
    afzender: tekst('Afzendernaam', 'Create Cave'),
    contact: normEmail_(m['Contact e-mail']),
    link: tekst('Link naar de app', ''),
    lesgevers: String(m['Lesgevers'] || '').split(/[,;\s]+/).map(normEmail_).filter(Boolean),
    termijnUren: getal('Uitschrijftermijn (uren)', 24),
    dagen: getal('Geldigheid aanmelding (dagen)', 30),
    codeMinuten: getal('Geldigheid code (minuten)', 10),
    privacy: tekst('Privacytekst', ''),
    uitlegBeleidsteam: tekst('Uitleg beleidsteam', '')
  };
}

function opleidingen_() {
  const t = tabel_(TABS.OPLEIDINGEN);
  const lijst = [];
  for (let i = 0; i < t.waarden.length; i++) {
    const naam = String(t.get(i, 'Naam')).trim();
    if (!naam) continue;
    lijst.push({
      code: String(t.get(i, 'Code')).trim(),
      naam: naam,
      toestel: String(t.get(i, 'Toestel')).trim(),
      niveau: String(t.get(i, 'Niveau')).trim(),
      voorwaardeCode: String(t.get(i, 'Voorwaarde')).trim(),
      beschrijving: String(t.get(i, 'Beschrijving')).trim()
    });
  }
  const perCode = {}, perNaam = {};
  lijst.forEach(function (o) { perCode[o.code] = o; perNaam[o.naam] = o; });
  lijst.forEach(function (o) {
    const v = o.voorwaardeCode ? perCode[o.voorwaardeCode] : null;
    o.voorwaardeNaam = v ? v.naam : '';
  });
  return { lijst: lijst, perNaam: perNaam };
}

function sessies_() {
  const t = tabel_(TABS.SESSIES);
  const lijst = [];
  for (let i = 0; i < t.waarden.length; i++) {
    const id = String(t.get(i, 'Sessie-ID')).trim();
    const opleiding = String(t.get(i, 'Opleiding')).trim();
    if (!id || !opleiding) continue;
    const datum = datumISO_(t.get(i, 'Datum'), t.txt(i, 'Datum'));
    const begin = tijd_(t.get(i, 'Beginuur'), t.txt(i, 'Beginuur'));
    if (!datum || !begin) continue;
    const einde = tijd_(t.get(i, 'Einduur'), t.txt(i, 'Einduur'));
    const start = Utilities.parseDate(datum + ' ' + begin, TZ, 'yyyy-MM-dd HH:mm').getTime();
    let eind = einde ? Utilities.parseDate(datum + ' ' + einde, TZ, 'yyyy-MM-dd HH:mm').getTime() : start;
    if (eind < start) eind = start;
    lijst.push({
      rij: i + 2,
      id: id,
      opleiding: opleiding,
      datum: datum,
      begin: begin,
      einde: einde,
      start: start,
      eind: eind,
      lokaal: String(t.get(i, 'Lokaal')).trim(),
      max: Math.floor(Number(t.get(i, 'Max. deelnemers')) || 0),
      lesgever: String(t.get(i, 'Lesgever')).trim(),
      status: String(t.get(i, 'Status')).trim() || 'Gepland',
      opmerking: String(t.get(i, 'Opmerking')).trim()
    });
  }
  return lijst;
}

function inschrijvingen_() {
  const t = tabel_(TABS.INSCHRIJVINGEN);
  const lijst = [];
  for (let i = 0; i < t.waarden.length; i++) {
    const sessieId = String(t.get(i, 'Sessie-ID')).trim();
    const email = normEmail_(t.get(i, 'E-mail'));
    if (!sessieId || !email) continue;
    const status = String(t.get(i, 'Status')).trim();
    lijst.push({
      rij: i + 2,
      id: String(t.get(i, 'Inschrijving-ID')).trim(),
      sessieId: sessieId,
      naam: String(t.get(i, 'Naam')).trim(),
      email: email,
      actief: status !== 'Uitgeschreven'
    });
  }
  return lijst;
}

function gevolgd_() {
  const t = tabel_(TABS.GEVOLGD);
  const lijst = [];
  for (let i = 0; i < t.waarden.length; i++) {
    const email = normEmail_(t.get(i, 'E-mail'));
    const opleiding = String(t.get(i, 'Opleiding')).trim();
    if (!email || !opleiding) continue;
    lijst.push({
      email: email,
      opleiding: opleiding,
      datum: datumISO_(t.get(i, 'Datum opleiding'), t.txt(i, 'Datum opleiding')),
      sessieId: String(t.get(i, 'Sessie-ID')).trim()
    });
  }
  return lijst;
}

function gebruikers_() {
  const t = tabel_(TABS.GEBRUIKERS);
  const perEmail = {};
  for (let i = 0; i < t.waarden.length; i++) {
    const email = normEmail_(t.get(i, 'E-mail'));
    if (!email) continue;
    perEmail[email] = {
      rij: i + 2,
      email: email,
      voornaam: String(t.get(i, 'Voornaam')).trim(),
      familienaam: String(t.get(i, 'Familienaam')).trim()
    };
  }
  return { t: t, perEmail: perEmail };
}

/* ------------------------------------------------------------------ */
/* Hulpfuncties                                                          */
/* ------------------------------------------------------------------ */

function normEmail_(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}

function geldigEmail_(email) {
  return email.length <= 254 && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i.test(email);
}

/** Verwijdert stuurtekens en overtollige spaties, beperkt de lengte. */
function schoon_(v, max) {
  return String(v == null ? '' : v)
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Voorkomt dat tekst in de spreadsheet als formule gelezen wordt. */
function veilig_(s) {
  s = String(s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function kortNaam_(naam) {
  const delen = String(naam).replace(/^'/, '').trim().split(/\s+/);
  if (delen.length < 2) return delen[0] || '';
  return delen[0] + ' ' + delen[1].charAt(0).toUpperCase() + '.';
}

function datumISO_(waarde, tekst) {
  if (waarde instanceof Date && !isNaN(waarde.getTime())) return Utilities.formatDate(waarde, TZ, 'yyyy-MM-dd');
  const s = String(tekst || waarde || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + pad_(m[2]) + '-' + pad_(m[3]);
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/);
  if (m) return m[3] + '-' + pad_(m[2]) + '-' + pad_(m[1]);
  return '';
}

function tijd_(waarde, tekst) {
  const s = String(tekst || '').trim() || (typeof waarde === 'string' ? waarde.trim() : '');
  let m = s.match(/^(\d{1,2})\s*[:.hu]\s*(\d{2})/i);
  if (m && Number(m[1]) < 24 && Number(m[2]) < 60) return pad_(m[1]) + ':' + m[2];
  m = s.match(/^(\d{1,2})\s*[hu]?$/i);
  if (m && Number(m[1]) < 24) return pad_(m[1]) + ':00';
  return '';
}

function pad_(x) {
  return ('0' + String(x)).slice(-2);
}

function nieuwId_(prefix, bestaande, cijfers) {
  let max = 0;
  bestaande.forEach(function (id) {
    const m = String(id || '').match(/(\d+)$/);
    if (m && String(id).indexOf(prefix) === 0) max = Math.max(max, Number(m[1]));
  });
  return prefix + ('0000000' + (max + 1)).slice(-cijfers);
}

function geheim_() {
  const props = PropertiesService.getScriptProperties();
  let g = props.getProperty('GEHEIM');
  if (!g) {
    g = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('GEHEIM', g);
  }
  return g;
}

function hash_(s) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s + '|' + geheim_(), Utilities.Charset.UTF_8));
}

function hashKort_(s) {
  return hash_(s).replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
}

function genereerCode_() {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now() + geheim_());
  const getal = (((b[0] & 255) << 16) | ((b[1] & 255) << 8) | (b[2] & 255)) % 1000000;
  return ('000000' + getal).slice(-6);
}

function maakToken_(email, dagen) {
  const p = Utilities.base64EncodeWebSafe(email + '|' + (Date.now() + dagen * 86400000), Utilities.Charset.UTF_8);
  return p + '.' + handtekening_(p);
}

function handtekening_(p) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(p, geheim_()));
}

function controleerToken_(token) {
  if (typeof token !== 'string') return null;
  const delen = token.split('.');
  if (delen.length !== 2 || handtekening_(delen[0]) !== delen[1]) return null;
  let inhoud;
  try {
    inhoud = Utilities.newBlob(Utilities.base64DecodeWebSafe(delen[0])).getDataAsString('UTF-8');
  } catch (e) {
    return null;
  }
  const i = inhoud.lastIndexOf('|');
  const email = inhoud.slice(0, i);
  const vervalt = Number(inhoud.slice(i + 1));
  if (!email || !vervalt || vervalt < Date.now()) return null;
  return email;
}

/* ---------- Datums in het Nederlands ---------- */

const DAGEN = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];

function langeDatum_(d) {
  const dag = Number(Utilities.formatDate(d, TZ, 'u')) - 1;
  const maand = Number(Utilities.formatDate(d, TZ, 'M')) - 1;
  return DAGEN[dag] + ' ' + Utilities.formatDate(d, TZ, 'd') + ' ' + MAANDEN[maand] + ' ' + Utilities.formatDate(d, TZ, 'yyyy');
}

function korteDatum_(d) {
  const maand = Number(Utilities.formatDate(d, TZ, 'M')) - 1;
  return Utilities.formatDate(d, TZ, 'd') + ' ' + MAANDEN[maand];
}

function uur_(d) {
  return Utilities.formatDate(d, TZ, 'HH:mm');
}

/* ---------- Mails ---------- */

function sessieTabel_(s) {
  const rijen = [
    ['Opleiding', s.opleiding],
    ['Datum', langeDatum_(new Date(s.start))],
    ['Uur', s.begin + (s.einde ? ' – ' + s.einde : '')]
  ];
  if (s.lokaal) rijen.push(['Lokaal', s.lokaal]);
  if (s.lesgever) rijen.push(['Lesgever', s.lesgever]);
  if (s.opmerking) rijen.push(['Opmerking', s.opmerking]);
  return rijen;
}

function esc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Bouwt een eenvoudige HTML-mail. Een regel is tekst, {code} of {tabel}. */
function mailHtml_(inst, titel, regels) {
  // Huisstijl Thomas More: wit met oranje accent (#FA6533), tekst donkerblauw (#00293D).
  const basis = inst.link ? inst.link.replace(/\/?$/, '/') : '';
  const logo = basis ? '<img src="' + esc_(basis + 'img/thomasmore_logo_oranje.png') + '" width="100" height="40" alt="Thomas More" style="display:block;border:0">' : '';
  let html = '<div style="font-family:Lato,Arial,Helvetica,sans-serif;font-size:15px;color:#00293d;max-width:560px">' +
    '<div style="border-top:6px solid #fa6533;background:#ffffff;padding:16px 20px;border-left:1px solid #e3e5e8;border-right:1px solid #e3e5e8">' +
    '<table role="presentation" style="border-collapse:collapse"><tr>' +
    (logo ? '<td style="padding:0 14px 0 0;border-right:1px solid #d8dbdf">' + logo + '</td>' : '') +
    '<td style="padding:0 0 0 ' + (logo ? '14px' : '0') + ';font-size:16px;font-weight:bold;color:#00293d">' + esc_(inst.appNaam) + '</td>' +
    '</tr></table></div>' +
    '<div style="border:1px solid #e3e5e8;border-top:0;padding:20px;border-radius:0 0 8px 8px;background:#ffffff">' +
    '<h2 style="margin:0 0 12px;font-size:19px;color:#00293d">' + esc_(titel) + '</h2>';
  let tekst = titel + '\n\n';
  regels.forEach(function (r) {
    if (typeof r === 'string') {
      html += '<p style="margin:0 0 12px;line-height:1.5">' + esc_(r) + '</p>';
      tekst += r + '\n\n';
    } else if (r.code) {
      html += '<p style="margin:8px 0 16px;font-size:30px;letter-spacing:6px;font-weight:bold;color:#00293d;background:#fff1eb;border-left:6px solid #fa6533;padding:10px 16px;display:inline-block">' + esc_(r.code) + '</p>';
      tekst += r.code + '\n\n';
    } else if (r.tabel) {
      html += '<table style="border-collapse:collapse;margin:0 0 16px">';
      r.tabel.forEach(function (rij) {
        html += '<tr><td style="padding:4px 16px 4px 0;color:#434951;vertical-align:top">' + esc_(rij[0]) +
          '</td><td style="padding:4px 0;font-weight:bold">' + esc_(rij[1]) + '</td></tr>';
        tekst += rij[0] + ': ' + rij[1] + '\n';
      });
      html += '</table>';
      tekst += '\n';
    }
  });
  if (inst.link) {
    html += '<p style="margin:16px 0 0"><a href="' + esc_(inst.link) + '" style="background:#fa6533;color:#00293d;font-weight:bold;' +
      'padding:10px 22px;border-radius:999px;text-decoration:none;display:inline-block">Open de app</a></p>';
    tekst += 'Open de app: ' + inst.link + '\n';
  }
  if (inst.contact) {
    html += '<p style="margin:20px 0 0;font-size:13px;color:#434951">Vragen? Mail naar ' + esc_(inst.contact) + '.</p>';
    tekst += '\nVragen? Mail naar ' + inst.contact + '.\n';
  }
  html += '</div></div>';
  return { html: html, tekst: tekst };
}

function stuurMail_(aan, onderwerp, inhoud, bijlage) {
  const inst = instellingen_();
  const opties = { to: aan, subject: onderwerp, htmlBody: inhoud.html, body: inhoud.tekst, name: inst.afzender };
  if (inst.contact) opties.replyTo = inst.contact;
  if (bijlage) opties.attachments = [bijlage];
  MailApp.sendEmail(opties);
}

function icsTekst_(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function icsDatum_(ms) {
  return Utilities.formatDate(new Date(ms), 'UTC', "yyyyMMdd'T'HHmmss'Z'");
}

/** Agenda-bestand: een afspraak, of een annulatie van dezelfde afspraak. */
function ics_(s, email, annuleren) {
  const inst = instellingen_();
  const eind = s.eind > s.start ? s.eind : s.start + 3600000;
  const regels = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Create Cave//Inschrijfmodule//NL',
    'CALSCALE:GREGORIAN',
    'METHOD:' + (annuleren ? 'CANCEL' : 'PUBLISH'),
    'BEGIN:VEVENT',
    'UID:' + s.id + '-' + hashKort_(email) + '@createcave',
    'DTSTAMP:' + icsDatum_(Date.now()),
    'DTSTART:' + icsDatum_(s.start),
    'DTEND:' + icsDatum_(eind),
    'SEQUENCE:' + (annuleren ? 1 : 0),
    'STATUS:' + (annuleren ? 'CANCELLED' : 'CONFIRMED'),
    'SUMMARY:' + icsTekst_(inst.afzender + ': ' + s.opleiding),
    'LOCATION:' + icsTekst_(s.lokaal),
    'DESCRIPTION:' + icsTekst_('Opleiding ' + s.opleiding + (s.opmerking ? '. ' + s.opmerking : '')),
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  return Utilities.newBlob(regels.join('\r\n') + '\r\n', 'text/calendar',
    annuleren ? 'annulatie.ics' : 'opleiding.ics');
}
