# estate/

What makes this repository THIS estate, and how it consumes SEB.

| File                             | What                                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `identity.yaml`                  | the estate's settings (domain, registry, git, platform apps). Read only through SEB's `tools/identity/load.mjs`; never a secret in it |
| `theme.env`                      | the estate's look as SEB's builds take it (declaration, stylesheet, hub clients, model, sign-in theme); every key required, SEB has no default estate |
| `authz.json`                     | inputs to SEB's permissions generator: the platform's manifest plus every `apps/*/authz.manifest.json`                                |
| `platform.lock`                  | the SEB release this estate runs, and the digest of its bundle in the estate's Harbor                                                 |
| `cluster-ca-<env>.pem`           | the estate's record of its cluster's certificate authority (SEB `cluster-ca.sh --record`): every lifecycle script refuses a cluster that does not publish it. Public, not a secret |
| `mail-dns-<env>.json`            | the mail server's DKIM records as tofu declares them (SEB `stalwart-dns.sh` writes it from the server's keys and plans only those records). Public DNS values, not a secret |
| `admin-cidrs-<env>.json`         | the operator machines allowed to reach the cluster's SSH (22) and k8s API (6443), the value of tofu's `admin_cidrs` (SEB `environments/<env>/variables.tf`). Any apply of the cluster firewalls passes it: `TF_VAR_admin_cidrs="$(cat estate/admin-cidrs-<env>.json)"`; one left out is removed from the firewall. The owner's workstation leaves from two public IPs (2026-11-14), so both are listed. Public, not a secret |
| `service-addresses.external`     | the external hosts psi's secrets and pods may name that nothing in the cluster serves, each with its reason (SEB doctor's "service addresses" layers read it beside the platform's list) |
| `seb-pieces.<env>`               | which SEB pieces each environment runs                                                                                                |
| `seb-components/`                | the estate's own components for the pieces that read one                                                                              |
| `seb-bundle-install.mjs`, `lib/` | installs the locked bundle into `.seb-bundle/` (run by `pnpm install` and by CI)                                                      |
| `tests/app-seeds.test.sh`        | psi's application seeding procedures (`apps/*/seb.seed.sh`), run by SEB's real seed against its fake OpenBao: offline, each way proven |
| `tests/sso-logout.test.mjs`      | psi's sign-in clients sign out everywhere: default invalidation flow, back-channel logout to their own host, access token as long as a sign-in (`node --test`), each refusal proven |

After install, `.seb-bundle/` holds SEB's tools (`tools/`, `doctor/`, `schema/`), its built
libraries (`libs/npm/*.tgz`, `libs/go/…`) and its CI kit (`ci/actions/`), checked against the
sums `bundle.json` records.
