#!/usr/bin/env bash
# A refusal of the release's bundle builder keeps what the builder said after REFUSED
# (estate/lib/seb-upgrade-sources.sh refusal_detail). An estate's take of 0.1.252 refused with
# "REFUSED: packages/invoice-sdk: build failed:" and nothing after it: the builder prints the
# library's build output on the lines that follow, and only the first REFUSED line was kept.
#
#   R1 the REFUSED line and every line after it are kept, in order (the build's own error)
#   R2 output with no REFUSED line: its last 20 lines, never nothing
#   R3 a long refusal is capped at 40 lines from the REFUSED line, the first REFUSED line kept
#   R4 the lines before the first REFUSED line (the build's progress) are not kept
#   R5 the upgrade's builder refusal goes through refusal_detail (not a one-line grep)
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib/gate.sh"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
LIB="$root/estate/lib/seb-upgrade-sources.sh"
fail=0
ok()  { echo "  ok   $1"; }
bad() { echo "  FAIL $1"; if [ -n "${2:-}" ]; then sed 's/^/       /' <<<"$2" | tail -n 45; fi; fail=$((fail + 1)); }
# shellcheck source=estate/lib/seb-upgrade-sources.sh
. "$LIB"
declare -F refusal_detail >/dev/null || gate_abort "R0 $LIB defines no refusal_detail"

build_out='building pieces
  staged libs/npm/@seb/ui
REFUSED: packages/invoice-sdk: build failed:
> @seb/invoice-sdk@2.14.2 build
── plugins: protoc-gen-go@v1.36.12, protoc-gen-connect-go@v1.20.0
buf not found — install it with '"'"'go install github.com/bufbuild/buf/cmd/buf@v1.72.0'"'"'
 ELIFECYCLE  Command failed with exit code 1.'

got="$(refusal_detail <<<"$build_out")"
want="$(sed -n '3,$p' <<<"$build_out")"
[ "$got" = "$want" ] && ok "R1 the REFUSED line and the build's own error after it are kept, in order" || bad "R1 refusal detail" "$got"

got="$(seq 1 30 | sed 's/^/line /' | refusal_detail)"
[ "$got" = "$(seq 11 30 | sed 's/^/line /')" ] && ok "R2 no REFUSED line: the last 20 lines" || bad "R2 no REFUSED line" "$got"

got="$({ echo "REFUSED: first"; seq 1 100; echo "REFUSED: second"; } | refusal_detail)"
if [ "$(wc -l <<<"$got")" = 40 ] && [ "$(head -n1 <<<"$got")" = "REFUSED: first" ]; then ok "R3 capped at 40 lines, starting at the first REFUSED"
else bad "R3 cap" "$got"; fi

got="$(refusal_detail <<<"$build_out")"
! grep -q 'staged libs' <<<"$got" && ok "R4 the progress before REFUSED is not kept" || bad "R4 progress kept" "$got"

if grep -q "refuse \"the release's bundle builder refused: \$(refusal_detail <<< \"\$out\")\"" "$LIB" \
   && ! grep -q "bundle builder refused: \$(grep -m1 REFUSED" "$LIB"; then ok "R5 the builder refusal goes through refusal_detail"
else bad "R5 the builder refusal still keeps one line" "$(grep -n 'bundle builder refused' "$LIB")"; fi

gate_finish "$fail"
