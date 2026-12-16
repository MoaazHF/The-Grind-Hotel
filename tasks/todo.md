# Tasks: Cinema Ticketing Backend

Plan and order: [plan.md](plan.md). Rules and schema: [docs/backend-plan.md](../docs/backend-plan.md).

Every task also needs `npm test`, `npm run lint` and `npm run build` to pass, and ends with one commit.
Sizes: XS = 1 file, S = up to 3, M = up to about 6.

## Phase 1: Clean base

### [x] Task 1: Remove the hotel code

Delete the `rooms` and hotel `booking` modules and drop their tables. Keep the Redis connection in `app.module.ts`; task 17 uses it.

**Acceptance criteria**
- [x] `schema.gql` has no room or hotel booking types
- [x] A new migration drops `rooms` and `bookings`, and can be reverted
- [x] The HTML-escaping helper moves to `src/notifications/escaped.ts` with its test, so the security fix is not lost

**Verification**
- [x] `npm test`, `npm run test:e2e` and `npm run build` pass
- [x] `git grep -i -E 'room|hotel' src` finds only old migrations

**Depends on:** None | **Size:** M, mostly deletions

**Files:** delete `src/rooms/`, `src/booking/`; edit `src/app.module.ts`, `src/data-source.ts`, `src/user/*`; add a migration

### [x] Task 2: Users table for the cinema

Switch the database to `snake_case` and `timestamptz`, drop `age`, add the `STAFF` role, and make emails unique regardless of upper or lower case.

**Acceptance criteria**
- [x] Existing users survive the migration, tested with a row inserted before it runs
- [x] `Sara@mail.com` and `sara@mail.com` cannot both register, and either spelling can sign in
- [x] Sign-up no longer asks for an age

**Verification**
- [x] `npm run test:e2e -- auth`
- [x] `npm run migration:generate -- src/migrations/Check` reports no changes
- [x] Migration reverts cleanly

**Depends on:** 1 | **Size:** M

**Files:** `src/data-source.ts`, `src/user/entities/user.entity.ts`, `src/user/dto/create-user.input.ts`, `src/user/user.service.ts`, a migration written by hand

### [x] Task 3: Admins manage users

Replace `updateUser` and `removeUser` with `updateProfile` (yourself), `setUserRole` and `setUserActive` (admin). Users are never deleted.

**Acceptance criteria**
- [x] An admin can make someone `STAFF`; it works on that person's next request
- [x] An admin cannot change their own role or disable themselves
- [x] `users` returns at most 50 rows per page

**Verification**
- [x] `npm run test:e2e -- users` covers guest, user, staff and admin for each operation

**Depends on:** 2 | **Size:** M

**Files:** `src/user/user.resolver.ts`, `src/user/user.service.ts`, `src/user/dto/`, `test/users.e2e-spec.ts`

### [x] Task 4: Limit abuse of the API

Add `@nestjs/throttler` for `signIn`, a query depth limit, and hide internal errors from clients.

**Acceptance criteria**
- [x] The 6th `signIn` within a minute from one IP is refused, also when all 6 are in one GraphQL request
- [x] A query nested deeper than 6 levels is refused
- [x] An unexpected database error reaches the client as "Internal server error" and is logged in full. Expected ones, such as "This email is already registered", keep their message: NestJS gives both the same `INTERNAL_SERVER_ERROR` code

**Verification**
- [x] `npm run test:e2e -- limits`

**Depends on:** 1 | **Size:** S

**Files:** `package.json`, `src/app.module.ts`, `src/auth/auth.resolver.ts`, `src/common/`, `test/limits.e2e-spec.ts`

### [x] Task 5: Run checks on GitHub

A GitHub Actions workflow with PostgreSQL and Redis that runs lint, unit tests, end-to-end tests and the build.

**Acceptance criteria**
- [x] Runs on every push and pull request
- [x] Fails if `schema.gql` is out of date

**Verification**
- [x] The first run is green on GitHub (needs you to push the branch)

**Depends on:** 1 | **Size:** XS

**Files:** `.github/workflows/ci.yml`

### Checkpoint: 1, clean base

- [x] All tests, lint and build pass
- [ ] You can explain the role table in section 2 of the backend plan
- [ ] Review together before phase 2

## Phase 2: Catalog

### [x] Task 6: Movies

Admins create, edit and hide movies. Guests list and open them.

**Acceptance criteria**
- [x] A movie needs a title, genre, length above 0 and an age rating
- [x] Guests never see hidden movies; admins do
- [x] Only `ADMIN` can change movies

**Verification**
- [x] `npm run test:e2e -- movies`

**Depends on:** 2 | **Size:** M

**Files:** `src/catalog/movie.entity.ts`, `movies.service.ts`, `movies.resolver.ts`, `dto/`, a migration, `test/movies.e2e-spec.ts`

### [x] Task 7: Halls and seats

Creating a hall also creates its seats, from the number of rows, seats per row, VIP rows and wheelchair spaces.

**Acceptance criteria**
- [x] 5 rows of 10 with row E as VIP creates 50 seats, 10 of them VIP
- [x] The hall and all its seats are created together or not at all
- [x] At most 26 rows and 40 seats per row

**Verification**
- [x] `npm run test:e2e -- halls`

**Depends on:** 6 | **Size:** M

**Files:** `src/catalog/hall.entity.ts`, `seat.entity.ts`, `halls.service.ts`, `halls.resolver.ts`, a migration, `test/halls.e2e-spec.ts`

### [x] Task 8: Shows

Admins create a draft show with its `show_seats`, edit it and publish it. The database blocks overlaps in one hall.

**Acceptance criteria**
- [x] Hall time = ads + movie + cleaning; an overlapping show gets a clear error, not a database message
- [x] Two admins creating overlapping shows at the same moment: only one succeeds
- [x] A show in the past cannot be created or published

**Verification**
- [x] `npm run test:e2e -- shows`
- [x] Migration reverts cleanly, including the `btree_gist` extension

**Depends on:** 6, 7 | **Size:** M

**Files:** `src/catalog/show.entity.ts`, `show-seat.entity.ts`, `shows.service.ts`, `shows.resolver.ts`, a migration, `test/shows.e2e-spec.ts`

### [x] Task 9: Guests browse shows and seats

Movie pages list upcoming shows, and a show returns its seat map with prices. Adds `dataloader`, plus a script with sample data.

**Acceptance criteria**
- [x] Draft and cancelled shows are invisible to guests
- [x] The seat map says only `AVAILABLE` or `UNAVAILABLE`, with the price of each seat
- [x] Listing 20 shows with movie and hall runs at most 3 queries

**Verification**
- [x] `npm run test:e2e -- browse`
- [x] `npm run seed`, then browse in the GraphQL playground

**Depends on:** 8 | **Size:** M

**Files:** `src/catalog/shows.resolver.ts`, `src/catalog/catalog.loaders.ts`, `src/seed.ts`, `package.json`, `test/browse.e2e-spec.ts`

### Checkpoint: 2, catalog

- [x] A guest can go from movie list to seat map
- [x] The seed script fills an empty database
- [ ] Review together before phase 3

## Phase 3: Booking (highest risk)

### [x] Task 10: Booking tables and failing tests

Add `bookings` and the booking columns of `show_seats`, an empty `holdSeats`, the settings file, and the tests that describe how it must behave.

**Acceptance criteria**
- [x] The database itself rejects a seat that is `SOLD` without a booking, and a second open hold for one user
- [x] Tests exist for all 9 steps of `holdSeats` in section 4 of the backend plan, and fail only because it is not written
- [x] The concurrency test uses 100 real users on 50 database connections (PostgreSQL allows 100 in total)

**Verification**
- [x] `npm run test:e2e -- hold` runs and fails with "not implemented"
- [x] Migration reverts cleanly

**Depends on:** 8 | **Size:** M

**Files:** `src/booking/booking.entity.ts`, `booking.settings.ts`, `booking.service.ts`, a migration, `test/hold.e2e-spec.ts`

### [ ] Task 11: holdSeats

Write the hold: one transaction, following the 9 steps and the lock order in section 4 of the backend plan.

**Owner:** you write it, Claude reviews

**Acceptance criteria**
- [ ] 100 users, 1 seat: exactly 1 success and 99 "taken"
- [ ] Opposite seat orders and holds moving between two shows: no deadlocks
- [ ] Failing to get new seats keeps the old hold; an expired hold can be taken by someone else
- [ ] GitHub runs the hold tests again: remove `--testPathIgnorePatterns` from `.github/workflows/ci.yml`

**Verification**
- [ ] `npm run test:e2e -- hold` passes 10 times in a row
- [ ] You can explain each lock without looking at the code

**Depends on:** 10 | **Size:** S

**Files:** `src/booking/booking.service.ts`. The resolver and the result types are ready

### [ ] Task 12: confirmBooking and tickets

Simulated payment turns a hold into sold seats and tickets. Adds `tickets`, `tickets_log` and the log trigger from the Oracle project.

**Acceptance criteria**
- [ ] 10 confirms at once create one set of tickets
- [ ] An expired hold returns `HoldExpired`, even if nobody took the seats
- [ ] A price change after the hold does not change what the customer pays

**Verification**
- [ ] `npm run test:e2e -- confirm`
- [ ] `tickets_log` has one row per ticket change

**Depends on:** 11 | **Size:** M

**Files:** `src/booking/ticket.entity.ts`, `booking.service.ts`, `booking.resolver.ts`, a migration, `test/confirm.e2e-spec.ts`

### Checkpoint: 3a, the core works

- [ ] A user can hold and buy seats through the API
- [ ] All concurrency tests pass
- [ ] Review together: this is the part interviewers will ask about

### [ ] Task 13: My bookings and cancelling

Customers see their own bookings and cancel a whole booking until 2 hours before the show.

**Acceptance criteria**
- [ ] Someone else's booking returns "not found", for reading, confirming and cancelling
- [ ] Cancelling is refused less than 2 hours before the show, or if a ticket was used
- [ ] A cancelled seat can be bought again at once

**Verification**
- [ ] `npm run test:e2e -- cancel`

**Depends on:** 12 | **Size:** M

**Files:** `src/booking/booking.service.ts`, `booking.resolver.ts`, `booking.loaders.ts`, `test/cancel.e2e-spec.ts`

### [ ] Task 14: Cancel and edit shows safely

Cancelling a show cancels its bookings and tickets. The hall and time lock after the first booking.

**Acceptance criteria**
- [ ] Cancelling during 40 holds and payments leaves no live booking, ticket or held seat
- [ ] Those bookings say `CINEMA` as the one who cancelled
- [ ] Changing the time or hall of a show with bookings is refused; changing the price is allowed

**Verification**
- [ ] `npm run test:e2e -- show-changes`

**Depends on:** 12 | **Size:** M

**Files:** `src/booking/booking.service.ts`, `src/catalog/shows.service.ts`, `shows.resolver.ts`, `test/show-changes.e2e-spec.ts`

### [ ] Task 15: Block a seat

Admins take a broken or reserved seat off sale for one show, and put it back.

**Acceptance criteria**
- [ ] A blocked seat cannot be held
- [ ] A seat that is sold or on an active hold cannot be blocked
- [ ] Blocking and holding the same seat at once: exactly one succeeds

**Verification**
- [ ] `npm run test:e2e -- block-seat`

**Depends on:** 12 | **Size:** S

**Files:** `src/booking/booking.service.ts`, `booking.resolver.ts`, `test/block-seat.e2e-spec.ts`

### Checkpoint: 3, booking complete

- [ ] All tests pass 10 times in a row
- [ ] The old double-booking problem is gone
- [ ] Decide: start the React app now, or finish phase 4 first

## Phase 4: Operations

### [ ] Task 16: Scan tickets at the door

Staff scan a QR code and see the hall, seat, time and age rating.

**Acceptance criteria**
- [ ] 20 scans of one code at once: 1 accepted; the others say when it was first used
- [ ] Too early, too late, cancelled and unknown codes each give a different message
- [ ] `allowLate` works only after the 30-minute limit, and the staff member is saved

**Verification**
- [ ] `npm run test:e2e -- scan`

**Depends on:** 12 | **Size:** S

**Files:** `src/booking/tickets.service.ts`, `tickets.resolver.ts`, `test/scan.e2e-spec.ts`

### [ ] Task 17: Verify email addresses

Sign-up sends a link through BullMQ. Booking needs a verified email, so nobody can send our emails to strangers' inboxes by booking.

**Acceptance criteria**
- [ ] The link works once and expires after 24 hours
- [ ] An unverified user can sign in and browse, but not hold seats
- [ ] If sending fails, it is tried 3 times

**Verification**
- [ ] `npm test -- notifications`
- [ ] `npm run test:e2e -- verify-email`
- [ ] One real email received (needs your SMTP login)

**Depends on:** 2 | **Size:** M

**Files:** `src/notifications/notifications.module.ts`, `email.worker.ts`, `src/user/*`, a migration, `test/verify-email.e2e-spec.ts`

### [ ] Task 18: Ticket emails

Send the tickets after payment, and a message when the cinema cancels a show.

**Acceptance criteria**
- [ ] The job is added only after the database commit
- [ ] Confirming twice sends one email
- [ ] If Redis is down, the booking still succeeds and the error is logged

**Verification**
- [ ] `npm test -- notifications`
- [ ] `npm run test:e2e -- ticket-email`

**Depends on:** 12, 17 | **Size:** S

**Files:** `src/notifications/email.worker.ts`, `src/booking/booking.service.ts`, `test/ticket-email.e2e-spec.ts`

### [ ] Task 19: Clean up expired holds

A job every minute marks old holds `EXPIRED` and frees their seats.

**Acceptance criteria**
- [ ] Expired holds are cleaned; active and confirmed ones are untouched
- [ ] Running during payments causes no deadlock and no wrong result

**Verification**
- [ ] `npm run test:e2e -- cleanup`

**Depends on:** 12 | **Size:** S

**Files:** `src/booking/cleanup.worker.ts`, `booking.service.ts`, `test/cleanup.e2e-spec.ts`

### [ ] Task 20: Live seat map

Publish seat changes after every hold, purchase, cancellation, block and cleanup.

**Acceptance criteria**
- [ ] A subscriber to show A gets its changes, and nothing from show B
- [ ] Events are sent after the commit, and contain no user or booking IDs
- [ ] A guest can subscribe; the guard still protects everything else
- [ ] The WebSocket accepts subscriptions only. Queries and mutations sent over it skip the depth limit and the hidden errors, so task 4 turned it off

**Verification**
- [ ] `npm run test:e2e -- live-seats` with a real WebSocket client

**Depends on:** 12 | **Size:** M

**Files:** `src/booking/seat-events.ts`, `booking.resolver.ts`, `src/auth/auth.guard.ts`, `src/app.module.ts`, `test/live-seats.e2e-spec.ts`

### [ ] Task 21: Daily report

Admins see tickets, revenue, occupancy, average price and no-shows for one cinema day.

**Acceptance criteria**
- [ ] Numbers match a small example calculated by hand
- [ ] A show at 00:15 counts for the previous day
- [ ] Blocked seats and cancelled shows do not change occupancy; a day with no sales shows 0, not an error

**Verification**
- [ ] `npm run test:e2e -- report`

**Depends on:** 13, 16 | **Size:** S

**Files:** `src/reports/reports.service.ts`, `reports.resolver.ts`, `reports.module.ts`, `test/report.e2e-spec.ts`

### Checkpoint: 4, backend complete

- [ ] Every row of the role table has a test
- [ ] A fresh clone runs by following the README
- [ ] CI is green
- [ ] README and `docs/` describe what exists, not the plan
