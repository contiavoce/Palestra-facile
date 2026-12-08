#!/usr/bin/env bash
# Comprime i video degli esercizi senza perdita visibile (circa -50%).
# Uso (dalla cartella del repo):  strumenti/comprimi-video.sh g-nuovo.mp4 v-nuovo.mp4 ...
#                                 strumenti/comprimi-video.sh --tutti   (salta i gia' compressi)
# Impostazioni: H.264 High 960x540 (risoluzione invariata), CRF 32, preset veryslow,
# v-*.mp4 senza audio, g-*.mp4 voce AAC mono 32k con limitatore (niente picchi oltre 0 dB).
# Un video compresso ha nel titolo "pf-compresso" e viene saltato.
set -uo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" = "--tutti" ]; then set -- ./*.mp4; fi
tmp=""; trap '[ -n "$tmp" ] && rm -f -- "$tmp"' EXIT
for f in "$@"; do
  [ -f "$f" ] || { echo "manca $f (percorso relativo al repo)"; continue; }
  case "$f" in *.tmp.mp4) continue;; esac
  if ffprobe -v error -show_entries format_tags=title -of csv=p=0 -- "$f" | grep -q pf-compresso; then
    echo "gia' compresso: $f"; continue; fi
  case "$(basename -- "$f")" in
    g-*) A=(-map 0:a:0? -c:a aac -b:a 32k -ac 1 -af alimiter=limit=0.5:level=false);;
    *)   A=(-an);;
  esac
  tmp="${f%.mp4}.tmp.mp4"
  if ! ffmpeg -v error -y -i "$f" -map_metadata -1 -map 0:v:0 -c:v libx264 -preset veryslow -crf 32 \
       -profile:v high -level 4.0 -pix_fmt yuv420p "${A[@]}" -metadata title=pf-compresso \
       -movflags +faststart "$tmp"; then
    echo "ERRORE $f (originale lasciato com'era)"; rm -f -- "$tmp"; tmp=""; continue; fi
  if [ "$(stat -c%s "$tmp")" -lt "$(stat -c%s "$f")" ]; then mv -- "$tmp" "$f"; echo "ok $f $(stat -c%s "$f")"
  else
    # gia' piccolo: tengo l'originale ma lo segno come compresso
    ffmpeg -v error -y -i "$f" -map 0 -c copy -metadata title=pf-compresso -movflags +faststart "$tmp" && mv -- "$tmp" "$f"
    echo "tenuto originale $f"; fi
  tmp=""
done
