/* Create Cave – inschrijfmodule (webapp) */
(function () {
  'use strict';

  var API = String(window.CREATE_CAVE_API || '').trim();
  var TZ = 'Europe/Brussels';
  var SLEUTEL_TOKEN = 'createcave_token';
  var SLEUTEL_EMAIL = 'createcave_email';
  var SLEUTEL_BEZIG = 'createcave_aanmelden';   // lopende aanmelding, overleeft het herladen van de pagina
  var SLEUTEL_UITLEG = 'createcave_uitleg_weg';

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
    naAanmeldenBeleidsteam: null,
    bt: null,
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

  /* ---------- Titel: zo groot mogelijk, maar altijd op één lijn ---------- */
  function pasTitelAan() {
    var h = $('#app-naam');
    if (!h) return;
    h.style.fontSize = '';
    var px = parseFloat(getComputedStyle(h).fontSize);
    while (h.scrollWidth > h.clientWidth && px > 14) {
      px -= 0.5;
      h.style.fontSize = px + 'px';
    }
  }
  window.addEventListener('resize', pasTitelAan);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(pasTitelAan);

  /* ---------- Weergave ---------- */
  function render() {
    var d = staat.data;
    var naam = d && d.app && d.app.naam ? d.app.naam : 'Create Cave – opleidingen';
    $('#app-naam').textContent = naam;
    document.title = naam;

    var account = $('#knop-account');
    account.hidden = !(d && d.gebruiker);
    // Ronde knop met initialen, zodat de titel op een gsm op één lijn past.
    var initialen = d && d.gebruiker ? d.gebruiker.naam.split(/\s+/).filter(Boolean).map(function (w) { return w.charAt(0).toUpperCase(); }) : [];
    account.textContent = initialen.length > 1 ? initialen[0] + initialen[initialen.length - 1] : (initialen[0] || '');
    account.setAttribute('aria-label', d && d.gebruiker ? 'Mijn opleidingen van ' + d.gebruiker.naam : '');
    account.title = d && d.gebruiker ? d.gebruiker.naam + ' – mijn opleidingen' : '';
    pasTitelAan();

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
    else if (staat.view === 'beleidsteam') inhoud.replaceChildren(viewBeleidsteam());
    else if (staat.view === 'info') inhoud.replaceChildren(viewInfo());
    else inhoud.replaceChildren(viewOverzicht());
  }

  function uitlegEersteKeer() {
    if (staat.data.gebruiker || opslag.get(SLEUTEL_UITLEG)) return null;
    var blok = el('section', { klasse: 'uitlegblok', 'aria-label': 'Zo schrijf je je in' }, [
      el('h2', { tekst: 'Eerste keer? Zo schrijf je je in' }),
      el('ol', null, [
        el('li', null, ['Kies hieronder een sessie en tik op ', el('strong', { tekst: 'Inschrijven' }), '.']),
        el('li', null, ['Vul je ', el('strong', { tekst: 'e-mailadres' }), ' in.']),
        el('li', null, ['Open je mailbox, zoek de mail van Create Cave en typ de ', el('strong', { tekst: 'code van 6 cijfers' }), ' over. Laat deze pagina ondertussen open.']),
        el('li', null, ['Vul je ', el('strong', { tekst: 'naam' }), ' in. Klaar: je bent ingeschreven en krijgt een bevestigingsmail.'])
      ]),
      el('p', { klasse: 'klein', tekst: 'Daarna blijf je 30 dagen aangemeld op dit toestel: een volgende inschrijving is één tik.' }),
      el('button', { type: 'button', klasse: 'link', tekst: 'Begrepen, verberg deze uitleg', onclick: function () { opslag.set(SLEUTEL_UITLEG, '1'); render(); } })
    ]);
    return blok;
  }

  function viewOverzicht() {
    var d = staat.data;
    var wrap = el('div');
    var uitleg = uitlegEersteKeer();
    if (uitleg) wrap.appendChild(uitleg);
    // Filter per toestel: blijft overzichtelijk, ook als de lesgever veel toestellen toevoegt.
    var filters = el('div', { klasse: 'filters', role: 'group', 'aria-label': 'Filter op toestel' });
    // Enkel toestellen met geplande sessies krijgen een filterknop (de kleur blijft vast per toestel).
    var groepen = toestellen(d).filter(function (g) { return d.sessies.some(function (s) { return groep(s) === g; }); });
    var opties = [{ naam: 'alle', label: 'Alle' }].concat(groepen.map(function (g) { return { naam: g, label: g }; }));
    if (staat.filter !== 'alle' && groepen.indexOf(staat.filter) < 0) staat.filter = 'alle';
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

    var lijst = d.sessies.filter(function (s) { return staat.filter === 'alle' || groep(s) === staat.filter; });
    if (!lijst.length) {
      wrap.appendChild(el('div', { klasse: 'leeg' }, [
        el('p', { tekst: staat.filter === 'alle' ? 'Er zijn momenteel geen sessies gepland.' : 'Er zijn momenteel geen sessies gepland voor dit toestel.' })
      ]));
    } else {
      lijst.forEach(function (s) { wrap.appendChild(kaart(s)); });
    }
    wrap.appendChild(el('p', { klasse: 'voet' }, [
      el('button', { type: 'button', klasse: 'link', tekst: 'Vernieuwen', onclick: function () { laad(); } })
    ]));
    return wrap;
  }

  /* Toestel van een sessie of opleiding; zonder toestel telt de naam van de opleiding. */
  function groep(x) { return (x.toestel || x.opleiding || x.naam || '').trim(); }

  /* Alle toestellen in de volgorde van het tabblad Opleidingen (daarna eventuele andere). */
  function toestellen(d) {
    var uit = [];
    (d.opleidingen || []).concat(d.sessies || []).forEach(function (x) {
      var g = groep(x);
      if (g && uit.indexOf(g) < 0) uit.push(g);
    });
    return uit;
  }

  function kaart(s) {
    var d = staat.data;
    var isLesgever = d.gebruiker && d.gebruiker.isLesgever;
    // Elk toestel krijgt een vaste kleur uit de Thomas More-palet (5 kleuren, daarna opnieuw).
    var soort = 'kleur-' + (Math.max(0, toestellen(d).indexOf(groep(s))) % 5);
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

  /* ---------- Beleidsteam ---------- */
  function btStaat() {
    var b = staat.data.beleidsteam;
    if (!staat.bt) {
      var mijn = b && b.mijn;
      staat.bt = { gekozen: mijn ? mijn.interesses.slice() : [], opmerking: mijn ? mijn.opmerking : '' };
    }
    return staat.bt;
  }

  function viewBeleidsteam() {
    var d = staat.data, b = d.beleidsteam;
    if (!b) return el('div', { klasse: 'leeg' }, [el('p', { tekst: 'Deze functie is binnenkort beschikbaar.' })]);
    var st = btStaat();
    var mijn = d.gebruiker ? b.mijn : null;
    var wrap = el('section', { klasse: 'blok beleidsteam' });
    wrap.appendChild(el('h2', { tekst: 'Word lid van het beleidsteam' }));
    if (b.uitleg) wrap.appendChild(el('p', { tekst: b.uitleg }));
    if (mijn) {
      wrap.appendChild(el('p', { klasse: 'status-ok' }, ['Je bent aangemeld voor het beleidsteam' +
        (mijn.aangemeldOp ? ' sinds ' + fmtDatum.format(new Date(mijn.aangemeldOp)) : '') + '. Je kunt je keuze hieronder aanpassen of je aanmelding intrekken.']));
    }
    if (!b.interesses.length) {
      wrap.appendChild(el('p', { klasse: 'klein', tekst: 'Er zijn momenteel geen interesses om uit te kiezen. Probeer het later opnieuw.' }));
      return wrap;
    }
    wrap.appendChild(el('h3', { tekst: 'Waar heb je interesse in?' }));
    wrap.appendChild(el('p', { klasse: 'klein', tekst: 'Vink één of meer onderwerpen aan.' }));
    var lijst = el('div', { klasse: 'keuzes', role: 'group', 'aria-label': 'Interesses' });
    b.interesses.forEach(function (x, i) {
      var id = 'int-' + i;
      var vak = el('input', { type: 'checkbox', id: id, checked: st.gekozen.indexOf(x.naam) >= 0 ? true : null });
      vak.addEventListener('change', function () {
        var pos = st.gekozen.indexOf(x.naam);
        if (vak.checked && pos < 0) st.gekozen.push(x.naam);
        if (!vak.checked && pos >= 0) st.gekozen.splice(pos, 1);
      });
      lijst.appendChild(el('label', { klasse: 'keuze', for: id }, [vak,
        el('span', null, [el('strong', { tekst: x.naam }), x.omschrijving ? el('span', { klasse: 'klein blok-tekst', tekst: x.omschrijving }) : null])]));
    });
    wrap.appendChild(lijst);
    var opm = el('textarea', { id: 'bt-opmerking', rows: '3', maxlength: '500', placeholder: 'bv. je opleiding, ervaring of wanneer je beschikbaar bent' });
    opm.value = st.opmerking || '';
    opm.addEventListener('input', function () { st.opmerking = opm.value; });
    wrap.appendChild(el('label', { klasse: 'veldlabel', for: 'bt-opmerking', tekst: 'Wil je nog iets kwijt? (optioneel)' }));
    wrap.appendChild(opm);
    wrap.appendChild(el('p', { klasse: 'klein', tekst: d.gebruiker
      ? 'Je meldt je aan als ' + d.gebruiker.naam + ' (' + d.gebruiker.email + ').'
      : 'Na het versturen bevestig je je e-mailadres met een code van 6 cijfers, net zoals bij het inschrijven voor een opleiding.' }));
    var knoppen = el('div', { klasse: 'acties' }, [
      el('button', { type: 'button', klasse: 'knop knop-wit', disabled: staat.bezig, tekst: mijn ? 'Wijzigingen opslaan' : 'Verstuur mijn aanmelding', onclick: verstuurBeleidsteam }),
      mijn ? el('button', { type: 'button', klasse: 'link', disabled: staat.bezig, tekst: 'Aanmelding intrekken', onclick: intrekkenBeleidsteam }) : null
    ]);
    wrap.appendChild(knoppen);
    return wrap;
  }

  function verstuurBeleidsteam() {
    var st = btStaat();
    var gekozen = st.gekozen.slice();
    if (!gekozen.length) { info('Nog niets aangevinkt', ['Vink minstens één onderwerp aan waarvoor je interesse hebt.']); return; }
    var keuze = { interesses: gekozen, opmerking: st.opmerking || '' };
    if (!staat.token || !staat.data.gebruiker) { openAanmelden(null, keuze); return; }
    staat.bezig = true;
    render();
    api('beleidsteam', keuze).then(function (a) {
      staat.bezig = false;
      if (a.ok) {
        staat.bt = null;
        info(a.nieuw ? 'Bedankt voor je interesse!' : 'Je aanmelding is bijgewerkt', [
          'Je aanmelding voor het beleidsteam is goed ontvangen, met deze interesses:',
          el('ul', null, a.interesses.map(function (x) { return el('li', { tekst: x }); })),
          'Je krijgt een bevestigingsmail. Je kunt je keuze hier altijd aanpassen of intrekken.'
        ]);
      } else if (a.code === 'aanmelden') {
        openAanmelden(null, keuze);
      } else {
        info('Dat lukte niet', [a.fout || 'Er liep iets mis. Probeer het opnieuw.']);
      }
      return laad(true);
    }).catch(function (e) {
      staat.bezig = false;
      info('Dat lukte niet', [e.message]);
      render();
    });
  }

  function intrekkenBeleidsteam() {
    bevestig('Wil je je aanmelding voor het beleidsteam intrekken? Je gegevens worden uit de lijst verwijderd.', 'Intrekken')
      .then(function (ja) {
        if (!ja) return;
        staat.bezig = true;
        render();
        api('beleidsteamIntrekken', {}).then(function (a) {
          staat.bezig = false;
          staat.bt = null;
          if (a.ok) melding('Je aanmelding voor het beleidsteam is ingetrokken.');
          else melding(a.fout || 'Dat lukte niet.', 'fout');
          return laad(true);
        }).catch(function (e) { staat.bezig = false; melding(e.message, 'fout'); render(); });
      });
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
  function inschrijven(s, zonderBevestiging) {
    if (!staat.token || !staat.data.gebruiker) { openAanmelden(s); return; }
    if (zonderBevestiging) { actie('inschrijven', s); return; }
    bevestig('Wil je je inschrijven voor ' + s.opleiding + ' op ' + dag(s.start) + ' (' + tijdvak(s) + ')?', 'Inschrijven')
      .then(function (ja) {
        if (!ja) return;
        actie('inschrijven', s);
      });
  }

  function info(titel, regels) {
    var dlg = $('#dlg-info');
    $('#dlg-info-titel').textContent = titel;
    $('#dlg-info-tekst').replaceChildren.apply($('#dlg-info-tekst'), regels.map(function (r) {
      return typeof r === 'string' ? el('p', { tekst: r }) : r;
    }));
    if (!dlg.open) dlg.showModal();
  }

  function toonIngeschreven(s) {
    var waar = s.lokaal ? ', lokaal ' + s.lokaal : '';
    info('Gelukt, je bent ingeschreven!', [
      el('p', null, [el('strong', { tekst: s.opleiding }), el('br'), hoofdletter(dag(s.start)) + ', ' + tijdvak(s) + waar]),
      'Je krijgt zo meteen een bevestigingsmail met een agenda-uitnodiging.',
      'Kun je toch niet komen? Schrijf je dan uit in deze app, uiterlijk ' + dag(s.uitschrijvenTot) + ' om ' + uur(s.uitschrijvenTot) + '.'
    ]);
  }

  function uitschrijven(s) {
    bevestig('Wil je je uitschrijven voor ' + s.opleiding + ' op ' + dag(s.start) + '? Je plaats wordt vrijgegeven.', 'Uitschrijven')
      .then(function (ja) {
        if (!ja) return;
        actie('uitschrijven', s);
      });
  }

  function actie(naam, s) {
    staat.bezig = true;
    render();
    api(naam, { sessieId: s.id }).then(function (a) {
      staat.bezig = false;
      if (a.ok && naam === 'inschrijven') toonIngeschreven(s);
      else if (a.ok) melding(a.bericht || 'Gelukt.');
      else if (a.code === 'aanmelden') { melding(a.fout, 'fout'); openAanmelden(naam === 'inschrijven' ? s : null); }
      else info('Dat lukte niet', [a.fout || 'Er liep iets mis. Probeer het opnieuw.']);
      return laad(true);
    }).catch(function (e) {
      staat.bezig = false;
      melding(e.message, 'fout');
      render();
    });
  }

  /* ---------- Aanmelden ---------- */
  var TEKST_KNOP = { email: 'Stuur mij de code', code: 'Verder', naam: 'Inschrijving afronden' };
  var VOLGORDE = ['email', 'code', 'naam'];

  function toonStap(stap) {
    staat.aanmelden.stap = stap;
    document.querySelectorAll('#form-aanmelden [data-stap]').forEach(function (blok) {
      blok.hidden = blok.getAttribute('data-stap') !== stap;
    });
    document.querySelectorAll('#form-aanmelden [data-voortgang]').forEach(function (li) {
      var i = VOLGORDE.indexOf(li.getAttribute('data-voortgang')), nu = VOLGORDE.indexOf(stap);
      li.className = i < nu ? 'klaar' : (i === nu ? 'huidig' : '');
    });
    var naNaam = staat.naAanmelden ? 'Inschrijving afronden' : (staat.naAanmeldenBeleidsteam ? 'Aanmelding afronden' : 'Aanmelden');
    $('#knop-verder').textContent = stap === 'naam' ? naNaam : TEKST_KNOP[stap];
    $('#dlg-aanmelden-titel').textContent = staat.naAanmelden ? 'Inschrijven' : (staat.naAanmeldenBeleidsteam ? 'Beleidsteam' : 'Aanmelden');
    bewaarVoortgang();
    toonFout('');
    var veld = { email: '#in-email', code: '#in-code', naam: '#in-voornaam' }[stap];
    setTimeout(function () { var v = $(veld); if (v) v.focus(); }, 50);
  }

  function toonFout(tekst) {
    var f = $('#fout-aanmelden');
    f.textContent = tekst;
    f.hidden = !tekst;
  }

  function toonGekozenSessie() {
    var s = staat.naAanmelden, b = staat.naAanmeldenBeleidsteam, p = $('#aanmeld-sessie');
    p.hidden = !s && !b;
    if (s) p.replaceChildren('Je schrijft je in voor ', el('strong', { tekst: s.opleiding }), ' op ' + dag(s.start) + ' (' + tijdvak(s) + ').');
    else if (b) p.replaceChildren('Je meldt je aan voor het ', el('strong', { tekst: 'beleidsteam' }), '. Bevestig eerst je e-mailadres; daarna wordt je aanmelding meteen verstuurd.');
  }

  function openAanmelden(sessie, beleidsteamKeuze) {
    staat.naAanmelden = sessie || null;
    staat.naAanmeldenBeleidsteam = beleidsteamKeuze || null;
    $('#in-email').value = opslag.get(SLEUTEL_EMAIL) || '';
    $('#in-code').value = '';
    $('#in-voornaam').value = '';
    $('#in-familienaam').value = '';
    toonGekozenSessie();
    toonStap('email');
    var dlg = $('#dlg-aanmelden');
    if (!dlg.open) dlg.showModal();
  }

  // Bewaart waar de student zat, zodat hij na het wisselen naar zijn mailapp niet opnieuw moet beginnen.
  function bewaarVoortgang() {
    var a = staat.aanmelden;
    if (a.stap === 'email' || !a.email) { opslag.weg(SLEUTEL_BEZIG); return; }
    opslag.set(SLEUTEL_BEZIG, JSON.stringify({
      stap: a.stap, email: a.email, sessieId: staat.naAanmelden ? staat.naAanmelden.id : null,
      beleidsteam: staat.naAanmeldenBeleidsteam, tijd: Date.now()
    }));
  }

  function herstelVoortgang() {
    var ruw = opslag.get(SLEUTEL_BEZIG);
    if (!ruw || staat.token) return;
    var v;
    try { v = JSON.parse(ruw); } catch (e) { opslag.weg(SLEUTEL_BEZIG); return; }
    if (!v || !v.email || Date.now() - v.tijd > 10 * 60000) { opslag.weg(SLEUTEL_BEZIG); return; }
    var s = v.sessieId && staat.data ? staat.data.sessies.filter(function (x) { return x.id === v.sessieId; })[0] : null;
    staat.naAanmelden = s || null;
    staat.naAanmeldenBeleidsteam = v.beleidsteam || null;
    if (v.beleidsteam) staat.view = 'beleidsteam';
    staat.aanmelden.email = v.email;
    $('#in-email').value = v.email;
    $('#tekst-code').textContent = 'We stuurden een mail naar ' + v.email + '.';
    toonGekozenSessie();
    toonStap(v.stap === 'naam' ? 'code' : v.stap);
    var dlg = $('#dlg-aanmelden');
    if (!dlg.open) dlg.showModal();
  }

  function sluitAanmelden() {
    staat.naAanmelden = null;
    staat.naAanmeldenBeleidsteam = null;
    staat.aanmelden = { stap: 'email', email: '', code: '' };
    opslag.weg(SLEUTEL_BEZIG);
    var dlg = $('#dlg-aanmelden');
    if (dlg.open) dlg.close();
  }

  function knopBezig(bezig) {
    var k = $('#knop-verder');
    k.disabled = bezig;
    if (bezig) k.textContent = 'Even geduld…';
    else toonStap(staat.aanmelden.stap);
  }

  function vraagCode() {
    var email = $('#in-email').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { toonFout('Vul een geldig e-mailadres in.'); return; }
    var opnieuw = staat.aanmelden.stap === 'code';
    knopBezig(true);
    api('vraagCode', { email: email, token: '' }).then(function (a) {
      knopBezig(false);
      if (!a.ok) { toonFout(a.fout); return; }
      staat.aanmelden.email = email;
      opslag.set(SLEUTEL_EMAIL, email);
      $('#tekst-code').replaceChildren(opnieuw ? 'We stuurden een nieuwe mail naar ' : 'We stuurden een mail naar ', el('strong', { tekst: email }), '.' + (opnieuw ? ' Gebruik de code uit de nieuwste mail.' : ''));
      toonStap('code');
    }).catch(function (e) { knopBezig(false); toonFout(e.message); });
  }

  function controleerCode(metNaam) {
    var code = $('#in-code').value.replace(/\D/g, '');
    if (code.length !== 6) { toonStap('code'); toonFout('De code bestaat uit precies 6 cijfers. Kijk ze nog eens na in de mail.'); return; }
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
        if (a.code === 'vervallen') { toonStap('email'); toonFout(a.fout + ' Tik op "Stuur mij de code".'); return; }
        toonFout(a.fout);
        return;
      }
      staat.token = a.token;
      opslag.set(SLEUTEL_TOKEN, a.token);
      var wacht = staat.naAanmelden, btWacht = staat.naAanmeldenBeleidsteam;
      sluitAanmelden();
      if (!wacht && !btWacht) melding('Je bent aangemeld als ' + a.naam + '.');
      staat.bt = btWacht ? { gekozen: btWacht.interesses.slice(), opmerking: btWacht.opmerking || '' } : null;
      laad(true).then(function () {
        if (btWacht && staat.data) { verstuurBeleidsteam(); return; }
        if (!wacht || !staat.data) return;
        var s = staat.data.sessies.filter(function (x) { return x.id === wacht.id; })[0];
        if (!s) info('Deze sessie is niet meer beschikbaar', ['Ze is intussen voorbij of geannuleerd. Kies een andere sessie in het overzicht.']);
        else if (s.ingeschreven) toonIngeschreven(s);
        else if (s.blokkade) info('Inschrijven lukt niet', [s.blokkade.code === 'volzet' ? 'Deze sessie is intussen volzet. Kies een andere sessie in het overzicht.' : s.blokkade.tekst]);
        else inschrijven(s, true);
      });
    }).catch(function (e) { knopBezig(false); toonFout(e.message); });
  }

  function afmelden(stil) {
    staat.token = null;
    staat.bt = null;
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
      staat.view = 'mijn';
      render();
    });

    $('#form-aanmelden').addEventListener('submit', function (e) {
      e.preventDefault();
      var stap = staat.aanmelden.stap;
      if (stap === 'email') vraagCode();
      else if (stap === 'code') controleerCode(false);
      else controleerCode(true);
    });

    $('#knop-annuleer-aanmelden').addEventListener('click', sluitAanmelden);
    $('#dlg-aanmelden').addEventListener('cancel', function (e) { e.preventDefault(); sluitAanmelden(); });

    // Nieuwe code: meteen opnieuw versturen naar hetzelfde adres.
    $('#knop-nieuwe-code').addEventListener('click', function () {
      $('#in-code').value = '';
      vraagCode();
    });
    $('#knop-ander-adres').addEventListener('click', function () {
      $('#in-code').value = '';
      toonStap('email');
    });

    // Een geplakte code met spaties of tekst errond wordt opgekuist; bij 6 cijfers gaat het vanzelf verder.
    $('#in-code').addEventListener('input', function () {
      var cijfers = this.value.replace(/\D/g, '').slice(0, 6);
      if (this.value !== cijfers) this.value = cijfers;
      if (cijfers.length === 6 && staat.aanmelden.stap === 'code' && !$('#knop-verder').disabled) controleerCode(false);
    });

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
  laad().then(herstelVoortgang);
})();
