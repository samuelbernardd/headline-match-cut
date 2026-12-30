#!/bin/zsh
# Builds "Headline Match Cut.app", a Mac window around the offline app.
#
#   zsh mac/build.sh                          into the current folder
#   zsh mac/build.sh ~/Applications           into another folder
#   zsh mac/build.sh . my-word-match-cut.html with a page built by scripts/build.py inside
#
# Needs macOS 13.3 or later and Apple's command line tools (xcode-select --install).
set -e
here="${0:A:h}"; out="${1:-.}"; page="${2:-$here/../docs/index.html}"; app="$out/Headline Match Cut.app"
[[ -f "$page" ]] || { echo "Cannot find $page"; exit 1; }
[[ ! -e "$app" ]] || { echo "\"$app\" already exists. Move it to the Bin first, then run this again."; exit 1; }
xcrun --find swiftc >/dev/null 2>&1 || { echo "Install Apple's command line tools first: xcode-select --install"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
for a in arm64 x86_64; do xcrun swiftc -O -target $a-apple-macos13.3 "$here/main.swift" -o "$tmp/$a" & done; wait
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
lipo -create "$tmp/arm64" "$tmp/x86_64" -output "$app/Contents/MacOS/HeadlineMatchCut"
cp "$here/icon.icns" "$app/Contents/Resources/icon.icns"; cp "$page" "$app/Contents/Resources/index.html"
cat > "$app/Contents/Info.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Headline Match Cut</string><key>CFBundleDisplayName</key><string>Headline Match Cut</string>
<key>CFBundleIdentifier</key><string>io.github.samuelbernardd.headline-match-cut</string><key>CFBundleExecutable</key><string>HeadlineMatchCut</string>
<key>CFBundleIconFile</key><string>icon</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>2.1</string><key>CFBundleVersion</key><string>3</string>
<key>LSMinimumSystemVersion</key><string>13.3</string><key>NSHighResolutionCapable</key><true/><key>LSApplicationCategoryType</key><string>public.app-category.video</string>
</dict></plist>
P
codesign --force -s - "$app" 2>/dev/null; codesign --verify "$app"; echo "Built $app"
