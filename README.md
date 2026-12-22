# FAI-SSD Security Incident Digital Reporting System

Incident reporting for Filinvest City security: guards report from the field, ComCen verifies and assigns severity, the right people are alerted, and every case keeps its evidence and history. Includes an interactive incident map with filters, case previews and patrol tools.

Built from the project brief V2.1 and the HTML prototype V2.1.

## Try it (no database needed)

Needs Java 21, Maven and Node 22.

```bash
cd frontend && npm ci && npm run build
```

```bash
cd backend && mvn spring-boot:run -Dspring-boot.run.profiles=demo -Dspring-boot.run.arguments=--spring.web.resources.static-locations=file:../frontend/dist/
```

Open http://localhost:8080. Every demo account uses the password `FilinvestDemo1`. The data is fictional and is lost on restart. **Never use the `demo` profile with real data.**

| Account | Role | Sees |
|---|---|---|
| `guard` | Roving guard | Report form, own reports |
| `comcen` | ComCen reviewer | Queue, hotline intake, database, map, daily brief, dashboard |
| `ssd`, `manager` | FAI-SSD | Queue (read only), database, map, daily brief, dashboard, alerts, closure |
| `gm` | Management with case access | Dashboard, map, records, alerts |
| `executive` | Management | Dashboard and a district-level map, no personal data |
| `dpo` | Data privacy / audit | Dashboard, district-level map, access log |
| `admin` | IT administrator | The only role with Administration: accounts, categories, guard code names, locations, recipients. Access log. No case content |

### In VS Code

Needs Java 21 (JDK) and Node 22; the Maven wrapper fetches Maven. Open the repository folder and press **Ctrl+Shift+B** (macOS: Cmd+Shift+B). When the server terminal says `Demo data ready`, open http://localhost:5173. Edits to the web client appear at once.

To debug the server, install the recommended Java extensions, run the task `Web client`, then start `Debug server (demo)` with F5.

## Public demo (GitHub Pages)

GitHub Pages serves files only, so it cannot run the server or the database. `.github/workflows/pages.yml` publishes a **demonstration** instead: the same screens with a simulated server in the browser (`frontend/src/demo/`) and the fictional data above.

Turn it on once: repository **Settings → Pages → Source: GitHub Actions**, then run **Actions → Publish demo**. Later changes to `frontend/` publish by themselves. With "Deploy from a branch", each push shows a page made from this README for a minute or two, until the workflow puts the demo back.

Live at https://kniel07.github.io/SSD-Incident-Report-System/

- Visitors pick a role; there are no passwords. The page is public, but marked `noindex`.
- Everything stays in the visitor's tab: reports are not shared between devices, no e-mail is sent, and closing the tab clears it. **Do not enter real incidents.**
- The simulated rules copy `IncidentService` and `IncidentQueries`. Change both together. They are not a security boundary.
- Other builds leave the demo code out.

To build and test it:

```bash
cd frontend && BASE_PATH=/SSD-Incident-Report-System/ npm run build:demo && npm run e2e:demo
```

## Deploy

```bash
cp .env.example .env
```

Fill in `.env`, then:

```bash
docker compose up -d --build
```

The app listens on `127.0.0.1:8080`; put an HTTPS reverse proxy in front of it. Allow request bodies of 1030 MB and long upload times there. The first start creates the administrator from `ADMIN_USERNAME` and `ADMIN_PASSWORD`, who must change that password.

Back up both the `db` and `evidence` volumes, together.

Before going live, in Administration: replace the placeholder alert recipients (`@example.invalid`), set each guard account's agency, confirm categories and locations, and create named accounts. Then set `MAIL_ENABLED=true`.

## How it works

```
frontend/   React 19, TypeScript, Vite, Tailwind, Leaflet
backend/    Spring Boot 4, Java 21, PostgreSQL, Flyway (db/migration)
tools/      Base map generator
```

| Backend package | Responsibility |
|---|---|
| `incident` | Submission, ICN, verification, status, correction, closure, timeline |
| `notification` | Escalation tiers, alert outbox, e-mail, acknowledgment |
| `attachment` | File storage, type and size checks, SHA-256 |
| `map`, `report` | Map markers, dashboard, access log |
| `user`, `reference`, `config` | Accounts and roles, configurable lists, security |

- **Guard form**: kept short. Guards choose their code name and describe the place; the agency comes from their account. ComCen adds the map pin and subcategory while reviewing. A report can be approved without a pin, and then shows at the district centre.
- **Case number**: `ICN-YEAR-0001`, assigned on submission from a locked counter. A retried upload returns the same number.
- **Approval** saves the record, severity, timestamp, shift and alerts in one transaction. E-mail then goes out from an outbox, so a mail failure never loses a verified record.
- **Alert tiers**: Low: Supervisor. Medium: + Manager. High: + Department Head, FC GM. Critical: + DSU. ComCen can alert for High and Critical before verification finishes.
- **Daily brief**: ComCen's *COMCEN Daily Operations Brief* for one day, copied into an e-mail or saved as PDF. It lists verified reports by incident date, with up to four pictures each. *Closed* means resolved, turned over or closed; *Open* means open or pending.
- **Management summary**: on the dashboard, the same table for any period. Readers without case access get it without places, descriptions and pictures.
- **History**: status changes and closure require evidence. Corrections keep the old value and the reason.
- **Map access**: exact pins only for ComCen, FAI-SSD and accounts with case access. For others the server itself sends district centres without case numbers. `MAP_ENABLED=false` removes the map.

## Incident map

The base map is flat and pale, like common street maps, so only incidents stand out. Night, district colours and commercial lots are optional layers. It is drawn in the browser from `frontend/public/basemap/filinvest-city.json`, so no incident location or viewing pattern goes to an outside map provider.

- Roads, buildings, parks and water: © OpenStreetMap contributors (ODbL), through Overture Maps. **The credit on the map must stay visible.**
- Commercial lot outlines: from [Strat-Innov/Filinvest-Comm-Lots-Properties-Explorer](https://github.com/Strat-Innov/Filinvest-Comm-Lots-Properties-Explorer). Only names and shapes are used. That repository has no licence file, so confirm reuse with its owner.
- District outlines and the estate boundary are approximations.

To regenerate, clone the lots repository, `pip install pyarrow shapely`, and run:

```bash
python3 tools/basemap/build_basemap.py --cache /tmp/basemap-cache --lots /path/to/Filinvest-Comm-Lots-Properties-Explorer
```

## Tests

```bash
cd backend && mvn test
```

These run on in-memory H2. To run on PostgreSQL set `TEST_DB_URL`, `TEST_DB_USER` and `TEST_DB_PASSWORD` to an empty scratch database.

Browser tests need a running server with the `demo` profile:

```bash
cd frontend && npx playwright install chromium && npm run e2e
```

## Decisions needed from FAI-SSD

These values are working assumptions.

| Assumption | Where to change |
|---|---|
| Day shift 06:00, night shift 18:00 | `app.shift` in `application.yml` |
| Acknowledge within 60 / 15 / 5 min (Medium / High / Critical), then remind and alert the next level | `app.acknowledgment` |
| Categories and subcategories | Administration |
| District outlines | `tools/basemap/build_basemap.py` |
| Retention and disposal period: nothing is deleted automatically | Policy decision |

## Known limits

- Run one application instance. The alert outbox and sessions are not shared between instances.
- Uploads are checked for type and size but not scanned for viruses.
- Evidence has a checksum and custodian, but this is not a forensic evidence vault.
- An interrupted upload restarts from zero. There is no offline mode; use "late entry" after an outage.
- No SMS, single sign-on or multi-factor sign-in.
