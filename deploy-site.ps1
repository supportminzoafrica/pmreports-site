# Publishes the app to the public GitHub Pages repo.
# Only the files of the last commit on this branch are copied: no history, nothing uncommitted.
# The site repo always holds a single commit, replaced on every deploy.
#
#   .\deploy-site.ps1
#
# Site: https://supportminzoafrica.github.io/pmreports-site/
param([string]$SiteRepo = 'supportminzoafrica/pmreports-site')
$ErrorActionPreference = 'Stop'

$root = (git rev-parse --show-toplevel).Trim()
if (git -C $root status --porcelain) { Write-Warning 'You have uncommitted changes. They will NOT be published; commit them first if you want them live.' }

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('pmreports-site-' + [guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null
try {
  git -C $root archive --format=zip -o "$tmp.zip" HEAD
  Expand-Archive "$tmp.zip" $tmp
  Remove-Item "$tmp.zip"
  New-Item -ItemType File (Join-Path $tmp '.nojekyll') | Out-Null   # serve files as they are
  $rev = (git -C $root rev-parse --short HEAD).Trim()
  git -C $tmp init -q -b main
  git -C $tmp add -A
  git -C $tmp commit -q -m "Publish $rev"
  git -C $tmp push -q -f "https://github.com/$SiteRepo.git" main
  Write-Host "Published $rev - live in a minute or two at https://$($SiteRepo.Split('/')[0].ToLower()).github.io/$($SiteRepo.Split('/')[1])/"
} finally {
  Remove-Item -Recurse -Force $tmp
}
