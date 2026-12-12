#!/bin/zsh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
cp "$DIR/flip-for-x-mobile.user.js" "$DIR/ios-app/FlipForX/xbt_script.js"
cd "$DIR/ios-app"
DEV_ID=$(xcrun devicectl list devices | awk '/available|connected/ && /iPhone/ {for(i=1;i<=NF;i++) if($i ~ /^[0-9A-F-]{36}$/) {print $i; exit}}')
if [[ -z "$DEV_ID" ]]; then
  echo "未检测到已连接的 iPhone，请先在 Xcode -> FlipForX.xcodeproj 中选择你的个人 Apple ID Team 并解锁连接手机。"
  exit 1
fi
UDID=$(xcodebuild -project FlipForX.xcodeproj -scheme FlipForX -showdestinations 2>/dev/null | awk -F'id:' '/platform:iOS,/ && !/Simulator/ && !/placeholder/ {split($2,a,","); gsub(/ /,"",a[1]); print a[1]; exit}')
DEST="${UDID:+id=$UDID}"
DEST="${DEST:-generic/platform=iOS}"
rm -rf /tmp/flipforx-ios-build
xcodebuild -project FlipForX.xcodeproj -scheme FlipForX -configuration Release -destination "$DEST" -derivedDataPath /tmp/flipforx-ios-build -allowProvisioningUpdates build | tail -n 8
xcrun devicectl device install app --device "$DEV_ID" "/tmp/flipforx-ios-build/Build/Products/Release-iphoneos/FlipForX.app"
rm -rf /tmp/flipforx-ios-build
echo "✅ 反转X 已安装到你的 iPhone！"
