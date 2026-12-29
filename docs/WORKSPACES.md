# Workspaces, and the connector door

Workspaces and the connector door are experimental: off until a person
turns them on, with `keg settings experimental on workspaces` and then
`on door` (and `on previews`, `on workspace-git`, `on ssh-door` for those).
See [EXPERIMENTAL.md](EXPERIMENTAL.md).

A workspace is a lasting Linux machine on your own server, for an agent
in a chat to build and run code in. You add your Keg node to the Claude
or ChatGPT app, or to Grok or Claude Code, as a connector; the agent then
makes a workspace, writes files in it, runs commands and reads what they
print. Nothing else can reach it, and it can reach nothing of yours.

This is for one person, the owner of the node. There are no accounts.

## What a workspace is

- A container of its own, run as an ordinary user (not root) with no
  capability, with memory, processes and CPU held to limits.
- A folder, `/work`, of a fixed size, that is **kept** when the workspace
  stops. Everything outside `/work` goes at each stop: install tools under
  `/work`, or install them again.
- It reaches the public internet (to fetch packages) and nothing private:
  not the server, not another workspace, not your network.
- It looks names up by the DNS server the server itself uses, never by a
  public one of Keg's choosing: the server asks for it, at `127.0.0.11`
  in the workspace. It is told only of the internet. A name with an
  address of a private network (`localtest.me`, which is 127.0.0.1, among
  them) is not found, nor is one that ends in `.internal`, `.local` or the
  like, and IPv6 addresses are left out. What Keg cannot tell from its
  address is told: a text record, say, that your network's DNS server
  gives for a name without one. When the DNS server does not answer, the
  lookup fails and Keg's log names it. A workspace that looks up names
  without pause is held to 200 a second, after the first 500.
- It stops by itself after thirty idle minutes and starts again at the
  next call. A command left running (`run_start`) keeps it up, for two
  hours unless you say otherwise.

`keg workspace ls|show|new|stop|start|rm|limits|share` are yours as the
node's person, and show every workspace whoever made it.

## Setting it up

The connector door is served by the node's public front door, so the node
must have a public name. Claude connects to port 443 and no other.

1. **Two names that point at the server.** The node's public name, say
   `apps.example.com`, which what you share is served under, and a name
   of its own for the door under it, say `keg.apps.example.com`. Give
   each an `A` (and `AAAA`) record to the server. The door is never at
   the public name itself, and nothing is shared at the door's name: a
   page served under a name must not be able to reach a cookie of the
   door's.
2. **Open ports 443 and 80 to the world**, and nothing else for this.
   Port 80 is only for the certificate authority's check and to send
   browsers on to HTTPS. Keep the node's API port and every other port
   shut.
3. **Start the node with its public name:**

   ```
   kegd --public-domain apps.example.com --public-tls 0.0.0.0:443 --public-http 0.0.0.0:80
   ```

   The certificate is got from Let's Encrypt the first time the name is
   used, and renewed.
4. **Name the door**, by its own name under the node's:

   ```
   keg access name keg.apps.example.com
   keg access door
   ```

   `keg access door` prints the address to type into an app:
   `https://keg.apps.example.com/mcp`.

## Setting up a server, from nothing

The four steps above, and everything around them, as one command that
looks and says: `keg system setup server`. This is the whole road, from a
fresh Ubuntu or Debian server you are root on and a domain you own.

1. **DNS.** Give the server's public address to a name and to every
   name under it: an `A` record for `keg.example.com` and a wildcard
   record for `*.keg.example.com` (and `AAAA` if the server has IPv6).
   The node's public name is `keg.example.com`; the connector door
   takes `mcp.keg.example.com`, and every app you share is a name under
   it too. A wildcard record covers all of them.

   Previews (optional) need **a second domain of your own** that shares
   no parent with `keg.example.com`: not `pv.keg.example.com`, and not
   `keg-previews.example.com` either, but say `keg-previews.example.net`,
   with a wildcard record `*.keg-previews.example.net` for the same
   address. A preview is `web--site.keg-previews.example.net`. A
   preview's page is a workspace's, whoever wrote it; under the node's
   own name it could set cookies for the door and every shared app, and
   its requests to them would count as the same site. Some DNS
   providers' wildcards cover one level only: `keg system setup server` tries a
   preview's own name and says.
2. **Install Keg** on the server:

   ```
   sudo Scripts/install-linux.sh
   ```

   It installs `keg`, `kegd`, `keg-agent` and `keg-sshd`, and a systemd
   unit of Keg's own, `kegd.service`.
3. **Run the checklist**, as root, on the server itself:

   ```
   sudo keg system setup server --domain keg.example.com
   ```

   It prints a line for each thing it looked at, each with a name that
   never changes, a state (`ok`, `to do`, `cannot tell` or `wrong`) and
   one sentence. Where something is Keg's own to change, it shows the
   exact change and asks before making it:

   | It may do, each asked first | What that is |
   |---|---|
   | Write `/etc/systemd/system/kegd.service.d/10-keg-public.conf` and restart `kegd` | The node's public name, added to Keg's own unit's start line. What runs keeps running. Removing the file and restarting puts it back. |
   | `keg access name mcp.keg.example.com` | The connector door's name (`--door` for another). |
   | `keg access previews keg-previews.example.net` | Where previews are answered: only with `--previews keg-previews.example.net`, or the domain you type when it asks. Left off otherwise; never made up from the node's name. |
   | `keg pull` of the image a workspace is made from | So that the first workspace does not wait for it. |
   | `useradd --system --no-create-home --shell /usr/sbin/nologin keg-sshd` | Only where the SSH door is on: a user of its own for the door's helper. The one thing made outside Keg's folders. |

   `--yes` does each without asking, still showing it. `--check` looks
   only, changes nothing, and ends with 1 while anything is left to do
   or wrong, for a script. `--json` prints the checklist for a program.

   It never edits the server's firewall, never touches a unit that is
   not Keg's, and never stops what holds a port: it says what holds it.
4. **Open the firewall** yourself, for what the checklist names and
   nothing else. With `ufw`:

   ```
   sudo ufw allow 443/tcp && sudo ufw allow 80/tcp
   sudo ufw allow 2222/tcp     # only if you turn the SSH door on
   ```

5. **Run it again** until every line is `ok` or `cannot tell`. A
   certificate is asked for as soon as the door has a name that leads
   here; it takes a minute. The last lines try the door from the node
   as an app would: its discovery page over TLS by name, with a
   certificate that verifies; `/mcp` refusing a caller with no token and
   saying where to sign in; anything else an empty 404.
6. **Let an app in**, as the next section says: `keg access open`, add
   `https://mcp.keg.example.com/mcp` in the app, and approve the code
   it shows.
7. **To shut it all:** `keg access close` ends new sign-ins (the door
   is shut to them unless you opened it, for ten minutes at a time);
   `keg access revoke NAME` ends one app or key at once, with what it
   had running; `keg access ssh off` ends the SSH door. Removing the
   firewall rules shuts the server to the world whatever Keg does.

The lines, by name:

| Line | What it looks at |
|---|---|
| `node.public-domain` | Whether the node was started with a public name. |
| `dns.domain`, `dns.door`, `dns.previews` | Whether each name leads to this server. Behind something that passes connections on, the server has only private addresses and says it cannot tell. |
| `ports.https`, `ports.http`, `ports.ssh` | That Keg listens there and nothing else does; what holds the port otherwise. |
| `firewall.open` | Never read: the ports to open, said. |
| `firewall.shut` | What of Keg's, or a database, a Kubernetes API or a Docker API, listens on an address other machines can reach. |
| `certificate.authority`, `certificate.door` | The account with the certificate authority, and the door's certificate. |
| `door.name`, `door.previews` | The names of the connector door and of previews. Previews off is fine; previews asked for under a domain that shares a parent with the node's public name are wrong; previews turned off as the node started (they were under its name) are to do, with why. `dns.previews` is looked at only once previews have a domain. |
| `workspace.image` | That the image a workspace is made from is here, held to its contents. |
| `ssh.door`, `ssh.user` | The SSH door, off unless you turned it on, and its helper's user. |
| `selftest.discovery`, `selftest.mcp`, `selftest.elsewhere` | The door, tried from the node as an app would try it. |

The console's Access page shows the same checklist, read only, on a
Linux node whose door has no name yet.

### What is open to the internet, and what is not

| | Open to the world | Why |
|---|---|---|
| TCP 443 | Yes | The connector door, previews, and what you share: HTTPS by name. Everything not a door's own path is an empty 404. |
| TCP 80 | Yes | The certificate authority's check, and sending browsers on to HTTPS. Nothing is served on it. |
| TCP 2222 (or the port you set) | Only if you turn the SSH door on | `ssh` into a workspace, by a key you added. No login to the server. |
| The node's API (its socket; `--listen` if you gave it) | No | Everything a person can do. `--listen` is for a network you trust, never the internet. |
| The door apps on this node reach their model at | No | On the node and its own bridge alone. |
| The model gateway, and every app's Postgres | No | Containers on the node's own network. |
| The Kubernetes API (6443) | No | On the node's loopback; reach it through SSH to the server. |
| The Docker-compatible socket | No | A file on the server. |
| The names router (127.0.0.1:7380 and :7443) | No | For this server alone. |
| A workspace | Never directly | Reached only through Keg's doors; it reaches the public internet and nothing of the server. |

`keg system setup server` checks the "No" rows from the node's own side: it
reads what listens on the server and says, as `wrong`, anything of
these that listens on an address other machines can reach. Whether the
firewall lets the world through to it, only a look from outside tells.

## Letting an app in

The door is **shut to new sign-ins** until you open it, and shuts again
by itself after ten minutes. Apps you have already let in go on working
whether it is open or not. To anyone else the door looks the same open
or shut, short of a sign-in that would wait for you: an app may register
either way (that lets nobody in), and a sign-in begins only while it is
open. Each sign-in has a page of its own, and a page shows only its own
code; at most three sign-ins wait from one network.

**Apps sign in by registering.** Claude, ChatGPT, Claude Code and Grok
each register themselves with the door when they connect. Some of them
can instead name themselves by the address of a document (a "client
document") that the door would fetch from claude.ai or chatgpt.com.
That is **off** unless you turn it on (`keg access door
--client-documents on`): with it off, the node never fetches an address
a stranger chose, and every app still signs in by registering. With it
on, documents are fetched within tight limits, and only the addresses
the apps' own documentation names have places kept for them.

1. `keg access open`
2. Add the connector in the app (below). The app sends your browser to a
   page of the node's that shows a six-digit **code** and waits. The
   page asks for nothing: there is no password to type, and nothing on it
   to press.
3. Let that code in from a place you already trust:

   ```
   keg access approve 482193 --name "Claude on my phone"
   ```

   or in the console under Needs you. The page then goes on by itself.
4. `keg access close` if you are done before the ten minutes are up.

Read what `keg needs` says before you approve. It names the **host the
app asks to be sent back to**, and what the app says it is. The name is
only what the app says; the host is where whoever signs in is sent. Keg
knows the hosts Claude and ChatGPT use. For any other host it says so in
capitals, and the approval needs a second yes:

```
keg access approve 482193 --unknown-redirect
```

Say that only if the host is the app's own. Grok's is not documented by
xAI, so expect to be asked this the first time you add Grok; read the
host it shows.

### When more than one waits

While the door is open anyone who can reach it can ask, so more than one
may wait at once. Each has a code of its own, and only the app you began
with shows you yours.

```
keg access ls --waiting    # each: its code, how long ago it asked, from which address,
                           # where it asks to be sent back to, what it says it is
keg access dismiss 771024  # turn one away; its page says it was not let in
```

`keg access approve` prints which one it let in: the address it asked
from, when, and what it said it was. A code that is not one that waits
is told how many wait and never which codes they wait with; five wrong
answers end those that wait, and each app then asks again. Turning one
away with a code that does not wait ends nothing.

### The same app, signing in again

An app that signs in again (a new phone, a reinstall, a sign-in that
ended) is, unless you say otherwise, a **new identity** with no
workspaces. To give it the workspaces an identity already has, let it in
**as** that identity:

```
keg access approve 482193 --as "Claude on my phone"
```

Keg first says what that does and does nothing: which connector it is,
which workspaces it will have, and that every sign-in the identity has
now ends at once, so that one app holds it and not two. Say yes to that
with `--yes`:

```
keg access approve 482193 --as "Claude on my phone" --yes
```

The identity keeps its name, its workspaces and what runs in them. Only
a connector that is still let in can be joined: not a key, and not one
you revoked.

A host Keg does not know that you said yes to (`--unknown-redirect`) is
kept for that identity and that client alone. Its later sign-ins, let in
**as** it, need the code and no second yes; a new identity, or another
client naming the same host, is asked again. `keg access show NAME` lists
what an identity keeps, and `keg access forget-redirect NAME HOST` takes
one back.

### Claude (web, desktop, then the phone)

On claude.ai or Claude Desktop: Customize > Connectors > Add > Custom >
Web. Give it a name and the address `https://keg.apps.example.com/mcp`, and
sign in when asked. A connector added there is used from the iOS and
Android apps too. Any plan; the Free plan has one custom connector.

### Claude Code

```
claude mcp add --transport http keg https://keg.apps.example.com/mcp
```

then `/mcp` in a session (or `claude mcp login keg`); a browser opens on
the page with the code.

### ChatGPT

For Keg Cloud, use **`https://mcp.runkeg.com/mcp`** with OAuth and
[choose a machine](https://cloud.runkeg.com/connect). The account
connector supports existing Keg Cloud machines and available monthly
plans.

For direct pairing to a single node, open sign-ins first as described
above and use the node's own address.

On chatgpt.com (the web only): Plugins > + > "Add custom MCP server";
give it a name, the address and OAuth. OpenAI's help centre gives tools
that change things only to Business and Enterprise/Edu workspaces; on
other plans ChatGPT may offer the read tools alone. ChatGPT asks you
before each call of a tool that changes something.

### Grok

At grok.com/connectors: New Connector > Custom, the address, then the
sign-in. Expect the second yes described above.

### An API, or a script

Grok's and OpenAI's APIs run no sign-in: they are handed a token. Make
one by hand; it is shown once and is good for ninety days unless you say:

```
keg access token "Grok through its API" --days 30
```

Pass it as the `authorization` of the API's `mcp` tool, with the door's
address as `server_url`.

## Seeing and ending what you let in

```
keg access ls                     # who is let in, what each has, when each was last used
keg access show "Claude on my phone"
keg access revoke "Claude on my phone"
keg workspace show site           # and what was lately run in it
```

Revoking ends that identity's tokens at once, ends what it is running,
and stops its workspaces. Their folders are kept, yours to remove with
`keg workspace rm`. A client that registered itself is forgotten when the
last identity it let in is revoked, and those that let no one in are
forgotten when the door closes, with the codes that waited.

An identity named "… via Keg Cloud" is an agent signed in through Keg
Cloud (`https://mcp.runkeg.com/mcp`, experimental): Keg Cloud made it for
one Keg account and calls the door with it for that account's agents.
It is ended with `keg access revoke` like any other; Keg Cloud then
forgets its token, and makes a new identity only when that account's
agent asks for the instance again.

### In the console

`keg ui` has two pages for this: **Access**, Let in, and **Work**,
Workspaces.

**Access** shows the door (its address, whether it takes sign-ins, with
Open for ten minutes and Shut now), those that wait, and everyone let in
with what each has: its workspaces, how many run, commands left running,
a token made by hand and how long it is good for, and any host you let it
keep. From there you rename, revoke, make a token by hand (shown once),
and take a kept host back.

To let a waiting connector in you **type the code its page shows**. The
console lists who waits, from which address, and what each says it is,
and never shows a code or fills one in: that the code you read in the app
matches is how you know the request is the one you began. A code that is
not this request's is refused in the page and is not a wrong answer.
Letting it in as an identity there already is shows what that does first,
and is done on a second press. Needs you shows the same requests.

**Workspaces** lists every workspace with its owner, whether it runs, how
much its folder holds and when it was last used; one opens to its image,
limits, what is left running, and what was lately run in it: the
program, its words with what may be a secret hidden, who ran it and how
it ended. What a command printed is never kept, so it is not shown. You
stop, start and remove a workspace there, change its limits, and set the
limits of those made from now on. How much of its folder a workspace has
used is shown where the node knows it.

## What an agent at the door can do

These tools, and no others (with `parts` on, also `parts`, `part_add` and `part_remove`: see Parts, below):

| Tools | For |
|---|---|
| `workspace_new`, `workspace_list`, `workspace_show`, `workspace_stop`, `workspace_remove` | Its own workspaces, up to five at once |
| `files_write`, `files_read`, `files_list`, `files_search`, `files_patch` | Text files in a workspace's folder |
| `run`, `run_output` | A command, and the rest of what it printed |
| `run_start`, `run_status`, `run_stop` | A command that keeps going, such as a dev server |
| `preview_open`, `preview_list`, `preview_close` | A private address for a port a server in the workspace listens on |
| `preview_fetch` | Check a workspace server before opening a preview. Returns the status, selected headers and the start of the body. |
| `preview_ask_public` | Asking you to make a preview public; asking changes nothing |
| `git_status`, `git_diff`, `git_log`, `git_commit`, `git_branch` | Version control in the workspace's repository |
| `git_push`, `git_fetch`, `git_pull` | A repository elsewhere, only one you gave the workspace, with the key you granted for it |
| `propose` | A release built from the workspace's last commit, for the one service you tied it to; it waits for you wherever an agent's release does |
| `needs` | What it asked for that waits for you: its proposals, its askings for a public preview |
| `service_status`, `service_logs`, `service_telemetry`, `service_changes`, `service_rollback` | The one service you tied the workspace to, once released (experimental, `service-tools`): see [After a release](#after-a-release-experimental) |
| `eval_run`, `eval_results` | The project's own evaluation suite, run on a commit and its results kept (experimental, `evals`): see [Evaluations](#evaluations-experimental) |
| `check_run` | The project's own checks, run by Keg on a clean copy of the last commit (experimental, `commit-checks`): see [Checks Keg runs](#checks-keg-runs-experimental) |

A reply is at most 30,000 characters and says how to read the rest. `run`
waits thirty seconds for a command (up to 120 if asked); one that takes
longer is not stopped: the reply names it, and `run_status` follows it.
A command that builds may have to wait for its turn: the reply says so, it
begins by itself, and `run_stop` takes it out of the line.

A command goes on when Keg restarts, as it does for an update, but its
answer is lost. The same command given again within half an hour of the
restart is answered with how the first one went, and is not run a second
time; given once more, it is run. `run_status` without a run lists the
app's newest runs in the workspace. `keg workspace run` does the same for
you.

## What it cannot do

- Anything that is a person's: approving or confirming, the vault,
  grants, installing a service, limits, letting another app in. None of
  it is reachable from the door at all.
- See, start, stop or learn the name of a workspace that is not its own.
  Another's is refused in the words a missing one is.
- Choose a workspace's image, or change its limits.
- Reach the server, another workspace or a private network from inside a
  workspace.

What it **can** do, and you should know: a workspace reaches the public
internet and `run` runs anything, so whatever is in a workspace can be
sent anywhere. Keep nothing in a workspace that must not leave it. And
what a tool returns (a file, a command's output, a page it fetched) is
read by the model, which may hold your other connectors too; treat an
app's "always allow" as convenience, not as safety. Keg's rules above
hold with every call approved.

## Limits

- Each identity: five workspaces at once.
- Each workspace: `keg workspace limits` shows and sets the node's
  defaults (folder size, memory, processes, idle minutes, a command's
  longest time).
- A new workspace, part of one or extension is made only where the disk
  has room for all it may write, beside what everything already there may
  still write (after a restart too). What is there already goes on where
  the disk has less than that: only the new one is refused, saying what
  holds the room.
- `keg access keep MINUTES`: how long a command left running keeps its
  workspace from being stopped for being idle.
- At the door, before anyone is let in: a few connections and 120
  requests a minute for each address, a request of at most 256 KiB sent
  within twenty seconds, five registrations and five sign-in attempts for
  each address in ten minutes.

## Known limits

- On a server where Keg makes its walls with `nft` (because it has no
  `iptables`), a firewall of another program that drops forwarded
  traffic (firewalld, or Docker's own nftables rules) also drops what
  walled containers send through the server: what a workspace or a part
  was allowed, and the internet. Keg allows that traffic in its own
  table, and an allow there cannot undo a drop in another table. Where
  `iptables` is installed Keg uses it, and Docker's usual `FORWARD`
  policy of DROP is then no trouble: Keg's allow is in that same chain.

## Git, a repository elsewhere, and its key

An agent commits in its workspace with `git_commit` (and can run any
`git` command with `run`: the repository is its own). A commit is by
whoever the repository says; where it says nobody, by the connector as
you named it, at `<workspace>@workspace.keg.invalid`, an address that is
nobody's. What it gives a git tool is checked before anything runs: a
branch's name is letters, digits and `. _ - /`; a path is inside the
folder; nothing may begin with `-`. Anything else is refused, and an
agent that needs more uses `run`.

A workspace pushes **nowhere** until you give it a repository and a key:

```
keg vault set shop/deploy < deploy-key          # a private key, or a token for https
keg workspace remote site add origin git@github.com:me/site.git --key shop/deploy
```

For an `ssh` address the second command adds nothing the first time: it
asks the host for its key from inside the workspace and prints the
fingerprints. Compare one with what the host's own keeper publishes (for
GitHub, GitLab and the like, their documentation), not with what the
command printed, and run it again with `--host-key SHA256:…` (or give
the key whole, `--host-key 'ssh-ed25519 AAAA…'`, and the host is asked
nothing). From then on a push or fetch accepts that host only with that
key. `https://` takes a token and needs no host key.

What you should know before you grant one:

- **A workspace granted a key can use that key for as long as it is
  granted.** The node hands the key to the one `git` command that needs
  it, in a file that exists for that command and is removed after; it is
  in no event, no reply, no record and no variable. That command reads
  none of the settings the workspace wrote (its repository's, its
  user's): it runs in a repository of the node's own making, goes to the
  address you gave and no other, and answers a question for a name and
  password only when the question is about that host. But whatever runs
  in the workspace runs as the same user, and could read the key while
  a push is under way. Treat the grant as giving the workspace the key.
- So give it a key that opens one repository and nothing else: a
  **deploy key**, or a token scoped to that repository.
- A push sends one branch to the same name and overwrites nothing;
  `--allow-force` on `remote add` lets pushes from that workspace
  overwrite, if you mean it. Tags are not pushed.
- `keg workspace remote site rm origin` takes the repository and the
  grant away at once; a push under way is ended by stopping the
  workspace. Revoking the connector ends it too. `keg vault ls` shows
  the grant: "the workspace site, for its repository at github.com".

`keg workspace new site --from git@github.com:me/site.git --key
shop/deploy --host-key SHA256:…` makes a workspace from a repository
that is not public, with that repository as its `origin`.

## Proposing a release from a workspace

`keg workspace project site shop` says the one service the workspace
`site` may release: the `service:` of the `keg.yaml` at the top of its
repository must be `shop`, and a commit for any other service is
refused. A workspace tied to nothing proposes nothing.

`propose` then takes the workspace's **last commit** (what is not
committed is not in it, and the reply says so), which the node reads out
itself: git packs the commit in the workspace, the node takes that one
file, lays it out where only the node can touch it, and builds from
there. Nothing is built from outside the commit, through a link or
otherwise. The release is an **agent's**, by Keg's existing rules:

- it runs by itself only where the environment applies an agent's
  release by itself (`local`, unless you changed that);
- anywhere else it is a change set that waits for you, in Needs you,
  `keg needs` and `keg service changes`, marked "proposed from the workspace
  site by the connector Claude on my phone (commit 1a2b3c4d5e6f)";
- it is handed no vault entry without your approval: an agent's release
  that needs a secret waits for you even where others apply by
  themselves.

The agent's `needs` lists what it asked for that still waits. It cannot
approve anything.

**What its parts become.** With parts on, `propose` reads the
workspace's parts against the commit's `keg.yaml`: a part whose
`[hosted]` says what it becomes once released (postgres: `needs = { db
= true }`) must be asked for there, or nothing is proposed and the
answer gives the very lines to add (`needs:` / `  db: true`, or for an
app `uses: [data]`). A `keg.yaml` that asks for a database the
workspace has no part for is no matter. Each of the stack `agent`'s parts
has one: `sqlite` becomes `needs.sqlite` (a durable folder), `nats`,
`s3` and `valkey` become `needs.nats`, `needs.s3` and `needs.cache` (a
companion beside the release, see [NATS, S3 and a cache beside a
release](#nats-s3-and-a-cache-beside-a-release-experimental-parts)),
and `otel` becomes `needs.telemetry: otlp`. A part with no counterpart
once released (`rest` and `auth`, for now) is named in the answer, which
says the release will not have it. A release that needs a database still
waits for you, as an agent's always has.

**What it has beside it.** The answer to a `propose` ends with the lines
of its change set on what the release has beside it, as you see them in
`keg service changes`: `new: a durable folder for ENV/SERVICE …` (or `keeps its
durable folder …`), and `… of its own comes with it`, `It keeps its …` or
`It loses its …` for each companion. Nothing else of the change
set is said there.

## Work given to one agent (experimental)

With `work-in-workspaces` on, you give a piece of work to one agent you let
in at a door, and it does it in a workspace of its own:

```sh
keg settings experimental on blueprints
keg settings experimental on work-in-workspaces
keg work new --title "Prices with tax" --brief "Show each price with tax." --for "NAME"
```

`keg access ls` has the names. Keg makes the workspace `for-work-N` and says
so; tell the agent that name, since Keg does not call it.

What the agent does there:

1. `work_next` with `workspace: "for-work-N"`. It says what to make, and puts
   the project's commits in `/work`, on the branch `keg/work-N`.
2. It works and commits on that branch.
3. `work_report` with `stage: "build"` and, in `text`, what it did.

What Keg does then:

- It takes in the commits of `keg/work-N` and nothing else: not what is not
  committed, not another branch, not history that does not build on what the
  agent was given. Such a report is refused, and says why.
- It runs the project's checks in another place, where the workspace is not,
  then builds the service and tries it.
- It asks you. One yes merges the commits, with their history, and releases
  what was tried. A no goes back to the agent with your note, which its next
  `work_next` tells it.

What stays shut:

- The project is never in the workspace. One file with the commits of the
  branch the work began from is, to be read and not written.
- Another agent cannot take the work, and the workspace is not shared. What
  was made before you sent the work back does not answer the new round: the
  agent asks `work_next` again first.
- `propose` is refused there, as the release comes from the work.
- The workspace is not removed while the work is under way. After that it
  stays until you or the agent remove it, and counts among the agent's own.

At most 1 GiB goes in, packed, with the whole history of that branch. At most
32 MB comes out at once. If you end the agent's access, stop the work or go on
with it by hand. Turned off again, the work waits where it is.

## Work of Keg's own agent (experimental)

With `work-in-workspaces` on, Keg's own agent makes the work you begin from
then on in a workspace too. Work begun before goes on as it began, and so does
work you do yourself with `keg work do`.

- Each round has the workspace `for-work-N`, which `keg workspace ls` shows
  while it is there. It is Keg's, and counts among nobody's. Once what was made
  is taken in, Keg removes it. If the round was ended before that, it is kept,
  stopped, and the next round goes on in it. If the computer went down in the
  middle, the round begins anew.
- In it are the commits of the work's branch and of the branch it goes into,
  and, to read at `/keg`, what you handed the work and Keg's guides. The agent
  is user 1000 there. It reaches the internet, and its model through a door of
  the round, under the work's own allowance; the model's key is not there. From
  there it does not reach the project's folder, this computer or what runs on it.
- Pi is put in an image of its own, made on this computer from the work's image
  the first time that is used. That image needs `npm`, or Pi already in it.
- A round has 2 processors, 4 GB of memory and 10 GB of disk (`keg workspace
  limits` changes the last two). Where the disk has no room for that much, the
  round fails and says so. What it downloads is gone after it.
- The project's checks run in a machine made for each, with the committed files
  alone: not what the agent installed. **They run the agent's code before your
  yes, on this computer's network, as all checks do.** That holds for a check
  the agent runs itself in a round (`keg-check`) too, and it reads what that
  prints: so it can reach this computer's network by way of a check.
- An image without a user 1000, or made to run as another user (root, say), is
  not used for a workspace. The agent then works in a machine, on this
  computer's network, as with the feature off, and `keg work show` says why.

If you go back to 0.15.43, a round that was under way fails there, with the
work's branch as it was. `keg work retry` takes it up once you are back on this
version; there it fails again.

## After a release (experimental)

With `service-tools` turned on (`keg settings experimental on
service-tools`), an agent at the door also sees what became of what it
proposed, and can ask to go back. Four tools, each about the **one
service you tied the workspace to** and nothing else: none takes a
service's name, so no other can be named. Each takes the workspace and
an environment (`local` when not given), which must be one of this
node's; one on another node is refused, in plain words. A workspace
tied to nothing is told that a release ties it.

- `service_status`: which release runs, from which of the workspace's
  commits (through a rollback, the release it went back to), when it was
  made, whether its container runs or exited and with what code, whether
  its health check answers now (one it can ask: HTTP or gRPC), its public
  address if published, and one line each for
  what waits for you and for what failed or was refused since it was
  applied. A crash or a failed run is told by its exit code, with nothing
  the service printed, not even the name of its error. No secret and no
  value of its environment is said.
- `service_logs`: the last lines (100, or as many as asked, 500 at most
  and within the 30,000 characters of a reply) the running release
  printed, fenced as data, not instructions. **Only where Keg already lets
  an agent read a service's output**: an environment of this node that
  applies an agent's release by itself (policy `auto`), and a release
  given no secret and no database. The door refuses one given an app's
  bindings besides. Anywhere else the answer says why (the environment
  waits for a person; or the service is given secrets, a database or an
  app's bindings, and what it prints may show them) and that you read it
  in the console or with `keg logs ENV-SERVICE`.
- `service_telemetry`: runs `sql`, DuckDB SQL over the views `spans`,
  `logs` and `metrics` (and `evals`, empty for a release), on what the service sent over OpenTelemetry (a
  keg.yaml with `needs: telemetry: otlp`, see "Telemetry, once
  released"), by exactly the rule of `service_logs`, and answers its rows
  fenced as data, at most 256 KiB of them; a query that fails is answered
  with what DuckDB said, fenced too. Each fence's lines carry a mark made
  for that answer alone, which what the service sent cannot know. 10 asks
  a minute. Needs `parts` on as well.
- `service_changes`: the last 10 change sets of the service in the
  environment, newest first: each one's release, whether it waits, was
  applied, failed, was rejected or superseded, who decided (the
  environment's policy, or a person), when, and why it waits or did not
  go through. What a failed release printed is yours to read: the agent
  is told its first line, as on the agent socket.
- `service_rollback`: asks to go back to the release that ran before the
  one running now, or to release `to`, one that ran in that environment.
  It is proposed as an agent's release is, through the same path as
  `keg service rollback`: it runs by itself only where an agent's release would
  (and not where the release needs a secret or a database), keeps who
  made the release it goes back to, and anywhere else waits for you, in
  Needs you, `keg needs` and the agent's `needs`, marked "rollback to
  release N, asked for from the workspace site by the connector ...".
  The agent cannot approve it. A rollback is a new release of what ran
  before, with a number of its own.

## Evaluations (experimental)

With `evals` turned on (`keg settings experimental on evals`), a project
says how its own evaluation suite runs, an agent at the door runs it on a
commit, and the node keeps the results of each run for that commit. Keg
prescribes no framework: the suite is any command.

In the project's `keg.yaml`:

```yaml
evals:
  run: node evals.js     # a shell command, run in the repository's folder
  pass: 0.9              # optional: the share of cases that must pass (1 when not given)
  timeout: 600           # optional: seconds it may run, 1 to 1800 (600 when not given)
needs:
  evals: true            # optional: propose needs a passed run of the commit
```

Neither key is needed, and a `keg.yaml` with neither reads as before.
`evals.run` is at most 4,096 bytes; a `pass` outside 0 to 1, a `timeout`
past 1,800 seconds, an empty `run` and `needs.evals: true` without
`evals:` are refused, saying which. `needs.evals` is `true` or `false`.
Where `evals` is off, a `keg.yaml` that says `needs.evals: true` is
refused by `keg up` and `propose` (`needs.evals is not available on this
node`), as before; `evals:` alone is accepted and does nothing.

**The file format.** The command is run with `KEG_EVAL_OUT` set to a file
of its own, outside the repository (`/tmp/keg-evals/RUN.jsonl`). It
writes one JSON object a line, one line a case:

```json
{"name": "checkout-total", "pass": false, "score": 0.4, "note": "expected 5, got 6"}
```

`name` (text) and `pass` (true or false) are needed; `score` (a number
from 0 to 1) and `note` (text) are not; other keys are ignored, and so
are blank lines. A suite that writes no line is one case, `the suite`,
passed if it ended with 0. With cases, how it ended is recorded and does
not decide. A run passes when the share of cases that passed is at least
`pass`.

Limits, refused past them, never cut: 1,000 cases, 4,096 bytes a line,
256 KiB in all, each case's name its own. A line that is not a JSON
object, a `pass` that is not true or false, a `score` outside 0 to 1, a
file that is a link (or in a folder that is one) or not a plain file:
the run's results are refused, with words saying which line and why, it
keeps none of them, and it counts as not passed. What is kept is cut: a
name to 120 characters, a note to 300, each on one line, with control
characters and those that are not seen or turn the text taken out. The
file is read by a fixed script inside the workspace, as the workspace's
own user, never opened by the node, and removed once read.

An example suite, Node 18 or later and no packages: it asks the app the
workspace runs (on port 3000) for a total, and asks the model, through
the variables a workspace given the model has (see [Giving a workspace
the model](#giving-a-workspace-the-model)), a question it checks loosely:

```js
// evals.js: run by `node evals.js`, cases to KEG_EVAL_OUT
const fs = require("fs");
const out = (name, pass, note) => fs.appendFileSync(process.env.KEG_EVAL_OUT, JSON.stringify({ name, pass, note }) + "\n");
const json = (r) => (r.ok ? r.json() : Promise.reject(new Error(`status ${r.status}`)));
(async () => {
  const total = await fetch("http://localhost:3000/api/total?items=2,3").then(json).then((b) => b.total, (e) => String(e));
  out("checkout-total", total === 5, `total ${total}`);
  const said = await fetch(`${process.env.OPENAI_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: process.env.EVAL_MODEL || "gpt-5.6-luna", messages: [{ role: "user", content: "Capital of France, one word?" }] }),
  }).then(json).then((b) => b.choices[0].message.content, (e) => String(e));
  out("model-capital", /paris/i.test(said), said.slice(0, 100));
})();
```

**The tools.**

- `eval_run` (`workspace`, and `repo`, the repository's folder, `.` when
  not given): the repository's tree must be clean at its last commit (as
  `git_status` would say: nothing changed and nothing untracked), so that
  the results belong to that commit; else it is refused, saying how many
  files differ. The suite is the one in the commit's own `keg.yaml`. It
  runs as a run of the workspace's (`run_output` reads what it printed),
  in the repository's folder, given what any command there is given (the
  model's variables, the parts' variables) and `KEG_EVAL_OUT`, and is
  ended past its `timeout` (by `timeout` where the workspace's image has
  it, else by the node the next time it looks). The tool waits a minute
  for it. The answer says whether it passed, how many of how many, the
  failed cases' names and notes (20 at most), and how it differs from the
  workspace's run before in the same folder: what newly fails, newly
  passes, is new, or went. A suite still running after the minute runs on,
  and `eval_results` says how it ended once it has: so does the next
  `eval_run` and `propose`. One run at a time in a workspace.
- `eval_results` (`workspace`, and `commit`, its id or first 7 or more
  hex digits): the last 10 runs, newest first (commit, when, who, how many
  passed, whether it passed), and the cases of the newest run, or of the
  newest on that commit, with the same differences. It changes nothing in
  the workspace, but for writing down how a run that ended since went,
  and stopping one 30 seconds past its time.

Every name and note an agent is shown is marked as what the suite wrote:
data, not instructions. A workspace keeps its last 50 runs; they go when it
is removed. Keg keeps them as evidence of the agent's own, apart from what Keg
found by running a check itself, and never counts them as that. Runs an older
Keg wrote down are listed with them. An older Keg put back shows only its own.
You read them with `keg workspace evals NAME`.

**Read with SQL, beside the traces.** Where the workspace also has the
part `otel` (see "Telemetry" under [Parts](#parts-a-cache-a-database-a-stream-or-a-store-beside-a-workspace-experimental)),
each run that ends is also written, by the node, as rows of the view
`evals` in the workspace's slice of the node's shared telemetry: a case
a row, or one row for a run that reported none (refused, or ended). Its
columns:

- `time` (when the run ended) and `start_time` (when it began), UTC;
- `workspace`, `service` (the service the workspace was tied to, or
  NULL), `repo`, `commit_id` (the whole commit), `run_id` (the run
  `run_output` reads), `ran_by` (`the agent NAME` or `the node's
  person`);
- `state` (`done`, `refused` or `ended`), `run_passed` (the run passed,
  as a whole), `exit_code`, `duration_ms` (the run's, from start to end:
  a suite says no case's own);
- `name`, `passed`, `score` (NULL when the suite gave none) and `note`:
  the case. A run's one row has `name` NULL, `passed` false and `note`
  saying why.

The rows are made from what the node recorded of the run, never from
anything else the workspace sends: at most 1,000 a run, a name at most
120 characters, a note 300, every other text 200 (a commit 64), each on
one line. No tenant may write to `evals` (`/v1/evals` is not a path of
the front). They are kept, counted, compacted and trimmed as the rest of
the workspace's telemetry (7 days, its own oldest hours given up first
when the node's telemetry is full), and they go with `otel`. What holds
`needs.evals` and what `eval_results` reads is still the node's own
record: the rows are a copy to query. Where they cannot be kept (no
room, an error), the run is as it would be without them, and the
node's log and the `workspace.evaluated` event say why
(`telemetry_not_kept`; `telemetry_rows` says how many were kept). Without
`otel`, or with `evals` off, nothing is written.

```sql
-- the cases that newly fail on a commit, against the one before
SELECT n.name, n.note FROM evals n JOIN evals b USING (name)
  WHERE n.commit_id = 'NEW' AND b.commit_id = 'OLD' AND b.passed AND NOT n.passed
-- the slowest requests while a run went
SELECT name, duration_ms FROM spans WHERE start_time BETWEEN
  (SELECT min(start_time) FROM evals WHERE run_id = 'RUN') AND
  (SELECT max(time) FROM evals WHERE run_id = 'RUN')
  ORDER BY duration_ms DESC LIMIT 10
```

The node's person reads every workspace's with `keg service telemetry sql
"SELECT tenant, commit_id, count(*) FILTER (NOT passed) FROM evals GROUP
BY ALL"`. `service_telemetry` has the view too, empty: a release runs no
suite.

**The gate.** With `needs.evals: true` in the commit's `keg.yaml`,
`propose` refuses a commit that has no passed run recorded for exactly
that commit in that workspace, saying to run `eval_run`, that its last
run is still running, or which cases failed. A run of another commit, or
in another workspace, does not count.

**What you see where you approve.** A change set proposed from a commit
that was run in the workspace (with `needs.evals` or without) carries one
line saying who ran it and how it went, beside the rest of what it says:

```
evaluated in the workspace site by the agent Claude, its own run, which the node records and cannot vouch for: 9 of 10 passed (0.9 needed), failed (as the suite named them): checkout-total
```

It is in the change set's summary: in the console's Changes and Needs
you, under the change set in `keg service changes --env ENV` and `keg needs`, and
in `GET /v1/changesets?env=ENV`. A commit never run carries no line.

**What it is not.** The suite is the agent's own program, run in its own
workspace, which it controls: it could write any result it likes. The
node records what it reported and when; it cannot vouch for it. So the
line is information for you to weigh, not a control: nothing is approved,
applied or held to a different policy because a suite passed, and an
agent still cannot approve anything. `needs.evals` holds an agent to
having run and committed a suite that reports a pass, which keeps an
honest agent honest about its own checks; it does not prove the release
works. What Keg runs itself, and can vouch for having run, is the
project's checks: see below.

## Checks Keg runs (experimental)

With `commit-checks` turned on (`keg settings experimental on
commit-checks`), Keg itself runs a project's checks on a workspace's
last commit, and a proposal shows how they came out. They are the same
`checks:` a piece of work is held to:

```yaml
checks:
  - name: unit
    run: npm ci && npm test   # installs what it needs: the copy is clean
    timeout: 300              # seconds; 600 when not said, 3,600 at most
  - name: answers
    run: node evals.js        # writes its cases to KEG_EVAL_OUT
    pass: 0.9                 # optional: the share of cases that must pass
```

**A check with a score.** Without `pass`, how the command ends decides, as
always. With `pass`, Keg sets `KEG_EVAL_OUT` to a file and reads the cases the
command writes there, in the format of [Evaluations](#evaluations-experimental):
the check passes when at least that share of them passed, however the command
ended. If it writes no case, how it ended decides, and Keg says so. A list past
the limits there, or one that cannot be read, is never a pass: the check counts
as one that could not be run. `pass` works the same wherever a check runs.
Lowering `pass` or taking it out is a changed check: the project's own still
judges.

Let the command also exit with 1 when it falls short. Keg up to 0.15.42 does not
know `pass`: it says nothing of it and judges by the exit code alone, also when
you go back to it.

**Running them.** An agent calls `check_run` (`workspace`, `repo`, and
`env`, `local` when not given). Keg packs the last commit, lays it out
in a folder of its own, and runs each check in a container made for it and
removed after, on a copy of that commit and nothing else. The container has
the workspace's image. The call waits up to a minute; called again it says
how they went, and begins nothing twice. With `again: true` they are run
again. One workspace's checks run at a time, two workspaces' at once on a
computer, and at most 20 checks to a commit.

**What the service needs, in a check.** The copy is clean: it has none of the
workspace's parts. With `needs: true` (and `parts` on), a check is given what
the `keg.yaml` says under `needs:` or `uses:`, made for that run and thrown
away after:

```yaml
needs: { db: true, cache: true, nats: true }
checks:
  - { name: e2e, run: "npm ci && npm run e2e", needs: true }
evals: { run: node evals.js, needs: true }   # the suite may ask too
```

- The variables are the ones a release is given: `DATABASE_URL` and `PG*`,
  `REDIS_URL`, `NATS_URL`, `S3_ENDPOINT` and `AWS_*`, `SQLITE_PATH` and
  `DATA_DIR`, `OTEL_*`. Each thing is empty, and reached by that check alone.
- Nothing real is among it. A secret the service needs is there under its name
  with a made-up value, and telemetry is taken and dropped.
- `run.env`, `PORT` and `KEG_SERVICE` are as `keg.yaml` has them, and
  `KEG_ENV` is `check`.
- Two checks have such things at once on a computer; a third waits. The memory
  it all may use is counted first: where there is too little, none of it is
  started and the check says how much it lacked.
- It is the same wherever the check runs: here, at a piece of work's gate, on
  a joined machine, and with `keg app check`. It is only for a check that asks.

A check that failed and did not ask, of a service that needs something, is
told so by `check_run` and `propose`. A word in a check that Keg does not know
is named. **A Keg up to 0.15.42 knows neither**: it says nothing of `needs` in
a check and runs it without, also when you go back to it. Under `evals:` it
does not know the word either, and says so: it refuses such a `keg.yaml`, and
a release that waits with one. What runs already goes on.

**Whose checks.** The commit is held to the checks of the release that runs
in `env`, as they are there. One the commit adds or changes is run beside
them and named so, and one it removes is run all the same. An agent cannot
pass by loosening the check it fails.

**What `propose` asks.** Every check a commit is held to has been run by
Keg on the very files being released. Which commit it is, is what git
said inside the workspace, whose agent controls that git; so Keg goes
by a digest it takes of the files itself. Then:

| | An environment where a person approves | One that applies an agent's release by itself |
|---|---|---|
| Not run | refused, saying to call `check_run` | the same |
| All passed | proposed | proposed, and applied |
| One failed, or could not be run | proposed, and says so | refused |

A release promoted from one environment to another is held to the same, by
the checks of where it goes.

**What you see where you approve.** `keg service changes` prints a line beside the rest of what it
says of the release:

```
checked by Keg: on a clean copy of the commit, "unit" passed (47 passed and 0 failed, as printed; evidence 12, after failing once on the same files)
```

Nothing a check printed is in them but the two counts, and a check's name,
which is whoever wrote keg.yaml's, is in quotation marks. You read each run
with `keg workspace checks NAME`. Each is kept as evidence; of a service's
commits, the last 200, and of each check of a release that waits the last
result and the last failure.

The decision itself (`keg decisions`, the console, the apps) lists each check
with what came of it: passed, failed, or could not run, found by "Keg's
checks". It names a check as not run only where there is no result for these
very files. A release promoted from this one, or gone back to, keeps them. One
that Keg could not run is never shown as passed.

#### What a joined machine found

With `machine-link` on too, what a joined machine found by running a check at
the same commit (`keg node check PROJECT CHECK --commit C --folder FOLDER` on
this computer) is shown in the decision, by that machine's name. It is
kept as evidence, the last 200 of a project. **It counts for nothing until you say
so for that machine: `keg node proof NAME`**; `--off` takes that back, and a
machine that joins anew has it no more. Then it counts where all of this holds,
and the decision says what does not:

- the commit is the one the release comes from;
- the files are the same. This computer works that out itself, from the folder
  you name with `--folder` (or `--source`), and asks neither the machine nor
  the workspace. Without a folder it is not known;
- the check is the same, by a digest of it as the machine read it. A machine
  with a Keg from before 0.15.43 says none.

Where it counts and Keg has no result of its own, a pass stands in for one: the
commit may be proposed without `check_run`, and is applied where an agent's
release runs by itself. **So name only a machine you would trust with that.** It
never makes good a check that Keg ran and that failed, and a failure there holds the
commit as one here does. A standing yes takes none of it. A run that was
refused or cut off found nothing out, and is only in `keg node jobs`.

**What it is not.** Keg vouches for which files were checked, what
command ran and how it ended. The tests are still the project's, and an
agent may write weak ones: a pass says no more than they test. A check that
needs `services` or `model: real` runs only at a piece of work's gate; here
it counts as not passed.

**The suite under `evals:`** is run by Keg as one more check, named `evals`,
with its `pass` and its `timeout`, and a commit is held to it as to the others.
It runs on the clean copy: a suite that asks an app running in the workspace, or
the model, finds neither there and fails. If yours does, let it start what it
needs, or list a check named `evals` of your own: that one is run instead. Only
a workspace's commit is checked so. The gate of a piece of work, `keg app
check`, a standing yes and a joined machine run `checks:` alone. `eval_run` goes
on running the suite in the workspace, by the agent, and what `needs.evals` asks
for is still such a run.

## What is recorded

`keg system events` shows each sign-in, approval and revocation, each workspace
made, started, stopped and removed, each file written (its path and size,
never its contents), each commit, push, fetch and pull made through the
git tools (to which remote, which branch, how it ended; never the key),
each remote given and taken away, each release proposed, each session at the SSH door
(whose key, which workspace, from where, for how long; never what was
typed or printed) and each port forwarded through one, and each command (who, where, its program, its exit,
and its words with what may be a secret hidden: best effort, not a
transcript). No token, code or key is ever recorded; the node keeps only
their hashes.

## Previews: looking at what a workspace serves

A preview gives one port of a workspace a private https address of its
own, so that you can open what an agent built in your browser. The
workspace's wall is not opened: the node connects to the workspace, and
the workspace still reaches nothing of the node.

Set it up once. Previews are answered under a domain of your own that
shares no parent with the node's public name. Beside a node at
`keg.example.com`:

```
keg access previews keg-previews.example.net
```

In your DNS, every name under it must lead to the node: a wildcard
record, `*.keg-previews.example.net`. Each preview gets a certificate of
its own as it is opened. Keg refuses a domain that is the node's public
name, under it, over it, or beside it under the same parent
(`pv.keg.example.com`, `keg-previews.example.com`): a preview's page
could otherwise set a cookie for the node's name, which the connector
door and every shared app are sent, and its requests to them would be
same-site, so their `SameSite` cookies would go with them. Keg takes a
name's site as its last two parts, or three under a country's suffix of
two (`example.co.uk`); it does not carry the Public Suffix List, so a
domain under a private suffix such as `duckdns.org` is refused beside
another under it. `keg access previews off` leaves previews off.

A node set up before this, with previews under its own name, has them
turned off as it starts: every preview is closed, and the log, `keg
access`, `keg access previews` and `keg system setup server` say why and what
to do, until you give previews a domain of their own or turn them off.

Every preview is under the one previews domain, so one preview's page is
same-site with another's. A preview answers a request another
preview's page sends only when it is a person following a link; the
browser says which (`Sec-Fetch-Site`). The connector door, for its
part, refuses what a page of another site posts to it.

A preview's address is `https://<name>--<workspace>.keg-previews.example.net`.
You open one with `keg workspace preview site 3000` (or `--name web`), in
the console, or the agent does with `preview_open`. The server in the
workspace must listen on `0.0.0.0`, not only on `localhost`.

### Isolated previews on Keg Cloud

Open the link Keg returns in a new tab. On `getkeg.dev` it looks like
`https://web---site.one.getkeg.dev`. The third hyphen gives the preview
a fresh browser origin. If an old link uses two hyphens, close and reopen
the preview and approve the new address. Custom preview domains retain
the usual proxy and naming rules.

Serve a bundled HTML build. For example, with Vite, run the project's
build and serve the output folder on the preview port. Keep JavaScript
in one bundle, include stylesheets and images directly in the HTML, and
inline fonts and CSS images as data URLs. Relative `fetch("/api")` reads
work on that preview. Keg fetches the page and assets with a limit of
16 MiB and 256 reads per page load, at most 16 at once.

The browser runs the app in a sandbox. It has no persistent storage,
cookies, service workers, direct network access, attached part routes,
form submissions, WebSockets or hot reload. Only GET reads through the
viewer are supported. Requests omit app credentials and custom headers.
Keep navigation within the page. For a workflow that needs sessions,
writes, redirects or unbundled modules, test it inside the workspace.
The agent's `preview_fetch` remains a separate way to inspect a response.

### Browser approval

**A preview is private.** Open its address and you are told so. Ask to be
let in and the page shows a six-digit code and waits. Say the code
somewhere you already trust:

```
keg access approve 305518 --name "my phone"
```

or in the console, under Needs you or Access, where you type the code
the browser's page shows. That browser is then let in to that one
preview, for seven days (`keg access previews --days N` changes it), and
to nothing else: the cookie it is given is good at that one name. Let in
only a browser that is yours and that you opened the address in yourself,
just now: the list says the address each one asked from. `keg access ls`
lists browsers with everything else let in, and `keg access revoke NAME`
ends one at once, with what it has open.

A browser that was not let in never reaches the workspace: the node
answers it. What does go on to the workspace has Keg's own cookies and
any `Authorization` taken out, and what the workspace's server sends
back can set no cookie of Keg's names and none for a wider name than the
preview's own. An answer the node cannot read as a browser would is not
passed on at all.

A stopped workspace answers "asleep" and is not started by a visit,
unless you said a browser may start it (`keg workspace preview site 3000
--wake`). A preview keeps its workspace from being stopped for being idle
only while requests you let in arrive, and for no longer than a running
command would (`keg access keep`).

**Making one public is yours alone.** `keg workspace publish site 3000
--for 2h` makes that one address answer anyone, for an hour unless you
say, seven days at most; `keg workspace unpublish site 3000` ends it now.
An agent can ask (`preview_ask_public`): you are told under Needs you,
and nothing is public until you run the command.

**Check the server first.** Use `preview_fetch` before `preview_open`.
Without a preview, Keg connects to 127.0.0.1 inside the authorized
workspace using Python 3 or netcat. It opens no firewall port. With a
preview, Keg uses its virtual host. Both paths accept only GET and HEAD,
follow no redirects and return selected headers and up to 30,000
characters as data. For a node without the tool or an image without
either client, use `run` with the project's own HTTP client, for example
`curl -si --max-time 10 http://127.0.0.1:8080/` in that workspace.

**Show the result to the owner.** Check `workspace_show` for the preview
configuration. With previews enabled and no domain set, a refused
`preview_open` creates one setup reminder under Needs you. The owner
can configure the domain or leave previews off. Neither action grants
browser access. Use `run_status` to identify your server and `run_stop`
when finished. Opening a preview and stopping the server are independent.


`keg workspace previews` lists every preview and every browser let in;
`keg workspace unpreview site 3000` closes one.

### A part through its app's preview (experimental, `parts`)

A page an app serves at its preview can call a part of the same
workspace from the browser, at `/.keg-part/NAME/` under the preview's
own address: the same origin, so no CORS, the browser let in once, and
one preview still never answers another's pages.

```
keg workspace preview site 3000 --part rest
```

or `preview_open` with `"part": "rest"`. The page then asks
`https://web--site.keg-previews.example.net/.keg-part/rest/notes`, which
the node passes on to `rest` as `/notes`. Only a part whose file says
`exposable = true` may be: today `rest` and `auth`, whose anonymous role
has nothing until the app grants it something. Only Keg's own part files
and yours (`keg workspace catalog add`) say it; an agent adds none.

Who may do what:

- **On a private preview** an agent may attach a part. It lets no one
  new in: only browsers you let in reach it, as they reach the app.
- **On a public one**, attaching is yours: an agent's attaching is
  refused, and you are told under Needs you what would be public. Making
  a preview with a part public says the part is public with it, and you
  name each part it has: `keg workspace publish site 3000 --parts rest,auth`.
  The node refuses it if those are not the preview's parts at that
  moment (one attached meanwhile is never made public unseen); the
  console's dialog sends the parts it showed you.
- **Letting a browser in** to a preview with a part says so, in what
  waits for you (`keg access`, the console's card) and in what
  `keg access approve` prints: that browser reaches the part too.
- Anyone who may use the workspace may detach one:
  `keg workspace unpreview site 3000 --part rest`, or `preview_close` with
  `part`. It ends at once, and so does removing the part, stopping the
  workspace (it is asleep, as the app is) or revoking whoever owns it.

What the node does with each request at `/.keg-part/`:

- **The prefix is the node's.** The workspace's server never hears a
  path under it. A path any server could read as under it is taken only
  as plainly written: a dot segment, an empty segment, an encoded dot,
  slash or backslash, or a `;` is refused (400). A name that is not
  attached is the node's 404.
- **To the part:** no cookie at all, Keg's or the app's; `Authorization`
  only as a `Bearer`; `apikey` as sent; where it came from as the node
  says it (`X-Forwarded-Proto`, `-Host`, `-For`, and `X-Forwarded-Prefix:
  /.keg-part/NAME`); none of the connection's own headers.
- **Keys and tokens.** Refused (403) before the part hears anything:
  a part's kept secret itself, wherever it is carried; and, where a
  token goes (`Authorization: Bearer`, `apikey`, `?apikey=`), anything that
  is not a token naming the workspace's anonymous or authenticated role
  alone. The node reads a token's role as leniently as either part
  might (padded or not, base64 or base64url, a name in any case) and
  refuses one naming two roles, or none, without checking its signature;
  the part checks that. So the service key is refused however it is
  re-spelled, and so is any token for the service role, whoever made it.
  A page uses `API_ANON_KEY`, or the token a user gets by signing in
  through `auth`.
- **Only the preview's own pages.** A request a browser says came from
  elsewhere (`Sec-Fetch-Site` other than `same-origin`) is refused (403),
  another preview under the same domain among them; from the address bar
  or a bookmark (`none`), reading alone (GET, HEAD). A client that says
  nothing of it (not a browser) is not refused for it.
- **If the keys cannot be worked out** at that moment, nothing is sent:
  503.
- **From the part:** no cookie is set and no cross-origin grant is made
  (`Set-Cookie`, `Set-Cookie2` and `Access-Control-*` are taken out), and
  nothing that would act on the whole address (`Refresh`,
  `Clear-Site-Data`, `Service-Worker-Allowed`); `X-Content-Type-Options:
  nosniff` is said. A redirect is read as a browser reads it (`\` as
  `/`, tabs and line breaks taken out, dot segments resolved): to the
  part's own address, a path of its own or a relative one, it is sent
  under the part's prefix; to the preview's own https address (its host
  and port), to any path there, the app's pages among them; anywhere
  else, it is taken out.
- **auth's own redirects.** GoTrue sends a browser to its site address,
  which is its own (so under `/.keg-part/auth/`), unless a `redirect_to` is
  on its allow list, which is empty: a part's settings are not yours to
  change yet. With no email and no other sign-in turned on, nothing it
  does needs one; a page sends the user on itself after `/token`.
- **No websocket** to a part; PostgREST and GoTrue need none. A preview
  with a part carries one request on each connection, so that each goes
  where its own path says, and asks again, once connected, whether the
  part is still attached there before sending it. Bodies and connections
  are bounded as every preview's are.
- **With `parts` on**, every preview answers `/.keg-part/…` itself (404,
  or 400 for a path written to get round it), a preview with no part
  attached too. Only with `parts` off does that path go to the app.

**What it trusts.** The part's answers speak for the app's address: a
page `rest` or `auth` sent could run script there. That is acceptable
because the part is the workspace's own, as the app is: nothing reached
this way is another's.

The node reaches the part on its slot, from a socket carrying its mark,
as it does to ask whether the part is ready: nothing in any wall changes
for this.

A dev server's proxy (Vite's `server.proxy`, `/rest` to `$REST_URL`)
needs no one's yes, and is as good for building.

## The SSH door: a terminal in a workspace

The connector door is for an app. The SSH door is for you, or for an
agent that has a terminal: `ssh` lands in a workspace, as its user, in
its folder. It is off until you turn it on.

```
keg access ssh on                       # port 2222, unless you say another
keg access ssh                          # how it is, its own key, what is open
keg access add-key laptop < ~/.ssh/id_ed25519.pub
ssh -p 2222 site@keg.example.com        # a shell in the workspace `site`
ssh -p 2222 new@keg.example.com         # makes a workspace, and lands in it
ssh -p 2222 site@keg.example.com npm test
scp -O -P 2222 notes.txt site@keg.example.com:
sftp -P 2222 site@keg.example.com       # where the workspace's image has sftp-server
ssh -p 2222 -L 3000:localhost:3000 site@keg.example.com
```

`keg access ssh port 2200` moves it and `keg access ssh off` shuts it,
ending every session. Open the port in your server's firewall; port 22
stays the server's own, and Keg never offers a login to the server.

### Whose key lands where

A key is an identity, as a connector is: it reaches the workspaces that
identity made (with `new@`) or that you shared with it (`keg workspace
share site --with laptop`), and no others. The name before the `@` is
the workspace. A workspace that is another identity's, a name nothing
has, `root`: each is refused in the same words and after the same wait
as a key nobody added, so the door says nothing of what is on the node.

Only keys are taken: ed25519 and ecdsa. There are no passwords, no
certificates, and nothing to type but the command. Give `add-key` the
`.pub` file; a private key is refused and kept nowhere.

### Pin the door's key

`keg access ssh` prints the door's own key and the line for
`~/.ssh/known_hosts`. Add it before you first connect, so that `ssh`
never asks you to trust a key on sight:

```
[keg.example.com]:2222 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI…
```

The key is the node's, made the first time the door is turned on, and
stays the same as the node starts again and is updated. In
`~/.ssh/config`:

```
Host site
  HostName keg.example.com
  Port 2222
  User site
  IdentityFile ~/.ssh/id_ed25519
  IdentitiesOnly yes
  ForwardAgent no
```

### What is carried, and what is refused

| Asked for | Answer |
|---|---|
| A shell, a command, `scp -O`, `sftp` | In the workspace, as its user. `sftp` runs the image's own `sftp-server` inside the workspace; an image without one says so. |
| `-L` to `localhost` or the workspace's name | To that workspace's own port. |
| `-L` to anything else | Refused: not the server, not another workspace, not an address of the server's network, by any name. |
| `-R`, `-D` to elsewhere, a socket (`-L /path`) | Refused: the door opens nothing on the server and carries nothing back to your computer. |
| Your agent (`-A`), your display (`-X`) | Refused. A workspace runs an agent's code; it is never handed your keys or your screen. |
| A tunnel (`-w`), compression, a password | Refused. |

Of what your terminal says of itself, `TERM`, `LANG`, `LC_*` and
`COLORTERM` reach the session, and nothing else of your environment.

### What ends a session

Revoking the key (`keg access revoke laptop`), stopping or removing the
workspace, taking a shared workspace back, turning the door off, or
`keg access ssh end SESSION`: each closes it at once, with what was
running in it. A session also ends after twelve hours, and one on which
nothing passes after thirty minutes. A key has eight sessions at most,
and so does a workspace; a session keeps its workspace from being
stopped for being idle.

### How it is built, and what that means

The SSH protocol is not spoken by the node. A small program of Keg's,
`keg-sshd`, speaks it: the node starts it with no rights at all (its own
user, no file or folder of the node's, a network of its own with nothing
in it) and hands it the door's port, already open. All it can do is ask
the node three things: whose key is this and is that name one of its
workspaces, start this in that session, connect to that session's
workspace. The node decides each, and every limit.

So a fault in the code that reads strangers' packets is a fault in a
program that can only ask. One thing it is believed about: that a client
proved it holds the key it names. A `keg-sshd` that was taken over could
therefore reach what the keys you added reach, their workspaces, and
nothing of the server's beyond what any user of the server sees, such
as the list of running programs. Keg puts no secret in a program's
command line: a workspace's repository key or token is handed to the
command that uses it in its environment, which only root and that
command's own user can read. If that is more than you want exposed, leave the
door off and use the connector door, or reach port 2222 only through
your own VPN.

## Giving a workspace the model

A workspace reaches nothing of the node's until you give it the model,
with a ceiling a day of its own:

```
keg workspace model site on --usd-per-day 2
keg workspace model site            # what it has
keg workspace model site off
```

From its next start (a running workspace is stopped, and the next command
starts it), each new command in it, at the connector door or the SSH door,
is given:

| Variable | Value |
|---|---|
| `OPENAI_BASE_URL` | the node's door to the model, `/v1` |
| `ANTHROPIC_BASE_URL` | the same door |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | the workspace's own token |
| `KEG_DOOR_URL`, `KEG_DOOR_TOKEN` | the same, for `@keg/app` |

So OpenAI's and Anthropic's SDKs, and the agent frameworks on them, ask
the model with nothing set by hand. A variable a command is given by its
caller is its own and wins. The door answers Chat Completions, Responses,
Messages and `GET /v1/models`, streamed or whole, for the models offered to
apps (`keg system assistant model --apps`), exactly as an app's door does
(`docs/ASSISTANT.md`). What the workspace asks is spent as
`workspace:NAME`, held to its ceiling and to the node's; `keg system assistant
usage` shows it, and `keg system assistant limits workspace:NAME` changes it.

**What it reaches.** Its wall allows one address and port of the node's
besides the internet: the door, on the walled bridge's gateway. Nothing
else of the node's (not the next port, not the apps' door, not another
address) and nothing of a private network. The door lets in only a
workspace given the model, from the address the node gave it, with its
own token; a workspace not given it is closed on before anything is read.
The provider's key never reaches the workspace.

**What ends it.** `off` stops the workspace; it starts again with no door
in its wall and no token. A stop makes its token one the door refuses: the
next start gives a new one, which only the commands started after it have.
Its owner's identity revoked stops it, ends its token at once and takes
the grant back. Removed, its grant, its token and its limit go with it: a
grant is of that very workspace and its owner, so a workspace made later
with the same name, by anyone, has no way to the model until a person
gives it one. An
identity it was only shared with that is revoked, or that it is no longer
shared with, stops it and makes its token new: what that identity left
running in it could otherwise read the token of the owner's next command.

## Parts: a cache, a database, a stream or a store beside a workspace (experimental)

Experimental, off until a person turns it on: `keg settings experimental on
parts`. A **part** is one thing a workspace has beside it, which its
commands find in ordinary environment variables. Seven are built in:

| Part | Kind | Its commands are given | Memory | Data |
|---|---|---|---|---|
| `valkey`, Valkey 8.1, a Redis-compatible cache | `cache.redis` | `REDIS_URL` | 128 MB | 256 MB |
| `postgres`, a database of its own (below, "Postgres") | `sql.postgres` | `DATABASE_URL`, `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | none of the workspace's (the shared server's) | 512 MB |
| `nats`, NATS 2.15 with JetStream (below, "NATS") | `stream.nats` | `NATS_URL` | 128 MB | 128 MB |
| `s3`, an S3-compatible store with one bucket, `work` (below, "S3") | `store.s3` | `S3_ENDPOINT`, `AWS_ENDPOINT_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `S3_BUCKET` | 128 MB | 256 MB |
| `otel`, OpenTelemetry traces, logs and metrics, sent and read back with SQL: a slice of the node's shared telemetry, no slot (below, "Telemetry") | `telemetry.otlp` | `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_PROTOCOL`, `OTEL_EXPORTER_OTLP_HEADERS`, `OTEL_METRICS_EXPORTER`, `OTEL_QUERY_URL`, `OTEL_QUERY_AUTHORIZATION` | none of the workspace's (the shared store's) | none (64 MiB a day, 7 days) |
| `rest`, a REST API over the workspace's own Postgres (below, "REST"); uses `postgres` | `api.postgrest` | `REST_URL`, `API_ANON_KEY`, `API_SERVICE_KEY`, `API_ANON_ROLE`, `API_AUTHENTICATED_ROLE`, `API_SERVICE_ROLE` | 64 MB | none |
| `auth`, sign-up and sign-in with an email and a password (below, "Auth"); uses `postgres` | `auth.gotrue` | `AUTH_URL` | 64 MB | none (its users are in the workspace's database) |

The data of a workspace's parts is counted against its folder's size, so
in a workspace of 1 GB (Keg Cloud's) `postgres`, `nats` and `s3` fit
(896 MB), and `postgres`, `valkey`, `nats` and `s3` do not (1,152 MB):
the fourth is refused, saying so. `otel` takes none of it, and none of the
workspace's eight slots: it may be added beside any eight.

```
keg workspace catalog ls          # what can be added
keg workspace part site add valkey
keg workspace part site ls        # what it has, and the variables each gives
keg workspace part site rm valkey # removes it and the data it kept
```

**What `keg.yaml` needs, in one call.** `keg workspace part site add --needs` (at the
door `part_add` with `needs: true`) reads the `keg.yaml` of the workspace's
last commit and adds each part its `needs:` and `uses:` ask for, all or
none, as a stack is. What the workspace has already is kept. `--repo FOLDER`
says where the repository is, if not at the top. For an app with
`uses: [data]` it gives a plain Postgres: the schema `keg` that a release has
is not in it, and the answer says so. Keg never adds a part by itself.

At the connector door the same is `parts`, `part_add` and `part_remove`.
Every command started in the workspace from then on (`run`, `run_start`,
`keg workspace run`, the SSH door) is given `REDIS_URL`
(`redis://:PASSWORD@ADDRESS:PORT`), so a Redis client connects with
nothing set by hand. A variable a command is given by its caller wins. A
command already running when the part is added (a `run_start`, a dev
server, a shell) keeps the environment it started with: start it again to
use the part. The answer to `part_add` says so.

**What a part is.** A container of its own, made as a workspace's is and
walled tighter: no privilege, no capability and none to be gained,
processes, writes and memory capped, its image pinned by its contents. It
runs as its image's own user where that is not root, and as uid and gid
1000 otherwise (Valkey's image names none): never as root. It reaches
nothing at all, not the internet, not the node, not another container.

**What reaches it.** Its workspace alone. A workspace that starts while
parts are turned on is given eight **slots**: eight ports of the walled
bridge's gateway (from 41000 to 48999), its own for as long as the
workspace exists, and its wall is made with those eight addresses allowed,
exactly as the model door is, whether a part is on them yet or not. A part
added is started on a free slot, and the node passes that port on to it.
Another workspace, a container, a preview, a machine of your network: none
is let through the node's wall to it. Inside the part, only the node's own
address is let in, on that port. A slot's port is given to nothing else of
the node's: not to another workspace's slot, and no container but the part
on it is published on it; with parts on, no container is published on any
port from 41000 to 48999, and one asked for there is refused, saying why.
While no part is on a slot the node holds it itself, listening there and
closing whatever connects at once, so nothing that comes later can listen
there and be reached by the workspace; it hands the port to a part as the
part starts and takes it back as it stops, and holds every slot again as
the node starts. A slot it cannot hold is never left allowed: a workspace
starting leaves it out of its wall, and a running one is stopped, saying
why. A workspace's slots are let go only once it is removed, and never
while it runs. The range holds 8,000 ports, so a node gives slots to
1,000 workspaces at most (fewer by any port in it published before parts
were turned on); the next to start with parts on is given none, and
adding a part to it is refused, saying to remove a workspace first. On a
Mac all of this is inside Keg's Linux machine.

A workspace started while a workspace was given four slots (before this
release) keeps those four while it runs: its wall cannot change. A fifth
part added to it is refused, saying so; stopped and started again, it is
given the other four and its wall allows all eight. Nothing else of it
changes.

**Its password** is made by the node each time the part starts and kept in
the node's memory alone: it is handed to the part in its environment
(never in its command, which the node writes down), and to the
workspace's commands in theirs. It is in no event, no record of a
command, no log and no answer; `part_add` and `keg workspace part` say the
names of the variables, never their values. A stop makes it one nothing
holds any more.

**Its life is its workspace's.** It starts as the workspace starts and
stops as it stops: idle, a command that outlived its time, a person's
stop, its limits changed, its owner revoked. One that ends by itself is
started again at the next call. Its data (Valkey's `/data`) is kept while
the workspace stops, on a space of its own of a fixed size (256 MB for
Valkey), which the workspace's commands cannot open and which is not in
`/work`. Removed, removed with its workspace, or its workspace's owning
identity revoked, it goes with that data.

**Its budget.** Each part has its own memory (Valkey 128 MB), beside the
workspace's, which is not made smaller; a workspace's parts together have
1024 MB at most, and one past that is refused, saying how much they would
need. Their data spaces together hold no more than the workspace's
folder's size. A workspace has eight parts at most that run beside it
(`sqlite` and `otel` take no slot, so they are beside these), and two
never give one variable.

**Postgres.** `keg workspace part site add postgres` (or `part_add` with
`postgres`) gives the workspace a database and a role of its own, and
every new command there `DATABASE_URL`
(`postgres://ROLE:PASSWORD@ADDRESS:PORT/ROLE`) with `PGHOST`, `PGPORT`,
`PGUSER`, `PGPASSWORD` and `PGDATABASE`, which `psql` and every Postgres
client read. It is a part of provider `node`: no container of its own,
but a slice of **one Postgres server the node runs for workspaces
alone**, so a database costs a few MB rather than a server. That server
is never the one deployed services' data is in (`keg-postgres`): it is
another container, with its own space for its data (4 GB at most), its
own superuser and nothing of the other's, made as a part is (never root,
no capability, 512 MB of memory, reaching nothing at all, its image
Postgres 16 held to a digest, the node's own Postgres's where it has
one). It starts as the first workspace that has the part starts or adds
it (the answer says so, and how long it took; a few seconds), and stops,
its data kept, once no running workspace has it. Added while it runs,
the part is ready in well under a second.

It is reached as any part is, through one of the workspace's slots, so
everything said above of walls and slots holds: the node itself listens
on that slot and passes a connection on to the server only once it has
said it is the workspace's own role, for its own database (and asks for
no replication); anything else is told why and closed before the server
hears of it. So another workspace's credentials lead nowhere at this
slot, and another workspace's slot leads nowhere for these. The role is
a login and nothing more: no superuser, no `CREATEDB`, no `CREATEROLE`,
no replication, 10 connections at most (its slot passes on no more),
`statement_timeout` 5 minutes, `temp_file_limit` 8 MB a session, and
sessions ended after 10 minutes idle, or 1 minute idle in a
transaction. It owns its database alone; no other role
may connect to it, and none may connect to the server's own databases.
It may make the extensions Postgres marks trusted (`pgcrypto`,
`uuid-ossp`, `citext`, `hstore`, `pg_trgm` and the like) and no other.
Its password is made new each time the part starts, kept in the node's
memory alone and given to the server in the environment of the one
command that sets it; the server writes no statement to its log. A
client's request to cancel a query is not passed on (it names a server
process by number); `statement_timeout` ends what runs too long.

A database may keep 512 MB (counted with the workspace's other parts
against its folder's size). It is looked at as the part starts, every 2
seconds while anything is connected to it (and once after), and each
minute while it runs. Past 512 MB it is made read-only for new sessions
and its sessions are ended, once, and `parts` and `keg workspace part
site ls` say `full`, why, and how to get back under (`SET
default_transaction_read_only = off` in one session, then `DROP` or
`TRUNCATE` what is not needed). Under again, it is writable. Past 576
MB (64 MB more), its role may not log in, its sessions are ended and its
slot lets no connection through, saying why; nothing in the workspace
can undo that, and only removing the part frees it. Removing the part,
removing the workspace and revoking its owner drop the database and the
role (starting the server for that if it is stopped).

The server is shared, so it is held to what all of them may take
together. At most 4 workspaces of a node have a database there, and at
most 2 of an identity that came in at a door (the node's person is held
to the 4 alone); one more is refused, saying how to free one. Each role
has 10 connections and the server 45, every role's and 5 kept for the
node's own, so no workspace can take another's. The roles' own timeouts
are theirs to change, so the node itself ends, every pass, any session
of theirs idle in a transaction for a minute, idle for 10 minutes, or in
a transaction for 10 minutes.

Its space, 4 GB (which the node must have free to start it), holds the
worst there can be: what is measured (4 databases at 576 MB, each of
their 10 sessions' 8 MB of files of their own, its log of 128 MB taken
at twice that, its own catalog: 2,976 MB), 256 MB for what no
database's size counts (a queue of `NOTIFY` or a log held up by a
transaction left open), and what all of them can write in the 2 seconds
between two looks, taken as 400 MB a second (800 MB; the server is held
to one CPU, and on a 4-core server with an NVMe disk a workspace wrote
about 50 MB a second); 4,032 MB in all. The node also reads how much of
the space is in use, from its own side: past 3,296 MB (less than those
800 MB left), the workspace holding the oldest transaction, or else the
largest database, is shut out, saying why, until it is started again
with room in the server. There is no space of its own per database: a
space cannot be given to a server while it runs, and starting it again
would cut every workspace off.

**NATS.** `keg workspace part site add nats` gives the workspace a NATS
server of its own with JetStream on, and every new command there
`NATS_URL` (`nats://keg:PASSWORD@ADDRESS:PORT`), which NATS clients read
with its user and password in it. JetStream keeps its streams on the
part's data, 96 MB at most of its 128 MB (`max_file_store`), and 32 MB
in memory (`max_memory_store`); the server is held under its 128 MB by
`GOMEMLIMIT`. Its password reaches the server through its environment,
read by its configuration (`$NATS_PASSWORD`), and is on no command line.
Its monitoring port answers inside the part alone, where the node asks
whether it is ready (`/healthz?js-enabled-only=true`). Idle, it holds a
few MB.

**S3.** `keg workspace part site add s3` gives the workspace an
S3-compatible store of its own: the Versity S3 Gateway (Apache-2.0) over
the folders of the part's data, 256 MB, each bucket a folder. The bucket
`work` is there from the first request (its folder is made as the part
starts), and every new command there is given `S3_ENDPOINT` and
`AWS_ENDPOINT_URL` (`http://ADDRESS:PORT`, which current AWS SDKs read
by themselves), `AWS_ACCESS_KEY_ID` (`keg`, no secret),
`AWS_SECRET_ACCESS_KEY` (made by the node each time it starts, as a
password is), `AWS_REGION` (`us-east-1`) and `S3_BUCKET` (`work`). Any
client that signs with AWS Signature Version 4 works. The address is an
IP address, so requests are path-style (`http://ADDRESS:PORT/work/KEY`):
a client that would put the bucket in the host name is told so
(`forcePathStyle: true` in the JavaScript SDK, `addressing_style:
path` in boto3). More buckets may be made with `CreateBucket`. Idle, it holds about 10 MB.
`part_add` and `parts` say this too, in its hint (below).

**Telemetry.** `keg workspace part site add otel` gives the workspace
somewhere to send an app's OpenTelemetry traces, logs and metrics, and to
read them back with SQL, with nothing to install and nothing running. It is not a
container of the workspace's: it is the workspace's **slice** of the
node's shared telemetry, a folder of files the node keeps for it alone,
read with DuckDB. It takes none of the workspace's slots, memory or
folder.

Every new command there is given what a stock OpenTelemetry SDK reads:
`OTEL_EXPORTER_OTLP_ENDPOINT` (`http://ADDRESS:7350/s/telemetry`; the SDK
adds `/v1/traces`, `/v1/logs` and `/v1/metrics`),
`OTEL_EXPORTER_OTLP_PROTOCOL` (`http/protobuf`; JSON is taken too) and
`OTEL_EXPORTER_OTLP_HEADERS` (`Authorization=Bearer%20kegs-…`, the
workspace's token, made new each time it starts and written nowhere),
with `OTEL_METRICS_EXPORTER=otlp`; and, to read back, `OTEL_QUERY_URL` (the same
address, `/s/telemetry/q`) and `OTEL_QUERY_AUTHORIZATION` (`Bearer
kegs-…`).

**Reading it back.** `POST $OTEL_QUERY_URL/sql`, with `{"sql": "…"}`,
runs DuckDB SQL over three views of what the workspace sent, and nothing
else, and a fourth, `evals`, of its evaluation runs, which the node alone
writes (see [Evaluations](#evaluations-experimental)):

- `spans`: `trace_id`, `span_id`, `parent_span_id`, `name`, `kind`,
  `start_time`, `end_time` (UTC), `duration_ms`, `status` (`unset`, `ok`,
  `error`), `status_message`, `service`, `scope`, `resource`, `attributes`
  (JSON), `events`, `links`;
- `logs`: `time` (UTC), `severity`, `severity_number`, `body`, `trace_id`,
  `span_id`, `service`, `scope`, `resource`, `attributes`;
- `metrics`, a data point a row: `time`, `start_time` (UTC; NULL where the
  point has none), `service`, `name`, `description`, `unit`, `kind`
  (`gauge`, `sum`, `histogram`, `exponential_histogram`, `summary`),
  `temporality` (`delta`, `cumulative`, `unspecified`), `monotonic`,
  `value` (a gauge's or a sum's, an integer made a double); for
  histograms and summaries `count`, `sum`, `min`, `max`; for histograms
  `bounds` and `counts` (lists, as OTLP's `explicit_bounds` and
  `bucket_counts`: one more count than bounds); for summaries `quantiles`
  (JSON, `[{"quantile": 0.5, "value": …}]`); `scope`, `resource`,
  `attributes`. An exponential histogram's buckets are given as explicit
  ones: negative, then the zero bucket, then positive, each bound the
  upper edge of a bucket worked out from its scale and offset. Exemplars
  are not kept.

```sql
SELECT time, value FROM metrics WHERE name = 'queue.depth' ORDER BY time DESC LIMIT 20
SELECT attributes->>'$."http.route"' AS route, sum(count) AS n FROM metrics
  WHERE kind = 'histogram' AND name = 'http.server.duration' GROUP BY route
```

```sh
curl -s "$OTEL_QUERY_URL/sql" -H "Authorization: $OTEL_QUERY_AUTHORIZATION" \
  -H 'Content-Type: application/json' \
  -d '{"sql": "SELECT name, count(*) AS n, round(quantile_cont(duration_ms, 0.95), 1) AS p95_ms FROM spans GROUP BY name ORDER BY p95_ms DESC LIMIT 10"}'
# {"columns":["name","n","p95_ms"],"rows":[["GET /cart",412,38.2],…],"cut":false}
```

An attribute is read as JSON: `attributes->>'$."http.route"'`. The answer
is at most 10,000 rows, 100 columns, 4 KiB a value and 8 MiB; past one,
what fits is answered with `"cut": true`. A query that fails is answered
400 with DuckDB's own words, cut to 300 characters. One query at a time a
workspace, 30 a minute, each 10 s at most; one that finds the node's
places for workspaces taken waits its turn, behind those that came before
it, for up to 3 s, then is refused (429). The node's first query fetches
DuckDB's image (about 30 MB), and until it is there a query is answered
503 `not_ready`.

**How a query is walled.** Each query runs in a container made for it and
removed after it: the official `duckdb/duckdb:2.0.1` image. What is
vouched for, and how: the image under that name is run only where its
manifest is the one its pinned digest names for the node's architecture,
checked before every run, so a name re-tagged runs nothing; and its
program, `/duckdb`, has the SHA-256 of the CLI DuckDB publishes with its
2.0.1 release, checked before its first run. Nothing else in the image is
vouched for (it is distroless: the CLI and its libraries). It sees the
workspace's own folder alone,
read-only; it reaches nothing, not even the internet; it runs as nobody,
with no capability, 256 MiB of memory, 64 processes, one processor, and is
killed at 12 s whatever it does. DuckDB is set up before the SQL is read,
in the order DuckDB's own security guide gives: no spill to disk, the
exact files of the two views and nothing else, no external access, no
extension loaded or fetched, no secret kept, its memory and time; then
the configuration is locked and checked to be, and the shell's safe mode
is on. That setup is a file the node writes for the query, read by the
shell before its safe mode, in a folder of its own outside what the query
reads, read-only (the query can neither read nor change it; after the
safe mode the shell reads no file), so no argument grows with the files
a query reads. The SQL is handed to it as one argument, never read as the shell's
own commands (`.shell`, `.read`, …), and SQL with a line that starts with
`.` is refused besides. So `read_text('/etc/passwd')`, `ATTACH`, `COPY …
TO`, `INSTALL`, `SET` and `glob('/**')` are refused, and no file is
written. At most 4 queries run on a node at once, one of them kept for the
node's person, so tenants never shut the person out; compaction runs one
hour at a time beside them, taking none.

**Who it is.** ADDRESS is the node's own, on the walled bridge: its
**front** for shared services, the one place it lets a workspace reach
them, on a port every workspace's wall allows once parts are on (so `otel`
added to a running workspace needs no restart). The front decides which
workspace a request is of from two things the workspace cannot choose:
the token, and the address it comes from, which must be that very
workspace's. Nothing the request says names a tenant: the front reads a
few headers and the body, and refuses a query string. Only the four
paths (`/v1/traces`, `/v1/logs`, `/v1/metrics`, `/q/sql`), with `POST`,
are answered; anything else is answered 404, a path with `%`, `//`, `.`
or `..` in it 400. A connection waits for its
head in one of 64 places of the workspaces' door (4 from one address),
and holds one of its workspace's 16 once its token is known, so a crowd
from one workspace holds up no other, nor any release.

**Where it is kept.** The node decodes what is sent itself (OTLP
protobuf and JSON, with hard bounds on nesting, fields and what a body
makes: at most 20,000 rows and 32 MiB, a data point at most 1,024
buckets and 128 quantiles, past which it is cut and its attributes say
`"keg.cut": true`, two bodies decoding at once on a node) and appends a
line of JSON a span, record or data point to the workspace's own folder,
`<node>/telemetry/dev/<slice>/spans/<hour>.ndjson` (and `logs/`,
`metrics/`, and `evals/` for the rows the node writes of the workspace's
evaluation runs),
every name in it the node's: the slice is a number never given twice, the
hour is the node's clock, never the sender's. Every 5 minutes, each hour
gone by is compacted into zstd Parquet (at most 24 hours of a tenant a
pass, the oldest first, each on its own, so one that fails holds up none
of the others; one DuckDB refuses three times running is set aside as
`<hour>.ndjson.bad`, read by no query, counted in `keg system shared ls`), and
each hour past 7 days is deleted, set aside or not; both pick up where
they were after a crash.

**What a workspace may have.** 64 MiB sent a day (to midnight UTC, counted
as it comes, 1 KiB at least a write, and what the node keeps past what was
sent counted after it; saved by the node every 2 s or 4 MiB, so a restart
forgets at most that); past it, sending is refused (429, with when to send
again). A write with nothing in it is refused. A body is at most 4 MiB,
and 16 MiB once gzip is undone (every member of it); sent with
`Content-Length` (as SDKs do), never in chunks. 4 writes at once and 120
a minute (an exporter's batch is one). What it sent is kept 7 days at
most. The node's telemetry together keeps at most `KEG_TELEMETRY_MAX_MB`
(1024 when not set), and within the node's one total for data (`keg service data
pool`): no more than what the services' folders and backups leave, `T -
P - max(B, U + held room)` in the terms of "The space for data", and its
tenants' floors are taken out of that total before anything else; it
leaves the disk 2 GiB or 5% free, whichever is more. **Telemetry gives
way first: when the folders or backups grow and the total is short, its
most comes down (never below its tenants' floors) and the tenant keeping
most past its floor gives up its own oldest hours, so a database's
backup before a migration never waits on telemetry.** `keg service data ls`
shows what it keeps and its most beside the rest. **A tenant's telemetry competes only with its own: when the total
is reached, the tenant writing gives up its own oldest hours for its new
ones, and is refused (507, "full") when it has none left, never deleting
anyone else's. Every tenant may always keep 8 MiB, which no other's data
takes, and the node takes no more tenants than those floors fit in its
total.** Bodies coming in are counted as their bytes arrive, never by
what their `Content-Length` says: at most 64 MiB held on the node
together and 16 MiB of any one tenant's, a body past either refused at
once (503) rather than held while it waits; each has 30 s to arrive. At
most two are undone and decoded at once, and a write gives its decode
back before it waits on anything of its tenant's own, so nothing one
tenant does holds up another's writes.

**Its life.** Nothing runs for it: a query's container is made when it
is asked and gone when it is answered. Released services send to the
`prod` zone (below "Telemetry, once released"), never `dev`: nothing a
workspace's code does reaches what a release sent. Stopped, a workspace's
token is refused; started again, it is given a new one, so a process left
running across a stop sends with one that no longer works. Removed (`keg
workspace part site rm otel`, or the workspace), its token is refused at
once and its folder deleted. A workspace made again under the same name
is a new tenant, and reads nothing of the old one's.

With the Node SDK (`@opentelemetry/sdk-node`,
`@opentelemetry/exporter-trace-otlp-proto`,
`@opentelemetry/exporter-logs-otlp-proto` and
`@opentelemetry/exporter-metrics-otlp-proto`), nothing in the code says
where to send:

```js
// tracing.js, loaded first: node --require ./tracing.js server.js
const { NodeSDK } = require('@opentelemetry/sdk-node');
const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-proto');
const { OTLPLogExporter } = require('@opentelemetry/exporter-logs-otlp-proto');
const { OTLPMetricExporter } = require('@opentelemetry/exporter-metrics-otlp-proto');
const { BatchLogRecordProcessor } = require('@opentelemetry/sdk-logs');
const { PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');
const { getNodeAutoInstrumentations } = require('@opentelemetry/auto-instrumentations-node');
new NodeSDK({
  traceExporter: new OTLPTraceExporter(), // reads OTEL_EXPORTER_OTLP_*
  logRecordProcessors: [new BatchLogRecordProcessor(new OTLPLogExporter())],
  metricReader: new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() }),
  instrumentations: [getNodeAutoInstrumentations()],
}).start();
```

Started with `OTEL_SERVICE_NAME=shop`, its traces, logs and metrics are
sent (metrics each minute, the SDK's default), and
read back with `$OTEL_QUERY_URL/sql` (above).

**Telemetry, once released.** `otel` becomes `needs: telemetry: otlp` in
`keg.yaml`, and
`propose` from a workspace that has `otel` asks for that line. A release
that needs it is given `OTEL_EXPORTER_OTLP_ENDPOINT`, `_PROTOCOL` and
`_HEADERS` (an SDK sends its metrics there too, as it does by default)
and nothing to read with: its token, made new at each deploy,
writes and never reads (a read is refused, 403). It sends to the `prod`
zone, 128 MiB a day. An agent reads it back with `service_telemetry`
(SQL, as above), only where it may read the service's output: its rows
fenced as data by lines with a mark made for that answer alone, and at
most 256 KiB of them (the answer says when it was cut, and how to ask for
less). A service removed from its environment keeps what it sent for the
node's person (`keg system shared ls` names it `ENV/SERVICE (removed)`) until
its days pass; a service made later with its name has a slice of its own
and reads nothing of it. The node's
person reads everything, every workspace's and every release's, each row
named by `zone` and `tenant`:

```sh
keg system shared ls                 # each zone, each tenant, what it sent today and keeps
keg service telemetry traces         # every tenant's last spans
keg service telemetry logs production/shop -n 50
keg service telemetry metrics site   # one tenant's last data points
keg service telemetry sql "SELECT tenant, count(*) FROM spans WHERE status = 'error' GROUP BY ALL"
```

**REST.** `rest` is PostgREST 16.7 (MIT; its official image, a static
binary with no shell, pinned by its contents): the tables and views of
the schema `public` of the workspace's own database as HTTP and JSON, at
`REST_URL` (`http://ADDRESS:PORT`), each to the roles it is granted to
and none until then. It **uses** `postgres` (below, "A part that uses
another"), so the workspace has `postgres` before `rest` is added:
`part_add rest` alone is refused, saying to add `postgres` first, or the
stack `data`, which has both (see Stacks).

It is never the workspace's own role. The node makes for it, in the
workspace's database, the roles PostgREST and Supabase name (below,
"Roles the node makes"): a request with no token is made as
`$API_ANON_ROLE`; one with a token signed with the workspace's kept
secret, as the role its `role` claim names (`$API_AUTHENTICATED_ROLE` for
a person signed in at `auth`, `$API_SERVICE_ROLE` for `API_SERVICE_KEY`);
a token signed with anything else is refused (401). Each of these roles
has nothing until the workspace's role grants it something on its own
tables, so a new table answers `401 permission denied` until it is
granted. It holds 4 connections of its own login role (a pool of 3, and
one that listens for `NOTIFY pgrst`). It reads the tables as it starts;
after `CREATE`, `ALTER TABLE` or `GRANT`, have it read them again (it
cannot watch for them itself: that is an event trigger, which only a
superuser makes):

```sh
psql -c "GRANT SELECT, INSERT ON items TO $API_ANON_ROLE" \
  -c "GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO $API_ANON_ROLE" \
  -c "NOTIFY pgrst, 'reload schema'"
curl -s "$REST_URL/items"
curl -s "$REST_URL/items" -H 'Content-Type: application/json' \
  -H 'Prefer: return=representation' -d '{"name":"pen","qty":3}'
curl -s "$REST_URL/items?qty=gt.1&select=name,qty&order=name"
```

Its image has no shell, so it says when it is ready by HTTP: the node
asks for `/` on its slot (`ready_http`) until it answers 2xx, which it
does once it has read the tables. Idle, it holds about 20 MB of its 64.
`part_add data` on a fresh workspace took under 10 s, the workspaces'
Postgres started first.

**Auth.** `auth` is Supabase Auth 2.199 (GoTrue; MIT; its official image,
`supabase/auth`, pinned by its contents, run as its own user, 1000): sign
up and sign in with an email and a password at `AUTH_URL`, and the JSON
Web Tokens `rest` takes. It **uses** `postgres`; the node makes it a
login role of its own, which owns the schema `auth` the node makes for it
in the workspace's database, where its own migrations keep its users and
sessions (they make no role and no extension). Its tokens are signed with
the secret `rest` checks them with, name `$API_AUTHENTICATED_ROLE` as
their role, and hold an hour (a refresh token gets another); `auth.uid()`
in a policy is the signed-in person's id. Its admin API (`/admin/users`)
takes `API_SERVICE_KEY`. It reaches nothing but the slot of `postgres`, so
**no mail is sent**: each sign-up is confirmed at once
(`GOTRUE_MAILER_AUTOCONFIRM`), and no sign-in of another's (Google,
GitHub) is on. That is email and password for building; real email needs a
mail server the part may reach, which a part may not yet. It holds 3
connections of its own login role at most (a pool of 2, and one to make
its indexes).

```sh
curl -s "$AUTH_URL/signup" -H 'Content-Type: application/json' \
  -d '{"email":"ann@example.com","password":"a-long-password"}'
curl -s "$AUTH_URL/token?grant_type=password" -H 'Content-Type: application/json' \
  -d '{"email":"ann@example.com","password":"a-long-password"}'   # access_token
```

**Roles the node makes.** A part file that uses `sql.postgres` may ask for
a set of roles the node knows, by its name: `roles = "postgrest"` or
`roles = "gotrue"`. The file names a set, never a role or a statement:
the node makes them as the workspaces' Postgres's superuser, with fixed
statements whose every name it makes itself. Role names are the server's,
shared by every workspace, so each is the workspace's role (`ws_` and 24
hex characters), `_` and a word: `ws_…_anon`. A name of one workspace's is
never another's. Each set has the three roles a request is made as,
`anon`, `authenticated` and `service_role`: no login, no attribute (no
`BYPASSRLS`, no `CREATEROLE`), no privilege until the workspace's role,
which owns its tables, grants one or names one in a policy; they can make
nothing and connect to no database. And one login role, the part's own:
`authenticator` (`postgrest`), which may only become those three, or
`auth` (`gotrue`), which owns the schema `auth`, which the workspace's
role and the three may use (`auth.uid()`) and nothing more. A login role
may connect to its workspace's database alone, at most 4 (`authenticator`)
or 3 (`auth`) at a time, held to the workspace role's timeouts; its
password is made new each time its part starts and given to that part
alone (what the part takes of `postgres`, `{sql.postgres.DATABASE_URL}`,
is then as its login role, never the workspace's). The slot of
`postgres` passes on the workspace's role, and each login role while its
part runs, each to the workspace's database alone, and nothing else; it
passes on 10 connections at most, whoever connects, so with `rest` and
`auth` the workspace keeps 3 of its own at the least, and the server's 45
hold every workspace's as before. The node's guards hold the login roles
as the workspace's role: a login role is made with no login and may log
in only while the workspace's role may, so its size and the server's
space shut them out with it, however often a part starts, and the slot
refuses every role of a workspace shut out; the node ends their long
sessions. They may lift their own timeouts as the workspace's role may
(`SET statement_timeout`); the node's ending of long sessions is the
bound. A part's login role goes when the part is removed, the three when
no part asks for any set, and all of them with the database. Removing a
part from a database that stays is refused, saying what, and changes
nothing, where the workspace's own stands on what would go: a policy that
names one of the roles, or a table or policy that calls `auth.uid()`
(nothing of the workspace's is ever dropped with them: no `CASCADE`).
Every role that goes is first shut out, its password taken away and its
sessions ended, all of them before any is dropped, so one that cannot be
dropped holds up none of that. One that cannot be dropped at once,
granted something in another workspace's database or named in its policy,
which is that workspace's to change, is left so, said once in the node's
log, and tried again each hour; what it was granted there is taken back.
Its name is never another's, as a workspace's 24 hex characters are its
own, made at random and not used again. A schema `auth` the workspace
made itself is never taken for auth's, looked at before and after auth's
is made: adding `auth` is refused until it is dropped or renamed. The functions in `auth` (`auth.uid()`) are
auth's, as Supabase's are: a policy that calls one trusts the image
`auth` runs. The node's superuser, which makes and drops these, never
runs anything of the workspace's: it is itself in every session whatever
a database's owner set there (another role, a `search_path`, read-only,
a timeout that ends a session, another isolation level),
finds every name in `pg_catalog` alone, and in a workspace's database
runs only fixed statements. In the workspace, the roles' names are
variables (`API_ANON_ROLE`, `API_AUTHENTICATED_ROLE`, `API_SERVICE_ROLE`):
write `TO $API_AUTHENTICATED_ROLE` where Supabase's SQL says `TO
authenticated`. The tokens' `role` claims name these very roles, so
PostgREST needs no mapping. The service role passes row security only by a
policy that names it: the node gives no role `BYPASSRLS`, so a Supabase
app that counts on its service key passing every policy needs one
(`CREATE POLICY every ON items TO $API_SERVICE_ROLE USING (true)`).

**Secrets a part keeps.** A part file may keep secrets: `[secrets]` `jwt =
"hs256"`. The node makes one, 32 random bytes, the first time a part of
the workspace that names it starts, and keeps it until no part of the
workspace names it, so tokens signed with it hold across the workspace's
stops and the node's. It is kept in the vault, sealed with the node's key
as every entry is, under a name Keg keeps for itself alone (never
listed, shown, exported or granted, and hidden wherever output is); each
workspace has its own. Every part of the workspace that names it is
given the same value, in its `[container.env]` alone, as
`{secret.jwt}`; what a part gives the workspace may be a token signed
with it for one of the three roles, `{secret.jwt.anon}`, never the
secret. `rest` gives two: `API_ANON_KEY` and `API_SERVICE_KEY`, holding ten
years from when the secret was made. The secret itself (Supabase's
`JWT_SECRET`) is given to the workspace by no part: it would let the
workspace sign a token for any role. The service key is given, as the
workspace owns its database already and may grant itself anything
through it; it is never given to anything outside the workspace.

**A part that uses another.** A part file may say `uses = ["sql.postgres"]`:
the kinds of the workspace's other parts it needs. Then:

- the workspace has a part of each such kind before it is added; one
  without is refused, naming the part of that kind in the catalog to add,
  and a stack that has both, if there is one. A stack's parts are checked
  in order, so the used part comes first in it;
- its `[container.env]` may take what that part gives, as
  `{sql.postgres.DATABASE_URL}` (only of a kind it says it uses, and only
  a variable that part gives). The value, with that part's password in
  it, is in its environment alone: never in its words (`cmd`, `ready`,
  `entrypoint` name no `{…}` of any kind), never in what it gives the
  workspace, never in a hint, never written down or said back; an error
  that would hold it says `…` in its place;
- its container, which otherwise reaches nothing, reaches that part's
  slot on the walled gateway, by that address and port alone, in its own
  wall and the node's; not the workspace's other slots, not another
  workspace's, nothing else. What it reaches there is what the workspace
  reaches: for `postgres`, the node's forwarder passes on the workspace's
  own role, and a login role the node made for the part (above, "Roles
  the node makes"), to its own database alone, with the slot's 10
  connections shared by all;
- as the workspace starts, the parts it uses start first, and it after
  them, given their new passwords; one of them started again by the node
  starts it again after it;
- the part it uses is not removed while it is there: `part_remove
  postgres` is refused, naming `rest`. Remove the user first, or a stack
  that has both, which removes the user first. A stack whose removal
  would leave a user without its part is refused whole.

**A part's hint.** A part file may say, in a few lines, how to use the
part (`hint`): `otel` says how to read traces back, `s3` that requests
are path-style. `part_add`'s answer shows it, and so does `parts` (and
`keg workspace part NAME add`) for a part the workspace has, under a line
that says these are the part file's words. It is shown as written:
nothing in it is filled in, so it holds no password.

**Added to a running workspace,** the part alone is started: the
workspace is left running, and whatever runs there is untouched. Removed,
the part alone is stopped and its slot is free for another part of the
workspace. The one exception is a workspace that started before parts
were turned on, whose wall has no slots: the first part added to it stops
it and starts it again, once, so that its wall is made with them; whatever
was left running there ends, `/work` is kept, and the answer says so.
Adding a part it has is not an error, and changes nothing.

**Who adds one.** Its owner, or a person; not an identity it was only
shared with. Any part in the catalog: the ones built into Keg
(`parts/*.toml` in Keg's repository) and the owner's own. Only a person
adds to the catalog, since a part names an image that runs on their node,
and only a part of provider `container`: one of provider `node` is
provided by the node itself, and only Keg's own is one:

```
keg workspace catalog add keg.part.toml
keg workspace catalog rm NAME   # workspaces that have it keep it
```

A part file:

```toml
name = "valkey"                   # a lowercase letter, then letters, digits and -
kind = "cache.redis"              # the contract with the app
provider = "container"            # or "node": Keg's own postgres alone
description = "One line of what it is."
# uses = ["sql.postgres"]         # optional: kinds of the workspace's parts it
#                                 # uses (see "A part that uses another")
# roles = "postgrest"             # optional: a set of roles the node makes in the
#                                 # sql.postgres it uses: postgrest or gotrue
# hint = """                      # optional: a few lines on how to use it,
# Read it back with …             # at most 1,200 characters, shown as written
# """

[container]
image = "valkey/valkey:8.1.12-alpine@sha256:…"  # pinned by its contents
port = 6379                       # the one port it answers on
memory_mb = 128                   # out of the workspace's
data = "/data"                    # kept while the workspace stops; optional
disk_mb = 256                     # the space for it (256 when not said)
cmd = ["sh", "-c", "exec valkey-server --requirepass \"$VALKEY_PASSWORD\" …"]
# entrypoint = ["sh", "-c", "…"]  # in place of its image's (then its command
#                                 # is cmd alone); optional, see parts/s3.toml
ready = ["sh", "-c", "valkey-cli -a \"$VALKEY_PASSWORD\" ping | grep -q PONG"]
# ready_http = "/health"          # or, for an image with no shell: a path the
#                                 # node asks for on its port, ready at 2xx

[container.env]
VALKEY_PASSWORD = "{password}"    # {password}, {host}, {port}, what a kind it uses
                                  # gives ({sql.postgres.DATABASE_URL}), its roles'
                                  # names ({role.anon}) and its secrets ({secret.jwt})

# [secrets]                       # optional: kept for the workspace, sealed
# jwt = "hs256"

[gives]                           # {host}, {port}, {password}, {password_basic},
REDIS_URL = "redis://:{password}@{host}:{port}"  # {role.NAME}, {secret.jwt.ROLE}

[hosted]                          # what it becomes at release, checked by propose
needs = { db = true }             # db or logs, as keg.yaml's needs; Valkey has none
```

A part of provider `node` has no `[container]`; it may have `[node]`
with `disk_mb`, the most its data may keep (512 when not said), and its
`[gives]` may also name `{user}` and `{database}` (see
`parts/postgres.toml`).

A key the node does not know is refused by its name. `cmd`,
`entrypoint` and `ready` are words, and name no `{…}`: a secret goes in
`[container.env]`. `{password_basic}` is `keg:` and the password in
base64, for an `Authorization: Basic` header (see parts/otel.toml); it is
filled in `[gives]` alone. `{secret.NAME}` is filled in `[container.env]`
alone, and `{secret.NAME.ROLE}` (a token) in `[gives]` alone; a set or a
kind of secret the node does not know is refused, as is a role of no set
the part asks for, and a second part of a workspace asking for a set one
has. A `hint` names no `{…}` at all. A part may not give
`PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`, `PWD`, or a variable that
begins `KEG_`, `LD_`, `OPENAI_` or `ANTHROPIC_`. The part is ready when
`ready` ends with 0, asked every quarter of a second for up to a minute;
one that is not is not added, and the answer says why. `ready` is run in
the part, so an image with no shell names a program it has (the built-in
parts' images are Alpine's, with `sh` and `wget`, but for `rest`'s and
`auth`'s, which have their server alone and say `ready_http`; a part with
neither is ready once it has started). An image with no shell may say `ready_http` instead, a path
the node itself asks for over HTTP on the part's slot, ready once it
answers 2xx (as `rest` does); not both.

### Stacks: parts added together

A **stack** is a named list of parts of the catalog, added to a workspace
and removed from it in one call, so that "a web backend" is one step.
Eight are built in (`parts/stacks/*.toml` in Keg's repository): three
lightweight defaults, SQLite first, and five recipes with Postgres, for
when an app needs it (`parts` and `keg workspace catalog ls` list the recipes
apart):

| Stack | Its parts, in order | Their data | Their memory |
|---|---|---|---|
| `web` | `sqlite`, `s3`, `otel` | 256 MB | 128 MB |
| `events` | `sqlite`, `nats`, `otel` | 128 MB | 128 MB |
| `agent` | `sqlite` (state and memory), `nats` (triggers and queues), `otel` (traces, logs and metrics), `s3` (files) | 384 MB | 256 MB |
| `web-postgres` (recipe) | `postgres`, `valkey`, `s3` | 1,024 MB | 256 MB |
| `events-postgres` (recipe) | `postgres`, `nats`, `otel` | 640 MB | 128 MB |
| `agent-postgres` (recipe) | `postgres`, `nats`, `otel`, `s3` | 896 MB | 256 MB |
| `data-postgres` (recipe) | `postgres`, `rest` (a REST API over it) | 512 MB | 64 MB |
| `backend-postgres` (recipe) | `postgres`, `rest`, `auth`, `s3` (below, "A backend in one call") | 768 MB | 256 MB |

The parts `postgres`, `rest` and `auth` are recipes too. Asked for by its
old name, `data` or `backend` is refused, naming its new one.

A workspace of 1 GB (Keg Cloud's) takes any one of them. `sqlite` and
`otel` take none of its eight slots (nothing of theirs runs in it), so
`web` and `events` use one slot each and `agent` two, the rest free for
parts added after; each Postgres recipe uses one slot for each part it
runs. A stack too large for a workspace is refused whole, saying which
part did not fit and why (`the stack web-postgres does not fit in site,
so nothing of it was added: adding valkey after postgres, the data of
site's parts would take 768 MB, more than its folder's 512 MB, …`).
**A workspace that added `web` before it was SQLite first** (when it was
`postgres`, `valkey` and `s3`) keeps what it has: removing the stack
`web` now removes the parts `web` names today that the workspace has
(`s3`), and leaves `postgres` and `valkey`, which go with `keg workspace catalog
rm` or as the recipe `web-postgres`. `agent` names no part for
the model: a workspace given the model already has `OPENAI_BASE_URL`,
`ANTHROPIC_BASE_URL` and their keys in every run (see [Giving a
workspace the model](#giving-a-workspace-the-model)).

```
keg workspace catalog ls            # the parts, then the stacks, each with its parts
keg workspace part site add agent   # each of its parts, ready, in one call
keg workspace part site rm agent    # each of its parts the workspace has, data and all
```

At the connector door the same is `part_add` and `part_remove` with the
stack's name; `parts` lists the stacks in a section of their own. Adding
a stack is all or nothing as far as its checks go: before anything is
started, the whole set is checked as adding its parts one by one would
check each (eight slots, 1,024 MB of memory together, the data within the
folder, no variable given twice, and for `postgres` the room in the
workspaces' Postgres, of the node and of the identity), and nothing is
added if any of it does not fit. Parts the workspace has already are kept
and are no error (`it had valkey already, which is kept`). The images the
new parts need are fetched together, and the parts are started together
(in a running workspace; a stopped one is started once, with all of
them). If one of them does not start, every part this call added is
removed again, with its data, and the answer says which and why. The
answer to a stack lists every variable now given, each part's hint and the
stack's own.

Removing a stack removes each of its parts the workspace has, with the
data each kept, a part that uses another before it, and says which; a part of it the workspace does not have
is no matter, and parts of no stack are untouched. A stack adds nothing a
part does not: it is names of parts, never an image, a command or a
setting of its own.

**Your own.** A person adds a stack to the catalog as they add a part,
from its file, kept in the node's database beside their parts:

```
keg workspace catalog add keg.stack.toml
keg workspace catalog rm NAME   # workspaces that have its parts keep them
```

```toml
name = "cache-and-queue"            # as a part's name, and no part's or stack's
description = "One line of what it is."
parts = ["valkey", "nats"]          # 1 to 4, each once: parts built in or your own, no stack
# hint = """                        # optional, as a part's: shown as written
# …
# """
```

A key it does not know is refused by its name, so a stack can carry
nothing but these. A name is a part's or a stack's, never both: neither
may take the other's, nor a built-in one's. A part it names that is not
in the catalog is refused when the stack is added to a workspace, by its
name.

### A backend in one call

`part_add backend` (or `keg workspace part site add backend`) gives a
workspace what an app built on Supabase is made of, each part ready:
Postgres, a REST API over it with row security (`rest`), sign-up and
sign-in (`auth`), and an S3 store. Every new run then has:

| Variable | What it is |
|---|---|
| `DATABASE_URL`, `PGHOST` and the rest | the database, as the workspace's own role, which owns it |
| `REST_URL` | PostgREST over the schema `public` |
| `AUTH_URL` | GoTrue: `/signup`, `/token?grant_type=password`, `/user`, `/admin/users` |
| `API_ANON_KEY` | Supabase's anon key: a request as `$API_ANON_ROLE` |
| `API_SERVICE_KEY` | Supabase's service key: a request as `$API_SERVICE_ROLE`, and auth's admin API |
| `API_ANON_ROLE`, `API_AUTHENTICATED_ROLE`, `API_SERVICE_ROLE` | the roles' names, for `GRANT` and `CREATE POLICY` |
| `S3_ENDPOINT`, `AWS_…`, `S3_BUCKET` | the store |

A table each person sees their own rows of:

```sh
psql <<SQL
CREATE TABLE notes (id serial PRIMARY KEY, owner uuid NOT NULL DEFAULT auth.uid(), body text NOT NULL);
ALTER TABLE notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON notes TO $API_AUTHENTICATED_ROLE
  USING (owner = auth.uid()) WITH CHECK (owner = auth.uid());
GRANT SELECT, INSERT ON notes TO $API_AUTHENTICATED_ROLE;
GRANT USAGE ON SEQUENCE notes_id_seq TO $API_AUTHENTICATED_ROLE;
NOTIFY pgrst, 'reload schema';
SQL
```

And an app of Node alone (18 or later) that signs up, signs in, writes
and reads them:

```js
const { AUTH_URL, REST_URL } = process.env;
const post = (url, body, token) => fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json',
             ...(token && { Authorization: `Bearer ${token}` }),
             Prefer: 'return=representation' },
  body: JSON.stringify(body),
}).then((r) => r.json());

const person = { email: 'ann@example.com', password: 'a-long-password' };
await post(`${AUTH_URL}/signup`, person);
const { access_token } = await post(`${AUTH_URL}/token?grant_type=password`, person);

await post(`${REST_URL}/notes`, { body: 'hello' }, access_token);
const mine = await fetch(`${REST_URL}/notes?select=body`, {
  headers: { Authorization: `Bearer ${access_token}` },
}).then((r) => r.json());
console.log(mine);   // [{ body: 'hello' }]; another person's token sees [], and so does none
```

(Save it as `app.mjs`, and `node app.mjs`.) Supabase's own clients take the
two URLs apiece: `@supabase/auth-js` `new AuthClient({ url: AUTH_URL })`,
and `@supabase/postgrest-js` `new PostgrestClient(REST_URL, { headers })`
with the access token; `createClient` of `@supabase/supabase-js` wants a
single address of Supabase's own shape, which this is not.

What it is not, and what it costs:

- **No realtime.** Nothing pushes a change; use `nats` (a part), or
  `LISTEN` and `NOTIFY` over `DATABASE_URL`.
- **No email.** No part reaches anything outside its workspace, so a
  sign-up is confirmed at once, and no confirmation, magic link or reset
  is sent; no sign-in of another's (Google, GitHub).
- **Reached by the workspace alone.** `REST_URL` and `AUTH_URL` are on
  the workspace's walled gateway: its own commands reach them (a dev
  server there may pass `/rest` on to `REST_URL`, so a browser at its
  preview sees one address); another workspace and the internet do not.
  A browser you let in to the app's preview may reach them too, at
  `/.keg-part/rest/` and `/.keg-part/auth/`, once attached (see "A part
  through its app's preview").
- **No storage API.** The store is S3, with its keys; Supabase's storage
  API, with policies of its own, is not a part.
- **No role bypasses row security**, not even the service role: a policy
  names `$API_SERVICE_ROLE` where it should see every row. Safer than
  Supabase's default, and a policy more to write.
- **The service key is in the workspace.** Whoever runs a command there
  owns the database already and could grant themselves anything, so it
  gives them nothing new; never put it in what a browser loads.
- Four of the workspace's eight slots; 768 MB of a 1 GB folder, so a
  larger folder for more beside it; the workspace's own role keeps 3 of the slot's 10 connections
  (rest holds 4, auth 3).

**Not in this release:** the console and the Mac app do not show parts
yet; a part of provider `node` of another kind (an account in the
node's NATS, a bucket in a store the node runs), a shared service of the owner's own, an owner's own part of provider `node`, settings a stack gives its parts, and changing a
running workspace's wall without stopping it.

## SQLite, the default database (experimental, `parts`)

SQLite first: a database is a file the app opens in its own process.
Postgres exists as a recipe, for when an app needs it.

**In a workspace**, the part `sqlite` (provider `local`) runs nothing and
takes no slot, memory or data of the node's. Added, the node makes
`/work/.keg-data` in the workspace, as its own user, by one fixed
command (`mkdir`, `chmod 700`, a `.gitignore` of `*`), again each time
the workspace starts; every new command is given `SQLITE_PATH`
(`/work/.keg-data/app.db`) and `DATA_DIR`. Removing the part leaves the
file: it is the workspace's. `propose` refuses a commit with anything in
a `.keg-data/` folder: data never travels to a release.

**Released**, `needs: { sqlite: true }` in keg.yaml gives the service a
**durable folder** of its own, per environment and service, at `/data`,
and `SQLITE_PATH=/data/app.db`, `DATA_DIR=/data` (neither may be in
`run.env` or `needs.secrets`). It starts empty. It is mounted, data only
(nosuid, nodev, noexec), in the new release, in the old one while the new
one comes up beside it (SQLite's WAL works across them: one host, one
file), and in the migration; kept across releases, rollbacks and
restarts; **a rollback does not roll its data back**. Migrations must be
backward compatible for one release (expand, then contract). It is given
to the user the release runs as (`run.user`, or the image's) and shut to
every other (0700); a later release as another user is refused. Only a
person removes it, with its backups, not while the service is deployed
there: `keg service data rm SERVICE --env ENV` (or one backup alone, `--backup
NAME`). An environment with a folder is not removed.

**One total, sized to what is stored.** Tenant data together never
passes one total, the node's setting `keg service data pool --size 4g` (256 MB to
1 TB; by default a quarter of the disk's free space, 1 to 16 GB, fixed the
first time; it may be raised, and lowered to no less than what is given
already; on Keg Cloud, the instance's first start sets it to a quarter
of the instance's disk, 4 to 64 GB). It is held by the kernel with no lag, in two journaled
ext4 filesystems allocated on the node's disk as they grow: the pool
(`keg-pool`), where the folders of environments where a person approves
are; development's (`keg-pool-auto`), where the folders of environments
that apply releases by themselves are, with blocks and inodes of its
own; and the node's backups' (`keg-pool-backups`), which no release's
container ever has mounted.
**Each service's backups may hold three times its database's size (at
least 16 MB), and only its own older backups are ever taken to make
room. Both filesystems start small and grow out of the one total as they
are used, but the pool never grows into the room held for every
service's next backup, and no backup is given room held for another
service's.** The rule, with `T` the total, `P` the pool's size, `U` what
the backups' filesystem uses, and for each service `db` the blocks of its
`app.db` and log, `kept` the blocks of its kept backups, `allowance =
max(16 MB, 3 x db)` and `room = max(allowance, kept) - kept + db + 1 MB`:
the pool grows only while `P + U + sum(room) <= T`; each service's room
is held for it whenever that holds, and otherwise stays as last held (a
database grown since is given no room taken from another); a backup runs
only where, after its own older ones go, `U + 2 x its length +
sum(others' held room) <= T - P` (a Postgres dump of data that does not
pack may be longer than its database, so its length is taken a quarter
longer wherever there is room for that). A folder has no size of its own: any
service may use the pool while it holds, so **one service can fill it
for all**; past it, a write fails with ENOSPC (SQLite: `SQLITE_FULL`,
"database or disk is full"), and succeeds again once space is freed.
The folders' filesystems are glanced at 100 times a second while they are
written to (20 times at rest) and grown (by half, at least 128 MB) where
less than half of what is used, at least a sixteenth of the total up to
192 MB, is free (32 MB where the node's disk has no more to spare): so a file of 1 GB written at 2 to 4 GB a second into a
pool at rest finds room (measured on Linux arm64). A total of less than
2 GB has no such room to spare and keeps 32 MB: there, and on a computer
too busy to look in time, an app that writes hundreds of MB a second can
meet ENOSPC before the total is reached, and finds room again a moment
later.

**Files count as bytes do.** ext4 holds a fixed number of files at each
size, and gets more only as it grows. The folders' filesystems are made
with room for 16,384 in each 128 MB (one for each 8 KB, twice an
ordinary Linux disk's; it takes 3% of the space), and are grown where
less than half of the files in use, at least 8,192 (or half of what a
small one holds), could still be made. One made by Keg 0.15.41 or
earlier holds 4,096 in each 128 MB, and ext4 cannot change that: it is
kept as it is, with nothing in it moved, and is grown for files sooner
instead, so many small files take more of the total there (about 32 KB
each). One that takes no more at its largest, in bytes or in files, is
said to be full among the node's warnings (`keg ps`, `keg system ls`,
the console, the Mac app) and as an event (`data.pool_full`), with the
three services that hold most of it and what to do; a new folder is
then refused in the same words, without the other services' names; an
agent is shown the warning without them too. One that could not be grown
because the node's disk was full is tried again each second, from the
size its disk really is.
ext4 is not shrunk while
in use: space once given to either filesystem stays with it (still
counted in the total) after the data in it is removed; there is no
compacting command. So once one service has grown the pool to its most,
a new service's folder is refused, saying so, until a person makes the
total larger (`keg service data pool --size`). **Development leaves production
its reserve, and production is safe only while it fits in that
reserve.** Development's filesystem (`A`) is counted in the total as
the pool is (`P + A + U + sum(room) <= T`). It and its services'
backups (kept and held) never take the reserve `R = max(T / 4, what the
environments where a person approves need, 8 x 17 MB)`. What they need
is their databases with a step to grow (half of them, at least 64 MB),
their backups kept, and the room for their next. Development also never
takes the last room a new folder of theirs needs, beside the pool as it
is and everything the backups' filesystem uses and holds.
So a development agent that fills everything it may, in blocks or in
inodes, leaves production room to make a folder, write, grow, back up
and migrate (the e2e does exactly that). A new development folder, or a
development backup that would reach into the reserve, is refused, saying
so. Development can use everything except the reserve: raise the total
to give it more. The limit: ext4 is not shrunk, so what development's
filesystem was given it keeps, even once it is empty. If production
later grows past the reserve, it can only use what is still free, and
development's space is not given back to it. Raise the total before
that happens. A folder stays in the filesystem it was made in,
so an environment's policy is not changed between applying releases by
itself and involving a person while it has durable folders (`keg env
add` refuses, naming them: a person dumps and removes them first, then
restores). Both filesystems' disks are
allocated in full as they grow, so the total is real disk the node
gives up. The guards: `keg service data ls` shows the three, what the pool
and development's may still grow to, how many more files each has room
for, the reserve, and what each service's folder (measured by a walk
that follows no link, within limits, "at least" past them) and backups
use of their allowance; an event (`data.pool_filling`), a status line
and one of the node's warnings at 80% and at 95% of the total, or of the
files the pool can hold (the warning names the three services that hold
most, to a person only). The node keeps at most **16 durable
folders** (a count, not a size), of which environments that apply
releases by themselves hold at most 8, and each of them at most 4, so
development never takes production's slots (one more is refused, naming
the limit and saying what a person can remove; a change set making a new
one says so; counted and recorded in one transaction); a new folder is
also refused where the total no longer holds its 16 MB of backups beside
everyone else's. Backups are the node's: each is in a folder of root's,
recorded in the node's database (name, kind, blocks, digest, time, the
SQLite version that made it), and listing, rotating, room and `--backup
NAME` all come from that record; a file there with no record is removed
as the node starts, and one copied in whose run ended before it was
marked done is kept where it is the file recorded (its digest), and
removed otherwise. A folder keeps its 7 newest daily backups, its 3
newest before a migration, its 2 newest before a restore, and before a
release that names no migration its 2 newest, and of those two kinds the
first of the last day too, each kind
to its own count, and a backup the same as the newest is not kept twice.
To fit in its allowance, a backup takes away only that service's own
older backups, oldest first of each kind, as far as needed, never its
newest daily one, its newest before a migration, its newest before a
restore, nor one a restore is reading (`data.pool_freed` names each);
where the total holds the new one beside them, they go only once it is
kept, so a backup that fails takes nothing away. Where
it cannot fit, nothing is taken away, the backup is refused, and a
migration it was for does not run; the change set says what a person can
free (`keg service data rm SERVICE --env ENV --backup NAME`, or a larger total).
The tool writes one file into a fresh filesystem of its run's own (an
ext4 made for the run, its disk a sparse file on the backups'
filesystem, mounted with no devices, setuid programs or programs), so
the kernel holds all it writes, however many files, to that size: twice
the cap and ext4's margin of 1 MB and a thousandth for a backup, the
cap and the margin for a dump or a restore's check. That size is held
for the run from before it is made until it is taken away, beside every
other run's, so a tool turned hostile by a crafted database cannot fill
the filesystem that every environment's backups share. Each file it
writes is held to the cap too (`RLIMIT_FSIZE`), so a file that grows or
lies while it is copied is stopped there. The node then takes that file,
following no link, checks it is a plain file of one name within the
cap, and copies it in, through the handle it checked, only where what
the run's filesystem holds and the copy stay within what was held for
the run; the run's filesystem is then unmounted and its disk removed,
and one a run left (the node went down) is taken away as the node
starts. One run at a time per folder. `keg service data rm`
moves the folder and its backups into graveyards of root's at once (its
name and its slot are free again) and removes them from the next second
on, at most a second of work each second, on a thread of its own,
following no link; what cannot be removed
is counted and shown by `keg service data ls` and tried again after a wait that
doubles, 2 s to 10 minutes; resumed when the node starts.

**When a release waits.** It applies by itself where the environment
applies releases by itself (`auto`: development). Where the policy
involves a person (`person`, `manual`: staging and production), SQLite
adds a reason to wait only when the release runs a migration
(`release.migrate`) against a folder that holds data; the change set says
either "applies by itself: nothing is overwritten" or "Why it waits: The
migration X will run against data kept in ENV and cannot be undone by a
rollback". Just before such a migration runs (anywhere), the node takes a
backup and names it in the change set (`keg service data restore SERVICE --env
ENV --backup NAME`); none taken, the migration does not run there,
and where releases apply by themselves it runs all the same, said in the
change set and by a `data.backup_skipped` event. A Postgres database
(`needs.db`) is backed up the same way: see "A released service's
Postgres database: a backup before each release". A release that names no
migration is backed up too, by the easier rule there. A migration runs at most
`release.migrate_timeout` seconds (15 minutes by default, an hour at
most); where releases apply by themselves, at most five minutes, and its
backup before waits at most a minute for the folder and runs at most two
(a daily backup of the folder gives way to it, until it is kept), so development never
holds the node's one-change-set-at-a-time queue long; where a person
approves, the limits are as set.

**Backups, dumps, restores.** Daily, and before each release and
each restore. **A backup is of `app.db` and its log only**: other files
in the folder are not backed up, and where there is no `app.db`, none is
taken and the change set says so. It guards against a release's accident
(a migration gone wrong), not against the app's own code removing its
data, which a backup taken after keeps as it is. Made by Keg's own
script, never by the node opening a tenant's file: in a container of the
official `python:3.13-alpine`, pinned by its digest (bumped with Keg's
releases, for SQLite's fixes; each backup records the SQLite that made
it), that sees only the folder (`/data`) and a fresh filesystem of its
run's own (`/out`; for a restore's check, no `/data`: what it reads, in a folder
of root's mounted read-only at `/in`, and `/out`), with no network, no capability, no
new privileges, 256 MB of memory, 64 processes, 64 open files, one CPU,
16 MB of its own writes, run as the folder's user, stopped past its time
(a minute and a second for each 8 MB of the file, at most 30 minutes). It
opens `app.db` only as a plain file (no link, no pipe), read-only
(`mode=ro`, or `rw` where SQLite must recover a log, never one that
makes a file), and checks that every file SQLite then holds open is that
file or its log, so a name swapped meanwhile is refused; with SQLite's
defensive settings, no trigger, view, trusted schema function or
extension, and limits; it copies pages with SQLite's online backup.
`keg service data backup`, `keg service data dump` (streamed into the node's
store, which is outside the total: a dump is the node's blob, counted with its
other blobs, never
held whole in memory), and `keg service data restore SERVICE --env ENV (FILE |
--backup NAME)`: no release is applied meanwhile; the file is staged in
a folder of root's no release sees and checked to be the one the node
recorded (a backup's digest, or the dump's, the backup lent readable and
given back through the node's own handle on it); the tool, given that
folder read-only and one of its own, and no `/data`, unpacks it into its
own and checks it (SQLite's header, a
page size SQLite makes, at least one page, and `PRAGMA integrity_check`,
stopped past ten minutes or the tool's own time, whichever comes first,
opened immutable so no journal or log beside
it is read, a WAL file given a rollback journal's header); a backup of
what it replaces is taken; every container that has the folder is
stopped; then the node itself puts it in place, opening the checked file
and entering the service's folder only by handles that follow no link
(nothing is done by name in a folder the tool or a service could write): whatever stands beside `app.db` that
SQLite would replay (`-journal`, `-wal`, `-shm`, an earlier restore's
names) or in its place (a folder, a link) is taken away, the file is
written under a fresh name, given to the folder's user and renamed over
`app.db`, and read back and compared with what was checked; and the
service is started again (as for Postgres, below: room is looked for before
it is stopped, and one that does not start is tried again);
`--kind sqlite|postgres` where a service has both. A dump this node did
not make, or made of another service or environment, needs
`--made-elsewhere`, and the refusal says which goes where. All a
person's: agents and members are refused. A node that restarts with no
network starts its services with folders from the images it has; one
whose `parts` was turned off keeps its folders mounted for the services
that have them (only a new folder needs `parts`).

## A released service's Postgres database: a backup before each release

Not experimental: it comes with `needs.db`, which is not. Just before each
migration of a release (`release.migrate`) whose service has a database
in the node's shared Postgres (`needs.db`), in every environment, the
node takes a backup of that database and names it in the change set,
with the command that restores it. (A release's first migration has
none: its database is made with it.) Where it cannot be taken (pg_dump
fails, runs past its time, or the backup has no room) the migration does
not run where a person approves releases (staging, production), and the
change set says why; where releases apply by themselves (development) it
runs all the same, said in the change set and by a `data.backup_skipped`
event. SQLite's backup before a migration follows the same rule.

**A release that names no migration** is backed up as well (new in
0.15.45), its Postgres database and its durable folder's `app.db`, in every
environment, a rollback too: an app may change its tables, or take rows
away, as it starts, and Keg cannot know. The backup comes before anything of
the new release runs, and before the old one is stopped or its port closed
where that is to happen (`replace: stop-first`, a `run.port` added or taken
away), so nothing is stopped longer for it; what the old
release writes after is not in it. **It never holds the release back**:
where it cannot be made, the release goes live and the change set and a
`data.backup_skipped` event say why. It is not begun with for data over
5 GB, and is given up after five minutes (2 GB and two minutes where
releases apply by themselves), counted from the wait for another run on the
same data to the file's being kept, both kinds of data together. **As long,
every other change set waits**, and if this service is down it stays down
until the backup is over; a start of it that is under way ends first. Other
services that stop meanwhile are started again as at any time (before
0.15.46 they waited too).
Measured in a Linux container on an M5 Max, it adds 0.2 seconds for an empty Postgres database and 47 seconds
for one of 1 GB, half of which packs. The change set says before the yes
which it will be: a backup is made, there is no room for one, or the data is
too large, and then how old the last backup is.

**It takes no room from any other backup.** What these hold is left out of
all the room above: none is held for the next, and no new folder is refused
for them. Any other backup that needs the filesystem's room takes them away,
whichever service's they are, the oldest first and each service's first of
the last day after all others (`data.pool_freed` names each); no other kind
goes so. The one that is restored from stays meanwhile, and is counted. One
of them takes away only its own service's older ones, and never the first of
the last day: a release that did harm is often followed within minutes by
the way back and by further tries, and none of these takes the copy from
before it away. Where there is then no room, none is made and the change set
says so.

**It can take room from the folders.** The backups' filesystem never
shrinks, so what it was grown by for these the pool can no longer have, also
once they are gone. It is grown for them no further than other backups may
need anyway, or else than half the total, and only so far that the folders
can still become twice as large as they are. A service whose folder is to
hold more than half the total, mostly in files other than `app.db`, may
therefore find its disk full sooner than on 0.15.44: `keg data ls` says how
far the pool may grow, and `keg data pool --size` makes the total larger.
All those of environments that apply releases by themselves stay within a
quarter of the total.

**Going back to 0.15.44**: remove them first (`keg service data ls`, `keg
service data rm SERVICE --env ENV --backup NAME`). It does not know the kind:
it counts them in the allowance and never takes them away, so that once the
database is much smaller than they are no backup before a migration fits, and
the migration does not run where a person approves releases.

Not backed up before a release, and said so at the yes: what a companion keeps (`needs.nats`, `needs.s3`,
`needs.cache`), which would have to stop for it, and the data of an app with
`uses: [data]`.

**Kept and counted as SQLite's backups are.** In the node's backups,
within the one total (the database itself is the shared server's, outside
it): the same record, three before a migration, two before a restore
(and the first of the last day) and, for
a service that asks for `copies:`, seven daily ones (below), the same
allowance (three times the database, at least 16 MB, the database's size
being `pg_database_size`), the same room rule (only its own older
backups make room for a new one; never another service's). The first
one on a node makes the space for data, as a SQLite folder's does.
`keg service data ls` lists them beside the folders, marked as a Postgres
database's, with its size when last backed up; `keg service data rm SERVICE --env ENV --backup NAME` takes one away.

**Daily, for a service that asks for `copies:`**. Looked
at each hour, the first time five minutes after the node starts, on a
thread of its own. A release of the service, from the moment it is applied
to its end, or a restore of its database, has a dump that runs stopped at
once, in every environment: neither waits for it with the
one-change-set-at-a-time queue in its hand, and a dump would keep a
migration from its locks. None begins while any release is applied. One
that gave way or was put off is looked at again in five minutes. Daily
ones and those before a change never stand in each other's way: a daily
one takes only older daily ones away, beyond the allowance if need be
(never beyond the total), and the newest daily one is not counted against a
backup before a change.

**How it is taken.** `pg_dump`, of the pinned image the shared server
runs, in a container of its own, connecting over the node's bridge as
the service's own role (its password the one the node keeps, in a file
of the run's): it reads
that database alone and only what that role may. As the image's
`postgres` user, with no capability and none to gain, 256 MB of memory,
32 processes, a lock wait of 30 seconds; and nothing of the node's but
the run's own filesystem, of a fixed size, at `/out`, which the kernel
holds it to. Its custom format, compressed. Stopped past a minute and a
second for each 8 MB of the database (two minutes at most where releases
apply by themselves). The node takes the one file it leaves, a plain
file within its cap, as it takes a SQLite backup (digested, copied in by
its own handle); it never reads it as SQL: the bytes are the tenant's.
The dump is the change set's first step, so like the migration after it
it runs in the node's one-change-set-at-a-time queue: a large database's
dump holds other services' change sets for as long as it takes, within
its time (as SQLite's backup before a migration does). It takes no other
lock of the node's but the database's own. A table whose row security is forced on its owner cannot be
dumped by that role whole: the backup fails, and so, outside
development, does the migration (turn it off for the release, or take
the risk in development).

**A restore** is a person's: `keg service data restore SERVICE --env ENV
(FILE | --backup NAME)`, done as a SQLite folder's is, and **the service
is stopped for it**, whether a backup or a file takes the database's
place (`keg service data copy` too). No release is applied meanwhile, and a start
of the service that is under way ends first. The service's
running release is stopped and seen to have ended; the role's sessions
on its database are held to one at a time, the restore's own (undone
after, and as the node starts for a restore it went down in); every
other session on the database is ended by the server's superuser, all
at once, then up to ten seconds waited for them to go ("something is
still connected" otherwise), so no lock or open transaction is waited
on; what is there is backed up. Where that cannot be done, nothing is
restored; only a file or a copy goes on without it where releases apply
by themselves (development), and says so, with a
`data.backup_skipped` event. **Room is looked for before anything is
stopped**: Keg starts nothing with less than a twentieth of the disk free
(from 64 MB to 2 GB), so a service stopped there would stay down. The new
data is counted at twice the length of its file (the file, and as much in
the database), and may take more. The answer names the backup and says how
many tables there were and are. The backup is copied, streamed and checked against
its digest, into the shared server's folder as a file of the server's
user's alone (0600; never through kegd's memory); in its container
`pg_restore` makes it SQL and hands it straight to `psql`, as the
service's own role, in one transaction, after taking away every schema
the role owns (`public` made again; never another role's, never the
system's): every backslash command is refused by a key of the node's
that the backup cannot know, and where anything fails nothing changes.
It is held to its time, a minute and a second for each 8 MB of the
database, of a file of SQL, or of ten times a compressed copy, whichever
is longest, and 15 seconds more: then
its `psql` is killed, and the server, seeing its client gone (checked
each second), ends what it was running and rolls the transaction back.
(The node's own statements also have a `statement_timeout` and a 30
second `lock_timeout`; a dump's own first lines turn those off for its
statements, so the kill is what holds them.) So a backup that would take
longer (an index on a function that sleeps, say) fails, changes nothing,
and says so. The restore's session runs as the role itself (`role=none`: a
role it may become, set for its sessions, is not used) with the system's
search path. Whatever became of it, every other session on the database
is ended again (a statement that outlived its killed client, having
turned the server's check off, is ended so). Then, with the node's queue
already free and the database's lock still held, the role's password
and settings and its sessions' limit are set again by the server's
superuser, from a file of the node's (never on a command line, and not
written to the server's log should it fail), held to 30 seconds a
statement and 10 a lock. Where that cannot be done the person is told
plainly (the role may keep a password or settings the restored data
set), `keg system ls` says so, and it is tried again as the node starts
and at the next restore. A restore the node went down in is marked
before it begins. As the node starts, what the restore left running is
ended, the role is set again, and the service is started again with the
others; `keg ps` and `keg system ls` say whether the database holds what
was there or what was put back, and which backup has what was there,
until the next restore or for a week. The staged file is
removed (one a restore cut short left is taken away as the node starts
and before the next restore); and the service is started again, whatever
became of the restore. So is one that had not come up after a restart and
was being tried again: its data may be why. Where it does not start, such
as on a disk that filled up meanwhile, the person is told, and it is tried
again as after a restart, at least every five minutes. A node that went down meanwhile starts its
deployed services as it starts.

**A file** (`keg service data restore SERVICE --env ENV FILE`, with
`--made-elsewhere` where this node did not make it) is `pg_dump`'s
custom format, its plain SQL, or SQL written by hand, whose tables go to
the schema `public` where it names none. It is looked at before anything
is stopped: a custom file is read to its end by `pg_restore`; a file that
begins as `pg_dump`'s SQL must have `pg_dump`'s last line; one with no
statement, or with zeros in it, is refused. SQL written by hand has no end
to look for: `SELECT 1;` empties a database, and the backup is the way
back. Whether a restore was kept is looked at, not assumed: a file that
ends the node's transaction itself (`COMMIT;`) and then fails is said to
be partly in, with the backup's name.

**The password of the dump.** `pg_dump` reads the role's password from a
file in its run's own filesystem, its user's alone (0600), never from
its environment; and its container, as SQLite's tool's, is Keg's own:
no one but the person at the node's own socket reaches into it.

## NATS, S3 and a cache beside a release (experimental, `parts`)

A workspace's `nats`, `s3` and `valkey` parts have a counterpart once
released. In keg.yaml:

```yaml
needs:
  nats: true    # NATS with JetStream, in NATS_URL
  s3: true      # an S3-compatible store with the bucket work, in S3_ENDPOINT and AWS_*
  cache: true   # a Redis-compatible cache, in REDIS_URL
```

Each is true or false. The service is given the same variables the
workspace part gives, by the same names. keg.yaml may not set them
itself, in `run.env` or `needs.secrets`.

**What runs.** Each one is a **companion**: a container of the part's
own pinned image, command, memory and CPU (128 MB and one CPU each),
one for each environment and service. It starts with the first release
that asks for it and is kept running across releases. A companion is
walled tighter than a release. It never runs as root, has no
capability, reaches nothing at all, and publishes nothing. Only the
node reaches it, on its one port.
It is one of Keg's own containers: only the person at the node's own
socket may run a command in it, read how it was asked for, stop it or
remove it. An agent, a member, a service and a door are refused. No one
may make or rename a container to a name starting `keg-companion-`.

**Who reaches it.** The service reaches its companion through a relay
the node keeps on its own bridge's gateway. The relay looks at where
each connection comes from. It passes a connection on only from the
address of one of that service's containers in that environment: the
release, the one coming up beside it, or its migration. It closes any
other connection before reading or sending anything. So another
service, another environment and a workspace do not reach it, through
the relay or directly. Because of this, a service with a companion is
given an address of its own on the node's bridge even when it publishes
no port.

**Credentials.** The node makes a password for each environment,
service and companion: 24 random bytes. It is kept sealed with the
node's secrets, the same at each release, and never the workspace's. It
reaches the companion through its environment and the release through
its variables, and nowhere else: not in a change set, an event or a
log.

**Data.** Each companion keeps its data in a durable folder of the
node's one pool, named `SERVICE.NEED` (for example `shop.nats`), owned
by the part's user. It counts in the one total like a service's folder,
and is listed by `keg service data ls`. It starts empty: data never travels
from the workspace.

**Backups and restores.** The node backs a companion's folder up as it
does a SQLite folder: daily, when a person asks (`keg service data backup
SERVICE.NEED --env ENV`), just before its image changes with an upgrade
of Keg, just before it stops because a release no longer asks for it or
the service is removed, and just before a restore. Its backups are kept
to the same counts (seven daily, three before a change, two before a
restore and the first of the last day), may hold the same three times its size (at least 16 MB), take
away only its own older ones, and are listed by `keg service data ls`, all in
the node's one total.

- *Consistent by stopping it.* A backup is taken with the companion
  stopped, and it is started again at once: NATS's JetStream files,
  Valkey's append-only files and the S3 gateway's objects are each
  written in pieces that a copy taken while they run could cut between,
  and each has written all it holds once stopped. The service is without
  its companion for that moment (the stop, the copy of a folder of at
  most a few hundred MB, the start and the wait until it is ready: a few
  seconds), once a day and when a person asks. A connection open to it
  is closed; the release's own client connects again. Another
  companion on the node starts and stops as usual meanwhile. Where it
  does not start again, it is tried twice more within a quarter of a
  minute; still down, `keg ps` and `keg system` say so and why, an event
  `companion.down` is written, and the node tries again every five
  minutes (a new release of the service starts it too).
- *What is kept.* Its folders and plain files, as an archive. A link, a
  pipe, a socket or a device in the folder is left out, never followed
  or opened. The same tool as SQLite's does it, in the same container
  (the folder's user, no network, no capability, its own filesystem for
  what it writes), and refuses a folder deeper than 32 folders, with
  more than 100,000 entries, or whose files hold more than the backup
  may (a sparse file counts at its full length, so one longer than that
  refuses the backup). The `user.` attributes of each folder and file
  (where the S3 gateway keeps an object's details) are kept with it, at
  most 32 of 64 KB each, and 16 MB in all.
- *A restore* is a person's: `keg service data restore SERVICE.NEED --env ENV
  --backup NAME`, with the same confirmation as SQLite's, refused for an
  agent and at the door. It is from one of the folder's own backups
  only: a dump to take away is not built for a companion. The tool
  unpacks the backup into a new folder beside the companion's (plain
  names inside it, folders and plain files alone); then the companion is
  stopped, what is there is backed up, and the new folder takes its
  place. The companion is started again on it. Where it starts, what was
  there goes; where it does not, what was there is put back and the
  companion is started again on it, and the restore says so. The
  restored folder is made beside the one it replaces, so it needs that
  much room in the total until the companion has started. A restore cut
  short by the node's end is undone as the node starts again: anything
  still running with the folder is stopped, and what was there before is
  put back before the companion starts, never a new empty folder in its
  place; where that cannot be done, the companion is
  not started and `keg ps` says why.

**When it goes.** A release that no longer asks for one stops it once
the new release serves. The service removed stops all of its own. Either
way the folder stays until a person removes it with
`keg service data rm SERVICE.NEED --env ENV`, which is refused while the
companion runs. An agent cannot remove one.

**What a change set says.** One line for each: `… of its own comes with it` or
`It keeps its …`, and `It loses its …` with the command
that removes its data. Nothing here makes a release wait: nothing kept is
overwritten, and the data of a companion no longer asked for is kept.
A release waits for a person exactly as it would without them.

**propose** asks a commit's keg.yaml for these lines where the
workspace has `nats`, `s3` or `valkey`, and says which lines to add.

**Known limits.**

- The wall between a service and another service's companion is the
  relay's check of the source address. A container on the node's bridge
  that can forge another container's address could pass the check. It
  would need `NET_RAW` or `NET_ADMIN`. Keg drops both from every
  container, but a person may run one `--privileged` through the
  Docker API. The password, which is each service's own, is the second
  lock.
- A release that publishes no port, sends no telemetry and has no
  companion runs on the node's network, as it has since long before
  companions. So does a `keg run` with no port, and a sandbox given
  `--host-network`. Keg gives containers no user namespace, so where
  its process runs as root it is the node's user. The walled bridge's
  wall does not let it through for that: what the node begins towards a
  walled container gets through only with the node's own mark (`SO_MARK`
  0x6b), and otherwise only answers to a connection a walled container
  opened to an address and port it was allowed (a provider of a person's
  own, say), from that address and port alone. Never unmarked from the
  walled gateway or the node's own address on that bridge: everything of
  Keg's that listens there (the walled door, parts' slots, the shared
  front) is marked, so a program that took a slot's port while it was
  free cannot answer a workspace as its part. Every
  connection of the node's carries the mark, which takes `CAP_NET_ADMIN` (or, since
  Linux 5.17, `CAP_NET_RAW`) to set. No container keeps either
  capability. So such a container opens no
  connection to a companion, to a workspace or to a workspace's parts,
  whether at their own addresses or at the slots of the walled
  gateway they are reached on. What is left: a container a person runs
  `--privileged` on the node's network (`keg run --privileged`, or the
  Docker API) keeps every capability and can set the mark, as any root
  program on the node can. Such a container is the node, and only a
  person starts one. A release on the node's network still reaches
  whatever the node serves on its own addresses, as before.
- A relay passes on at most 64 connections at once, its own: every
  relay a node can have (one for each of its 16 durable folders) fits
  within the node's total of 1,024, so one service's relays never take
  another's places. A connection whose client sends nothing within 10
  seconds is ended, and so is one quiet for 15 minutes either way.
- If something else takes a relay's port while the node is down, the
  node stops and removes that service's containers in that environment
  as it starts, rather than let them send their password to it. Nothing
  starts them again with the old port: not a restart policy or a start by
  hand. It records the event `companion.relay_lost`, gives the relay
  another port and starts the service again from its release. Only where
  a container could not be removed does the service wait for a new
  release (`keg up` or `keg service rollback`).
- A companion that ends while its service runs is seen within about ten
  seconds: the event `companion.down` says why, and it is started again on
  its data. One that goes on ending is tried after 30 seconds, then after
  1, 2 and 5 minutes. One a person stopped stays stopped.
- A companion that runs and is not ready within a minute (a store may read
  for longer what it had written before a power cut) is left running and
  waited for again, never started over. It is asked to stop by the signal
  its image names and has 30 seconds.
- Each companion holds a durable folder, so it counts towards the
  node's durable folders: 16 in all, of which 8 in environments that
  apply by themselves and 4 in each of those.
- A companion's backup stops it for a few seconds each day. A backup
  taken while it runs is not built.
- A companion's data cannot be dumped to a file to take away, or
  restored from one, nor restored on another node.
- A companion's memory (128 MB) is its own, beside the service's, and
  is not counted against any limit of the service.
- A companion is of this node only: an environment on another node has
  none.
- Nothing yet shows a companion in the console or the Mac app. `keg ps
  -a` lists them as `keg-companion-…`.
- The companion's server version is the part's, and changes when Keg's
  part file does. There is no upgrade step of its own.
- A node restarting starts each companion again and does not wait for
  it to be ready.

## Not built yet

These pages in the Mac app. At the SSH door: RSA keys, signals sent by
the client, and `sftp` for an image with no `sftp-server` of its own.
A push of tags and a merge
by `git_pull` where two branches have parted (use `run`) are not built either.
