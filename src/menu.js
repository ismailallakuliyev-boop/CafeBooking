const dishes = [
  ['Espresso', 2.50, 'Coffee'],
  ['Cappuccino', 3.75, 'Coffee'],
  ['Iced Matcha', 4.50, 'Tea'],
  ['Butter Croissant', 3.25, 'Pastry'],
  ['Avocado Toast', 7.50, 'Breakfast'],
  ['Tomato Basil Soup', 6.00, 'Lunch']
];

export function createMenuReader(db) {
  const exists = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'menu'").get();
  if (!exists) {
    db.exec('BEGIN');
    try {
      db.exec(`CREATE TABLE menu (
        id INTEGER PRIMARY KEY, name TEXT NOT NULL, price REAL NOT NULL CHECK (price >= 0), category TEXT NOT NULL
      )`);
      const insert = db.prepare('INSERT INTO menu (name, price, category) VALUES (?, ?, ?)');
      for (const dish of dishes) insert.run(...dish);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const list = db.prepare('SELECT id, name, price, category FROM menu ORDER BY id');
  return () => list.all();
}
