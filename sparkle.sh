#!/bin/bash
# Sourced by build.sh and release.sh from the repository root.
sparkle_version=2.11.0
sparkle_sha256=34940e60a4f8a0b1c3bcbb8a6ecc15a0708b55d0b667e9a3bfc732df354bb89e
sparkle="$PWD/.build/Sparkle-$sparkle_version"
archive="$sparkle.tar.xz"
mkdir -p .build
if [ ! -f "$archive" ]; then
    curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 2 --max-time 180 \
        "https://github.com/sparkle-project/Sparkle/releases/download/$sparkle_version/Sparkle-$sparkle_version.tar.xz" -o "$archive.part"
    mv "$archive.part" "$archive"
fi
echo "$sparkle_sha256  $archive" | shasum -a 256 -c -
mkdir -p "$sparkle"
tar -xf "$archive" -C "$sparkle" Sparkle.framework bin LICENSE
