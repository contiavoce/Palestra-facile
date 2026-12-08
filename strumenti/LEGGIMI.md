# Compressione video

Tutti i video `v-*.mp4` e `g-*.mp4` sono compressi con `comprimi-video.sh`
(H.264 960x540, CRF 32, preset veryslow; `v-` senza audio, `g-` voce AAC mono 32k).
Risparmio circa 50%, nessuna differenza visibile sul telefono.

Ogni nuovo video va compresso prima del push:

    strumenti/comprimi-video.sh v-nuovo.mp4 g-nuovo.mp4
    strumenti/comprimi-video.sh --tutti     # salta quelli gia' compressi

Dopo, aggiornare `CACHE` in `sw.js` se un video esistente e' stato sostituito.
