# Quiet Bonsai

A calm bonsai game for a phone. Water, trim, bend, grow and decorate a tree, or photograph a real tree and practise on it.

## Play it

It is a plain web page with no build step. Serve this folder over `https` (any static host) and open it on a phone. In Safari, *Share → Add to Home Screen* makes it open like an app. To try it on a computer:

```
python3 -m http.server 8000     # then open http://localhost:8000
```

Trees are saved on the phone itself, in the browser's storage. Photographs of real trees never leave the phone: the program that finds the trunk and leaves runs in the page.

## How it is made

| File | What it does |
|---|---|
| `js/tree.js` | The tree: trunk, branches, side branches and twigs. Makes the 10 styles, grows, thickens, prunes, saves, and builds a tree from a photo's outline |
| `js/sim.js` | Movement: each joint is a spring whose stiffness comes from the wood's thickness. Also wind, bending with wire, falling branches and leaves, water drops |
| `js/treemesh.js` | Wood, roots, wire and leaves, with their shaders |
| `js/studio.js` | The scene, light, camera, and what a finger does |
| `js/main.js` | Everything around the tree: menus, lesson, saving, photos |
| `js/photo.js`, `js/vision.js` | Turning a photograph into a tree |
| `js/pots.js`, `js/decor.js`, `js/geo.js` | Pots, moss and gravel, stands, ornaments, watering can, shears |
| `js/species.js` | The 12 kinds of tree, styles, seasons, leaf colours, sceneries |
| `js/audio.js` | Music and sounds, all made in code |

Credits for the pictures are in `CREDITS.md`. three.js is included under its MIT licence (`vendor/`).
