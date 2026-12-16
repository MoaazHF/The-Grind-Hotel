# Cinema Ticketing: Architecture Plan

Status: phase 1 (foundation) is done. The phases after it are not started.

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

## 4 to 6. Data model, booking flow and API

Moved to [backend-plan.md](backend-plan.md), which replaces the earlier draft.

## 7. Problems in the current code

The first five were reproduced by running the app. Problems 1 to 3 and 7 to 12 were fixed in phase 1. The old hotel queries and mutations are admin-only until they are replaced, which also contains 4, 5, 6 and 13.

| # | Problem | Fix |
|---|---|---|
| 1 | Anyone can sign up as `ADMIN` | Remove `role` from the sign-up input |
| 2 | Anyone can list users and create, edit or delete anything; only `profile` is protected | Login required by default, `@Public()` for exceptions, `@Roles(ADMIN)` for admin |
| 3 | Validation never runs: age 3, price -5 and an invalid email are accepted | Global `ValidationPipe` |
| 4 | 20 parallel bookings of one room gave 2 to 6 successes | The locking in the backend plan |
| 5 | `removeRoom` deletes the room, then returns an error | Goes away with `rooms` |
| 6 | `userId` comes from the client, so you can book as someone else | Take it from the token |
| 7 | Every confirmation goes to one hardcoded personal address | Use `recipientEmail` |
| 8 | `synchronize: true` changes tables on startup and can lose data | Migrations |
| 9 | `start:prod` runs `dist/main`, but the build goes to `build/` | Fix the script |
| 10 | `passport-jwt` is a dev dependency, so a production-only install breaks | Passport removed; one small guard replaces it |
| 11 | `.env.example` uses ports 5432 and 6379; Docker exposes 5436 and 6380 | Make them match |
| 12 | 4 unit tests fail: the `rooms` and `user` specs have no mocks | Replace with real tests |
| 13 | `bookingStatusUpdated` sends every booking to every listener | Replaced by `showSeatsChanged` |

## 8. Build order

Phase 1 (foundation) is done. The backend tasks are in [tasks/todo.md](../tasks/todo.md). The React app in `web/` is planned after the booking phase works.

Folder layout: the API stays at the root and the React app goes in `web/`. Moving the API into a subfolder would touch every file for no gain.

## 9. Decisions

1. **Repository.** Decided: refactor this one. The last hotel version is tagged `hotel-v1`; work happens on the `cinema` branch.
2. **Login.** Decided: JWT in an `httpOnly` cookie, valid for 1 day.
3. Prices, hold time and other settings: [backend-plan.md](backend-plan.md#9-settings).
