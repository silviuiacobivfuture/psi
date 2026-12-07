#!/usr/bin/env bash
# estate/seb-images.sh — the SEB images this estate runs, built FROM A SEB RELEASE'S SOURCE by that
# release's own build code (its infrastructure/hetzner/scripts/estate-images.sh), on the estate's CI:
# a CI pool worker or the estate's own runners, never a workstation. One driver, the same in every
# estate (SEB's scaffold ships it); what differs per estate is its identity, never this file.
#
#   estate/seb-images.sh fetch --out <dir> [--version <v>]
#       pull the release's SOURCE (<registry>/<project>/release:<version>, SEB's
#       tools/release/publish-source.mjs; estate/seb-release-artifact.mjs checks every digest and
#       that the archive is the commit release.json names) and unpack it into <dir>, writing
#       <dir>/.seb-release (`<version> <commit>`). <version> is estate/platform.lock's unless
#       --version names another (a release line the estate runs ahead of its lock). <registry> is
#       the identity's REGISTRY_HOST, <project> the lock's `source` project.
#       Credential: SEB_RELEASE_AUTH_FILE (the pull-only robot's auth file), never printed.
#       An estate whose Harbor receives no release source (estate/seb-follow.conf
#       `release-source = tag`) reads it from the release tag v<version> of estate/seb-upgrade.conf's
#       release-repo instead (git's own credential: the caller's GIT_SSH_COMMAND with SEB's read
#       key), unpacked the same way and recorded with the tag's commit.
#   estate/seb-images.sh list --tree <dir>
#       the images that release builds for this estate, `<name> <kind>` per line (the release's
#       estate-images.sh --list): the workflow's matrix, the sign-in overlays (kind `overlay`)
#       among them.
#   estate/seb-images.sh build <image> --tree <dir> [--dry-run]
#       build, push and sign <image> with the release's estate-images.sh (--builder $BUILDER,
#       default docker; --commit and SEB_VERSION from <dir>/.seb-release, which an overlay's
#       signature names; COSIGN_PRIVATE_KEY, COSIGN_PASSWORD from the sign tier; the registry
#       login is the builder's own). Prints `IMAGE=<name>` and
#       `REF=<registry>/<project>/<repository>@sha256:…`.
#   estate/seb-images.sh pin <image> --ref <ref@sha256:…> [--verify]
#       write <ref> as <image>'s pin in estate/seb-images.json (what the estate's render reads:
#       SEB tools/estate-pieces.mjs). With --verify, REFUSED, writing nothing, unless the digest
#       carries SEB's signature for the estate's key (estate/seb-cosign.pub): an image pushed by a
#       build that died before signing is never pinned. REFUSED, writing nothing: a ref that is not
#       by digest, or names another registry or project than the identity's REGISTRY_HOST and
#       REGISTRY_PROJECT_APPS.
#
# Refusals print `REFUSED: …` and exit 1; usage errors exit 2.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCK="$ROOT/estate/platform.lock"
IDENTITY="$ROOT/estate/identity.yaml"
PINS="$ROOT/estate/seb-images.json"
PUBKEY="$ROOT/estate/seb-cosign.pub"
BUILDER="${BUILDER:-docker}"

refuse() { printf 'REFUSED: %s\n' "$*" >&2; exit 1; }
usage() { sed -n '4,/^# Refusals print/p' "${BASH_SOURCE[0]}" >&2; exit 2; }
# conf_value <file> <key> -> the key's value in a `key = value` settings file, or nothing.
conf_value() { [ -r "$1" ] && sed -n "s/^$2[[:space:]]*=[[:space:]]*//p" "$1" | head -1 | sed 's/[[:space:]]*$//' || true; }
lock_value() { sed -n "s/^$1[[:space:]]*=[[:space:]]*//p" "$LOCK" | head -1; }
# identity <KEY> -> its value, read as the identity file writes it (KEY: value).
identity() { sed -n "s/^$1:[[:space:]]*//p" "$IDENTITY" | head -1 | sed -e 's/[[:space:]]*#.*$//' -e 's/^"\(.*\)"$/\1/'; }
# tree_release <dir> -> `<version> <commit>`, or REFUSED when <dir> is not a fetched release.
tree_release() {
  local f="$1/.seb-release" v c
  [ -r "$f" ] || refuse "$1 is not a fetched SEB release (no .seb-release): estate/seb-images.sh fetch --out $1"
  read -r v c < "$f"
  [[ "$c" =~ ^[0-9a-f]{40}$ ]] || refuse "$f names no commit"
  printf '%s %s\n' "$v" "$c"
}

cmd="${1:-}"; [ -n "$cmd" ] || usage; shift
OUT="" VERSION="" TREE="" REF="" VERIFY=0 DRY=0 IMAGE=""
if [ "$cmd" = build ] || [ "$cmd" = pin ]; then IMAGE="${1:-}"; [ -n "$IMAGE" ] || usage; shift; fi
while [ $# -gt 0 ]; do
  case "$1" in
    --out) OUT="${2:-}"; shift 2 ;;
    --version) VERSION="${2:-}"; shift 2 ;;
    --tree) TREE="${2:-}"; shift 2 ;;
    --ref) REF="${2:-}"; shift 2 ;;
    --verify) VERIFY=1; shift ;;
    --dry-run) DRY=1; shift ;;
    *) usage ;;
  esac
done
[ -r "$IDENTITY" ] || refuse "no estate/identity.yaml"
[[ "$IMAGE" =~ ^[a-z0-9-]*$ ]] || refuse "'$IMAGE' is not an image name"

case "$cmd" in
  fetch)
    [ -n "$OUT" ] || usage
    [ -n "$VERSION" ] || VERSION="$(lock_value version)"
    [ -n "$VERSION" ] || refuse "estate/platform.lock names no version, and no --version names one"
    [ ! -e "$OUT" ] || [ -z "$(ls -A "$OUT")" ] || refuse "$OUT exists and is not empty"
    if [ "$(conf_value "$ROOT/estate/seb-follow.conf" release-source)" = tag ]; then
      repo="$(conf_value "$ROOT/estate/seb-upgrade.conf" release-repo)"
      [ -n "$repo" ] || refuse "estate/seb-upgrade.conf names no release-repo, where the release tag lives"
      clone="$(mktemp -d)"; trap 'rm -rf "$clone"' EXIT
      env -u GIT_DIR -u GIT_WORK_TREE -u GIT_INDEX_FILE git clone -q --depth 1 --branch "v$VERSION" "$repo" "$clone/r" 2>"$clone/err" \
        || refuse "the release tag v$VERSION could not be read from $repo: $(tail -n1 "$clone/err")"
      commit="$(git -C "$clone/r" rev-parse HEAD)"
      mkdir -p "$OUT"; git -C "$clone/r" archive HEAD | tar -x -C "$OUT"
      printf '%s %s\n' "$VERSION" "$commit" > "$OUT/.seb-release"
      printf 'fetched SEB %s (commit %s, tag v%s) into %s\n' "$VERSION" "$commit" "$VERSION" "$OUT"
      exit 0
    fi
    source="$(lock_value source)"
    project="$(sed -n 's|^oci://[^/]*/\([^/]*\)/.*$|\1|p' <<<"$source")"
    [ -n "$project" ] || refuse "estate/platform.lock's source '$source' names no registry project"
    registry="$(identity REGISTRY_HOST)"; [ -n "$registry" ] || refuse "MISSING REQUIRED ESTATE VALUE: REGISTRY_HOST"
    [ -n "${SEB_RELEASE_AUTH_FILE:-}" ] || refuse "MISSING REQUIRED SECRET: SEB_RELEASE_AUTH_FILE (the pull-only robot's auth file)"
    mkdir -p "$OUT"; tgz="$(mktemp)"; trap 'rm -f "$tgz"' EXIT
    line="$(node "$ROOT/estate/seb-release-artifact.mjs" --registry "$registry" --project "$project" \
      --version "$VERSION" --out "$tgz")" || refuse "the release source $registry/$project/release:$VERSION was refused"
    read -r commit digest <<<"$line"
    tar -xzf "$tgz" -C "$OUT" --strip-components=1
    printf '%s %s\n' "$VERSION" "$commit" > "$OUT/.seb-release"
    printf 'fetched SEB %s (commit %s, artifact %s) into %s\n' "$VERSION" "$commit" "$digest" "$OUT"
    ;;
  list)
    [ -n "$TREE" ] || usage
    tree_release "$TREE" >/dev/null
    bash "$TREE/infrastructure/hetzner/scripts/estate-images.sh" --identity "$IDENTITY" --list
    ;;
  build)
    [ -n "$TREE" ] || usage
    read -r version commit < <(tree_release "$TREE")
    rec="$(mktemp)"; trap 'rm -f "$rec"' EXIT
    args=(--identity "$IDENTITY" --only "$IMAGE" --builder "$BUILDER" --commit "$commit" --out "$rec")
    [ "$DRY" = 0 ] || args+=(--dry-run)
    SEB_VERSION="$version" bash "$TREE/infrastructure/hetzner/scripts/estate-images.sh" "${args[@]}" >&2 \
      || refuse "$IMAGE: the release's estate-images.sh refused the build"
    [ "$DRY" = 0 ] || { printf 'IMAGE=%s\n' "$IMAGE"; exit 0; }
    ref="$(jq -r --arg k "$IMAGE" '.[$k] // empty' "$rec")"
    [[ "$ref" =~ @sha256:[0-9a-f]{64}$ ]] || refuse "$IMAGE: the build recorded no digest"
    printf 'IMAGE=%s\nREF=%s\n' "$IMAGE" "$ref"
    ;;
  pin)
    [ -n "$REF" ] || usage
    want="$(identity REGISTRY_HOST)/$(identity REGISTRY_PROJECT_APPS)/"
    [[ "$REF" =~ @sha256:[0-9a-f]{64}$ ]] || refuse "$IMAGE: $REF is not pinned by digest"
    [[ "$REF" == "$want"* ]] || refuse "$IMAGE: $REF is not in the estate's registry project ($want)"
    if [ "$VERIFY" = 1 ]; then
      [ -r "$PUBKEY" ] || refuse "no estate/seb-cosign.pub to verify $REF with"
      # Signed without a transparency log (the registry is private: SEB's tools/release/cosign.sh).
      cosign verify --key "$PUBKEY" --insecure-ignore-tlog=true "$REF" >/dev/null 2>&1 \
        || refuse "$IMAGE: $REF carries no signature of SEB's key (estate/seb-cosign.pub): never pinned"
    fi
    tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
    if [ -s "$PINS" ]; then cp "$PINS" "$tmp.in"; else echo '{}' > "$tmp.in"; fi
    jq --tab -S --arg k "$IMAGE" --arg v "$REF" '.[$k] = $v' "$tmp.in" > "$tmp"; rm -f "$tmp.in"
    if cmp -s "$tmp" "$PINS"; then printf 'current %s %s\n' "$IMAGE" "$REF"
    else mv "$tmp" "$PINS"; printf 'pinned %s %s\n' "$IMAGE" "$REF"; fi
    ;;
  *) usage ;;
esac
