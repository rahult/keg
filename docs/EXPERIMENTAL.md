# Experimental features

Some of what a Keg node has is still being tried. Each such feature is off
until a person turns it on, and off means off everywhere: the node refuses
its requests, whoever sends them, leaves its tools out of what the
assistant and a connected chat app are offered, runs none of its doors or
loops, and `keg --help`, the console and the Mac app leave out its
commands and pages.

```sh
keg settings experimental              # each feature, whether it is on, what is rough about it
keg settings experimental on accounts  # turn one on: a person's to do
keg settings experimental off accounts # turn it off: what it made is kept
keg settings experimental on all       # every one, each after what it needs; `off all` turns every one off
```

The console has them on its Settings page, under Experimental, with
Turn all on…; the Mac app in Settings, under Experimental,
with All Experimental Features at the top. An agent can read
which are on (`keg agents` says which are off) but cannot turn one on.

A refusal of one that is off says so, the same everywhere:

```
accounts is experimental and off on this node: a person turns it on with `keg settings experimental on accounts` or in Settings › Experimental
```

## The features

| Name | What it is | Needs |
| --- | --- | --- |
| `accounts` | Sign in to a Keg account in a browser (`keg account login`, or Sign In in the Mac app's settings), ask who is signed in (`keg account whoami`) and sign out. The node checks the sign-in itself, keeps who its owner is, and is listed with the account's other nodes at cloud.runkeg.com, which it tells every five minutes that it is there (its name, version and how many containers it has; nothing of what they are). The console and the Mac app show who is signed in. An account is optional, and nothing is allowed or refused by it yet. Also `keg cloud new [NAME]` and `keg cloud rm NAME`, which make and remove an instance of your own at Keg Cloud where it has turned that on for the account; `keg cloud ls` and `keg cloud connect NAME`, for an instance Keg Cloud runs for the account, whose way in is good for a week and asked for again by `keg up`; and `keg cloud adopt`, by which a node made for an account takes its owner once. **Signing in now lets this node act for you at Keg Cloud until you sign out:** `keg account login` hands the node the sign-in, which it keeps sealed in its vault, where no one can read it, and with which it lists your instances, connects one and opens its console, so that the console shows them however it is served (Cloud page, and the corner's Your instances). Signing out ends it at Keg's sign-in and forgets it, and fails, saying so, where it could not; turning `accounts` off forgets it. Connecting an instance is done at the node itself (`keg cloud connect NAME`, the Mac app, `keg ui --local`); the console served as a service shows the command. Who owns a node is changed at the node alone. **The node keeps your sign-in only while no one else has been let in to it:** while an invitation for another machine or a member's is outstanding (not withdrawn with `keg node revoke`, not run out), the node keeps none and the `keg` command on your computer keeps it instead, for `keg cloud ls` and `keg cloud connect` there; making one forgets a sign-in kept and ends it at Keg's sign-in, and `keg node invite` says so. An agent's invitation does not count. An instance at Keg Cloud, which Keg Cloud holds an invitation to, never keeps one. A node signed in before 0.15.16 keeps none: sign in again. Going back to 0.15.15 or older leaves the kept sign-in in the vault as an ordinary entry named `keg/account`, which that version lists and can reveal; sign out before going back (`keg account logout`), which removes it. See [KEG-CLOUD.md](KEG-CLOUD.md) and [PROTOCOL.md](PROTOCOL.md). | |
| `private-network` | Keg's private network (new in 0.15.15). Where Keg Cloud says an instance is on it, `keg cloud connect` turns this on, has the node join the network once, and the node then reaches that instance there first, and at its public address only when no connection can be made there. Tailscale's client is fetched from Tailscale, checked against the hash Keg Cloud gives before anything of it is unpacked or run, and run in userspace, refusing anything inbound and offering no proxy: nothing can dial the network through it but kegd, through its socket in a folder only root can open, and containers, agents' machines and `keg --node-url` have none of it. It keeps one port of its own open, for the network's own nodes, which answers nothing to anything else, and with shields up nothing to them either; on a Linux server that port is reachable from wherever the server's firewall lets it be. A renewal of an instance's way in before `keg up` never joins the network. Turned off, the node logs out, stops the client and forgets its state, which no other feature does: joining again takes `keg cloud connect`. See [PROTOCOL.md](PROTOCOL.md#kegs-private-network-experimental-private-network). | |
| `parts` | Workspace parts (new in 0.15.19): what a workspace has beside it, which its commands find in ordinary variables, added by a person (`keg workspace part NAME add valkey`) or an agent at the door (`parts`, `part_add`, `part_remove`). Built in: `sqlite` (the default database, below), `valkey` (a Redis-compatible cache, `REDIS_URL`), `postgres` (a recipe: a database and role of its own in a Postgres server the node runs for workspaces alone, `DATABASE_URL` and `PG*`), `nats` (NATS with JetStream, `NATS_URL`), `s3` (an S3-compatible store with a bucket `work`, `S3_ENDPOINT` and `AWS_*`), `otel` (OpenTelemetry traces, logs and metrics, sent over OTLP/HTTP and read back, `OTEL_*`: a slice of the node's shared telemetry, taking no slot), and two more recipes, `rest` (PostgREST over the workspace's Postgres, `REST_URL`) and `auth` (Supabase Auth, `AUTH_URL`); `propose` checks that a commit's keg.yaml asks for what they become once released. Released, `needs: { nats: true }`, `{ s3: true }` and `{ cache: true }` run the part `nats`, `s3` or `valkey` beside the service as a companion: one for each environment and service, walled, reached by that service's containers alone through a relay of the node's, with a password of its own made for it, and its data in a durable folder `SERVICE.NEED` in the node's one pool, kept until a person removes it (see [WORKSPACES.md](WORKSPACES.md#nats-s3-and-a-cache-beside-a-release-experimental-parts)). And stacks, each a list of parts added and removed in one call, all or nothing as far as their checks go: `web` (sqlite, s3, otel), `events` (sqlite, nats, otel) and `agent` (sqlite, nats, otel, s3), and the Postgres recipes listed below. A part of provider `container` is a container of its own, walled tighter than a workspace: reaching nothing, reached by its workspace alone on one port of the walled gateway; it starts and stops with the workspace, has memory of its own beside the workspace's (1024 MB at most for a workspace's parts together), and keeps its data on a small space of its own, counted against the workspace's folder. A person adds their own parts and stacks to the catalog (`keg part add FILE`). Adding or removing one leaves a running workspace running, with what runs in it; commands already running keep the environment they started with. Only a workspace started before `parts` was turned on is stopped and started again, once, the first time a part is added to it. Each workspace keeps eight ports of the walled gateway for its parts while it exists (one started while it was four keeps four until it is stopped and started again), held by the node while no part is on them; with `parts` on, no container is published on a port from 41000 to 48999 but a part. Shared services come with it: something the node keeps for many tenants, a slice each, reached only through the node's front, which knows each tenant by a token the node made and the address it comes from. The one built in is `telemetry`: the node decodes OTLP itself and keeps each tenant's traces, logs and metrics in files of its own (NDJSON, each hour gone by compacted to zstd Parquet, 7 days kept), and a tenant reads its own back with DuckDB SQL (`POST $OTEL_QUERY_URL/sql`), each query in a container made for it from the pinned official DuckDB image, seeing that tenant's folder alone, read-only, with no network, no root and DuckDB locked; nothing runs between queries. Two zones that never meet, `dev` for workspaces (64 MiB a day each) and `prod` for released services that say `needs: telemetry: otlp` (128 MiB a day each, a token that writes and never reads); together at most `KEG_TELEMETRY_MAX_MB` (1024 MiB) and no more than the node's one total for data leaves beside the services' folders and backups (it gives way first), a tenant giving up only its own oldest hours when it is reached, and each always keeping 8 MiB; bodies counted as their bytes arrive, at most 64 MiB on the node and 16 MiB a tenant; 4 queries at once, one kept for the person, tenants waiting their turn; a released service removed keeps what it sent for the person, and one made later under its name reads none of it. Read by a person with `keg telemetry sql|traces|logs|metrics` and `keg shared ls`, and by an agent with `service_telemetry` (which needs `service-tools` too) only where it may read the service's output. Turned off, a workspace with parts is stopped, and starts again without them until it is on, and the front refuses everything. Not in the console or the Mac app yet. See [WORKSPACES.md](WORKSPACES.md#parts-a-cache-a-database-a-stream-or-a-store-beside-a-workspace-experimental). | |
| `parts`: through a preview | A part reached through its app's preview (new after 0.15.21): `keg workspace preview site 3000 --part rest` (or `preview_open` with `part`) lets a browser a person let in to the app's preview call `rest` or `auth` at `/.keg-part/NAME/` on the same address. Only a part whose file says `exposable = true` (Keg's `rest` and `auth`). An agent may attach one to a private preview; through a public one a person does, and publishing says the part is public with it. Publishing names each part (`--parts rest,auth`). The node refuses a kept secret and any token for more than the anonymous or authenticated role wherever a request carries it, answers only the preview's own pages, sends the part no cookie, sets none back; no wall changes. With `parts` on every preview answers `/.keg-part/` itself; off, that path goes to the app as before. See [WORKSPACES.md](WORKSPACES.md#a-part-through-its-apps-preview-experimental-parts). | |
| `parts`: SQLite | SQLite as the default database (slice 2 of the lightweight defaults): the part `sqlite` (provider `local`: nothing runs, no slot; `SQLITE_PATH` and `DATA_DIR` in `/work/.keg-data`, kept out of git, and out of `propose`), and `needs.sqlite: true` in keg.yaml, a durable folder per environment and service at `/data` in the node's one pool for tenant data (one total, kernel-enforced, in two filesystems that grow as they are used: the pool, and the node's backups, which no release sees; each service's backups may hold three times its database, and the pool never grows into the room held for every service's next backup; `keg data pool --size`, `keg data ls`), kept across releases and rollbacks, removed only by a person (`keg data rm`). A release waits only where a person is involved and a migration would run against data kept there; a backup is taken before every migration. Daily backups, dumps and restores by Keg's own walled tool (`keg data backup|dump|restore --backup`). Stacks `web`, `events` and `agent` are SQLite first; the Postgres ones are recipes (`web-postgres`, `events-postgres`, `agent-postgres`, `data-postgres`, `backend-postgres`). Not in the console or the Mac app. See [WORKSPACES.md](WORKSPACES.md#sqlite-the-default-database-experimental-parts). | |
| `service-tools` | The door's tools for the one service a workspace is tied to, once released (new in 0.15.19): `service_status` (which release runs, from which commit, its container, its health check, its public address, what waits or failed since), `service_logs` (its last lines, only where an agent may read a service's output: an environment of this node that applies an agent's release by itself, and a service given no secret, database or app's bindings; elsewhere it says why), `service_telemetry` (DuckDB SQL over the traces, logs and metrics it sent, where its keg.yaml says `needs: telemetry: otlp`, by the same rule as `service_logs`, fenced as data; needs `parts` on too), `service_changes` (its last 10 change sets and why each waits or did not go through; a failed release's output only by its first line) and `service_rollback` (asks to go back to an earlier release, as an agent's release: it waits for a person wherever an agent's would, and an agent cannot approve it). No tool takes a service's name, and an environment of another node is refused. Not in the console or the Mac app. See [WORKSPACES.md](WORKSPACES.md#after-a-release-experimental). | |
| `evals` | Evaluation in a workspace (new in 0.15.19): a project says how its own suite runs (`evals:` in its keg.yaml: `run`, a command; `pass`, the share of cases that must pass; `timeout`, up to 1,800 seconds). An agent at the door runs it on the repository's last commit, the tree clean (`eval_run`), as a run of the workspace's, given `KEG_EVAL_OUT`, a file to write one JSON line a case to; the node keeps each run's cases for that commit (1,000 cases, 4 KiB a line, 256 KiB at most, refused past them; names and notes cut and stripped) and says what newly fails, passes, appeared or went (`eval_results`, `keg workspace evals NAME`). With `needs.evals: true`, `propose` refuses a commit with no passed run of its own in that workspace; off, `needs.evals: true` is refused as before. A change set proposed from a commit that was run carries one line saying who ran it and how it went, where you approve. The suite is the agent's own program: the node records its results and cannot vouch for them, so the line is for you to weigh and changes nothing about who approves. Where the workspace has `otel` (`parts`), each run that ends is also rows of the SQL view `evals` beside its traces. See [WORKSPACES.md](WORKSPACES.md#evaluations-experimental). | |
| `agent-cloud-connect` | An agent connects your Keg Cloud instance (new in 0.15.26): an agent working on the node's own computer runs `keg cloud connect NAME` itself, and the node connects the instance as the person signed in to it, so the agent can go on to `keg up --env NAME`. Keg Cloud answers only for an instance that person may connect; the agent is told what was done and nothing of the way in; a release there is applied or waits by the instance's own policy. Turned on by name, by the person at a terminal on the node's own computer: never by the console served as a service, from another machine, or with `all` (which leaves it off and says so). While it is on, anything on that computer that can use the node's socket for agents, which every user of the computer can, can have an instance of the person's connected there. An agent never has the node join Keg's private network or turn `private-network` on: an instance reached only there is the person's to connect the first time. Never an agent from another machine, one at the door, or one started for a piece of work. | `accounts` |
| `glances` | How busy each node is, at a glance (new in 0.15.27): under each node and Keg Cloud instance in the Mac app's and the console's lists, its processor, memory and disk as short bars (orange from 75%, red from 90%), and its processor over the last hour as a line. A node keeps the last hour of its own a minute at a time (`GET /v1/usage` says it as `recent`, and a member may read it) and says it to Keg Cloud with what it already says every five minutes; an instance's figures are what its node last said there, faded when it is away. The iPhone app has its own switch, under Account › Experimental. | |
| `guests` | Guests on a host (new in 0.15.29): a Linux host runs Ubuntu virtual machines of its own, each with its own cores, memory and disk: `keg guest create`, `start`, `stop`, `resize`, `rm` and `ls` (`v1/guests`). The host promises its cores up to three times over, keeps 4 GB of memory for itself and 256 MB beside each running guest, and gives guests nine tenths of its disk at most. A person's, not an agent's. Needs Linux with `/dev/kvm` and `qemu-utils`, and the node run as root on cgroup v2. In this release a guest has no network. | |
| `account-runs` | What runs here, in your account's list (new in 0.15.29; needs `accounts`): with what the node already tells Keg Cloud every five minutes, it names its services (with their environment) and its containers (with their image) and says whether each is running, the first 40 of each, running ones first. Keg for iPhone and iPad then opens a computer in the account's list to its services and containers, to read only: Keg Cloud is given no way in to the node. Keg Cloud keeps the names until the node next says; turned off, the next telling names nothing and Keg Cloud forgets them. Nothing of a container's variables, files, ports or logs is said. | |

Not experimental, and always on: the vault itself (entries, and grants to
an app's or a work's service, since 0.13.0), Keg's own model gateway that
the assistant, works and apps use, and Chat Completions at a work's door.

`keg settings experimental` says what is known to be rough about each,
and the release it came in.

## Part of Keg since 0.15.14

These were experimental and are not: they are on on every node from
0.15.14, with nothing to turn, and their commands, pages and tools are
there for everyone. None of them does anything until it is used: a door
answers once it is given a name, mail once an app has an address, a
service is public only where its definition says so.

| Name | What it is |
| --- | --- |
| `workspaces` | Workspaces: lasting, walled machines to build in |
| `door` | The connector door, for ChatGPT, Claude or Grok |
| `previews` | Previews of what a workspace serves |
| `workspace-git` | Git remotes, pushes and a project in a workspace |
| `ssh-door` | The SSH door to a workspace |
| `setup-server` | `keg setup server`'s checklist |
| `model-gateway` | Model providers of your own, OpenAI- and Anthropic-shaped endpoints at an app's and a work's door, and the model for a workspace |
| `vault` | The vault's uses for what you run by hand: `keg run --secret`, a Compose file's external secrets, a build's secrets, `keg login`, and `keg vault show`, `export`, `import`, `stale` and `restart` |
| `mail` | Mail in, to an app's addresses |
| `mail-verdict` | A verdict on each mailed message's sender (SPF, DKIM, DMARC), written with its event |
| `hooks` | Webhooks in, to an app |
| `org-tools` | An organisation's own tools, run walled for it |
| `member-roles` | A member of an app's organisation holds more than one role, as an administrator grants them |
| `app-check` | `keg app check`: a person runs a project's check, with a database and a fake model of its own, outside a piece of work |
| `self-host` | A list of open source apps to run on your own node (Vaultwarden, AFFiNE, Memos and four more to begin with), each installed with one press and opened at a name of its own. Registries add more; a recipe of your own is installed the same way. `keg selfhost`, and Self-host in the Mac app and the console (Containers mode). See [SELF-HOST.md](SELF-HOST.md). |
| `public-services` | A deployed service with `run.port` gets public HTTPS by default on Keg Cloud. Set `run.public: false` to keep it private. A self-hosted node requires `--public-domain` and an explicit `run.public: true`. Anyone can reach a public service. The service handles its own authentication. |
| `remote-builds` | `keg up` to an environment on another node whose processor is not this one's (an Apple silicon Mac to an x86 server) sends the folder there, and that node builds it and deploys it: the same command, the same keg.yaml. What the folder's `.dockerignore` leaves out is not sent. With the same processor it is built here and the image sent, as before. On at both nodes. |

One exception: a node where a person had turned one of them **off**
keeps it off. Becoming part of Keg does not turn back on what someone
turned off (a door they shut, a service they took back from the world,
roles they withdrew by turning member roles off). It stays in that
node's `keg settings experimental` list, off, until a person turns it on;
then it is part of Keg there as anywhere.

`keg settings experimental on NAME` for one of these says it is part of
Keg, and changes nothing, so that a script or an instance's first start
written for an earlier release goes on working; `off` is refused. A node
before 0.15.14 still lists them, each off until turned on there, and the
command line, the console and the Mac app go by what the node says.

Two more were experimental and are now ordinary settings, each off until
a person turns it on and kept as each node had it: how a Mac's VM sleeps.

```sh
keg settings sleep                 # both, and whether each is on
keg settings sleep quiet on        # the VM sleeps while its containers are quiet
keg settings sleep deep on         # the VM is powered off while nothing runs
```

- **quiet** (was `quiet-sleep`): the VM sleeps after its idle minute even
  with containers running, when none has used the processor in that
  minute; a connection to any of them wakes it. A container that does
  something on a timer of its own does it late. Signed in to a Keg
  account, the VM is also woken for about a second, at most every five
  minutes, to tell Keg Cloud it is there.
- **deep** (was `deep-sleep`): the VM is powered off after its idle minute
  when nothing runs at all, and holds none of the Mac's memory; the next
  command starts it again in about a quarter of a second. What was only
  in its memory is gone at the next start. Powered off, it tells Keg
  Cloud nothing, and is shown there as away.

They are in the Mac app's Settings, under General, and on the console's
Settings page. `GET` and `PUT /v1/system/settings` carry them as
`quiet_sleep` and `deep_sleep`.

## Turning one on and off

- Turned off, a feature stops and keeps what it made. Turned on again, it
  is as it was. `private-network` is the exception: off, the node leaves
  the network and keeps nothing of it but the client's programs.
- A feature that needs another is turned on only once that one is, and
  turning one off turns off what needs it too, and says so.

## How a feature stops being experimental

Every new feature is experimental from its first commit, and graduates in
the release after the one it came in, once it has had real use and has no
flaky tests: it is taken out of the list in `crates/kegd/src/experimental.rs`
(and its commands and pages out of the lists in `crates/keg/src/experimental.rs`,
the console and the Mac app). A feature that is not fully tested, or has a
flaky test, stays experimental whatever its age. Each release's notes say
what is experimental and what graduated.
