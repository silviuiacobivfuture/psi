#!/bin/bash
# psi's SHARED ADDRESSES on its mail server (Stalwart v1.0.3): an address several people read and
# SEND AS, e.g. contact@psizone.ro for Daniela and Iuliana (CONTACT-1, 2026-12-19). Declared in
# shared-addresses.json beside this script; this reconciles the server to it, every run.
#
# WHY A GROUP ACCOUNT, NOT A MAILING LIST (SEB's `groups` slot). A mailing list delivers into each
# member's inbox, but nobody may send as it: Stalwart lets a person send from an address only when
# it is one of her account's own or of a Group account she is a member of (v1.0.3:
# common/src/cache/principals.rs build_account_info; checked by JMAP Identity/set and by SMTP's
# must-match-sender), and one address belongs to one object, so a list and a Group cannot share it.
# A Group account <address>@MAILBOX_DOMAIN gives exactly its members, and nobody else:
#   - the mail sent to it, in the Group's own mailbox, which every member's webmail (Bulwark) shows
#     as a shared account beside her own folders; read and answered marks are shared, so each sees
#     what the other has handled;
#   - the address as a sender: the server makes the identity <member's name> <address> in each
#     member's account by itself (jmap identity/get.rs identity_get_or_create) and removes it when
#     she leaves the Group; SMTP clients may send from it too.
#
# What it writes, and nothing else:
#   - creates the Group account of a declared address that has none; sets its description (the
#     sender name when replying from the shared mailbox) to the declared name;
#   - each account's membership in exactly the DECLARED Groups: added for a declared member,
#     removed from everyone else; every other membership is kept as it is.
# Never touched: an undeclared Group (whoever made it), a Group's mail, any account's other fields.
# Taking an address back from everybody: leave its entry with "members": [] (the Group and its
# mail stay; nobody reads or sends as it). Deleting the Group, and its mail, is a decision about
# mail, not this reconcile's.
#
# Refused, by name, before any write: a declaration that does not parse; an address that is a
# mailbox or a mailing list of the domain (the address would be two things); a member who is not a
# mailbox of the domain; a partial read of the server; any write the server refuses.
#
# Inputs (environment): STALWART_URL, MAILBOX_DOMAIN, DECLARED (the JSON file), SECRETS_DIR (holds
# STALWART_USER and STALWART_PASSWORD), WORK (a writable directory); DRY_RUN=1 prints what it
# would change and writes nothing. The credential goes to curl in a config file, never on argv.
set -euo pipefail
umask 077
die() { echo "REFUSED: $*" >&2; exit 1; }
for v in STALWART_URL MAILBOX_DOMAIN DECLARED; do
  [ -n "${!v:-}" ] || { echo "MISSING REQUIRED INPUT: $v" >&2; exit 1; }
done
SECRETS="${SECRETS_DIR:-/secrets}"
for k in STALWART_USER STALWART_PASSWORD; do
  [ -s "$SECRETS/$k" ] || { echo "MISSING REQUIRED SECRET: $k" >&2; exit 1; }
done
W="${WORK:-/work}"
mkdir -p "$W"

# ---- 1. the declaration -------------------------------------------------------------------------
[ -r "$DECLARED" ] || die "no declaration at $DECLARED"
jq -e '
  def name: type == "string" and test("^[a-z0-9][a-z0-9._-]*$");
  type == "array"
  and all(.[]; type == "object" and (keys == ["address", "members", "name"])
      and (.address | name)
      and (.name | type == "string" and length > 0 and length <= 100)
      and (.members | type == "array" and all(.[]; name) and (length == (unique | length))))
  and (map(.address) | length == (unique | length))' "$DECLARED" >/dev/null 2>&1 \
  || die "$DECLARED is not a list of {address, name, members}: plain lower-case local parts, each address and member once"

esc() { sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'; }
{ printf 'user = "'; tr -d '\n' <"$SECRETS/STALWART_USER" | esc; printf ':'
  tr -d '\n' <"$SECRETS/STALWART_PASSWORD" | esc; printf '"\n'; } >"$W/st.cfg"

# jmap <method calls JSON> <response file>: one call to the management API as the recovery admin.
jmap() {
  local c
  jq -nc --argjson calls "$1" '{using: ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"], methodCalls: $calls}' >"$W/req.json"
  c="$(curl -sS -m 30 -o "$2" -w '%{http_code}' -K "$W/st.cfg" -H 'Content-Type: application/json' \
    --data-binary "@$W/req.json" "$STALWART_URL/jmap" || echo 000)"
  [ "$c" = 200 ] || die "Stalwart POST /jmap -> HTTP $c"
  if jq -e '.methodResponses[] | select(.[0] == "error")' "$2" >/dev/null; then
    die "Stalwart refused the call: $(jq -c '[.methodResponses[] | select(.[0] == "error") | .[1]]' "$2")"
  fi
}

# ---- 2. what the server holds -------------------------------------------------------------------
read_state() {
  jmap "$(jq -nc --arg d "$MAILBOX_DOMAIN" '[
    ["x:Domain/query", {filter: {name: $d}}, "d"],
    ["x:Account/query", {filter: {}, limit: 5000, calculateTotal: true}, "q"],
    ["x:Account/get", {"#ids": {resultOf: "q", name: "x:Account/query", path: "/ids"},
      properties: ["@type", "name", "domainId", "memberGroupIds", "description"]}, "g"],
    ["x:MailingList/query", {filter: {}, limit: 5000, calculateTotal: true}, "lq"],
    ["x:MailingList/get", {"#ids": {resultOf: "lq", name: "x:MailingList/query", path: "/ids"},
      properties: ["name", "domainId"]}, "lg"]]')" "$W/state.json"
  jq -e '
    def r($t): .methodResponses[] | select(.[2] == $t) | .[1];
    (r("q").total == (r("g").list | length)) and (r("lq").total == (r("lg").list | length))' \
    "$W/state.json" >/dev/null || die "the server listed part of its accounts or lists: refusing to judge a partial list"
  DOM="$(jq -r '.methodResponses[] | select(.[2] == "d") | .[1].ids | if length == 1 then .[0] else "" end' "$W/state.json")"
  [ -n "$DOM" ] || die "the server has no single domain named $MAILBOX_DOMAIN"
}
read_state

# A declared address that is a mailbox or a list of the domain; a member who is no mailbox there.
bad="$(jq -r --slurpfile s "$W/state.json" --arg dom "$DOM" --arg d "$MAILBOX_DOMAIN" '
  ($s[0].methodResponses | map(select(.[2] == "g"))[0][1].list) as $acc
  | ($s[0].methodResponses | map(select(.[2] == "lg"))[0][1].list) as $lists
  | ([$acc[] | select(.["@type"] == "User" and .domainId == $dom) | .name]) as $boxes
  | ([$lists[] | select(.domainId == $dom) | .name]) as $lnames
  | .[] | . as $e
  | (if ($boxes | index($e.address)) then "\($e.address)@\($d) is a mailbox, not a shared address" else empty end),
    (if ($lnames | index($e.address)) then "\($e.address)@\($d) is a mailing list (slot groups), not a shared address" else empty end),
    (.members[] | select(. as $m | $boxes | index($m) | not) | "\($e.address)@\($d): member \(.) is not a mailbox of \($d)")' \
  "$DECLARED")"
[ -z "$bad" ] || die "$(paste -sd ';' <<<"$bad" | sed 's/;/; /g')"

# ---- 3. the Groups: create what is missing, name what is misnamed -------------------------------
groups_set="$(jq -c --slurpfile s "$W/state.json" --arg dom "$DOM" '
  ($s[0].methodResponses | map(select(.[2] == "g"))[0][1].list
   | map(select(.["@type"] == "Group" and .domainId == $dom))) as $groups
  | {create: (map(. as $e | select($groups | map(.name) | index($e.address) | not)
              | {key: "new-\(.address)", value: {"@type": "Group", name: .address, domainId: $dom, description: .name}})
              | from_entries),
     update: (map(. as $e | ($groups[] | select(.name == $e.address and .description != $e.name))
              | {key: .id, value: {description: $e.name}}) | from_entries)}' "$DECLARED")"
if [ "$groups_set" != '{"create":{},"update":{}}' ]; then
  echo "groups: $(jq -r '[(.create | to_entries[] | "create \(.value.name) (\(.value.description))"), (.update | to_entries[] | "rename \(.key) to \(.value.description)")] | join(", ")' <<<"$groups_set")"
  if [ "${DRY_RUN:-0}" = 1 ]; then
    echo "DRY RUN: nothing written (the memberships follow once the Groups exist)"; exit 0
  fi
  jmap "$(jq -nc --argjson a "$groups_set" '[["x:Account/set", $a, "s"]]')" "$W/answer.json"
  jq -e '.methodResponses[] | select(.[2] == "s") | .[1] | ((.notCreated // {}) == {}) and ((.notUpdated // {}) == {})' \
    "$W/answer.json" >/dev/null || die "the server refused the Groups: $(jq -c '.methodResponses[] | select(.[2] == "s") | .[1] | {notCreated, notUpdated}' "$W/answer.json")"
  read_state
fi

# ---- 4. memberships in exactly the declared Groups ----------------------------------------------
member_set="$(jq -c --slurpfile s "$W/state.json" --arg dom "$DOM" '
  . as $decl
  | ($s[0].methodResponses | map(select(.[2] == "g"))[0][1].list) as $acc
  | ([$acc[] | select(.["@type"] == "Group" and .domainId == $dom) as $g
      | $decl[] | select(.address == $g.name) | {id: $g.id, members}]) as $owned
  | ($owned | map(.id)) as $ids
  | [$acc[] | select(.["@type"] == "User") | . as $a
     | ((.memberGroupIds // {}) | keys) as $have
     | (($have - $ids) + [$owned[] | select($a.domainId == $dom and (.members | index($a.name))) | .id] | unique) as $want
     | select(($have | sort) != $want)
     | {key: .id, value: {memberGroupIds: ($want | map({key: ., value: true}) | from_entries)},
        name: .name, added: ($want - $have), removed: ($have - $want)}]' "$DECLARED")"
if [ "$member_set" = "[]" ]; then
  echo "shared addresses: $(jq -r --arg d "$MAILBOX_DOMAIN" 'map("\(.address)@\($d) [\(.members | join(" "))]") | join(", ")' "$DECLARED") — as declared, nothing to change"
  exit 0
fi
echo "memberships: $(jq -r 'map("\(.name) +\(.added | length) -\(.removed | length)") | join(", ")' <<<"$member_set")"
if [ "${DRY_RUN:-0}" = 1 ]; then
  echo "DRY RUN: nothing written"; exit 0
fi
jmap "$(jq -nc --argjson m "$member_set" '[["x:Account/set", {update: ($m | map({key, value}) | from_entries)}, "m"]]')" "$W/answer.json"
jq -e '.methodResponses[] | select(.[2] == "m") | .[1] | (.notUpdated // {}) == {}' "$W/answer.json" >/dev/null \
  || die "the server refused the memberships: $(jq -c '.methodResponses[] | select(.[2] == "m") | .[1].notUpdated' "$W/answer.json")"
echo "shared addresses reconciled: $(jq -r --arg d "$MAILBOX_DOMAIN" 'map("\(.address)@\($d) [\(.members | join(" "))]") | join(", ")' "$DECLARED")"
