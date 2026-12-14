# Setup Guide: NPL Auction with integrated live scoring

Run Count is now part of NPL. There is no separate Run Count app, backend or database to run. Scoring lives in **npladmin** (staff), the **public site** (`cricket-auction`, read-only live pages) and **nplbackend** (API + MySQL `cricket`).

## 1. Requirements

Same as NPL before: PHP 8.2+ with pdo_mysql and mbstring, Composer, MariaDB 10.4+ / MySQL 8, Node 20 + npm, Angular CLI 18. No new PHP or npm packages were added.

## 2. Database (existing installation)

> **Warning:** a `mysqldump` backup of `cricket` contains `CREATE DATABASE … cricket; USE cricket;`. Loading it **always restores into `cricket`**, whatever database you select first. To load a backup into another database (for a test copy), strip those lines first:
>
> ```powershell
> (Get-Content cricket.sql) | Where-Object { $_ -notmatch '^(CREATE DATABASE|USE )' } | Set-Content -Encoding utf8 cricket_nodb.sql
> ```

1. Back up first, and keep backups outside the web root:
   ```powershell
   & "E:\Xampp\mysql\bin\mysqldump.exe" -uroot --single-transaction --routines --databases cricket > "E:\Xampp\backups\cricket_before_scoring.sql"
   ```
2. Apply, in this order, from `integration-docs/`. Every script is idempotent, so running it twice is harmless.
   ```powershell
   Get-Content DATABASE_MIGRATION.sql -Raw | & "E:\Xampp\mysql\bin\mysql.exe" -uroot cricket
   ```
   ```powershell
   Get-Content SEED_DATA.sql -Raw | & "E:\Xampp\mysql\bin\mysql.exe" -uroot cricket
   ```
   ```powershell
   Get-Content DATA_MIGRATION.sql -Raw | & "E:\Xampp\mysql\bin\mysql.exe" -uroot cricket
   ```
   DATA_MIGRATION.sql only **reads** the old `runcount` database. Skip it on a new installation that has no Run Count data.
3. Build the scorecard tables for migrated matches, then verify:
   ```powershell
   php artisan npl:rebuild-scorecards
   ```
   ```powershell
   Get-Content DATABASE_VERIFICATION.sql -Raw | & "E:\Xampp\mysql\bin\mysql.exe" -uroot cricket
   ```
   Every check must return 0.

The same migration is kept in the backend as `nplbackend/database/sql/2026_12_09_runcount_integration.sql`.

**Undo:** `ROLLBACK.sql` removes only what the integration added: new tables, columns, settings keys and migrated scorer accounts. It deletes every scored match, so take a backup first.

## 3. Backend (`nplbackend`)

Nothing new to configure. It uses the existing `.env` keys (`DB_*`, `JWT_*`). Keep real credentials in `.env` only; `.env` is not committed. Check `DB_DATABASE=cricket` (it was pointed at `cricket_integration_test` during testing).

## 4. Admin app (`npladmin`)

The API URL comes from `src/environments/environment*.ts` (`apiUrl`), as before.
```powershell
npm ci; npx ng build
```
Unit tests (needs Chrome):
```powershell
npx ng test --watch=false --browsers=ChromeHeadless
```

## 5. Public site (`cricket-auction`)

The `runCountUrl` setting was removed. Live scores are now internal pages: `/live`, `/live/:id` and `/points-table`.
```powershell
npm ci; npx ng build
```

## 6. First use

1. Sign in as an organiser and open **Staff & roles**. Create accounts for Scorers, an Auction Manager and a Tournament Manager. Passwords must be at least 8 characters.
2. Open **Tournaments** and check "NPL <season>" (created by SEED_DATA.sql): format, overs, players per side and points.
3. After the auction, open **Fixtures**, pick the tournament and (optionally) a scorer, and save.
4. The scorer opens **Matches → Ready to score → Start scoring**. The Playing XI is pre-filled from the team owner's saved XI and only squad players can be picked. The scorer then sets the toss and starts.
5. Fixture status, result and winner update automatically. The points table, stats and public pages follow.

Migrated Run Count scorer accounts keep their old password and are switched to the NPL hash on first login.

## 7. Roles

| Role | Menu |
|---|---|
| Organiser (1) | everything |
| Tournament manager (5) | Matches, Fixtures, Tournaments, Points table, Stats, Rules |
| Auction manager (4) | Auction, Matches (read), Points table, Stats |
| Scorer (3) | Matches (score assigned / unassigned fixtures, friendlies), Rules |
| Team owner (2) | Squad & points, Playing XI, plus read-only match pages |
| Viewer (0) | read-only |
