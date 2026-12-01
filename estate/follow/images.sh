#!/usr/bin/env bash
# psi's SEB images, rebuilt from the release being taken BEFORE its bundle is built: an input the
# bundle bakes, so a pre-real step (estate/seb-follow.conf). The take's image check
# (estate/seb-image-release.mjs) refuses a component image built from another release unless a hold
# names it; psi builds its SEB images in the take itself, so every take leaves them on the release
# it takes and no hold is needed for them.
#
#   SEB_RELEASE_TREE=<the release's tree, a clone of its tag> bash estate/follow/images.sh [--dry-run]
#
# For every image a component of estate/seb-components pins as `newTag: seb-<hex>` whose hex is not
# the release's commit, and that no hold keeps for another reason, it runs the RELEASE's own
# estate-images.sh (--only <image> --commit <release commit>, SEB_VERSION the release's version):
# built, pushed to psi's Harbor and signed with SEB's key (COSIGN_PRIVATE_KEY, COSIGN_PASSWORD; the
# registry login is the builder's own: DOCKER_CONFIG or podman's REGISTRY_AUTH_FILE). Then the image
# is pinned where psi reads it: every component naming it gets `newTag: seb-<commit:9>`,
# estate/seb-images.json its digest, and its hold line goes. The builder is docker when a docker
# daemon answers (psi's in-cluster runners), else podman (BUILDER overrides).
set -euo pipefail
REL="${SEB_RELEASE_TREE:?SEB_RELEASE_TREE names the release being taken}"
DRY=0; [ "${1:-}" != --dry-run ] || DRY=1
R="$(git rev-parse --show-toplevel)"
cd "$R"
commit="$(git -C "$REL" rev-parse HEAD)"
version="$(git -C "$REL" describe --tags --exact-match HEAD 2>/dev/null | sed 's/^v//')"
[ -n "$version" ] || { echo "REFUSED: $REL is not a release tag's checkout" >&2; exit 1; }
short="${commit:0:9}"
# The images carry the release tree's files as they are on disk: a tree written under umask 077 (the
# follower of bundles before 0.1.268 kept that mask for the whole take) gave Polaris files only root
# could read ("open /authz/modules/core.fga: permission denied", 2026-12-01). Readable by all, as a
# git checkout under the usual mask is.
chmod -R u+rwX,go+rX "$REL"
umask 022
if [ -z "${BUILDER:-}" ]; then
  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then BUILDER=docker; else BUILDER=podman; fi
fi

# <piece> <image> for every component pin of a SEB build.
pins() {
  for k in estate/seb-components/*/kustomization.yaml; do
    p="$(basename "$(dirname "$k")")"
    awk -v p="$p" '
      /name:[[:space:]]*"?WLREGISTRY\/WLAPPS\// { n=$0; sub(/.*WLAPPS\//, "", n); sub(/"?[[:space:]]*$/, "", n); next }
      n != "" && /newTag:[[:space:]]*"?seb-[0-9a-f]+/ { t=$0; sub(/.*newTag:[[:space:]]*"?/, "", t); sub(/"?[[:space:]]*$/, "", t); print p, n, t; n="" }
      /^[[:space:]]*-[[:space:]]*name:/ && !/WLAPPS/ { n="" }' "$k"
  done
}
# A hold kept for another reason than this step (e.g. flows, waiting on its Convex keys).
held_elsewhere() { grep -v '^#' estate/seb-image-holds 2>/dev/null | awk -v r="$1" '$2 == r' | grep -qv "psi's image pipeline"; }

mapfile -t rows < <(pins)
todo=()
for row in "${rows[@]}"; do
  read -r piece image tag <<<"$row"
  hex="${tag#seb-}"; hex="${hex%%-*}"
  [[ "$commit" == "$hex"* ]] && continue
  held_elsewhere "$image" && { echo "images: $piece/$image:$tag held for another reason: left"; continue; }
  [[ " ${todo[*]} " == *" $image "* ]] || todo+=("$image")
done
[ "${#todo[@]}" -gt 0 ] || { echo "images: every SEB image psi builds is the release's ($short)"; exit 0; }
echo "images: building from SEB $version ($short) with $BUILDER: ${todo[*]}"
[ "$DRY" = 0 ] || exit 0

out="$(mktemp)"; trap 'rm -f "$out"' EXIT
echo '{}' > "$out"
for image in "${todo[@]}"; do
  SEB_VERSION="$version" bash "$REL/infrastructure/hetzner/scripts/estate-images.sh" --identity estate/identity.yaml \
    --only "$image" --builder "$BUILDER" --commit "$commit" --out "$out" >&2 \
    || { echo "REFUSED: $image: the release's estate-images.sh refused the build" >&2; exit 1; }
  ref="$(jq -r --arg k "$image" '.[$k] // empty' "$out")"
  [[ "$ref" =~ @sha256:[0-9a-f]{64}$ ]] || { echo "REFUSED: $image: the build recorded no digest" >&2; exit 1; }
  for row in "${rows[@]}"; do
    read -r piece img _ <<<"$row"; [ "$img" = "$image" ] || continue
    node -e '
      const fs = require("node:fs"); const [f, repo, tag] = process.argv.slice(1);
      const lines = fs.readFileSync(f, "utf8").split("\n"); let hit = false, inImg = false;
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*-\s*name:/.test(lines[i])) inImg = new RegExp(`WLAPPS/${repo}"?\\s*$`).test(lines[i]);
        else if (inImg && /^\s+newTag:/.test(lines[i])) { lines[i] = lines[i].replace(/newTag:.*/, `newTag: ${tag}`); hit = true; inImg = false; }
      }
      if (!hit) { console.error(`no newTag for ${repo} in ${f}`); process.exit(1); }
      fs.writeFileSync(f, lines.join("\n"));' "estate/seb-components/$piece/kustomization.yaml" "$image" "seb-$short"
  done
  if [ -f estate/seb-image-holds ]; then
    awk -v r="$image" '/^#/ || $2 != r' estate/seb-image-holds > "$out.holds" && cat "$out.holds" > estate/seb-image-holds && rm -f "$out.holds"
  fi
  bash estate/seb-images.sh pin "$image" --ref "$ref" --verify
  echo "images: $image pinned at seb-$short ($ref)"
done
