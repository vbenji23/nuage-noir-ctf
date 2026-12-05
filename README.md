# ☁ Nuage Noir — CTF de sécurité cloud

**Nuage Noir** est un CTF jouable entièrement dans le navigateur, sur le thème des **erreurs de configuration cloud** (de type AWS).

*Stratus Bank*, une néobanque fictive, a migré dans le cloud en trois semaines. Le 13 novembre, son coffre clients a été lu en pleine nuit. Vous êtes mandaté·e pour un test d'intrusion autorisé : refaire le chemin de l'attaquant depuis Internet jusqu'au coffre, puis enquêter dans les journaux et proposer des correctifs.

## Jouer

- En ligne : activez GitHub Pages sur la branche `main` (dossier racine) puis ouvrez la page. site est en ligne sur https://vbenji23.github.io/nuage-noir-ctf/
- En local : ouvrez `index.html`, ou lancez `python3 -m http.server` puis http://localhost:8000.

Aucune installation n'est nécessaire et **aucune vraie requête AWS n'est envoyée** : le cloud, le site et l'AWS CLI sont simulés en JavaScript.

## Contenu

16 drapeaux répartis en 5 actes :

| Acte | Thème | Notions |
|---|---|---|
| I | Reconnaissance | code source, bucket S3 public, secrets dans l'historique Git |
| II | Pied dans la porte | énumération IAM, politiques trop larges, variables Lambda, snapshot EBS public |
| III | Rebond par le serveur | SSRF, contournement de filtre, service de métadonnées (IMDSv1) |
| IV | Bris de glace | politique de confiance de rôle, `sts:AssumeRole`, KMS |
| V | L'enquête | analyse CloudTrail, remédiation |

Outils fournis : un **navigateur**, un **terminal** avec un AWS CLI simulé (`help`), une **console CloudTrail** et un **rapport de remédiation**. Chaque drapeau propose un indice.

## Règles

- Format des drapeaux : `NOIR{...}`.
- Les drapeaux sont chiffrés dans le code et validés par empreinte SHA-256. Lire le JavaScript, c'est lire la fin du polar : possible, mais sans intérêt.
- Ni solution ni write-up ne sont publiés.

## Structure

```
index.html      interface
css/style.css   styles
js/data.js      monde fictif (site, IAM, S3, Lambda, CloudTrail…)
js/engine.js    faux AWS CLI, shell et navigateur
js/flags.js     drapeaux chiffrés + empreintes
js/app.js       interface (onglets, terminal, CloudTrail, remédiation)
```

Projet pédagogique de Benjamin Vincenti — Guardia Cybersecurity School. Toutes les entreprises, personnes, clés et adresses sont fictives.
