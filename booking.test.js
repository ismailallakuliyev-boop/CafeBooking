import test from 'node:test';
import assert from 'node:assert/strict';
import { createBookingStore, BookingError } from '../src/booking.js';
import { createApp } from '../server.js';

const clock = () => new Date(2030, 0, 15, 8, 0);
const sample = { name: 'Alex Morgan', date: '2030-01-15', time: '10:00', guests: 2 };
function setup(t) {
  const store = createBookingStore(':memory:', clock);
  t.after(() => store.close());
  return store;
}
test('creates and lists a reservation with the smallest suitable table', t => {
  const store = setup(t);
  const booking = store.create(sample);
  assert.equal(booking.table_id, 1);
  assert.equal(booking.status, 'confirmed');
  assert.equal(store.list().length, 1);
});
test('overlapping reservations cannot reuse the same table', t => {
  const store = setup(t);
  const first = store.create({ ...sample, guests: 8 });
  assert.equal(first.table_id, 6);
  assert.equal(store.availability(sample.date, 8).find(s => s.time === '11:00').available, false);
  assert.throws(() => store.create({ ...sample, time: '11:00', guests: 8 }), e => e instanceof BookingError && e.status === 409);
  assert.equal(store.create({ ...sample, time: '12:00', guests: 8 }).table_id, 6);
});
test('cancellation frees the table and removes the booking from the list', t => {
  const store = setup(t);
  const booking = store.create({ ...sample, guests: 8 });
  store.cancel(booking.id);
  assert.equal(store.list().length, 0);
  assert.equal(store.availability(sample.date, 8).find(s => s.time === '10:00').available, true);
  assert.throws(() => store.cancel(booking.id), e => e.status === 404);
});
test('rejects invalid names, dates, party sizes and past slots', t => {
  const store = setup(t);
  for (const change of [{name: ' '}, {date: '2030-02-31'}, {date: '2030-01-14'}, {guests: 9}, {time: '08:00'}, {time: '09:30'}]) {
    assert.throws(() => store.create({ ...sample, ...change }), BookingError);
  }
});
test('HTTP booking lifecycle', async t => {
  const store = setup(t);
  const server = createApp(store);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/bookings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sample) });
  assert.equal(response.status, 201);
  const booking = await response.json();
  assert.equal((await (await fetch(`${base}/api/bookings`)).json()).length, 1);
  assert.equal((await fetch(`${base}/api/bookings/${booking.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await (await fetch(`${base}/api/bookings`)).json()).length, 0);
  assert.equal((await fetch(`${base}/api/availability?date=invalid&guests=2`)).status, 400);
  assert.match(await (await fetch(base)).text(), /CafeBooking/);
});
