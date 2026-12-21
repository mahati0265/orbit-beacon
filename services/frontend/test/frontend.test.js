const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('frontend uses relative /api and avoids innerHTML', () => {
  const appJs = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  assert.equal(appJs.includes('localhost:3000'), false);
  assert.equal(appJs.includes('innerHTML'), false);
});
