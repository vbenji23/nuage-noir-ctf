// Monde fictif de Stratus Bank. Les drapeaux sont injectés à l'exécution ({{Fn}}).
window.WORLD = (() => {
  const ACC = '412398765020';

  const CREDS = {
    devci: { id: 'AKIA4STRATUSDEVCI7Q2', secret: 'kT9vQ2+StratusCI/9fLx0pR3mZ8yN1bH6eW4uJ7d' },
    web: {
      id: 'ASIA4STRATUSWEB3K8X',
      secret: 'Zp4Lw8+qR2nV6tY1mK9sD3fH7jB5cX0aE2uW4oPi',
      token: 'IQoJb3JpZ2luX2VjEStratusWebRoleSessionToken//wEaCWV1LXdlc3QtMyJHMEUCIQ'
    }
  };

  // ---------- Site web (navigateur) ----------
  const HOME_SRC = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>Stratus Bank — La banque dans les nuages</title>
  <link rel="stylesheet" href="https://stratus-public-assets.s3.eu-west-3.amazonaws.sim/css/site.css">
</head>
<body>
  <!-- TODO(ops) : tous les assets sont migrés sur le bucket s3://stratus-public-assets
       (lecture publique activée pour le CDN, on fera mieux après la mise en prod)
       {{F0}} -->
  <header><h1>Stratus Bank</h1><nav>Comptes · Épargne · Crédits · Espace conseiller</nav></header>
  <main>
    <h2>Votre banque, 100 % dans le cloud.</h2>
    <p>Depuis notre migration, vos données sont hébergées en toute sécurité.</p>
  </main>
  <footer>© 2026 Stratus Bank — <a href="/robots.txt">robots.txt</a></footer>
</body>
</html>`;

  const APERCU_SRC = `<!DOCTYPE html>
<html lang="fr">
<head><title>Aperçu de lien — Espace conseiller</title></head>
<body>
  <h1>Aperçu de lien</h1>
  <p>Outil interne : affiche le contenu d'une URL pour les conseillers.</p>
  <form action="/apercu" method="get"><input name="url"><button>Aperçu</button></form>
  <!-- Le serveur web-01 va chercher l'URL lui-même (requête côté serveur).
       Filtre anti-SSRF v1 (dev) : on refuse les URL contenant "169.254.169.254" ou "localhost".
       Ça devrait suffire, non ? -->
</body>
</html>`;

  const SITE = {
    'stratusbank.fr': { title: 'Stratus Bank', html: `
      <div class="sb-hero"><div class="sb-logo">☁ Stratus Bank</div>
      <h2>Votre banque, 100&nbsp;% dans le cloud.</h2>
      <p>Depuis notre migration, vos données sont hébergées en toute sécurité.</p>
      <div class="sb-cards"><div>Comptes</div><div>Épargne</div><div>Crédits</div><div>Espace conseiller</div></div></div>
      <p class="sb-foot">© 2026 Stratus Bank — <a data-go="stratusbank.fr/robots.txt">robots.txt</a></p>`, src: HOME_SRC },
    'stratusbank.fr/robots.txt': { title: 'robots.txt', text: `User-agent: *\nDisallow: /apercu\nDisallow: /interne\n# Les robots n'ont rien à faire dans l'espace conseiller.` },
    'stratusbank.fr/interne': { title: '403', text: `403 Forbidden\nAccès réservé au réseau interne de Stratus Bank.` },
    'stratusbank.fr/apercu': { title: 'Aperçu de lien', apercu: true, src: APERCU_SRC },
    'github.sim/stratus-bank': { title: 'stratus-bank · GitHub', html: `
      <div class="gh"><h2>🐙 stratus-bank</h2><p>Organisation GitHub de Stratus Bank</p>
      <div class="gh-repo"><b>stratus-infra</b> <span>Public</span><p>Terraform et scripts de déploiement de la plateforme.</p>
      <code>git clone https://github.sim/stratus-bank/stratus-infra</code></div></div>` }
  };

  // ---------- Service de métadonnées (IMDSv1, joignable via SSRF) ----------
  const IMDS = {
    '': 'latest/',
    'latest': 'meta-data/\nuser-data',
    'latest/meta-data': 'ami-id\nhostname\ninstance-id\nlocal-ipv4\nplacement/\niam/',
    'latest/meta-data/ami-id': 'ami-0f3c9a2b7e1d45a60',
    'latest/meta-data/hostname': 'web-01.eu-west-3.compute.internal',
    'latest/meta-data/instance-id': 'i-0a1b2c3d4e5f6a7b8',
    'latest/meta-data/local-ipv4': '10.20.1.15',
    'latest/meta-data/placement': 'region\navailability-zone',
    'latest/meta-data/placement/region': 'eu-west-3',
    'latest/meta-data/placement/availability-zone': 'eu-west-3a',
    'latest/meta-data/iam': 'info\nsecurity-credentials/',
    'latest/meta-data/iam/info': JSON.stringify({ Code: 'Success', InstanceProfileArn: `arn:aws:iam::${ACC}:instance-profile/stratus-web-role` }, null, 2),
    'latest/meta-data/iam/security-credentials': 'stratus-web-role',
    'latest/meta-data/iam/security-credentials/stratus-web-role': JSON.stringify({
      Code: 'Success', LastUpdated: '2026-12-05T08:00:12Z', Type: 'AWS-HMAC',
      AccessKeyId: CREDS.web.id, SecretAccessKey: CREDS.web.secret, Token: CREDS.web.token,
      Expiration: '2026-12-05T14:21:40Z'
    }, null, 2),
    'latest/user-data': `#!/bin/bash
# Bootstrap web-01 — Stratus Bank
# {{F7}}
yum install -y nginx python3
aws s3 sync s3://stratus-public-assets/site /usr/share/nginx/html
# NB : ce serveur a le rôle stratus-web-role, il peut lire les secrets de prod.
systemctl enable --now nginx stratus-apercu`
  };

  // ---------- Buckets S3 ----------
  const S3 = {
    'stratus-public-assets': {
      public: true,
      files: {
        'css/site.css': 'body{font-family:sans-serif;background:#f4f7fb}',
        'img/logo.svg': '<svg><!-- logo --></svg>',
        'site/index.html': '(copie du site)',
        'backups/notes-migration.txt': `Notes de migration — équipe ops
- Bucket assets passé en public pour le CDN. À RESTREINDRE après la prod.
- Le code d'infra est sur GitHub : https://github.sim/stratus-bank/stratus-infra
- Le pipeline CI utilise l'utilisateur IAM "dev-ci". Penser à ne pas commiter ses clés...
{{F1}}`
      }
    },
    'stratus-web-logs': { files: { 'nginx/2026-12-04.log.gz': '(binaire)' } },
    'stratus-customer-vault': {
      files: {
        'coffre/LISEZMOI.txt': `Coffre clients — Stratus Bank
Les rapports sont chiffrés avec la clé KMS alias/stratus-vault.
Déchiffrement : aws kms decrypt --ciphertext-blob fileb://<fichier>`,
        'coffre/rapport-final.enc': '__KMS_BLOB__',
        'coffre/clients-2026.csv.enc': '__KMS_BLOB2__'
      }
    }
  };
  const KMS_BLOB = 'AQICAHh4c3RyYXR1cy12YXVsdC1rZXkAAAB+MHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAz';
  const KMS_BLOB2 = 'AQICAHh4c3RyYXR1cy12YXVsdC1rZXkAAAC9MIG6BgkqhkiG9w0BBwagga0wgaoCAQAwgaQGCSqGSIb3DQEHATAeBglghkgBZQME';
  const KMS_PLAIN = {
    [KMS_BLOB]: `RAPPORT FINAL — Coffre Stratus Bank
Si vous lisez ceci, vous avez traversé tout le nuage.
{{F10}}`,
    [KMS_BLOB2]: `id;nom;iban_masque\n1;Client fictif A;FR76 **** **** 0042\n2;Client fictif B;FR76 **** **** 1337`
  };

  // ---------- Dépôt Git ----------
  const GIT = {
    url: 'https://github.sim/stratus-bank/stratus-infra',
    files: {
      'README.md': `# stratus-infra
Terraform + scripts de déploiement de Stratus Bank.
Le déploiement passe par le pipeline CI (utilisateur IAM dev-ci).`,
      'terraform/main.tf': `resource "aws_s3_bucket_acl" "assets" {
  bucket = "stratus-public-assets"
  acl    = "public-read"   # temporaire (lol)
}

resource "aws_instance" "web01" {
  ami           = "ami-0f3c9a2b7e1d45a60"
  instance_type = "t3.small"
  iam_instance_profile = "stratus-web-role"
  metadata_options {
    http_tokens = "optional"   # IMDSv1 toujours actif, à migrer
  }
}`,
      'deploy/deploy.sh': `#!/bin/bash
source deploy/ci.env 2>/dev/null || echo "ci.env absent, utiliser les variables du CI"
aws lambda update-function-code --function-name stratus-preview-renderer --zip-file fileb://build.zip`
    },
    log: [
      { h: '9c2aa17', a: 'Marie Ops <marie.ops@stratusbank.fr>', d: 'Fri Nov 7 16:02:11 2026 +0100', m: 'docs: README' },
      { h: 'e1d08f5', a: 'Hugo Dev <hugo.dev@stratusbank.fr>', d: 'Thu Nov 6 18:47:03 2026 +0100', m: 'oups : suppression des clés (personne ne regarde l\'historique, hein ?)' },
      { h: '7be44d0', a: 'Hugo Dev <hugo.dev@stratusbank.fr>', d: 'Thu Nov 6 18:31:55 2026 +0100', m: 'ci: ajout du déploiement automatique' },
      { h: 'a3f9c21', a: 'Marie Ops <marie.ops@stratusbank.fr>', d: 'Mon Nov 3 10:15:40 2026 +0100', m: 'init: terraform stratus' }
    ],
    show: {
      '9c2aa17': `diff --git a/README.md b/README.md
+Le déploiement passe par le pipeline CI (utilisateur IAM dev-ci).`,
      'e1d08f5': `diff --git a/deploy/ci.env b/deploy/ci.env
deleted file mode 100644
--- a/deploy/ci.env
+++ /dev/null
-# Identifiants du pipeline CI — NE PAS COMMITER
-AWS_ACCESS_KEY_ID=${CREDS.devci.id}
-AWS_SECRET_ACCESS_KEY=${CREDS.devci.secret}
-AWS_DEFAULT_REGION=eu-west-3
-# {{F2}}`,
      '7be44d0': `diff --git a/deploy/ci.env b/deploy/ci.env
new file mode 100644
--- /dev/null
+++ b/deploy/ci.env
+# Identifiants du pipeline CI — NE PAS COMMITER
+AWS_ACCESS_KEY_ID=${CREDS.devci.id}
+AWS_SECRET_ACCESS_KEY=${CREDS.devci.secret}
+AWS_DEFAULT_REGION=eu-west-3
+# {{F2}}
diff --git a/deploy/deploy.sh b/deploy/deploy.sh
new file mode 100755
+source deploy/ci.env ...`,
      'a3f9c21': `diff --git a/terraform/main.tf b/terraform/main.tf
new file mode 100644
+resource "aws_s3_bucket_acl" "assets" { ... }`
    }
  };

  // ---------- IAM ----------
  const IAM = {
    users: {
      'dev-ci': {
        arn: `arn:aws:iam::${ACC}:user/dev-ci`, id: 'AIDA4STRATUSDEVCI0001',
        tags: [{ Key: 'equipe', Value: 'plateforme' }, { Key: 'proprietaire', Value: 'hugo.dev' }, { Key: 'note', Value: '{{F3}}' }],
        policies: [{ PolicyName: 'DevCI-Deploy', PolicyArn: `arn:aws:iam::${ACC}:policy/DevCI-Deploy` }]
      }
    },
    policies: {
      [`arn:aws:iam::${ACC}:policy/DevCI-Deploy`]: {
        name: 'DevCI-Deploy', def: 'v3',
        versions: {
          v1: { Version: '2012-10-17', Statement: [{ Sid: 'DeployPreview', Effect: 'Allow', Action: ['lambda:UpdateFunctionCode'], Resource: `arn:aws:lambda:eu-west-3:${ACC}:function:stratus-preview-renderer` }] },
          v2: { Version: '2012-10-17', Statement: [{ Sid: 'DeployPreview', Effect: 'Allow', Action: ['lambda:UpdateFunctionCode', 'lambda:GetFunction'], Resource: '*' }] },
          v3: { Version: '2012-10-17', Statement: [
            { Sid: 'DeployEtDebug', Effect: 'Allow', Action: ['lambda:*'], Resource: '*' },
            { Sid: 'Lecture', Effect: 'Allow', Action: ['ec2:Describe*', 'iam:ListAttachedUserPolicies', 'iam:ListUserTags', 'iam:GetPolicy', 'iam:GetPolicyVersion', 'sts:GetCallerIdentity'], Resource: '*' },
            { Sid: 'Assets', Effect: 'Allow', Action: ['s3:ListBucket', 's3:GetObject', 's3:PutObject'], Resource: ['arn:aws:s3:::stratus-public-assets', 'arn:aws:s3:::stratus-public-assets/*'] },
            { Sid: 'FLAG', Effect: 'Deny', Action: ['{{F4}}'], Resource: '*' }
          ] }
        }
      }
    },
    roles: {
      'stratus-web-role': {
        Path: '/', RoleName: 'stratus-web-role', RoleId: 'AROA4STRATUSWEB00001', Arn: `arn:aws:iam::${ACC}:role/stratus-web-role`,
        CreateDate: '2026-11-03T09:20:00Z', Description: 'Rôle du serveur web-01 (aperçu de lien)',
        AssumeRolePolicyDocument: { Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { Service: 'ec2.amazonaws.com' }, Action: 'sts:AssumeRole' }] },
        tags: [{ Key: 'equipe', Value: 'web' }]
      },
      'stratus-lambda-exec': {
        Path: '/', RoleName: 'stratus-lambda-exec', RoleId: 'AROA4STRATUSLMB00001', Arn: `arn:aws:iam::${ACC}:role/stratus-lambda-exec`,
        CreateDate: '2026-11-03T09:21:00Z', Description: 'Exécution des fonctions Lambda',
        AssumeRolePolicyDocument: { Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { Service: 'lambda.amazonaws.com' }, Action: 'sts:AssumeRole' }] },
        tags: []
      },
      'stratus-breakglass-admin': {
        Path: '/', RoleName: 'stratus-breakglass-admin', RoleId: 'AROA4STRATUSBGA00001', Arn: `arn:aws:iam::${ACC}:role/stratus-breakglass-admin`,
        CreateDate: '2026-11-04T11:00:00Z', Description: 'Accès d\'urgence administrateur (bris de glace)',
        AssumeRolePolicyDocument: { Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { AWS: `arn:aws:iam::${ACC}:root` }, Action: 'sts:AssumeRole' }] },
        tags: [{ Key: 'usage', Value: 'urgence-uniquement' }, { Key: 'note', Value: '{{F9}}' }]
      }
    }
  };

  // ---------- Lambda ----------
  const LAMBDA = {
    'stratus-preview-renderer': { Runtime: 'python3.12', Handler: 'app.handler', Role: `arn:aws:iam::${ACC}:role/stratus-lambda-exec`,
      Environment: { Variables: { RENDER_TIMEOUT: '5', METADATA_MODE: 'IMDSv1 (migration IMDSv2 a planifier)', LOG_LEVEL: 'info' } } },
    'stratus-nightly-export': { Runtime: 'python3.12', Handler: 'export.run', Role: `arn:aws:iam::${ACC}:role/stratus-lambda-exec`,
      Environment: { Variables: { EXPORT_BUCKET: 'stratus-customer-vault', KMS_KEY: 'alias/stratus-vault', DEBUG_TOKEN: '{{F5}}' } } },
    'stratus-auth-otp': { Runtime: 'nodejs20.x', Handler: 'index.handler', Role: `arn:aws:iam::${ACC}:role/stratus-lambda-exec`,
      Environment: { Variables: { OTP_WINDOW: '30' } } }
  };

  // ---------- EC2 ----------
  const SNAPSHOTS = [
    { SnapshotId: 'snap-0c11ae2f8d7b40a91', VolumeId: 'vol-0a77e1c3b2d9f4410', State: 'completed', VolumeSize: 20, StartTime: '2026-11-02T22:00:00Z', OwnerId: ACC, Encrypted: false, Description: 'backup web-01 avant migration — {{F6}}', CreateVolumePermissions: 'all (public)' },
    { SnapshotId: 'snap-04b9d2e1c6a8f3377', VolumeId: 'vol-0d12ac9e4f7b21c88', State: 'completed', VolumeSize: 50, StartTime: '2026-11-20T22:00:00Z', OwnerId: ACC, Encrypted: true, Description: 'backup base clients (chiffré)' }
  ];
  const INSTANCES = [{ InstanceId: 'i-0a1b2c3d4e5f6a7b8', InstanceType: 't3.small', State: { Name: 'running' }, PrivateIpAddress: '10.20.1.15', PublicDnsName: 'stratusbank.fr',
    IamInstanceProfile: { Arn: `arn:aws:iam::${ACC}:instance-profile/stratus-web-role` }, MetadataOptions: { HttpTokens: 'optional', HttpEndpoint: 'enabled' }, Tags: [{ Key: 'Name', Value: 'web-01' }] }];

  // ---------- Secrets Manager ----------
  const SECRETS = {
    'prod/stratus/db': { ARN: `arn:aws:secretsmanager:eu-west-3:${ACC}:secret:prod/stratus/db-Xk29Lq`, Description: 'Base clients (prod)',
      SecretString: JSON.stringify({ username: 'stratus_app', password: 'S7r4tus!Pr0d#2026', host: 'db.internal.stratusbank.fr', flag: '{{F8}}' }) },
    'prod/stratus/otp-seed': { ARN: `arn:aws:secretsmanager:eu-west-3:${ACC}:secret:prod/stratus/otp-seed-a81Pzz`, Description: 'Graine OTP',
      SecretString: JSON.stringify({ seed: 'JBSWY3DPEHPK3PXP' }) }
  };

  // ---------- CloudTrail (trail d'organisation) ----------
  const ev = (t, name, src, who, ip, extra = {}) => ({
    eventTime: '2026-11-' + t + 'Z', eventSource: src + '.amazonaws.com', eventName: name, awsRegion: 'eu-west-3',
    sourceIPAddress: ip, userAgent: extra.ua || (ip.startsWith('185.') ? 'aws-cli/2.15.0 Python/3.11.6 Linux/6.5.0-kali3-amd64' : ip === 'AWS Internal' ? 'lambda.amazonaws.com' : ip.startsWith('35.') ? 'aws-cli/2.13.2 (CI runner)' : 'Mozilla/5.0 (Windows NT 10.0) Chrome/130'),
    userIdentity: who, requestParameters: extra.req || null, responseElements: extra.res || null,
    ...(extra.err ? { errorCode: extra.err, errorMessage: extra.msg || 'User is not authorized to perform this operation' } : {})
  });
  const U = {
    marie: { type: 'IAMUser', userName: 'marie.ops', arn: `arn:aws:iam::${ACC}:user/marie.ops`, accessKeyId: 'ASIA4CONSOLEMARIE01' },
    devci: { type: 'IAMUser', userName: 'dev-ci', arn: `arn:aws:iam::${ACC}:user/dev-ci`, accessKeyId: CREDS.devci.id },
    web: { type: 'AssumedRole', arn: `arn:aws:sts::${ACC}:assumed-role/stratus-web-role/i-0a1b2c3d4e5f6a7b8`, accessKeyId: CREDS.web.id },
    bg: { type: 'AssumedRole', arn: `arn:aws:sts::${ACC}:assumed-role/stratus-breakglass-admin/maintenance`, accessKeyId: 'ASIA4BREAKGLASS9QW1' },
    lambda: { type: 'AssumedRole', arn: `arn:aws:sts::${ACC}:assumed-role/stratus-lambda-exec/stratus-nightly-export`, accessKeyId: 'ASIA4LAMBDAEXEC00X1' },
    unknown: { type: 'Unknown', userName: 'admin' }
  };
  const ATK = '185.220.101.47';
  const TRAIL = [
    ev('12T08:02:14', 'ConsoleLogin', 'signin', U.marie, '82.64.137.20', { res: { ConsoleLogin: 'Success' } }),
    ev('12T08:10:31', 'CreateUser', 'iam', U.marie, '82.64.137.20', { req: { userName: 'svc-ci-runner' }, res: { user: { userName: 'svc-ci-runner' } } }),
    ev('12T08:11:02', 'CreateAccessKey', 'iam', U.marie, '82.64.137.20', { req: { userName: 'svc-ci-runner' }, res: { accessKey: { userName: 'svc-ci-runner', accessKeyId: 'AKIA4STRATUSCIR8W3E', status: 'Active' } } }),
    ev('12T09:00:05', 'GetCallerIdentity', 'sts', U.devci, '35.180.12.7'),
    ev('12T09:00:41', 'UpdateFunctionCode20150331v2', 'lambda', U.devci, '35.180.12.7', { req: { functionName: 'stratus-preview-renderer' } }),
    ev('12T09:01:13', 'PutObject', 's3', U.devci, '35.180.12.7', { req: { bucketName: 'stratus-public-assets', key: 'site/index.html' } }),
    ev('12T22:30:00', 'GetObject', 's3', U.lambda, 'AWS Internal', { req: { bucketName: 'stratus-customer-vault', key: 'coffre/clients-2026.csv.enc' } }),
    ev('12T22:30:02', 'Decrypt', 'kms', U.lambda, 'AWS Internal', { req: { keyId: 'alias/stratus-vault' } }),
    ev('13T01:50:44', 'ConsoleLogin', 'signin', U.unknown, '45.155.205.233', { err: 'Failed authentication', msg: 'Failed authentication', res: { ConsoleLogin: 'Failure' }, ua: 'python-requests/2.31' }),
    ev('13T01:51:02', 'ConsoleLogin', 'signin', U.unknown, '45.155.205.233', { err: 'Failed authentication', msg: 'Failed authentication', res: { ConsoleLogin: 'Failure' }, ua: 'python-requests/2.31' }),
    ev('13T02:14:07', 'GetCallerIdentity', 'sts', U.devci, ATK),
    ev('13T02:14:40', 'ListAttachedUserPolicies', 'iam', U.devci, ATK, { req: { userName: 'dev-ci' } }),
    ev('13T02:15:02', 'GetPolicyVersion', 'iam', U.devci, ATK, { req: { policyArn: `arn:aws:iam::${ACC}:policy/DevCI-Deploy`, versionId: 'v3' } }),
    ev('13T02:16:33', 'ListSecrets', 'secretsmanager', U.devci, ATK, { err: 'AccessDenied' }),
    ev('13T02:17:10', 'ListFunctions20150331', 'lambda', U.devci, ATK),
    ev('13T02:17:45', 'GetFunctionConfiguration20150331v2', 'lambda', U.devci, ATK, { req: { functionName: 'stratus-preview-renderer' } }),
    ev('13T02:19:12', 'ListRoles', 'iam', U.devci, ATK, { err: 'AccessDenied' }),
    ev('13T02:31:05', 'ListSecrets', 'secretsmanager', U.web, ATK),
    ev('13T02:31:20', 'GetSecretValue', 'secretsmanager', U.web, ATK, { req: { secretId: 'prod/stratus/db' } }),
    ev('13T02:33:41', 'ListRoles', 'iam', U.web, ATK),
    ev('13T02:34:10', 'GetRole', 'iam', U.web, ATK, { req: { roleName: 'stratus-breakglass-admin' } }),
    ev('13T02:35:02', 'AssumeRole', 'sts', U.web, ATK, { req: { roleArn: `arn:aws:iam::${ACC}:role/stratus-breakglass-admin`, roleSessionName: 'maintenance' }, res: { credentials: { accessKeyId: 'ASIA4BREAKGLASS9QW1' } } }),
    ev('13T02:36:11', 'DeleteTrail', 'cloudtrail', U.bg, ATK, { req: { name: 'stratus-trail' }, err: 'AccessDenied', msg: 'Explicit deny in a service control policy' }),
    ev('13T02:36:40', 'StopLogging', 'cloudtrail', U.bg, ATK, { req: { name: 'stratus-trail' } }),
    ev('13T02:38:02', 'CreateUser', 'iam', U.bg, ATK, { req: { userName: 'svc-backup-sync' }, res: { user: { userName: 'svc-backup-sync', arn: `arn:aws:iam::${ACC}:user/svc-backup-sync` } } }),
    ev('13T02:38:30', 'CreateAccessKey', 'iam', U.bg, ATK, { req: { userName: 'svc-backup-sync' }, res: { accessKey: { userName: 'svc-backup-sync', accessKeyId: 'AKIA4STRATUSBKP9Z1M', status: 'Active' } } }),
    ev('13T02:39:05', 'AttachUserPolicy', 'iam', U.bg, ATK, { req: { userName: 'svc-backup-sync', policyArn: 'arn:aws:iam::aws:policy/AdministratorAccess' } }),
    ev('13T02:41:00', 'ListBuckets', 's3', U.bg, ATK),
    ev('13T02:41:37', 'GetObject', 's3', U.bg, ATK, { req: { bucketName: 'stratus-customer-vault', key: 'coffre/clients-2026.csv.enc' } }),
    ev('13T02:42:10', 'Decrypt', 'kms', U.bg, ATK, { req: { keyId: 'alias/stratus-vault' } }),
    ev('13T09:12:55', 'ConsoleLogin', 'signin', U.marie, '82.64.137.20', { res: { ConsoleLogin: 'Success' } }),
    ev('13T09:14:20', 'StartLogging', 'cloudtrail', U.marie, '82.64.137.20', { req: { name: 'stratus-trail' } }),
    ev('13T09:20:03', 'GetCallerIdentity', 'sts', U.devci, '35.180.12.7')
  ];

  return { ACC, CREDS, SITE, IMDS, S3, KMS_BLOB, KMS_BLOB2, KMS_PLAIN, GIT, IAM, LAMBDA, SNAPSHOTS, INSTANCES, SECRETS, TRAIL };
})();
