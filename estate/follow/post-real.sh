#!/usr/bin/env bash
# What psi derives from its new SEB bundle once the lock moved and the bundle is installed
# (.seb-bundle): estate/seb-follow.conf `post-real` (SEB tools/estate/follow/follow.sh). None of it
# is an input the bundle bakes (those are estate/follow/pre-real.sh's), so the take's verify still
# judges the tree the bundle was built from.
#
#   bash estate/follow/post-real.sh
set -euo pipefail
R="$(git rev-parse --show-toplevel)"
cd "$R"
B=.seb-bundle
[ -f "$B/tools/identity/load.mjs" ] || { echo "REFUSED: no installed bundle at $B" >&2; exit 1; }
node "$B/tools/identity/load.mjs" validate estate/identity.yaml
# The whitelabel ConfigMap Argo applies is the identity rendered by the bundle's loader.
node "$B/tools/identity/load.mjs" configmap estate/identity.yaml > gitops/components/whitelabel/whitelabel-config.yaml.new
mv gitops/components/whitelabel/whitelabel-config.yaml.new gitops/components/whitelabel/whitelabel-config.yaml
echo "post-real: whitelabel follows the bundle"
