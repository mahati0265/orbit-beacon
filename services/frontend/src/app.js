const API = '/api';

async function loadOrders() {
  try {
    const res = await fetch(API + '/orders');
    if (!res.ok) return;
    const orders = await res.json();
    const list = document.getElementById('orders');
    list.replaceChildren();

    orders.forEach((o) => {
      const li = document.createElement('li');

      const idEl = document.createElement('b');
      idEl.textContent = '#' + o.id;

      const detailsText = document.createTextNode(' ' + o.customer + ' - ' + o.item + ' ');

      const statusEl = document.createElement('em');
      statusEl.textContent = o.status;

      const etaText = document.createTextNode(' (' + o.eta_text + ')');

      li.append(idEl, detailsText, statusEl, etaText);
      list.appendChild(li);
    });
  } catch (err) {
    console.error('Failed to load orders:', err);
  }
}

document.getElementById('add').addEventListener('click', async () => {
  const customerInput = document.getElementById('customer');
  const itemInput = document.getElementById('item');
  const msgEl = document.getElementById('msg');

  const customer = customerInput.value;
  const item = itemInput.value;

  const res = await fetch(API + '/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customer, item }),
  });

  if (res.ok) {
    msgEl.textContent = 'Order placed!';
    customerInput.value = '';
    itemInput.value = '';
    loadOrders();
  } else {
    const errData = await res.json().catch(() => ({}));
    msgEl.textContent = errData.error || 'Something went wrong';
  }
});

loadOrders();
setInterval(loadOrders, 5000);