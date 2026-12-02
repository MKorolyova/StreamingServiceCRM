# StreamingServiceCRM

An internal CRM for a video streaming service. Staff manage subscribers, profiles, subscriptions, payments, promo codes, campaigns and the movie catalog. Dashboards and reports track revenue, viewing activity, churn and retention across countries and devices.

**Live demo:** https://streamingservicecrm.onrender.com/

The demo is hosted on Render. If it hasn't been used for a while, the first load can take up to a minute while the server wakes up.

## Tech stack

- **Next.js 16** (App Router) with **React 19**
- **PostgreSQL** with **Drizzle ORM**
- **Clerk** for sign-in
- **shadcn/ui** and **Tailwind CSS 4** for UI
- **Docker Compose** for local development

## Project structure

```txt
StreamingServiceCRM/
├── docker-compose.yaml      # app (Node) + postgres services
├── .env                     # environment variables (you create this)
├── postgres-data/           # local database files (created by Docker)
└── crm-app/                 # the Next.js app
    ├── drizzle/             # SQL migrations
    └── src/
        ├── app/             # routes: dashboard, subscribers, movies, payments, ...
        └── db/
            ├── schema.ts        # database schema
            ├── seed.ts          # seed script (pnpm db:seed)
            └── insertion.sql    # the same seed data as plain SQL inserts
```

---

## Running locally with Docker

The steps are the same on macOS and Windows. Only installing Docker and a few shell commands differ, and those differences are noted where they apply.

### 1. Install the prerequisites

| | macOS | Windows |
|---|---|---|
| Docker | [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/)  | [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) with the **WSL 2** backend |
| Git | [Git for Mac](https://git-scm.com/install/mac) | [Git for Windows](https://git-scm.com/download/win) |
| Terminal | Terminal / iTerm | PowerShell, or an Ubuntu (WSL) terminal |

You don't need Node.js or PostgreSQL on your machine. Both run inside Docker.

Start Docker Desktop and wait until it reports that it's running before continuing.

### 2. Clone the repository

```bash
git clone <repository-url> StreamingServiceCRM
cd StreamingServiceCRM
```

### 3. Create the `.env` file

Create a file named `.env` in the project root (next to `docker-compose.yaml`):

```env
# Postgres (used by the postgres container)
POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_USER=crm
POSTGRES_PASSWORD=crm_password
POSTGRES_DB=crm

# Connection string used by the app. The host is "postgres", the Docker service name.
POSTGRES_URL=postgresql://crm:crm_password@postgres:5432/crm

# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_dmVyaWZpZWQtd2Vhc2VsLTIzNzIuY2xlcmsuYWNjb3VudHMuZGV2JA
CLERK_SECRET_KEY=sk_test_N1qUtclmtPwbGUqWo1hSBfP4PoFDMOkOz9HQNuYIHP
```

For the Clerk keys, create a free application at [clerk.com](https://clerk.com) and copy its development keys. (Just use out keys from example, they are real)


### 4. Start the containers

```bash
docker compose up -d
```

This starts two containers:

- **postgres**: the database, exposed on `localhost:5432`
- **app**: a Node.js container with the `crm-app` folder mounted into it

Check that both are running:

```bash
docker compose ps
```

### 5. Open a shell inside the app container

```bash
docker compose exec app bash
```

Run all the commands in steps 6 to 8 **inside this shell**. They are the same on macOS and Windows.

### 6. Install dependencies

```bash
npm install -g pnpm
pnpm install
```

If a `node_modules` folder was created earlier on your host machine (outside Docker), delete it first. Native packages built for macOS or Windows don't work inside the Linux container.

### 7. Create the database tables and load the data

```bash
pnpm db:migrate     # creates the tables from crm-app/drizzle
pnpm db:seed        # loads the demo data
```

To wipe the data and seed again later, run `pnpm db:seed --reset`.

### 8. Start the app

```bash
pnpm dev
```

Open **http://localhost:3000** in your browser.

### 9. Get access as an admin

New accounts start as **pending** until an admin approves them. For the very first account on a fresh database, approve yourself directly in Postgres:

1. Sign up in the app. You'll land on the "pending approval" page.
2. In a **new terminal** on your host machine, from the project root, run the following, replacing the email with the one you signed up with:

   ```bash
   docker compose exec postgres psql -U crm -d crm -c "UPDATE users SET status = 'APPROVED', role = 'ADMIN' WHERE email = 'you@example.com';"
   ```

3. Refresh the page. You now have full access and can approve other staff from the **Users** page.
