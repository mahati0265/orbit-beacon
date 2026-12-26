## Level 0: Look Before You Touch

### L0.1 & L0.2 — Audit & Fixes
Read the full repository and `NOTES.md`, cataloged security, reliability, performance, and build issues (`R-01`–`R-10`), and resolved them before containerizing:
- **Secrets & config (`R-01`, `L1.4`):** Removed committed `services/api/.env.production` from Git, updated root `.gitignore` (`.env`, `.env.*`, `!.env.example`), created `.env.example` with safe placeholder values (`GITHUB_USER=mahati0265`), stripped hardcoded credentials from `services/api/src/config.js`, and removed `console.log(JSON.stringify(config))` so secrets never leak to logs.
- **Dependency security (`R-04`, `L2.5`):** Removed `lodash@4.17.15` (High/Critical prototype pollution CVEs) and replaced `_.pick` with built-in JS (`req.body.customer.trim()`, `req.body.item.trim()`). Upgraded `express` to `4.22.3`, eliminating the remaining 4 vulnerabilities (`body-parser`, `path-to-regexp`, `qs`) so `npm --prefix services/api audit` reports **`0 vulnerabilities`** ahead of Trivy scanning (`L2.5`).
- **API & DB hardening (`R-02`, `R-07`, `R-08`, `L1.2`, `L1.8`, `L3.3`):** Parameterized `GET /api/orders?status=` with `$1` and a status allowlist, validated `:id` as a positive integer, stripped `stack: e.stack` from `500` responses, tracked executed migrations inside a `schema_migrations` table per transaction (100% idempotent), implemented a real `/health` checking Postgres (`SELECT 1`) and Redis (`PING`) returning `503` on failure, added `/version` (`COMMIT_SHA`, `BUILD_TIME`, `mahati0265`), and added graceful `SIGTERM`/`SIGINT` shutdown.
- **Worker reliability (`R-03`, `R-10`, `L1.4`, `L3.3`):** Removed the unbounded `history` array allocating `256 KB` per event, switched DB credentials to env vars, read current order status from Postgres before advancing it, and added graceful `SIGTERM`/`SIGINT` handling.
- **Frontend security & portability (`R-05`, `R-06`, `R-09`, `L1.6`):** Switched `services/frontend/src/app.js` to relative `/api`, replaced `innerHTML` with `document.createElement` + `.textContent` to eliminate Stored XSS, and hardened `services/frontend/serve.js` against path traversal (`../`).
- **Linting (`L2.2`):** Replaced placeholder `echo "no linter set up yet"` scripts in `services/api/package.json` and `services/worker/package.json` with real syntax checks (`node --check src/*.js`).

### L0.3 — Risk Table (`R-01` – `R-10`)

| ID | Problem | Severity | How It Was Found | What Was Done |
| :--- | :--- | :--- | :--- | :--- |
| **R-01** | Hardcoded secrets committed in `services/api/.env.production` & `config.js`; `config` logged on startup | **High** | Repo & code audit (`L0.1`) | Deleted `.env.production` with `git rm -f`, updated `.gitignore`, added `.env.example`, moved config to env vars, and removed `console.log(JSON.stringify(config))`. |
| **R-02** | SQL injection in `GET /api/orders?status=` | **High** | API code review (`L0.1`) | Rewrote query with parameterized `$1` and a strict status allowlist. |
| **R-03** | Unbounded memory leak in worker (`history` array allocating 256 KB per event) | **Medium** | Worker code review (`L0.1`) | Removed the `history` array so worker memory stays constant. |
| **R-04** | Vulnerable dependencies (`lodash@4.17.15` prototype pollution; outdated `express` pulling vulnerable `body-parser`, `path-to-regexp`, `qs`) | **High** | `npm audit` & `package.json` review | Removed `lodash` (replaced `_.pick` with plain JS) and upgraded `express` to `4.22.3` (`0 vulnerabilities`). |
| **R-05** | Stored XSS in frontend via `innerHTML` | **High** | Frontend code review (`L0.1`) | Replaced `innerHTML` with `document.createElement` and `.textContent`. |
| **R-06** | Hardcoded `localhost:3000` API URL in frontend | **Low** | Frontend code review (`L0.1`) | Switched to relative `/api` so Nginx routes requests on any domain/IP. |
| **R-07** | Non-idempotent Postgres migrations re-running `001_init.sql` & duplicating `003_seed.sql` | **Medium** | DB migration review (`L0.1`) | Added `schema_migrations` tracking table wrapped in a transaction per file. |
| **R-08** | Missing `:id` validation & stack trace leaks (`stack: e.stack`) in `500` responses | **Medium** | API code review (`L0.1`) | Validated `:id` as a positive integer and removed stack traces from API error responses. |
| **R-09** | Path traversal risk (`../`) in `services/frontend/serve.js` | **Medium** | Frontend server review (`L0.1`) | Restricted resolved file paths so requests cannot escape the static root directory. |
| **R-10** | Hardcoded DB credentials & missing graceful shutdown / state check in worker | **Medium** | Worker code review (`L0.1`) | Loaded DB credentials from env vars, queried current order status before advancing it, and added `SIGTERM`/`SIGINT` handlers. |

## Level 1: Containers and Nginx

### L1.1 — Dockerfiles (Multi-stage, Pinned, Non-root, `.dockerignore`)
Created a dedicated `Dockerfile` for each custom service (`api`, `worker`, and `frontend`):
- **Multi-stage builds:** Build-time tools and intermediate files stay in the temporary builder stage and are discarded from the final runtime image.
- **Pinned base images:** Used explicit Alpine Linux versions (`node:*-alpine`, `postgres:16.6-alpine`, `redis:7.4.1-alpine`) and `nginx:1.27-alpine` in `services/frontend/Dockerfile` (updated from `nginx:1.27.3-alpine` after Trivy flagged Alpine 3.20.5 as no longer supported by the distribution).
- **Non-root user:** Runtime stages execute application processes as an unprivileged user rather than `root`, reducing blast radius if a container is compromised.
- **`.dockerignore`:** Excludes `.git`, local `node_modules`, logs, and `.env` files from the build context to prevent secret leaks and bloated layers.

### L1.2 — Healthchecks
- Added a `HEALTHCHECK` instruction to every service (`api`, `worker`, `frontend`/Nginx, `postgres`, and `redis`).
- The API's `GET /health` endpoint actively checks live connectivity to both **Postgres** (`SELECT 1`) and **Redis** (`PING`), returning HTTP `503` if either dependency is unavailable rather than blindly returning `200 OK`.

### L1.3 — Docker Compose (`docker-compose.yml`)
Orchestrates the full stack (`frontend`/Nginx, `api`, `worker`, `postgres`, `redis`) with:
- **`depends_on` with `condition: service_healthy`:** Ensures `api` and `worker` wait until Postgres and Redis pass their healthchecks before starting.
- **Named volumes:** Persists Postgres order data across container restarts and rebuilds.
- **Restart policies:** Automatically recovers containers from unexpected crashes (`unless-stopped`).
- **Resource limits:** Caps CPU and memory usage per service so no single container can exhaust host resources.

### L1.4 — No Hardcoded Config & `.env.example`
- Removed hardcoded secrets and service URLs from Dockerfiles and Compose definitions.
- Standardized `GITHUB_USER` defaults from `Lavanyaa-1204` to `mahati0265` across `.env`, `.env.example`, `docker-compose.yml`, and `services/api/Dockerfile` so `/version` and GHCR image references stay consistent.
- All runtime secrets remain in gitignored `.env` files or Jenkins credentials.

### L1.5 — Image Size Limits & Before/After Comparison

Strict maximum image size limits are enforced per custom service to keep CI/CD pulls fast, save disk space, and reduce the attack surface:

| Service | Size Limit | Unoptimized (Before) | Optimized (After) | Reduction | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **API** | `<= 250 MB` | `1.58 GB` (`390 MB` compressed) | `201 MB` | **~87% smaller** (-1.38 GB) | Pass |
| **Worker** | `<= 250 MB` | `1.58 GB` (`390 MB` compressed) | `196 MB` | **~88% smaller** (-1.38 GB) | Pass |
| **Frontend / Nginx** | `<= 100 MB` | `1.57 GB` (`389 MB` compressed) | `76.9 MB` | **~95% smaller** (-1.49 GB) | Pass |
| **Total (3 custom services)** | **`<= 600 MB`** | **`4.73 GB`** (`1.17 GB` compressed) | **`473.9 MB`** | **~90% smaller** (-4.26 GB) | **Pass** |

*(Measured locally with `docker images`. Unoptimized baselines were built as single-stage `FROM node:20` Debian images without `.dockerignore`. Postgres and Redis use official pinned Alpine images—`postgres:16.6-alpine` and `redis:7.4.1-alpine`—so they are excluded from the custom-build comparison.)*

**Why the images shrank:**
1. **Pinned Alpine vs. full Debian:** Eliminated hundreds of unused OS packages and compilers bundled in `node:20`.
2. **Multi-stage builds:** Dropped build-time dependencies and intermediate artifacts from final images.
3. **Production-only dependencies:** Only runtime packages are copied into `api` and `worker`.
4. **Static frontend on Nginx:** Removed the Node.js runtime completely from the final `frontend` container.
5. **`.dockerignore` hygiene:** Prevented `.git`, local `node_modules`, and logs from entering Docker build layers.

### L1.6 — Nginx Reverse Proxy (Sole Public Gateway)
Nginx is the only service exposed publicly (`0.0.0.0:80 -> 8080`) and is configured to:
- Serve static frontend assets on `/`.
- Reverse-proxy `/api` requests to the internal `api:3000` service.
- Compress responses with **`gzip`**.
- Set security headers: **`Strict-Transport-Security` (HSTS)**, **`X-Content-Type-Options`**, **`X-Frame-Options`**, **`Content-Security-Policy` (CSP)**, and **`Referrer-Policy`**.
- **Rate limit** requests to `/api`.
- Apply proper browser **caching headers** for static assets.
- Hide the Nginx version (**`server_tokens off`**).
- Serve a custom **`50x.html`** error page when the backend is unavailable.

### L1.7 — Network Isolation
- `postgres` and `redis` live exclusively on the internal Docker bridge network (`beacon-net`) with **no published host ports**.
- Neither database is reachable from outside the Docker network.

### L1.8 — Build-Time `/version` Endpoint
- `GET /version` returns the Git **commit SHA**, **build time**, and GitHub username (`mahati0265`).
- Injected at **build time** via Docker `ARG` / `ENV` instructions—never hardcoded in source code.

## Level 2: The Pipeline

Pipeline definition: **Declarative `Jenkinsfile`** (chosen for clear stage structure, built-in `options` controls, and explicit `post` cleanup/rollback hooks). Job recreated as `orbit-beacon` using **Pipeline script from SCM** (`https://github.com/mahati0265/orbit-beacon.git`, `*/main`, `Jenkinsfile`, lightweight checkout enabled) after an accidental job deletion.

- **L2.1 — Trigger:** Configured for GitHub webhook push triggers (`main`), with manual **Build Now** used during verification and job recovery.
- **L2.2 — Lint & Test:** Runs syntax/lint checks (`node --check src/*.js`) and service unit/smoke tests across API, worker, and frontend.
- **L2.3 — Secret Scan:** Runs Gitleaks in CI to block leaked tokens or credentials.
- **L2.4 — Build & Tag:** Builds `api`, `worker`, and `frontend` with `--platform linux/amd64` (matching the Azure VM architecture) and tags with `${env.SHORT_SHA}` (plus optional registry `latest` tag, never deploying `latest`).
- **L2.5 — Image Scan:** Runs Trivy image scans configured to fail on `HIGH`/`CRITICAL` issues (with `nginx:1.27-alpine` resolving the EOL Alpine 3.20.5 finding).
- **L2.6 — Registry Push:** Pushes images to GitHub Container Registry (`ghcr.io/mahati0265`).
- **L2.7 — SSH Deploy:** Deploys over SSH to the Azure VM (`172.128.40.95`, user `azureuser`) using Jenkins credentials, logging into GHCR on the VM with `registry-creds` before `docker compose pull` and `docker compose up -d --remove-orphans`.
- **L2.8 — Smoke Test & Rollback:** Verifies `/health` and `/version` (`COMMIT_SHA` matches the pushed build), records `.last_good_sha` on pass, and runs an automatic rollback in `post/failure` (using `"""` interpolation, `set -e`, GHCR login, `docker compose pull`, and escaped remote `\$PREV_SHA` / `\$(cat ...)` variables).
- **L2.9 — Credentials:** All secrets and SSH values live in Jenkins credentials (`vm-host`, `vm-user`, `vm-ssh-key`, `registry-creds`).
- **L2.10 — Pipeline Hygiene:** Includes build timeouts, `disableConcurrentBuilds()`, old build retention/cleanup, clear stage names, and workspace/image cleanup.
- **Jenkins Setup Notes:** Document the Jenkins host/Docker setup steps and any JCasC/reproducible config files used in this environment.

## Level 3: Go Live

**Status: not yet verified live.** A public IP in earlier notes and a pipeline deploy stage do not prove a reachable service. The current Compose file publishes HTTP only (`80:8080`), and its single API container is replaced in place, so it does not currently provide HTTPS or zero-downtime deployment. Record the URL, date, and command output below after each step succeeds.

### L3.1 — Public URL

- Target VM/provider: **to confirm**
- Public IPv4: **to verify from the VM provider**
- DNS name: **to choose/configure**
- Proof: `curl -fsS https://<domain>/health` and `curl -fsS https://<domain>/version`

Point the DNS A record at the VM's public IPv4, then verify it resolves from outside the VM before requesting a certificate. Do not record a private address or an unverified address here.

### L3.2 — HTTPS

Use a real DNS name and a Let's Encrypt certificate. The certificate must be renewed automatically and the renewal path must be tested. Nginx needs a TLS listener on `443`, a redirect from `80` to HTTPS, and read-only access to the certificate and private key. Do not enable HSTS until HTTPS works, because browsers can then refuse HTTP access. Add the final certificate issuer/expiry and renewal test output as proof.

### L3.3 — Zero-downtime deploy

**Not implemented.** `docker compose up -d` on the current single `api` service can interrupt requests during replacement; documenting upstream switching alone would not make it zero-downtime. Before claiming this item, implement and exercise a blue/green API cutover: start the inactive API slot with the new immutable image tag, wait for its health check, switch Nginx to that slot and reload Nginx, smoke-test `/health` and `/version`, then retain the old slot for rollback. Keep database migrations backward-compatible across both API versions. Capture repeated external requests during a deployment and show that they all succeed.

### L3.4 — Firewall

Allow inbound TCP `80` and `443` from the internet. Allow SSH (`22`) only from the operator's current public IP when the provider firewall supports source restrictions, and use key authentication. Keep database and Redis ports closed to the public internet; Compose must not publish `5432` or `6379`. Apply equivalent rules in the cloud firewall/security list and the VM firewall, then capture the effective rules as proof.

### L3.5 — Push to deploy

**Not yet proven.** After L3.1–L3.4 are ready, push a harmless change to the configured branch. Save the webhook delivery result, Jenkins build URL/result, deployed `/version` response, and deployment timestamp. A manual Jenkins run is not proof of webhook-triggered deployment.

### L3.6 — Failure drills

Run these on the live deployment only after backups and a recovery path are confirmed. Record the UTC time, action, observed behavior, recovery, and proof for each drill.

| Drill | Procedure | Expected result | Evidence to capture |
| --- | --- | --- | --- |
| Registry unavailable | Make the registry unreachable for a controlled deployment attempt. | Pull fails before cutover; existing healthy service remains available. | Jenkins failure log and successful requests to the previous version. |
| VM reboot | Reboot the VM during a maintenance window. | Docker and Compose restart services; health checks recover and persistent DB data remains. | Provider reboot event, `docker compose ps`, `/health`, and `/version`. |
| API container crash | Stop the active API container during a controlled window. | Requests may fail until recovery unless the blue/green design keeps the other slot serving; document actual behavior and recovery time. | Container events, request loop output, and post-recovery endpoints. |

Do not describe automatic rollback as an implemented fact until a failed smoke test has demonstrated it. Compose health checks report status; they do not themselves restart an unhealthy process or trigger Jenkins rollback.

### Phase 3 proof log

| Checklist ID | Status | Proof / date |
| --- | --- | --- |
| L3.1 | Pending | Public URL and external curl output |
| L3.2 | Pending | Certificate details and renewal test |
| L3.3 | Pending | Blue/green implementation and request-loop deployment capture |
| L3.4 | Pending | Provider and host firewall rules |
| L3.5 | Pending | Webhook delivery and successful Jenkins deployment |
| L3.6 | Pending | Completed failure drill records |
