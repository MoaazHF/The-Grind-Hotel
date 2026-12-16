# Implementation Plan: Cinema Ticketing Backend

## Overview

Replace the hotel features with cinema ticketing, on top of the finished foundation (login, guard, validation, migrations). The rules and schema are in [docs/backend-plan.md](../docs/backend-plan.md); this file only says in what order we build them. Tasks with acceptance criteria are in [todo.md](todo.md).

The React app is not in this plan. It gets its own once checkpoint 3 passes.

## Decisions

- **Build in slices.** Each task adds its own tables, service, API and tests, so the app works after every task. We do not create all tables first.
- **Booking before extras.** Holding a seat is the riskiest part, so it comes as soon as a show exists.
- **New migrations only.** `InitialSchema` may already have run on your database, so we add migrations instead of editing it.
- **Tests first for booking.** Task 10 writes the failing tests; task 11 makes them pass.
- **You write task 11** (`holdSeats`). Everything else can be done by Claude or by you.

## Order

```text
1 remove hotel ─ 2 users table ─┬─ 3 user admin
                                ├─ 4 API limits
                                └─ 6 movies ─ 7 halls ─ 8 shows ─ 9 browsing
5 CI (after 1)                                             │
                                                           ▼
                              10 booking tables + tests ─ 11 holdSeats ─ 12 confirm
                                                                            │
                    ┌───────────────┬──────────────┬─────────────┬──────────┤
                 13 cancel     14 cancel show   16 scan     17-18 emails   21 report
                                15 block seat   19 cleanup  20 live map
```

| Phase | Tasks | Result |
|---|---|---|
| 1. Clean base | 1 to 5 | No hotel code, three roles, CI |
| 2. Catalog | 6 to 9 | Guests can browse movies, shows and seats |
| 3. Booking | 10 to 15 | Seats can be held, bought and cancelled safely |
| 4. Operations | 16 to 21 | Scanning, emails, live seats, reports |

Can run in parallel: 3, 4 and 5; 13 to 21 after task 12, except 18 after 17. Tasks with migrations should be merged one at a time.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| A seat is sold twice | High | Row locks, the 100-user test, and a unique index as a last defence |
| Deadlocks under load | High | One lock order everywhere; a test with opposite seat orders and holds moving between shows |
| A migration loses data | Medium | Column renames written by hand, because the generator would drop and recreate them; every migration tested up and down |
| Timing tests fail at random | Medium | Set times in the database instead of waiting |
| Scope grows | Medium | "Not in this version" list in the backend plan |

## Already proven

The schema and the locking were run as a prototype on PostgreSQL 16: 100 users for one seat gave 1 success, and 15 rounds of mixed holds, payments and show cancellations gave no deadlocks and left nothing behind. The prototype is not app code; tasks 10 to 14 must prove the same for the real services.

## Open questions

None block the work. The settings in section 9 of the backend plan can change at any time.
