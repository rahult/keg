# keg.yaml, every word

The file at the top of a project that says how Keg builds, runs and
releases it. `keg init` writes one. `keg up --plan` reads it and changes
nothing. The smallest one:

```yaml
service: web
image: nginx:1.27
```

A usual one:

```yaml
service: shop
build: .
run:
  port: 8080
  health: /healthz
  env: { LOG_LEVEL: info }
  memory: 512m
release:
  migrate: [node, migrate.js]
needs:
  db: true
  secrets: [STRIPE_KEY]
checks:
  - { name: test, run: "npm ci && npm test" }
copies: daily
```

## The words

*Since*: the first Keg that has the word; *earlier* is 0.15.41 or before.
Switch: an experimental feature, off until a person turns it on (`keg settings
experimental`).

| Word | Form | Left out | Since |
|---|---|---|---|
| `service` | Its name: lowercase letters, digits, `-`; a letter first; at most 40 | It must be there | earlier |
| `build` | A folder with a `Dockerfile` (`.`), or the long form below. Not beside `image` | `image` must be there | earlier |
| `build.context` | The folder | It must be there | earlier |
| `build.dockerfile` | The file's name in it | `Dockerfile` | earlier |
| `build.args` | `{ NAME: "value" }`, for `ARG`. Not for secrets | None | earlier |
| `build.secrets` | `{ ID: ENTRY }`: entries of the vault for `RUN --mount=type=secret,id=ID`. A person grants each | None | earlier |
| `image` | An image to run as it is. Not beside `build` | `build` must be there | earlier |
| `run.command` | A list: replaces the image's `CMD`, behind its `ENTRYPOINT` | The image's own | earlier |
| `run.env` | `{ NAME: "value" }`, the same everywhere. Not for secrets, nor for a name Keg gives (below) | None | earlier |
| `run.port` | The port it listens on, on every address (`0.0.0.0`) | No address, and no proxy | earlier |
| `run.public` | `true`: anyone may open it over HTTPS, where the node gives public names. `false`: private | Private for a new service (public on Keg Cloud from 0.15.28 to 0.15.41) | earlier |
| `run.reach` | Up to 16 private `ADDRESS:PORT` it may reach. Counts while the switch `release-walls` is on | No private address, with that switch on | 0.15.42 |
| `run.replace` | `beside`, or `stop-first`: the old release has stopped before the new one starts | `beside` | 0.15.43 |
| `run.health` | A path on `run.port` that answers 2xx or 3xx, or one of the two forms below. It has 30 seconds | The port takes a connection; with no port, it stays up | earlier |
| `run.health.exec` | A command, as a list, run in the container: ready when it ends with 0 | | earlier |
| `run.health.grpc` | gRPC's health check on `run.port`: a service's full name, or `""` for the server | | earlier |
| `run.protocol` | What the port speaks: `http`, or `h2c` (HTTP/2 without TLS, for gRPC) | `http` | earlier |
| `run.user` | The user it runs as, a name or a number | The image's own | earlier |
| `run.memory` | The most memory: `512m`, `2g` or bytes | No limit of its own | earlier |
| `run.cpus` | The most processor: `0.5`, `2`; at least 0.01 | No limit of its own | earlier |
| `run.driver` | Only `linux` | `linux` | earlier |
| `run.isolation` | Only `shared` | `shared` | earlier |
| `release.migrate` | A command, as a list, run once to its end before a new release starts, behind the image's `ENTRYPOINT` | None | earlier |
| `release.migrate_timeout` | Seconds it may take, 1 to 3600 | 900 | earlier |
| `needs.secrets` | Names of settings that differ by environment. A person sets each: `keg vault secret set NAME --service SERVICE --env ENV` | None | earlier |
| `needs.db` | `true`: a database of its own in the node's Postgres. Or the long form below | None | earlier |
| `needs.db.service` | Only `postgres` | It must be there | earlier |
| `needs.db.requires` | A version, such as `">=16"` | Any | earlier |
| `needs.sqlite` | `true`: a folder of its own at `/data` that outlives releases. Switch `parts` | None | earlier |
| `needs.nats` | `true`: NATS with JetStream beside it. Switch `parts` | None | earlier |
| `needs.s3` | `true`: an S3-compatible store beside it. Switch `parts` | None | earlier |
| `needs.cache` | `true`: a Redis-compatible cache beside it. Switch `parts` | None | earlier |
| `needs.telemetry` | `otlp`: somewhere to send traces, logs and metrics. Switch `parts` | None | earlier |
| `needs.logs` | `true` or `false`: changes nothing, as Keg keeps every service's output | `false` | earlier |
| `needs.evals` | `true`: a release from a workspace needs a passed run of `evals`. Switch `evals` | `false` | earlier |
| `copies` | `daily`, `1h` to `24h`, or `off`: a sealed copy of the whole server at least so often. None is made for `local`. A person says where: `keg system copies setup FOLDER` | Stays as it was | 0.15.42 |
| `schedule.NAME.run` | A command, as a list, run on time in a container of the release. At most 16 names; not for an `app`. Switch `schedules` | It must be there | 0.15.42 |
| `schedule.NAME.every` | `1m` to `24h`. This or `at` | | 0.15.42 |
| `schedule.NAME.at` | A time each day, in UTC: `"03:30"`. This or `every` | | 0.15.42 |
| `schedule.NAME.timeout` | Seconds a run may take, 1 to 3600 | 600 | 0.15.42 |
| `beside.NAME.run` | A command, as a list, of the same image that runs as long as the service: a worker. At most 8 names; not for an `app`. Switch `workers` | It must be there | 0.15.45 |
| `beside.NAME.env` | Its own variables, beside the service's | None | 0.15.45 |
| `beside.NAME.memory` | Its own limit | As much as the service | 0.15.45 |
| `people.who` | Who may open it: `me`, `invited` or `public`. Switch `people`; while that is off, nobody gets in from outside | `me` | 0.15.42 |
| `people.roles` | A list of roles, from the one that may most | Only `owner` | 0.15.42 |
| `people.may` | A list: paths that need a role, or no sign-in | Every path needs a sign-in | 0.15.42 |
| `people.may.path` | `/admin`, or `/admin/*` for all under it | It must be there | 0.15.42 |
| `people.may.role` | The least role that opens it. This or `who` | | 0.15.42 |
| `people.may.who` | `public`: no sign-in. This or `role` | | 0.15.42 |
| `people.tries` | A list: paths tried before a release takes over | None | 0.15.42 |
| `people.tries.path` | One path | It must be there | 0.15.42 |
| `people.tries.opens` | Who must be shown it: `owner`, `member`, `other`, `stranger` | One of the two must be there | 0.15.42 |
| `people.tries.shuts` | Who must be refused it | One of the two must be there | 0.15.42 |
| `pictures` | Up to 4 paths a decision shows beside the home page. Switch `pictures` | The home page alone | 0.15.42 |
| `checks` | A list of commands that say whether work on the project is good. `keg up` does not run them | None | earlier |
| `checks.name` | Its name | It must be there | earlier |
| `checks.run` | A shell command, run at the top of the project | It must be there | earlier |
| `checks.timeout` | Seconds, at most 3600 | 600 | earlier |
| `checks.db` | `true`: an empty database, as `DATABASE_URL` | `false` | earlier |
| `checks.services` | Up to 4 services the app's events are bound to, each a new one. Only with `db: true` | None | earlier |
| `checks.model` | `fake` (answers from a script) or `real` | No model | earlier |
| `checks.pass` | The share of its cases that must pass, 0 to 1 | How the command ends decides | earlier |
| `checks.needs` | `true`: what `needs` gives the service, made empty for this run | `false` | earlier |
| `evals.run` | A shell command: the project's own evaluation suite. Switch `evals` | It must be there | earlier |
| `evals.pass` | The share of cases that must pass, 0 to 1 | 1 | earlier |
| `evals.timeout` | Seconds, 1 to 1800 | 600 | earlier |
| `evals.needs` | As `checks.needs` | `false` | 0.15.43 |
| `work.image` | The image a piece of work runs in, by digest: `golang@sha256:...` | Keg's own | earlier |
| `app` | The name of an app on Keg's capabilities, at most 30 long (`keg agents skill show apps`) | A plain service | earlier |
| `uses` | An app's capabilities: `data`, `identity`, `events`, `jobs`, `realtime`, `model`, `agents` | None | earlier |

`migrations` is not written: Keg fills it in from an app's folder of that name.

A word Keg does not know is refused. Under `checks` it is passed over, and
said. Under the long forms of `build`, `needs.db` and `run.health` it is
passed over too: spell those with care.

## What the service is given

- Always `KEG_ENV`, `KEG_SERVICE` and `KEG_RELEASE`; `PORT` with `run.port`.
- `needs.db`, or an app's `data`: `DATABASE_URL`.
- `needs.sqlite`: `SQLITE_PATH`, `DATA_DIR`.
- `needs.nats`: `NATS_URL`. `needs.cache`: `REDIS_URL`.
- `needs.s3`: `S3_ENDPOINT`, `S3_BUCKET`, `AWS_ENDPOINT_URL`,
  `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`.
- `needs.telemetry`: `OTEL_EXPORTER_OTLP_ENDPOINT`,
  `OTEL_EXPORTER_OTLP_PROTOCOL`, `OTEL_EXPORTER_OTLP_HEADERS`.

Where Keg gives one of these, and for all names that begin with `KEG_`, a
release that sets it itself is refused. With `parts` on, `needs.db` also
gives `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` and `PGDATABASE`, unless
the service sets one of them.

## What there is no word for

- A folder of the server's, or a secret's value: nothing in the file is of
  one environment. Files last in `needs.sqlite`'s folder, `/data`.
- A database or cache from an image of your own.
- Where copies go, and which address is public: a person says both.

What an agent's release waits for, and what is a person's to do:
`keg agents skill show release`.
