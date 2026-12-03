#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -n $(git status --porcelain) ]]; then
  echo 'Commit and push changes before deploying.' >&2; exit 1
fi
node scripts/check-pushed.mjs
npm ci
npm run check
release=$(git rev-parse --short=12 HEAD)
package=$(mktemp -d)
trap 'rm -rf "$package"' EXIT
cp -r dist "$package/site"
npm exec -- vite build --base=/grind/recovery/ --outDir "$package/recovery"
cp -r scripts/nginx "$package/nginx"
tar -C "$package" -czf "$package/release.tar.gz" site recovery nginx
upload=$(ssh my-vps 'mktemp -d /tmp/grind-recall.XXXXXXXX')
scp "$package/release.tar.gz" "my-vps:$upload/release.tar.gz"
ssh my-vps bash -s -- "$release" "$upload" <<'REMOTE'
set -euo pipefail
release=$1
upload=$2
base=/var/www/grind-recall
target="$base/releases/$release"
timer=$(readlink -e /etc/nginx/sites-enabled/timer.musel.dev)
grind=$(readlink -e /etc/nginx/sites-enabled/grind-recall.musel.dev)
staged=
cleanup() {
  rm -rf "$upload"
  if [[ -n "$staged" ]]; then sudo rm -rf "$staged"; fi
}
trap cleanup EXIT

exec 9>"$HOME/.grind-recall-deploy.lock"
flock -n 9 || { echo 'Another Grind Recall deployment is running.' >&2; exit 1; }
previous=$(readlink "$base/current")
include='    include /var/www/grind-recall/current/nginx/timer-grind.conf;'
if ! grep -Fxq "$include" "$timer"; then
  awk -v include_line="$include" '
    $0 == "    # Grind Recall static application" {
      if ((getline line) < 1 || line !~ /^    location = \/grind /) exit 1
      if ((getline line) < 1 || line != "    location ^~ /grind/ {") exit 1
      while ((getline line) > 0 && line != "    }") {}
      if (line != "    }") exit 1
      print include_line
      replaced++
      next
    }
    {print}
    END {if (replaced != 1) exit 1}
  ' "$timer" > "$upload/timer.conf"
fi

if [[ ! -d "$target" ]]; then
  staged=$(sudo mktemp -d "$base/releases/.next.XXXXXXXX")
  sudo tar --no-same-owner -xzf "$upload/release.tar.gz" -C "$staged"
  sudo chmod -R a+rX "$staged"
  sudo mv -T "$staged" "$target"
  staged=
fi

backup=$(sudo mktemp -d "$base/backup-$release.XXXXXXXX")
sudo cp "$timer" "$backup/timer.conf"
sudo cp "$grind" "$backup/grind.conf"
rollback() {
  local result=$?
  trap - ERR
  echo "Deployment failed. Restoring $previous and nginx config from $backup." >&2
  sudo cp "$backup/timer.conf" "$timer"
  sudo cp "$backup/grind.conf" "$grind"
  sudo ln -sfn "$previous" "$base/current.next"
  sudo mv -Tf "$base/current.next" "$base/current"
  sudo nginx -t && sudo systemctl reload nginx
  exit "$result"
}
trap rollback ERR
sudo install -m 644 "$target/nginx/grind-recall.conf" "$grind"
if [[ -f "$upload/timer.conf" ]]; then
  sudo install -m 644 "$upload/timer.conf" "$timer"
fi
sudo ln -sfn "$target" "$base/current.next"
sudo mv -Tf "$base/current.next" "$base/current"
sudo nginx -t
sudo systemctl reload nginx

main=https://grind-recall.musel.dev
old=https://timer.musel.dev/grind
healthy=false
for attempt in {1..10}; do
  if curl --max-time 10 -fsS "$main/" -o "$upload/index.html" &&
    cmp -s "$upload/index.html" "$target/site/index.html" &&
    [[ $(curl --max-time 10 -sS -o /dev/null -w '%{http_code} %{redirect_url}' "$old/?test=redirect") = "302 $main/?test=redirect" ]]; then
    healthy=true
    break
  fi
  sleep 1
done
[[ "$healthy" = true ]]
curl --max-time 10 -fsS "$old/recovery/" -o "$upload/recovery.html"
cmp "$upload/recovery.html" "$target/recovery/index.html"
for site in "$main/" "$old/recovery/"; do
  case "$site" in
    "$main/" ) index="$upload/index.html"; origin="$main" ;;
    * ) index="$upload/recovery.html"; origin=https://timer.musel.dev ;;
  esac
  asset=$(sed -n 's/.*src="\([^"]*\.js\)".*/\1/p' "$index")
  [[ -n "$asset" ]]
  curl --max-time 10 -fsS "$origin$asset" -o /dev/null
done
[[ $(curl --max-time 10 -sS -o /dev/null -w '%{http_code}' "$main/api/grind/account") = 401 ]]
[[ $(curl --max-time 10 -fsS -X POST "$main/api/auth/logout") = '{"ok":true}' ]]
curl --max-time 10 -fsS https://timer.musel.dev/api/health
printf '\nDeployed release %s. Previous release: %s. nginx backup: %s\n' "$release" "$previous" "$backup"
trap - ERR
REMOTE
curl --max-time 10 -fsS https://grind-recall.musel.dev/ >/dev/null
printf 'Live: https://grind-recall.musel.dev/\n'
