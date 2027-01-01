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
  const menu = createMenuReader(db);
  const daily = db.prepare("SELECT * FROM bookings WHERE date = ? AND status = 'confirmed'");
  const insert = db.prepare('INSERT INTO bookings (id, name, guests, date, time, table_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const get = db.prepare('SELECT * FROM bookings WHERE id = ?');
  function freeTable(rows, time, guests) {
    const start = minutes(time);
    return TABLES.find(table => table.capacity >= guests && !rows.some(row => {
      const other = minutes(row.time);
      return row.table_id === table.id && start < other + DURATION && other < start + DURATION;
    }));
  }
  function availability(date, count) {
    const now = clock();
    validateDate(date, now);
    const guests = validateGuests(count);
    const rows = daily.all(date);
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
    const id = randomUUID();
    insert.run(id, name, guests, input.date, input.time, table.id, now.toISOString());
    return get.get(id);
  }
  function list() {
    return db.prepare("SELECT * FROM bookings WHERE status = 'confirmed' AND date >= ? ORDER BY date, time, name").all(localDate(clock()));
  }
  function cancel(id) {
    const row = get.get(id);
    if (!row || row.status !== 'confirmed') throw new BookingError('Booking not found.', 404);
    db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id);
    return get.get(id);
  }
  return { availability, create, list, cancel, menu, close: () => db.close() };
}
