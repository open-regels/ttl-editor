// Checks for localGuard.mjs (#305). Named .check.mjs so Playwright, which
// collects *.spec.* and *.test.* under e2e/, never picks it up. Self-contained
// like scripts/*.test.mjs: no runner, prints a PASS count, exits 1 on failure.
// CI runs it right before the stack journeys.
import { ciProblems } from './localGuard.mjs';

let passed = 0;
const failures = [];
function ok(label, condition, detail) {
  if (condition) passed += 1;
  else failures.push(`${label}\n    got ${JSON.stringify(detail)}`);
}

const local = {
  backend: 'http://localhost:3001',
  operaton: 'http://127.0.0.1:8081',
  keycloak: 'http://[::1]:8080',
};
const acceptance = {
  backend: 'https://acc.backend.linkeddata.open-regels.nl',
  operaton: 'https://operaton.open-regels.nl',
  keycloak: 'https://acc.keycloak.open-regels.nl',
};

let p = ciProblems({}, acceptance);
ok('outside CI the guard is silent, acceptance included', p.length === 0, p);

p = ciProblems({ CI: 'true' }, local);
ok("in CI the runner's own services pass", p.length === 0, p);

for (const [name, label] of [
  ['backend', /backend/i],
  ['operaton', /operaton/i],
  ['keycloak', /keycloak/i],
]) {
  p = ciProblems({ CI: 'true' }, { ...local, [name]: acceptance[name] });
  ok(
    `in CI an off-runner ${name} is refused by name`,
    p.length === 1 && label.test(p[0]) && p[0].includes(acceptance[name]),
    p
  );
}

p = ciProblems({ CI: 'true', E2E_BASE_URL: 'https://acc.cpsv-editor.open-regels.nl' }, local);
ok('in CI E2E_BASE_URL is refused', p.length === 1 && p[0].includes('E2E_BASE_URL'), p);

p = ciProblems({ CI: 'true' }, { ...local, backend: 'not a url' });
ok('in CI an unparsable URL is a problem, not a throw', p.length === 1 && /backend/i.test(p[0]), p);

if (failures.length) {
  console.error(`${failures.length} FAILED, ${passed} passed:\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`localGuard.check: ${passed} PASS`);
