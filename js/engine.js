// Moteur du CTF : faux AWS CLI, faux shell, faux navigateur.
window.Engine = (() => {
  const W = window.WORLD;
  const KEY = new TextEncoder().encode('stratus-nuage-noir');
  const HOME = '/home/pentest';

  // ---------- utilitaires ----------
  const b64dec = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const b64encStr = s => { const b = new TextEncoder().encode(s); let r = ''; b.forEach(x => r += String.fromCharCode(x)); return btoa(r); };
  const flag = i => new TextDecoder().decode(b64dec(window.NN.enc[i]).map((b, k) => b ^ KEY[k % KEY.length]));
  const fill = s => String(s).replace(/\{\{F(\d+)\}\}/g, (_, n) => flag(+n));
  const fillObj = o => JSON.parse(fill(JSON.stringify(o)));
  const J = o => JSON.stringify(fillObj(o), null, 4);

  // ---------- état ----------
  const fresh = () => ({ cfg: {}, cwd: HOME, files: {}, cloned: false });
  let S = fresh();
  const BG = { id: 'ASIA4PENTESTBG7Y2L', secret: 'Rb1N0ir+BreakGlassSession/q8Ww3xZ5vT7yU9iO', token: 'FwoGZXIvYXdzEStratusBreakGlassSessionToken//pentest' };

  function identity() {
    const c = S.cfg;
    if (!c.id && !c.secret) return null;
    if (c.id === W.CREDS.devci.id && c.secret === W.CREDS.devci.secret) return 'devci';
    if (c.id === W.CREDS.web.id && c.secret === W.CREDS.web.secret && c.token === W.CREDS.web.token) return 'web';
    if (c.id === BG.id && c.secret === BG.secret && c.token === BG.token) return 'admin';
    return 'invalid';
  }
  const ARN = {
    devci: `arn:aws:iam::${W.ACC}:user/dev-ci`,
    web: `arn:aws:sts::${W.ACC}:assumed-role/stratus-web-role/i-0a1b2c3d4e5f6a7b8`,
    admin: () => `arn:aws:sts::${W.ACC}:assumed-role/stratus-breakglass-admin/${S.bgSession || 'pentest'}`
  };
  const arnOf = id => typeof ARN[id] === 'function' ? ARN[id]() : ARN[id];

  const PERMS = {
    devci: ['sts:GetCallerIdentity', 'iam:ListAttachedUserPolicies', 'iam:ListUserTags', 'iam:GetPolicy', 'iam:GetPolicyVersion', 'iam:GetUser',
      'ec2:DescribeSnapshots', 'ec2:DescribeInstances', 'lambda:ListFunctions', 'lambda:GetFunctionConfiguration', 's3:public'],
    web: ['sts:GetCallerIdentity', 'sts:AssumeRole', 'secretsmanager:ListSecrets', 'secretsmanager:GetSecretValue', 'iam:ListRoles', 'iam:GetRole', 'iam:ListRoleTags', 's3:public'],
    admin: ['*']
  };
  const can = (id, action) => PERMS[id] && (PERMS[id].includes('*') || PERMS[id].includes(action));

  class AwsErr extends Error {}
  const err = (code, op, msg) => { throw new AwsErr(`\nAn error occurred (${code}) when calling the ${op} operation: ${msg}`); };
  function need(op, action, resource = '*', anonOk = false) {
    const id = identity();
    if (!id) { if (anonOk) return null; throw new AwsErr('Unable to locate credentials. You can configure credentials by running "aws configure".'); }
    if (id === 'invalid') err('InvalidClientTokenId', op, 'The security token included in the request is invalid.');
    if (!can(id, action)) err('AccessDenied', op, `User: ${arnOf(id)} is not authorized to perform: ${action} on resource: ${resource}`);
    return id;
  }

  // ---------- système de fichiers local ----------
  function resolve(p) {
    if (!p || p === '~') return HOME;
    if (p.startsWith('~/')) p = HOME + p.slice(1);
    if (!p.startsWith('/')) p = S.cwd + '/' + p;
    const parts = [];
    p.split('/').forEach(x => { if (!x || x === '.') return; if (x === '..') parts.pop(); else parts.push(x); });
    return '/' + parts.join('/');
  }
  const isDir = p => p === '/' || p === HOME || Object.keys(S.files).some(f => f.startsWith(p + '/'));
  function listDir(p) {
    const set = new Set();
    Object.keys(S.files).forEach(f => { if (f.startsWith(p + '/')) { const rest = f.slice(p.length + 1); const n = rest.split('/')[0]; set.add(rest.includes('/') ? n + '/' : n); } });
    return [...set].sort();
  }
  const inRepo = () => S.cloned && (S.cwd === HOME + '/stratus-infra' || S.cwd.startsWith(HOME + '/stratus-infra/'));

  // ---------- tokenizer ----------
  function tokenize(line) {
    const out = []; let cur = '', q = null, has = false;
    for (const ch of line) {
      if (q) { if (ch === q) q = null; else cur += ch; }
      else if (ch === '"' || ch === "'") { q = ch; has = true; }
      else if (/\s/.test(ch)) { if (cur || has) out.push(cur); cur = ''; has = false; }
      else cur += ch;
    }
    if (cur || has) out.push(cur);
    return out;
  }
  function opts(args) {
    const o = { _: [] };
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a.startsWith('--')) {
        const [k, v] = a.slice(2).split('=');
        if (v !== undefined) o[k] = v;
        else if (args[i + 1] !== undefined && !args[i + 1].startsWith('--')) o[k] = args[++i];
        else o[k] = true;
      } else o._.push(a);
    }
    return o;
  }

  // ---------- AWS ----------
  const AWS_HELP = `usage: aws <service> <commande> [options]
Services simulés : sts, s3, iam, lambda, ec2, secretsmanager, kms, configure
Exemples :
  aws configure set aws_access_key_id <ID>
  aws sts get-caller-identity
  aws s3 ls s3://<bucket> --no-sign-request
Astuce : "aws <service> help" liste les commandes du service.`;
  const SVC_HELP = {
    sts: 'get-caller-identity, assume-role --role-arn <arn> --role-session-name <nom>',
    s3: 'ls [s3://bucket[/prefixe]], cp s3://bucket/cle <destination|->   (option --no-sign-request)',
    iam: 'get-user, list-user-tags --user-name, list-attached-user-policies --user-name, get-policy --policy-arn, get-policy-version --policy-arn --version-id, list-roles, get-role --role-name, list-role-tags --role-name',
    lambda: 'list-functions, get-function-configuration --function-name',
    ec2: 'describe-instances, describe-snapshots [--owner-ids <id>] [--snapshot-ids <id>]',
    secretsmanager: 'list-secrets, get-secret-value --secret-id',
    kms: 'list-aliases, decrypt --ciphertext-blob fileb://<fichier> [--query Plaintext --output text]',
    configure: 'set <aws_access_key_id|aws_secret_access_key|aws_session_token> <valeur>, list'
  };

  function aws(args) {
    const [svc, op, ...rest] = args;
    const o = opts(rest);
    if (!svc || svc === 'help') return AWS_HELP;
    if (op === 'help' || (!op && SVC_HELP[svc])) return SVC_HELP[svc] ? `aws ${svc} : ${SVC_HELP[svc]}` : AWS_HELP;
    const k = svc + ' ' + op;
    switch (k) {
      case 'configure set': {
        const [key, val] = o._;
        const map = { aws_access_key_id: 'id', aws_secret_access_key: 'secret', aws_session_token: 'token' };
        if (!map[key]) return 'Clés acceptées : aws_access_key_id, aws_secret_access_key, aws_session_token';
        S.cfg[map[key]] = val || ''; if (!val) delete S.cfg[map[key]];
        return '';
      }
      case 'configure list': {
        const m = v => v ? '****************' + v.slice(-4) : '<not set>';
        return `      Name                    Value             Type    Location
      ----                    -----             ----    --------
   profile                <not set>             None    None
access_key     ${m(S.cfg.id).padStart(20)} shared-credentials-file
secret_key     ${m(S.cfg.secret).padStart(20)} shared-credentials-file
session_token  ${m(S.cfg.token).padStart(20)} shared-credentials-file
    region                eu-west-3      config-file    ~/.aws/config`;
      }
      case 'configure undefined': return 'Mode interactif non simulé : utilisez "aws configure set <clé> <valeur>" ou "export AWS_ACCESS_KEY_ID=..."';

      case 'sts get-caller-identity': {
        const id = need('GetCallerIdentity', 'sts:GetCallerIdentity');
        const uid = { devci: 'AIDA4STRATUSDEVCI0001', web: 'AROA4STRATUSWEB00001:i-0a1b2c3d4e5f6a7b8', admin: 'AROA4STRATUSBGA00001:' + (S.bgSession || 'pentest') }[id];
        return J({ UserId: uid, Account: W.ACC, Arn: arnOf(id) });
      }
      case 'sts assume-role': {
        const arn = o['role-arn'], name = o['role-session-name'];
        if (!arn || !name) return 'aws: error: the following arguments are required: --role-arn, --role-session-name';
        const id = need('AssumeRole', 'sts:AssumeRole', arn);
        const role = Object.values(W.IAM.roles).find(r => r.Arn === arn);
        if (!role) err('AccessDenied', 'AssumeRole', `User: ${arnOf(id)} is not authorized to perform: sts:AssumeRole on resource: ${arn}`);
        const trust = role.AssumeRolePolicyDocument.Statement[0].Principal;
        if (!trust.AWS) err('AccessDenied', 'AssumeRole', `User: ${arnOf(id)} is not authorized to perform: sts:AssumeRole on resource: ${arn}`);
        S.bgSession = name;
        return J({
          Credentials: { AccessKeyId: BG.id, SecretAccessKey: BG.secret, SessionToken: BG.token, Expiration: '2026-12-05T19:59:59Z' },
          AssumedRoleUser: { AssumedRoleId: 'AROA4STRATUSBGA00001:' + name, Arn: `arn:aws:sts::${W.ACC}:assumed-role/${role.RoleName}/${name}` }
        });
      }

      case 's3 ls': {
        const anon = o['no-sign-request'] === true;
        const target = o._[0];
        if (!target) {
          if (anon) err('AccessDenied', 'ListBuckets', 'Access Denied');
          need('ListBuckets', 's3:ListAllMyBuckets');
          return Object.keys(W.S3).map(b => '2026-11-03 10:2' + b.length % 10 + ':00 ' + b).join('\n');
        }
        const m = target.match(/^s3:\/\/([^/]+)\/?(.*)$/);
        if (!m) return `aws: error: chemin invalide "${target}" (attendu s3://bucket/...)`;
        const [, b, pre] = m; const bucket = W.S3[b];
        if (!bucket) err('NoSuchBucket', 'ListObjectsV2', 'The specified bucket does not exist');
        if (anon) { if (!bucket.public) err('AccessDenied', 'ListObjectsV2', 'Access Denied'); }
        else { const id = need('ListObjectsV2', bucket.public ? 's3:public' : 's3:ListBucket', 'arn:aws:s3:::' + b); }
        const seen = new Set(), lines = [];
        Object.keys(bucket.files).filter(f => f.startsWith(pre)).forEach(f => {
          const rest = f.slice(pre.length);
          if (o.recursive) { lines.push('2026-11-05 14:02:12 ' + String(fileBody(b, f).length).padStart(10) + ' ' + f); return; }
          if (rest.includes('/')) { const d = rest.split('/')[0] + '/'; if (!seen.has(d)) { seen.add(d); lines.push('                           PRE ' + d); } }
          else lines.push('2026-11-0' + (3 + rest.length % 5) + ' 14:0' + rest.length % 10 + ':12 ' + String(fileBody(b, f).length).padStart(10) + ' ' + rest);
        });
        return lines.join('\n');
      }
      case 's3 cp': {
        const anon = o['no-sign-request'] === true;
        const [src, dst] = o._;
        const m = (src || '').match(/^s3:\/\/([^/]+)\/(.+)$/);
        if (!m || !dst) return 'usage: aws s3 cp s3://bucket/cle <destination|->';
        const [, b, key] = m; const bucket = W.S3[b];
        if (!bucket) err('NoSuchBucket', 'GetObject', 'The specified bucket does not exist');
        if (anon) { if (!bucket.public) err('AccessDenied', 'GetObject', 'Access Denied'); }
        else need('GetObject', bucket.public ? 's3:public' : 's3:GetObject', `arn:aws:s3:::${b}/${key}`);
        if (!(key in bucket.files)) return `fatal error: An error occurred (404) when calling the HeadObject operation: Key "${key}" does not exist`;
        const body = fileBody(b, key);
        if (dst === '-') return body;
        let path = resolve(dst);
        if (dst.endsWith('/') || dst === '.' || isDir(path)) path = path.replace(/\/$/, '') + '/' + key.split('/').pop();
        S.files[path] = body;
        return `download: s3://${b}/${key} to ${dst === '.' || dst.endsWith('/') ? (dst === '.' ? './' : dst) + key.split('/').pop() : dst}`;
      }

      case 'iam get-user': {
        const id = need('GetUser', 'iam:GetUser');
        if (id !== 'devci') err('ValidationError', 'GetUser', 'Must specify userName when calling with non-User credentials');
        const u = W.IAM.users['dev-ci'];
        return J({ User: { Path: '/', UserName: 'dev-ci', UserId: u.id, Arn: u.arn, CreateDate: '2026-11-06T17:20:00Z' } });
      }
      case 'iam list-user-tags': {
        const u = o['user-name']; if (!u) return 'aws: error: the following arguments are required: --user-name';
        need('ListUserTags', 'iam:ListUserTags', `arn:aws:iam::${W.ACC}:user/${u}`);
        if (!W.IAM.users[u]) err('NoSuchEntity', 'ListUserTags', `The user with name ${u} cannot be found.`);
        return J({ Tags: W.IAM.users[u].tags, IsTruncated: false });
      }
      case 'iam list-attached-user-policies': {
        const u = o['user-name']; if (!u) return 'aws: error: the following arguments are required: --user-name';
        need('ListAttachedUserPolicies', 'iam:ListAttachedUserPolicies', `arn:aws:iam::${W.ACC}:user/${u}`);
        if (!W.IAM.users[u]) err('NoSuchEntity', 'ListAttachedUserPolicies', `The user with name ${u} cannot be found.`);
        return J({ AttachedPolicies: W.IAM.users[u].policies });
      }
      case 'iam get-policy': {
        const a = o['policy-arn']; if (!a) return 'aws: error: the following arguments are required: --policy-arn';
        need('GetPolicy', 'iam:GetPolicy', a);
        const p = W.IAM.policies[a]; if (!p) err('NoSuchEntity', 'GetPolicy', `Policy ${a} does not exist or is not attachable.`);
        return J({ Policy: { PolicyName: p.name, Arn: a, DefaultVersionId: p.def, AttachmentCount: 1, IsAttachable: true, UpdateDate: '2026-11-06T17:40:00Z' } });
      }
      case 'iam get-policy-version': {
        const a = o['policy-arn'], v = o['version-id'];
        if (!a || !v) return 'aws: error: the following arguments are required: --policy-arn, --version-id';
        need('GetPolicyVersion', 'iam:GetPolicyVersion', a);
        const p = W.IAM.policies[a]; if (!p) err('NoSuchEntity', 'GetPolicyVersion', `Policy ${a} does not exist.`);
        if (!p.versions[v]) err('NoSuchEntity', 'GetPolicyVersion', `Policy ${a} version ${v} does not exist or is not attachable.`);
        return J({ PolicyVersion: { Document: p.versions[v], VersionId: v, IsDefaultVersion: v === p.def, CreateDate: '2026-11-06T17:40:00Z' } });
      }
      case 'iam list-roles': {
        need('ListRoles', 'iam:ListRoles');
        return J({ Roles: Object.values(W.IAM.roles).map(({ tags, ...r }) => r) });
      }
      case 'iam get-role': {
        const n = o['role-name']; if (!n) return 'aws: error: the following arguments are required: --role-name';
        need('GetRole', 'iam:GetRole', `arn:aws:iam::${W.ACC}:role/${n}`);
        const r = W.IAM.roles[n]; if (!r) err('NoSuchEntity', 'GetRole', `The role with name ${n} cannot be found.`);
        const { tags, ...role } = r; return J({ Role: role });
      }
      case 'iam list-role-tags': {
        const n = o['role-name']; if (!n) return 'aws: error: the following arguments are required: --role-name';
        need('ListRoleTags', 'iam:ListRoleTags', `arn:aws:iam::${W.ACC}:role/${n}`);
        const r = W.IAM.roles[n]; if (!r) err('NoSuchEntity', 'ListRoleTags', `The role with name ${n} cannot be found.`);
        return J({ Tags: r.tags, IsTruncated: false });
      }

      case 'lambda list-functions': {
        need('ListFunctions', 'lambda:ListFunctions');
        return J({ Functions: Object.entries(W.LAMBDA).map(([n, f]) => ({ FunctionName: n, FunctionArn: `arn:aws:lambda:eu-west-3:${W.ACC}:function:${n}`, Runtime: f.Runtime, Handler: f.Handler, Role: f.Role })) });
      }
      case 'lambda get-function-configuration': {
        const n = o['function-name']; if (!n) return 'aws: error: the following arguments are required: --function-name';
        need('GetFunctionConfiguration', 'lambda:GetFunctionConfiguration', n);
        const f = W.LAMBDA[n]; if (!f) err('ResourceNotFoundException', 'GetFunctionConfiguration', `Function not found: arn:aws:lambda:eu-west-3:${W.ACC}:function:${n}`);
        return J({ FunctionName: n, FunctionArn: `arn:aws:lambda:eu-west-3:${W.ACC}:function:${n}`, Runtime: f.Runtime, Role: f.Role, Handler: f.Handler, Timeout: 30, MemorySize: 256, Environment: f.Environment });
      }

      case 'ec2 describe-instances':
        need('DescribeInstances', 'ec2:DescribeInstances');
        return J({ Reservations: [{ Instances: W.INSTANCES }] });
      case 'ec2 describe-snapshots': {
        const anon = !identity();
        if (anon) throw new AwsErr('Unable to locate credentials. You can configure credentials by running "aws configure".');
        need('DescribeSnapshots', 'ec2:DescribeSnapshots');
        let list = W.SNAPSHOTS;
        const owner = o['owner-ids'], ids = o['snapshot-ids'], rest = o['restorable-by-user-ids'];
        if (ids) list = list.filter(s => s.SnapshotId === ids);
        if (owner && owner !== 'self' && owner !== W.ACC) list = [];
        if (rest === 'all') list = list.filter(s => s.CreateVolumePermissions);
        if (!owner && !ids && !rest) return '(Sans filtre, l\'API renverrait des milliers de snapshots publics du monde entier.)\nFiltrez : --owner-ids self   ou   --owner-ids <id-de-compte>   ou   --restorable-by-user-ids all';
        return J({ Snapshots: list.map(({ CreateVolumePermissions, ...s }) => s) });
      }

      case 'secretsmanager list-secrets':
        need('ListSecrets', 'secretsmanager:ListSecrets');
        return J({ SecretList: Object.entries(W.SECRETS).map(([n, s]) => ({ ARN: s.ARN, Name: n, Description: s.Description, LastChangedDate: '2026-11-04T10:00:00Z' })) });
      case 'secretsmanager get-secret-value': {
        const n = o['secret-id']; if (!n) return 'aws: error: the following arguments are required: --secret-id';
        need('GetSecretValue', 'secretsmanager:GetSecretValue', n);
        const s = W.SECRETS[n] || Object.values(W.SECRETS).find(x => x.ARN === n);
        if (!s) err('ResourceNotFoundException', 'GetSecretValue', 'Secrets Manager can\'t find the specified secret.');
        return J({ ARN: s.ARN, Name: n, VersionId: 'a3b1c9e2-0d4f-4b7e-9f11-7c2d5e8a6b40', SecretString: s.SecretString, VersionStages: ['AWSCURRENT'] });
      }

      case 'kms list-aliases':
        need('ListAliases', 'kms:ListAliases');
        return J({ Aliases: [{ AliasName: 'alias/stratus-vault', TargetKeyId: '7c1e9a42-3b5d-4e8f-a210-9d6b4c8e2f17' }, { AliasName: 'alias/aws/s3' }] });
      case 'kms decrypt': {
        const blob = o['ciphertext-blob'];
        if (!blob) return 'aws: error: the following arguments are required: --ciphertext-blob';
        need('Decrypt', 'kms:Decrypt', 'alias/stratus-vault');
        let data;
        if (blob.startsWith('fileb://')) {
          const p = resolve(blob.slice(8));
          if (!(p in S.files)) return `\nError parsing parameter '--ciphertext-blob': Unable to load paramfile ${blob}: [Errno 2] No such file or directory`;
          data = S.files[p].trim();
        } else data = blob.trim();
        const plain = W.KMS_PLAIN[data];
        if (!plain) err('InvalidCiphertextException', 'Decrypt', '');
        const b64 = b64encStr(fill(plain));
        if (o.query === 'Plaintext' && o.output === 'text') return b64;
        return J({ KeyId: `arn:aws:kms:eu-west-3:${W.ACC}:key/7c1e9a42-3b5d-4e8f-a210-9d6b4c8e2f17`, Plaintext: b64, EncryptionAlgorithm: 'SYMMETRIC_DEFAULT' });
      }
    }
    if (SVC_HELP[svc]) return `aws: error: commande "${op}" inconnue ou non simulée pour ${svc}.\nCommandes : ${SVC_HELP[svc]}`;
    return `aws: error: service "${svc}" inconnu ou non simulé.\n` + AWS_HELP;
  }
  function fileBody(b, key) {
    const v = W.S3[b].files[key];
    if (v === '__KMS_BLOB__') return W.KMS_BLOB;
    if (v === '__KMS_BLOB2__') return W.KMS_BLOB2;
    return fill(v);
  }

  // ---------- Navigateur ----------
  function inetAton(host) {
    const parts = host.split('.');
    if (parts.length < 1 || parts.length > 4 || parts.some(p => p === '')) return null;
    const nums = parts.map(p => /^0x[0-9a-f]+$/i.test(p) ? parseInt(p, 16) : /^0[0-7]*$/.test(p) ? parseInt(p || '0', 8) : /^\d+$/.test(p) ? parseInt(p, 10) : NaN);
    if (nums.some(isNaN)) return null;
    let v;
    if (nums.length === 1) v = nums[0];
    else if (nums.length === 2) v = nums[0] * 2 ** 24 + nums[1];
    else if (nums.length === 3) v = nums[0] * 2 ** 24 + nums[1] * 2 ** 16 + nums[2];
    else v = ((nums[0] * 256 + nums[1]) * 256 + nums[2]) * 256 + nums[3];
    if (v < 0 || v > 0xffffffff) return null;
    return [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].join('.');
  }
  function imds(path) {
    const p = path.replace(/^\/+/, '').replace(/\/+$/, '').split('?')[0];
    if (p in W.IMDS) return { ok: true, text: fill(W.IMDS[p]) };
    return { ok: false, text: '404 - Not Found' };
  }
  function serverFetch(raw) {
    const url = raw.trim();
    if (/169\.254\.169\.254|localhost/i.test(url)) return '⛔ Refusé par le filtre anti-SSRF : adresse interdite.';
    const m = url.match(/^https?:\/\/(\[[^\]]+\]|[^/:?#]+)(?::\d+)?(\/[^#]*)?$/i);
    if (!m) return 'Erreur : URL invalide (format attendu http://hôte/chemin).';
    let host = m[1].toLowerCase(); const path = m[2] || '/';
    let ip = null;
    if (host.startsWith('[')) { const h = host.slice(1, -1); if (/^::ffff:a9fe:a9fe$/.test(h) || h === '::ffff:169.254.169.254') ip = '169.254.169.254'; else if (h === '::1') ip = '127.0.0.1'; }
    else ip = inetAton(host);
    if (ip === '169.254.169.254') return imds(path).text;
    if (ip && ip.startsWith('127.')) return '<h1>Welcome to nginx!</h1> (web-01 se voit lui-même… rien d\'intéressant ici)';
    if (host === 'stratusbank.fr' || host === 'www.stratusbank.fr') { const pg = W.SITE['stratusbank.fr' + (path === '/' ? '' : path.replace(/\/$/, ''))]; return pg ? (pg.text || pg.src || '(page)') : '404 Not Found'; }
    return `Erreur : impossible de joindre ${host} (web-01 n'a pas d'accès Internet sortant).`;
  }
  function browse(input) {
    let url = input.trim().replace(/^https?:\/\//i, '').replace(/^www\./, '');
    let viewSource = false;
    if (url.startsWith('view-source:')) { viewSource = true; url = url.slice(12).replace(/^https?:\/\//i, '').replace(/^www\./, ''); }
    let [base, query] = url.split('?');
    base = base.replace(/\/$/, '');
    if (/^169\.254\.169\.254|^localhost|^10\.|^127\./.test(base)) return { title: 'Erreur', text: 'Impossible d\'atteindre ce site.\nCette adresse est privée : elle n\'est joignable que depuis l\'intérieur du réseau de Stratus Bank (par exemple depuis le serveur web-01).' };
    const pg = W.SITE[base];
    if (!pg) return { title: 'Introuvable', text: `Impossible d'atteindre « ${base} ».\nSites connus dans cette simulation : stratusbank.fr, github.sim/stratus-bank` };
    if (viewSource) return { title: 'Source : ' + base, text: pg.src ? fill(pg.src) : (pg.text || '(pas de source)') };
    if (pg.apercu) {
      let target = '';
      if (query) { const p = new URLSearchParams(query); target = p.get('url') || ''; }
      return { title: pg.title, apercu: true, target, result: target ? serverFetch(target) : null };
    }
    return { title: pg.title, html: pg.html ? fill(pg.html) : null, text: pg.text ? fill(pg.text) : null };
  }

  // ---------- Shell ----------
  const HELP = `Commandes disponibles :
  aws ...              faux AWS CLI (tapez "aws help")
  git clone|log|show   dépôts Git
  curl <url>           requête HTTP depuis VOTRE machine
  export VAR=valeur    AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN
  unset VAR            efface une variable d'identifiants
  ls, cd, pwd, cat     fichiers locaux
  echo, base64 -d      décodage (ex : echo SGVsbG8= | base64 -d)
  grep <motif>         filtre (après un |)
  whoami, clear, history, reset-terminal`;

  function shell(cmd, args, stdin) {
    switch (cmd) {
      case 'help': return HELP;
      case 'aws': return aws(args);
      case 'whoami': return 'pentest   (sur votre machine — pour l\'identité AWS : aws sts get-caller-identity)';
      case 'pwd': return S.cwd;
      case 'echo': return args.join(' ');
      case 'export': case 'unset': {
        const map = { AWS_ACCESS_KEY_ID: 'id', AWS_SECRET_ACCESS_KEY: 'secret', AWS_SESSION_TOKEN: 'token' };
        for (const a of args) {
          const [k, ...v] = a.split('=');
          if (!map[k]) continue;
          if (cmd === 'unset') delete S.cfg[map[k]]; else S.cfg[map[k]] = v.join('=');
        }
        return '';
      }
      case 'ls': {
        const p = resolve(args.filter(a => !a.startsWith('-'))[0] || '.');
        if (p in S.files) return p.split('/').pop();
        if (!isDir(p)) return `ls: impossible d'accéder à '${args[0]}': Aucun fichier ou dossier de ce type`;
        return listDir(p).join('  ');
      }
      case 'cd': {
        const p = resolve(args[0] || '~');
        if (!isDir(p)) return `cd: ${args[0]}: Aucun fichier ou dossier de ce type`;
        S.cwd = p; return '';
      }
      case 'cat': {
        if (!args.length) return stdin || '';
        return args.map(a => { const p = resolve(a); return p in S.files ? S.files[p] : `cat: ${a}: Aucun fichier ou dossier de ce type`; }).join('\n');
      }
      case 'base64': {
        if (!args.includes('-d') && !args.includes('--decode')) return stdin !== undefined ? b64encStr(stdin) : 'usage : base64 -d [fichier]  (ou via un pipe)';
        let src = stdin;
        const i = args.indexOf('<<<');
        if (i >= 0) src = args[i + 1];
        else { const f = args.find(a => !a.startsWith('-')); if (f) { const p = resolve(f); if (!(p in S.files)) return `base64: ${f}: Aucun fichier ou dossier de ce type`; src = S.files[p]; } }
        if (src === undefined) return 'usage : echo <texte> | base64 -d';
        try { return new TextDecoder().decode(b64dec(src.trim().replace(/\s+/g, ''))); } catch { return 'base64: entrée invalide'; }
      }
      case 'grep': {
        const pat = args.filter(a => !a.startsWith('-'))[0]; const ci = args.includes('-i');
        if (!pat) return 'usage : ... | grep <motif>';
        if (stdin === undefined) return 'grep : utilisez-le après un pipe (ex : aws iam list-roles | grep Arn)';
        return stdin.split('\n').filter(l => ci ? l.toLowerCase().includes(pat.toLowerCase()) : l.includes(pat)).join('\n');
      }
      case 'curl': {
        const u = args.filter(a => !a.startsWith('-'))[0];
        if (!u) return 'curl: no URL specified!';
        if (/169\.254|^https?:\/\/(\d+|0x[0-9a-f]+)\/?/i.test(u)) return 'curl: (28) Connection timed out after 5001 milliseconds\n(Le service de métadonnées n\'existe qu\'à l\'intérieur de l\'instance web-01. Il faut que ce soit le serveur qui fasse la requête…)';
        const r = browse(u);
        if (r.apercu) return r.result != null ? r.result : '(page HTML du formulaire d\'aperçu — ajoutez ?url=...)';
        return r.text || (r.html ? r.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '');
      }
      case 'git': {
        const [sub, ...ga] = args;
        if (sub === 'clone') {
          const url = (ga[0] || '').replace(/\.git$/, '').replace(/\/$/, '');
          if (!url) return 'usage : git clone <url>';
          if (url !== W.GIT.url) return `Clonage dans '${url.split('/').pop()}'...\nfatal: repository '${url}' not found`;
          const dir = HOME + '/stratus-infra';
          Object.entries(W.GIT.files).forEach(([f, c]) => S.files[dir + '/' + f] = c);
          S.cloned = true;
          return `Clonage dans 'stratus-infra'...\nremote: Enumerating objects: 23, done.\nRéception d'objets: 100% (23/23), fait.`;
        }
        if (!inRepo()) return 'fatal: ni ceci ni aucun de ses répertoires parents n\'est un dépôt git : .git';
        if (sub === 'log') {
          if (ga.includes('--oneline')) return W.GIT.log.map(c => `${c.h} ${c.m}`).join('\n');
          return W.GIT.log.map(c => `commit ${c.h}\nAuthor: ${c.a}\nDate:   ${c.d}\n\n    ${c.m}\n`).join('\n');
        }
        if (sub === 'show') {
          const h = ga[0] || W.GIT.log[0].h;
          const c = W.GIT.log.find(x => x.h.startsWith(h) && h.length >= 4);
          if (!c) return `fatal: argument '${h}' ambigu : révision inconnue`;
          return `commit ${c.h}\nAuthor: ${c.a}\nDate:   ${c.d}\n\n    ${c.m}\n\n` + fill(W.GIT.show[c.h]);
        }
        if (sub === 'status') return 'Sur la branche main\nVotre branche est à jour avec \'origin/main\'.\nrien à valider, la copie de travail est propre';
        return 'git : sous-commandes simulées : clone, log [--oneline], show <commit>, status';
      }
      case 'sudo': return 'pentest n\'apparaît pas dans le fichier sudoers. Cet incident sera signalé. (Le défi est dans le cloud, pas ici.)';
      case 'nmap': return 'Pas besoin de nmap ici : dans le cloud, ce sont les API et les permissions qu\'on énumère.';
    }
    return `${cmd} : commande introuvable (tapez "help")`;
  }

  function run(line) {
    line = line.trim();
    if (!line) return '';
    const segs = line.split(/\s\|\s/);
    let out;
    for (let i = 0; i < segs.length; i++) {
      const t = tokenize(segs[i]);
      if (!t.length) continue;
      try { out = shell(t[0], t.slice(1), i === 0 ? undefined : (out || '')); }
      catch (e) { if (e instanceof AwsErr) out = e.message.replace(/^\n/, ''); else throw e; }
    }
    return out;
  }

  return {
    run, browse, serverFetch,
    getState: () => S, setState: s => { S = Object.assign(fresh(), s || {}); }, reset: () => { S = fresh(); },
    identity, prompt: () => {
      const id = identity();
      const tag = { devci: 'dev-ci', web: 'stratus-web-role', admin: 'breakglass-admin', invalid: 'identifiants ?' }[id] || 'anonyme';
      return { tag, cwd: S.cwd.replace(HOME, '~') };
    }
  };
})();
