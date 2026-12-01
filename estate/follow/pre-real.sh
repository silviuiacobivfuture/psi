#!/usr/bin/env bash
# psi's inputs to its SEB bundle, regenerated from the release being taken BEFORE the bundle is
# built: estate/seb-follow.conf `pre-real` (SEB tools/estate/follow/follow.sh). A published bundle is
# never rebuilt, so what it bakes from this repository must already be the release's: the
# authorization artefacts (estate/authz/) and Polaris's permissions bundle
# (gitops/services/autorizare-permissions/*.generated.yaml, which records the sha256 of the
# release's autorizare.fga: a bundle composed against another one makes Polaris refuse to start).
#
# psi's estate/authz.json reads the shared applications' manifests and the platform's authz/ from
# .seb-bundle/ (estate mode). During this step .seb-bundle/ is still the PREVIOUS release, so the
# generators run with .seb-bundle/ pointing at the release's own tree, and the installed bundle is
# put back whatever happens. The paths written into the artefacts stay `.seb-bundle/…`.
#
#   SEB_RELEASE_TREE=<unpacked release> bash estate/follow/pre-real.sh
set -euo pipefail
REL="${SEB_RELEASE_TREE:?SEB_RELEASE_TREE names the release being taken}"
R="$(git rev-parse --show-toplevel)"
cd "$R"
for f in authz/tools/permissions-bundle.py authz/tools/generate.py authz/modules/autorizare.fga tools/identity/load.mjs; do
  [ -f "$REL/$f" ] || { echo "REFUSED: $REL holds no $f" >&2; exit 1; }
done

# The fga CLI the generators compose with, at the version the RELEASE pins (authz/tools/install-fga.sh).
if ! command -v fga >/dev/null 2>&1; then
  bash "$REL/authz/tools/install-fga.sh"
  PATH="$(go env GOPATH)/bin:$PATH"
  command -v fga >/dev/null 2>&1 || { echo "REFUSED: $REL/authz/tools/install-fga.sh left no fga on PATH" >&2; exit 1; }
fi

node "$REL/tools/identity/load.mjs" validate estate/identity.yaml

# The installed bundle is read-only (estate/lib/read-only.mjs): moving it renames its `..` entry, so
# it is made writable for the move alone and read-only again when it is back.
held=""
if [ -e .seb-bundle ] || [ -L .seb-bundle ]; then
  held="$(mktemp -d "$R/.seb-bundle.held.XXXXXX")"
  [ -L .seb-bundle ] || chmod u+w .seb-bundle
  mv .seb-bundle "$held/b"
fi
restore() {
  [ ! -L .seb-bundle ] || rm -f .seb-bundle
  if [ -n "$held" ]; then mv "$held/b" .seb-bundle; [ -L .seb-bundle ] || chmod a-w .seb-bundle; rmdir "$held"; fi
}
trap restore EXIT
ln -s "$REL" .seb-bundle

AUTHZ_ESTATE_ROOT="$R" python3 .seb-bundle/authz/tools/generate.py --estate estate/authz.json
AUTHZ_ESTATE="$R/estate/authz.json" AUTHZ_ESTATE_ROOT="$R" \
  python3 .seb-bundle/authz/tools/permissions-bundle.py --estate "$R/estate/authz/fga.mod" \
  --platform-dir "$R/.seb-bundle/authz" --catalog "$R/estate/authz/catalog" \
  --k8s "$R/gitops/services/autorizare-permissions"
AUTHZ_ESTATE_ROOT="$R" python3 .seb-bundle/authz/tools/generate.py --estate estate/authz.json --check

want="$(sha256sum "$REL/authz/modules/autorizare.fga" | cut -c1-64)"
grep -q "$want" gitops/services/autorizare-permissions/bundle.generated.yaml \
  || { echo "REFUSED: the permissions bundle does not record the release's autorizare.fga (${want:0:12})" >&2; exit 1; }
echo "pre-real: the authorization artefacts and the permissions bundle are the release's (autorizare.fga ${want:0:12})"
