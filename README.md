# Cinema Ticketing API

A cinema booking backend, being refactored from a hotel booking API (last hotel version: tag `hotel-v1`).
The design is in [docs/architecture-plan.md](docs/architecture-plan.md).

**Stack:** NestJS · GraphQL (Apollo) · TypeORM · PostgreSQL · BullMQ (Redis) · Docker

## Run it

Needs Node 24 and Docker.

```bash
cp .env.example .env      # then change JWT_SECRET and POSTGRES_PASSWORD
docker compose up -d      # PostgreSQL on 5436, Redis on 6380, pgAdmin on 8090
npm ci
npm run start:dev         # creates the tables, then serves http://localhost:4000/graphql
```

If you already run PostgreSQL and Redis on those ports, skip `docker compose up`, put your own
login in `.env` and create an empty database called `cinema`.

To add sample movies, halls and shows to an empty database, run `npm run seed`.

Sign up through the `signUp` mutation. To make that account an admin, run this SQL:

```sql
UPDATE users SET role = 'ADMIN' WHERE email = 'you@example.com';
```

## Login

`signIn` sets an `httpOnly` cookie that lasts 1 day, and `signOut` clears it. Every query and mutation
needs a login unless it is marked `@Public()`. Use `@Roles(UserRole.ADMIN)` for admin-only ones.
The frontend must run on `WEB_ORIGIN` and send requests with `credentials: 'include'`.

## Tests

```bash
npm test              # unit tests
npm run test:e2e      # needs PostgreSQL and Redis; recreates a separate cinema_test database
```

## Changing the database

Edit the entity, then generate a migration. It runs on the next start.

```bash
npm run migration:generate -- src/migrations/DescribeTheChange
```
