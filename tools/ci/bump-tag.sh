#!/usr/bin/env bash
# Moves an app's image pin to <tag> in <checkout> and stages it: the ONE tag bump both deploy paths make
# (.github/workflows/apps.yml on the CI runner, tools/ci/local-release.sh on a workstation). The caller commits.
#
#   tools/ci/bump-tag.sh <checkout> <env> <app> <tag>
#
# Writes gitops/services/<app>/overlays/<env>/kustomization.yaml, and every other overlay OF THE SAME ENVIRONMENT
# that runs the app's image and says so on a line of its own:
#
#   # image-follows: <app>
#
# (gitops/services/scheduling-sync/overlays/dev runs the scheduling-deploy image: a new scheduling-deploy build moves
# the sync too, in the same commit). Every overlay is checked before any is written: a refusal changes and stages
# nothing. Prints the overlays it staged.
set -euo pipefail

[ "$#" -eq 4 ] || { echo "usage: tools/ci/bump-tag.sh <checkout> <env> <app> <tag>" >&2; exit 2; }
dir="$1" env="$2" app="$3" tag="$4"
case "$tag" in
*[!0-9a-f]* | "") echo "::error::bump-tag: tag must be a commit's 7 hex characters ('$tag')" >&2; exit 2 ;;
esac
[ "${#tag}" -eq 7 ] || { echo "::error::bump-tag: tag must be a commit's 7 hex characters ('$tag')" >&2; exit 2; }

own="gitops/services/$app/overlays/$env/kustomization.yaml"
[ -f "$dir/$own" ] || { echo "::error::$app has no overlay for $env ($own)" >&2; exit 1; }
overlays=("$own")
shopt -s nullglob
for f in "$dir"/gitops/services/*/overlays/"$env"/kustomization.yaml; do
	rel="${f#"$dir/"}"
	[ "$rel" != "$own" ] && grep -qxF "# image-follows: $app" "$f" && overlays+=("$rel")
done

for o in "${overlays[@]}"; do
	[ "$(grep -cE '^\s*newTag:' "$dir/$o")" = 1 ] || { echo "::error::$app: no newTag line in $o (or more than one)" >&2; exit 1; }
done
for o in "${overlays[@]}"; do
	sed -i "s/^\(\s*newTag:\s*\).*/\1\"$tag\"/" "$dir/$o"
	git -C "$dir" add "$o"
	echo "$o"
done
