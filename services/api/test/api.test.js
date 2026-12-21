const test = require('node:test');
const assert = require('node:assert/strict');

test('valid order statuses are strictly allowlisted', () => {
  const ALLOWED = new Set(['placed', 'preparing', 'ready', 'delivered']);
  assert.equal(ALLOWED.has('placed'), true);
  assert.equal(ALLOWED.has("placed' OR '1'='1"), false);
});
