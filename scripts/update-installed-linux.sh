#!/bin/sh
set -eu

source_dir='/mnt/Local Disk/Work/POS/desktop/dist'
target_dir='/opt/مطعم أفندينا/resources/app/dist'

test -f "$source_dir/client/index.html"
test -f "$source_dir/server/index.js"
test -f "$source_dir/drizzle/meta/_journal.json"
test -d "$target_dir"

for component in client server drizzle; do
  rm -rf "$target_dir/$component"
  cp -a "$source_dir/$component" "$target_dir/$component"
done
