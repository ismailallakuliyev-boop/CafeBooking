import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { createMenuReader } from './menu.js';

export const TABLES = [2, 2, 4, 4, 6, 8].map((capacity, index) => ({ id: index + 1, capacity }));
export const SLOTS = Array.from({ length: 10 }, (_, index) => `${String(index + 9).padStart(2, '0')}:00`);
const DURATION = 90;

export class BookingError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00`);
  return !Number.isNaN(parsed.getTime()) && localDate(parsed) === value;
}

function validateDate(value, now) {
  if (!validDate(value) || value < localDate(now)) throw new BookingError('Choose today or a future date.');
}

function validateGuests(value) {
  const guests = Number(value);
  if (!Number.isInteger(guests) || guests < 1 || guests > 8) throw new BookingError('Choose between 1 and 8 guests.');
  return guests;
}

function minutes(time) { const [h, m] = time.split(':').map(Number); return h * 60 + m; }
function isPast(date, time, now) { return new Date(`${date}T${time}:00`).getTime() <= now.getTime(); }

export function createBookingStore(path = ':memory:', clock = () => new Date()) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, guests INTEGER NOT NULL,
    date TEXT NOT NULL, time TEXT NOT NULL, table_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed', created_at TEXT NOT NULL
  )`);
  if (!db.prepare('PRAGMA table_info(bookings)').all().some(column => column.name === 'order_notes')) {
    db.exec("ALTER TABLE bookings ADD COLUMN order_notes TEXT NOT NULL DEFAULT ''");
  }
  db.exec(`CREATE TABLE IF NOT EXISTS booking_order_items (
    booking_id TEXT NOT NULL, menu_id INTEGER NOT NULL, name TEXT NOT NULL,
    unit_price_cents INTEGER NOT NULL, quantity INTEGER NOT NULL,
    PRIMARY KEY (booking_id, menu_id)
  )`);
  const menu = createMenuReader(db);
  const daily = db.prepare("SELECT * FROM bookings WHERE date = ? AND status = 'confirmed'");
  const insert = db.prepare('INSERT INTO bookings (id, name, guests, date, time, table_id, created_at, order_notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const get = db.prepare('SELECT * FROM bookings WHERE id = ?');
  const insertItem = db.prepare('INSERT INTO booking_order_items (booking_id, menu_id, name, unit_price_cents, quantity) VALUES (?, ?, ?, ?, ?)');
  const getItems = db.prepare('SELECT menu_id, name, unit_price_cents, quantity FROM booking_order_items WHERE booking_id = ? ORDER BY menu_id');
  const removeItems = db.prepare('DELETE FROM booking_order_items WHERE booking_id = ?');
  const updateRow = db.prepare('UPDATE bookings SET name = ?, guests = ?, date = ?, time = ?, table_id = ?, order_notes = ? WHERE id = ?');
  function confirmed(id) {
    const row = get.get(id);
    if (!row || row.status !== 'confirmed') throw new BookingError('Booking not found.', 404);
    return row;
  }
  function details(id) { return withOrder(confirmed(id)); }
  function withOrder(booking) {
    const items = getItems.all(booking.id);
    return { ...booking, items, order_total: items.reduce((sum, item) => sum + item.unit_price_cents * item.quantity, 0) / 100 };
  }
  function prepareOrder(input) {
    if (input === undefined) return [];
    if (!Array.isArray(input) || input.length > 50) throw new BookingError('Choose valid menu items.');
    const dishes = new Map(menu().map(dish => [dish.id, dish]));
    const seen = new Set();
    let totalQuantity = 0;
    return input.map(item => {
      const dish = dishes.get(item?.menu_id);
      if (!dish || seen.has(dish.id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) {
        throw new BookingError('Choose valid menu items and quantities.');
      }
      seen.add(dish.id);
      totalQuantity += item.quantity;
      if (totalQuantity > 50) throw new BookingError('Choose up to 50 dishes per reservation.');
      return { menu_id: dish.id, name: dish.name, unit_price_cents: Math.round(dish.price * 100), quantity: item.quantity };
    });
  }
  function freeTable(rows, time, guests) {
    const start = minutes(time);
    return TABLES.find(table => table.capacity >= guests && !rows.some(row => {
      const other = minutes(row.time);
      return row.table_id === table.id && start < other + DURATION && other < start + DURATION;
    }));
  }
  function availability(date, count, excludeId) {
    const now = clock();
    validateDate(date, now);
    const guests = validateGuests(count);
    if (excludeId) confirmed(excludeId);
    const rows = daily.all(date).filter(row => row.id !== excludeId);
    return SLOTS.map(time => ({ time, available: !isPast(date, time, now) && !!freeTable(rows, time, guests) }));
  }
  function create(input = {}) {
    const now = clock();
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 2 || name.length > 80) throw new BookingError('Enter a name between 2 and 80 characters.');
    validateDate(input.date, now);
    const guests = validateGuests(input.guests);
    if (!SLOTS.includes(input.time) || isPast(input.date, input.time, now)) throw new BookingError('Choose a future time slot.');
    const table = freeTable(daily.all(input.date), input.time, guests);
    if (!table) throw new BookingError('That time is no longer available. Choose another slot.', 409);
    const items = prepareOrder(input.items);
    const notes = typeof input.order_notes === 'string' ? input.order_notes.trim() : '';
    if (notes.length > 300) throw new BookingError('Keep order notes under 300 characters.');
    const id = randomUUID();
    db.exec('BEGIN');
    try {
      insert.run(id, name, guests, input.date, input.time, table.id, now.toISOString(), notes);
      for (const item of items) insertItem.run(id, item.menu_id, item.name, item.unit_price_cents, item.quantity);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return withOrder(get.get(id));
  }
  function list() {
    return db.prepare("SELECT * FROM bookings WHERE status = 'confirmed' AND date >= ? ORDER BY date, time, name").all(localDate(clock())).map(withOrder);
  }
  function update(id, input) {
    const existing = confirmed(id);
    const now = clock();
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 2 || name.length > 80) throw new BookingError('Enter a name between 2 and 80 characters.');
    validateDate(input.date, now);
    const guests = validateGuests(input.guests);
    if (!SLOTS.includes(input.time) || isPast(input.date, input.time, now)) throw new BookingError('Choose a future time slot.');
    const rows = daily.all(input.date).filter(row => row.id !== id);
    const previousTable = TABLES.find(table => table.id === existing.table_id && table.capacity >= guests);
    const canKeepTable = previousTable && !rows.some(row => row.table_id === previousTable.id &&
      minutes(input.time) < minutes(row.time) + DURATION && minutes(row.time) < minutes(input.time) + DURATION);
    const table = canKeepTable ? previousTable : freeTable(rows, input.time, guests);
    if (!table) throw new BookingError('That time is no longer available. Choose another slot.', 409);
    const oldItems = new Map(getItems.all(id).map(item => [item.menu_id, item]));
    const items = input.items === undefined ? [...oldItems.values()] : prepareOrder(input.items).map(item => {
      const old = oldItems.get(item.menu_id);
      return old ? { ...item, name: old.name, unit_price_cents: old.unit_price_cents } : item;
    });
    const notes = input.order_notes === undefined ? existing.order_notes : typeof input.order_notes === 'string' ? input.order_notes.trim() : '';
    if (notes.length > 300) throw new BookingError('Keep order notes under 300 characters.');
    db.exec('BEGIN');
    try {
      updateRow.run(name, guests, input.date, input.time, table.id, notes, id);
      removeItems.run(id);
      for (const item of items) insertItem.run(id, item.menu_id, item.name, item.unit_price_cents, item.quantity);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return details(id);
  }
  function cancel(id) {
    const row = get.get(id);
    if (!row || row.status !== 'confirmed') throw new BookingError('Booking not found.', 404);
    db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
    return get.get(id);
  }
  return { availability, create, list, details, update, cancel, menu, close: () => db.close() };
}
