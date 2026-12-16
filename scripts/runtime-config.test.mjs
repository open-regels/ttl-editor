// Tests for runtime-config.mjs. Self-contained, like the other scripts/*.test.mjs:
// no test runner, prints a PASS count, exits 1 on any failure.
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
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
const SCRIPT = fileURLToPath(new URL('./runtime-config.mjs', import.meta.url));
const APP_FILE = fileURLToPath(new URL('../runtime-config.json', import.meta.url));

// A descriptor of the same shape as the editor's, under another global and
// client id, so the tests show that nothing comes from the shared file itself.
const rawDescriptor = {
  global: '__APP_CONFIG__',
  settings: [
    { key: 'backendUrl', variable: 'BACKEND_URL', type: 'url' },
    { key: 'keycloakUrl', variable: 'KEYCLOAK_URL', type: 'url' },
    { key: 'keycloakRealm', variable: 'KEYCLOAK_REALM', type: 'name', default: 'ronl' },
    { key: 'keycloakClientId', variable: 'KEYCLOAK_CLIENT_ID', type: 'name', default: 'my-client' },
    { key: 'operatonUrl', variable: 'OPERATON_URL', type: 'url' },
  ],
};
const DESC = R.validateDescriptor(rawDescriptor);
// The editor's own descriptor, as the build reads it.
const APP = R.loadDescriptor(APP_FILE);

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
function run(env, o = {}, descriptor = DESC) {
  try {
    return R.configFromEnv(env, descriptor, o);
  } catch (e) {
    if (!(e instanceof R.RuntimeConfigError)) throw e;
    return { problems: e.problems };
  }
}

// Validate a descriptor and return either it or { problems }.
function describe(raw, source) {
  try {
    return R.validateDescriptor(raw, source);
  } catch (e) {
    if (!(e instanceof R.DescriptorError)) throw e;
    return { problems: e.problems };
  }
}
const withSetting = (i, patch) => ({
  ...rawDescriptor,
  settings: rawDescriptor.settings.map((s, j) => (j === i ? { ...s, ...patch } : s)),
});

// ── the descriptor ──────────────────────────────────────────────────────────
check('the descriptor in memory is accepted', DESC.settings.length, 5);
check(
  "the editor's descriptor: global, keys in order, variables, types and defaults",
  [APP.global, APP.settings.map((s) => [s.key, s.variable, s.type, s.default ?? null])],
  [
    '__TTL_CONFIG__',
    [
      ['backendUrl', 'BACKEND_URL', 'url', null],
      ['keycloakUrl', 'KEYCLOAK_URL', 'url', null],
      ['keycloakRealm', 'KEYCLOAK_REALM', 'name', 'ronl'],
      ['keycloakClientId', 'KEYCLOAK_CLIENT_ID', 'name', 'ttl-editor'],
      ['operatonUrl', 'OPERATON_URL', 'url', null],
    ],
  ]
);
check(
  'a checked descriptor is frozen',
  [Object.isFrozen(DESC), Object.isFrozen(DESC.settings[0])],
  [true, true]
);

for (const bad of ['TTL_CONFIG', '__ttl_CONFIG__', '__TTL_CONFIG__; alert(1)', 42, undefined]) {
  const r = describe({ ...rawDescriptor, global: bad }, 'app.json');
  check(
    `refused: global ${JSON.stringify(bad)}`,
    [r.problems?.length, r.problems?.[0].startsWith('app.json: "global"')],
    [1, true]
  );
}

const descriptorRefusals = [
  ['a missing key', withSetting(1, { key: undefined }), 'settings[1] has no "key"'],
  ['an empty key', withSetting(1, { key: '' }), 'settings[1] has no "key"'],
  ['a key that is no identifier', withSetting(1, { key: 'a-b' }), 'not a JavaScript identifier'],
  ['a duplicate key', withSetting(1, { key: 'backendUrl' }), 'backendUrl occurs twice'],
  ['a missing variable', withSetting(2, { variable: undefined }), 'settings[2] has no "variable"'],
  ['a malformed variable', withSetting(2, { variable: 'A B' }), 'not an environment variable'],
  ['a duplicate variable', withSetting(4, { variable: 'BACKEND_URL' }), 'BACKEND_URL occurs twice'],
  ['an unknown type', withSetting(0, { type: 'email' }), '"type" must be one of url, name'],
  ['a missing type', withSetting(0, { type: undefined }), '"type" must be one of url, name'],
  ['an inherited type', withSetting(0, { type: 'toString' }), '"type" must be one of url, name'],
  ['a url default that is no url', withSetting(0, { default: 'ftp://x' }), 'http or https'],
  ['a name default with a space', withSetting(2, { default: 'a b' }), '"default" must contain'],
  ['an empty default', withSetting(2, { default: '' }), '"default" must be a non-empty string'],
  ['a default that is no string', withSetting(2, { default: 7 }), '"default" must be a non-emp'],
];
for (const [label, raw, needle] of descriptorRefusals) {
  const r = describe(raw, 'app.json');
  check(
    `descriptor refused: ${label}, one problem naming the file`,
    [
      r.problems?.length,
      r.problems?.[0].startsWith('app.json: '),
      r.problems?.[0].includes(needle),
    ],
    [1, true, true]
  );
}
check(
  'descriptor refused: a misspelt default, naming the field and the setting',
  describe(withSetting(2, { defualt: 'ronl', default: undefined }), 'app.json').problems,
  ['app.json: settings[2] (keycloakRealm): unknown field "defualt"']
);
check(
  'descriptor refused: an unknown field on a setting without a key still names its index',
  describe(withSetting(0, { key: undefined, extra: 1 }), 'app.json').problems,
  ['app.json: settings[0]: unknown field "extra"', 'app.json: settings[0] has no "key"']
);
check(
  'descriptor refused: an unknown top-level field',
  describe({ ...rawDescriptor, globl: '__X_CONFIG__' }, 'app.json').problems,
  ['app.json: unknown field "globl"']
);
check(
  'descriptor refused: no settings',
  describe({ global: '__APP_CONFIG__', settings: [] }, 'app.json').problems,
  ['app.json: "settings" must be a non-empty array']
);
check('descriptor refused: not an object', describe([], 'app.json').problems, [
  'app.json: must be a JSON object',
]);
check(
  'descriptor refused: every problem is reported at once',
  describe({ global: 'x', settings: [{ key: 'a', variable: 'A', type: 'nope' }] }, 'app.json')
    .problems?.length,
  2
);
check(
  'a url default is cleaned like a value',
  R.validateDescriptor(withSetting(0, { default: 'https://d.example/' })).settings[0].default,
  'https://d.example'
);

const descFile = join(tmp, 'runtime-config.json');
writeFileSync(descFile, '{ "global": ');
let loadError = null;
try {
  R.loadDescriptor(descFile);
} catch (e) {
  loadError = e;
}
check(
  'loadDescriptor: invalid JSON names the file',
  [loadError instanceof R.DescriptorError, loadError?.problems],
  [true, [`${descFile}: is not valid JSON`]]
);
loadError = null;
try {
  R.loadDescriptor(join(tmp, 'absent.json'));
} catch (e) {
  loadError = e;
}
check(
  'loadDescriptor: a missing file names the file',
  [loadError instanceof R.DescriptorError, loadError?.problems?.[0].includes('absent.json')],
  [true, true]
);
writeFileSync(descFile, JSON.stringify(withSetting(0, { type: 'email' })));
loadError = null;
try {
  R.loadDescriptor(descFile);
} catch (e) {
  loadError = e;
}
check(
  'loadDescriptor: a bad descriptor names the file',
  loadError?.problems?.[0].startsWith(`${descFile}: settings[0]`),
  true
);

// ── the name type ───────────────────────────────────────────────────────────
for (const value of ['ronl', 'ttl-editor', 'a.b_c-1', 'x'.repeat(255)]) {
  check(
    `name accepted: ${value.length > 20 ? `${value.length} characters` : value}`,
    run({ ...good, KEYCLOAK_REALM: value }).keycloakRealm,
    value
  );
}
for (const value of ['a b', '<x>', 'x'.repeat(256), 'a/b', 'é']) {
  const r = run({ ...good, KEYCLOAK_CLIENT_ID: value });
  check(
    `name refused: ${value.length > 20 ? `${value.length} characters` : value}, value not echoed`,
    [
      r.problems?.length,
      r.problems?.[0].startsWith('KEYCLOAK_CLIENT_ID'),
      r.problems?.[0].includes(value),
    ],
    [1, true, false]
  );
}

// ── configFromEnv ───────────────────────────────────────────────────────────
check('defaults, trailing slash stripped, client id from the descriptor', run(good), expected);

const prefixed = Object.fromEntries(Object.entries(good).map(([k, v]) => [`VITE_${k}`, v]));
check('a prefix reads prefixed keys', run(prefixed, { prefix: 'VITE_' }), expected);

const missing = run({});
check('missing settings: one problem each, in order', missing.problems?.length, 3);
check(
  'missing settings name their variables in order',
  missing.problems?.map((p) => p.split(' ')[0]),
  ['BACKEND_URL', 'KEYCLOAK_URL', 'OPERATON_URL']
);
check(
  'a prefixed problem starts with the full variable name',
  run({}, { prefix: 'VITE_' }).problems?.[0].startsWith('VITE_BACKEND_URL'),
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
  'an empty realm falls back to the default in the descriptor',
  run({ ...good, KEYCLOAK_REALM: '' }).keycloakRealm,
  'ronl'
);
const noDefault = R.validateDescriptor(withSetting(2, { default: undefined }));
const required = run(good, {}, noDefault);
check('a setting without a default is required', required.problems, [
  'KEYCLOAK_REALM is required but not set',
]);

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
const rendered = R.renderConfig(nasty, APP);
writeFileSync(file, rendered);
check('the rendered text has no closing script tag', rendered.includes('</script>'), false);
check('the rendered text ends in a newline', rendered.endsWith(';\n'), true);
const back = R.readConfigFile(file, APP);
check('render then read round-trips awkward values', back, nasty);
check('the object read back is frozen', Object.isFrozen(back), true);
check(
  'the rendered text sets the global the descriptor names',
  R.renderConfig({}, DESC),
  'window.__APP_CONFIG__ = Object.freeze({});\n'
);

let threw = false;
try {
  R.renderConfig(expected, { ...DESC, global: 'x; alert(1)' });
} catch {
  threw = true;
}
check('a bad global name throws', threw, true);

check('a missing file reads as null', R.readConfigFile(join(tmp, 'nope.js'), DESC), null);
const html = join(tmp, 'index.html.js');
writeFileSync(html, '<!doctype html>\n<html></html>\n');
check('an HTML file reads as null', R.readConfigFile(html, DESC), null);

// ── checkDist ───────────────────────────────────────────────────────────────
const dist = join(tmp, 'dist');
mkdirSync(join(dist, 'assets'), { recursive: true });
writeFileSync(join(dist, 'config.js'), R.renderConfig(expected, DESC));
writeFileSync(join(dist, 'assets', 'index-abc.js'), 'console.log("clean");');
const base = {
  expect: { backendUrl: expected.backendUrl, keycloakUrl: expected.keycloakUrl },
  forbidden: ['acc.backend.example'],
};
check('a matching dist has no problems', R.checkDist(dist, DESC, base), []);

const wrong = R.checkDist(dist, DESC, {
  ...base,
  expect: { ...base.expect, backendUrl: 'https://other.example' },
});
check(
  'a wrong backendUrl gives one problem naming it',
  [wrong.length, wrong[0]?.includes('backendUrl')],
  [1, true]
);

writeFileSync(join(dist, 'assets', 'index-abc.js'), 'fetch("https://acc.backend.example/x")');
const leaked = R.checkDist(dist, DESC, base);
check(
  'a forbidden string in an asset names the file and the string',
  [leaked.length, leaked[0]?.includes('index-abc.js'), leaked[0]?.includes('acc.backend.example')],
  [1, true, true]
);

const noAssets = join(tmp, 'no-assets');
mkdirSync(noAssets);
writeFileSync(join(noAssets, 'config.js'), R.renderConfig(expected, DESC));
check('a dist without assets/ gives one problem', R.checkDist(noAssets, DESC, base), [
  `assets/ not found in ${noAssets}`,
]);

writeFileSync(join(dist, 'assets', 'index-abc.js'), 'console.log("clean");');
const wrongKc = R.checkDist(dist, DESC, {
  ...base,
  expect: { ...base.expect, keycloakUrl: 'https://other.example' },
});
check(
  'a wrong keycloakUrl gives one problem naming it',
  [wrongKc.length, wrongKc[0]?.includes('keycloakUrl')],
  [1, true]
);
check(
  'any setting can be expected, here a default',
  R.checkDist(dist, DESC, { expect: { keycloakClientId: 'my-client' } }),
  []
);
check(
  'an expected key the descriptor lacks is a problem',
  R.checkDist(dist, DESC, { expect: { nope: 'x' } }),
  ['nope is not a setting in the descriptor']
);
check('config.js under another global reads as missing', R.checkDist(dist, APP, base), [
  `config.js is missing or unreadable in ${dist}`,
]);

const empty = join(tmp, 'empty');
mkdirSync(join(empty, 'assets'), { recursive: true });
check('a missing config.js gives one problem', R.checkDist(empty, DESC, base).length, 1);

// ── argument parsing ────────────────────────────────────────────────────────
check(
  '--expect repeats; other flags take one value',
  R.parseArgs(['--check-dist', 'd', '--expect', 'a=1', '--app', 'x.json', '--expect', 'b=2=3']),
  { expect: ['a=1', 'b=2=3'], 'check-dist': 'd', app: 'x.json' }
);
check('a flag followed by another flag has no value', R.parseArgs(['--app', '--expect', 'a=1']), {
  expect: ['a=1'],
});
check('--expect pairs split at the first =', R.parseExpect(['a=1', 'b=2=3', 'c=']), {
  a: '1',
  b: '2=3',
  c: '',
});
for (const [label, pairs, problems] of [
  ['a pair without =', ['a'], ['each --expect must be key=value']],
  ['a pair without a key', ['=1'], ['each --expect must be key=value']],
  ['no pairs', [], ['at least one --expect key=value is required']],
  ['a key that is no identifier', ['a-b=1'], ['--expect a-b is not a JavaScript identifier']],
  [
    'a repeated key, named without its values',
    ['backendUrl=https://a.example', 'backendUrl=https://b.example'],
    ['--expect backendUrl occurs twice'],
  ],
]) {
  let got = null;
  try {
    R.parseExpect(pairs);
  } catch (e) {
    got = e.problems;
  }
  check(`--expect refused: ${label}`, got, problems);
}

// `__proto__` must not vanish into the prototype and leave nothing to compare.
const protoExpect = R.parseExpect(['__proto__=x']);
check(
  '--expect __proto__=x is kept as an own key',
  [Object.getPrototypeOf(protoExpect), Object.keys(protoExpect)],
  [null, ['__proto__']]
);
check(
  'and checkDist reports it rather than comparing nothing',
  R.checkDist(dist, DESC, { expect: protoExpect }),
  ['__proto__ is not a setting in the descriptor']
);
check('checkDist with nothing expected is a problem', R.checkDist(dist, DESC, { expect: {} }), [
  'nothing is expected of config.js',
]);
check('checkDist without an expect argument is a problem', R.checkDist(dist, DESC), [
  'nothing is expected of config.js',
]);

// ── the command ─────────────────────────────────────────────────────────────
const out = join(tmp, 'cli-config.js');
const spawn = (args, env = {}) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { env, encoding: 'utf8' });
const noStack = (r) => !/^\s+at /m.test(r.stderr);
const cli = (env) => spawn(['--write', out, '--app', APP_FILE], env);

const bad = cli({});
check('the command fails without settings', bad.status, 1);
check('and names the missing variable on stderr', bad.stderr.includes('BACKEND_URL'), true);

const noApp = spawn(['--write', out], good);
check(
  '--write without --app fails naming it, no stack trace',
  [noApp.status, noApp.stderr.split('\n')[0], noStack(noApp)],
  [1, 'missing --app', true]
);
const absentApp = spawn(['--write', out, '--app', join(tmp, 'absent.json')], good);
check(
  '--app naming a missing file: one line naming it, exit 1, no stack trace',
  [
    absentApp.status,
    absentApp.stderr.trim().split('\n').length,
    absentApp.stderr.includes('absent.json'),
    noStack(absentApp),
  ],
  [1, 1, true, true]
);
const badApp = spawn(['--check-dist', dist, '--app', descFile, '--expect', 'backendUrl=x'], good);
check(
  '--app naming a bad descriptor: names the file, exit 1, no stack trace',
  [badApp.status, badApp.stderr.startsWith(descFile), noStack(badApp)],
  [1, true, true]
);
const noExpect = spawn(['--check-dist', dist, '--app', APP_FILE]);
check(
  '--check-dist without --expect fails naming it',
  [noExpect.status, noExpect.stderr.includes('--expect'), noStack(noExpect)],
  [1, true, true]
);
const badExpect = spawn(['--check-dist', dist, '--app', APP_FILE, '--expect', 'backendUrl']);
check(
  '--check-dist with an --expect lacking = fails',
  [badExpect.status, badExpect.stderr.trim(), noStack(badExpect)],
  [1, 'each --expect must be key=value', true]
);
const noCheckApp = spawn(['--check-dist', dist, '--expect', 'backendUrl=x']);
check(
  '--check-dist without --app fails naming it',
  [noCheckApp.status, noCheckApp.stderr.split('\n')[0]],
  [1, 'missing --app']
);

const ok = cli(good);
check('the command succeeds with the required settings', ok.status, 0);
check('and the file reads back', R.readConfigFile(out, APP), {
  ...expected,
  keycloakClientId: 'ttl-editor',
});

writeFileSync(descFile, JSON.stringify(rawDescriptor));
const args = (...expect) => [
  '--check-dist',
  dist,
  '--app',
  descFile,
  ...expect.flatMap((e) => ['--expect', e]),
  '--forbid',
  'acc.backend.example',
];
const consistent = spawn(args(`backendUrl=${expected.backendUrl}`, 'keycloakClientId=my-client'));
check('--check-dist passes a matching dist', [consistent.status, consistent.stderr], [0, '']);
const inconsistent = spawn(args(`backendUrl=${expected.backendUrl}`, 'keycloakUrl=https://x'));
check(
  '--check-dist fails a mismatch, naming the key',
  [inconsistent.status, inconsistent.stderr.startsWith('keycloakUrl is ')],
  [1, true]
);

// ── the Vite plugin ─────────────────────────────────────────────────────────
const viteEnv = {
  VITE_BACKEND_URL: 'https://b.example/',
  VITE_KEYCLOAK_URL: 'https://k.example',
  VITE_OPERATON_URL: 'https://o.example',
};
const makePlugin = () => R.runtimeConfigPlugin({ descriptor: APP });
const ttlExpected = { ...expected, keycloakClientId: 'ttl-editor' };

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

let pluginError = null;
try {
  R.runtimeConfigPlugin({ descriptor: withSetting(0, { type: 'email' }) });
} catch (e) {
  pluginError = e;
}
check('the plugin refuses a bad descriptor', pluginError instanceof R.DescriptorError, true);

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
  R.readConfigFile(emittedFile, APP),
  ttlExpected
);
check(
  'the plugin uses the global the descriptor names',
  build({
    VITE_BACKEND_URL: 'https://b.example',
    VITE_KEYCLOAK_URL: 'https://k.example',
    VITE_OPERATON_URL: 'https://o.example',
  })[0]?.source.startsWith('window.__TTL_CONFIG__ = '),
  true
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
  R.readConfigFile(devFile, APP),
  ttlExpected
);

// Review Focus 3: the body follows the resolved env, nothing is cached.
devPlugin.configResolved({ env: { ...viteEnv, VITE_BACKEND_URL: 'https://local.example' } });
const overridden = request(handler);
writeFileSync(devFile, overridden.body ?? '');
check(
  'dev: a second configResolved changes the served backendUrl',
  R.readConfigFile(devFile, APP)?.backendUrl,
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
  R.readConfigFile(errFile, APP),
  null
);
check(
  'dev without settings: the Vite logger gets one prefixed line per problem',
  [logged.length, logged[0]?.startsWith('[runtime-config] VITE_BACKEND_URL')],
  [3, true]
);

// ── the shared file is guarded by a fingerprint ─────────────────────────────
// This repository owns runtime-config.mjs; the Linked Data Explorer holds a byte
// copy and checks it against the same runtime-config.fingerprint.json. A change
// to the module therefore needs both repositories and both fingerprints. The
// sha256 is of the LF-normalised bytes, so a CRLF checkout on Windows still matches.
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const normalise = (text) => text.replace(/\r\n/g, '\n');
const fingerprint = JSON.parse(
  readFileSync(new URL('./runtime-config.fingerprint.json', import.meta.url), 'utf8')
);
function fingerprintProblem(text) {
  return sha256(normalise(text)) === fingerprint.sha256
    ? null
    : `${fingerprint.file} differs from runtime-config.fingerprint.json: change it in both repositories and update both fingerprints`;
}
const copy = readFileSync(SCRIPT, 'utf8');
check('the module matches its fingerprint', fingerprintProblem(copy), null);
check(
  'a CRLF checkout of the module still matches',
  fingerprintProblem(normalise(copy).replace(/\n/g, '\r\n')),
  null
);
check(
  'a tampered module is refused, naming the file',
  fingerprintProblem(`${copy}\n// x`)?.startsWith('runtime-config.mjs differs'),
  true
);

rmSync(tmp, { recursive: true, force: true });

// ── summary ─────────────────────────────────────────────────────────────────
if (failures.length) {
  console.error(`FAIL: ${failures.length} of ${passed + failures.length} checks\n`);
  for (const f of failures) console.error(`  ✗ ${f}\n`);
  process.exit(1);
}
console.log(`PASS: ${passed} checks`);
