#!/bin/sh
set -eu

source_dir='/mnt/Local Disk/Work/POS/desktop/dist/client'
target_dir='/opt/مطعم أفندينا/resources/app/dist/client'

test -f "$source_dir/index.html"
test -d '/opt/مطعم أفندينا/resources/app/dist'
rm -rf "$target_dir"
cp -a "$source_dir" "$target_dir"
