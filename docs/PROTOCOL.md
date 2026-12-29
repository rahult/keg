# Keg's events: one protocol, two stores

Keg keeps events in two places: in each app's own database (the app layer,
`keg.*` in Postgres, `crates/kegd/src/capabilities/003_events_jobs.sql`)
and on the node (`keg.db`, for Keg's own services and the workflow).

The two share a shape, not every word. What is the same in both:

- An event is written in the transaction of the change it tells of, and
  the deliveries it calls for are made in that same transaction.
- A delivery is `waiting`, `running`, `done` or `failed`, and has
  `attempts`, `max_attempts` (5), `run_at`, `held_until`, `last_error`,
  and a token of which only a hash is kept.
- It is retried by the same numbers: a failure puts it back to `waiting`
  with `run_at = now + attempts² × 10 s`, and the 5th failure leaves it
  `failed`. An error is kept to 2000 characters. A hold is 5 to 3600 s.
- Delivery is at least once. A handler must be safe to run twice.

Everything else differs, and is listed below: in the table, and under
"How an app's events differ from the node's".

## On the node

**Event.** `id` (uuid), `type` (dotted, lower case, thing then what
happened: `work.created`, `gate.answered`), `subject` (what it is about,
`kind/name`: `work/7`, `changeset/local/15`), `at` (seconds since 1970),
`actor` (a role and a name), and `payload`: small JSON. The node's own
events carry ids and states only, never a brief, a title, a secret, a
diff, a note or the body of evidence; an event a service writes carries
what it wrote, and an app's event relayed for a binding carries the
app's content (both below). Events have an order, and the place in it is the **cursor**,
which a reader keeps and treats as an opaque string.

**Subscription.** A name, an owner (the service), and the event types it
takes. It is made from what a person allowed of the service's manifest:
each `listens` pattern allowed, and the app events of each binding to an
app's events allowed (below). Nothing else makes or changes one.

**Delivery.**

- **Claim** gives the caller up to 10 of its oldest due deliveries (1 by
  default), marks them `running` and holds them for a lease of 60 s, each
  with a token. A claim waits up to 20 s for one.
- **Extend** lengthens the lease, from now, by 5 to 3600 s. A holder of
  long work extends it while it works.
- **Finish**, with the token, marks one `done`, with a result: a JSON
  object of at most 4096 bytes.
- **Fail**, with the token, or a lease that runs out, puts it back to
  `waiting` with `run_at = now + attempts² × 10 s`. At `max_attempts` it
  is `failed`.
- A **failed** delivery is the dead letter. It stays, it is shown, and a
  person can put it back to `waiting`.
- Each delivery is in an order, and in a subscription one of an order is
  claimed only once every earlier one of it is `done` or `failed`: none
  earlier is `running` or `waiting`, backing off after a failure among
  them. A node's event or a service's is in the order of its subject, so
  what happens to one thing is handled in order, and other subjects are
  not held up by it. An app's event relayed for a binding (its subject
  `app/<app>/<id>`, one each) is in the order of its app and environment,
  `app/<app>/<env>`: a service is told of one app's events in each
  environment in the order the relay read them, which is the order their
  transactions committed, and one that fails holds the app's next back
  until it is done or failed for good (after its 5th try, or when a
  person's retry of it ends); then the next goes. The app's other
  environments, other apps and the node's own events are not held up by
  it. Redelivery still repeats an event: after a hold runs out or a run
  ends, an event may come again although its service did the work, so a
  service is still safe to be told of each twice, keyed by its `id`.
- What a service may rely on is this order within one order key, and no
  more: nothing about the order of two keys, and nothing about a dead
  letter. A failed delivery a person tries again is `waiting` again after
  the events that went on past it, so it arrives after them, out of its
  first place.
- When a person ended a service's run (stopped, removed or installed it
  again), or the node started again, each delivery it held is `waiting`
  again at once, its try not counted, and a claim that was waiting as it
  stopped is given nothing. When its run ended by itself (it exited or
  crashed) while it held one, that was a try: it counts, with the usual
  wait after it. So an event a service dies on every time is `failed`
  after its 5th try, as one it fails is, and its order goes on: a poison
  event ends as a dead letter, never by holding the app's events back for
  ever. A person can end one sooner: `keg system events skip <delivery>` (or
  "Skip" on the console's page What happened) fails a delivery that waits, at
  once; it is a dead letter like any, which `keg system events retry` tries
  again. Installed again from another folder, what it held and what
  waited for it are withdrawn instead, as before.
- How far behind a subscriber may fall on one writer's events (10,000 not
  done) is counted, for an app's relayed events, for each app and
  environment: an app's `local` far behind keeps none of its `prod`.

**Reading without subscribing.** A person may ask for the events after a
cursor, and wait for more: at most 20 s, and at most 64 requests wait at
once. If the cursor is older than what is kept, or newer than anything
ever written, the answer is the error `cursor_expired`, and the reader
reads the state afresh. The log never skips silently.

**Keeping.** The node keeps events seven days, or the newest 100,000,
whichever is fewer, and never removes one while a delivery that is not
`done` points at it. `done` deliveries are removed with their events.
The node's own events and the events services write are counted apart:
the newest 100,000 of each are kept, so a service writing many never
pushes the node's own out. A `failed` delivery of an event a service
wrote does not keep that event: once the event is past what is kept, it
goes, and its failed deliveries with it. A `failed` delivery of one of
the node's own events keeps it until a person tries it again. The node
removes at most 5,000 events at a time, oldest first, and goes on a
second later until what is past keeping is gone.

**Falling behind.** A subscription with 10,000 deliveries waiting or
running of what one service wrote is behind on that service. While it
is, new events that service writes are not delivered to it: they are
written, and others are told of them, but it misses them. It is still
given what the node writes, and what every other service writes; a
`failed` delivery is a dead letter, and does not count. Beside that, a
subscription with 100,000 deliveries waiting or running in all, of
anyone's events, the node's own among them, is given nothing more until
it has fewer: that is the store's guard against a service that never
claims. Both are counted as missed, and shown the same way. It is never given what it missed later. How many it
missed is shown with it (`missed` in `GET /v1/subscriptions`, `keg
system events`, the console's page What happened) until a person installs the
service again; a person fixes the service or removes it.

**Writing.** A service from outside writes at most 20 events a second
and sets at most 20 timers a second, after as many as 100 of each at
once. It writes no evidence and runs no checks in this version: a
manifest from outside that names `writes` or asks `check:run` is refused,
since only Keg's own checks are told of checks. A service from outside
allowed `work:read` reads every piece of work on the node: its files, its
brief, its changes and notes, and the names of every environment's
secrets, never their values; the install question says so. Past that it is refused with HTTP 429,
`rate_limited`. The answer says how many seconds to wait, in a
`Retry-After` header and as `retry_after` in the error; every 429 the
node gives says it. A request refused for what it asks, such as a
subject not its own or a timer too far ahead, spends nothing of the
allowance. Keg's own services (checks, console, realtime) are not held
to it: whether a caller is one of them is read from the service the node
stored, not from the name it gives. Keg's checks write a record for each
check; answered 429 all the same, they wait as told and try again, for
at most a minute in all, while the hold is kept.

**An app's events.** A service bound to `app-events:<app>:<pattern>` is
told of that app's events whose own type the pattern matches, from every
organization of the app and every environment it is deployed in with events
or jobs. The node reads the app's `keg.events` as `<db>_keg`, on a connection
that only reads, and writes each app event into its log once, however often
it reads it: as `app.<app>.<type>`, about `app/<app>/<id>`, by the actor
`{"role": "app", "name": "app.<app>"}`, never by the node. Its payload is the
app's content: `{"app", "env", "type", "id", "at", "organization",
"audience", "about", "payload"}`, `at` in seconds, `payload` whatever JSON
the app wrote (an object, a list, a string or a number, as it is). Every
field but `payload` is the node's, read from the event's row:
`organization` is the row's `organization_id`, which the app's capability
layer sets from the acting user's (or job's) organization in `keg.emit`,
never anything the app wrote in its payload. `audience` is who the event
is for as the row keeps it: `null` for the whole organization, else
`{"roles": [...]}`, `{"users": [...]}`, or both in one, `{"roles": [...],
"users": [...]}`, for whoever is in either; one longer than 8 KiB is
`{"cut": true}`, which is for no one in particular, never for everyone.
`about` is what the event is about (`ticket/42`), or `null`. A service that
shows events to people treats any audience it does not understand as not
theirs. A service that keeps each organization's events apart
relies on it. More fields of the row may be added beside these; a service
ignores any it does not know. An app payload over 16 KiB
as text is not fetched from the app's database at all: it is told of with
`"payload": null`, `"cut": true` and `"size"`, its size in bytes; so is one
nested deeper than the node reads (128 levels).

The node reads an app's events in the order their transactions were given
ids, not by time: `005_relay.sql` gives each `keg.events` row the id of the
transaction that wrote it (`xid`, an `xid8`, 64 bits, which never wraps;
rows from before that file have 0, and come first). Each read takes only
rows of transactions below the app's database's horizon: the oldest
transaction id held by a backend connected to that database, or by a
transaction prepared in it, and never past the next id to be given as it
is read (a transaction with no id yet is given one at least that). The
server's own superuser makes `keg_horizon.oldest()` in each app's
database for this, with a search path of its own; only Keg's role of the
app may call it. Every transaction below the horizon has ended, and the
rows are read in a snapshot taken after it, so nothing can appear behind
the node's place later, whenever it commits and however long the node was
stopped. The consequences:

- An event is late, never lost. One whose transaction is open is told of
  once it commits, and everything after it in that app's database waits
  behind it.
- What holds an app's events back is a transaction in that app's own
  database, and nothing else: another app's, on the same Postgres, holds
  back only its own. When one has held an app's events for 10 minutes with
  newer ones waiting, its bindings say "waiting on a long transaction in
  <database>, the database of <app> in <env>", in `keg system ls` and the
  console.
- A transaction an app leaves open and idle is ended by Postgres after 10
  minutes (`idle_in_transaction_session_timeout` on the roles the app
  connects as), so it cannot hold its own app's events for ever. One that
  is busy all that time, as a long `keg.run` job is, holds them while it
  runs.
- A database made again, or put back from a copy so that its transaction
  ids went back, is noticed (`keg.instance`, written once by
  `005_relay.sql`, says another, or the next transaction id is not past the
  node's place). The node says so in its log and reads again from the
  start of what is there, as far back as an hour; what it wrote in that
  hour is remembered by id, and is not written twice.

**An app's pages.** A service asks for such a binding at
`GET /v1/bind/<name>` and is answered `{"kind": "app-events", "app",
"types", "origins"}`, and `"token"` where its manifest asks for one
(`token = true` on the bind; false unless said). `token` is 256 bits the
node made at random for that service and that app (64 hex digits), the
same each time it is asked; the node gives it to the app's own services in
each environment the app is deployed in, as the environment value
`KEG_SERVICE_<NAME>_TOKEN` (`<NAME>` the service's name in capitals, `-`
written `_`), with `KEG_APP`, the app's name, and, for a service with a
page, the address a person's browser opens it on, `KEG_SERVICE_<NAME>_URL`
(`http://127.0.0.1:<port>`, on the port that leads to this node from the
computer a person uses; not given at all where none does), set when the app is next deployed: the node
starts no app's containers again by itself. Until then the service's row
in `keg system ls` and the console says so ("supportdesk in local is given
its token for query when it is next deployed: keg up"), as do the answers
to installing it and removing it (`DELETE /v1/system/services/<name>`
answers `{"waiting": [...]}`, and an app keeps a removed service's token,
which reads nothing, until it is next deployed). It is made
anew when the service is removed or replaced from another folder, and it
is never in an event, a log, `keg system ls` or anything an agent reads
(but code an agent deploys as the app runs with it, as it runs with the
app's database). A service with no token asked for gives the app nothing:
NATS's readers, say, read with a password a person sets, which is for a
person who may see every organization, never for the app's users.

The app's token reads every organization's content the service holds of
the app, so it never goes to a browser. It is for the app's server; a
service takes it only from a request no browser made (no `Origin`, and no
`Sec-Fetch-Site` but `none`). For a page, the app's server makes a token
for one organization, the signed-in user's, for at most 15 minutes:

    v1.<payload>.<mac>
    payload = base64url(JSON {"app": "<app>", "org": "<organization id>", "exp": <seconds since 1970>})
    mac     = base64url(HMAC-SHA256(key = the app's token as text, message = the payload's base64url text))

base64url without padding. In JavaScript, `serviceToken(name, { org, ttl })`
of `@keg/app/service` makes one (`ttl` in seconds, 300 unless said, at most
900). A service checks the mac in a time that does not depend on how much
of it is right, that `exp` is not past (30 seconds are allowed for the
clocks) nor more than 15 minutes and 30 seconds ahead, and that `app` is
one it is bound to with a token, and answers that organization's content
alone. A token of an app it is not bound to is refused in the same words
as one whose mac is wrong, so that a refusal says nothing of which apps
are bound, and the mac is taken in its one base64url spelling alone. Such
a token is a bearer token: whoever holds it, from wherever, reads that
organization's content with it until it expires, up to its 15 minutes. It
is not bound to a page's origin or to a connection, so an app hands it
only to its own signed-in user's page, and keeps its `ttl` short. A page
whose origin the node vouched for (below) is answered only with such a
token of that app. Not built in this version: an app's
containers cannot reach a service's page, so the app's server cannot ask
the service itself; a path limited to the bound app's own containers is
for later.
`origins` are the exact origins, scheme, name and
port, of the pages the node serves for that app: for each environment
the app is deployed in, the name of the service it is made of there that
has a port (`<service>.<env>.keg.localhost`, and in `local`
`<service>.keg.localhost` too), on the ports that lead to the node's names from the computer a person
uses (below, "Where a node is reached"; on a node reached directly,
`http` on `--names` and `https` on `--names-tls`, with no port when that
is 80 or 443). It is empty when the node serves no names, or does not yet
know where it is reached. A service that
answers a browser trusts a page as the app's only by these, never by a
name that looks like the app's: anything on this computer may listen on
another port, and a browser sends every `*.localhost` name here. So that
nothing else is served by those names, a name in `local` that is an
app's service is that service's, and never a person's container of the
same name: while the service has no port there, between one release and
the next, the name leads nowhere, and a container of that name is not
listed as leading anywhere by it. A name that is no app's goes to a
container of that name first, as it always has. The origins change as the app is deployed and
removed, so a service asks again from time to time (the query service
every minute, and at once, at most once in five seconds, when a page's
origin or a token is not one it was told of). A program that is not a browser can send any `Origin` it
likes: an origin tells a browser's page apart, not a program, so it is
never a credential. Anything that carries an app's content asks for a
credential, of a browser's page and a program alike: a token for one
organization from a page, with the origin besides.

`005_relay.sql` reaches an app bound before it at its next deploy, or as
the node begins to follow the app (when the node starts, or the app is
first bound). The node refuses to read from a Postgres older than 13, and
says so in its log. Where the app uses realtime, Postgres tells the node of
each commit, and that is only a reason to read; it asks every minute
besides. It reads at most 500 rows at a time, and writes at most 1200 of an
app's events a minute into its log for each environment; the rest wait,
in order: by transaction, and a transaction's events in the order they were
emitted (`011_events_order.sql`; before it, in the order of their random
ids). What an app wrote before a service was first bound to it is not
told of, and a binding added later hears only what began after it was
allowed or committed after the node first read for it, unless it asks for
the past: `from_start = true` on the bind, which the person installing it
is asked about ("It is sent every event of <app> that is still kept, from
the first, not only those after it is allowed."; its id ends
`+from-start`). Such a binding, allowed, is also sent each event of its
types still in the app's `keg.events` that it was not told of as it came,
from the first, in order, to it alone (each delivery as the live one is,
in the app's queue beside what comes now, each with its own `at`). That
past is read for each environment as far as what had committed when the
node first read for the binding, a batch of 500 at a time, only while
fewer than 500 of the app's events wait for the service (far below the
10,000 at which it would miss what comes) and within the 1200 a minute;
`keg system ls` and the console under Services, Add-ons say how far it got ("sending
the past events of desk in local from the first, as query takes them: 340
so far", then "sent every past event of desk in local from the first:
1234"). Installed again, or the app's database made again, it is sent the
past afresh. An app's events are
kept, held back and counted as what a service writes is, each app as one
writer, so they never push the node's own out. Nothing but such a binding
brings an app's events to a service, and a service cannot listen to an
`app.` type itself.

**A service in a check.** A check that names services (`services:
[query]` with `db: true`) is given an instance of each, made for it and
removed when it ends, at most two checks' at once (a third waits, in
order, for ten minutes, and is then given back to be run again). Its
socket is a door of its own: its claims are answered from the check's own
Postgres, read as above (as `<db>_keg`, read only, below the horizon, in
the order of the transactions), each as a delivery of
`app.<app>.<type>` about `app/<app>/<id>`, with `env` `check`, one at a
time; a hold, an extend, a finish and a fail work as they do on the node,
and one tried five times is let go. Nothing of it is written into the
node's log, and nothing of the node's reaches it. Its bindings are what
the check gives it: a volume of its own, empty; a value made for each
secret; for the app's events, a token made for this instance and no
`origins`. It cannot write events or set timers. The check's command is
given `KEG_SERVICE_<NAME>_TOKEN` and `KEG_SERVICE_<NAME>_URL`
(`http://<its walled address>:<port>`) and `KEG_APP`; the instance has
`KEG_ADDRESS`, that address. The instance is walled as a check's Postgres
is: no port on the node and no internet; the node and what shares its
network (work machines among them) reach its ports, and the token, 256
random bits given to that check alone, is what keeps another work out.
One whose image is not here, or that the node cannot run, is the verdict
`error`; one that stops or is not ready in 60 seconds fails the check.
What a node that stopped left is removed as it starts.

**Withdrawing.** The node can withdraw the deliveries for a subject: they
are marked `done` with `last_error` "withdrawn", their tokens stop
working, and no `delivery.done` is written. It does so when a piece of
work is stopped, sent back, retried or rejected, and for a subscription's
deliveries when its service is removed. There is no call for it.

## A service's own events

A service allowed `emits:<type>` writes events of `<service>.<type>`, and
no other type: `POST /v1/events` `{"type": "<type>", "subject":
"<service>/...", "payload": {}}`, the type sent bare, which needs the grant
`events:emit:<service>.<type>` that allowing it gives. The subject is one of
its own, beginning `<service>/`, 1 to 200 of `A-Z a-z 0-9 . _ : / -`; the
payload a JSON object of at most 16384 bytes (left out, `{}`); the type
lowercase words joined by dots, at most four. It is written by the actor
`{"role": "service", "name": "<service>"}`, never by the node, and the
answer is the event as written. A name the node writes events under
(`work`, `gate`, `service` and the like) is no service's.

Such an event is delivered to every subscription that takes it, but never
to the service that wrote it: no service listens to its own namespace. Its
payload is what the service wrote; the node does not read it, and it is
for the services that listen to it, and the person who allowed them, to
trust it as far as they do. It counts with that service's own events as
the log is kept and as how far behind on it each subscriber is.

## Timers

A timer is an event written when its time comes, once. A service allowed
`asks:timers:set`, and `emits:<type>`, sets one for that type:
`PUT /v1/timers` `{"type": "<type>", "subject": "<service>/...", "at":
<seconds since 1970>}`, the type sent bare. Setting the same type and
subject again moves it. `at` is at most 366 days ahead; left out, or past,
it fires at once. A service has at most 1000 set; `GET /v1/timers` lists
its own, and `DELETE /v1/timers?subject=S&type=T` unsets one, answering
`{"removed": true}` or `false`. A person's `GET /v1/timers` lists every
timer on the node (`keg system events timers`, the console's page What happened).

When it fires, the event is written as the service's own (above), with
the payload `{}`, and the timer goes, in one transaction: a node that was
down fires what fell due as it starts. It fires only if the service may
still write that type then; one removed takes its timers with it.

The node sets one timer itself: `gate.waiting`, a day (86400 s) after
`gate.asked`, for a question nobody has answered. It is told of once, and
unset when the question is answered or withdrawn.

## Bindings

A binding is something a person allowed a service to be handed, by a
name of its manifest's own (`binds = [{ name = "data", to = "volume" }]`).
Its kinds:

- `volume`: a volume of its own, mounted at `/data`, of at most 1 GiB
  and 131,072 files. A service has one at most. It is kept when the
  service is removed, unless a person removes it with its data, and given
  back if it is installed from the same folder again.
- `secret:<NAME>`: a secret a person sets with `keg system secret
  <service> <NAME>`, of at most 64 KiB. Its value is never in the
  service's environment or on its disk, and no person reads it back.
- `app-events:<app>:<pattern>`: the events of an app whose own type the
  pattern matches, relayed into the node's log (above, "An app's events")
  as `app.<app>.<type>` and delivered through the service's subscription.
  This crosses organizations: such a binding hears every organization of
  the app, not one, with the content each event carries, and the service
  holds all of it; the install question says so, and, with `token =
  true`, that the app is given a token for the service (above, "An app's
  pages"). It can be allowed where the app is on this
  node, and is heard only where the app is deployed with events or
  jobs.
- `publish`: each port of `publish` allowed is a binding `port-<port>`.

A service lists its own with `GET /v1/bind` (`[{"name", "kind"}]`) and
asks for one with `GET /v1/bind/<name>`, answered only for its own:
`{"kind": "volume", "path": "/data"}`, `{"kind": "secret", "value"}`
(asked again each time it is needed; a secret not set is `not_found`,
saying how a person sets it), `{"kind": "publish", "port"}`, or
`{"kind": "app-events", "app", "types", "origins"}`, with `"token"` where
the manifest asks for one (above, "An app's pages").

## In an app

**Event.** A row of `keg.events`: `id` (uuid), `organization_id`, `type`
(any text that is not empty), `payload` (any JSON the app writes),
`actor_user` (the acting user's uuid, or none), and `at` (a
`timestamptz`). It has no subject, no actor role or name, and no cursor.

**Subscription.** A row of `keg.subscriptions`: `(type, job)`, written by
the app's migrations with `keg.on(type, job)`. It has no name and no
owner.

**Delivery.** A row of `keg.jobs`, made for each subscription by the
`event_jobs` trigger in the event's transaction. Its `payload` is
`{"event": id, "type": type, "payload": payload}`. A job can also be made
without an event, with `keg.enqueue`. Its `run_at` and `held_until` are
`timestamptz`.

- **Claim**: `keg.claim(names, seconds)` gives one job, the oldest that is
  ready among the names asked for, in any organization. The caller
  chooses the hold, 5 to 3600 s (60 by default), and is given a token.
- **Run and finish**: `keg.run(id, token)` checks the token and the hold,
  keeps the job's row locked and sets the job's actor for the transaction
  the handler runs in. `keg.finish(id)` takes no token, since `keg.run`
  checked it, and keeps no result.
- **Fail**: `keg.fail(id, token, why)`, after the handler's transaction
  was rolled back, in one of its own.
- **A hold that runs out**: the job is ready again at once, unless that
  was its last attempt, when the next claim marks it `failed`.

## The same act in both stores

| Act | In an app (SQL) | On the node (HTTP on the socket) |
|---|---|---|
| Write an event | `keg.emit(type, payload)`, as the acting user, any payload | the node's emit, in the transaction of its change, ids and states only; a service's own types with `POST /v1/events`, its payload what it wrote |
| When it happened | `at`, a `timestamptz` | `at`, seconds since 1970 |
| Who did it | `actor_user` (a uuid, or none) and `organization_id` | `actor`: a role and a name |
| Its place in the order | none | `cursor` |
| Listen for a type | `keg.on(type, job)`: a `(type, job)` row, no name, no owner | the service's manifest: `listens = ["app.bound"]`; a subscription with a name and an owner |
| Make a delivery with its event | the `event_jobs` trigger makes a `keg.jobs` row | a `deliveries` row, in the event's transaction |
| Claim | `keg.claim(names, seconds)`: one job, the caller chooses the hold | `POST /v1/deliveries/claim` `{"max": 1, "wait": 20000}`: 1 to 10, held 60 s |
| Extend | none | `POST /v1/deliveries/ID/extend` `{"token": "...", "seconds": 60}` |
| Finish | `keg.run(id, token)` checks the token; `keg.finish(id)` takes none and keeps no result | `POST /v1/deliveries/ID/finish` `{"token": "...", "result": {}}`, a result of at most 4096 bytes |
| Fail | `keg.fail(id, token, why)` | `POST /v1/deliveries/ID/fail` `{"token": "...", "error": "..."}` |
| A hold that runs out | ready again at once | waits attempts² × 10 s, as a failure does |
| See what failed | `keg app show`: how many failed | `keg system events failed`, `GET /v1/deliveries?state=failed`, the console's page What happened |
| Try a failed one again | none | `keg system events retry ID`, `POST /v1/deliveries/ID/retry` |
| Read the log | none | `keg system events [--follow] [--type T]`, `GET /v1/events?after=C&type=T&limit=100&wait=20000` |

`GET /v1/subscriptions` lists each of the node's subscriptions, with how
many of its deliveries are waiting, running and failed, and how many
events it missed while it was behind. In JavaScript,
`require('@keg/app/node')` gives `connectNode()` with `claim`, `extend`,
`finish`, `fail` and `watch`, shaped like the app client's `job` and
`work`, and `emit`, `setTimer`, `unsetTimer` and `binding` for a
service's own events, its timers and what it was allowed;
`require('@keg/app/service')` gives an app's servers `serviceFor(name)`,
the token and address of a service bound to the app's events, and
`serviceToken(name, { org, ttl })`, a token for one organization for its
page.

## What the node writes

| Type | Subject |
|---|---|
| `work.created`, `work.changed` | `work/<id>` |
| `work.source_asked` | `work/<id>`, with `{gate}`, when a person says yes to work that came from a source and the source did not say `continue` in the last 10 seconds: whoever speaks with it asks it now |
| `stage.started`, `stage.finished` | `work/<id>` |
| `check.requested` | `work/<id>` |
| `gate.asked`, `gate.answered` | `work/<id>` |
| `gate.withdrawn` | `work/<id>`, with `{gate}`, when a person stops, sends back, retries or rejects work that has an open question |
| `gate.waiting` | `work/<id>`, with `{gate}`, a day after `gate.asked` when the question is still open; once |
| `evidence.added` | `work/<id>` |
| `changeset.created`, `changeset.changed` | `changeset/<env>/<id>`, with `{id, env, state}`; `changed` also comes with the same state when a line was added to it (how its evaluation went, what its blueprint or a standing yes says): read it and its decision again |
| `service.installed`, `service.started`, `service.stopped`, `service.removed` | `service/<name>` |
| `service.failed` | `service/<name>`, with `{name, code}`, when a service that kept stopping by itself is left failed for a person |
| `release.crashed` | `release/<env>/<service>`, with `{env, service, release, code, out_of_memory}`, when a deployed service ended by itself, whatever is turned on (`code` is null when a new run did not start). From 0.15.46 on it is started again, after 1, 2, 4, 8 and 16 seconds; before, only while `fault-drafts` was on. None for a stop, nor for one that ended while Keg was not running, nor for the further ends of one that was given up |
| `release.given_up` | `release/<env>/<service>`, with `{env, service, release}`, when it did so six times in five minutes. It is started again after 1, 2 and then every 5 minutes, without end, until it has run for five minutes (before 0.15.46 it was left stopped) |
| `release.unwell`, `release.well` | `release/<env>/<service>`, with `{env, service, release}`: it runs, and its health check (or, with none or one that is a command, its port) has failed five looks in a row, a minute apart; and it answers again after that. Nothing restarts it. New in 0.15.46 |
| `schedule.failed` | `schedule/<env>/<service>/<name>`, with `{env, service, name, release, code}`, when a run of a schedule failed (`code` is null when it did not start, or was stopped: at its time limit, with its service, or as `schedules` was turned off); no run begins while `schedules` is off |
| `machine.accepted`, `machine.removed` | `machine/<name>` (`machine/home` for the home this machine joined), with `{machine}` and, when accepted, `{fingerprint}`; only while `machine-link` is on |
| `machine.job_ended` | `machine/<name>`, with `{machine, job, state}`, at the home, when a job it gave a machine came out: `passed`, `failed`, `refused` or `unknown` |
| `release.agent_woken` | `release/<env>/<service>`, with `{env, service, release, wake, draft, kind}`, when an agent is about to be woken for a fault; only while `agent-wake` is on |
| `release.yes_given`, `release.yes_withdrawn` | `release/<env>/<service>`, with `{env, service, yes}` and the `agent` it is for, or `why` it ended, when a person gives a standing yes and when it is withdrawn, by a person or by the node |
| `service.way` | `service/<env>/<service>`, with `{env, service, way, back}`, when a person chose how its releases get out |
| `copies.made` | the copy's name, with `{bytes}`, when a sealed copy of the node is whole in its folder |
| `copies.failed` | the copy's name, with `{code}`, when one could not be made, and once for each reason until one is; `keg system copies ls` says why |
| `copies.restored` | `node`, with `{made, keg}`, on a node built from a copy |
| `app.bound` | `app/<name>`, once the app's release is recorded as deployed |
| `container.started`, `container.stopped`, `container.removed` | `container/<id>` |
| `delivery.done`, `delivery.failed` | the delivery's subject |
| `vault.set`, `vault.granted`, `vault.revoked`, `vault.removed`, `vault.used` | `vault/<name>`, with the entry's name and the use; never a value (`docs/VAULT.md`) |

Beside the node's own, the log holds what others write, never by the node:

| Type | Subject |
|---|---|
| `app.<app>.<type>` | `app/<app>/<id>`, an app's event relayed for a binding, by the actor `{"role": "app", "name": "app.<app>"}`, with the app's payload, which is content |
| `<service>.<type>` | `<service>/...`, a service's own event, or one of its timers, by that service |

`delivery.done` and `delivery.failed` are written for a service's
deliveries. `delivery.failed` carries no error text; the error is read
from the delivery. For a service from outside, `delivery.done` carries no
result either, only ids and the state: what it returned is read from the
delivery, as its `result` in `GET /v1/deliveries`, by a person. Its `delivery.done` and `delivery.failed` count with that
service's own events, as the log is kept and as how far behind on it each
subscriber is, so a busy service never pushes out the node's events. Keg's
own services' `delivery.done` carries their result, which the workflow
reads, and counts as the node's.

## Who may do what on the node

- **A person** reads every event, lists subscriptions and deliveries, and
  retries a failed delivery.
- **A service** claims, extends, finishes and fails the deliveries of its
  own subscription, and nothing else of the log. It needs the grant
  `events:take`, which follows from what a person allowed it to listen to
  when installing it. It writes events of its own types only with
  `events:emit:<service>.<type>`, from each `emits` allowed, and sets
  timers for them only with `timers:set`, from `asks:timers:set` allowed.
  It is handed only its own bindings, those a person allowed. A service
  cannot make a subscription, change what it listens to, read the log,
  write the node's events or another service's, or be told of its own.
- **An agent** has nothing of the log.
- **Handing a piece of work files** (`POST /v1/work/<id>/attach`, its
  `attach-inspect`, `POST /v1/work-attach-inspect`, `/v1/work-allow-from`),
  what it was handed (`GET /v1/work/<id>/attached`) and the node's
  `@keg/app` (`GET /v1/app-client`) and Go client (`GET /v1/app-client/go`)
  are a person's: an agent and a service
  are refused them. A work's agent reads what it was handed, read only, at
  `/keg` in its machine. What a round may run of its project's checks
  itself (`GET` and `POST /v1/work-self-checks`) is a person's to set.
  `attach-inspect` says what would be copied, with a `digest` of it; `attach`
  takes that as `seen`, and answers `changed` (409), with nothing handed
  over, where the files are not those any more. Without `seen` it hands
  over what is there. An older node passes `seen` over.
- **Setting a secret** (`PUT /v1/vault`) says with `replace` what is to
  happen where one of its name is there: `false` answers `already_exists`
  (409) and changes nothing, `true` replaces it. Without it the value is
  replaced, as before 0.15.42, so that older clients and scripts go on
  working. An older node passes it over and replaces: a client that must
  not replace reads the names first.
- **A work's own run of a check** is asked for at the round's door, the
  socket at `/keg/model/door.sock` in the work's machine, with the round's
  token as a Bearer token: `GET /keg/checks` lists the checks the work's
  `keg.yaml` has, and `POST /keg/check`, its body the check's name as
  plain text and nothing else, runs one. The answer is plain text, with
  `Keg-Exit` the code `keg-check` ends with. The node takes its own
  snapshot of the work's tree, into a store that is removed when the run
  ends and never into the project's repository, and reads the check from
  it; the run is the
  gate's own, waits at most 30 s for a database, gives way to the gate's
  checks, and judges nothing. It reaches nothing of the node's API.
- `GET /v1/work/<id>/base-tests` (`work:read`, as its evidence): what the
  branch the work merges into was last checked with, `{base, work, tests:
  [{check, passed, failed}]}`, the checks service's last count of each
  check in the latest work merged (`done`) into the same branch of the same
  project, or null. A first round's gate is said against it.
- **What a project names for its works' machine** (`POST
  /v1/work-project-inspect` with `{"folder": "..."}`) is a person's, as
  beginning a work is: `{image, default_image}`, `image` being the
  `work.image` the folder's keg.yaml names as it is now, or null. The
  console's and the Mac app's New work ask for a machine's image only when
  it is null. With `new_project: true`, `folder` in `POST /v1/work` is one
  that is not there yet: the node makes it, in a folder that is there and for
  whoever owns that one, as a git repository with one commit, a README.md that
  holds the title and the brief. Its name is 1 to 64 letters, digits, dots, `-`
  and `_`. Anything of that name already there is refused (`already_exists`)
  and not touched. Is the work not begun after all, an empty folder goes again,
  and one with something in it stays and is named in the error. A node before
  0.15.47 does not know the word and refuses the folder it does not find. An
  image a work is begun with (`image` in `POST /v1/work`,
  `keg work new --image`) is refused (`invalid_reference`) before anything
  of the work is made when it is not an image's name.
- **Nobody** answers a gate or approves a change through the log. Those
  stay the calls they are, for a person alone. No event approves
  anything.
- A work is approved only when what was checked and built is what would be
  merged. While the branch it merges into has commits it does not, its
  gate in `GET /v1/needs` carries `behind` ("main has 1 commit this work
  does not have, so what was checked and built is not what would be
  merged. Bring it up to date first (`keg work update 1`) ...") and
  `POST /v1/gates/<id>/answer` with `approve` is refused (409) with that
  sentence; whether it is behind is read again, from the project's own
  repository, as the answer is acted on, and one that cannot be read
  refuses too. `POST /v1/work/<id>/update` (`keg work update <id>`, Bring
  up to date in the console and the Mac app; a person's alone) merges the
  base into the work's branch in Keg's machine for the work, where nothing
  of the person's is checked out (`git merge-tree`, then `commit-tree` and
  `update-ref` from the commit it was at). The work then runs again from
  its test stage: its checks run on the combined code, it is built and run
  in `local`, and a new question is asked; approving it merges that commit
  and deploys that release, so `local` and the environment approved into
  run what was merged. Where the two conflict, the merge is begun in a
  fresh copy of the work, the base's commits handed to it in a bundle, and
  the work goes back to its agent for a round with a note naming the files
  in conflict. The answer is `{item, merged}` or `{item, conflicts}`.
- A piece of work (`GET /v1/work`, `/v1/work/<id>`, and the `item` of a
  question in `GET /v1/needs`) says beside its stage and state:
  `stage_since` (when this stage began), `changed` (when its state last
  changed: of work that failed, when it failed), `release` (what it became
  where it shipped), and to a person alone `spent_micro` (what its models
  cost through Keg's gateway so far, in millionths of a dollar) and `model`
  (the last one it asked). One that is not known is left out: work from
  before the node kept `changed` has none until it moves, and a missing
  `spent_micro` is not a cost of nothing.
  Since 0.15.43 it also says `step`, its stage by the name blueprints use:
  `build`, `prove` (`stage` is `test`) or `release` (`stage` is `ship`).
  While its brief waits for a yes before the first round it is `frame`, with
  `stage` `build` and `state` `waiting`. `watch` (`{until, verdict, said}`) is
  the watch on the release it became, where its blueprint has a `run` stage;
  `verdict` is left out while it goes on, and is else `pass`, `fail` or `info`
  (it could not be judged).
  `stage` keeps its three words. `from` in `POST /v1/work/<id>/retry` takes
  either word; an older node takes only `build`, `test` and `ship`.
  Making the copy anew throws nothing away: commits made in it are taken in
  first, and while a file there is not committed, or another branch or a
  stash there holds commits the work's branch does not, the update is
  refused (409), nothing is changed, and the answer names them. What the
  project's `.gitignore` leaves out is not named and goes with the copy.
- Work that somebody else does (experimental, `work-sources`): `POST
  /v1/work` with `"by": "outside"` makes the branch and the copy and leaves
  the work `waiting` at `build`, with `by: "outside"` and `round: 1`; no
  model is asked, and no gate is open. `POST /v1/work/<id>/hand-in`, a
  person's alone, takes `{bundle, head, round, left}`: one git bundle in
  base64 (32 MiB before that at most) that holds `refs/heads/keg/work-<id>`
  and nothing else, the commit it is at, the work's `round` as it was when
  the work began to be done, and the names of files that are not in it, to
  be said and no more. Without `bundle` the work's own machine packs what
  the copy has. It answers the work, `running` at `test`; sent again, it
  counts once. 400 for a bundle that is not one, is too large, holds
  another branch or commit, or does not build on the commit the work began
  from; 409 where nothing was changed, the work does not wait for it, or
  `round` is over. Nothing of what is refused reaches the project's
  repository. An `update` while the copy holds commits that were not handed
  in is refused (409). A person's `send-back`, a `retry` from `build` and an
  `update` that has something to merge leave it `waiting` at `build` with
  `round` one higher; they never start Keg's agent and never clear a copy
  that holds something not committed.
- Work given to one identity (experimental, `work-in-workspaces`): `POST
  /v1/work` with `given_to`, the name or id of an identity at a door, a
  person's alone. It is work with `by: "outside"`, and `work-sources` need
  not be on for it. The item says `given_to` and `workspace`, the
  identity's own, made with it: `for-work-<id>`, or empty once that is
  gone. The workspace has one file of the node's to read,
  `/keg/work.bundle`, with the base and nothing of any other branch.
  There `work_next` answers the brief, a send-back's note and the round
  its answer belongs to, and `work_report` with `stage: "build"` hands in
  what is committed on `keg/work-<id>`: Keg packs that branch in the
  workspace, reads it out as one plain file and takes it as a hand-in, by
  the same rules. The identity, the workspace, its instance and the round
  are looked at again just before it is taken in. Refused (400, 403, 404
  or 409) with nothing changed: another identity or workspace, one made
  anew under the same name, a round that is over, another branch, history
  that does not build on the work's, anything not committed, more than
  32 MiB. The workspace is not shared, not removed while the work is under
  way, and `propose` is refused there. One shared while its work was stopped
  is told of no work and hands nothing in until the sharing is taken back.
  With no project folder there is no work of this kind: the project is where
  its commits come from. Send `by: "outside"` and `hold: true` with
  `given_to`, as `keg` does: a Keg before 0.15.43 does not know `given_to`
  and would begin the work with its own agent.
- Work of Keg's own agent begun with `work-in-workspaces` on has no machine
  `machine` and no folder `worktree`, though the item names them: each round
  has a workspace, `for-work-<id>`, whose `owner` is `keg`. `needs` answers
  `behind` for such work from what was last counted: a sentence with a number
  while the base is where it was, one that says it has moved once it is not.
- Work that came from a source (experimental, `work-sources`): `POST
  /v1/work` with `origin: {source, ref, reason, link, mark, paths, tokens}`.
  One `source` and `ref` is one piece of work: asked again it answers that
  work, and with another title or brief it is refused (409) and said in
  needs. Characters that are not seen or turn the text are refused in every
  field (400), as is a `mark` whose name means something to git or to Keg.
  The mark is the last line of Keg's merge commit, and a commit that bears
  another order's mark is refused. `POST /v1/work/<id>/origin` with
  `{about, say, why, id}` notes what the source said. `pause` and `stop`
  end what is under way and withdraw the question; `continue` takes up only
  what the source's own pause stopped, never what a person did. Said while
  an answer or a hand-in is being acted on, it is written down and comes
  before a yes that is not yet on disk. The item's `origin` says when the
  source was last heard, what it said and whether it holds the work.
- A yes to such work asks the source first. If it did not say `continue` in
  the last 10 seconds, the node writes `work.source_asked` and waits up to 20
  seconds; with no word the yes is refused (409) and nothing is merged.
  `without_source: true` in the answer says yes without it. A no never
  waits.
- `GET /v1/work/<id>/result` is what became of a piece of work, as fields:
  its state, a reason of a fixed list, the commit asked about apart from
  the merge, the checks counted, the answer, and what happened to its
  release where it ships, a going back too. It has no line of a log, no
  text of a check, a question or an agent and no name of a person. What
  could not be read is named in `unknown`. Both routes are a person's.
- What a source refused, an order given again with other words, and what is
  live though its source no longer takes it are in `GET
  /v1/needs?kinds=any` as `work_source`, until the source takes it or a
  person lets it go (`say: "dropped"`).
- A piece of work that failed is in `GET /v1/needs?kinds=any` as
  `work_failed`, with no gate: there is nothing to approve. It is gone once
  the work is taken up again or stopped.
- A yes to a piece of work is on disk before anything is merged. When Keg
  is stopped in the middle of one, its next start, or the next answer,
  looks at the project's repository. Where nothing was merged, the work
  still waits, its `why` says so, and its gate is answered again. Where it
  was merged, the yes stands (`gate.answered`) and is not merged again: the
  work is `done`, or, where its release does not run in its environment,
  `failed`. Nothing is deployed by itself: a `retry` with no `from` builds
  and merges nothing, and proposes the approved release there, as `keg
  service promote` does; the work's `why` names the change set that waits. It is
  `done` once that release, or a later work's that holds it, runs there. A
  retry is refused (409) if `local` runs another release by then. Where the repository cannot be read, the yes stays noted and
  the work waits with a `why` that says so: an answer, `keg work update` or
  sending it back is refused until it can be read, and it can be stopped.
- A gate asked by a Keg that did not note its release is held to the image
  it noted: answered while that image runs in `local` and nothing was
  deployed there since it was asked, and refused after.

## How an app's events differ from the node's

Step B built the relay above: an app's events reach the node's log, as
`app.<app>.<type>` events written by the app, and from there reach the
services bound to them like any other event. In the app's own database
they stay as the app writes them, and these differences remain:

- An app's `at` is a `timestamptz`, not seconds since 1970; the relay
  carries it in seconds.
- An app event's actor is `actor_user` (a uuid) and `organization_id`,
  with no role and no name.
- In the app's database, events have no subject and no cursor, and the
  log of an app cannot be read after a cursor or waited on. On the node a
  relayed event's subject is `app/<app>/<id>`, and it is read after a
  cursor and waited on like any other.
- An app's subscription is `(type, job)`, with no name and no owner.
- An app's payload is whatever the app writes; on the node it is ids and
  states only, but for an app's events told of on the node, which carry
  the app's payload. An app's type is any text that is not empty; one that
  is not words of letters, digits, `_` and `-` joined by dots, at most 100,
  is not told of on the node.
- `keg.finish(id)` takes no token (`keg.run` checks it) and keeps no
  result, so the 4096-byte limit on a result is the node's alone.
- An app's claim returns one job, and the caller chooses the hold. The
  node claims up to 10, and holds each 60 s.
- Apps have no extend. A job's hold is what was asked for at the claim.
- In an app, a hold that runs out makes the job ready at once. On the
  node it waits attempts² × 10 s, as a failure does.
- The node runs one delivery at a time per subject. An app does not.
- An app's dead letters are counted by `keg app show` and listed, with
  their last errors, by `keg app jobs`.
- A person retries a failed delivery on the node with `keg system events retry`
  (and fails a waiting one sooner with `keg system events skip`), and a failed job of an app with `keg app jobs retry`; only the node has
  keeping and withdrawing.

## An app's threads, for a person

The threads of an app's agents, of every organization, are a person's to
read, start, stop and wake; an agent, a service and the assistant are
refused each route.

- `GET /v1/apps/<app>/threads?env=&state=&agent=&before=` lists them,
  newest first, at most 100 an environment. `stranded: true` marks one
  that is `ready` with nothing to wake it (its step ended without a next,
  a wait or an end).
- `GET /v1/apps/<app>/threads/<id>?env=&after=&wait=` is one thread, its
  events and its model calls' requests, every secret the node holds hidden.
- `POST /v1/apps/<app>/threads?env=` starts one; `.../<id>/stop` stops it
  and its children.
- `POST /v1/apps/<app>/threads/<id>/wake?env=` wakes one that has not
  ended: `{id, was}`. One that waits is woken whatever it waits for, and
  its next step reads `wake {why: "person"}`. An app deployed before
  threads could wait is told to be deployed again (400); an ended thread
  is `wrong_state`.

## An organisation's own tools

Capability 023. These are tools an app's organisations write in
JavaScript, which the node runs for a step of a thread of that
organisation.

- `GET /v1/apps/<app>/org-tools?env=` returns `{app, env, on, seconds,
  memory_mb, day_seconds, used_today_ms}`. `POST /v1/apps/<app>/org-tools`
  with `{env, on, seconds?, memory_mb?, day_seconds?}` sets it. Both are a
  person's: an agent, a service and the assistant are refused. The limits
  are bounded: a call has 1 to 30 seconds and 32 to 512 MiB, and an
  environment has at most 86400 seconds a day.
- `POST {KEG_DOOR_URL}/v1/org-tools/run` takes the app's door token, the
  step's `Keg-Thread`, `Keg-Organization` and `Keg-Claim` (required), and
  `{claim, code, arguments}`. `claim` is the one `keg.thread_org_tool`
  gave: `t1.<thread>.<organization>.<sha256>.<expires>.<mac>`, where the
  MAC is HMAC-SHA256 of `keg-org-tool|<database>|<body>` under the node's
  key for that database. The call is refused (403) when:
  - the environment is off;
  - either claim does not check;
  - the two claims name another thread or organisation;
  - the code's SHA-256 is not the claim's.

  It is also refused when sizes are passed (400), or when the day's
  seconds are used or four calls are running (429). Organisations are each
  other's untrusted tenants, so one organisation may use a quarter of the
  day's seconds (at least one call's) and two of the four calls at once,
  and is refused (429) past that while the others go on. Otherwise the answer
  is `{result, sha256, ms}`, or `{error: {code: "tool_failed", message}}`
  where the tool itself failed. The code runs in a container made for the
  call and removed after: image `node:22-alpine` pinned to its digest,
  network `bridge` with egress `none`, user 65534, no capabilities, no
  new privileges, 32 processes, a writable layer of 8 MiB, and the
  person's memory and time.

## An app's first account, for a person

`POST /v1/apps/<app>/orgs?env=<env>` with `{name, admin, open_role?,
sign_up?}` makes an organisation in an app that uses `identity`, and answers
`{id}`. `admin` is the email of its administrator, who has signed up in the
app; with `sign_up: {name, password}` they are signed up in the same step,
and it is refused if that email has an account. The password is never
logged or kept outside the app's database, where it is a hash. An agent and
a service are refused it.

## An app's jobs, for a person

A person, or the console, reads and retries an app's jobs; an agent and a
service are refused both, as they are `GET /v1/apps/<app>`.

- `GET /v1/apps/<app>/jobs?env=<env>&failed=true|false`: the jobs that are
  not done, newest first, at most 500 an environment (`env` left out: every
  environment the app is in). Each is `{env, id, name, state, attempts,
  max_attempts, next, last_error}`: `next` is when it runs next, in seconds
  since 1970, or null once it has failed; `name` is at most 200 characters
  and `last_error` at most 500, each one line with no control character.
- `POST /v1/apps/<app>/jobs/retry?env=<env>` with `{"ids": [...]}` or
  `{"failed": true}`: failed jobs back to waiting, attempts 0, to be taken
  at once. An id of a job that has not failed is refused (409) and nothing
  is put back. Answers `{"retried": n}`.
- `POST /v1/apps/<app>/jobs/remove?env=<env>` with `{"failed": true}`,
  `{"orphaned": true}` (both may be given) or `{"ids": [...]}`: removes for
  good every failed job, every orphaned one (made by a subscription since
  taken back with `keg.off`, still waiting), or the failed jobs named.
  Answers `{"removed": n}`. A person's alone, as `keg app jobs remove`.
- `POST /v1/apps/<app>/remove` with `{"confirm": "<app>", "with_data":
  false}`: a person's alone (`keg app remove <app>`, which asks for the
  name to be typed, or `--yes <app>`; Remove… on the console's Apps page),
  refused to agents, services and the assistant, which has no tool for it.
  `confirm` must be the app's name. In each environment on this node its
  container is stopped and removed, it is no longer deployed there (so
  nothing starts it again, its ports are given up and its images are left
  for cleanup), and its row goes; every service's binding to its events,
  and the tokens given for them, go too. Its database in each environment
  is kept, and deploying it again uses it, unless `with_data`, when the
  database is dropped with its roles and the passwords Keg kept for them.
  An environment's row goes only once its database has been dropped (or
  kept), so a removal that fails part way is finished by asking again;
  each drop can be made again. With `with_data`, an app already removed
  whose data was kept (or left) is found by its name, and its data in each
  environment here is dropped. `"look": true` (no `confirm` needed) says
  what would be stopped, kept and removed, and does nothing. Answers `{app, envs, bound, kept, removed, elsewhere}`: `bound` the
  services that were bound to it, `kept` or `removed` the databases,
  `elsewhere` environments on other nodes, where it is removed there.
- `keg.tenant_ref(child, column, parent, on_delete => null)` (capability
  file 013, `data`): Postgres checks a foreign key without row security, so
  a plain `REFERENCES parent (id)` from one tenant table to another lets an
  organization name another's row and tells it whether an id exists. This
  makes the reference `(organization_id, column)` to the parent's
  `(organization_id, id)`: a unique index on the parent's pair if it has
  none (built in the migration's transaction, so a large existing parent's
  writes wait while it is built), and a key `keg_ref_<column>` in place of
  the column's own keys to the parent, doing on delete what they did (or
  `'no action'`, `'restrict'`, `'cascade'`, `'set null'`, which nulls the
  column alone). A row naming another organization's id is refused as one
  naming no row: the same error (23503) from the same constraint after the
  same one look in the same index. Both must be tenant tables, the parent
  needs `id`, and the column must be of its type; the owner calls it.
- `keg.off(type, job)` (capability file 012) also cancels the jobs its
  subscription made that still wait: each is `failed`, its `last_error`
  `cancelled: keg.off('<type>', '<job>') took back the subscription that
  made it`. One running finishes as it would.
- `GET /v1/apps/<app>` gives, for each environment, `waiting`, `failed`,
  `retrying` (of those waiting, how many failed before), `last_error` (of
  one being retried) and `unclaimed` (at most 20 names of jobs ready for
  five minutes and never taken).
- `GET /v1/apps/<app>/jobs/summary?env=<env>`, the one of these the
  assistant reads, as the tool `keg.apps.jobs` (an agent is refused it):
  for each environment, `{env, counts: [{name, state, count}], failed:
  [{id, name, attempts, error}]}`, the 20 latest failed jobs, each `error`
  at most 300 characters on one line, with every secret the node holds
  hidden as in any tool's result. It never carries what a job was given.

## What waits, and what is wrong

`GET /v1/needs` is everything that waits for a person, whether or not
`decisions` is on. Each has a `kind` and the thing itself under a field of
its own (`changeset`, `gate` with `item`, `confirmation`, `blueprint`,
`access`, `vault`, `preview_setup`), and beside them:

| Field | What it is |
|---|---|
| `id` | Its name, the same as long as it waits. Of what is also a decision (`release-15`, `work-7`, `confirmation-…`, `blueprint-…`) it is the decision's. It never holds a code that lets something in. |
| `says` | One sentence, for a person. What somebody else wrote (a program's name for itself, a title, a question, a folder) stands in quotation marks. The names of services and environments do not: they are lower-case letters, digits and hyphens. |
| `command` | The `keg` command that answers it, where there is one. |
| `asked`, `expires` | Since when it waits, and when it lapses by itself, in seconds since 1970. |

An older node sends none of these: read what the thing holds.
A `kind` you do not know has `says` and `command`: show those.

`GET /v1/needs?kinds=any` has eleven kinds more, for whoever knows them or
shows `says`: `folder` (an agent on this computer asks to use a folder: for
the owner of this computer alone), `transfer` (files wait to be put in
place), `draft` (a fault drawn up as work, as `draft`, while `fault-drafts`
is on) and `machine` (a computer that asks to join this one, as `machine`,
while `machine-link` is on; `says` holds the fingerprint to compare), both
since 0.15.43, and, before all that waits, what is wrong:

- `update_failed`: an update of Keg did not go through, or left programs of
  two versions; `says` and `command` have it all.
- `service_held`: the `keg.yaml` of a service has a word this Keg does not
  know, after a step back to an older one; `says` tells what does not work.
- `service_stopped`: a service here that ended by itself and stays down,
  as `service`, whose `well.why` says why. Not one that a person stopped, nor one that is
  down because it is held. From 0.15.46 on also one that keeps ending, while
  Keg starts it again every few minutes, and one that runs and has not
  answered for five minutes: `says` tells which.
- `release_failed`: the newest release of a service, where it was not
  deployed, as `changeset`, for seven days or until another is proposed. Not
  where all that failed it is a secret that a `vault` need already asks for:
  that waits for a person, and is no fault beside it.
- `work_failed`, `work_source`: a piece of work that failed, and what the
  source of one refused or no longer takes; see "Work that came from a source".
- `unread`: one of these lists could not be read, and `says` names it. The
  others are there all the same.

A `draft` names in `item` the piece of work that made the release which
crashed, where the node knows of one; `work` is the one it became.

A `vault` need whose command waits for a secret carries `lacks`: `what` is
`value` (nothing is granted under that name), `grant` (`entry` is in
the vault, and not granted for this) or `restart` (the service still holds the
value `entry` had before), with `secret` (the name it is wanted by), `entry` (the vault's, where
it is known), `service` and `env`. Read these and not the sentence.

`GET /v1/nodes/NAME/needs` is the same list of another computer that this
one holds an invitation to, asked as it is read. It is for a person at this
computer, to be read: what is in it is answered on that computer, so the
code that lets a program in is left out of it, and so is what a service
printed before it ended. A computer that does not
answer is an error, never an empty list.

`GET /v1/nodes/NAME/version` tells a person here what that computer runs
(`version`, `architecture`, `build`) and, in the optional `usage`, how full it
is: `cpus`, `memory_used`, `memory_total`, `disk_used` and `disk_total`, in
bytes. `usage` is left out where that computer does not tell this one, and by
an older node.

In `GET /v1/wakes`, each of `set` has the optional `folder` that it was set
with, so that a client that changes one thing of it can send the rest again.

A release whose project lists `checks` that were not run says so once, in
its `summary` and in a decision's `not_proved`: "1 check in keg.yaml was not
run: "test". They run for a piece of work, and for what is proposed from a
workspace while `commit-checks` is on." (`keg up` runs none.) At most five are
named. Tell it by the whole line: what an agent wrote may end the same way.
Up to 0.15.43 it ended at "a piece of work.".

## Where a node is reached

A node's ports are not always on the same numbers on the computer a
person uses. On a Mac, Keg's VM serves names on 7380 and 7443 inside it,
and `keg vm forward` opens them on the Mac's `localhost`. Two nodes on one
Mac (each with its own `HOME`) cannot both have 7380 there. So:

- The forwarder opens each port of Keg's own (the names, and the ports of
  Keg's own services, listed as `own` in `GET /v1/ports`) on its usual
  number when that is free, and otherwise on the first free one after it,
  up to 99 further on. Where it was put is kept in `~/.keg/runtime/mac-ports.json`
  and tried first the next time, so links stay the same from one start to
  the next.
- A port someone asked for by number (a container's `-p`, a service's
  `publish`, a deployed service's port) is never moved. If another program
  holds it on the Mac, it is not reachable from the Mac.
- The forwarder tells the node what it got: `PUT /v1/reach` with
  `{"names", "names_tls", "web", "web_tls", "ports": [{"port", "here",
  "why"}]}`, again whenever it changes and whenever the node has forgotten
  (it starts again knowing nothing). Only a person's socket may say it:
  an agent, a service, even the console, is refused (403), since what is
  said here decides where a person's browser is sent, with what it carries.
  A node reached directly (Linux) refuses it (400): its ports are its own.
- `GET /v1/ports` gives `here`, what the node was told (on a node reached
  directly, `{"direct": true, ...}` from its own ports), or `null` while a
  node in the VM has not been told. Until then the node hands out no
  address: `KEG_REALTIME_URL` and `KEG_SERVICE_<NAME>_URL` are left out of
  what an app is given, `origins` is empty, and there is no `page_url`,
  console address or link in the console or the Mac app.
- Everything the node hands out uses `here`: an app's `KEG_REALTIME_URL`,
  `origins`, `page_url`, the console's address, the links of `keg container
  ports`, `keg app show`, `keg up`, the console and the Mac app. An app keeps
  what it was given until it is next deployed; `keg app show` and the console's
  Apps page say so ("ledger in local keeps the realtime address ...,
  which no longer leads to this node, until it is next deployed: keg up").
- `keg vm status` says which ports this node got, and why any is not the
  usual one ("7380 is in use by another program, so names are on 7381").
  `keg ps`, `keg container ports` and the console's rows say of a published port
  the Mac does not reach: "4222 is not reachable from this Mac: another
  program holds it".

On Linux kegd binds `--names` and `--names-tls` itself. A port that is
taken there is said in kegd's log ("names are not served: ..."), and the
node goes on without names, handing out none.

### HTTP/1.1 through the names

One connection to the names is for one name: the first request's `Host`
(over `--names-tls`, the name the caller asked a certificate for, which
the first request must match, else `421`). Every request on the connection
is read as far as its head and the framing of its body before it is sent
on, and:

- One whose `Host` is another name, even another name of the same service
  (`web.local.keg.localhost` after `web.keg.localhost`), is answered
  `421 Misdirected Request` once the answers to the requests before it
  have been sent, and the connection is closed; it reaches nothing. A
  client opens a new connection for it.
- One that two readers could frame differently is refused, not guessed at:
  `Content-Length` and `Transfer-Encoding` together, `Content-Length` twice
  or not plain digits, `Transfer-Encoding` twice, or other than `chunked`
  (`501`), or on HTTP/1.0, a line ended by a bare LF or CR, a header folded
  onto the next line, a space before a header's colon, a control character
  in a value, no `Host` on HTTP/1.1 or two, a request line not of three
  parts one space apart, a target in absolute form naming another host
  than `Host` (all `400`), a head over 32 KiB (`431`). `CONNECT` is `405`.
  A chunked body whose chunk lines are not as HTTP says ends the connection
  where it goes wrong.
- `Upgrade: h2c` (and its `HTTP2-Settings`) is taken out of the request,
  which is answered over HTTP/1.1: HTTP/2 is reached with prior knowledge,
  where each request is checked (below).
- Any other upgrade (a websocket) is carried once the service answers
  `101`: from then on both sides are the service's own protocol. If the
  service answers otherwise, the requests after it are checked as before.
- Pipelined requests, chunked and streamed answers, answers to `HEAD`, and
  `Expect: 100-continue` are carried as they are. An answer whose end
  cannot be told (no length and not chunked, or two lengths that differ)
  is passed on to the end of the connection, and no request after it is
  sent on.

### A public service (experimental, `public-services`)

For a service with `run.port`, the destination node decides whether to
serve it at `https://SERVICE.<the node's public name>` when a deployment
succeeds. The node terminates TLS and forwards requests to that port.

| `run.public` | Keg Cloud instance | Self-hosted node |
|---|---|---|
| Omitted | Private, unless it is public already | Private |
| `true` | Public | Public |
| `false` | Private | Private |

Keg Cloud configures the node's public name as `INSTANCE.runkeg.dev`.
The environment name does not affect the default. An explicit `false`
travels with a release and removes its previous route on redeployment. A
first release on Keg Cloud that leaves it out says in its summary that it
is private and how to open it. Removing a service ends its being public: a
new one with its name is private until it says otherwise.

- Only on a node started with `--public-domain`, and only while
  `public-services` is on. Otherwise the line is read and nothing is
  public.
- The name is the service's own. If another environment's service has
  it, or something is shared under it, the environment's name is added
  (`SERVICE-ENV`). Read the assigned HTTPS URL from `ServiceInfo.public`.
- A service that is not running is not answered. There is no sign-in in
  front of a public service: it is the service's to ask who is calling.

```yaml
service: web
image: example/web
run:
  port: 8080
  public: true
```

### Who asks (`Keg-Person`; experimental, `people`)

A service whose `keg.yaml` has `people:` with `who: me` or `invited` is
answered at its public name to those signed in alone. The node passes a
request on with a header the service can trust once it has checked it:

`Keg-Person: <JWT>`, signed ES256, with `iss` `keg`, `aud` `<env>/<service>`,
`sub` the person's id (it stays the same), `name`, `role`, `iat`, and `exp`
five minutes on. The service is given `KEG_PEOPLE_KEY`, the public key as a
JWK on one line, and `KEG_PEOPLE_FOR`, what `aud` must be. Check the
signature with that key and ES256 alone, then `aud` and `exp`. A request
without the header has nobody signed in: an open path, or one that came
past the node by the service's own port. The node removes any
`Keg-Person` a caller wrote, and its own cookie.

Paths under `/.keg-door/` are the node's: `me` answers who is signed in, as
JSON, and `/.keg-door/` itself is where a person adds a passkey or signs
out.

| Request | What it does |
|---|---|
| `GET /v1/people?env=&service=` | Who is let in (`Person`). A person's alone, as all of these. |
| `POST /v1/people` | Lets one in: `{"env", "service", "name", "role"}`, answered with their link (`PersonLink`) once. |
| `POST /v1/people/ID/link` | A new link, in place of one not used. |
| `POST /v1/people/ID/role` | `{"role"}`. |
| `DELETE /v1/people/ID` | Takes them out, and closes what they have open. |

Each is recorded: `people.invited`, `people.link`, `people.joined`,
`people.signed_in`, `people.passkey`, `people.role` and `people.removed`, on
`access/people/<env>/<service>`, with `{person, name, role}`.

### Decisions, and an answer signed on a phone (experimental, `decisions`)

What waits for a person, in one shape: a release, a confirmation, the
question of a piece of work, the goal a blueprint has a person agree, and from
0.15.43 an app or a browser that asks to be let in, a preview that is to be
public, and a folder an agent asks for. It is worked out each time it is read,
and is handed over as `{"shown", "digest"}`: `shown` is a `Decision` written as JSON
in a string, and `digest` is `sha256:` and the hex of the SHA-256 of that
string's UTF-8 bytes. A `Decision` has `id`, `kind` (`release`,
`confirmation`, `work`, `blueprint`, `access`, `preview`, `folder`), `asks`, `by`, `env`, `thing` (names and values),
`changes`, `flags` (`{name, new, says}`), `pictures` (with `pictures` on;
`{path, width, of, seen_by, digest, why_not}`), `proof` (`{verdict, says, by}`),
`not_proved`, `stops` (why it cannot be answered yes now), `before` (answers
that did not settle it), `asked` and `expires`. Of a release also `purpose`
(what it is for, in the words of whoever proposed it: a claim, at most 140
letters), `asker` (`{kind, name, claimed}`: `connector`, `cloud`, `local`,
`agent`, `work`, `member` or `person`, and with `claimed` the name is only what
a program calls itself) and `again` (`{env, release, purpose, asker}`: the
release that this one is again). `by` says who asks in words. A flag's `name` is
`checks`, `database`, `secret`, `public`, `reach`, `first`, `copies` or another
that is added later. Fields may be added.

| Request | What it does |
|---|---|
| `GET /v1/decisions`, `GET /v1/decisions/ID` | What waits. An agent is given releases alone; to it the rest is not there. With `?env=ENV` the releases that wait in that environment, also where it is on another computer; an empty `env` is refused (`invalid_request`). |
| `GET /v1/decisions/ID/pictures/DIGEST` | A picture the decision shows now, as `image/png` (experimental, `pictures`). A person's: an agent is refused. |
| `POST /v1/decisions/ID/pictures` | `{"digest"}`: has the pictures it shows none of taken once more, and answers with the decision as it is from then (experimental, `pictures`). A person's: an agent is refused. |
| `POST /v1/decisions/ID/yes`, `/no` | `{"digest", "with"}`: a person's answer to what was shown, and what goes with it (see below). A `yes` from another machine only while no device's key is added (see below). With `?env=ENV`, of an environment on another computer, a release's is answered there, by the rules there, and recorded there. |
| `POST /v1/decisions/ID/challenge` | `{"digest"}`, answered `{"challenge", "expires"}`: something to sign, good for five minutes. |
| `POST /v1/decisions/signed` | An answer a device signed, from whoever carries it. |
| `POST /v1/decisions/signed/record` | The same body once more, to read how that answer went: a list with its record, or empty if it was not taken. Does nothing. For whoever carries it, an agent's invitation included. |
| `GET /v1/decision-records` | The last 200 answers: who, when, on what device, to what digest, with what flags, and how it went. After a yes to a release also `went`, worked out as it is read and no part of what was answered: `{env, service, release, state, at, current, now, address, ports, back, error}`. `now` is the release in place there, where that is another; `back` the one a page may offer to go back to. A person's. |
| `GET`, `POST /v1/decision-devices`, `DELETE /v1/decision-devices/ID` | The keys that may sign. For a person at the node, with the `keg` command: not the console (its link would add a key that outlives it), an agent, a member or another machine. |

An answer whose decision is not as it was when it was shown, no longer
waits, or was answered to that digest already is refused (409
`wrong_state`), with nothing done; read it again. An answer is on disk
before it is acted on. One that could not be carried out leaves the decision
waiting with a line in `before`, and so with another digest: the old answer
is not good for it. A 200 says the answer was taken: whether it worked is
`outcome` in the record, `failed: …` among them. After a connection that
ended, read the records and do not send the answer again. A signed answer
with no record there may still be on its way: whoever carries it can deliver
it until its challenge `expires`, so do not say that nothing was done before
then.

`keg ui` and the Mac app show this list under Needs you while the switch is on,
and send the digest of what is on the screen. An answer to a transfer, a grant
of the vault, a missing secret that is set, an entry's holders restarted, a computer that joins, a fault or
the set-up of previews is kept with the others, without a digest. A goal sent back with a note, and
an answer from `keg approve`, carry no digest and are kept without one; so is
one given in either while the list could not be read.
Work sent back with a note is not an answer, and is in no record. Send
`POST /v1/work/WORK/send-back` with `{"note", "question_id"}`: `question_id`
is the number in `work-ID`, and it is refused (`wrong_state`), with nothing
done, unless that question is the one the work waits on. Without it the note
goes to the work as it is, also where it was rejected meanwhile; an older
node does not look at it, so read the list first.

A picture is of the page `path` at a `width` of `phone` (390 by 844) or
`desktop` (1280 by 800), `of` the `new` release or what runs `now`. `digest`
is `sha256:` and the hex of the PNG's bytes, `why_not` why there is none, in
Keg's words; with neither, it is being taken. `seen_by` is the test person it
was opened as, where the page asks for a sign-in. All of a decision's come at
once, and its digest changes with them; a look that is tried again is being
taken until then. Asked for once more, those missing are being taken, those
there stay, and the digest changes both then and when they come. It is refused
(`wrong_state`) while any is being taken, where none is missing, and where
`digest` is not of the decision as it is now. What is in a picture is the app's: show
it as that, apart from the buttons and the risks.

A `blueprint-ID` names in `thing` the goal as it was left, whole, and the
digest of the blueprint's files the work is held to; an answer is to both. A
`no` sends the goal back without a note. To give one, send
`POST /v1/blueprints/work/WORK/answer` with
`{"answer": "send-back", "note", "question_id"}` instead: `question_id` is
the number in `blueprint-ID` and WORK is `thing.work`. That answer is kept with the
others, without a digest. Since 0.15.43 a piece of work's own brief is asked about
like this too, before anybody begins: `thing.stage` is `frame`, WORK is then the
work's number, a `no` stops the work, and `changes` says of each point in the brief which command it is
checked by, or that it is not checked. In `GET /v1/needs` those lines are
`blueprint.criteria`. A point without a command has the verdict `not checked`,
in `proof` and in the work's evidence (`kind` `criterion`).

An `access`, `preview` or `folder` is the question that `GET /v1/needs` lists
under the same id, and either way of answering ends it. `with`, on a `yes` alone:

| Kind | `with` |
|---|---|
| `access` | `code`: the six digits the app's or the browser's own page shows. Needed, and they are in no decision, record or event. Also `name` (what to call it) and, for an app with the flag `address` (Keg does not know the address it is sent back to), `unknown_redirect: true`. |
| `preview` | `seconds`: for how long it is public, 60 to 604800; as was asked without it. Nothing for a part reached through a public preview. |
| `folder` | `for`: `once` (as without it), `session` or `always`. |

Anything else in `with`, or anything with another kind or with a `no`, is
refused (`invalid_request`) and nothing is done. A code that is not that one's is
refused (`not_found`), counts as a wrong one, and is not kept as an answer; so
is nothing that is refused before it is acted on. To let an app in as an
identity there already is, use `POST /v1/access/approve` with `as`.

**What a phone does.**

1. Once: it makes a P-256 key that does not leave it (Secure Enclave, asking
   for a face or a finger each time it signs). It shows the public key, as
   SPKI DER in base64url without padding, and the hex SHA-256 of that DER.
   A person at the node runs `keg needs device add NAME KEY`, compares
   the second with what is printed. The key's id is `device-` and the first
   16 digits of that SHA-256, so the phone knows it without being told.
2. It reads `GET /v1/decisions/ID`. It works out the SHA-256 of `shown`
   itself, refuses it if `digest` differs, and shows the person what it
   parses out of `shown` and nothing it was told beside it. It shows every
   flag, `stops`, `not_proved` and `before`, and says so where it finds a
   field it does not know.
3. Once the person says yes or no, it asks for a challenge for that digest.
4. It signs these five lines, UTF-8, joined by a single line feed with none
   at the end, with ECDSA P-256 over SHA-256:

   ```
   keg decision v1
   yes
   release-12
   sha256:<64 hex>
   <challenge>
   ```

   The second line is `yes` or `no`. The digest is the one it worked out.
   Where something goes with the answer, it writes `with` as JSON text, and
   signs six lines: the first is `keg decision v2`, and the sixth is `sha256:`
   and the hex of the SHA-256 of that text.
5. It sends `POST /v1/decisions/signed`:
   `{"decision", "answer", "digest", "challenge", "device", "signature"}`,
   the signature in DER (X9.62), base64url without padding, and `"with"`, the
   very text it signed as a string, where there is one. Any other field is
   refused, also `with` by a node older than 0.15.43. `with` added, changed or
   left out by whoever carries it makes the signature another text's. The answer is the record, once it was carried out, which for a
   release takes as long as the release does; if the connection ends before,
   sending it again is refused. The same body to
   `POST /v1/decisions/signed/record` gives that answer's own record, also
   once its challenge has ended, for as long as the key may answer: without
   an `outcome` it is still being carried out, or Keg stopped in between. An
   empty list says that this answer was not taken, and not whether someone
   else's was: reading the decision says whether it still waits.
   Until the challenge ends, the phone says that the answer may still arrive.
   It lets a no follow a yes that is on its way: the first to arrive counts.

Whoever carries these can hold them back, and can read a release's decision.
It can also make up what became of an answer: no record, refusal or outcome is
signed by the node. So over such a carrier a phone says whose word it is, and
for as long as a yes it signed counts, that it may still arrive, whatever is
said of it or of a no sent after it. `keg needs ls --answered` at the node
is the sure way to know. An invitation reaches the node itself, over mutual TLS.
A carrier cannot sign an answer, turn a no into a yes, move one to another
decision, or use one twice: the key is not its, the node checks the digest
against what it would show now, and a challenge is good for one decision's
one showing and not past a restart of the node.

Once a device's key is added, a yes that comes from another machine, Keg
Cloud's console among them, is taken only signed. An unsigned one is refused
(`forbidden`) on every way to give it: `POST /v1/decisions/ID/yes`,
`/v1/changesets/ID/approve`, `/v1/gates/ID/answer`,
`/v1/confirmations/ID/confirm`, `/v1/blueprints/work/WORK/answer`,
`/v1/access/approve`, `/v1/machine-access/ID/decide`, `/v1/workspaces/NAME/previews/PORT/publish`,
attaching a part to a preview that is public, and what no phone can sign:
`/v1/vault/grants`, `/v1/link/accept`, `/v1/work-drafts/ID/begin` and setting up
previews that an agent waits for, or that were turned off. Keg Cloud's page therefore lets no app or
browser in any more: that is done on the phone or at this computer. So is refused one passed on by another node, for a release in an environment that lives
here. So is what would let later releases go with less of your yes: a standing
yes (`POST /v1/standing`), and `POST /v1/envs` where it makes an environment
ask less than it does (`manual`, then `person`, then `auto`), or than it did
when it was removed, or a new one that is `auto`. And so are `DELETE
/v1/blueprints/SERVICE` and `POST /v1/blueprints` with a blueprint that asks
less than the one the service is held to; `POST /v1/link/proof` with `counts`;
`POST /v1/wakes`, where an agent would be woken by more than now; and `PUT
/v1/system/experimental` where it turns off `blueprints`, `commit-checks`,
`release-walls` or `people`, or turns on `standing-yes`, `agent-wake` or
`machine-link` while something a person gave under it stands. Asking for more,
and taking any of these back, is taken from anywhere. At this computer, its console and a link to that console included, a yes
needs no signature, and an unsigned no is taken from anywhere, as it lets
nothing through. This is about what waits, and is no wall around a full
invitation: whoever holds one can still release something of their own or run
a container with the node's folders (see Keg's own service containers). It
does not turn `decisions` off while a device's key is there: that is done at
this computer. With no key added, a full invitation answers as before.

A signed answer has the
rights of a person who is not at the node, so a local release review stays
its owner's there. The bytes both sides sign and read, with a key, a
signature and the refusals a phone says in words of its own, are in
`shared/decision-signing.json`: the node's tests and the app's both check it.

Keg for iPhone does this, with a key for each node. What it can do depends on
its way in. Through a console link, Keg Cloud or a full invitation it reads all
that waits; with an agent's invitation (`keg node invite --agent`), the releases
alone, no pictures, and of the records only its own answers'; with a member's,
nothing of it. With an agent's invitation it sends signed answers only. Where
its way in is a person's and it has no key that was added there, it sends both
answers unsigned, to the digest shown, and the node takes that yes while no
device's key is added. A person at the node adds the key: Keg Cloud cannot. Once
the person says on the phone that its key was added at a node, it sends that
node no unsigned yes, also where the node is said to have `decisions` off, until
the person allows that on the phone. An unsigned no still goes, while the node
lists its decisions and the phone has no key there that is taken. It sends each
answer on a connection opened for it, once, and waits ten minutes for the
record; then it asks for the record. It sends no note with a no. A yes to a
picture that was not on its screen is asked about first.

A device added or removed is recorded as
`decision_device.added` or `decision_device.removed`, on
`access/decision-devices/<id>`.

### What a release says of itself, and how a service is

`POST /v1/services/up`, `/deploy` and `/promote` take `purpose` (what people
can do after it that they could not before) and `not_tried` (what was not tried
or could not be checked), a sentence each. They are the words of whoever
proposes: made one line, with every secret the node knows hidden, and refused
(`invalid_request`) where that leaves more than 140 letters, before anything is
built. `up` also takes `says_it_is`, the name a local agent's program gives
itself. Who asked is the node's to say: an `asker` in a request is not read,
and `again` only from a person, as another node sends it. A change set
(`GET /v1/changesets`) has them back as `purpose`, `not_tried`, `asker` and
`again`, and `ended`, when it became `applied`, `failed`, `rejected` or
`superseded` (another release of the service went first; it is proposed again
if it is still wanted).

`GET /v1/services/NAME/data?env=ENV` (new in 0.15.47) says what a service
keeps: its `database` (`bytes`, its `tables` with `rows` and `bytes`, `about`
where `rows` is Postgres's estimate, and `why` where it could not be read) and
its `folders`. `GET /v1/services/NAME/data/rows?env=ENV&schema=S&table=T` gives
at most 50 rows of one table: the last by its key, where it has one. Of an
app's table that shows each organization its own rows, `organization=ID` says
whose. A value longer than 200 letters is cut, one that is large or binary is
only its `bytes`, and a column named like a secret is `covered` unless
`uncover=COLUMN` names it, once for each. Both are a person's alone, change
nothing, and do not start a database that does not run. A service has `keeps`,
`app` and `project` (the folder it is built from, told to a person alone) in
`GET /v1/services`.

`GET /v1/changesets?env=ENV` gives the newest 50 of an environment. New in
0.15.47: `service=NAME` gives those of one service, `before=ID` those with a
smaller id, which is how older ones are read a page at a time, and `limit=N` so
many, 200 at most. An older node passes over all three and answers with the
newest 50 of the environment, as does a linked one that is older: whoever asks
holds the answer to what was asked, and an answer that has more is from such a
node.

`POST /v1/services/rollback` takes `to`, the release to go back to by its
number. An older node passes over it and goes back to the one before, so send
it only to a node whose list of services has `back` or `well`. The release that
runs is refused, and so is one that never ran there.

A change set's `summary` is sentences to read, one a line. Four beginnings are
fixed, so that a page can put a line where it belongs: `Why it waits: ` (what
follows is the reason; before 0.15.42 the line ended "so it waits for a
person", and one that still waits from then does), `How it gets out: ` (only
where it is not to everyone at once as a matter of course), and `image: ` and
`source: `, the exact names, for whoever asks for them. Compare no other words
of it. A check's `name` is fixed too, its `detail` a sentence.

A service in `GET /v1/services?env=ENV` has `since` (when this release was put
in place), `back` (what `keg service rollback` would go back to) and `well`:

| `well` | |
|---|---|
| `state` | `runs`; `failing`: it runs, and its check or port does not answer; `starting`: it is not there, and Keg goes on starting it; `paused`; `stopped`: a person stopped it, or there is no container of it here; `done`: it has no port and ended with code 0; `ended`: it ended and nobody stopped it; `unknown`: it could not be asked. Others may be added |
| `by` | What was looked at: `process` (it is there, and no more is known), `port` (it takes a connection) or `check` (its own health check). |
| `since` | Since when, where the node knows: when its container was made, was stopped, or ended. |
| `looked` | When Keg looked. |
| `why` | Why, in Keg's own words. For a person or a member it also names the kind of error the program named last (`ValueError`); for an agent and Keg's assistant that word is left out, as it is the program's. |
| `printed` | The last line it wrote, secrets hidden: a quotation. A person's or a member's; an agent and Keg's assistant are not given it. |
| `ends` | When it ended by itself in the last 24 hours, newest first, at most 20. Left out it says nothing. |
| `memory_ends` | Those of `ends` that came because it had used all the memory it may (new in 0.15.46). |

The list asks no service: it says what the node knows, and a look not older
than a minute, or than ten seconds where it found the service failing. `GET /v1/services/NAME/status?env=ENV` looks at one now and
answers the same: its health check if that is a GET or gRPC, else its port, else
its process, within four seconds. One look is shared by all who ask within five.
Ask for it while somebody has that service before them, and not for a list.

`GET /v1/services/NAME/use?env=ENV&from=SECONDS&to=SECONDS&each=SECONDS` (new in
0.15.46) says what it used over a time, in at most 500 parts of `each` seconds,
at least 60: `points`, each with `at`, `release`, `memory_bytes` (the most) and
`memory_least`, `memory_limit` and `cpu_millis` (thousandths of one processor);
and `ends`, when it ended by itself, with `code` and `out_of_memory`. The node
writes this down once a minute for every service that runs, whatever it sends
itself: by the minute for a day, by ten minutes for a week. A time without a
point is one in which the service, or the node, did not run. The memory is
without the files the kernel keeps at hand for it, as in `GET /v1/stats`.

A service in the list may also have `way` and `side`, and a change set `way`
(after 0.15.46; an older node has none of them and gives every release to
everyone at once):

- `way`: how its releases get out in that environment, `{way, back, cannot?}`.
  `way` is `all` (everyone at once, the default), `few` (1 in 10 people, then
  half, then everyone) or `test` (half of the people, until a person picks one).
  `back`: Keg takes one back by itself where it is clearly worse. `cannot`: why
  what runs now could not have another release beside it. `PUT
  /v1/services/NAME/way?env=ENV` with `{way, back}` sets it. A change set that
  waits is written anew to say it.
- `side`, only while a release runs beside the one before: `{change, release,
  old, way, share, back, since, stepped, new, was, worse?, used, wants?,
  earliest?, ending?}`. `new` and `was` are `{requests, failed, time_us?}`, as
  the node's proxy measured them. `release` of the service stays the old one
  until everyone has the new one. `POST /v1/services/NAME/side?env=ENV` with
  `{do, release}` goes on: `next` (to more people), `all` or `back`.

Both routes are a person's; an agent, a member and a service are refused. All
this time the change set is `applying` with a check named `side by side`, whose
`detail` says how it goes. It ends as `applied`; `rolled_back` (a person took
it back, or stopped or removed the service); `failed` (it crashed, or Keg took
it back); or `superseded`.

The people are told apart by a cookie of Keg's own, `keg-side-PORT`, so a
person stays with one of the two, WebSockets too. What keeps no cookie (a
program, a hook, a service that calls it by name, a connection opened before)
goes to the old release and is not counted. Keg says `worse` only from 50
requests of each on, with at least 5 failures of 3 people or more and a
difference that is very unlikely to be chance, or from 200 of each where half
of the answers take twice as long and 0.1 seconds more.

### A member's invitation

`keg node invite NAME --member` issues an invitation for a person who
uses the node and does not decide who else is let in: a team's people at
Keg Cloud are given one. A member sees what runs, deploys from their own
computer and rolls back, and nothing else. Every other route, one added
later among them, is refused (`forbidden`), however its path is written;
so is the same call made for a member by Keg's tools (the read tier) or by
a confirmation. The list is `keg_api::member_may`:

- `GET /v1/ping`, `/v1/whoami`, `/v1/system/experimental`, `/v1/ports`;
- how busy and how full the node is as a whole: `GET /v1/usage` (its
  processors, memory, disk and running containers, and `recent`, the last
  hour a minute at a time, each a share of what it has; nothing of any one
  container);
- what runs and what changed: `GET /v1/envs`, `/v1/services`,
  `/v1/services/current`, `/v1/services/NAME/status`, `/v1/services/NAME/use`, `/v1/changesets`,
  `/v1/changesets/ID` and `/v1/events`, each of an environment on this node only;
- `GET /v1/containers/NAME/logs` of a deployed service's container alone;
- deploying: `PUT /v1/contexts/ID` and `POST /v1/services/up` with
  `sent` (what `keg up` to an environment of another node sends), or
  `GET /v1/blobs/DIGEST/exists`, `PUT /v1/blobs/DIGEST`, `POST
  /v1/images/import` and `POST /v1/services/deploy` (an image built on
  their computer); `POST /v1/services/promote` and `/v1/services/rollback`.

Each of these is held to more:

- an environment that lives on another node is refused: this node reaches
  it with its own way in, which is a person's;
- `services/up` builds from the folder sent and nothing outside it, links
  followed, behind the walls of a build no person here wrote (its own
  address and not the node's network, its own space, limits of time and
  size), with only what was granted to the service's builds since each
  entry was last set, and tags it `keg.local/member/SERVICE:build`, never
  a person's `keg.local/SERVICE:build`;
- a release a member proposes (`up`, `deploy`) has a port, so it runs on
  an address of its own, never the node's network, each time it starts;
- an image a member imports may take a name no image has, one that names
  that very image, or one a member's import took last; never one a
  person's image has;
- a body, a definition or an environment that cannot be read or looked up
  is refused, not let through.

A member cannot ask for invitations, the account, the network, the doors,
SSH access, the vault (not even the names in it), other nodes, Keg's
services, settings, containers, Compose, images but an import, volumes,
machines, workspaces, sandboxes, pieces of work, the assistant or the
tools, checks, cleanup, Kubernetes, shares or exposures, or approve or
reject a change set; nor reach the Docker API (`docker.sock`), which is at
the node alone. A node keeps at most 200 invitations.

A member still runs code of their own on the node, in what they deploy
and in the steps of its build, and Keg's containers are not a sandbox for
someone set on getting out of one; a release they deploy is handed what a
person granted that service in that environment. So a member's invitation
still counts as letting in someone who could reach what the node keeps:
the node keeps no Keg Cloud sign-in while one is outstanding (see
Accounts).

### Keg's own service containers

The console (`keg-console`), Keg's other services (`keg-NAME` for each of
Keg's own), the services a person installed (`keg-NAME`) and a check's
(`keg-check-...`) each hold a socket to call the node as that service, at
`/run/keg`. A way into one is the person's at the node's own socket
alone. Anyone else, the console itself, an agent, a service, a member,
another machine, the read tier of Keg's tools and a door's identity, is
refused (`forbidden`), by its name, its id or the start of its id, however
the path is written:

- under `/v1/containers/NAME`: `exec`, `attach`, `files`, `file`,
  `request` (how it was asked for, its environment's values among it),
  `stop`, `pause`, `resume`, `start`, `restart`, `recreate` and `DELETE`;
  and anything under it added later. `GET /v1/containers/NAME` and its
  `detail` (names, never values) are anyone's who may list containers,
  and its `logs` a person's wherever they are (Keg never prints what
  opens the console, nor anyone's environment);
- a proposed change carried out at a person's click (`POST
  /v1/confirmations/ID/confirm`), held to the same rule as the person who
  clicked;
- `/v1/volumes/NAME` and its `contents`, for a service's volume
  (`keg-service-...`) or a check's;
- sharing one through another node (`POST /v1/shares`), by whatever its
  target names: the port is worked out first, and refused where it is
  Keg's own (what Keg listens on, `keg ui`'s, a port of one of Keg's
  services or of any installed, or one their containers publish), by
  number, by `console` or by `NAME.svc`.

This keeps those who do what the person does from changing or stopping
Keg's own services. It is not a wall around the node's files. The
console's service and another machine with a full invitation each do
what the person does: they run containers with any of the node's
folders (`/` among them), privileged ones, machines with folders of their
choosing and builds from any folder, and so read what the node keeps,
the key its vault is sealed with among it. What keeps the person's Keg
Cloud sign-in from them is that a node keeps none while another machine
or a member is let in (see Accounts). A member is held to a short list
besides (see A member's invitation). An agent, a service without the
person grant, the read tier of Keg's tools and a door's identity reach no
file of the node's: an agent's machines and builds are held to the
folders given to agents, never the node's own folder, what is in it or
what holds it, and a machine's folder is mounted as it was resolved when
the machine was made, following no link (`mounts_exact`), each time it
starts.

What opens the console is kept sealed in the vault as Keg's alone
(`keg/console`), so that the node's database by itself does not give it;
its container is told only its SHA-256 (`KEG_UI_TOKEN_SHA256`), which
opens nothing, and the link is given by `POST /v1/system/console`. A
node that kept it in the clear (`console.token`) takes it in once, and
the link a person has goes on working.

Keg's API puts no container in another's namespaces: it takes no `--pid`,
`--ipc`, `--volumes-from` or `--network container:`. The Docker API
(`docker.sock`) does two of them, `--volumes-from` and `--network
container:`, so whoever may use it can look at a container's network and
its volumes from another. It is the person's at the node itself, as the
node's own socket is: it is closed to all but the node's user, and on a Mac
reached from the Mac alone.

`POST /v1/system/console`, which answers with what opens the console, is
refused to another machine as to a member: `keg ui` against a node it
reaches from another machine serves the page itself, as `--local` does.

### Machine targets in Codex

`keg mcp` answers discovery even without a running VM. It checks the
agent socket on first use. Local machine calls need no Cloud connection.
A missing or refused socket or a local availability timeout permits
Cloud discovery. Permission errors, approval requests, invalid credentials
and failures after dispatch never cause a call to be replayed elsewhere.

`keg_instances` lists the current target, availability and the account's
instances. `keg_use` accepts a `name` of `auto`, `local`, `cloud` or
`cloud:<instance>`. Automatic selection prefers local, then the saved
cloud choice or the only accessible running instance. Multiple choices
without a default return `choose_instance`. An empty account returns
`no_cloud_instance`. No call buys, provisions or starts a host.

Cloud discovery returns `structuredContent.instances` with `name`,
`state`, `chosen`, `can_use` and `previews` for each instance. A paired
sandbox has no workspace and never appears in this list. Preview
configuration is independent of permission and availability. Older
clients read text rows and require the `[chosen]` marker at the end.
The native client accepts both formats and rejects ambiguous selections.

A connection keeps its selected target to protect existing machines
with identical names. Use `keg_use` to switch or re-evaluate. No files
are transferred. The shared tools are `keg_workspace_check`,
`keg_workspace_request`, `keg_machines`, `keg_machine_create`,
`keg_machine_run`, `keg_machine_stop` and `keg_machine_remove`.
For a fresh project an omitted folder means the working directory
locally or `/work` on Cloud. Cloud removal also deletes that folder.
Native deployment, sandbox and backing tools stay local. For a hosted
project, use `propose`, `service_status` and `eval_run` through the Cloud
connector in its workspace. [Latency Lab](../crates/keg/examples/latency-lab/README.md)
covers the full sequence, including promotion without rebuilding.

The CLI uses an ephemeral Codex app-server connection to the Keg Cloud
MCP service for OAuth and calls, without a model turn or configuration
writes. The hosted service can pin each machine call to an instance
name, rechecking account and team access. With older connectors, Keg
uses the original workspace tools and rechecks the OAuth client's
selection before each call. That check and dispatch are separate on
older servers. Switching a legacy cloud default affects other sessions
of that OAuth client.

`Scripts/check-unified-mcp.py KEG_BINARY VM_DIRECTORY` exercises Codex
with only the Keg tools exposed, a disposable VM and a real signed-in
cloud account. It creates and removes two temporary cloud workspaces
in sequence. Use an account with a selected or sole running instance.

### One list of tools

`crates/keg-api/src/agent_tools.rs` names every tool an agent has once. A
door (`POST /mcp` on a node) lists those a door has, and `keg mcp` lists all
of them, with what differs on a person's computer said of each. The door's
names and arguments come first: they change only by adding to them.

`keg mcp` answers both the older names and these, always. The experimental
switch `one-tool-list` decides only which `tools/list` shows; `keg mcp` asks
the node here once for each connection, and shows the older ones with no
node or one that has not answered after 4 seconds.

| One name | Older name in `keg mcp` |
|---|---|
| `workspace_new` | `keg_machine_create`, `keg_workspace_request` |
| `workspace_show` | `keg_workspace_check` |
| `workspace_list`, `workspace_stop`, `workspace_remove` | `keg_machines`, `keg_machine_stop`, `keg_machine_remove` |
| `run` | `keg_machine_run` |
| `propose` | `keg_up`, `keg_promote` |
| `service_status`, `service_logs`, `service_changes`, `service_rollback` | `keg_services`, `keg_logs`, `keg_changes` and `keg_change`, `keg_rollback` |
| `sandbox`, `service_init`, `propose_plan`, `transfer_review`, `env_list` (this computer only) | `keg_sandbox`, `keg_init`, `keg_release_plan`, `keg_transfer_review`, `keg_envs` |

`keg_instances`, `keg_use` and the four `keg_backing_*` keep their names. On
this computer a workspace is a machine, and no right is different: a call by
either name is the same request to the node.

`run` on this computer takes one shell line and returns after `seconds`, with
a name if the command has not ended. `keg mcp` keeps that call to the node
open and answers `run_status` and `run_output` itself. What a command prints
comes when it ends, and is lost if the connection ends first. A command is
ended after 60 minutes, one that was started with `run_start` too. `run_stop`
cannot end one command alone here; `workspace_stop` ends all of them.

A tool only a door has is passed on to the instance `keg_use` chose, with
`instance` in the call. Keg Cloud takes `instance` with each of the door's
tools and does not tell the door. One that does not list `instance` yet goes
by the account's own choice: `keg mcp` asks for that first, and sends nothing
if it is another instance. With nothing chosen, or on this computer, such a
tool only says what to do instead.

### Project access for development machines

A local agent socket and an agent invitation can each serve many clients.
Each `keg mcp` process sends a fresh 256-bit secret in
`X-Keg-Machine-Session` on machine and project-access calls. The node
retains a hash and distinguishes requests relayed from another computer.
The client name comes from MCP initialization and is displayed as
unverified. Neither the name nor a request ID confers access.

| Call | Who | Effect |
|---|---|---|
| `POST /v1/machine-access/check` | Agent | Check `folder` without prompting. With `request_id`, check that request in this session. |
| `POST /v1/machine-access/request` | Agent | Ask for the canonical project folder. The same pending request returns the same ID for ten minutes. |
| `GET /v1/machine-access` | Owner, console | List pending requests and active project grants. |
| `POST /v1/machine-access/{id}/decide` | Owner, console | Send `decision` with `once`, `session`, `always` or `deny`. |
| `DELETE /v1/machine-access/{id}` | Owner, console | Revoke the grant and stop its machines. |
| `POST /v1/machine-access/renew` | Agent | Renew only this session's unexpired temporary grants. |
| `POST /v1/machine-access/close` | Agent | End this session's temporary grants and pending requests. |

Checks with a request ID can wait for up to 2,000 ms per call via
`wait_ms`. A `machine_access.changed` event tells the app to refresh.
On a Mac the app first shares the approved folder for writing while the
VM runs. Keg checks the path again at approval and machine creation.
The startup shares and `--agent-workspace` settings stay unchanged.

One-time access covers a single machine and its commands for the session.
Session access covers multiple machines at that exact path. Permanent
access covers local MCP agents only. Temporary grants end on a clean
disconnect or a daemon restart. While connected, the MCP server renews
them every 15 seconds. If it is killed, access expires 60 seconds after
the last renewal. The node stops the affected machines on its next
15-second sweep. Revocation leaves machine storage intact.
These grants do not authorize ordinary deployment, unreviewed builds or
data restoration. A local agent with an accessible machine can submit a
walled build for a separate decision at that exact project root.

The hosted Keg Cloud connector checks the owner's existing account and
instance permissions. It implements the same check, request, create, list
and run tools through the selected instance's isolated workspace in
`/work`. The connector cannot grant access to arbitrary host folders.

### What a release would need

`POST /v1/services/check` takes the same fields as a local up (`definition`,
`context`, `env`) and answers with one object: `service`, `environment`,
`current_release`, `address`, `port`, `secrets` (each `name` and whether it is
`set`, never a value), `database`, `backup` (what is backed up first, in the
words the yes has), `waits` (why a person has to say yes, or
null), `prerequisites`, `refused` and `not_known` (words of the keg.yaml that
Keg passes over: under the long forms of `build`, `needs.db` and `run.health`,
and in a check; any other is refused as the file is read). It builds, writes and starts nothing, and reads no folder.
It does not say that a release will succeed. An environment on another node is
asked there for a person, and refused to an agent. An agent hears no more than
a proposal of the same definition would tell it: `set` is null for what a
build asks for from a folder that is not given to agents, and a port that some
other program holds is named only where an agent's release goes live by itself.
`keg up --plan` and the MCP tool `keg_release_plan` ask it.

### One-time local service review

`POST /v1/services/review` accepts an object with `request` (the same fields
as a local up) and an optional `sqlite_seed` (a plain file name). The server
accepts a local agent with build access or an existing accessible project
machine, or the local owner. It refuses relayed requests, other environments,
uploaded contexts, public services, app bindings and secret inputs. It builds
with limits and returns a normal change set. The decision and the review
record are scoped to that ID. A valid candidate stays checked even on auto.
Clients must never retry using ordinary up if this endpoint is absent.

For a first SQLite deployment use a consistent offline backup in the project
root beside a separate build directory. The server reads at most 64 MiB
through the open directory, rejects links and live sidecars, and records the
name, size and digest for review. The bytes are excluded from the general
blob store. Stop writes until the move finishes. Approval rechecks the digest
and refuses any existing service or durable folder. The isolated SQLite
checker validates the candidate before placement. A failed first start may
leave a volume for owner recovery. Do not replace it or retry blindly.

The existing approve or reject routes decide the change. If Workspace Parts
is off, the owner can explicitly opt in via
`POST /v1/changesets/ID/approve-with-parts?env=local`. This requires a local
owner, a checked review requesting Parts, and the same atomic claim as normal
approval. The setting remains on node-wide. The console explains this before
confirmation. No MCP tool accepts an approval, changes a setting or replaces
an existing database. Poll the original change ID to resume after a timeout.

### Following a request

A build, a check, a release or a command may wait long for its turn, and
its answer comes when it is over. Send `X-Keg-Asked: NAME` with it, 24 to
64 hex digits made anew for each request, and ask on a second connection:

`GET /v1/asked/NAME?after=N&wait=MS` answers `{known, lines, missed, next,
waits, over}`: the lines of its build after the first N, why it waits if it
does (`waits behind the build of shop, 2 minutes so far`), and whether it is
over. It waits up to MS, 20 seconds at most, for something new. Ask again
with `after` set to `next`. Only who sent the request is told; to anyone
else, and before it has come, `known` is false. What was said is kept for a
minute after it is over. A node before 0.15.42 has no such route.

Closing the first connection takes what still waits out of the line.

### Reading a local build folder

`POST /v1/services/up` and `POST /v1/images/build` return HTTP 400 with
`build_input_unreadable` when the filesystem denies access to the Dockerfile
or `.dockerignore` before any build step runs. No release was proposed.
Permission checks on the caller still return `forbidden`. A failed step,
a lost connection or an unreadable reply gives no assurance that it is
safe to repeat the request.

For a person's `keg up` on a Mac targeting the local VM, the CLI can retry
once with a private local copy of the build folder. The request changes
only `context`. This grants no folder access and requires no upload.

### A folder sent to be built (experimental, `remote-builds`)

A node whose processor is not this one's builds what it is sent, since
what is built here would not run there.

- `PUT /v1/contexts/ID`, the body a gzipped tar of the folder. ID is 32
  hex characters the sender makes up; one already there is refused. A
  person's or a member's to send, never an agent's.
- `POST /v1/services/up` with `"sent": "ID"` builds from that folder, in
  place of `context`, and removes it when the up ends, however it ends.
  One never built from is removed after an hour, and all of them when
  the node starts.

What is taken: files, folders and symbolic links only; no path that is
absolute or has `..` in it; nothing written through a link; a link only
up as far as the folder itself and then down, never `..` after a name;
modes kept to read, write and execute; at most 2 GiB and 200,000
entries, and never into the last 2 GiB of the node's disk. Anything
else refuses the whole folder, and nothing of it is left.

A long name, or a note before an entry, is 64 KiB at most, and the whole
is counted as it is unpacked, so a few bytes sent cannot become more
than a folder may be.

The sending node sends only what the build reads: the folder that is
built from, less what the `.dockerignore` there leaves out (never the
Dockerfile or the ignore file), the `keg.yaml`, and an app's
`migrations`. Nothing else beside them in the folder is sent. An ignore
file that is there and cannot be read stops the send. It sends only when
the other node's processor, as its `GET /v1/ping` says, is not its own.

### Guests (experimental, `guests`)

A Linux host with `/dev/kvm` runs Ubuntu virtual machines of its own,
each a whole instance. Every route is a person's, never an agent's or a
door's. Memory and disk are whole GB; the node keeps them in MiB.

- `GET /v1/guests` answers `{"guests": [...], "room": {"cores",
  "memory_gb", "disk_gb"}, "ready"}`. A guest is `{"name", "cores",
  "memory_gb", "disk_gb", "run", "state", "said"}`, `state` one of
  `stopped`, `running` and `failed` (set to run and not running), `said`
  the last thing said of it, as why it did not start. `room` is what is
  still free to promise, rounded down; its memory is what one more guest
  may have, the 256 MB each running guest's monitor costs taken off. `ready` is there only when the
  host cannot run guests, and says why.
- `POST /v1/guests`, `{"name", "cores", "memory_gb", "disk_gb",
  "script"}` makes a guest, stopped. `script` is what it runs as it first
  starts (cloud-init user data); without one it boots and does nothing.
- `PUT /v1/guests/NAME`, any of `{"cores", "memory_gb", "disk_gb"}`, at
  least one, changes a guest. One that runs is started again with the new
  figures; while the host could not start it again it is refused, saying
  why. A disk only grows.
- `POST /v1/guests/NAME/start` and `POST /v1/guests/NAME/stop` set a
  guest to run, or not, and answer it.
- `DELETE /v1/guests/NAME` removes a stopped guest and its disk; one that
  runs is refused, saying to stop it first.

A guest that would pass what the host may promise is refused, saying
which and how much is free. In this release a guest has no network.

### Keg's private network (experimental, `private-network`)

A node joins Keg's private network for `keg cloud connect`, where Keg
Cloud says the instance is on it, and then reaches a node on it there
first.

- `PUT /v1/network`, what Keg Cloud's `POST /api/network/join` answered,
  as it is: `{"server", "key", "version", "sha256": {"x86_64",
  "aarch64"}, "hostname"}`. A person's at the node's own socket, or the
  console's: never an agent's, a service's, a member's, the read tier's or
  a request from another machine (`forbidden`). Refused
  (`invalid_request`), before anything is fetched, unless `server` is
  `https://net.runkeg.com`, `version` is three numbers and at least
  `1.106.0`, each hash 64 lowercase hex, `hostname` is `n-` and 12
  lowercase hex, and the key 1 to 200 of `A-Z a-z 0-9 - _`. The node
  fetches `https://pkgs.tailscale.com/stable/tailscale_VERSION_ARCH.tgz`
  for its own processor (60 MiB at most), checks its SHA-256 against the
  one for its processor before anything of it is unpacked, takes only the
  plain files `tailscaled` and `tailscale` from its folder (a link, a path
  that leaves the folder, either twice, refuse the whole), and keeps them
  under `<root>/network/VERSION/`, checked again before each use; once
  joined, other releases there are removed. It runs `tailscaled
  --no-logs-no-support --tun=userspace-networking
  --statedir=<root>/network/state --socket=<root>/network/tailscaled.sock
  --port=0`, which offers no proxy (it keeps one port of its own, chosen
  by it, for the network's own nodes, which answers nothing to anything
  else, and with shields up nothing to them either; on a Linux server it
  is reachable from wherever the server's firewall lets it be), and joins
  with `tailscale up
  --login-server=https://net.runkeg.com --auth-key=file:FILE
  --hostname=HOSTNAME --accept-dns=false --shields-up --timeout=60s`, the
  key in a file only root reads, removed however it ends. `<root>/network`
  is root's alone (0700). The key is never kept, logged or said back, not
  even in what the client said when it refused. A node on the network
  already answers as it is, and the key is not used; one whose client does
  not say in time whether it is on it is refused (`wrong_state`, try
  again), never joined afresh. A join that fails leaves what the node had
  before it as it was. Answers as `GET`.
- `GET /v1/network`: `{"joined": bool, "address": "100.64.x.y" | null,
  "version": "1.106.0" | null}`, from what the client said of itself in the
  last 30 seconds (asked again at once after a join, a leave or a start).
  Joined only where `tailscale status --json` says `BackendState` is
  `Running` and `tailscale debug prefs` says `ShieldsUp` is `true` and
  `ControlURL` is `https://net.runkeg.com`; anything else, or anything
  that cannot be read, is not joined. A person's to ask, as
  `PUT`.
- `DELETE /v1/network`: the node logs out, stops the client and removes
  its state. Turning `private-network` off does the same; a join waiting
  its turn as it is turned off is refused. Answers as `GET`.
- The client is started again when the node starts, from the state it
  keeps (no new key), and told again to refuse anything inbound
  (`tailscale set --shields-up=true`); started again after it ends, waiting 5
  seconds, then 10, and so on up to 5 minutes while it keeps ending; and
  goes with the node: on Linux it is killed when the node ends, however
  it ends.
- `NodeInfo` (`POST /v1/nodes`, `GET /v1/nodes`) has `network`, the
  node's address there as `https://A.B.C.D:PORT`, taken only with the host
  in 100.64.0.0/10. While this node is on the network, kegd dials such a
  node at `network` first, through its client's socket: `tailscale
  --socket=<root>/network/tailscaled.sock nc A.B.C.D PORT`, its
  environment cleared, the connection carried on its standard input and
  output. No connection was made where it ends before anything comes
  back, or nothing comes back within 5 seconds; then, and where what
  answered there fails in TLS (the address is another node's now), kegd
  dials `url`, once, with the same TLS, which answers as the node or
  fails. Nothing is sent on a connection whose TLS failed. A node whose
  way over the network failed is dialled at `url` for the next minute.
  Where the network's answer was not the node and `url`'s was, `network`
  is forgotten for that node, and the log says to run `keg cloud connect`
  again; where `url` did not answer either, the error says so. The TLS is
  the same either way: the invitation's authority, the name `keg-node`.
  A share through such a node is dialled the same way. Only kegd dials
  through the client: not `keg --node-url`, and not a container or an
  agent's machine, which share the node's network but find no proxy and
  cannot open the socket. The client does not end by itself where
  nothing answers at the address: it is killed at the 5 seconds.
- `keg cloud connect` and `keg cloud new` join; the renewal of a way in
  before `keg up` never turns the feature on, joins or asks Keg Cloud for
  a key: an instance open on 7480 is renewed at its public address, and a
  private one is left as it is, saying to run `keg cloud connect NAME`.
  For a private instance, the node joins before its way in is collected;
  if joining fails, nothing is collected, and a feature the command turned
  on is turned off again.

### Your Keg account, and Keg Cloud for you (experimental, `accounts`)

**Signing in now lets this node act for you at Keg Cloud until you sign
out.** Handed the sign-in at its own socket, the node keeps it and, with
it, lists your instances, connects one and opens its console, as you
could with `keg cloud`. Signing out (`keg node account logout`, or `DELETE
/v1/account`) ends it at Keg's sign-in and forgets it; turning `accounts`
off forgets it. Either fails, and says so, where it could not be
forgotten.

**The node keeps your sign-in only while no one else has been let in to
it.** An invitation for another machine or a member's (`POST
/v1/node/invite` without `agent`), not withdrawn and not run out, is
someone who does what you do there, and so can read what the node keeps:
its files, its database, the key its vault is sealed with. While one is
outstanding the node keeps no sign-in, and the `keg` command on your
computer keeps it and does `keg cloud` itself, as with an older node.
Making such an invitation forgets a sign-in kept and ends it at Keg's
sign-in, and the answer says so (`said`, which `keg node invite`
prints). An agent's invitation does not count: an agent reaches no file of
the node's. An invitation counts until `keg node revoke` withdraws it or
its certificate runs out; one made before the node noted when it runs out
counts until it is withdrawn. An instance at Keg Cloud is made with an
invitation for Keg Cloud (`keg node invite keg-cloud`), and a team's
members are let in with members' invitations: it never keeps anyone's
sign-in.

- `GET /v1/account`: `{"signed_in", "user", "name", "email", "since",
  "listed", "cloud", "not_kept"?, "computer"?}`. `computer` (0.15.27,
  while someone is signed in) is what names this computer to Keg Cloud
  when a way in to an instance is asked for: sixteen hex digits the node
  made at random once and keeps, so that each computer of a person's has
  a way in of its own and asking again withdraws no other computer's.
  `cloud` is always said: true only
  while the node keeps a sign-in to act with. A node signed in before it
  kept one, or whose sign-in Keg's sign-in no longer takes, says false:
  the console then says "Sign in again to see your instances here" and
  shows `keg node account login`. `not_kept` says why it keeps none where that
  is for a reason of its own: `others_let_in`, and the console then says
  that the node has let others in and to use `keg cloud ls` and `keg
  cloud connect` on your computer, never to sign in again. Nothing secret
  is in it.
- Whose node it is is changed at the node alone. `PUT /v1/account` from
  anyone but a person at the node's own socket (the console, another
  machine) is taken only for the account that owns the node already: it
  says again who they are, and the sign-in kept for them is neither ended
  nor replaced; a token for anyone else, or any token where the node has
  no owner, is refused (`forbidden`). `DELETE /v1/account` is the person's
  at the node's own socket or the console's (Sign out); `PUT
  /v1/account/listing` the person's at the node's own socket alone. From
  another machine both are refused, and a member is refused all three, as
  before. `keg node account login` and the Mac app reach the node at its own
  socket, and are answered as before.
- `PUT /v1/account`, `{"token", "name"?, "refresh_token"?}`. The node
  checks `token` (RS256 against the sign-in's keys, the issuer, the
  program, the times) and keeps who it is for, as before. `refresh_token`
  (1 to 8192 printable ASCII characters, no spaces, or the whole sign-in
  is refused and nothing changed) is taken
  only from a person at the node's own socket: from the console, a
  service, a member, the read tier or another node it is ignored, and the
  node keeps nothing to act with (`cloud: false`). Kept, the sign-in is
  sealed in the vault as `keg/account`, which no one reads through the
  vault's API: not listed, not revealed, exported, imported, granted,
  removed or set (`not_found` or `invalid_request`), and both tokens are
  hidden from what the node writes out, as any sealed value is. Nothing
  of it is in the log, the events, an error or what is printed of it. A
  new sign-in ends the one kept before at Keg's sign-in (`POST
  /oauth/token/revoke`) and forgets it. Answers as `GET`, `cloud: true`
  where it was kept; with others let in, nothing is kept, `cloud: false`
  and `not_kept: "others_let_in"`. An older command sends no `refresh_token`, and is
  answered as before.
- `POST /v1/account/token`: `{"access_token", "expires_at", "user"}`. A
  person's at the node's own socket alone (`forbidden` to anyone else,
  the console too). Where the token runs out within 60 seconds, the node
  first refreshes it at the same sign-in, as the same program, the
  command does (`POST /oauth/token`, `grant_type=refresh_token`), one
  refresh at a time. What it is answered is checked as a sign-in is: a
  token signed by the sign-in, for the same account, and a refresh token
  of the same shape; the new refresh token replaces the old (where none
  is given, the old is kept). The sign-in's keys are fetched before the
  refresh token is spent, so that nothing is asked of anyone between the
  refresh and keeping what it gave. No console passes this route on: `keg
  ui` answers it 404 itself, and Keg Cloud's console refuses it. Refused (400 or 401), or answered with
  anything that does not check out, the node forgets the sign-in and says
  `signed_out` (401: "sign in again with `keg account login`"); not
  answered, `cloud_unavailable` (502), and the sign-in is kept.
- The two holders. A command that handed the node its refresh token, and
  was answered `cloud: true`, forgets its own copy and asks the node for
  a token from then on (`POST /v1/account/token`). With rotation, a
  refresh token is good once: two holders refreshing apart would each end
  the other's. One holder, refreshing one at a time, cannot. A command
  that was answered `cloud: false` (a node that is not its own, or an
  older one) keeps its refresh token and refreshes as it did. A token the
  node gives for another account than the one the command signed in as
  is refused.
- `GET /v1/cloud/instances`: Keg Cloud's `GET /api/instances`, asked with
  the kept sign-in, answered as `keg cloud ls --json` is: `{"instances":
  [{"name", "size", "region", "state", "address", "owner", "manage",
  "console", "connects", "publishes", "codes"}]}`, each text one printable
  line of 80 characters at most, each of the last five a boolean, and only
  what is there; an instance whose name is not a plain name is left out.
- `POST /v1/cloud/instances/NAME/connect`: what `keg cloud connect NAME`
  does, a person's at the node's own socket alone: it gives the node a way
  in to another machine, so the console served as a service, whose link
  anyone who holds it can use, is refused (`forbidden`, saying the command
  to run) and shows `keg cloud connect NAME` to copy; `keg ui --local` and
  the Mac app, which reach the node at its own socket, keep the button.
  An agent's too only where the person turned `agent-cloud-connect` on
  (experimental, off until then; turned on by name at the node's own
  socket, never by the console's service, from another machine or with
  `all`), and then on the node's own computer at its socket for agents
  (`keg cloud connect NAME` with an agent's credential asks it): never
  one that came from another machine, which the node's listener passes
  to a socket of its own that marks it, at a door, or started for a
  piece of work (`forbidden`, each). The node connects as the person
  whose sign-in it keeps, so only an instance Keg Cloud lets that person
  connect; the answer says nothing of the way in; a release to the
  environment it makes is applied or waits for a person by the
  instance's own policy; and the node is never put on Keg's private
  network for an agent, nor is `private-network` turned on: an instance
  reached only there, on a node not on it, is refused (`wrong_state`)
  before anything is collected, and is the person's to connect. The
  list and the console's link stay a person's.
  The same rules as the command: NAME a plain name (`invalid_request`); an
  environment or node of that name that is not the instance's is never
  replaced, and is refused (`wrong_state`) before anything is collected; a
  private instance is joined first (`private-network` turned on where it
  was off, and off again where joining fails), the address taken only
  where it is the instance's own. Answers `{"name", "said": [...]}`, what
  the command would have printed. The node keeps when the way in runs out
  (`cloud.expiries`) and, every five minutes while it keeps a sign-in,
  renews one running out within two days, only for an instance still
  connected here at its own address, never joining the network or turning
  it on; one no longer connected is forgotten.
- `POST /v1/cloud/instances/NAME/console`: `{"url"}`, only
  `https://console.runkeg.com/#t=` and 64 hex; anything else Keg Cloud
  names is refused.
- The instances and an instance's console are a person's, or the
  console's (a service with the `person` grant); connecting is the
  person's at the node's own socket alone. None is an agent's, a
  service's without the grant, a member's, the read tier's, a door's or a
  request from another node (`forbidden`). With others let in, each of
  these and `POST /v1/account/token` answer `forbidden`, "this node has let
  others in, so it does not keep your sign-in: use `keg cloud ls` and `keg
  cloud connect` on this computer", and a sign-in still kept from before
  is forgotten and ended. With no sign-in kept, or one Keg Cloud
  refuses, `signed_out` (401); Keg Cloud not answering, or answering past
  256 KiB, `cloud_unavailable` (502). Keg Cloud's errors are said in its
  own words, made one printable line. Off with `accounts`.
- The node asks `https://clerk.runkeg.com` and `https://cloud.runkeg.com`,
  public addresses only, each request within 20 seconds from its start to
  the last byte of its answer, so that a slow server holds up no refresh,
  sign-out, turning `accounts` off or the console for longer. The kept
  sign-in is ended at Keg's sign-in after it is forgotten, with nothing
  else waiting on that. A build for tests alone (never a release) may be
  started with `KEG_TEST_ACCOUNT_ISSUER` and `KEG_TEST_CLOUD`, `https://`
  or `http://127.0.0.1:` only; nothing a request says changes either.

### HTTP/2 and gRPC through the names

A service whose `keg.yaml` says `run.protocol: h2c` (its port speaks
HTTP/2 without TLS, as gRPC servers do, beside or instead of HTTP/1.1) is
reached with HTTP/2 by its names: with prior knowledge on `--names`, and
on `--names-tls` by ALPN `h2`. Nothing else is: a service that has not
said so, a container run by hand, the console and Keg's own services
(`*.svc`) answer HTTP/2 with `505` and are reached over HTTP/1.1 only, and
over TLS are offered only `http/1.1`, since a browser offered `h2` would
use it with any name.

Keg ends the caller's HTTP/2 and opens its own to the service, checking
every request before it is sent on:

- The first request's `:authority` chooses the service, by the rules
  `Host` follows over HTTP/1.1. Over TLS it must be the name the caller's
  certificate was asked for (SNI). Each certificate names one name, so a
  browser never shares one connection between two apps.
- Every later request on the connection must be for the same name. One for
  another app is answered `421 Misdirected Request` and sent nowhere, so
  one connection reaches one service, whatever a caller writes. A `host`
  header that disagrees with `:authority` is refused (`400`).
- `CONNECT`, plain or extended (a websocket over HTTP/2), is refused
  (`405`), as over HTTP/1.1: what a tunnel carries could not be checked.
- The caller has 30 seconds for its preface and first request's headers,
  however slowly they come; a connection is closed once nothing has been
  open on it for 5 minutes, counted from when its last request ended;
  headers are held to 32 KiB, as an HTTP/1.1 head is; a connection may have
  100 requests open and carry 10,000 in all (then `GOAWAY`, and the caller
  opens another); one request lives at most 15 minutes, as a TLS
  connection does, and is then reset; the node holds at most 256 such
  connections (one more is sent `GOAWAY` with `ENHANCE_YOUR_CALM`), of
  which one name may have 64; once it holds 192, only a name with fewer
  than 8 is let in. A connection past its name's share has its first
  request answered `503`. Every caller reaches the names from the node's
  loopback, so there is no cap by the caller's address. Over TLS
  the handshake has 15 seconds, and the TLS relay's own bounds hold (60
  seconds with nothing sent either way, 15 minutes in all), so a gRPC
  stream that is quiet for a minute is cut there; a client that sends
  keepalive pings keeps it.

A gRPC client dials `<app>.keg.localhost:<names port>` (grpc-go:
`passthrough:///` and insecure credentials, or TLS trusting
`keg system trust --print`). The app's own port (`localhost:<port>`) reaches it
as before.

Cookies are not kept apart by port: a cookie a page by
`desk.keg.localhost` sets on one node is sent to `desk.keg.localhost` on
every port of the computer, and so to another node's app of the same name.
Keg itself sets no cookie: the console keeps what opens it in the page's
`sessionStorage`, which is kept apart by port, and the realtime gateway
takes a session only as `Authorization: Bearer`. An app that keeps a
session in a cookie should not count on its name being its own when two
nodes run on one computer.

## Access: who is let in at Keg's doors (`/v1/access`)

Every route under `/v1/access` is the node's person's alone: the person at
the node's own socket, or the one service that stands in for them (the
console's, Keg Cloud's link to an instance). An agent, a service, a
connector or key let in at a door, and a member are refused with
`forbidden` (403); a member is refused before the route is read, as
`keg_api::member_may` lists none of these. The connector door's routes are
of the experimental `door`; the SSH door's of `ssh-door`; the rest are
there while either is on. A feature that is off is `experimental_off` (403).
The shapes are in `keg_api::access`.

| Route | What it does |
|---|---|
| `GET /v1/access` | Everyone let in, those that wait, and what each has (`AccessList`). |
| `GET /v1/access/NAME` | One identity by its name or id, and what it has (`IdentityShown`); `not_found` when there is none. |
| `POST /v1/access/approve`, `/dismiss` | Answer a connector that waits, by the code its page shows. |
| `GET /v1/access/door`; `POST /v1/access/name`, `/open`, `/close`, `/keep`, `/client-documents` | The connector door: its name, taking sign-ins for ten minutes, how long a running command keeps a workspace, client documents (`DoorState`). |
| `POST /v1/access/tokens` | A connector made by hand with a token, for a client that cannot sign in: `{"name", "days"?}` (1 to 366, default 90), answered `AccessTokenMade` once. |
| `POST /v1/access/keg-cloud` | Keg Cloud's identity for one of its accounts, below. |
| `POST /v1/access/keys` | A public key as an identity, for Keg's SSH door. |
| `POST /v1/access/NAME/revoke`, `/rename`, `/forget-redirect` | End an identity (its tokens at once, what it runs, its running workspaces), rename it, or take back a host it may be sent back to. |
| `GET`, `POST /v1/access/ssh`; `POST /v1/access/ssh/sessions/ID/end` | Keg's SSH door. |
| `POST /v1/access/previews` | Where previews are answered. |

### An identity for Keg Cloud (experimental, `door`)

Keg Cloud calls an instance's connector door for an agent signed in to
`https://mcp.runkeg.com/mcp` with the account's own door identity, never
with its own link. It asks the instance for that identity, through its
link (which counts as the node's person), with:

```
POST /v1/access/keg-cloud
{"account": "user_2abc", "label": "alex@example.com", "days": 30}
```

- `account`: `user_` and 1 to 64 ASCII letters and digits. A team's id
  (`org_…`) is refused: identities are per person.
- `label`: 1 to 40 characters on one line, with none that hide or turn
  text; trimmed. A new identity is named `LABEL via Keg Cloud`, with a
  number after it if that name is taken.
- `days`: 1 to 30; 30 when left out.

The answer, 200, is `AccessTokenMade`, the token shown this once:

```
{"identity": {"id": "id-…", "name": "alex@example.com via Keg Cloud",
              "kind": "connector", "state": "active", "approved": 1764806400,
              "limits": {"workspaces": 5},
              "says": {"name": "Keg Cloud", "redirect_host": "", "redirect_unknown": false}},
 "token": "keg_…", "expires": 1767398400, "url": "https://mcp.NAME.runkeg.dev/mcp"}
```

The identity is found again by `account` among those not revoked, never by
its name, which the person may change. Found, every token it had ends and
a new one is given: its id, its name and its workspaces stay. Not found
(none yet, or only revoked ones), a new one is made: a revoked one is
never brought back. The token is good at the door's own address (`url`)
and nowhere else, and is ended like any other with `keg access revoke`.
The event `access.keg_cloud_identity` says `{identity, account, made,
days}`, never the token.

Refused: `invalid_request` (400) for an account, label or days as above,
or a door with no name yet; `forbidden` (403) to anyone but the person or
the service that stands in for them; `experimental_off` (403) with `door`
off. A node from before this route answers `not_found` (404), `{"error":
{"code": "not_found", "message": "the Keg API has no route POST
/v1/access/keg-cloud"}}`, or `experimental_off` with both doors off;
`GET /v1/access/keg-cloud` is still an identity's name, as on any node.
## What is recorded today and read later

Keg's Rust TLS stack prefers hybrid X25519 and ML-KEM-768. This protects
the session key against recording today for decryption later, subject
to the assumptions of the negotiated algorithms. General clients can
still negotiate a classical group. The Cloud control plane requires TLS
1.3 with X25519MLKEM768 on both instance links, including over the private
network. An older endpoint without this group receives no request.

| Connection | Hybrid exchange | With whom |
|---|---|---|
| Node to node, and `keg` to a node (TLS 1.3, both certificates checked) | `X25519MLKEM768` | Any Keg from this release on, at both ends |
| Names over HTTPS, public services, previews, mail (`--names-tls`) | `X25519MLKEM768` | Browsers and clients that offer it (current Chrome, Firefox, Safari, curl with OpenSSL 3.5) |
| What the node asks of others: registries, model providers, the certificate authority, sign-in | `X25519MLKEM768` | Servers that offer it |
| The SSH door | `mlkem768x25519-sha256` | OpenSSH 9.9 and later |
| Cloud to instance and connector | `X25519MLKEM768` only | Keg 0.15.24 or later with a compatible TLS stack |
| Cloud deployment and unlock scripts | `mlkem768x25519-sha256` only | SSH connections made by those scripts |

Storage encryption is separate. Volume encryption protects locked storage.
It cannot prevent a privileged host operator from reading an unlocked volume.

What is not covered, and why:

- **Certificates and signatures** (the node's own authority, invitations,
  Let's Encrypt's certificates, SSH keys, sign-in tokens) are Ed25519,
  ECDSA and RSA. Forging one needs the quantum computer at the time of the
  connection, not later, and no public authority yet issues a certificate
  signed any other way.
- **The private network** (`private-network`) is WireGuard, whose exchange
  is X25519. What crosses it between nodes is Keg's own TLS inside it, and
  so has the hybrid exchange; what else is sent over it has not.
- **TLS 1.2** has no hybrid exchange. Keg answers it for old clients; a
  connection made with it is as it was.
- **A proxy in front of Keg** (a CDN, a load balancer) ends TLS itself, and
  the exchange with the visitor is its own.

## The app door's claim (`Keg-Claim`)

`POST {KEG_DOOR_URL}/v1/model/calls` takes an optional `Keg-Claim` header:
`v1.<thread>.<organization>.<0|1>.<expires>.<mac>`, as
`keg.thread_door_claim(thread, token)` returns it to the worker that holds
the thread (capability 021). `<0|1>` is whether the thread is a dry run,
`<expires>` seconds since 1970 (five minutes from when it was made), and
`<mac>` the HMAC-SHA256, in hex, of `keg-door-claim|<database>|` followed
by everything before the last dot, under a key the node puts in the app's
database (`keg.door_key`, readable by `<db>_keg` alone). The key is made
anew at each deploy; the door takes a claim signed with the key before it
for six minutes after, which is as long as such a claim can still be
good, so a step under way across a deploy is not refused. The node gives
the key to `psql` in the Postgres container as a setting of the
connection, in that process's environment, as it gives the role's
password: Keg's driver runs a command with arguments and an environment
and no input.

The door refuses with 403 `forbidden` a claim that is not of that shape,
whose MAC does not check for that app and environment's database, whose
time has passed or is more than six minutes off, or that is for another
thread or organization than the call's `Keg-Thread` or `Keg-Organization`
names. A call with a claim is counted for the claim's organization and
held to its ceiling where one is set; a dry run's is counted as an
evaluation. A call with no claim is counted under no organization:
`Keg-Organization` alone is never counted.

The `done` line's `usage` may carry `cached_input_tokens`: how many of
`input_tokens` the provider read from its cache.

## Hooks (`/.keg/hooks/<token>`)

At the node's own public name (`--public-domain`), on its TLS listener:
`POST https://<name>/.keg/hooks/<tag>.<secret>`, where `tag` is 16
lowercase hex (the node's HMAC of the app's database name, so it names
no app to anyone) and `secret` is 48 lowercase hex.

A node with no public name (a Mac's, say) takes the same deliveries on
its own names, over plain HTTP: `POST http://hooks.keg.localhost/.keg/hooks/<token>`
(on the names' port, which a Mac forwards to its own `localhost`), or at
any name that is none of Keg's, as a tunnel pointed at
`http://localhost:<names port>` sends. Never at an app's or a container's
name, whose paths are theirs; never on a node that has a public name.
Every sender there counts as one network, `127.0.0.1`'s. `keg app hooks`
says where its node takes them. The node:

Every count below is reserved when it is reached, under one lock: all
of a step's counts go up at once, or none does, and a refused request
moves no count.

1. Its sender's network is held to 120 a minute (`/24` for IPv4, `/48`
   for IPv6), looked at before anything is read or worked out; it pays
   one for each request not sent with POST, to an address that is no
   hook's, or forged, never for a verified delivery (a busy sender, such
   as GitHub, comes from a few networks).
2. The node looks, in memory, for the hash of the whole token among the
   addresses of the app its tag names. It knows every app's addresses and
   each hook's secret (the vault entry granted to the app's service in its
   environment under the hook's secret name), read again after every
   deploy, removal and write of the vault (what was read while one of
   those came is thrown away, and a delivery checked against what changed
   before it is written is answered 503), each minute, and again for one app at most each ten seconds when an address
   it does not know is asked for under that app's tag (an administrator
   may have just made one). They are read by one request at a time: the
   others answer from what was known, or, with nothing known, wait for
   that read. A read that fails keeps what was known; with nothing known,
   the request is answered 503, never 404. Nothing is read from a database or the vault
   for a request. An address that is not there is answered at once and
   pays only the node's count for such addresses (20,000 a minute, for
   everyone): no app's count is touched.
3. The signature is checked against the secret in memory (`github`,
   `stripe`, `slack`, `hmac-sha256`; `none` checks nothing). One that
   does not match pays that address's count of failures (60 a minute),
   which only someone who knows that address can reach.
4. A verified delivery pays its address's count (600 a minute) and its
   app's (1,200; a hook that checks nothing pays a count of its app's of
   its own, 600, so it takes nothing of signed senders), and then the
   database writes it once (`keg.hook_receive`): an event
   `keg.hook.<name>` of the address's organization, for its
   administrators, `from_outside: true`, unless the address or its app
   has taken its bytes for the day (`503` with `Retry-After: 3600`, and
   nothing written). It starts the hook's agent's thread unless the
   organization has had its threads from outside for the day. What the
   app says of these, and how long what was received is kept, is
   [`keg.inbound_limits`](../skills/keg/references/agents.md#what-arrives-from-outside-is-bounded).
   A body Postgres's JSON refuses (a `\u0000`, half a surrogate pair) is
   written as text.

Answers, JSON: `200 {"received": true}` (`"again": true` when it was
written before), `401` signature, `404 {"error": "there is nothing at
this address"}` for every address that is no hook's, `405` not POST
(with `Allow: POST`), `429` a budget, `503` the app cannot take it now
(no secret granted, or its database is down): senders retry. A body is at
most 4 MiB, read only once its head has passed the cheap checks (the
sender's rate, the address a hook's) and held as it arrives in the hooks'
own 64 MiB, of which one network or one address holds at most 16 MiB;
past that, `503`. `GET /v1/apps/{app}/hooks?env=`
is a person's (the node's socket, not an agent's): the hooks and the last
fifty deliveries, never a token or a secret.

## What uses what is shared, for a person

`GET /v1/uses` answers one `{env, service, uses}` for each service that has a
release, in the words of the keg.yaml of the release that runs: `needs.db`,
`needs.sqlite`, `needs.telemetry` and the rest of `needs`, `needs.secrets`,
`uses.data`, `uses.jobs` and the rest of `uses`, `people`, `schedule` and
`copies`. `uses` is left out where this Keg cannot read the release: that is
not known, and not nothing. `GET /v1/model/usage/month` answers `{month,
callers: [{caller, requests, input_tokens, output_tokens, spend_micro}]}`: what
each caller used since the month began, in UTC, the one that spent the most
first. Both are a person's to read. A Keg from before 0.15.47 answers both with
404; the day's use is still at `GET /v1/model/usage`.

`GET /v1/system/services` and `POST /v1/system/inspect` tell what a manifest
says for a person, `does`, `without` and `instead`, beside `manifest` and never
in it: a client from before them refuses a manifest that has a word it does not
know.

## Mail in (SMTP)

Off until a person gives the node a domain and turns it on
(`POST /v1/mail` `{"domain"}`, then `{"on": true, "port"?}`; in a Mac's
machine also `"on_a_mac": true`). `GET /v1/mail` says how it stands and
the last fifty refusals (when, from which network, why; never what was
sent). Both are a person's: the node's socket, not an agent's.

On, the node listens on `0.0.0.0:<port>` (25 by default) and takes mail
for one kind of address only: `<word>+<tag>.<secret>@<domain>`, where
`word` is an address an app declared (`keg.mail_address`), `tag` is the
16-hex tag of the app's database (as a hook's) and `secret` 24 lowercase
hex; only the SHA-256 of `<tag>.<secret>` is kept. It speaks ESMTP with
`SIZE 10485760`, `8BITMIME`, `ENHANCEDSTATUSCODES`, and `STARTTLS` only
where the node holds a certificate for the domain. No `PIPELINING`,
`AUTH`, `VRFY`, `EXPN`, `ETRN` or `BDAT` (`502`). It never relays, never
sends and never bounces: everything it will not take is refused while
the sender is connected.

- `RCPT` to another domain or with a source route: `550 5.7.1`. To an
  address at the domain that is no one's, however it is wrong: `550
  5.1.1 no such mailbox here`, the same words for every one. At most 5
  `RCPT` a message, taken or not (`452 4.5.3`).
- A line is at most 1,000 bytes with its CRLF (`500`, and the
  conversation ends); a command or a line of a message that does not end
  in CRLF, or holds a bare CR, is refused (`500` for a command; `554
  5.6.0` for the whole message, so nothing after a bare `\n.\n` is read as
  another message). Anything sent after `STARTTLS` before TLS begins ends
  the conversation (`501`).
- Until it names an address that is someone's, 20 commands and 15
  seconds a conversation; then at most 100 commands, 10 lines too long
  (`421 4.7.0`) and two minutes (every read waits at most what is left of
  it; past it, `421 4.4.2`, and the socket is shut a second later
  whatever is under way, a TLS handshake too), 30 seconds a line; 4
  conversations at once from one network (`door::wide`: `/24`, `/48`),
  64 in all (each may hold a 10 MiB message), placed before a thread is
  given to one. With every place held, a newcomer takes the place of the
  oldest conversation that has named no one's address for 5 seconds (its
  socket is shut); with none such, it is told `421 4.3.2` and the
  connection closed.
- Per minute, reserved all or none under one lock as hooks' are: 30
  messages from one network (`MAIL`, `421`), 2,000 recipients that are no
  one's for everyone (`421`), 60 messages to one address and 600 to one
  app (`452`).
- A message is at most 10 MiB as sent (`552 5.3.4`, read to its end
  first), its headers 64 KiB, 20 attachments. It is read whole by
  `mail-parser` (Keg reads no MIME); one it cannot read is `554 5.6.0`.
  The database writes it once (`keg.mail_receive`): an event
  `keg.mail.<word>` of the address's organization, for its
  administrators, `from_outside: true`, `sender: "unverified"` (no SPF or
  DKIM is checked) or, with the `mail-verdict` feature on, `sender` the
  node's verdict: SPF of the connecting address for the envelope
  sender's domain, each DKIM signature (the first five), DMARC of the
  From's domain, and `from_verified` (capability 029; the agents guide
  has its shape). Each DNS query waits 2 s at most and the whole verdict
  10 s, within the conversation's time; a message makes at most 64
  lookups; 30 verdicts a minute from one network and 600 in all; answers
  are kept for their TTL, an hour at most. What runs out is `temperror`,
  and the message is taken all the same. It is written with the envelope, eight headers (`from`, `to`, `cc`
  as lists of `{name, address}`; `in_reply_to`, `references` as lists of
  ids without `<>`; `subject`, `date`, `message_id` as text), the text (at
  most 16 KiB, its CRLFs read as LF, every other control and direction
  character written out) and the
  attachments listed; one of at most 4 MiB, and 8 MiB of a message's in all,
  is kept in `keg.mail_attachments`. A message is written once: the same
  bytes, received for the same address, are not written again while it
  is kept. `250 2.0.0 taken`; `451
  4.3.0` when the app cannot take it now, its addresses cannot be read
  now (at `RCPT`, never a `550`), or what the address was found against
  changed while it came; `452 4.3.1` when the address or its app has
  taken its bytes for the day (the sender tries again). The day's bytes,
  threads and keeping are as hooks' (`keg.inbound_limits`). A message is
  held as it arrives, once a recipient is taken, in mail's own 128 MiB, of
  which one network or one mailbox holds at most 32 MiB; past that, `451
  4.3.0` too.

`GET /v1/apps/{app}/mail?env=` is a person's: the addresses, how many
organizations have each, and the last fifty messages, never a token.

### Private transfers between environments

A local agent submits a receipt request using `POST /v1/services/transfer-review`.
The fields are service, from, to, release (the current source release number)
and sqlite (false for a deployment, true for a separate snapshot replacement).
The source must run on this node. A request does not contact the destination.
The node records an opaque ID, the exact request, source image digest, destination
binding and 15-minute expiry. At most 64 requests may wait.

Only the local owner can submit `POST /v1/services/transfer-apply` with the
whole receipt and, only for SQLite, a positive replace_release. The server
rechecks the source release and binding, then consumes the receipt before
the first external effect. On an uncertain response inspect the destination
before requesting again. A promotion sets run.public to false and preserves
the destination approval policy. It moves an image, never recompiles for
another architecture, and never transfers credentials or data as a side effect.

For a SQLite replacement the destination must run the same image digest
privately with SQLite enabled. The receiving node must support
`POST /v1/data/receive-sqlite`. A preflight without a snapshot must return
ready before a dump is made. The receiving node checks the target again
under its apply lock and uses the normal backup and restore procedure.
This operation replaces the target database, including any accounts and
sessions in it. It does not merge rows or follow later writes. Pause both
writers before the final snapshot and keep the old service isolated until
verification. Protect both nodes and their backup stores as production data.
Do not copy production data to a less trusted environment.
