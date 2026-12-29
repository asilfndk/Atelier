/** The update's file swap. Leaf module: no imports. */

/**
 * Bash script that replaces the running app once it has quit:
 * `bash -c SWAP_SCRIPT swap <staging.app> <target.app> <dmg> <pid> <temp dir>`.
 * The old bundle is renamed aside first and restored if the swap fails;
 * deleting it up front would leave the user with no app at all when the mv
 * errors (cross-volume, permissions, corrupt staging). Every path ends with an
 * open app, and a failed one also opens the DMG for a manual install.
 */
export const SWAP_SCRIPT = `
  staging=$1 target=$2 dmg=$3 pid=$4 tmp=$5
  exec >> "$tmp/atelier-update.log" 2>&1
  echo "[swap] $(date) staging=$staging target=$target"
  while kill -0 "$pid" 2>/dev/null; do sleep 0.3; done
  # A backup that can't be removed would swallow the app: mv moves into a folder.
  if ! { rm -rf "$target.bak" && mv "$target" "$target.bak"; }; then
    echo "[swap] failed: the app can't be replaced here"
    open "$target"
    open "$dmg"
    exit 1
  fi
  if mv "$staging" "$target"; then
    rm -rf "$target.bak"
    rm -f "$tmp"/Atelier-*.dmg
    echo "[swap] ok"
    open "$target"
  else
    echo "[swap] failed: restoring the previous version"
    # What a half-finished copy left behind; the app itself is in .bak.
    rm -rf "$target"
    mv "$target.bak" "$target"
    open "$target"
    open "$dmg"
    exit 1
  fi
`;
