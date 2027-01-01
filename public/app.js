const $ = id => document.getElementById(id);
const form = $('booking-form');
const date = $('date');
const guests = $('guests');
let selected = '';
let availabilityRequest = 0;
let cancelling = null;
let menuDishes = [];
const quantities = new Map();

function localDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function displayDate(value) {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}
function message(text, error = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
}
async function request(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
const priceFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
function updateOrderTotal() {
  const cents = menuDishes.reduce((sum, dish) => sum + Math.round(dish.price * 100) * (quantities.get(dish.id) || 0), 0);
  $('order-total').textContent = priceFormat.format(cents / 100);
}
function renderPreorder() {
  const list = $('preorder-items');
  list.replaceChildren();
  if (!menuDishes.length) list.textContent = 'No dishes are available to order.';
  for (const dish of menuDishes) {
    const row = document.createElement('div');
    row.className = 'preorder-row';
    const label = document.createElement('label');
    label.htmlFor = `quantity-${dish.id}`;
    label.textContent = `${dish.name} · ${priceFormat.format(dish.price)}`;
    const quantity = document.createElement('input');
    quantity.id = label.htmlFor;
    quantity.type = 'number';
    quantity.min = '0';
    quantity.max = '20';
    quantity.step = '1';
    quantity.value = String(quantities.get(dish.id) || 0);
    quantity.addEventListener('change', () => {
      const count = Math.max(0, Math.min(20, Math.trunc(Number(quantity.value) || 0)));
      quantity.value = String(count);
      quantities.set(dish.id, count);
      updateOrderTotal();
    });
    row.append(label, quantity);
    list.append(row);
  }
  updateOrderTotal();
}
async function loadMenu() {
  const list = $('menu-list');
  try {
    const dishes = await request('/api/menu', { cache: 'no-store' });
    menuDishes = dishes;
    for (const id of quantities.keys()) if (!dishes.some(dish => dish.id === id)) quantities.delete(id);
    renderPreorder();
    list.replaceChildren();
    if (!dishes.length) { list.textContent = 'No dishes are available yet.'; return; }
    for (const dish of dishes) {
      const card = document.createElement('article');
      card.className = 'menu-item';
      const category = document.createElement('span');
      category.className = 'menu-category';
      category.textContent = dish.category;
      const name = document.createElement('h3');
      name.textContent = dish.name;
      const price = document.createElement('strong');
      price.textContent = priceFormat.format(dish.price);
      card.append(category, name, price);
      list.append(card);
    }
  } catch (error) {
    list.textContent = `Could not load menu. ${error.message}`;
    $('preorder-items').textContent = 'Menu unavailable. Refresh the menu to try again.';
  }
}
function selectTime(time) {
  selected = time;
  $('selected-time').textContent = time || 'Choose a slot';
  $('submit').disabled = !time;
  for (const button of $('slots').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.time === time));
}
async function loadAvailability() {
  const requestId = ++availabilityRequest;
  selectTime('');
  $('slots').replaceChildren();
  if (!date.value) return;
  $('slot-caption').textContent = 'Checking availability…';
  try {
    const slots = await request(`/api/availability?${new URLSearchParams({ date: date.value, guests: guests.value })}`);
    if (requestId !== availabilityRequest) return;
    $('slot-caption').textContent = `${displayDate(date.value)} · ${guests.value} ${guests.value === '1' ? 'guest' : 'guests'}`;
    for (const slot of slots) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'slot';
      button.dataset.time = slot.time;
      button.textContent = slot.time;
      button.disabled = !slot.available;
      button.setAttribute('aria-pressed', 'false');
      if (!slot.available) button.setAttribute('aria-label', `${slot.time}, unavailable`);
      button.addEventListener('click', () => { selectTime(slot.time); message(''); });
      $('slots').append(button);
    }
  } catch (error) {
    if (requestId === availabilityRequest) $('slot-caption').textContent = error.message;
  }
}
async function loadBookings() {
  const list = $('booking-list');
  try {
    const bookings = await request('/api/bookings');
    $('nav-count').textContent = bookings.length;
    list.replaceChildren();
    if (!bookings.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No upcoming reservations yet. Your confirmed bookings will appear here.';
      list.append(empty);
      return;
    }
    for (const booking of bookings) {
      const row = document.createElement('div');
      row.className = 'booking-row';
      const detail = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = booking.name;
      const meta = document.createElement('small');
      meta.textContent = `${displayDate(booking.date)} at ${booking.time} · ${booking.guests} ${booking.guests === 1 ? 'guest' : 'guests'} · Table ${booking.table_id}`;
      detail.append(name, meta);
      if (booking.items?.length) {
        const order = document.createElement('p');
        order.className = 'booking-order';
        order.textContent = `Food: ${booking.items.map(item => `${item.quantity} × ${item.name}`).join(', ')} · ${priceFormat.format(booking.order_total)}`;
        detail.append(order);
      }
      if (booking.order_notes) {
        const notes = document.createElement('small');
        notes.textContent = `Requests: ${booking.order_notes}`;
        detail.append(notes);
      }
      const button = document.createElement('button');
      button.className = 'secondary';
      button.type = 'button';
      button.textContent = 'Cancel';
      button.addEventListener('click', () => {
        cancelling = booking.id;
        $('cancel-detail').textContent = `${booking.name} · ${displayDate(booking.date)} at ${booking.time}`;
        $('cancel-dialog').showModal();
      });
      row.append(detail, button);
      list.append(row);
    }
  } catch (error) {
    list.textContent = `Could not load reservations. ${error.message}`;
  }
}
for (let n = 1; n <= 8; n++) guests.add(new Option(`${n} ${n === 1 ? 'guest' : 'guests'}`, String(n)));
guests.value = '2';
const today = new Date();
date.min = localDate(today);
if (today.getHours() >= 18) today.setDate(today.getDate() + 1);
date.value = localDate(today);
date.addEventListener('change', () => { message(''); loadAvailability(); });
guests.addEventListener('change', () => { message(''); loadAvailability(); });
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!selected) return;
  $('submit').disabled = true;
  try {
    const booking = await request('/api/bookings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: $('name').value, date: date.value, guests: guests.value, time: selected,
        items: [...quantities].filter(([, quantity]) => quantity > 0).map(([menu_id, quantity]) => ({ menu_id, quantity })),
        order_notes: $('order-notes').value
      })
    });
    message(`Reservation confirmed for ${booking.name} at ${booking.time}.`);
    $('name').value = '';
    $('order-notes').value = '';
    quantities.clear();
    renderPreorder();
    await Promise.all([loadAvailability(), loadBookings()]);
  } catch (error) {
    await loadAvailability();
    message(error.message, true);
  }
});
$('cancel-dialog').addEventListener('close', async () => {
  const id = cancelling;
  cancelling = null;
  if ($('cancel-dialog').returnValue !== 'cancel' || !id) return;
  try {
    await request(`/api/bookings/${id}`, { method: 'DELETE' });
    message('Reservation cancelled.');
    await Promise.all([loadAvailability(), loadBookings()]);
  } catch (error) { message(error.message, true); }
});
$('refresh').addEventListener('click', () => { loadBookings(); loadAvailability(); });
$('refresh-menu').addEventListener('click', loadMenu);
loadMenu();
loadAvailability();
loadBookings();
