# Agastya Platform v2 - Docker deployment on an offline Linux server

For the administrator of the Linux server that will run Agastya Platform for a team. Users need only a browser: they open
`http://<server-ip>/`. The server needs no internet access: the images travel in the deployment folder.

The Windows installer (`docs/OPERATIONS.md`, `docs/DEPLOYMENT-KIT.md`) is unchanged and still the way to run Agastya on one Windows PC.
This guide is the Linux server alternative; the program, its settings (`AGASTYA_*`), its database and its PDF output are the same.

## 1. What is in the deployment folder

`agastya-platform-<version>-docker.tar.gz` unpacks to `agastya-platform-<version>-docker/`:

| File | What it is |
|---|---|
| `docker-compose.yml` | the four services, volumes, healthchecks, limits, log rotation (the only compose file) |
| `.env.example` | every setting with its default; copy to `.env` to change one |
| `images/agastya-images-<version>.tar` | the two images (`docker save`): `agastya/backend`, `agastya/frontend` |
| `load-images.sh` | checks the folder against `SHA256SUMS`, then `docker load` |
| `projects/ciws-test.zip` | the CIWS-TEST project, exported with the application's own *Project > Export* |
| `import-project.sh` | imports a project archive from the command line (the browser's *Import* does the same) |
| `secrets/admin_password.txt` | empty; optional temporary password of the first administrator (section 5) |
| `backups/` | receives a verified copy of every platform backup (section 8) |
| `DOCKER-DEPLOYMENT.md` | this guide |
| `VERSION.txt`, `SHA256SUMS` | version, commit and image ids; checksums of every file |

### The services

| Service | Image | Does |
|---|---|---|
| `network` | `agastya/frontend` (runs `sleep`) | owns the network namespace and publishes port 80 |
| `frontend` | `agastya/frontend` | nginx: serves the client's static files; reverse proxy for the API and the live co-editing WebSocket |
| `backend` | `agastya/backend` | the platform server: API, sign-in and roles, audit log, uploads, validation, publishing (XSLT + Apache FOP in its job workers), Yjs live co-editing, the SQLite database |
| `backup` | `agastya/backend` | restore-tests the newest backup, makes one when the schedule stalled, runs backup and restore commands |

Why it is built like this:

* **The database is SQLite inside the server process** (`publisher.db` in the data volume), as in every Agastya installation. There is no
  separate database container.
* **The renderer runs inside the backend container.** Publishing starts worker processes, which run `xsltproc` and Apache FOP 2.10 (Java 21)
  with the product's own stylesheets, configuration and fonts. The renderer's files are copied into the image unchanged.
* **There is exactly one backend.** Live co-editing rooms are held in the server's memory, so a second copy would split a document's
  editors. The fixed `container_name` stops `--scale` from starting a second one.
* **nginx and the server share one network namespace**, which the `network` service holds. The server listens on `127.0.0.1:4040` only.
  This is the product's own "Mode B behind a reverse proxy on this computer" configuration (`AGASTYA_MODE=server`,
  `AGASTYA_HOST=127.0.0.1`):
  * the server believes `X-Forwarded-For` only from loopback;
  * it checks the `Host` header;
  * it refuses cross-origin writes.

  No server code or setting was changed for Docker. Because `network` does nothing it cannot fail, so nginx and the server can each be
  restarted on their own.

### Volumes

| Volume | Mounted at | Holds |
|---|---|---|
| `agastya-data` | `/data` | `/data/workspace`: the database `publisher.db` (accounts, roles, sessions, revisions, audit log, settings), every project, uploads, publications, templates, the audit-chain key, the GitLab secrets key |
| `agastya-backups` | `/backups` | platform backups (`agastya-backup-*.zip`) |
| `agastya-logs` | `/var/log/agastya` | the server's own log (`agastya-server.jsonl`, rotated at 10 MB, 5 kept) |
| host folder `./backups` | `/backup-copy` | a verified copy of every backup, outside Docker's storage (`BACKUP_COPY_DIR`) |

Volumes have fixed names, so they survive `docker compose down` and a change of the folder name. Only `docker volume rm` deletes them.

## 2. Server requirements

* 64-bit Linux (x86-64) with Docker Engine 24 or later and the Compose plugin v2.24 or later (`docker compose version`).
* 4 CPU cores and 8 GB of memory for the backend by default (`BACKEND_CPUS`, `BACKEND_MEMORY`); 12 GB of RAM in total is comfortable for a team.
* Disk: about 2 GB for the images, plus the data, plus about twice the data again for backups.
* Port 80 free on the server (or another one: `HTTP_PORT`), and open in its firewall to the users' network.
* Tested on Docker Engine 29.9, Compose 5.6, Linux 7.2 (section 12).

## 3. Installation on the offline server

1. Copy `agastya-platform-<version>-docker.tar.gz` (and `.sha256`) to the server, e.g. to `/opt`. Keep the unpacked folder on a
   persistent disk and never under `/tmp`. The running containers mount `secrets/` and `backups/` from it: if the folder disappears, the
   backend cannot start again after a reboot.
2. Unpack it and load the images:

   ```
   cd /opt
   sha256sum -c agastya-platform-<version>-docker.tar.gz.sha256
   tar -xzf agastya-platform-<version>-docker.tar.gz
   cd agastya-platform-<version>-docker
   ./load-images.sh
   ```

3. Optional: `cp .env.example .env` and set what you need. At least set `AGASTYA_SERVER_NAMES` to the address users type, for example
   `AGASTYA_SERVER_NAMES=10.20.30.40,agastya.plant.local`, to keep the server's DNS-rebinding protection. The default `*` accepts any name.
4. Start:

   ```
   docker compose up -d
   docker compose ps          # after about a minute: backend and frontend "healthy", backup "healthy", network "running"
   ```

5. Open `http://<server-ip>/` in a browser. The first visit shows the setup screen, where you create the first administrator (section 5).

Nothing is downloaded at any point: `pull_policy: never` makes a missing image an immediate, clear error instead of an attempt to reach
Docker Hub.

## 4. Configuration

All settings are in `.env` (copy `.env.example`). After a change run `docker compose up -d`, which recreates only the affected
containers. The main settings:

| Setting | Default | Meaning |
|---|---|---|
| `HTTP_PORT` / `HTTP_BIND` | `80` / `0.0.0.0` | where users connect |
| `AGASTYA_SERVER_NAMES` | `*` | names and addresses users type (comma-separated) |
| `INITIAL_ADMIN_USERNAME` | empty | unattended first administrator (section 5) |
| `AGASTYA_BACKUP_INTERVAL_HOURS` / `AGASTYA_BACKUP_KEEP` | `24` / `7/4/12` | scheduled backups and how many are kept |
| `BACKUP_COPY_DIR` | `./backups` | host folder for backup copies (use a second disk) |
| `BACKEND_CPUS` / `BACKEND_MEMORY` | `4.0` / `8G` | backend limits; also `FRONTEND_*`, `BACKUP_*` |
| `AGASTYA_JOB_WORKERS`, `AGASTYA_BUILD_SLOTS`, `AGASTYA_WORKER_HEAP_MB`, `AGASTYA_FOP_HEAP_MB` | `3`, `2`, `2048`, `1536` | publishing and validation workers; keep workers x (worker heap + FOP heap) under `BACKEND_MEMORY` |
| `LOG_MAX_SIZE` / `LOG_MAX_FILES` | `20m` / `5` | Docker log rotation per container |
| `TZ` | `UTC` | time zone of the logs and of the "Printed" date and time on PDFs, e.g. `Asia/Kolkata` |

Any other `AGASTYA_*` setting from `docs/OPERATIONS.md` can be added to `.env` and reaches the server as it is, for example
`AGASTYA_LEASE_MINUTES`, `AGASTYA_RETENTION_*`, `AGASTYA_COLLAB_*` or the directory sign-on `AGASTYA_DIRECTORY_*`.

Fixed by `docker-compose.yml` and not to be overridden:

* `AGASTYA_MODE=server`, `AGASTYA_HOST=127.0.0.1`, `PORT=4040`;
* the folders (`AGASTYA_WORKSPACE_DIR=/data/workspace`, `AGASTYA_BACKUP_DIR`, `AGASTYA_BACKUP_COPY_DIR`, `AGASTYA_LOG_DIR`);
* `AGASTYA_DEPLOYMENT=server`. The standalone edition, with its published default passwords, cannot serve a network.

### Secrets

Credentials never go into `.env` or `docker-compose.yml`. They are Docker secrets, files mounted at `/run/secrets/<name>`:

* `secrets/admin_password.txt` is the first administrator's temporary password (section 5). It is read through standard input by the
  product's own `first-admin.js` and never appears in the environment or the process list.
* Other secret files, such as the directory service account's password, need two steps:
  1. Add the secret to `docker-compose.yml`, for example a `directory_bind_password` under `secrets:` and in the backend's `secrets:` list.
  2. Point the setting at it, for example `AGASTYA_DIRECTORY_BIND_PASSWORD_FILE=/run/secrets/directory_bind_password`. Agastya reads these
     settings from files by design.
* Generated keys stay in the data volume with owner-only permissions:
  * the audit-chain key (`audit-key/audit-hmac.key`), made on first start;
  * the GitLab secrets key (`keys/secrets.key`), made on first use.

  The platform backup includes them, so a restore keeps the audit chain verifiable.

Protect the folder: `chmod 600 secrets/*.txt`, owned by root.

### Plain HTTP

Users reach the server over plain HTTP, as specified for this deployment. Passwords and documents therefore cross the local network
unencrypted. Use it only on a trusted network. HTTPS can be added later: terminate TLS in nginx (a certificate in a mounted folder and a
`listen 443 ssl` server block), set `AGASTYA_SECURE_COOKIES=1` and publish port 443. That variant is not part of this package and has not
been tested here.

## 5. Administrator setup

Choose one of these:

* **In the browser (default).** Open `http://<server-ip>/`. With no administrator yet, the sign-in page offers the setup screen: choose
  a user name and password.
* **Unattended.** Before the first start, set `INITIAL_ADMIN_USERNAME=siteadmin` in `.env` and put a temporary password on one line in
  `secrets/admin_password.txt`. The password needs at least 6 characters with a letter, a number and a symbol. At start the backend runs the
  product's `first-admin.js`, which creates the account behind the forced-password-change gate. Sign in, choose your own password, then
  empty the file (`: > secrets/admin_password.txt`). Once any administrator exists, the step does nothing.

Then, in *Administration*, create the users and give them roles: Administrator, Project manager or Author; Auditor is read-only.
Everything in `docs/OPERATIONS.md` from section 10 onwards applies unchanged: groups, per-project permissions, directory sign-on, audit
trail and GitLab.

**Forgotten administrator password:**

```
docker compose exec -it backend node scripts/reset-admin.js <username>
```

This forces a new password at the next sign-in and is written to the audit log.

## 6. The CIWS-TEST project

`projects/ciws-test.zip` is the CIWS-TEST project (S1000D: 2,821 CSDB files, its publication module and settings), exported with
*Project > Export*. Import it once. Administrators oversee the platform and do not own projects, so the import is done by a **Project
manager** (or an Author), who then owns the project and gives others access to it (*Project > Team*):

1. As the administrator, create the project manager's account (*Administration > Users*); they sign in once and choose their password.
2. As that project manager, either:
   * **in the browser:** *Projects > Import*, choose `ciws-test.zip`, keep *Detect* as source and *S1000D* as target, then *Import*; or
   * **from the server's shell:** `./import-project.sh projects/ciws-test.zip` (asks for the project manager's user name and password).

The import reports two repairs to one module's picture references (`DMC-GNT-A-00-00-00-00A-001A-D`: a file name broken across lines, and
a `../Media/` path); both are changed to the plain file name that sits beside the module.

The project opens with its data modules, pictures and publication, all editable, and publishes to PDF and HTML like any other. The
deployment contains no other project.

## 7. Upgrades

1. Bring the new deployment folder (`agastya-platform-<new>-docker.tar.gz`) to the server, unpack it beside the old one, and run its
   `./load-images.sh`.
2. Copy your `.env`, `secrets/` and, if you kept the default `BACKUP_COPY_DIR`, the `backups/` folder from the old folder to the new one.
   Check `.env.example` for new settings.
3. Make a backup first: `docker compose run --rm --no-deps backup backup-now` (in the OLD folder).
4. In the old folder: `docker compose down` (the volumes stay). In the new folder: `docker compose up -d`.

At its first start the new server checks the database, writes a verified copy of `publisher.db` to `backups/` inside the data volume, then
runs the additive migrations of the new version.

**To go back:** in the new folder `docker compose down`, in the old folder `docker compose up -d`. This works if no migration ran. If one
did, restore the backup from step 3 with the old version (section 9).

Old images can be removed once the new version runs well: `docker image rm agastya/backend:<old> agastya/frontend:<old>`.

## 8. Backups

**What is backed up.** A *platform backup* is one archive that restores the whole platform:

* a consistent image of the database, taken while the server runs;
* every file of the data folder;
* a SHA-256 manifest.

It holds every password hash: keep every copy where only administrators can read it.

* **The schedule.** The server makes one every `AGASTYA_BACKUP_INTERVAL_HOURS` (24; the first 10 minutes after a start) into the
  `agastya-backups` volume. It keeps 7 daily, 4 weekly and 12 monthly backups, and writes a byte-checked copy of each to the host folder
  `BACKUP_COPY_DIR` (`./backups`). Copy that folder to another machine or medium regularly: a backup on the same disk does not survive
  the disk.
* **The backup service.** Every `BACKUP_VERIFY_HOURS` (24) it restores the newest archive into a scratch folder and checks every file
  and table. If the server's schedule has not produced a backup for more than the interval + 2 h, it makes one itself. A failed backup
  or restore test turns the `backup` container *unhealthy* (`docker compose ps`).
* **In the browser:** *Administration > Maintenance > Platform backup*: back up now, verify, download, copy.
* **From the shell:**

  ```
  docker compose run --rm --no-deps backup backup-now        # make, verify and copy a backup now
  docker compose run --rm --no-deps backup list              # archives in the volume and in the host folder
  docker compose run --rm --no-deps backup verify <archive>  # restore-test one archive
  docker compose run --rm --no-deps backup check             # database quick_check, schema level, newest backup
  ```

## 9. Restore

A restore puts back the data of the archive: database, accounts, projects, history. The current data is **kept**, renamed to
`workspace.before-restore-<time>` inside the data volume.

```
docker compose stop backend
docker compose run --rm --no-deps backup restore <archive>      # a name from "list", or a file you put in ./backups
docker compose start backend
```

The restore checks every file against the manifest and the database against its row counts and digests before anything is swapped. A
damaged archive, or one made by a newer version, is refused and nothing changes. If the server crashed and left its lock behind, `restore`
says so. Add `--force` only when you are sure the backend is stopped.

**Disaster recovery (new server):**

1. Install the same or a newer deployment folder (section 3).
2. Put the archive into `./backups`.
3. Run `docker compose run --rm --no-deps backup restore <archive> --force`, then `docker compose up -d`.

Sign in with the passwords that were valid when the backup was made.

**Old data:** when the restored platform is confirmed good, remove the kept folder:
`docker compose run --rm --no-deps backup sh -c 'rm -rf /data/workspace.before-restore-<time>'`.

## 10. Day-to-day operation

| Task | Command |
|---|---|
| state and health | `docker compose ps` |
| logs | `docker compose logs -f backend` (also `frontend`, `backup`); the server's file log: `docker compose exec backend ls /var/log/agastya` |
| stop / start everything | `docker compose stop` / `docker compose start` (`down` also removes the containers; data stays) |
| restart one service | `docker compose restart backend` |
| apply a change to `.env`, after an upgrade or a repair | `docker compose up -d`, always without service names (see below) |
| version | `curl -s http://127.0.0.1/api/version` |
| readiness | `curl -s http://127.0.0.1/api/ready` |

**Automatic recovery.**

* Every service has `restart: unless-stopped`: a crashed container is started again, and everything starts with the Docker daemon at boot
  (enable it with `systemctl enable docker`).
* While the backend restarts, nginx shows a "starting" page that reloads itself.
* Open editors reconnect by themselves and keep the changes typed in the meantime (live co-editing).
* If the `network` holder itself restarts, nginx and the server notice within 5 seconds that their network went away, stop, and are
  restarted into the new one by Docker. The site is back after about 6 seconds.

**Always `docker compose up -d` without service names.** nginx and the server join the `network` service's network. When Compose
*recreates* `network`, the joined containers must be recreated with it. A full `docker compose up -d` does that. A partial one, such
as `docker compose up -d --force-recreate frontend`, also recreates `network` but leaves the backend pointing at the old one, and it stays
down. Repair: `docker compose up -d`.

**Limits and logs.**

* Each container has CPU and memory limits (section 4).
* Docker keeps at most `LOG_MAX_FILES` x `LOG_MAX_SIZE` of logs per container.

## 11. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `docker compose up` says `pull access denied` / `No such image` | images not loaded: `./load-images.sh`; `AGASTYA_IMAGE_TAG` must match the loaded version |
| browser shows "Agastya Platform is starting" for minutes | `docker compose logs backend`: a configuration error names the variable; a database error says what to do |
| `421 Misdirected Request` / "This address does not belong to this server" | the address typed is not in `AGASTYA_SERVER_NAMES`; add it and `docker compose up -d` |
| `403 Cross-origin request refused` | the page was opened through another name or port than the one the browser now sends; use one address |
| port 80 in use | set `HTTP_PORT=8080` (users open `http://<server-ip>:8080/`) |
| a PDF build fails or runs out of memory | `docker compose logs backend`; raise `BACKEND_MEMORY`, or lower `AGASTYA_JOB_WORKERS` / `AGASTYA_FOP_HEAP_MB` |
| `backup` is unhealthy | `docker compose logs backup` says which backup or restore test failed; `docker compose run --rm --no-deps backup check` |
| upload refused as too large | `AGASTYA_MAX_UPLOAD_BYTES` (and nginx's limit of 2100 MB in `nginx/agastya.conf` of the image) |
| backend does not start: "data folder already in use" | another server holds the volume: only one backend may use `agastya-data` |
| `backend` (or `frontend`) is `Exited` and `docker inspect` says "joining network namespace of container: No such container" | a partial `up` recreated the `network` service: run `docker compose up -d` (section 10) |
| editors open but do not show each other's typing ("Unsaved changes") | the WebSocket `/ws` is refused: `docker compose logs frontend` shows `GET /ws ... 403` when the address typed differs from the one in the browser's tab, or `502` when the backend is down |
| disk full | `docker system df`; old backups in *Platform backup*; `docker image prune` after an upgrade |

Every error page and log line that ends in a reference (`id`) can be found in `docker compose logs backend`. The audit trail
(*Administration > Audit*) records every change with the user, time and address.

## 12. How this deployment was tested

Acceptance run of 2026-12-16 on commit `173bc3a`: Docker Engine 29.9, Compose 5.6, Linux 7.2, 8 cores. The bundle was installed the way
this guide says (checksum, unpack, local images removed, `./load-images.sh`, `docker compose up -d`) and used from Chromium at the
server's LAN address. Full record: `docs/audit/IMPLEMENTATION-LOG.md`, section "Docker deployment".

| Test | Result |
|---|---|
| start-up and health | all four services up, backend and frontend healthy, about 6 s after `docker compose up -d` |
| browser access by the server's IP | sign-in page, API, hashed assets from nginx (one-year cache), index.html with the server's CSP |
| one container fails | each main process killed (backend, nginx, backup service, network holder): each comes back by itself, the site answers again after 2 s (6 s for the holder) |
| data persistence across `down` / `up` | users, project, 361 modules, a module's hash and an edit made just before `down` all unchanged; audit trail continuous |
| two-user live co-editing | two users type in the same paragraph of a CIWS module at once: both see both without a refresh, the other's caret is shown |
| reconnect | backend stopped for 16 s while both keep typing, then started: both editors reconnect by themselves and converge, and the file holds every change |
| CIWS-TEST import and editing | imported by a project manager in 6 s (3,289 files); 361 modules, 2,802 pictures; edit saved, stale save refused (409) |
| PDF publishing | the whole CIWS book in 73 s (1,694 pages); same pages and text as a PDF built natively on Linux from the same data, apart from the "Printed" time |
| HTML publishing | 346 pages in 3 s, no missing file |
| PDF regression baselines | 10 of 10 pass inside the image's own toolchain; 2 skipped (customer package JSS-0251 not on the test machine) |
| backup and restore | backup made, restore-tested and copied to `./backups`; restore refused while the server runs; after restore the later edit is gone and the earlier data is kept |
| unattended first administrator | created from the secret with a forced password change; the password is not in the server's environment |
| PR gate (`npm run gate`) | 151 of 154 steps green; the 3 failures are known Linux-only failures recorded before this work |
| Windows packaging | unchanged and not affected (it copies only its own folders); release tests 7 of 7; a full installer build needs Windows and was not run |

## 13. Building the images and the bundle (build machine, with internet)

```
deploy/docker/build-bundle.sh --project /path/to/ciws-test.zip            # images + release/docker/agastya-platform-<v>-docker[.tar.gz]
deploy/docker/build-bundle.sh --images-only                                # images only
deploy/docker/build-bundle.sh --no-arial ...                               # without the proprietary Arial fonts
```

* **Sources.** The images are built from the working tree, so commit first. `VERSION.txt` and `/api/version` show the commit, and whether
  the tree had uncommitted changes.
* **Base images.** `node:24-trixie-slim` gives Node 24 and Debian 13, with OpenJDK 21 and xsltproc from Debian. The frontend uses
  `nginx:1.28-alpine`.
* **What goes in.** `.dockerignore` keeps out `workspace/`, `SAMPLE PROJECTS/`, releases, tests, secrets and the Windows-only JRE and
  xsltproc.
* **Arial.** As in the Windows package, the proprietary Arial files are included when present. Whoever distributes the images must hold
  a licence to redistribute them; otherwise use `--no-arial`, and documents are set in metric-compatible Liberation Sans.
* **Tests.** `agastya/backend-test:<v>` is the runtime image plus the backend tests. It runs the PDF regression in the image's own
  toolchain:

  ```
  docker run --rm agastya/backend-test:<v>
  ```
