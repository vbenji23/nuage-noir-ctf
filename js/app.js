// Interface du CTF Nuage Noir
(() => {
  const $ = s => document.querySelector(s);
  const E = window.Engine, W = window.WORLD;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- Drapeaux ----------
  const ACTS = [
    { t: 'Acte I — Reconnaissance', s: 'depuis Internet, sans aucun identifiant', f: [
      ['Commentaire oublié', 'Le site vitrine de Stratus Bank en dit plus que prévu à qui lit son code.', 'Un navigateur sait afficher la source d\'une page : essayez le préfixe view-source: dans la barre d\'adresse.'],
      ['Bucket grand ouvert', 'Les fichiers du site vivent dans un bucket S3. Est-il vraiment réservé au CDN ?', 'Sans identifiants, l\'AWS CLI peut faire des requêtes anonymes avec --no-sign-request. Explorez les sous-dossiers (PRE).'],
      ['L\'historique n\'oublie rien', 'Un développeur a « supprimé » des clés de son dépôt public.', 'Clonez le dépôt, entrez dedans (cd), puis git log et git show sur le commit qui a AJOUTÉ le fichier.']
    ] },
    { t: 'Acte II — Pied dans la porte', s: 'avec les clés de dev-ci', f: [
      ['Qui suis-je ?', 'Utilisez les clés récupérées. Les utilisateurs IAM portent parfois des étiquettes (tags).', 'export AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=…, puis aws sts get-caller-identity et aws iam list-user-tags --user-name dev-ci.'],
      ['Politique trop généreuse', 'Que peut faire dev-ci ? Lisez sa politique, dans sa version par défaut.', 'list-attached-user-policies → get-policy (regardez DefaultVersionId) → get-policy-version.'],
      ['Variables bavardes', 'Une fonction serverless garde dans son environnement plus que de la simple configuration.', 'La politique donne lambda:*. Listez les fonctions, puis lisez la configuration de chacune.'],
      ['Sauvegarde oubliée', 'Avant la migration, quelqu\'un a sauvegardé le disque du serveur web.', 'aws ec2 describe-snapshots --owner-ids self']
    ] },
    { t: 'Acte III — Rebond par le serveur', s: 'SSRF et métadonnées d\'instance', f: [
      ['SSRF', 'L\'espace conseiller cache un outil qui va chercher des URL à votre place. Et s\'il interrogeait le service de métadonnées de sa propre instance ?', 'robots.txt mène à l\'outil. Le filtre bloque la CHAÎNE 169.254.169.254, pas l\'adresse : une IPv4 s\'écrit aussi en un seul nombre décimal ou en hexadécimal. Commencez par /latest/user-data.'],
      ['Secrets de prod', 'Les métadonnées livrent les identifiants temporaires du rôle de l\'instance. À vous de les utiliser.', '/latest/meta-data/iam/security-credentials/<rôle>. Les clés ASIA… exigent aussi AWS_SESSION_TOKEN. Ensuite : secretsmanager.']
    ] },
    { t: 'Acte IV — Bris de glace', s: 'élévation de privilèges', f: [
      ['Confiance trop large', 'Parmi les rôles du compte, un rôle d\'urgence fait confiance à beaucoup trop de monde.', 'aws iam list-roles : lisez AssumeRolePolicyDocument. Puis list-role-tags sur le rôle suspect.'],
      ['Le coffre', 'Endossez le rôle d\'urgence et ouvrez le coffre clients.', 'sts assume-role → exportez les 3 valeurs → s3 ls → téléchargez le .enc en local → kms decrypt --ciphertext-blob fileb://… → base64 -d.']
    ] },
    { t: 'Acte V — L\'enquête', s: 'onglets CloudTrail et Remédiation · réponses au format NOIR{réponse}', f: [
      ['Patient zéro', 'Le 13 novembre, la clé de dev-ci a été utilisée depuis l\'extérieur. Quelle adresse IP ? → NOIR{x.x.x.x}', 'Filtrez sur dev-ci. 35.180.12.7 est le runner CI légitime.'],
      ['Aveugler la surveillance', 'Quel appel d\'API a RÉUSSI à couper le trail stratus-trail ? → NOIR{NomDeLAppel}', 'Une tentative a échoué (errorCode), une autre a fonctionné.'],
      ['Porte dérobée', 'Quel utilisateur IAM l\'attaquant a-t-il créé pour revenir plus tard ? → NOIR{nom}', 'Attention : marie.ops a aussi créé un utilisateur la veille, légitimement.'],
      ['La clé de la porte', 'Quel identifiant de clé d\'accès a été généré pour cette porte dérobée ? → NOIR{AKIA…}', 'Ouvrez l\'événement CreateAccessKey concerné et lisez responseElements.'],
      ['Remédiation', 'Validez le rapport de remédiation : un correctif juste pour chaque faille.', 'Un bon correctif traite la cause. Renommer, cacher ou ajouter à une liste noire ne corrige rien.']
    ] }
  ];
  const FLAT = ACTS.flatMap(a => a.f);

  // ---------- Sauvegarde ----------
  const KEY = 'nuage-noir-v1';
  let P = { found: [], hints: [] };
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { P = { found: s.found || [], hints: s.hints || [] }; E.setState(s.engine); } } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...P, engine: E.getState() })); } catch {} };

  // ---------- Mission ----------
  function renderActs() {
    let i = 0;
    $('#acts').innerHTML = ACTS.map(a => `<div class="act"><h2>${a.t} <small>· ${a.s}</small></h2>` + a.f.map(([t, d, h]) => {
      const n = i++, done = P.found.includes(n), sh = P.hints.includes(n);
      return `<div class="card ${done ? 'done' : ''}"><div class="st">${done ? '✅' : '🔒'}</div><div class="bd"><b>${n + 1}. ${esc(t)}</b><p>${esc(d)}</p>${sh ? `<div class="hint">💡 ${esc(h)}</div>` : ''}</div>${!sh && !done ? `<button class="hbtn" data-hint="${n}">Indice</button>` : ''}</div>`;
    }).join('') + '</div>').join('');
    $('#score').textContent = P.found.length;
  }
  $('#acts').addEventListener('click', e => { const h = e.target.dataset.hint; if (h != null) { P.hints.push(+h); save(); renderActs(); } });

  const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
  async function submit(v) {
    const m = $('#flagMsg'); v = v.trim();
    if (!v) return;
    const i = window.NN.hashes.indexOf(await sha(v.toLowerCase()));
    if (i < 0) { m.className = 'bad'; m.textContent = '✗ Drapeau incorrect'; return; }
    if (P.found.includes(i)) { m.className = 'ok'; m.textContent = `Déjà trouvé : « ${FLAT[i][0]} »`; return; }
    P.found.push(i); save(); renderActs();
    m.className = 'ok'; m.textContent = `✓ « ${FLAT[i][0]} » validé !` + (P.found.length === 16 ? ' 🏆 Nuage dissipé : CTF terminé !' : '');
    $('#flagInput').value = '';
  }
  $('#flagForm').addEventListener('submit', e => { e.preventDefault(); submit($('#flagInput').value); });
  // Double clic de confirmation (pas de confirm() : bloqué dans certains cadres)
  let armed = null;
  $('#resetAll').addEventListener('click', e => {
    const b = e.currentTarget;
    if (!armed) { b.textContent = 'Tout effacer ?'; armed = setTimeout(() => { b.textContent = '↺'; armed = null; }, 3000); return; }
    try { localStorage.removeItem(KEY); } catch {}
    location.reload();
  });

  // ---------- Onglets ----------
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === b.dataset.tab));
    if (b.dataset.tab === 'term') $('#tIn').focus();
  }));

  // ---------- Navigateur ----------
  const hist = [];
  function go(url, push = true) {
    $('#bUrl').value = url;
    if (push) hist.push(url);
    const r = E.browse(url), v = $('#bView');
    if (r.apercu) {
      v.innerHTML = `<div class="apercu"><h2>🔗 Aperçu de lien</h2><p>Outil interne pour les conseillers : le serveur va chercher l'URL et en affiche le contenu.</p>
        <form id="apForm"><input id="apUrl" value="${esc(r.target)}" placeholder="http://exemple.fr/page"><button>Aperçu</button></form>
        ${r.result != null ? `<div class="res"><pre>${esc(r.result)}</pre></div>` : ''}</div>`;
      $('#apForm').addEventListener('submit', e => { e.preventDefault(); go('stratusbank.fr/apercu?url=' + encodeURIComponent($('#apUrl').value)); });
    } else if (r.html) v.innerHTML = r.html;
    else v.innerHTML = `<pre>${esc(r.text)}</pre>`;
  }
  $('#bView').addEventListener('click', e => { const g = e.target.dataset.go; if (g) go(g); });
  $('#bForm').addEventListener('submit', e => { e.preventDefault(); go($('#bUrl').value); });
  $('#bGo').addEventListener('click', () => go($('#bUrl').value));
  $('#bBack').addEventListener('click', () => { if (hist.length > 1) { hist.pop(); go(hist[hist.length - 1], false); } });
  go('stratusbank.fr');

  // ---------- Terminal ----------
  const out = $('#tOut'), tin = $('#tIn');
  const cmdHist = []; let hi = 0;
  const promptHtml = () => { const p = E.prompt(); return `<span class="p">pentest@kali</span>:<span>${esc(p.cwd)}</span> <span class="id">[${esc(p.tag)}]</span>$`; };
  const setPrompt = () => $('#tPrompt').innerHTML = promptHtml();
  const print = (html) => { out.insertAdjacentHTML('beforeend', html); out.scrollTop = out.scrollHeight; };
  print(`<span class="cmd">Nuage Noir — poste d'attaque du pentesteur.</span>\nTapez <b>help</b> pour la liste des commandes. ↑/↓ pour l'historique.\n\n`);
  setPrompt();
  $('#tForm').addEventListener('submit', e => {
    e.preventDefault();
    const line = tin.value; tin.value = '';
    if (line.trim()) { cmdHist.push(line); hi = cmdHist.length; }
    print(`${promptHtml()} <span class="cmd">${esc(line)}</span>\n`);
    const t = line.trim();
    if (t === 'clear') { out.innerHTML = ''; }
    else if (t === 'history') print(esc(cmdHist.map((c, i) => `${String(i + 1).padStart(4)}  ${c}`).join('\n')) + '\n');
    else if (t === 'reset-terminal') { E.reset(); print('Terminal réinitialisé (identifiants et fichiers effacés).\n'); }
    else { let r; try { r = E.run(line); } catch (x) { r = 'Erreur interne : ' + x.message; } if (r) print(esc(r) + '\n'); }
    setPrompt(); save();
  });
  tin.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp') { if (hi > 0) tin.value = cmdHist[--hi]; e.preventDefault(); }
    if (e.key === 'ArrowDown') { hi = Math.min(cmdHist.length, hi + 1); tin.value = cmdHist[hi] || ''; e.preventDefault(); }
  });
  $('#term').addEventListener('click', () => { if (!getSelection().toString()) tin.focus(); });

  // ---------- CloudTrail ----------
  const who = e => e.userIdentity.userName || e.userIdentity.arn.split('/').slice(-2).join('/');
  const evs = W.TRAIL.slice().sort((a, b) => a.eventTime.localeCompare(b.eventTime));
  [...new Set(evs.map(e => e.eventName))].sort().forEach(n => $('#fEvent').insertAdjacentHTML('beforeend', `<option>${n}</option>`));
  [...new Set(evs.map(who))].sort().forEach(n => $('#fUser').insertAdjacentHTML('beforeend', `<option>${esc(n)}</option>`));
  function renderTrail() {
    const q = $('#fText').value.toLowerCase(), en = $('#fEvent').value, us = $('#fUser').value, er = $('#fErr').checked;
    $('#tBody').innerHTML = evs.map((e, i) => ({ e, i })).filter(({ e }) =>
      (!q || JSON.stringify(e).toLowerCase().includes(q)) && (!en || e.eventName === en) && (!us || who(e) === us) && (!er || e.errorCode)
    ).map(({ e, i }) => `<tr class="ev ${e.errorCode ? 'err' : ''}" data-i="${i}"><td>${e.eventTime.replace('T', ' ').replace('Z', '')}</td><td>${e.eventName}</td><td>${esc(who(e))}</td><td>${e.sourceIPAddress}</td><td>${e.errorCode || ''}</td></tr>`).join('');
  }
  ['#fText', '#fEvent', '#fUser', '#fErr'].forEach(s => $(s).addEventListener('input', renderTrail));
  $('#tBody').addEventListener('click', e => {
    const tr = e.target.closest('tr.ev'); if (!tr) return;
    const nx = tr.nextElementSibling;
    if (nx && nx.classList.contains('det')) { nx.remove(); return; }
    tr.insertAdjacentHTML('afterend', `<tr class="det"><td colspan="5"><pre>${esc(JSON.stringify(evs[+tr.dataset.i], null, 2))}</pre></td></tr>`);
  });
  renderTrail();

  // ---------- Remédiation ----------
  const FINDINGS = [
    ['Bucket stratus-public-assets lisible par tout Internet', ['Renommer le bucket avec un nom aléatoire, plus dur à deviner', 'Activer le chiffrement côté serveur SSE-S3 sur le bucket', 'Activer « S3 Block Public Access » et servir les fichiers via CloudFront avec un accès d\'origine contrôlé (OAC)']],
    ['Clés de dev-ci exposées dans l\'historique Git', ['Désactiver puis renouveler la clé, ajouter un scan de secrets (ex. gitleaks) en pre-commit et en CI, idéalement remplacer les clés longues par OIDC', 'Réécrire l\'historique Git pour effacer le commit fautif', 'Passer le dépôt en privé']],
    ['SSRF de l\'outil d\'aperçu vers le service de métadonnées', ['Ajouter 2852039166 et 0xa9fea9fe à la liste noire du filtre', 'Imposer IMDSv2 (HttpTokens=required) et n\'autoriser que des destinations sur liste blanche côté application', 'Déplacer l\'outil d\'aperçu sur un autre port']],
    ['Secret de débogage dans les variables de la fonction Lambda', ['Renommer DEBUG_TOKEN en un nom moins explicite', 'Chiffrer la variable avec la clé KMS par défaut sans toucher aux droits de dev-ci', 'Retirer lambda:* à dev-ci (moindre privilège) et lire les secrets depuis Secrets Manager à l\'exécution']],
    ['Rôle stratus-breakglass-admin assumable par tout le compte', ['Restreindre le Principal à un rôle nominatif, exiger le MFA (aws:MultiFactorAuthPresent) et alerter à chaque utilisation', 'Supprimer les tags du rôle', 'Renommer le rôle en quelque chose de discret']],
    ['Snapshot EBS du serveur web partagé publiquement', ['Effacer la description du snapshot', 'Retirer la permission publique createVolume, chiffrer les snapshots et activer le blocage de l\'accès public EBS', 'Copier le snapshot dans une autre région']],
    ['CloudTrail coupé par l\'attaquant (StopLogging)', ['Donner le droit StopLogging uniquement à marie.ops', 'Désactiver CloudTrail hors des heures ouvrées pour réduire le bruit', 'Trail d\'organisation protégé par une SCP + alertes (EventBridge / GuardDuty) sur StopLogging et CreateUser']]
  ];
  $('#rList').innerHTML = FINDINGS.map(([t, o], i) => `<div class="finding"><b>${i + 1}. ${esc(t)}</b>${o.map((x, j) => `<label><input type="radio" name="r${i}" value="${j}"> ${esc(x)}</label>`).join('')}</div>`).join('');
  $('#rCheck').addEventListener('click', async () => {
    const m = $('#rMsg');
    const ans = FINDINGS.map((_, i) => { const c = document.querySelector(`input[name=r${i}]:checked`); return c ? c.value : null; });
    if (ans.includes(null)) { m.className = 'bad'; m.textContent = 'Choisissez un correctif pour chaque constat.'; return; }
    const s = 'nn|' + ans.join('-');
    if (await sha(s) !== window.NN.remHash) { m.className = 'bad'; m.textContent = '✗ Rapport refusé : au moins un correctif traite le symptôme au lieu de la cause.'; return; }
    const k = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
    const f = new TextDecoder().decode(Uint8Array.from(atob(window.NN.remEnc), c => c.charCodeAt(0)).map((b, i) => b ^ k[i % k.length]));
    m.className = 'ok'; m.textContent = '✓ Rapport accepté par le RSSI de Stratus Bank. Drapeau : ' + f;
  });

  renderActs();
})();
