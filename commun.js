/* Outils communs aux exemples d'énigmes */
const $ = (s, r = document) => r.querySelector(s);
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let toastT = null;
function toast(t) {
  let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2800);
}

/* ---- Sons fabriqués en fichiers WAV (marchent aussi dans les navigateurs intégrés) ---- */
const SR = 22050;
function wavURL(d) {
  const n = d.length, buf = new ArrayBuffer(44 + n*2), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n*2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR*2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n*2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i*2, Math.max(-1, Math.min(1, d[i]))*32767, true);
  return URL.createObjectURL(new Blob([buf], {type: 'audio/wav'}));
}
/* notes : [[t0, [fréquences], durée, volume, déclin(s) ou 0 pour un son continu], ...] */
function synthese(total, notes) {
  const d = new Float32Array(Math.floor(total*SR));
  for (const [t0, fs, dur, vol, dec] of notes) {
    const s0 = Math.floor(t0*SR), len = Math.floor(dur*SR);
    for (let k = 0; k < len && s0 + k < d.length; k++) {
      const t = k/SR, a = Math.min(1, t/.008, (dur - t)/.01) * (dec ? Math.exp(-t/dec) : 1);
      let x = 0; for (const f of fs) x += Math.sin(2*Math.PI*f*t);
      d[s0 + k] += vol*a*x/fs.length;
    }
  }
  return d;
}
const SON = {
  get sonnerie() { return this._r || (this._r = wavURL(synthese(2.6, [1318.5, 987.8, 1318.5, 1760, 1318.5, 987.8].map((f, i) => [.05 + i*.17, [f, f*2], .45, .5, .11])))); },
  get ok() { return this._o || (this._o = wavURL(synthese(1.2, [[0, [1046.5], .5, .4, .25], [.12, [1318.5], .5, .4, .25], [.24, [1568], .7, .4, .35]]))); },
  get non() { return this._n || (this._n = wavURL(synthese(.4, [[0, [146, 155], .35, .5, 0]]))); }
};
function jouer(nom) { try { const a = new Audio(SON[nom]); const p = a.play(); if (p && p.catch) p.catch(() => {}); return a; } catch (e) { return null; } }

/* ---- Appel entrant ---- */
const ICON_TEL = '<svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>';
const AVATAR = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8c-12 0-19 10-19 22 0 6 2 11 5 15-6 3-10 8-11 15h50c-1-7-5-12-11-15 3-4 5-9 5-15C51 18 44 8 32 8z" fill="#c9d3cf" opacity=".85"/><ellipse cx="32" cy="31" rx="8.5" ry="11" fill="#1d2523"/></svg>';
/* À appeler depuis un clic : la sonnerie démarre tout de suite (obligatoire sur iPhone). */
function appel({nom = 'Numéro masqué', src, sousTitres = null, insiste = true} = {}) {
  return new Promise(fin => {
    const ov = document.createElement('div'); ov.id = 'appel'; ov.className = 'ringing';
    ov.innerHTML = `<div><div class="ava">${AVATAR}</div><div class="cname">${esc(nom)}</div><div class="csub">Appel entrant…</div><div class="bars" hidden>${'<i></i>'.repeat(18)}</div><div id="csubs"></div></div>
      <div class="ctl"><button class="rb no" aria-label="Refuser"><span>${ICON_TEL}</span>Refuser</button><button class="rb ok" aria-label="Accepter"><span>${ICON_TEL}</span>Accepter</button></div>`;
    document.body.appendChild(ov);
    const ring = new Audio(SON.sonnerie); ring.loop = true;
    let vt = null, timer = null, anim = null, voix = null;
    const sonne = () => { try { ring.currentTime = 0; const p = ring.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} vib([500, 250, 500]); clearInterval(vt); vt = setInterval(() => vib([500, 250, 500]), 2600); };
    const tait = () => { try { ring.pause(); } catch (e) {} clearInterval(vt); vib(0); };
    const ferme = () => { tait(); clearInterval(timer); cancelAnimationFrame(anim); try { voix && voix.pause(); } catch (e) {} ov.remove(); fin(); };
    sonne();
    ov.querySelector('.no').onclick = () => {
      tait();
      if (!insiste) { ferme(); return; }
      ov.querySelector('.csub').textContent = 'Appel refusé… ça rappelle';
      setTimeout(() => { if (ov.isConnected) { ov.querySelector('.csub').textContent = 'Appel entrant… (2e tentative)'; sonne(); } }, 3000);
    };
    ov.querySelector('.ok').onclick = () => {
      tait(); ov.classList.remove('ringing');
      const csub = ov.querySelector('.csub'), bars = [...ov.querySelectorAll('.bars i')], subs = ov.querySelector('#csubs');
      ov.querySelector('.bars').hidden = false;
      ov.querySelector('.ctl').innerHTML = `<button class="rb no" aria-label="Raccrocher"><span>${ICON_TEL}</span>Raccrocher</button>`;
      ov.querySelector('.ctl .no').onclick = ferme;
      const t0 = Date.now(); timer = setInterval(() => { const s = (Date.now() - t0)/1000|0; csub.textContent = String(s/60|0).padStart(2, '0') + ':' + String(s%60).padStart(2, '0'); }, 250);
      voix = new Audio(src);
      voix.onended = () => setTimeout(ferme, 700);
      const p = voix.play(); if (p && p.catch) p.catch(() => { toast('Son bloqué : monte le volume ou ouvre la page dans Chrome / Safari'); });
      const tick = () => {
        const on = !voix.paused;
        bars.forEach((b, i) => { b.style.height = (on ? 10 + Math.random()*40*Math.abs(Math.sin(Date.now()/180 + i)) : 8) + 'px'; });
        if (sousTitres) { const t = voix.currentTime, l = sousTitres.find(x => t >= x[0] - .05 && t <= x[1] + .4); subs.textContent = l ? l[2] : ''; }
        anim = requestAnimationFrame(tick);
      };
      tick();
    };
  });
}

/* ---- Victoire ---- */
function gagne(titre, texte) {
  jouer('ok'); vib([80, 60, 160]);
  const ov = document.createElement('div'); ov.id = 'gagne';
  ov.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h2>${esc(titre)}</h2><p>${esc(texte)}</p><div class="row" style="justify-content:center"><a class="btn" href="index.html">Autres énigmes</a><button class="btn ghost" type="button">Rejouer</button></div></div>`;
  ov.querySelector('button').onclick = () => location.reload();
  document.body.appendChild(ov);
}

/* ---- Cadenas à chiffres ---- */
function cadenas(el, n, bon, onOk, sonTouche) {
  el.classList.add('lock');
  el.innerHTML = `<div class="slots">${'<div class="slot"></div>'.repeat(n)}</div><div class="keys">${[1,2,3,4,5,6,7,8,9].map(k => `<button type="button">${k}</button>`).join('')}<button type="button" data-x="1" aria-label="Effacer">⌫</button><button type="button">0</button><button type="button" data-v="1" aria-label="Valider">OK</button></div>`;
  let code = '';
  const slots = [...el.querySelectorAll('.slot')];
  const show = () => slots.forEach((s, i) => { s.textContent = code[i] || ''; s.classList.toggle('on', i === code.length); });
  const valider = () => {
    if (code.length < n) return;
    if (typeof bon === 'function' ? bon(code) : code === String(bon)) { onOk(code); }
    else { jouer('non'); vib(200); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); setTimeout(() => { code = ''; show(); }, 400); }
  };
  el.querySelectorAll('.keys button').forEach(b => b.onclick = () => {
    if (b.dataset.x) code = code.slice(0, -1);
    else if (b.dataset.v) return valider();
    else if (code.length < n) { code += b.textContent; sonTouche && sonTouche(b.textContent); if (code.length === n) setTimeout(valider, 250); }
    show();
  });
  show();
}

/* ---- Réponse écrite ---- */
function reponse(el, {label = 'Ta réponse', acceptes = [], onOk}) {
  el.innerHTML = `<label class="note" for="rep" style="display:block;margin:0 0 6px">${esc(label)}</label><div class="row" style="margin:0;flex-wrap:nowrap"><input type="text" id="rep" autocomplete="off" autocapitalize="off"><button class="btn" type="button">Valider</button></div>`;
  const inp = el.querySelector('input');
  const go = () => {
    const v = norm(inp.value); if (!v) return;
    if (acceptes.some(a => v.includes(norm(a)))) onOk(inp.value);
    else { jouer('non'); vib(200); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); toast('Ce n\'est pas ça…'); }
  };
  el.querySelector('button').onclick = go;
  inp.onkeydown = e => { if (e.key === 'Enter') go(); };
}

/* ---- Indices progressifs ---- */
function indices(el, liste) {
  let i = 0;
  el.innerHTML = '<div class="hints"></div><button class="btn ghost" type="button">Un indice ?</button>';
  const box = el.querySelector('.hints'), b = el.querySelector('button');
  b.onclick = () => { if (i < liste.length) { const p = document.createElement('p'); p.className = 'note'; p.textContent = `Indice ${i + 1} : ${liste[i]}`; box.appendChild(p); i++; } if (i >= liste.length) b.hidden = true; };
}

/* ---- Autorisation des capteurs de mouvement (iPhone : doit venir d'un clic) ---- */
async function autoriseMouvement() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') return false;
    }
    if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') { try { await DeviceMotionEvent.requestPermission(); } catch (e) {} }
    return true;
  } catch (e) { return false; }
}
