# Image asset credits

## Scanned materials and light: Poly Haven, CC0 1.0 (public domain)
https://polyhaven.com, licence https://polyhaven.com/license
Obtained through the Hugging Face mirrors `hanshuo123i/polyhaven-textures-1k` (textures) and
`leodriesch/open-hdri-1k` (sky). Files were resized, regraded, flattened and recompressed.

| File | Poly Haven asset |
|---|---|
| bark/pine_bark_* (used for pine) | pine_bark |
| bark/chinese_cedar_bark_* (used for juniper) | chinese_cedar_bark |
| bark/trident_maple_bark_* (used for maple) | trident_maple_bark |
| bark/sakura_bark_* (used for cherry) | sakura_bark |
| bark/japanese_zelkova_bark_* (used for elm) | japanese_zelkova_bark |
| bark/fever_tree_bark_* (used for ficus) | fever_tree_bark (desaturated) |
| bark/eucalyptus_bark_* (used for azalea) | eucalyptus_bark |
| bark/bark_willow_* (used for wisteria) | bark_willow |
| bark/bark_brown_01_* (used for ginkgo) | bark_brown_01 |
| bark/japanese_camphor_bark_* (used for bougainvillea) | japanese_camphor_bark |
| bark/bark_platanus_* (used for apple) | bark_platanus |
| bark/bark_willow_02_* (used for olive) | bark_willow_02 |
| tex/gravel_* | gravel_floor_02 |
| tex/rock_* | rock_boulder_dry |
| tex/wood_* | wood_table_worn |
| env/soft.png | cloudy_vondelpark |

`bark/map.json` maps each species to its file.

## Generated for this game
- `leaves/*`, `bg/*`, `tex/moss_*`, `tex/soil_*` and `ui/photo_intro.webp` are AI-generated images
  made with Z-Image-Turbo (Tongyi-MAI, Apache 2.0). They are not photographs of real plants,
  places or people.
- Leaf cut-outs: BiRefNet_HR (ZhengPeng7, MIT) and PyMatting (MIT).
- Moss and soil normal maps: Depth-Anything-V2-Small (Apache 2.0) plus our own processing.
- `tex/clay_n.webp` and the pine needle pair in `leaves/single.webp`: procedural, made for this game.

## Photo reader: PP-MobileSeg-Base, Apache License 2.0
`ml/plants.bin` holds the weights of a small image-labelling network that finds plants and pots in a photo, on the phone.
- Made by the PaddleSeg authors (https://github.com/PaddlePaddle/PaddleSeg, Apache 2.0). Obtained as ONNX from
  https://huggingface.co/srom5/pp-mobileseg-base-ade20k-onnx (Apache 2.0).
- Changed for this game: weights rounded to 7, 8 or 16 bits and stored in our own simple file layout.
- It was trained by its authors on the ADE20K pictures, which have their own terms of use. No ADE20K picture is included here.

Other pictures in `ui/` are not covered by this file.
