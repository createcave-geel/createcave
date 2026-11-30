/* Create Cave – inschrijfmodule (webapp) */
(function () {
  'use strict';

  var API = String(window.CREATE_CAVE_API || '').trim();
  var TZ = 'Europe/Brussels';
  var SLEUTEL_TOKEN = 'createcave_token';
  var SLEUTEL_EMAIL = 'createcave_email';

  /* ---------- Opslag in de browser (kan ontbreken of geblokkeerd zijn) ---------- */
  var opslag = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* genegeerd */ } },
    weg: function (k) { try { window.localStorage.removeItem(k); } catch (e) { /* genegeerd */ } }
  };

  var staat = {
    data: null,
    token: opslag.get(SLEUTEL_TOKEN),
    view: 'overzicht',
    filter: 'alle',
    bezig: false,
    geladenOp: 0,
    naAanmelden: null,
    aanmelden: { stap: 'email', email: '', code: '' }
  };

  /* ---------- Hulpfuncties ---------- */
  function $(sel) { return document.querySelector(sel); }

  function el(tag, attrs, kinderen) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'tekst') node.textContent = v;
        else if (k === 'klasse') node.className = v;
        else if (k.indexOf('on') === 0) node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    (kinderen || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  var fmtDag = new Intl.DateTimeFormat('nl-BE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  var fmtDagJaar = new Intl.DateTimeFormat('nl-BE', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  var fmtDatum = new Intl.DateTimeFormat('nl-BE', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' });
  var fmtUur = new Intl.DateTimeFormat('nl-BE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  var fmtJaar = new Intl.DateTimeFormat('nl-BE', { timeZone: TZ, year: 'numeric' });

  function dag(ms) {
    var d = new Date(ms);
    return fmtJaar.format(d) === fmtJaar.format(new Date()) ? fmtDag.format(d) : fmtDagJaar.format(d);
  }
  function uur(ms) { return fmtUur.format(new Date(ms)); }
  function tijdvak(s) { return uur(s.start) + (s.eind > s.start ? '–' + uur(s.eind) : ''); }
  function isoDatum(iso) { return iso ? fmtDatum.format(new Date(iso + 'T12:00:00Z')) : ''; }
  function hoofdletter(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function melding(tekst, soort) {
    var m = $('#melding');
    m.textContent = tekst;
    m.className = 'melding' + (soort === 'fout' ? ' melding-fout' : '');
    m.hidden = false;
    clearTimeout(melding.timer);
    melding.timer = setTimeout(function () { m.hidden = true; }, soort === 'fout' ? 7000 : 4500);
  }

  function apiGeconfigureerd() {
    return /^https?:\/\/.+\/exec$/.test(API);
  }

  /* ---------- Communicatie met het Apps Script ---------- */
  function api(actie, gegevens) {
    var body = { actie: actie };
    Object.keys(gegevens || {}).forEach(function (k) { body[k] = gegevens[k]; });
    if (staat.token && body.token === undefined) body.token = staat.token;
    // Geen extra headers: zo blijft het een "eenvoudig" verzoek zonder CORS-voorcontrole.
    return fetch(API, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' })
      .then(function (r) {
        if (!r.ok) throw new Error('De server antwoordt niet (' + r.status + '). Probeer het later opnieuw.');
        return r.json();
      }, function () {
        throw new Error('Geen verbinding met de server. Controleer je internetverbinding.');
      })
      .then(function (antwoord) {
        if (antwoord && antwoord.ok === false && antwoord.code === 'aanmelden') afmelden(true);
        return antwoord;
      });
  }

  function laad(stil) {
    if (!apiGeconfigureerd()) { render(); return Promise.resolve(); }
    if (!stil && !staat.data) $('#inhoud').replaceChildren(el('p', { klasse: 'laden', tekst: 'Sessies laden…' }));
    return api('sessies').then(function (d) {
      if (!d.ok) throw new Error(d.fout || 'De sessies konden niet geladen worden.');
      if (d.tokenOngeldig) afmelden(true);
      staat.data = d;
      staat.geladenOp = Date.now();
      render();
    }).catch(function (e) {
      if (staat.data) melding(e.message, 'fout');
      else $('#inhoud').replaceChildren(foutBlok(e.message));
    });
  }

  function foutBlok(tekst) {
    return el('div', { klasse: 'leeg' }, [
      el('p', { tekst: tekst }),
      el('button', { klasse: 'knop', type: 'button', tekst: 'Opnieuw proberen', onclick: function () { laad(); } })
    ]);
  }

  /* ---------- Weergave ---------- */
  function render() {
    var d = staat.data;
    var naam = d && d.app && d.app.naam ? d.app.naam : 'Create Cave – opleidingen';
    $('#app-naam').textContent = naam;
    document.title = naam;

    var account = $('#knop-account');
    account.textContent = d && d.gebruiker ? d.gebruiker.naam.split(' ')[0] : 'Aanmelden';
    account.setAttribute('aria-label', d && d.gebruiker ? 'Aangemeld als ' + d.gebruiker.naam : 'Aanmelden');

    document.querySelectorAll('.tab').forEach(function (t) {
      var actief = t.getAttribute('data-view') === staat.view;
      t.classList.toggle('actief', actief);
      if (actief) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });

    var inhoud = $('#inhoud');
    if (!apiGeconfigureerd()) {
      inhoud.replaceChildren(el('div', { klasse: 'leeg' }, [
        el('h2', { tekst: 'De app is nog niet gekoppeld' }),
        el('p', { tekst: 'Vul in het bestand config.js de URL van de Apps Script-webapp in (die eindigt op /exec).' })
      ]));
      return;
    }
    if (!d) return;
    if (staat.view === 'mijn') inhoud.replaceChildren(viewMijn());
    else if (staat.view === 'info') inhoud.replaceChildren(viewInfo());
    else inhoud.replaceChildren(viewOverzicht());
  }

  function viewOverzicht() {
    var d = staat.data;
    var wrap = el('div');
    var filters = el('div', { klasse: 'filters', role: 'group', 'aria-label': 'Filter op opleiding' });
    var opties = [{ naam: 'alle', label: 'Alle' }].concat(d.opleidingen.map(function (o) { return { naam: o.naam, label: o.naam }; }));
    if (staat.filter !== 'alle' && !d.opleidingen.some(function (o) { return o.naam === staat.filter; })) staat.filter = 'alle';
    opties.forEach(function (o) {
      filters.appendChild(el('button', {
        type: 'button',
        klasse: 'chip' + (staat.filter === o.naam ? ' actief' : ''),
        'aria-pressed': staat.filter === o.naam ? 'true' : 'false',
        tekst: o.label,
        onclick: function () { staat.filter = o.naam; render(); }
      }));
    });
    wrap.appendChild(filters);

    var lijst = d.sessies.filter(function (s) { return staat.filter === 'alle' || s.opleiding === staat.filter; });
    if (!lijst.length) {
      wrap.appendChild(el('div', { klasse: 'leeg' }, [
        el('p', { tekst: staat.filter === 'alle' ? 'Er zijn momenteel geen sessies gepland.' : 'Er zijn momenteel geen sessies gepland voor deze opleiding.' })
      ]));
    } else {
      lijst.forEach(function (s) { wrap.appendChild(kaart(s)); });
    }
    wrap.appendChild(el('p', { klasse: 'voet' }, [
      el('button', { type: 'button', klasse: 'link', tekst: 'Vernieuwen', onclick: function () { laad(); } })
    ]));
    return wrap;
  }

  function kaart(s) {
    var d = staat.data;
    var isLesgever = d.gebruiker && d.gebruiker.isLesgever;
    var soort = s.code.indexOf('LC') === 0 ? 'laser' : '3d';
    var procent = s.max > 0 ? Math.min(100, Math.round(s.bezet / s.max * 100)) : 0;
    var bezetTekst = s.max > 0
      ? s.bezet + ' van ' + s.max + (s.max === 1 ? ' plaats' : ' plaatsen') + ' bezet'
      : s.bezet + ' ingeschreven';

    var deelnemers = el('ul', { klasse: 'deelnemers' }, s.deelnemers.map(function (p) {
      return el('li', null, [p.naam, p.email ? el('span', { klasse: 'klein', tekst: ' · ' + p.email }) : null]);
    }));

    var waar = [s.lokaal ? 'Lokaal ' + s.lokaal : '', s.lesgever ? 'Lesgever: ' + s.lesgever : ''].filter(Boolean).join(' · ');

    return el('article', { klasse: 'kaart kaart-' + soort }, [
      el('div', { klasse: 'kaart-kop' }, [
        el('span', { klasse: 'label', tekst: s.toestel || 'Opleiding' }),
        s.niveau ? el('span', { klasse: 'niveau', tekst: s.niveau }) : null,
        s.ingeschreven ? el('span', { klasse: 'badge', tekst: 'Ingeschreven' }) : null
      ]),
      el('h3', { tekst: s.opleiding }),
      el('p', { klasse: 'wanneer', tekst: hoofdletter(dag(s.start)) + ' · ' + tijdvak(s) }),
      waar ? el('p', { klasse: 'waar', tekst: waar }) : null,
      s.opmerking ? el('p', { klasse: 'opmerking', tekst: s.opmerking }) : null,
      el('div', { klasse: 'bezetting' }, [
        s.max > 0 ? el('div', { klasse: 'balk', 'aria-hidden': 'true' }, [el('span', { style: 'width:' + procent + '%' })]) : null,
        el('span', { klasse: 'klein', tekst: bezetTekst })
      ]),
      s.deelnemers.length
        ? el('details', { klasse: 'lijst-deelnemers', open: isLesgever ? true : null }, [
          el('summary', { tekst: 'Ingeschreven (' + s.deelnemers.length + ')' }),
          deelnemers
        ])
        : null,
      acties(s)
    ]);
  }

  function acties(s) {
    var blok = el('div', { klasse: 'acties' });
    if (s.ingeschreven) {
      if (s.kanUitschrijven) {
        blok.appendChild(el('button', {
          type: 'button', klasse: 'knop-tweede', tekst: 'Uitschrijven', disabled: staat.bezig,
          onclick: function () { uitschrijven(s); }
        }));
        blok.appendChild(el('span', { klasse: 'klein', tekst: 'Kan tot ' + dag(s.uitschrijvenTot) + ' ' + uur(s.uitschrijvenTot) }));
      } else {
        blok.appendChild(el('span', { klasse: 'klein', tekst: 'Uitschrijven kan enkel nog via de lesgever.' }));
      }
      return blok;
    }
    if (s.blokkade) {
      blok.appendChild(el('button', { type: 'button', klasse: 'knop', disabled: true, tekst: s.blokkade.code === 'voorwaarde' ? 'Niet beschikbaar' : s.blokkade.tekst }));
      if (s.blokkade.code === 'voorwaarde') blok.appendChild(el('span', { klasse: 'klein', tekst: s.blokkade.tekst }));
      return blok;
    }
    blok.appendChild(el('button', {
      type: 'button', klasse: 'knop', tekst: 'Inschrijven', disabled: staat.bezig,
      onclick: function () { inschrijven(s); }
    }));
    return blok;
  }

  function viewMijn() {
    var d = staat.data;
    if (!d.gebruiker) {
      return el('div', { klasse: 'leeg' }, [
        el('p', { tekst: 'Meld je aan om je inschrijvingen en gevolgde opleidingen te bekijken.' }),
        el('button', { type: 'button', klasse: 'knop', tekst: 'Aanmelden', onclick: function () { openAanmelden(null); } })
      ]);
    }
    var wrap = el('div');
    wrap.appendChild(el('section', { klasse: 'blok' }, [
      el('p', null, ['Aangemeld als ', el('strong', { tekst: d.gebruiker.naam }), el('br'), el('span', { klasse: 'klein', tekst: d.gebruiker.email })]),
      d.gebruiker.isLesgever ? el('p', { klasse: 'klein', tekst: 'Je bent lesgever: je ziet volledige namen en e-mailadressen.' }) : null,
      el('button', { type: 'button', klasse: 'knop-tweede', tekst: 'Afmelden op dit toestel', onclick: function () { afmelden(false); } })
    ]));

    var mijn = d.sessies.filter(function (s) { return s.ingeschreven; });
    wrap.appendChild(el('h2', { tekst: 'Komende inschrijvingen' }));
    if (!mijn.length) wrap.appendChild(el('p', { klasse: 'klein', tekst: 'Je bent voor geen enkele komende sessie ingeschreven.' }));
    mijn.forEach(function (s) { wrap.appendChild(kaart(s)); });

    wrap.appendChild(el('h2', { tekst: 'Gevolgde opleidingen' }));
    if (!d.gebruiker.gevolgd.length) {
      wrap.appendChild(el('p', { klasse: 'klein', tekst: 'Er staan nog geen gevolgde opleidingen op je naam. De lesgever registreert je aanwezigheid na de sessie.' }));
    } else {
      wrap.appendChild(el('ul', { klasse: 'gevolgd' }, d.gebruiker.gevolgd.map(function (g) {
        return el('li', null, [el('strong', { tekst: g.opleiding }), el('span', { klasse: 'klein', tekst: isoDatum(g.datum) })]);
      })));
    }
    return wrap;
  }

  // Toont enkel de voorwaarden die in het tabblad Opleidingen ingevuld zijn.
  function voorwaardenTekst(opleidingen) {
    var met = (opleidingen || []).filter(function (o) { return o.voorwaarde; });
    if (!met.length) return null;
    return el('p', {
      tekst: met.map(function (o) { return 'Voor ' + o.naam + ' moet je eerst ' + o.voorwaarde + ' gevolgd hebben.'; }).join(' ')
    });
  }

  function viewInfo() {
    var d = staat.data;
    var app = d.app || {};
    var kinderen = [
      el('h2', { tekst: 'Zo werkt het' }),
      el('ol', null, [
        el('li', { tekst: 'Kies een sessie in het overzicht en tik op Inschrijven.' }),
        el('li', { tekst: 'Meld je aan met je e-mailadres en de code die je per mail krijgt.' }),
        el('li', { tekst: 'Je krijgt een bevestigingsmail met een agenda-uitnodiging.' }),
        el('li', { tekst: 'Uitschrijven kan zelf tot ' + (app.termijnUren || 24) + ' uur voor de start. Daarna enkel via de lesgever.' })
      ]),
      voorwaardenTekst(d.opleidingen),
      el('h2', { tekst: 'Op je startscherm zetten' }),
      el('p', { tekst: 'iPhone: tik in Safari op Deel en kies "Zet op beginscherm". Android: open het menu van Chrome en kies "Toevoegen aan startscherm".' }),
      el('h2', { tekst: 'Privacy' }),
      el('p', { tekst: app.privacy || '' })
    ];
    if (app.contact) {
      kinderen.push(el('h2', { tekst: 'Contact' }));
      kinderen.push(el('p', null, [el('a', { href: 'mailto:' + app.contact, tekst: app.contact })]));
    }
    kinderen.push(el('p', { klasse: 'klein voet', tekst: 'Versie ' + (d.versie || '') }));
    return el('section', { klasse: 'blok tekst' }, kinderen);
  }

  /* ---------- Bevestigen ---------- */
  function bevestig(tekst, knoptekst) {
    var dlg = $('#dlg-bevestig');
    $('#dlg-bevestig-tekst').textContent = tekst;
    $('#dlg-bevestig-ja').textContent = knoptekst || 'Bevestigen';
    return new Promise(function (ok) {
      dlg.returnValue = '';
      dlg.addEventListener('close', function opSluiten() {
        dlg.removeEventListener('close', opSluiten);
        ok(dlg.returnValue === 'ja');
      });
      dlg.showModal();
    });
  }

  /* ---------- Inschrijven en uitschrijven ---------- */
  function inschrijven(s) {
    if (!staat.token || !staat.data.gebruiker) { openAanmelden(s.id); return; }
    bevestig('Wil je je inschrijven voor ' + s.opleiding + ' op ' + dag(s.start) + ' (' + tijdvak(s) + ')?', 'Inschrijven')
      .then(function (ja) {
        if (!ja) return;
        actie('inschrijven', s.id);
      });
  }

  function uitschrijven(s) {
    bevestig('Wil je je uitschrijven voor ' + s.opleiding + ' op ' + dag(s.start) + '? Je plaats wordt vrijgegeven.', 'Uitschrijven')
      .then(function (ja) {
        if (!ja) return;
        actie('uitschrijven', s.id);
      });
  }

  function actie(naam, sessieId) {
    staat.bezig = true;
    render();
    api(naam, { sessieId: sessieId }).then(function (a) {
      staat.bezig = false;
      if (a.ok) melding(a.bericht || 'Gelukt.');
      else if (a.code === 'aanmelden') { melding(a.fout, 'fout'); openAanmelden(naam === 'inschrijven' ? sessieId : null); }
      else melding(a.fout || 'Dat lukte niet.', 'fout');
      return laad(true);
    }).catch(function (e) {
      staat.bezig = false;
      melding(e.message, 'fout');
      render();
    });
  }

  /* ---------- Aanmelden ---------- */
  var TEKST_KNOP = { email: 'Code sturen', code: 'Aanmelden', naam: 'Opslaan' };

  function toonStap(stap) {
    staat.aanmelden.stap = stap;
    document.querySelectorAll('#form-aanmelden [data-stap]').forEach(function (blok) {
      blok.hidden = blok.getAttribute('data-stap') !== stap;
    });
    $('#knop-verder').textContent = TEKST_KNOP[stap];
    toonFout('');
    var veld = { email: '#in-email', code: '#in-code', naam: '#in-voornaam' }[stap];
    setTimeout(function () { var v = $(veld); if (v) v.focus(); }, 50);
  }

  function toonFout(tekst) {
    var f = $('#fout-aanmelden');
    f.textContent = tekst;
    f.hidden = !tekst;
  }

  function openAanmelden(sessieIdNaAanmelden) {
    staat.naAanmelden = sessieIdNaAanmelden || null;
    $('#in-email').value = opslag.get(SLEUTEL_EMAIL) || '';
    $('#in-code').value = '';
    $('#in-voornaam').value = '';
    $('#in-familienaam').value = '';
    toonStap('email');
    var dlg = $('#dlg-aanmelden');
    if (!dlg.open) dlg.showModal();
  }

  function knopBezig(bezig) {
    var k = $('#knop-verder');
    k.disabled = bezig;
    k.textContent = bezig ? 'Even geduld…' : TEKST_KNOP[staat.aanmelden.stap];
  }

  function vraagCode() {
    var email = $('#in-email').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { toonFout('Vul een geldig e-mailadres in.'); return; }
    knopBezig(true);
    api('vraagCode', { email: email, token: '' }).then(function (a) {
      knopBezig(false);
      if (!a.ok) { toonFout(a.fout); return; }
      staat.aanmelden.email = email;
      opslag.set(SLEUTEL_EMAIL, email);
      $('#tekst-code').textContent = 'We stuurden een code naar ' + email + '. Vul ze hieronder in.';
      toonStap('code');
    }).catch(function (e) { knopBezig(false); toonFout(e.message); });
  }

  function controleerCode(metNaam) {
    var code = $('#in-code').value.replace(/\D/g, '');
    if (code.length !== 6) { toonStap('code'); toonFout('De code bestaat uit 6 cijfers.'); return; }
    var gegevens = { email: staat.aanmelden.email, code: code, token: '' };
    if (metNaam) {
      gegevens.voornaam = $('#in-voornaam').value.trim();
      gegevens.familienaam = $('#in-familienaam').value.trim();
      if (!gegevens.voornaam || !gegevens.familienaam) { toonFout('Vul je voornaam en familienaam in.'); return; }
    }
    knopBezig(true);
    api('controleerCode', gegevens).then(function (a) {
      knopBezig(false);
      if (a.naamNodig) { toonStap('naam'); return; }
      if (!a.ok) {
        if (a.code === 'vervallen') { toonStap('email'); }
        toonFout(a.fout);
        return;
      }
      staat.token = a.token;
      opslag.set(SLEUTEL_TOKEN, a.token);
      $('#dlg-aanmelden').close();
      melding('Je bent aangemeld als ' + a.naam + '.');
      var wacht = staat.naAanmelden;
      staat.naAanmelden = null;
      laad(true).then(function () {
        if (!wacht || !staat.data) return;
        var s = staat.data.sessies.filter(function (x) { return x.id === wacht; })[0];
        if (s && !s.ingeschreven && !s.blokkade) inschrijven(s);
        else if (s && s.blokkade) melding(s.blokkade.tekst, 'fout');
      });
    }).catch(function (e) { knopBezig(false); toonFout(e.message); });
  }

  function afmelden(stil) {
    staat.token = null;
    opslag.weg(SLEUTEL_TOKEN);
    if (!stil) {
      melding('Je bent afgemeld op dit toestel.');
      laad(true);
    }
  }

  /* ---------- Gebeurtenissen ---------- */
  function koppel() {
    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        staat.view = t.getAttribute('data-view');
        render();
        window.scrollTo(0, 0);
      });
    });

    $('#knop-account').addEventListener('click', function () {
      if (staat.data && staat.data.gebruiker) { staat.view = 'mijn'; render(); }
      else openAanmelden(null);
    });

    $('#form-aanmelden').addEventListener('submit', function (e) {
      e.preventDefault();
      var stap = staat.aanmelden.stap;
      if (stap === 'email') vraagCode();
      else if (stap === 'code') controleerCode(false);
      else controleerCode(true);
    });

    $('#knop-annuleer-aanmelden').addEventListener('click', function () {
      staat.naAanmelden = null;
      $('#dlg-aanmelden').close();
    });

    $('#knop-nieuwe-code').addEventListener('click', function () { toonStap('email'); });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && Date.now() - staat.geladenOp > 60000) laad(true);
    });
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* niet kritisch */ });
    });
  }

  koppel();
  laad();
})();
