# Backend Plan: Cinema Ticketing

Status: **waiting for review**. Only the foundation (login, guard, validation, migrations) exists in code.
The overall picture is in [architecture-plan.md](architecture-plan.md).

Review in this order: roles (2), schema (3), booking rules (4), then the settings (9).
The work is split into tasks in [tasks/todo.md](../tasks/todo.md).

## 1. Stack

| Need | Choice | Status |
|---|---|---|
| Framework | NestJS 11, TypeScript, Node 24 | Have |
| API | GraphQL, Apollo, code-first | Have |
| Database | PostgreSQL 16 | Have |
| Database access | TypeORM for simple reads and writes, raw SQL for booking | Have |
| Schema changes | TypeORM migrations | Have |
| Login | JWT in an `httpOnly` cookie, `argon2` | Have |
| Background jobs | BullMQ + Redis | Have |
| Email | `nodemailer` | Have |
| Tests | Jest + Supertest on real PostgreSQL | Have |
| Slow down password guessing | `@nestjs/throttler` | **Add** |
| Avoid one query per row in lists | `dataloader` | **Add** |

Two new packages, nothing else. Not needed: Prisma, Kafka, Redis locks, microservices, a separate payment service.

## 2. Roles

| Role | Who | How they get it |
|---|---|---|
| Guest | Not logged in | |
| `USER` | Customer | Signs up |
| `STAFF` | Checks tickets at the door | An admin sets it |
| `ADMIN` | Manages the cinema | First one by SQL, then by another admin |

`STAFF` is new. Without it, the person at the door would need an admin account that can also change prices.

| Action | Guest | USER | STAFF | ADMIN |
|---|:-:|:-:|:-:|:-:|
| Browse movies, shows and seat maps | yes | yes | yes | yes |
| Hold, pay for and cancel **their own** booking | | yes | yes | yes |
| See **their own** bookings and tickets | | yes | yes | yes |
| Check a ticket at the door | | | yes | yes |
| Manage movies, halls and shows, block seats | | | | yes |
| Cancel a show | | | | yes |
| See reports | | | | yes |
| List users, set roles, disable accounts | | | | yes |

Rules:

1. Every operation needs a login unless marked `@Public()`. This already works.
2. A role is not enough for personal data: the service also checks the owner. Someone else's booking returns "not found", so nobody can discover which IDs exist.
3. The user ID always comes from the cookie, never from the request.
4. Admins cannot change their own role or disable themselves, so the last admin cannot be lost by accident.
5. Users are disabled, not deleted. Deleting one would break sales history.

## 3. Database schema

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
    TICKETS ||--o{ TICKETS_LOG : "logged in"
```

`show_seats` is the heart of the system: one row for each seat in each show. To sell a seat, you lock its row.

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;  -- needed by shows_no_overlap

CREATE TYPE user_role      AS ENUM ('USER', 'STAFF', 'ADMIN');
CREATE TYPE age_rating     AS ENUM ('G', 'PG', '12', '16', '18');
CREATE TYPE seat_type      AS ENUM ('STANDARD', 'VIP', 'WHEELCHAIR');
CREATE TYPE show_status    AS ENUM ('DRAFT', 'SCHEDULED', 'CANCELLED');
CREATE TYPE seat_status    AS ENUM ('AVAILABLE', 'HELD', 'SOLD', 'BLOCKED');
CREATE TYPE booking_status AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED');
CREATE TYPE cancelled_by   AS ENUM ('CUSTOMER', 'CINEMA');
CREATE TYPE ticket_status  AS ENUM ('VALID', 'USED', 'CANCELLED');

CREATE TABLE users (
  id                  int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  first_name          varchar(50)  NOT NULL,
  last_name           varchar(50)  NOT NULL,
  email               varchar(254) NOT NULL UNIQUE,
  password            varchar(255) NOT NULL,
  password_changed_at timestamptz,
  phone_number        varchar(15)  NOT NULL,
  role                user_role    NOT NULL DEFAULT 'USER',
  is_active           boolean      NOT NULL DEFAULT true,
  created_at          timestamptz  NOT NULL DEFAULT now(),
  updated_at          timestamptz  NOT NULL DEFAULT now(),
  -- Sara@mail.com and sara@mail.com are the same account
  CONSTRAINT users_email_lower_ck CHECK (email = lower(email))
);

CREATE TABLE movies (
  id           int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title        varchar(150) NOT NULL,
  description  text         NOT NULL,
  genre        varchar(50)  NOT NULL,
  duration_min smallint     NOT NULL CHECK (duration_min > 0),
  age_rating   age_rating   NOT NULL,
  poster_url   text,
  is_active    boolean      NOT NULL DEFAULT true,
  created_at   timestamptz  NOT NULL DEFAULT now(),
  updated_at   timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE halls (
  id           int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         varchar(50) NOT NULL UNIQUE,
  cleaning_min smallint    NOT NULL DEFAULT 20 CHECK (cleaning_min >= 0)
);

CREATE TABLE seats (
  id          int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  hall_id     int        NOT NULL REFERENCES halls,
  row_label   varchar(2) NOT NULL,
  seat_number smallint   NOT NULL CHECK (seat_number > 0),
  type        seat_type  NOT NULL DEFAULT 'STANDARD',
  UNIQUE (hall_id, row_label, seat_number)
);

CREATE TABLE shows (
  id             int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  movie_id       int           NOT NULL REFERENCES movies,
  hall_id        int           NOT NULL REFERENCES halls,
  starts_at      timestamptz   NOT NULL,  -- when the ads begin; printed on the ticket
  ads_min        smallint      NOT NULL DEFAULT 20 CHECK (ads_min >= 0),
  hall_free_at   timestamptz   NOT NULL,  -- start + ads + movie + cleaning
  standard_price numeric(10,2) NOT NULL CHECK (standard_price > 0),
  vip_extra      numeric(10,2) NOT NULL DEFAULT 0 CHECK (vip_extra >= 0),
  status         show_status   NOT NULL DEFAULT 'DRAFT',
  created_at     timestamptz   NOT NULL DEFAULT now(),
  CHECK (hall_free_at > starts_at),
  CONSTRAINT shows_no_overlap EXCLUDE USING gist
    (hall_id WITH =, tstzrange(starts_at, hall_free_at) WITH &&)
    WHERE (status <> 'CANCELLED')
);
CREATE INDEX shows_movie_idx ON shows (movie_id, starts_at);

CREATE TABLE bookings (
  id             int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        int            NOT NULL REFERENCES users,
  show_id        int            NOT NULL REFERENCES shows,
  status         booking_status NOT NULL DEFAULT 'PENDING',
  cancelled_by   cancelled_by,
  seat_count     smallint       NOT NULL CHECK (seat_count BETWEEN 1 AND 8),
  standard_price numeric(10,2)  NOT NULL,  -- both prices are copied from the show,
  vip_extra      numeric(10,2)  NOT NULL,  -- so the customer pays what they were shown
  total_price    numeric(10,2)  NOT NULL CHECK (total_price > 0),
  expires_at     timestamptz    NOT NULL,
  confirmed_at   timestamptz,
  created_at     timestamptz    NOT NULL DEFAULT now(),
  UNIQUE (id, show_id),  -- lets the tables below prove they belong to the same show
  CHECK ((status = 'CANCELLED') = (cancelled_by IS NOT NULL))
);
CREATE INDEX bookings_user_idx ON bookings (user_id, created_at DESC);
CREATE INDEX bookings_show_idx ON bookings (show_id);
CREATE INDEX bookings_expiry_idx ON bookings (expires_at) WHERE status = 'PENDING';
-- One open hold per user, in the whole cinema
CREATE UNIQUE INDEX bookings_one_hold_uq ON bookings (user_id)
  WHERE status = 'PENDING';

CREATE TABLE show_seats (
  show_id         int         NOT NULL REFERENCES shows,
  seat_id         int         NOT NULL REFERENCES seats,
  status          seat_status NOT NULL DEFAULT 'AVAILABLE',
  booking_id      int,
  hold_expires_at timestamptz,
  PRIMARY KEY (show_id, seat_id),
  FOREIGN KEY (booking_id, show_id) REFERENCES bookings (id, show_id),
  CONSTRAINT show_seats_state_ck CHECK (
    CASE status
      WHEN 'AVAILABLE' THEN booking_id IS NULL     AND hold_expires_at IS NULL
      WHEN 'HELD'      THEN booking_id IS NOT NULL AND hold_expires_at IS NOT NULL
      WHEN 'SOLD'      THEN booking_id IS NOT NULL AND hold_expires_at IS NULL
      WHEN 'BLOCKED'   THEN booking_id IS NULL     AND hold_expires_at IS NULL
    END)
);
CREATE INDEX show_seats_booking_idx ON show_seats (booking_id);

CREATE TABLE tickets (
  id         int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id int           NOT NULL,
  show_id    int           NOT NULL,
  seat_id    int           NOT NULL,
  price      numeric(10,2) NOT NULL CHECK (price > 0),  -- copied at sale time
  status     ticket_status NOT NULL DEFAULT 'VALID',
  code       uuid          NOT NULL UNIQUE DEFAULT gen_random_uuid(),  -- the QR code
  used_at    timestamptz,
  used_by    int           REFERENCES users,  -- the staff member who checked it
  created_at timestamptz   NOT NULL DEFAULT now(),
  FOREIGN KEY (booking_id, show_id) REFERENCES bookings (id, show_id),
  FOREIGN KEY (show_id, seat_id)    REFERENCES show_seats (show_id, seat_id)
);
CREATE INDEX tickets_booking_idx ON tickets (booking_id);
-- Last line of defence: a seat cannot have two live tickets, even if the code has a bug
CREATE UNIQUE INDEX tickets_one_per_seat_uq ON tickets (show_id, seat_id)
  WHERE status <> 'CANCELLED';

CREATE TABLE tickets_log (
  id         int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id  int           NOT NULL REFERENCES tickets,
  action     varchar(6)    NOT NULL CHECK (action IN ('INSERT', 'UPDATE')),
  status     ticket_status NOT NULL,
  changed_at timestamptz   NOT NULL DEFAULT now()
);

CREATE FUNCTION log_ticket() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO tickets_log (ticket_id, action, status)
  VALUES (NEW.id, TG_OP, NEW.status);
  RETURN NULL;
END $$;

CREATE TRIGGER trg_tickets_log AFTER INSERT OR UPDATE ON tickets
  FOR EACH ROW EXECUTE FUNCTION log_ticket();
```

### Why it looks like this

- **`snake_case` names.** Columns like `"firstName"` must be quoted in every raw query.
- **Emails are stored in lower case.** The API converts them, and the database rejects anything else.
- **IDs** are shown as `IDENTITY` here, but TypeORM creates them as `SERIAL`. Both count up the same way.
- **`timestamptz` everywhere.** Stored in UTC; the UI shows Cairo time. Plain `timestamp` breaks when the server's time zone or daylight saving changes.
- **`numeric` for money**, with totals calculated in SQL. JavaScript numbers lose cents.
- **`hold_expires_at` is also in `show_seats`.** The check "is this hold over?" must read the row it has locked. Reading it from `bookings` through a join can return old data while waiting for a lock.
- **No `capacity` column.** Capacity is the number of seats, so the two can never disagree.
- **Two prices on the show.** A VIP seat costs `standard_price + vip_extra`. Morning, evening or 3D prices need no extra design: the admin types the price of each show. Wheelchair spaces cost the standard price.
- **`BLOCKED` covers broken and reserved seats.** They are never counted as sold, so reports stay right.
- **No `SOLD_OUT` or `FINISHED` status.** Both can be calculated from the seats and the time; a stored copy can become wrong.
- **`age` is removed** from users. It was a hotel rule.

## 4. Cinema rules

### Shows

1. A show uses its hall for ads + movie + cleaning, not just the movie. The database rejects overlaps in the same hall.
2. Creating a show and its `show_seats` rows is one transaction.
3. A new show is a `DRAFT`: only admins see it and nobody can book it. Publishing makes it `SCHEDULED`.
4. A show must start in the future.
5. After the first booking, its hall and time are locked. To change them, cancel the show and create another. Prices can change; existing bookings keep the old ones.
6. Cancelling a show cancels its bookings and tickets in one transaction, with `cancelled_by = 'CINEMA'`.
7. An admin can block a free seat in a show, and unblock it. A held or sold seat cannot be blocked.
8. A movie is hidden with `is_active`, not deleted. Its length cannot change while it has upcoming shows, because they already reserved their halls for the old length. Published shows of a hidden movie stay open by link, so ticket holders can still see them.
9. The age rating is shown when booking, and to staff when scanning. Staff check the ID; the app does not ask for an age.

### Booking

```mermaid
stateDiagram-v2
    [*] --> PENDING: holdSeats
    PENDING --> CONFIRMED: confirmBooking within 10 minutes
    PENDING --> EXPIRED: time runs out
    PENDING --> CANCELLED: user cancels or picks other seats
    CONFIRMED --> CANCELLED: user cancels in time, or the show is cancelled
```

**Lock order for every operation: user, show, booking, seats (by `show_id`, then `seat_id`).** An operation may skip a step, but never goes backwards. This is what prevents deadlocks.

Always compare with `clock_timestamp()`, not `now()`. Inside a transaction `now()` stays fixed at the start time, so it is wrong after waiting for a lock.

**`holdSeats(showId, seatIds)`**

1. Check the input: 1 to 8 different seats.
2. Lock the user row, so two tabs of one user take turns.
3. Lock the show row `FOR SHARE`. Reject unless it is `SCHEDULED` and has not started.
4. Look for this user's open hold, **in any show**, and lock that booking.
5. Count the seats this user already bought for this show. Reject if the new total is more than 8.
6. Lock the wanted seats **and** the seats of the old hold in one query, with `ORDER BY show_id, seat_id FOR UPDATE`. Two separate queries would break the lock order.
7. Cancel the old hold and free its seats. Choosing other seats is therefore the same call again.
8. A seat is free if it is `AVAILABLE`, or `HELD` with an expired hold. If any is not free: roll back everything, so the old hold survives, and return the taken seats.
9. Create the `PENDING` booking with both prices and the total, and mark the seats `HELD` for 10 minutes.

**`confirmBooking(bookingId)`**

1. Find the booking and check the owner.
2. Lock the show `FOR SHARE`, then the booking.
3. Already `CONFIRMED`: return it. A double click sells nothing twice.
4. Not `PENDING`, or the show is cancelled or has started: reject.
5. Lock the seats still held by this booking that have not expired. Fewer than `seat_count`: return "hold expired".
6. Mark the seats `SOLD`, create the tickets, mark the booking `CONFIRMED`.
7. After the commit: queue the email and publish the seat change.

Payment is simulated: the Pay button calls this mutation. Real payments would add a `payments` table and a refund path.

**`cancelBooking(bookingId)`**: allowed for a `PENDING` booking, or a `CONFIRMED` one up to 2 hours before the show with no used ticket. Always the whole booking. Tickets become `CANCELLED` and the seats are free again.

**`useTicket(code, allowLate)`** (staff): one `UPDATE ... WHERE code = $1 AND status = 'VALID'`, so the same QR code scanned at two doors works once. Allowed from 30 minutes before to 30 minutes after `starts_at`; staff can let someone in later with `allowLate`, until the hall is cleaned. When it fails, the message says why: already used (and when), cancelled, too early or too late.

**Cleanup job**, every minute: marks old `PENDING` bookings `EXPIRED` and frees their seats. It only tidies up. Booking is correct without it.

### Reports

- **A cinema day ends at 6 AM Cairo time.** A show at 00:15 on Saturday belongs to Friday night.
- Revenue = price of tickets that are not cancelled.
- Occupancy = tickets / seats that are not blocked, for shows that were not cancelled.
- Average ticket price = revenue / tickets.
- No-shows = tickets still `VALID` after the show.

## 5. GraphQL API

```graphql
type Query {
  movies(page: Int = 1): [Movie!]!            # public
  movie(id: Int!): Movie!                     # public, with upcoming shows
  show(id: Int!): Show!                       # public
  seatMap(showId: Int!): [SeatState!]!        # public; not a field of Show, or one request could load every seat of every show
  profile: User!
  myBookings(page: Int = 1): [Booking!]!
  booking(id: Int!): Booking!                 # owner only
  halls: [Hall!]!                             # ADMIN
  users(page: Int = 1): [User!]!              # ADMIN
  user(id: Int!): User!                       # ADMIN
  userByEmail(email: String!): User!          # ADMIN
  dailyReport(day: String!): DailyReport!     # ADMIN, one row per show plus totals
}

type Mutation {
  signUp(signUpInput: SignUpInput!): User!    # public
  signIn(loginInput: LoginInput!): User!      # public
  signOut: Boolean!                           # public
  updateProfile(input: UpdateProfileInput!): User!  # new email or password needs currentPassword

  holdSeats(showId: Int!, seatIds: [Int!]!): HoldSeatsResult!
  confirmBooking(bookingId: Int!): ConfirmBookingResult!
  cancelBooking(bookingId: Int!): Booking!

  useTicket(code: ID!, allowLate: Boolean = false): Ticket!   # STAFF, ADMIN

  # ADMIN
  createMovie(input: CreateMovieInput!): Movie!
  updateMovie(input: UpdateMovieInput!): Movie!
  createHall(input: CreateHallInput!): Hall!  # rows, seats per row, VIP rows, cleaning time
  createShow(input: CreateShowInput!): Show!
  updateShow(input: UpdateShowInput!): Show!
  publishShow(id: Int!): Show!
  setSeatBlocked(showId: Int!, seatId: Int!, blocked: Boolean!): SeatState!
  cancelShow(id: Int!): Show!
  setUserRole(userId: Int!, role: UserRole!): User!
  setUserActive(userId: Int!, isActive: Boolean!): User!
}

type Subscription {
  showSeatsChanged(showId: Int!): [SeatState!]!   # public
}

union HoldSeatsResult      = Booking | SeatsUnavailable
union ConfirmBookingResult = Booking | HoldExpired
```

The public seat map shows `AVAILABLE` or `UNAVAILABLE`. It never says why, or who has the seat. Failures that happen in normal use are result types; everything else is an error.

## 6. Code structure

```text
src/
  auth/            login, guard, @Public, @Roles
  users/           profile, roles, disable
  catalog/         movies, halls, shows
  booking/         hold, confirm, cancel, tickets
  notifications/   BullMQ worker, emails
  reports/         daily report
  migrations/
```

- **Resolver:** reads input, calls one service method, returns. No rules.
- **Service:** all rules and transactions.
- **Only `booking/` changes `show_seats`, `bookings` and `tickets`.** One exception: creating a show inserts its empty seats. `cancelShow` and `setSeatBlocked` live there.
- **No repository layer, interfaces or CQRS.** TypeORM is already the data layer; more layers would only pass calls along.

## 7. Best practices we follow

| Topic | Rule |
|---|---|
| Consistency | The database enforces every rule it can. The service gives the friendly message |
| Transactions | Short, and never send email or call Redis inside one |
| Security | Login by default, owner checks, parameterised SQL only |
| Password guessing | 5 `signIn` attempts per minute per IP, and 5 `signUp`. The guard runs per field, so many attempts in one GraphQL request also count. `updateProfile` is limited the same way, per user. Behind a reverse proxy, set Express `trust proxy`, or all visitors share one limit |
| Query abuse | At most 6 levels deep, and at most 50 rows per page |
| Errors | Internal errors are logged, but clients only see "Internal server error". Query values stay out of the log |
| Migrations | Reviewed before commit, never edited after merge |
| Secrets | Only in `.env`; the app refuses to start without `JWT_SECRET` |

## 8. Build order

See [tasks/plan.md](../tasks/plan.md) and [tasks/todo.md](../tasks/todo.md).

Not in this version:

- **Real payments.** They need states for slow payments and automatic refunds, because money can arrive after a hold has expired. Our simulated payment is part of the same transaction, so that cannot happen.
- Taxes and e-receipts, distributor share, couple seats, the "no single empty seat" rule, moving a show to another hall, offline scanning, wallets, password reset, selling at a counter, several cinemas.

## 9. Settings

All are constants in one file, so changing one is a one-line edit.

| Setting | Value |
|---|---|
| Hold time | 10 minutes |
| Seats per user per show | 8 |
| Customer can cancel until | 2 hours before the show |
| Ticket scanning | 30 minutes before to 30 minutes after the start |
| Cinema day ends | 6 AM, `Africa/Cairo` |
| Ads, cleaning | 20 minutes each by default; set per show and per hall |
