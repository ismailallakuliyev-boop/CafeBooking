# CafeBooking

A local café table reservation app with a responsive interface, persistent SQLite storage, and a small HTTP API. Guests choose a date, party size and available hourly start time. The app assigns the smallest fitting table and prevents overlapping 90-minute reservations.

## Run locally

Install Node.js 24 or newer. From this directory run

```sh
npm start
```

Open http://localhost:3000. No dependency installation is needed. Set `PORT` to use a different port. Reservations are saved in `data/bookings.sqlite`, which is excluded from Git.

## Tests

```sh
npm test
```

## Features

- Reserve for 1–8 guests and select an available time from 09:00 to 18:00.
- View upcoming reservations and cancel a booking after confirmation.
- Six tables with capacities of 2, 2, 4, 4, 6 and 8 guests.
- Availability uses the server's local time and accounts for 90-minute overlaps.
- Responsive layout and keyboard-accessible form controls.
- A café menu with six sample dishes, loaded from the same SQLite database. Prices are displayed in USD.
- Optional food preorders with quantities, special requests and a total. The restaurant view shows each order alongside its reservation. Prices are saved at the time of booking.
- View details and edit an upcoming reservation, including its time, guest count and food order. Existing ordered items retain their original unit prices.

## Menu prices

The `menu` table in `data/bookings.sqlite` contains `name`, `price` and `category` for each dish. The app creates and seeds it when the table first appears. Edit a price in SQLite and refresh the page or select **Refresh menu** to see the current value.

For example, `UPDATE menu SET price = 2.75 WHERE name = 'Espresso';` changes the espresso price to $2.75.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/availability?date=YYYY-MM-DD&guests=2` | List time slots and availability |
| GET | `/api/menu` | List dishes and current prices |
| GET | `/api/bookings` | List confirmed reservations from today onward |
| GET | `/api/bookings/:id` | View one reservation and its food order |
| POST | `/api/bookings` | Create a reservation using `name`, `date`, `time`, `guests` |
| PATCH | `/api/bookings/:id` | Update a reservation and its food order |
| DELETE | `/api/bookings/:id` | Cancel a reservation |

This is a local demonstration app. The booking list and cancellation endpoints are shared with anyone using the app. A real café deployment would need staff access controls, guest-specific management, and an operational deployment plan.
