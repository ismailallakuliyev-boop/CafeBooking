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

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/availability?date=YYYY-MM-DD&guests=2` | List time slots and availability |
| GET | `/api/bookings` | List confirmed reservations from today onward |
| POST | `/api/bookings` | Create a reservation using `name`, `date`, `time`, `guests` |
| DELETE | `/api/bookings/:id` | Cancel a reservation |

This is a local demonstration app. The booking list and cancellation endpoints are shared with anyone using the app. A real café deployment would need staff access controls, guest-specific management, and an operational deployment plan.
