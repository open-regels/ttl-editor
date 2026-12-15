// Runtime configuration: one generator for `config.js`.
//
// This file is shared byte for byte with linked-data-explorer. Keep it free of
// anything app-specific or organisation-specific: the global's name, the default
// Keycloak client id and the default Keycloak realm are passed in by the caller. The point of sharing it is one generator for
// every place a config.js comes from, so they cannot drift: the dev server,
// the build, and the container entrypoint all produce the same file from the
// same rules.
//
// `config.js` is a classic script that sets a frozen `window.<globalName>`, so
// one build can serve any environment. Values come from environment variables
// (optionally prefixed, as Vite's `VITE_` paths are) and are validated here:
// URLs must be http(s) with no credentials, query or fragment; values are
// trimmed (a .env saved on Windows ends in CR); an empty value counts as
// missing; a trailing slash is removed. Every refusal names the variable.
//
// Node built-ins only.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

/** `name` is the environment variable, without prefix; `key` is the config key. */
export const SETTINGS = [
  { key: 'backendUrl', name: 'BACKEND_URL', required: true },
  { key: 'keycloakUrl', name: 'KEYCLOAK_URL', required: true },
  { key: 'keycloakRealm', name: 'KEYCLOAK_REALM', required: false },
  { key: 'keycloakClientId', name: 'KEYCLOAK_CLIENT_ID', required: false },
  { key: 'operatonUrl', name: 'OPERATON_URL', required: true },
];

const URL_KEYS = new Set(['backendUrl', 'keycloakUrl', 'operatonUrl']);

export class RuntimeConfigError extends Error {
  constructor(problems) {
    super(`Invalid runtime configuration:\n  ${problems.join('\n  ')}`);
    this.name = 'RuntimeConfigError';
    this.problems = problems;
  }
}

/** Returns the cleaned URL, or a string starting with `!` describing the refusal. */
function cleanUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return '!is not a valid URL';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '!must be an http or https URL';
  if (url.username || url.password) return '!must not contain a username or password';
  if (value.includes('?') || value.includes('#')) return '!must not contain a query or a fragment';
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

export function configFromEnv(env, { prefix = '', clientId, realm } = {}) {
  const config = {};
  const problems = [];
  for (const setting of SETTINGS) {
    const variable = `${prefix}${setting.name}`;
    const raw = typeof env[variable] === 'string' ? env[variable].trim() : '';
    const fallback =
      setting.key === 'keycloakClientId'
        ? clientId
        : setting.key === 'keycloakRealm'
          ? realm
          : undefined;
    if (raw === '') {
      if (setting.required) problems.push(`${variable} is required but not set`);
      else config[setting.key] = fallback;
      continue;
    }
    if (URL_KEYS.has(setting.key)) {
      const cleaned = cleanUrl(raw);
      if (cleaned.startsWith('!')) problems.push(`${variable} ${cleaned.slice(1)}`);
      else config[setting.key] = cleaned;
    } else {
      config[setting.key] = raw;
    }
  }
  if (problems.length) throw new RuntimeConfigError(problems);
  return config;
}

export function renderConfig(config, { globalName }) {
  if (!/^__[A-Z]+_CONFIG__$/.test(globalName)) {
    throw new Error(`Invalid global name: ${globalName}`);
  }
  // `<` is escaped so "</script>" cannot occur if the file is ever inlined.
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  return `window.${globalName} = Object.freeze(${json});\n`;
}

/** Evaluates a config.js in an empty context. Null if absent or not valid. */
export function readConfigFile(path, { globalName }) {
  try {
    const context = { window: {} };
    vm.runInNewContext(readFileSync(path, 'utf8'), context, { timeout: 1000 });
    return context.window[globalName] ?? null;
  } catch {
    return null;
  }
}

function* filesUnder(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* filesUnder(path);
    else yield path;
  }
}

/** Problems with a built dist/, or an empty array. */
export function checkDist(distDir, { globalName, backendUrl, keycloakUrl, forbidden = [] }) {
  const problems = [];
  const config = readConfigFile(join(distDir, 'config.js'), { globalName });
  if (!config) {
    problems.push(`config.js is missing or unreadable in ${distDir}`);
  } else {
    if (config.backendUrl !== backendUrl) {
      problems.push(`backendUrl is ${config.backendUrl}, expected ${backendUrl}`);
    }
    if (config.keycloakUrl !== keycloakUrl) {
      problems.push(`keycloakUrl is ${config.keycloakUrl}, expected ${keycloakUrl}`);
    }
  }
  // A dist that cannot be scanned must not pass the forbidden-string gate.
  try {
    for (const file of filesUnder(join(distDir, 'assets'))) {
      const text = readFileSync(file, 'utf8');
      for (const needle of forbidden) {
        if (needle && text.includes(needle)) problems.push(`${file} contains ${needle}`);
      }
    }
  } catch (e) {
    problems.push(
      e.code === 'ENOENT'
        ? `assets/ not found in ${distDir}`
        : `assets/ could not be scanned: ${e.message}`
    );
  }
  return problems;
}

// ── Vite plugin ─────────────────────────────────────────────────────────────
/**
 * Serves `/config.js` in dev and emits it into the build. It reads Vite's
 * resolved `config.env` (never the .env files itself), so Vite's precedence
 * holds: `.env.[mode].local` and `process.env` win as they do for the app.
 * Nothing is computed in `configResolved`: Vitest's `test` mode has no
 * settings, and the plugin must not throw there.
 */
export function runtimeConfigPlugin({ globalName, clientId, realm }) {
  let env = {};
  const render = () =>
    renderConfig(configFromEnv(env, { prefix: 'VITE_', clientId, realm }), { globalName });
  return {
    name: 'runtime-config',
    configResolved(resolved) {
      env = resolved.env ?? {};
    },
    // Injected here, not written in index.html: Vite warns about a classic
    // script it cannot bundle. Head-prepend puts it before the module script.
    transformIndexHtml: {
      order: 'post',
      handler() {
        return [{ tag: 'script', attrs: { src: '/config.js' }, injectTo: 'head-prepend' }];
      },
    },
    configureServer(server) {
      server.middlewares.use('/config.js', (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        try {
          res.statusCode = 200;
          res.end(render());
        } catch (e) {
          if (!(e instanceof RuntimeConfigError)) throw e;
          // A classic script that answers 500 is never executed, so its
          // console.error would never show. Answer 200: the global stays unset,
          // so the page shows its not-configured message, the browser console
          // says why, and so does the Vite terminal.
          for (const problem of e.problems) {
            server.config.logger.error(`[runtime-config] ${problem}`);
          }
          res.statusCode = 200;
          res.end(`console.error(${JSON.stringify(e.message).replace(/</g, '\\u003c')});\n`);
        }
      });
    },
    generateBundle() {
      let source;
      try {
        source = render();
      } catch (e) {
        if (e instanceof RuntimeConfigError) this.error(e.message);
        throw e;
      }
      this.emitFile({ type: 'asset', fileName: 'config.js', source });
    },
  };
}

// ── command line ────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1];
  return args;
}

function fail(problems) {
  for (const p of problems) console.error(p);
  process.exit(1);
}

const USAGE = [
  'usage: --write <path> --global <name> --client-id <id> --realm <name>',
  '       --check-dist <dir> --global <name> --backend <url> --keycloak <url> --forbid <a,b>',
];

function requireArgs(args, names) {
  const absent = names.filter((n) => !args[n]);
  if (absent.length) fail([`missing ${absent.map((n) => `--${n}`).join(', ')}`, ...USAGE]);
}

function main(argv) {
  const args = parseArgs(argv);
  if (args.write) {
    requireArgs(args, ['global', 'client-id', 'realm']);
    let config;
    try {
      config = configFromEnv(process.env, {
        clientId: args['client-id'],
        realm: args.realm,
      });
    } catch (e) {
      if (e instanceof RuntimeConfigError) fail(e.problems);
      throw e;
    }
    writeFileSync(args.write, renderConfig(config, { globalName: args.global }));
    console.log(`Wrote ${args.write}`);
  } else if (args['check-dist']) {
    requireArgs(args, ['global', 'backend', 'keycloak']);
    const problems = checkDist(args['check-dist'], {
      globalName: args.global,
      backendUrl: args.backend,
      keycloakUrl: args.keycloak,
      forbidden: (args.forbid ?? '').split(',').filter(Boolean),
    });
    if (problems.length) fail(problems);
    console.log(`${args['check-dist']} is consistent`);
  } else {
    fail(USAGE);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
