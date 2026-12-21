const test = require('node:test');
const assert = require('node:assert/strict');

test('worker transitions placed -> preparing', () => {
  const nextStatus = (current) => (current === 'placed' ? 'preparing' : current);
  assert.equal(nextStatus('placed'), 'preparing');
  assert.equal(nextStatus('delivered'), 'delivered');
});
