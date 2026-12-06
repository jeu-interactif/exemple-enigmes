/* Salle multijoueur de démonstration.
   En ligne : serveur MQTT public de test (aucun compte, mais les échanges ne sont pas privés).
   Seul : simulation de tous les rôles sur un seul appareil. */
const Salle = (() => {
  const q = new URLSearchParams(location.search);
  const BROKERS = q.get('broker') ? [q.get('broker')] : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const moi = {id: Math.random().toString(36).slice(2, 10), nom: ''};
  try { moi.nom = localStorage.getItem('exemple-enigmes-nom') || ''; } catch (e) {}
  let cfg = null, client = null, topic = '', code = '', hote = false, solo = false, demarre = false, partie = null;
  const joueurs = new Map();            // id -> nom (ordre d'arrivée)
  const handlers = {};
  const el = () => $('#salle'), jeu = () => $('#jeu');

  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const nouveauCode = () => Array.from({length: 4}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random()*24|0]).join('');

  function init(c) {
    cfg = c; accueil();
    if (q.get('salle')) { entrer(q.get('salle').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4), false); }
  }
  function accueil() {
    el().innerHTML = `<div class="card"><h3>Jouer à plusieurs</h3>
      <p>Ouvre cette énigme sur ${cfg.min || 2} à 3 téléphones (ou un téléphone et un ordinateur). L'un crée la salle, les autres la rejoignent avec le code.</p>
      <label class="note" for="nom" style="display:block;margin:12px 0 6px">Ton prénom</label><input type="text" id="nom" maxlength="16" value="${esc(moi.nom)}" placeholder="Prénom">
      <div class="row"><button class="btn" id="creer" type="button">Créer une salle</button></div>
      <div class="row" style="flex-wrap:nowrap"><input type="text" id="code" maxlength="4" placeholder="Code (4 lettres)" autocapitalize="characters" style="text-transform:uppercase"><button class="btn ghost" id="rejoindre" type="button">Rejoindre</button></div>
      <div class="row"><button class="btn ghost full" id="seul" type="button">Tester seul sur cet appareil (tous les rôles)</button></div>
      <p class="note">Démo : les échanges entre téléphones passent par un serveur public de test, sans compte. Ils ne sont pas privés.</p></div>`;
    $('#creer').onclick = () => entrer(nouveauCode(), true);
    $('#rejoindre').onclick = () => { const c = $('#code').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length === 4) entrer(c, false); else toast('Le code fait 4 lettres'); };
    $('#seul').onclick = () => { solo = true; hote = true; joueurs.clear(); (cfg.soloJoueurs || ['Joueur 1', 'Joueur 2', 'Joueur 3']).forEach((n, i) => joueurs.set('s' + i, n)); demarrer(); };
  }
  function nomSaisi() { const n = ($('#nom') && $('#nom').value.trim()) || moi.nom || 'Joueur'; moi.nom = n.slice(0, 16); try { localStorage.setItem('exemple-enigmes-nom', moi.nom); } catch (e) {} }
  function entrer(c, estHote) {
    nomSaisi(); code = c; hote = estHote; topic = `exemple-enigmes/v1/${cfg.jeu}/${code}`;
    joueurs.clear(); joueurs.set(moi.id, moi.nom);
    attente('Connexion au serveur de test…');
    if (typeof mqtt === 'undefined') { attente('Impossible de charger le module réseau.'); return; }
    connecter(0);
  }
  function connecter(i) {
    if (i >= BROKERS.length) { attente('Impossible de joindre le serveur de test. Vérifie la connexion internet, ou utilise « Tester seul ».'); return; }
    let ok = false;
    try { client = mqtt.connect(BROKERS[i], {clientId: 'exemple_enigmes_' + moi.id + '_' + i, clean: true, connectTimeout: 7000, reconnectPeriod: 2000, keepalive: 30}); }
    catch (e) { connecter(i + 1); return; }
    const t = setTimeout(() => { if (!ok) { try { client.end(true); } catch (e) {} connecter(i + 1); } }, 8000);
    client.on('connect', () => {
      if (!ok) { ok = true; clearTimeout(t); client.subscribe(topic, () => envoyer({t: 'hello', nom: moi.nom, hote})); }
      else envoyer({t: 'hello', nom: moi.nom, hote});
      attente();
    });
    client.on('message', (tp, buf) => { let m; try { m = JSON.parse(buf.toString()); } catch (e) { return; } recevoir(m); });
  }
  function envoyer(m) {
    m.id = moi.id;
    if (solo) { setTimeout(() => recevoir(JSON.parse(JSON.stringify(m))), 0); return; }
    try { client && client.publish(topic, JSON.stringify(m)); } catch (e) {}
  }
  function recevoir(m) {
    const recu = performance.now();
    if (m.t === 'hello') {
      if (m.id !== moi.id) { joueurs.set(m.id, m.nom); envoyer({t: 'here', nom: moi.nom, hote}); if (hote && partie) envoyer({t: 'start', partie}); }
    } else if (m.t === 'here') { if (!joueurs.has(m.id)) joueurs.set(m.id, m.nom); }
    else if (m.t === 'start') { if (!demarre) { partie = m.partie; lancer(); } }
    else if (m.t === 'evt') { (handlers[m.type] || []).forEach(f => f(m.data, m.id, recu)); }
    if (!demarre) attente();
  }
  function attente(msg) {
    if (demarre) return;
    const liste = [...joueurs.values()].map(n => `<li>${esc(n)}</li>`).join('');
    const lien = location.origin + location.pathname + '?salle=' + code;
    el().innerHTML = `<div class="card"><h3>Salle</h3><div class="code-salle">${esc(code)}</div>
      <p class="note" style="text-align:center;margin-top:0">Les autres joueurs ouvrent cette énigme et tapent ce code, ou ouvrent ce lien :<br><span style="user-select:all;word-break:break-all">${esc(lien)}</span></p>
      ${msg ? `<p class="note">${esc(msg)}</p>` : ''}
      <ul class="joueurs">${liste}</ul>
      ${hote ? `<div class="row"><button class="btn full" id="go" type="button" ${joueurs.size < (cfg.min || 2) ? 'disabled' : ''}>Démarrer avec ${joueurs.size} joueur${joueurs.size > 1 ? 's' : ''}</button></div><p class="note">Il faut au moins ${cfg.min || 2} joueurs.</p>` : '<p class="note">En attente que la personne qui a créé la salle démarre la partie…</p>'}</div>`;
    const go = $('#go'); if (go) go.onclick = demarrer;
  }
  function demarrer() {
    const ids = [...joueurs.keys()], seed = Math.random()*1e9|0;
    const roles = {};
    if (cfg.unRoleParJoueur) ids.slice(0, cfg.roles.length).forEach((id, i) => roles[id] = [cfg.roles[i]]);
    else { ids.forEach(id => roles[id] = []); cfg.roles.forEach((r, i) => roles[ids[i % ids.length]].push(r)); }
    if (solo) roles[moi.id] = cfg.unRoleParJoueur ? cfg.roles.slice(0, ids.length) : cfg.roles.slice();
    partie = {seed, roles, noms: Object.fromEntries(joueurs)};
    if (solo) lancer(); else envoyer({t: 'start', partie});
  }
  function lancer() {
    demarre = true;
    const mes = partie.roles[moi.id] || [];
    const api = {
      solo, hote, moi, seed: partie.seed, rnd: mulberry(partie.seed), noms: partie.noms, roles: partie.roles,
      nbJoueurs: Object.keys(partie.roles).filter(k => partie.roles[k].length).length,
      send: (type, data) => envoyer({t: 'evt', type, data}),
      on: (type, f) => (handlers[type] = handlers[type] || []).push(f)
    };
    if (solo) api.nbJoueurs = cfg.unRoleParJoueur ? cfg.roles.length : 1;
    el().innerHTML = `<p class="note">${solo ? 'Mode test : tu vois tous les rôles. Passe de l\'un à l\'autre avec les onglets.' : `Salle ${esc(code)} · ${esc(moi.nom)} · ${api.nbJoueurs} joueurs`}</p>`;
    if (!mes.length) { jeu().innerHTML = '<div class="card"><p>La partie a démarré sans toi (elle était déjà complète).</p></div>'; return; }
    const tabs = mes.length > 1 ? `<div class="onglets">${mes.map((r, i) => `<button type="button" data-i="${i}" class="${i ? '' : 'on'}">${esc(cfg.nomRole ? cfg.nomRole(r) : r)}</button>`).join('')}</div>` : '';
    jeu().innerHTML = tabs + mes.map((r, i) => `<div class="vue" data-i="${i}" ${i ? 'hidden' : ''}></div>`).join('');
    mes.forEach((r, i) => cfg.vueRole(r, jeu().querySelector(`.vue[data-i="${i}"]`), api));
    jeu().querySelectorAll('.onglets button').forEach(b => b.onclick = () => {
      jeu().querySelectorAll('.onglets button').forEach(x => x.classList.toggle('on', x === b));
      jeu().querySelectorAll('.vue').forEach(v => v.hidden = v.dataset.i !== b.dataset.i);
    });
    if (cfg.apres) cfg.apres(api);
  }
  return {init};
})();
