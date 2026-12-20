#!/bin/bash
# Copies the NEWEST object of every folder under the platform pieces' dump prefixes (SOURCE_BUCKET in nbg1: SEB's
# db-dumps/<db>/ and Stalwart's mail-backups/) into the off-site bucket (BACKUP_BUCKET, fsn1) under the same key, so each
# database and the mail store has a copy in a second data centre (docs/backup.md, "Database dumps"). A key already there
# is skipped, so a run with nothing new copies nothing. Through the pod's scratch volume, one object at a time (the two
# locations are separate endpoints). Lifecycle db-dumps-30 / mail-backups-30 expire the copies after 30 days.
source /scripts/lib.sh
: "${SOURCE_BUCKET:?}" "${BACKUP_BUCKET:?}" "${PREFIXES:?}"
copied=0
skipped=0
for prefix in $PREFIXES; do
	keys="$(retry aws s3api list-objects-v2 --bucket "$SOURCE_BUCKET" --prefix "$prefix" --endpoint-url "$SOURCE_ENDPOINT" \
		--query 'Contents[].[LastModified,Key]' --output text)"
	[ -n "$keys" ] && [ "$keys" != "None" ] || { echo "nothing under $SOURCE_BUCKET/$prefix"; continue; }
	# Newest key per folder: sort by time, keep the last line of each dirname.
	# The newest run of each folder: its newest key without a sidecar suffix (.sha256), and every key of that stem (the
	# archive and its checksum).
	sorted="$(printf '%s\n' "$keys" | sort | cut -f2)"
	stems="$(printf '%s\n' "$sorted" | sed 's/\.sha256$//' | awk '{ d = $0; sub(/\/[^\/]*$/, "", d); last[d] = $0 } END { for (d in last) print last[d] }')"
	newest="$(printf '%s\n' "$sorted" | grep -F -f <(printf '%s\n' "$stems") || true)"
	while IFS= read -r key; do
		[ -n "$key" ] || continue
		if aws s3api head-object --bucket "$BACKUP_BUCKET" --key "$key" --endpoint-url "$BACKUP_ENDPOINT" >/dev/null 2>&1; then
			skipped=$((skipped + 1))
			continue
		fi
		rm -f /work/object
		retry aws s3 cp "s3://$SOURCE_BUCKET/$key" /work/object --endpoint-url "$SOURCE_ENDPOINT" --only-show-errors
		retry aws s3 cp /work/object "s3://$BACKUP_BUCKET/$key" --endpoint-url "$BACKUP_ENDPOINT" --only-show-errors
		rm -f /work/object
		echo "copied $key"
		copied=$((copied + 1))
	done <<<"$newest"
done
echo "done: $copied copied, $skipped already off-site"
