// Tests for runtime-config.mjs. Self-contained, like the other scripts/*.test.mjs:
// no test runner, prints a PASS count, exits 1 on any failure.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as R from './runtime-config.mjs';

let passed = 0;
const failures = [];
function check(label, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed += 1;
  else failures.push(`${label}\n    expected ${e}\n    actual   ${a}`);
}

const tmp = mkdtempSync(join(tmpdir(), 'runtime-config-'));
const GLOBAL = '__APP_CONFIG__';
const opts = { clientId: 'my-client', realm: 'ronl' };

const good = {
  BACKEND_URL: 'https://b.example/',
  KEYCLOAK_URL: 'https://k.example',
  OPERATON_URL: 'https://o.example',
};
const expected = {
  backendUrl: 'https://b.example',
  keycloakUrl: 'https://k.example',
  keycloakRealm: 'ronl',
  keycloakClientId: 'my-client',
  operatonUrl: 'https://o.example',
};

// Run configFromEnv and return either the config or { problems }.
function run(env, o = opts) {
  try {
    return R.configFromEnv(env, o);
  } catch (e) {
    if (!(e instanceof R.RuntimeConfigError)) throw e;
    return { problems: e.problems };
  }
}

// ── configFromEnv ───────────────────────────────────────────────────────────
check('defaults, trailing slash stripped, client id from the caller', run(good), expected);

const prefixed = Object.fromEntries(Object.entries(good).map(([k, v]) => [`VITE_${k}`, v]));
check('a prefix reads prefixed keys', run(prefixed, { ...opts, prefix: 'VITE_' }), expected);

const missing = run({});
check('missing settings: one problem each, in order', missing.problems?.length, 3);
check(
  'missing settings name their variables in order',
  missing.problems?.map((p) => p.split(' ')[0]),
  ['BACKEND_URL', 'KEYCLOAK_URL', 'OPERATON_URL']
);
check(
  'a prefixed problem starts with the full variable name',
  run({}, { ...opts, prefix: 'VITE_' }).problems?.[0].startsWith('VITE_BACKEND_URL'),
  true
);

for (const empty of ['', '   ']) {
  const r = run({ ...good, BACKEND_URL: empty });
  check(
    `empty value ${JSON.stringify(empty)} counts as missing`,
    [r.problems?.length, r.problems?.[0].startsWith('BACKEND_URL')],
    [1, true]
  );
}

for (const dirty of ['https://b.example\r', ' https://b.example \n']) {
  check(
    `value ${JSON.stringify(dirty)} is trimmed`,
    run({ ...good, BACKEND_URL: dirty }).backendUrl,
    'https://b.example'
  );
}

for (const bad of [
  'ftp://b.example',
  'javascript:alert(1)',
  'https://u:p@b.example',
  'https://b.example?x=1',
  'https://b.example#f',
  'https://b.example?',
  'https://b.example#',
  'not a url',
]) {
  const r = run({ ...good, BACKEND_URL: bad });
  check(
    `refused: ${bad}`,
    [r.problems?.length, r.problems?.[0].startsWith('BACKEND_URL')],
    [1, true]
  );
}

const other = run({ ...good, KEYCLOAK_REALM: 'other', KEYCLOAK_CLIENT_ID: 'c' });
check(
  'realm and client id override the defaults',
  [other.keycloakRealm, other.keycloakClientId],
  ['other', 'c']
);
check(
  'an empty realm falls back to the realm the caller passed',
  run({ ...good, KEYCLOAK_REALM: '' }).keycloakRealm,
  'ronl'
);
check(
  'a realm the caller did not pass and the environment lacks is left unset',
  run(good, { clientId: 'my-client' }).keycloakRealm,
  undefined
);
check(
  'SETTINGS lists the keys in order, required only on the three URLs',
  R.SETTINGS.map((s) => [s.key, s.required]),
  [
    ['backendUrl', true],
    ['keycloakUrl', true],
    ['keycloakRealm', false],
    ['keycloakClientId', false],
    ['operatonUrl', true],
  ]
);

// A refused value must never be echoed: it may carry credentials.
const creds = run({ ...good, BACKEND_URL: 'https://u:p@b.example' });
check(
  'a refused URL with credentials is not echoed',
  [creds.problems?.length, creds.problems?.[0].includes('u:p'), creds.problems?.[0].includes('p@')],
  [1, false, false]
);

// ── renderConfig / readConfigFile ───────────────────────────────────────────
const nasty = { ...expected, keycloakRealm: 'a"b</script>\nc' };
const file = join(tmp, 'config.js');
const rendered = R.renderConfig(nasty, { globalName: '__TTL_CONFIG__' });
writeFileSync(file, rendered);
check('the rendered text has no closing script tag', rendered.includes('</script>'), false);
check('the rendered text ends in a newline', rendered.endsWith(';\n'), true);
const back = R.readConfigFile(file, { globalName: '__TTL_CONFIG__' });
check('render then read round-trips awkward values', back, nasty);
check('the object read back is frozen', Object.isFrozen(back), true);

let threw = false;
try {
  R.renderConfig(expected, { globalName: 'x; alert(1)' });
} catch {
  threw = true;
}
check('a bad global name throws', threw, true);

check(
  'a missing file reads as null',
  R.readConfigFile(join(tmp, 'nope.js'), { globalName: GLOBAL }),
  null
);
const html = join(tmp, 'index.html.js');
writeFileSync(html, '<!doctype html>\n<html></html>\n');
check('an HTML file reads as null', R.readConfigFile(html, { globalName: GLOBAL }), null);

// ── checkDist ───────────────────────────────────────────────────────────────
const dist = join(tmp, 'dist');
mkdirSync(join(dist, 'assets'), { recursive: true });
writeFileSync(join(dist, 'config.js'), R.renderConfig(expected, { globalName: GLOBAL }));
writeFileSync(join(dist, 'assets', 'index-abc.js'), 'console.log("clean");');
const base = {
  globalName: GLOBAL,
  backendUrl: expected.backendUrl,
  keycloakUrl: expected.keycloakUrl,
  forbidden: ['acc.backend.example'],
};
check('a matching dist has no problems', R.checkDist(dist, base), []);

const wrong = R.checkDist(dist, { ...base, backendUrl: 'https://other.example' });
check(
  'a wrong backendUrl gives one problem naming it',
  [wrong.length, wrong[0]?.includes('backendUrl')],
  [1, true]
);

writeFileSync(join(dist, 'assets', 'index-abc.js'), 'fetch("https://acc.backend.example/x")');
const leaked = R.checkDist(dist, base);
check(
  'a forbidden string in an asset names the file and the string',
  [leaked.length, leaked[0]?.includes('index-abc.js'), leaked[0]?.includes('acc.backend.example')],
  [1, true, true]
);

const noAssets = join(tmp, 'no-assets');
mkdirSync(noAssets);
writeFileSync(join(noAssets, 'config.js'), R.renderConfig(expected, { globalName: GLOBAL }));
check('a dist without assets/ gives one problem', R.checkDist(noAssets, base), [
  `assets/ not found in ${noAssets}`,
]);

writeFileSync(join(dist, 'assets', 'index-abc.js'), 'console.log("clean");');
const wrongKc = R.checkDist(dist, { ...base, keycloakUrl: 'https://other.example' });
check(
  'a wrong keycloakUrl gives one problem naming it',
  [wrongKc.length, wrongKc[0]?.includes('keycloakUrl')],
  [1, true]
);

const empty = join(tmp, 'empty');
mkdirSync(join(empty, 'assets'), { recursive: true });
check('a missing config.js gives one problem', R.checkDist(empty, base).length, 1);

// ── the command ─────────────────────────────────────────────────────────────
const SCRIPT = fileURLToPath(new URL('./runtime-config.mjs', import.meta.url));
const out = join(tmp, 'cli-config.js');
const cli = (env) =>
  spawnSync(
    process.execPath,
    [
      SCRIPT,
      '--write',
      out,
      '--global',
      '__TTL_CONFIG__',
      '--client-id',
      'ttl-editor',
      '--realm',
      'ronl',
    ],
    { env, encoding: 'utf8' }
  );
const bad = cli({});
check('the command fails without settings', bad.status, 1);
check('and names the missing variable on stderr', bad.stderr.includes('BACKEND_URL'), true);
const noClient = spawnSync(
  process.execPath,
  [SCRIPT, '--write', out, '--global', '__TTL_CONFIG__', '--realm', 'ronl'],
  { env: good, encoding: 'utf8' }
);
check(
  '--write without --client-id fails naming it',
  [noClient.status, noClient.stderr.includes('--client-id')],
  [1, true]
);
const noRealm = spawnSync(
  process.execPath,
  [SCRIPT, '--write', out, '--global', '__TTL_CONFIG__', '--client-id', 'ttl-editor'],
  { env: good, encoding: 'utf8' }
);
check(
  '--write without --realm fails naming it',
  [noRealm.status, noRealm.stderr.includes('--realm')],
  [1, true]
);
const noBackend = spawnSync(process.execPath, [SCRIPT, '--check-dist', tmp, '--global', GLOBAL], {
  encoding: 'utf8',
});
check(
  '--check-dist without --backend fails naming it',
  [noBackend.status, noBackend.stderr.includes('--backend')],
  [1, true]
);
const ok = cli(good);
check('the command succeeds with the required settings', ok.status, 0);
check('and the file reads back', R.readConfigFile(out, { globalName: '__TTL_CONFIG__' }), {
  ...expected,
  keycloakClientId: 'ttl-editor',
});

// ── the Vite plugin ─────────────────────────────────────────────────────────
const viteEnv = {
  VITE_BACKEND_URL: 'https://b.example/',
  VITE_KEYCLOAK_URL: 'https://k.example',
  VITE_OPERATON_URL: 'https://o.example',
};
const makePlugin = () =>
  R.runtimeConfigPlugin({ globalName: '__TTL_CONFIG__', clientId: 'my-client', realm: 'ronl' });
const ttlExpected = { ...expected, keycloakClientId: 'my-client' };

function build(env) {
  const plugin = makePlugin();
  plugin.configResolved({ env });
  const emitted = [];
  const ctx = {
    emitFile: (f) => emitted.push(f),
    error: (m) => {
      throw new Error(m);
    },
  };
  plugin.generateBundle.call(ctx);
  return emitted;
}

check('the plugin is named runtime-config', makePlugin().name, 'runtime-config');

const emitted = build(viteEnv);
check(
  'the build emits one asset named config.js',
  [emitted.length, emitted[0]?.type, emitted[0]?.fileName],
  [1, 'asset', 'config.js']
);
const emittedFile = join(tmp, 'emitted-config.js');
writeFileSync(emittedFile, emitted[0]?.source ?? '');
check(
  'the emitted source reads back to the expected settings',
  R.readConfigFile(emittedFile, { globalName: '__TTL_CONFIG__' }),
  ttlExpected
);

let buildError = '';
try {
  build({});
} catch (e) {
  buildError = e.message;
}
check(
  'a build without settings fails naming VITE_BACKEND_URL',
  buildError.includes('VITE_BACKEND_URL'),
  true
);

// A configResolved with no settings must not throw: Vitest's test mode has none.
check(
  'configResolved does not throw without settings',
  (() => {
    makePlugin().configResolved({ env: {} });
    return true;
  })(),
  true
);

const htmlHook = makePlugin().transformIndexHtml;
check(
  'the html hook runs last and injects one config.js script first in head',
  [htmlHook.order, htmlHook.handler()],
  ['post', [{ tag: 'script', attrs: { src: '/config.js' }, injectTo: 'head-prepend' }]]
);

const logged = [];
function devHandler(plugin) {
  const routes = {};
  plugin.configureServer({
    middlewares: { use: (path, fn) => (routes[path] = fn) },
    config: { logger: { error: (m) => logged.push(m) } },
  });
  return routes['/config.js'];
}
function request(handler) {
  const res = {
    headers: {},
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    end(body) {
      this.body = body;
    },
  };
  handler({}, res);
  return res;
}

const devPlugin = makePlugin();
devPlugin.configResolved({ env: viteEnv });
const handler = devHandler(devPlugin);
check('the dev server registers a /config.js handler', typeof handler, 'function');
const okRes = request(handler);
check(
  'dev: 200, text/javascript, no-store',
  [
    okRes.statusCode ?? 200,
    okRes.headers['content-type']?.startsWith('text/javascript'),
    okRes.headers['cache-control'],
  ],
  [200, true, 'no-store']
);
const devFile = join(tmp, 'dev-config.js');
writeFileSync(devFile, okRes.body ?? '');
check(
  'dev: the body reads back to the expected settings',
  R.readConfigFile(devFile, { globalName: '__TTL_CONFIG__' }),
  ttlExpected
);

// Review Focus 3: the body follows the resolved env, nothing is cached.
devPlugin.configResolved({ env: { ...viteEnv, VITE_BACKEND_URL: 'https://local.example' } });
const overridden = request(handler);
writeFileSync(devFile, overridden.body ?? '');
check(
  'dev: a second configResolved changes the served backendUrl',
  R.readConfigFile(devFile, { globalName: '__TTL_CONFIG__' })?.backendUrl,
  'https://local.example'
);

const noSettings = makePlugin();
noSettings.configResolved({ env: {} });
const errRes = request(devHandler(noSettings));
check(
  'dev without settings: 200, no-store, the body names VITE_BACKEND_URL',
  [errRes.statusCode, errRes.body?.includes('VITE_BACKEND_URL'), errRes.headers['cache-control']],
  [200, true, 'no-store']
);
const errFile = join(tmp, 'dev-error-config.js');
writeFileSync(errFile, errRes.body ?? '');
check(
  'dev without settings: evaluating the body sets no global',
  R.readConfigFile(errFile, { globalName: '__TTL_CONFIG__' }),
  null
);
check(
  'dev without settings: the Vite logger gets one prefixed line per problem',
  [logged.length, logged[0]?.startsWith('[runtime-config] VITE_BACKEND_URL')],
  [3, true]
);

rmSync(tmp, { recursive: true, force: true });

// ── summary ─────────────────────────────────────────────────────────────────
if (failures.length) {
  console.error(`FAIL: ${failures.length} of ${passed + failures.length} checks\n`);
  for (const f of failures) console.error(`  ✗ ${f}\n`);
  process.exit(1);
}
console.log(`PASS: ${passed} checks`);
