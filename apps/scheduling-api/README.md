# scheduling-api

psi's headless scheduling service (docs/plans/clinic.md, slice 3). JSON over HTTP under `/v1`, SSE streams, OpenAPI at
`/v1/openapi.json`. The contract is `packages/scheduling-sdk` (`@psi/scheduling-sdk/contract`: one zod route table);
the server mounts it, the typed client and the OpenAPI document derive from it.

```bash
pnpm --filter @psi/scheduling-api local   # port 4380, in-memory adapters, synthetic data, a dev issuer
curl -XPOST localhost:4380/dev/token -H 'content-type: application/json' -d '{"subject":"rita"}'
pnpm --filter @psi/scheduling-api authz:gen   # authz.manifest.json from src/authz/catalogue.ts + model.ts
```

The catalogue is `@psi/scheduling/permissions` (nothing is copied here); `src/authz/catalogue.ts` derives from it what the
service checks, and `model.ts` / `manifest.ts` / `roles-seed.ts` generate the rest. Regenerating the OpenFGA module,
the role catalog and the permission constants needs a SEB checkout (default `../seb`, or `SEB_CHECKOUT`); the script
takes the generator at the release `estate/platform.lock` pins:

```bash
pnpm --filter @psi/scheduling-api authz:gen   # manifest, then scripts/regen-authz.sh
```

and commit `authz.manifest.json`, `estate/authz/modules/sched.fga`, `estate/authz/catalog/scheduling-api.roles.json` and
`src/authz/permissions.generated.ts`. `src/authz/drift.test.ts` fails when a committed file differs from the model.
`fga model validate` on `estate/authz/fga.mod` must stay under SEB's 80% size gate (the model is about 95 KB of 256).

## Permissions

A key is `<resource>_<action>_<scope>[_<group>]` (scope `all`, `assigned`, `own`). A key without a group grants identity
only; every field group (`core`, `contact`, `guardian`, `money`, `clinical`) is granted by its own key. A route names the
key without its scope (`clients_view`), and the service checks `clients_view_all` on the app, or the narrower scopes
together with the object's reach (`reach_own`, `reach_assigned`). An individual denial names ONE relation
(`clients_view_own`), so a denial of one scope leaves the others; it is evaluated scope by scope.

* Record routes declare `record:dynamic`: the caller must hold ANY record resource first (403), then the handler asks for
  the resource of the record's form (`recordResourceFor(form id)`, 404) before it writes; the pipeline refuses to answer a
  handler that never asked. `payments.remove` and `leave.decide` are dynamic the same way.
* View-as: `GET /v1/apps/:app/me?as=` needs `roles_edit`; a request carrying `x-psi-view-as` that is not a GET is refused
  (`view_as_read_only`) before anything else.
* Role, member and app writes are one operation with their tuples: the row is written, then the tuples; a tuple failure
  puts the row back (and a removal writes the tuples first).

## Platform prerequisites (SEB changes; not made here)

1. **OpenFGA's NetworkPolicy** (`gitops/seb-pieces/openfga`, rendered by SEB) admits only Polaris and Authentik today. It
   must gain an ingress rule for this service, in ONE `from` element (namespace AND pod label):

   ```yaml
   - from:
       - namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: scheduling-api } }
         podSelector: { matchLabels: { app: scheduling-api } }
     ports:
       - { port: 8081, protocol: TCP }   # Check / ListObjects (the read port)
       - { port: 8080, protocol: TCP }   # Write: tuples for roles, members and links (the admin port)
   ```
2. **A write path for `sched_` tuples.** Polaris's grant API refuses a machine's write of a userset (`sched_role#member`)
   or of a person (`not_grantable`, `machine_grants_person`), and roles-as-data need both. The service therefore writes
   tuples to OpenFGA's write API (`OPENFGA_WRITE_ENDPOINT`, `http://openfga-admin.openfga.svc:8080`) with the same preshared
   key as the read port. If SEB would rather route those writes through Polaris, only `src/authz/live.ts` changes.
3. The released model id, pinned in `secret/apps/scheduling-api/env` (`OPENFGA_MODEL_ID`), never `latest`.

## Notifications

Four settings, all REQUIRED in production (a start without any of them is refused by name) and optional elsewhere:

| Variable | Where it comes from |
| --- | --- |
| `CONSOLE_URL` | plain env in the Deployment: the team console's origin of this environment (`https://programari-dev.psizone.ro` on dev); where a notification's console links lead |
| `NOVU_API_URL` | plain env in the Deployment: `http://novu-api.novu.svc:3000` (NetworkPolicy egress to the `novu-api` pods on 3000) |
| `NOVU_SECRET_KEY` | OpenBao `secret/apps/novu/estate`, key `secret_key` (the service never creates it) |
| `REMINDER_LINK_SECRET` | OpenBao `secret/apps/notify/reminder-links` (at least 32 characters, `openssl rand -hex 32`; rotating it invalidates every link already sent) |

Without them (development, tests, the local run) `config.notify` is `undefined`: notifications are logged and none is
delivered. Setting only some of them is refused in every environment: half a setup delivers nothing.

With them, `@psi/notify` delivers through the estate's Novu. The OUTBOX (a job waits there until Novu has it, retried with
backoff, the action's own key as the idempotency key) and the single-use record of the reminder links are DURABLE in
Convex (`notifyOutbox`, `usedLinks`), drained by the API process (`notifier.start`), so a restart or a second replica
loses and repeats nothing. The handlers say WHAT happened by reference; `ports/novu-notify.ts` resolves who is told and
what the message prints from the store:

| Happens | Catalogue event | Told |
| --- | --- | --- |
| a visitor's request or callback | `request.new` | the team |
| a visitor's request, its confirmation, its cancellation | `appointment.requested/confirmed/cancelled` | the visitor (their contact) |
| a staff booking, move, cancellation | `appointment.confirmed/moved/cancelled` | the client and the practitioner |
| a reminder link answered | `reminder.confirmed/declined` | reception |
| a package with two sessions or fewer left | `package.running_low` | reception |
| leave asked, decided | `leave.requested`, `leave.approved/declined` | the owners, the requester |
| a payment | `payment.recorded` | the client (when the app turns receipts on) |

The links: `GET/POST /v1/public/reminders/:token/(confirm|cancel|ics)` (a GET changes nothing, the POST is the action, a
link is used up by the first POST, the calendar link can be fetched again). The token names its app, so one host serves
every app. Members and their roles keep Novu's subscribers and the `team` / `reception` / `owners` topics in step.

The scheduled pass (`engagement/scheduler.ts`, a tick a minute, each notice claimed once across replicas, off while
`NOTIFY_DELIVERY=hold`) sends the one reminder of every live session: `reminder.day_before` (with its confirm and
cancel links) `REMINDER_DAY_BEFORE_HOURS` before (12 to 72, default 24). There is no shorter reminder on the day: the
clinic decided the client (or the parent) is reminded only the day before (INBUNATATI-2, 2026-12-07), so nothing is
claimed or queued in the hours before a session. The day-before
reminder goes to every scheduled session that existed at its moment (a booking made a day and a minute ahead is reminded
a minute later; one made inside the day has had its confirmation, which is its notice), once per start time (a session
moved is reminded again for its new time; one cancelled, deleted, or whose reminder the desk switched off, `remind:
false`, is not), and from its moment until the session, so a service that was down at the mark sends it when it is
back. In the client's quiet hours (their account's own, else the clinic's, 21:00 to 08:00) the day-before reminder
waits until they end, as long as they end before the session (when they last past its start it goes at once); the push
of anything else is held back by the notifier and its e-mail goes. A visitor's own move or cancel online tells the
visitor (at their account, when signed in) and reception.

**A client's reminder never names the therapist** (INBUNATATI-2): `reminder.day_before` has no
`practitionerName` in its payload schema (`@psi/notify` `catalogue/payloads.ts`), so it is dropped before anything is
queued, on every channel; the notifier also drops it from every client's copy of any event (a confirmation, a move),
whatever the caller passed. The therapists get no reminder of their own sessions: they see them in the console's
calendar (their own column). The 19:00 list of their tomorrow (`digest.practitioner_evening`) is built and switched off
for both psi brands (`APP_DEFAULTS[app].off` in `@psi/notify`; the scheduler claims and queues nothing for an event that
is off): taking it out of that list turns it back on for a brand.

**A client's mail greets the person it reaches.** Mail for a child goes to the guardian's address when the child has
none, so it greets the guardian by the guardian's own name (`addresseeName` in `ports/novu-env.ts`), and neutrally
("Bună ziua,") when that name is unknown; never the child. The team's and the therapist's copies keep the client's name.

**Two replicas never send one notice twice.** A drain CLAIMS its jobs (`Outbox.claim`, Convex `notifyStore:outboxClaim`:
the due rows are read and leased for ten minutes in one transaction), so of two replicas draining at once each job goes
to one. Novu's 409 (the same Idempotency-Key is still being processed: the same notice already on its way) is recorded
as sent, never as a failure, so nobody is told "delivery failed" for it.

### Channels and senders

Each message goes by the channels its catalogue entry offers, after the person's choices: in the console, push, e-mail,
and WhatsApp. Two settings say what this environment's Novu has, per brand (`src/notify-channels.ts`; a malformed value
refuses the start by name):

| Variable | Meaning |
| --- | --- |
| `NOTIFY_EMAIL_SENDERS` | `app=sender,…`: the Plunk sender (Novu integration `plunk-<sender>`) a brand's e-mail leaves through; a brand not named uses `plunk-<app>`. Dev and prod: `psizone=platform,hemisync=platform` (noreply@psizone.ro, each brand's own sender name), until each brand has a sender of its own in `gitops/services/plunk/senders/` |
| `NOTIFY_WHATSAPP` | the brands whose day-before reminder may go by WhatsApp; empty: WhatsApp is offered to nobody and appears on no preferences page |
| `NOTIFY_EMAIL_ONLY` | the only addresses (`a@b.ro`) and domains (`@b.ro`) this environment mails; empty: every address. Dev: `@psizone.ro` (its staff sign in with personal addresses, its clients are anonymized), prod: empty |

An address at a reserved domain (`.invalid`, `.test`, `.example`, `.localhost`, `example.com/net/org`: RFC 2606 and
6761) is never mailed: the notifier treats it as no address (`@psi/notify` `deliverableEmail`), so dev's anonymized
clients (`client1@exemplu.invalid`) cost the estate's sender no bounces.

### WhatsApp

Built and switched off. Only the day-before reminder offers it (the catalogue test fails if another entry does without a
template). It goes through Novu's chat channel, provider `whatsapp-business` (Meta's Cloud API, Graph v22.0), to the
client's phone (their own, else the guardian's) written in E.164 (`0722 123 456` → `+40722123456`; a number that cannot
be written so is not sent to). WhatsApp refuses free text for a message the business starts, so the step sends the
approved template `programare_reminder_24h` (`@psi/notify` `whatsapp.ts`), with four values: the clinic's name, the date,
the time, the address. It honours each person's switch for reminders and rests in quiet hours like push. A client with a
number and no e-mail is reachable by it (the desk is told only when neither works).

To turn it on, once a WhatsApp Business sender exists (steps 1 and 2 are the owner's at Meta; 3 to 5 are done as code here
once the token and the number id exist):

1. **Meta** (the owner, once): a Business Portfolio (business verification raises the limit from 250 to 2,000 people a
   day), a WhatsApp Business Account, and a phone number that can receive an SMS or a call for its code and is NOT on
   WhatsApp already (a number in the WhatsApp or WhatsApp Business app must be deleted from it first), with its display
   name (`Psizone`). A System User with the app and the account assigned, and its permanent token with
   `whatsapp_business_messaging` and `whatsapp_business_management`.
2. **The template**, in WhatsApp Manager: name `programare_reminder_24h`, category UTILITY, language Romanian (`ro`),
   body exactly:

   > Bună ziua! Vă reamintim programarea la {{1}}: {{2}}, ora {{3}}, la adresa {{4}}. Dacă nu puteți ajunge, vă rugăm
   > să ne anunțați. Vă mulțumim!

   with the samples `Psizone`, `marți, 8 decembrie`, `10:00`, `Strada General Alexandru Cernat 126, Galați`. No offer,
   no link, no therapist: anything promotional moves it to MARKETING. Review takes up to 24 hours. One template serves
   both brands (`{{1}}` is the brand).
3. **The secret**: OpenBao `secret/apps/notify/whatsapp` with `access_token` and `phone_number_id`.
4. **Novu**: a chat integration `whatsapp-business` in the estate's environment with those two values as `accessToken`
   and `phoneNumberIdentification`, active (`POST /v1/integrations`, as `novu-bootstrap.sh` creates the e-mail ones).
5. **The switch**: `NOTIFY_WHATSAPP: "psizone,hemisync"` in `gitops/services/scheduling-api/base/deployment.yaml`.

Meta requires each client's agreement to be written to on WhatsApp by the clinic, naming the clinic: the consent the
booking form and the client file ask for should name WhatsApp before the switch is turned on. Meta charges each
delivered utility template (Romania is its own market on its rate card).

Not done, on purpose: `assistant.action_done` belongs to the assistant, which is not in this service; a no-show has no
message in the catalogue. How a person is told things (a switch per kind and channel, quiet hours) is
`me.notifications` / `visitor.notifications`; `me.settings` keeps the console's language, theme and first view.

## Public sites

psizone-web and hemisync-web book only through the visitor routes, each with its own service key
(`SCHEDULING_API_URL`, `SCHEDULING_SERVICE_KEY=<caller>.<secret>`; locally `http://localhost:4380` and
`psizone-web.dev-psizone-web` / `hemisync-web.dev-hemisync-web`), through `@psi/ui`'s `createVisitorScheduling`: the
booking forms, the callback form and the guide's tools (services, free times, hold, submit, cancel with the code). A
key reaches its own app only (`psizone`, `hemisync`). So a public booking is journaled (`request.create`,
`visitor.cancel`, `callback.create`, actor `service:<caller>`) and the team is notified like any other. The sites
forward each visitor's address in `x-psi-client-ip`.

Every submit must carry the five booking fields the sites ask, in their form and in their assistant alike: name, age,
what is going on, phone AND e-mail (`@psi/scheduling-sdk/contract` `booking-fields.ts`, the bounds the store's own
`FIELD_LIMITS`). Each missing or invalid one is a 400 `invalid` with its own `detail.reason` (`name_missing`,
`age_invalid`, …, `email_invalid`), `detail.field` and every refused field in `detail.fields`, before anything is
written. The age and the details are kept with the contact and erased with it.

## Stopping online booking

`/v1/apps/:app/booking-pauses` (`bookingPause.list` for every member; `create`/`update`/`remove` need
`booking_pause_edit`, the Owner's and the Administrator's; journaled `booking_pause.*`). A pause covers the whole
organisation (the app), one public site (the caller a service key names: `psizone-web`, `hemisync-web`), one service
(slug) or one practitioner (people id); it starts now or at `from` and lasts until `until` or until it is removed. It is
in force when the service's clock is in that window: nothing stores an "active" flag. While one covers a visitor's
booking, `visitor.slots`, `visitor.hold`, `visitor.submit` and `visitor.mineReschedule` answer 409 `booking_paused` with
`detail` = `BookingPausedDetail` (`level`, `message` RO/EN — the pause's own or the default, which follows
`callbacksOpen` — `callbacksOpen`, `until`), and nothing is written; a practitioner's own pause takes only their times
out of `visitor.slots` and them out of `visitor.services`. `visitor.services` carries `pause` (organisation or site) and
each service its own. `visitor.callback` is refused only while a covering pause has `callbacksOpen: false`; a release, a
cancel and the visitor's own list always work. Staff keep booking from the console unless the pause has `blockStaff`:
then `appointments.create`, a move (`appointments.update` of the time or the person) and `series.create/update` of what
it covers answer the same 409.

```bash
curl -XPOST localhost:4380/v1/apps/psizone/booking-pauses -H "authorization: Bearer $T" -H 'content-type: application/json' \
  -d '{"scope":{"level":"organisation"},"until":1795000000000,"callbacksOpen":true,"blockStaff":false}'
```

## Availability

A practitioner's weekly rules and one-off days, and the rooms' closed days (`availability_view`/`availability_edit` at
`all` or `own` on the practitioner's `sched_calendar`; rooms under `rooms_view`/`rooms_edit`):

| Route | What it does |
| --- | --- |
| `GET /people/:id/availability?from=` | the weekly rules (with alternating weeks and period schedules) and the one-off days from a date |
| `PUT /people/:id/availability/rules` | replaces the whole set, all at once |
| `POST /availability/copy` | one practitioner's rules to several others, all of them or none |
| `POST /availability/one-offs` | a date or range, closed (all day or part of it) or extra hours, to one or several practitioners, all or none |
| `DELETE /people/:id/availability/one-offs/:entry` | one one-off day |
| `GET /people/:id/availability/preview?service=&from=&to=` | the free times the public site offers of them (the visitor's own slot code, at most 8 days), and whether booking is paused for them |
| `GET/POST /rooms/:id/closures`, `DELETE /rooms/:id/closures/:closure` | a room's closed days |

Times are minutes after local midnight in the app's zone (Europe/Bucharest), on a five-minute grid. A save with a
problem is 400 `invalid`, `detail.reason` `plan` (rules) or `entry` (one-off days), and every problem in
`detail.problems` (`{ reason, index, other }` for a rule, `{ reason, date, personId }` for a date; the codes are
`PLAN_REASONS` and `ENTRY_REASONS` of `@psi/scheduling/domain`): an overlap, an end before its start, a bad date, a time
the spring change skips (`dst_gap`), a day already closed. Nothing is written then. Journaled `availability.*`,
`rooms.closure_*`. Step and buffers are each service's, edited with the service.

## Rate limits

Visitor routes only: a token bucket in memory per service key and visitor (the site forwards the visitor's address in
`x-psi-client-ip`), or per subject for a signed-in visitor. 30 calls at once, refilling 5 a second; over it, `429
rate_limited` with `Retry-After`. Per replica.

## Convex: what is wired

Every collection is re-backed on the server-keyed wrappers of `packages/scheduling/convex` (see `src/store/convex/`),
and no route answers `not_available_yet`. The service calls them over Convex's HTTP API (`store/convex/rpc.ts`, the
server key added in one place) and the change feed over its WebSocket. The CONTRACT SUITE (`src/store/contract/`) runs
the same assertions on the in-memory adapter and on Convex, and `src/happy.test.ts` runs every route's happy path on
both.

```bash
# a throwaway backend of your own, on a free port (data outside the repository's .data)
export PSI_CONVEX_NAME=psi-convex-api PSI_CONVEX_PORT=3580 PSI_CONVEX_SITE_PORT=3581 PSI_CONVEX_DATA=<dir>
packages/scheduling/scripts/local-backend.sh up && packages/scheduling/scripts/local-backend.sh env
packages/scheduling/scripts/convex.sh deploy --yes
CONVEX_URL=http://127.0.0.1:3580 pnpm --filter @psi/scheduling-api test
packages/scheduling/scripts/local-backend.sh down
```

Without `CONVEX_URL` and `PSI_CONVEX_DATA` the Convex run is skipped, loudly (CI has no backend).

* Convex assigns ids; the API passes them through (`store/convex/ids.ts` is the one module that maps them: a table
  prefix where the API merges tables, a derived id for a roster day).
* The acting person reaches the wrappers through `store/actor.ts` (the HTTP layer runs each handler in `withActor`).
* Clinical text is sealed in the service (`CLINIC_MASTER_KEY`, `ports/crypto.ts`) and travels as Convex's encrypted
  field (`store/convex/envelope.ts`); Convex never sees plain text.
* The change feed: `changes:since` and `webRequests:feed` are live queries; the clinic wrappers write the log in the
  transaction of the write, so `append` does nothing.
