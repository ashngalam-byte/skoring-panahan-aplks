#!/usr/bin/env bash
set -e

APP_DIR="$(pwd)"
ELECTRON_DIR="$APP_DIR/electron"
DIST_DIR="$ELECTRON_DIR/release"

echo "Preparing desktop package from $APP_DIR"

mkdir -p "$ELECTRON_DIR"
cp "$APP_DIR/index.html" "$ELECTRON_DIR/index.html"
cp -R "$APP_DIR/index.php" "$ELECTRON_DIR/index.php" 2>/dev/null || true
cp -R "$APP_DIR/api" "$ELECTRON_DIR/api" || true
cp -R "$APP_DIR/assets" "$ELECTRON_DIR/assets" || true
cp -R "$APP_DIR/config" "$ELECTRON_DIR/config" || true
cp -R "$APP_DIR/includes" "$ELECTRON_DIR/includes" || true
cp -R "$APP_DIR/storage" "$ELECTRON_DIR/storage" || true

cd "$ELECTRON_DIR"

if ! command -v electron-builder >/dev/null 2>&1; then
  echo "Install first: npm install electron electron-builder"
  exit 1
fi

npx electron-builder --config electron-builder.yml "$@"
