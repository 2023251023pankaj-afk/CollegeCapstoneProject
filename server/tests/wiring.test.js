'use strict';

/**
 * Static wiring check.
 *
 * Every route in routes/index.js points at a controller function. If a handler
 * is renamed on one side only, Express throws "Route.get() requires a callback
 * function but got a [object Undefined]" *at boot*, which is a miserable way to
 * find out during a demo. These tests read the source and prove the two sides
 * still line up, without needing a database or a running server.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.resolve(__dirname, '..', 'src');
const routesSource = fs.readFileSync(path.join(SRC, 'routes', 'index.js'), 'utf8');

/** namespace -> resolved file path, from the require() lines at the top. */
function requireMap(source, fromDir) {
  const map = {};
  const pattern = /const\s+(\w+)\s*=\s*require\(['"](\.[^'"]+)['"]\)/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const [, name, relative] = match;
    const resolved = path.resolve(fromDir, relative);
    map[name] = fs.existsSync(`${resolved}.js`) ? `${resolved}.js` : path.join(resolved, 'index.js');
  }
  return map;
}

/** Names listed in `module.exports = { ... }`. */
function exportedNames(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const match = source.match(/module\.exports\s*=\s*\{([\s\S]*?)\}\s*;/);
  if (!match) return [];
  return match[1]
    .split(',')
    .map((entry) => entry.split(':')[0].trim())
    .filter((entry) => entry && !entry.startsWith('//'));
}

/** Every `namespace.handler` referenced inside a router.<method>(...) call. */
function routeHandlers(source) {
  const found = [];
  const routePattern = /router\.(get|post|put|patch|delete)\(([\s\S]*?)\n?\);/g;
  let match;
  while ((match = routePattern.exec(source)) !== null) {
    const [, method, body] = match;
    const url = (body.match(/['"]([^'"]+)['"]/) || [])[1];
    const handlerPattern = /\b([a-zA-Z_$][\w$]*)\.([a-zA-Z_$][\w$]*)\b/g;
    let handler;
    while ((handler = handlerPattern.exec(body)) !== null) {
      found.push({ method, url, namespace: handler[1], fn: handler[2] });
    }
  }
  return found;
}

const namespaces = requireMap(routesSource, path.join(SRC, 'routes'));
const handlers = routeHandlers(routesSource);

test('routes file was parsed', () => {
  assert.ok(handlers.length >= 10, `expected many routes, found ${handlers.length}`);
  assert.ok(Object.keys(namespaces).length >= 5);
});

test('every route handler exists in the module it comes from', () => {
  const cache = {};
  for (const { method, url, namespace, fn } of handlers) {
    const file = namespaces[namespace];
    if (!file) continue; // e.g. `res.json`, `new Date` - not a required module
    if (!cache[file]) cache[file] = exportedNames(file);
    assert.ok(
      cache[file].includes(fn),
      `${method.toUpperCase()} ${url} uses ${namespace}.${fn}, but ` +
        `${path.relative(SRC, file)} exports: ${cache[file].join(', ')}`
    );
  }
});

test('every required module actually exists on disk', () => {
  for (const [name, file] of Object.entries(namespaces)) {
    assert.ok(fs.existsSync(file), `routes/index.js requires "${name}" but ${file} is missing`);
  }
});

test('the app mounts the router and both error handlers, in the right order', () => {
  const appSource = fs.readFileSync(path.join(SRC, 'app.js'), 'utf8');
  const mountIndex = appSource.indexOf("app.use('/api', routes)");
  const notFoundIndex = appSource.indexOf('app.use(notFound)');
  const errorIndex = appSource.indexOf('app.use(errorHandler)');

  assert.ok(mountIndex > -1, 'the API router must be mounted');
  assert.ok(notFoundIndex > mountIndex, '404 handler must come after the routes');
  assert.ok(errorIndex > notFoundIndex, 'the error handler must be registered last');
});

test('the specific-path college routes are declared before the :collegeId route', () => {
  // Express matches in declaration order: if /colleges/:collegeId came first it
  // would swallow /colleges/filters and the app's filter screen would break.
  const filters = routesSource.indexOf("'/colleges/filters'");
  const compare = routesSource.indexOf("'/colleges/compare'");
  const detail = routesSource.indexOf("'/colleges/:collegeId'");

  assert.ok(filters > -1 && compare > -1 && detail > -1);
  assert.ok(filters < detail, '/colleges/filters must be declared before /colleges/:collegeId');
  assert.ok(compare < detail, '/colleges/compare must be declared before /colleges/:collegeId');
});

test('protected routes are actually protected', () => {
  const mustRequireAuth = [
    "'/profile'",
    "'/recommend'",
    "'/bookmarks'",
    "'/auth/me'",
  ];
  for (const route of mustRequireAuth) {
    const line = routesSource
      .split('\n')
      .find((candidate) => candidate.includes(route) && candidate.includes('router.'));
    assert.ok(line, `no route declaration found for ${route}`);
    assert.ok(
      line.includes('requireAuth'),
      `${route} must be guarded by requireAuth, got: ${line.trim()}`
    );
  }
});
