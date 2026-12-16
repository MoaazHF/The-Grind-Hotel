# Cinema Ticketing: Architecture Plan

Status: **draft, waiting for review**. Nothing below is implemented yet.

## 1. Goal

Turn this hotel API into a cinema booking web app, reusing the logic of the Oracle project.

It is done when:

1. A user can pick a show, pick seats, pay (fake) and get a ticket with a QR code.
2. 100 parallel requests for one seat give exactly 1 success, tested against real PostgreSQL.
3. An admin can manage movies, halls and shows, and see revenue.

Out of scope: real payments, microservices, Kafka, Kubernetes, mobile app, recommendations.

## 2. Architecture

```mermaid
flowchart LR
    R[React app] -->|queries, mutations| G[GraphQL resolvers]
    R <-->|seat updates over WebSocket| G
    G --> S[Services: all business rules]
    S --> P[(PostgreSQL)]
    S -->|add job| Q[(Redis / BullMQ)]
    Q --> W[Worker: emails, hold cleanup]
    W --> P
    W --> M[SMTP]
```

One NestJS application (modular monolith). The worker runs in the same process.

Rules:

- **PostgreSQL decides who owns a seat.** Redis and the UI never do.
- **Resolvers stay thin.** They check auth, call a service and return the result.
- **If Redis is down, seats can still not be sold twice.** Only emails and cleanup are delayed.

| Part | Choice | Reason |
|---|---|---|
| API | NestJS + GraphQL (Apollo, code-first) | Already here |
| Database | PostgreSQL 16 + TypeORM | Already here; switching to Prisma gains nothing for this app |
| Jobs | BullMQ + Redis | Already here; for emails and cleanup only, not locks |
| Live updates | GraphQL subscriptions, in-memory PubSub | Enough for one server; Redis PubSub only when there are two |
| Frontend | React + Vite + Apollo Client + GraphQL Code Generator | Types come from the schema |
| Email | `nodemailer` directly | Replaces the `@nestjs-modules/mailer` wrapper, which installs template engines we don't use. Removing it cuts `npm audit` findings in production packages from 77 to 31 |

## 3. From the Oracle project to this app

| Oracle | Here | Change |
|---|---|---|
| `MOVIES` | `movies` | Price and capacity move to the show and the hall |
| `CUSTOMERS` | `users` | Already exists, with roles |
| `TICKETS` | `bookings` + `tickets` | One booking holds many tickets |
| `ShowDate` + `ShowCapacity` | `shows`, `halls`, `seats`, `show_seats` | A show is a real row, a seat is a real seat |
| `SELL_TICKET` | `holdSeats` + `confirmBooking` | Split, because a web user needs time to pay |
| `TICKETS_LOG` + trigger | Same, as a PostgreSQL trigger | Written in a migration |
| Report, extra query, summary view | Admin revenue query | |
| Blocking and deadlock demos | Concurrency tests | |

From the hotel code: `user` and `auth` stay and get fixed. `rooms` and the old `booking` logic are deleted once the replacements work.

## 4. Data model

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : makes
    MOVIES ||--o{ SHOWS : "shown in"
    HALLS ||--o{ SHOWS : hosts
    HALLS ||--o{ SEATS : contains
    SHOWS ||--o{ SHOW_SEATS : has
    SEATS ||--o{ SHOW_SEATS : "offered as"
    SHOWS ||--o{ BOOKINGS : "booked in"
    BOOKINGS |o--o{ SHOW_SEATS : "holds or owns"
    BOOKINGS ||--o{ TICKETS : contains
    SHOW_SEATS ||--o{ TICKETS : "sold as"

    SHOWS {
        int id PK
        int movie_id FK
        int hall_id FK
        timestamptz starts_at
        timestamptz ends_at
        numeric price "above 0"
    }
    SHOW_SEATS {
        int show_id PK
        int seat_id PK
        enum status "AVAILABLE, HELD, SOLD"
        int booking_id FK "null when available"
        timestamptz hold_expires_at "only when HELD"
    }
    BOOKINGS {
        int id PK
        int user_id FK
        int show_id FK
        enum status "PENDING, CONFIRMED, CANCELLED, EXPIRED"
        int seat_count
        numeric total_price
        timestamptz expires_at
    }
    TICKETS {
        int id PK
        int booking_id FK
        int show_id FK
        int seat_id FK
        numeric price "copied from the show"
        enum status "VALID, USED, CANCELLED"
        uuid code "shown as the QR code"
    }
```

Rules enforced by the database itself:

- Unique index on `tickets (show_id, seat_id)` where `status <> 'CANCELLED'`. This is the last line of defence against double selling.
- Exclusion constraint on `shows`: two shows in one hall cannot overlap in time.
- Unique `(hall_id, row_label, seat_number)` on `seats`.
- `CHECK (price > 0)`.

Creating a show also creates one `show_seats` row per seat in the hall.

## 5. Booking flow

```mermaid
stateDiagram-v2
    [*] --> PENDING: holdSeats
    PENDING --> CONFIRMED: confirmBooking in time
    PENDING --> EXPIRED: 5 minutes pass
    PENDING --> CANCELLED: user cancels
    CONFIRMED --> CANCELLED: user cancels before the show
```

**Lock order, for every operation:** booking row first, then seat rows in `seat_id` order. Without one fixed order, a user choosing A1+A2 and another choosing A2+A1 can deadlock.

**holdSeats(showId, seatIds)**, in one transaction:

1. Reject if the show has started, or if more than 8 seats are requested.
2. Lock the rows: `SELECT ... WHERE show_id = $1 AND seat_id = ANY($2) ORDER BY seat_id FOR UPDATE`.
3. If any seat is missing, sold, or held with time left: roll back and return the taken seats.
4. Create a `PENDING` booking and mark the seats `HELD` for 5 minutes.

**confirmBooking(bookingId)**, in one transaction:

1. Lock the booking row and check that it belongs to this user.
2. Already `CONFIRMED`? Return it. A double click therefore sells nothing twice.
3. Lock the seats still held by this booking, in order, and check that the hold has not expired.
4. If there are fewer seats than `seat_count`: roll back and return "hold expired".
5. Mark the seats `SOLD`, insert the tickets and mark the booking `CONFIRMED`.
6. After the commit, add the email job and publish the seat update.

**Expiry** does not depend on the worker. Step 3 of `holdSeats` treats an old hold as free. A job runs every minute only to tidy rows and refresh other users' screens.

### What can fail

| Failure | Handled by |
|---|---|
| Two users click one seat | Row lock; the second one gets "seat taken" |
| User closes the tab | Hold expires after 5 minutes |
| Double click on Pay | Booking already `CONFIRMED`, returned as is |
| User pays after the hold expired | Step 4 of `confirmBooking` rejects it |
| Email server is down | BullMQ retries |
| Server dies between commit and email job | The email is lost, but the ticket is still under "My bookings". Accepted for this project |
| Out-of-date seat map | The server rejects the seat and the UI reloads the map |

## 6. GraphQL API

```graphql
type Query {
  movies(page: Int = 1): [Movie!]!
  movie(id: Int!): Movie!
  show(id: Int!): Show!              # includes the seat map
  myBookings: [Booking!]!
  revenueReport(from: DateTime!, to: DateTime!): [RevenueRow!]!   # admin
}

type Mutation {
  signUp(input: SignUpInput!): User!   # no role field
  signIn(loginInput: LoginInput!): LoginResponse!
  holdSeats(showId: Int!, seatIds: [Int!]!): HoldSeatsResult!
  confirmBooking(bookingId: Int!): ConfirmBookingResult!
  cancelBooking(bookingId: Int!): Booking!
  # admin: create, update and remove for movies, halls and shows; useTicket(code)
}

type Subscription {
  showSeatsChanged(showId: Int!): [ShowSeat!]!   # never says who holds a seat
}

union HoldSeatsResult = Booking | SeatsUnavailable
union ConfirmBookingResult = Booking | HoldExpired
```

Expected failures are part of the schema, so the UI can handle each one explicitly.

DataLoader only where a list loads a relation: show to movie, show to hall, booking to tickets. Add a query depth limit.

## 7. Problems in the current code

The first five were reproduced by running the app.

| # | Problem | Fix |
|---|---|---|
| 1 | Anyone can sign up as `ADMIN` | Remove `role` from the sign-up input |
| 2 | Anyone can list users and create, edit or delete anything; only `profile` is protected | Login required by default, `@Public()` for exceptions, `@Roles(ADMIN)` for admin |
| 3 | Validation never runs: age 3, price -5 and an invalid email are accepted | Global `ValidationPipe` |
| 4 | 20 parallel bookings of one room gave 2 to 6 successes | The locking in section 5 |
| 5 | `removeRoom` deletes the room, then returns an error | Goes away with `rooms` |
| 6 | `userId` comes from the client, so you can book as someone else | Take it from the token |
| 7 | Every confirmation goes to one hardcoded personal address | Use `recipientEmail` |
| 8 | `synchronize: true` changes tables on startup and can lose data | Migrations |
| 9 | `start:prod` runs `dist/main`, but the build goes to `build/` | Fix the script |
| 10 | `passport-jwt` is a dev dependency, so a production-only install breaks | Move it to `dependencies` |
| 11 | `.env.example` uses ports 5432 and 6379; Docker exposes 5436 and 6380 | Make them match |
| 12 | 4 unit tests fail: the `rooms` and `user` specs have no mocks | Replace with real tests |
| 13 | `bookingStatusUpdated` sends every booking to every listener | Replaced by `showSeatsChanged` |

## 8. Build order

Each phase ends with something that runs.

| Phase | Work | Proof it is finished |
|---|---|---|
| 1. Foundation | Problems 1 to 3 and 7 to 12, replace the mailer wrapper | All tests pass; signing up as admin is impossible; a clean clone starts by following the README |
| 2. Catalog | Movies, halls, seats, shows, seed data | Overlapping shows in one hall are rejected |
| 3. Booking | `holdSeats`, `confirmBooking`, `cancelBooking`, ticket log trigger | **100-request test gives 1 success**; A1+A2 against A2+A1 never deadlocks; expired hold is rejected |
| 4. First UI | `web/`: sign in, movies, seat map, checkout, ticket with QR | Book a seat from the browser, start to finish |
| 5. Background | Ticket email, cleanup job, live seat map | Two browsers: a seat held in one turns grey in the other |
| 6. Admin | Manage movies and shows, revenue, mark ticket used | A normal user gets "forbidden" on every admin action |
| 7. Finish | Remove hotel code, CI, README with diagrams | CI is green on GitHub |

Folder layout: the API stays at the root and the React app goes in `web/`. Moving the API into a subfolder would touch every file for no gain.

## 9. Decisions for you

Each has a default. Write your answer next to it.

1. **Repository.** Default: keep this one, tag the last hotel version `hotel-v1`, work on a `cinema` branch. Alternative: a new repository with a clean history, better if you want the hotel project to stay visible on GitHub.
2. **Login.** Default: JWT in an `httpOnly` cookie, valid for 1 day. Today it is a 15-minute token with no refresh, which can log someone out during checkout. Alternative: access and refresh tokens, more secure but more code.
3. **Price.** Default: one price per show. Alternative: a price per seat type such as VIP, which adds a column and changes the total calculation.
4. **Hold time and seat limit.** Default: 5 minutes and 8 seats.
5. **pgAdmin in Docker.** Default: keep it. Remove it if you use DBeaver.
