# One-time Vercel login for deploying this app. Keeps npm downloads on D: (C: is full).
$env:npm_config_cache = "D:\.tmp-build\npm-cache"
$env:TMP = "D:\.tmp-build\tmp"
$env:TEMP = "D:\.tmp-build\tmp"
npx --yes vercel@latest login
