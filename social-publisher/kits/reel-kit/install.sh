#!/usr/bin/env bash
# Récupère reel-kit (Antoine Blanco, licence MIT) à une version figée, puis remplace
# sa porte 7 (publication PlugKit) par social-publisher.
#   ./install.sh            -> ~/reel-kit
#   ./install.sh ~/montage  -> dossier de ton choix
set -euo pipefail
REPO="https://github.com/antoineblc99/reel-kit"
COMMIT="ee3503b297e1df723f0b9b1c7528dae68f1cb8d2"
DEST="${1:-$HOME/reel-kit}"
HERE="$(cd "$(dirname "$0")" && pwd)"

if [ -e "$DEST" ]; then
  echo "Le dossier $DEST existe déjà : choisis-en un autre ou supprime-le toi-même." >&2
  exit 1
fi
git clone "$REPO" "$DEST"
git -C "$DEST" checkout --quiet "$COMMIT"
python3 "$HERE/patch_gate7.py" "$DEST"
echo
echo "reel-kit prêt dans $DEST (porte 7 = social-publisher)."
echo "Suite : cd $DEST && ./setup.sh"
