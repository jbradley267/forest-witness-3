# ForestWitness3

Sequel to ForestWitness1 and 2. The dog sniffs through a misty Pacific Northwest forest for hidden
clues; each find raises a puzzle pedestal. 30 puzzles across 5 stands, harder than ForestWitness2.

## Groves
Each grove is its own small world (src/world/groves.js): ground, stream, trees, ferns, props, light,
mist, where Oscar arrives, and the gates between groves. Only one grove is loaded at a time.
1. Mossy Clearing - Douglas firs around a quiet clearing. Stand 1.
2. Cedar Creek - old-growth red cedars, a wider creek, big nurse logs, heavier mist. Stand 2.
3. Maple Hollow - moss-draped bigleaf maples in autumn gold among a few firs. Stand 3.
4. Cascade Falls - a misty rock gorge, a waterfall into a still pool, hemlocks and vine maple. Stand 4.
5. Sunset Ridge - a high wildflower meadow at golden hour, subalpine firs, a tarn, and a snowy
   volcano on the skyline. Stand 5, the finale. Flowers come from public/assets/textures/flowers/
   (lupine, indian_paintbrush, arnica, aster, phlox, beargrass .png).
Finishing a grove's stand opens the standing-stone gate to the next grove; paw prints lead there.

## Stand 5 (Sunset Ridge) - the finale
- New rule - erasers: a white Y cancels exactly one mistake in its region, and must have one to cancel.
  Once solved, the Y and what it cancelled fade out. 1-2 teach it, 3-4 add triangles and shapes,
  5-6 are 6x6 boards mixing everything (the last with the mirrored twin line).
- New clue - the journey stones: four standing stones carved with a mushroom, leaves, bamboo and
  Oscar's reflection, plus a fifth carved with a fish he never found. Sniff the four (or click one) in
  the order Oscar found those things - each glows faintly - then back the other way, each blazing up to
  full. A wrong one, or the fish, darkens them all. Both ways done: the last pedestal rises.
- Solving all 30 puzzles plays the finale (Oscar runs past all five stands into the sunset), then
  the closing card. Tools has Play Finale for testing.

## Stand 4 (Cascade Falls)
- New rule - symmetry: a pale-blue twin line mirrors yours left-to-right, from the second start to the
  second exit. The lines may never meet, and every rule counts both lines.
- New clue - frogs and a reflection: near the pool Oscar sniffs and hears frogs (audio/frogs_croaking.wav),
  loudest along two 36-degree stretches of the south bank that mirror each other. At the true one
  (south-west), a stone and pebbles on the far bank make a paw with their reflection, and two seconds
  of Oscar's reflection (oscar_reflection.png) there raises the pedestal; at the other the water is
  too broken.

## Stand 3 (Maple Hollow)
- New rule - triangles: the line must run along exactly that many sides of the cell (1, 2 or 3).
- New clue - three stumps among the bamboo (stump_top.png, bamboo_stock.png), of different sizes - but
  the order is the number of bamboo stalks round each (1, 2, 3), not the size. Sniff them in that order
  (a wrong one starts again), then hop Oscar up onto the last. Click a stump to walk over and sniff it.
- The designer rules out rival answers directly and the solver cuts off dead ends early, so 6x6 boards
  design in seconds to minutes: `node scripts/gen-puzzles.mjs 3 [index ...]`.

## Stand 2 (Cedar Creek)
- New rule - shape blocks: the region a shape sits in must be covered exactly by the shapes inside it,
  drawn upright; tilted shapes may be turned.
- New clue - a scent trail: once stand 1 is complete, sniffing shows faint paw prints near Oscar for a
  few seconds. Follow them (sniff again to see more) to a heap of decaying leaves at the foot of a cedar.
  Sniffing it scatters it: an L shows pressed into the soil, and the leaves settle into L-, J- and
  T-shaped heaps round the tree. Sniff the one that matches (same way round) and the pedestal rises.
- Design more: `node scripts/gen-puzzles.mjs 2 [index ...]`.
 (Tools button or T)
Like ForestWitness2's Tools: G1-G5 jump between groves; pick a puzzle (P1-P6), Focus Board, Solve Puzzle,
Solve Stand (all remaining puzzles), Go to Clue, Go to Pedestal, Reveal Clue, Reset Stand. Groves 2-5 light up as they are built. The graphics Inspector (H) stays separate.

## Stand 1 (Mossy Clearing)
- Clue - the mushroom line: mushrooms wind through the ferns from a fairy ring (like a panel's start
  circle) to a stubby end. Walk Oscar from the ring along the line to its end without straying; the
  mushrooms he's passed glow, and go dark if he leaves the line. Backwards does nothing.

## Mouse controls (primary, like ForestWitness1 and 2)
- Click the ground: Oscar trots there. Double-click: he runs.
- Click Oscar: sniff. Click the pedestal: walk to it and study the puzzle.
- Drag: look around. Wheel: zoom. Top bar: Sniff, Pedestal, Bark, Audio, Restart.
- Keyboard still works: WASD/Shift, Space, E, Esc, B.

## Roadmap
1. **Prototype grove - graphics** (done)
2. **Core loop** (this version): Oscar + follow camera, sniffing out a hidden clue, the first pedestal
   rising, puzzle engine with stand 1's six puzzles
3. Full puzzle engine + rules + clue design, with a checker that proves all 30 puzzles are solvable
4. Groves 2-5, each unique and built around its clues (done)
5. Animation, sound, puzzle placement, final polish, push to GitHub

## Run
- `npm run dev` - start once and leave running; edits reload the page by themselves
- `npm run build` / `npm run preview` - check the production bundle before a big push
- `?backend=webgl` - force the WebGL2 path (same shaders) on PCs without WebGPU
- `?q=auto|lite|medium|high` - quality preset (also in the Inspector)
- `?tex=mixed|polyhaven|fw2` - texture set (also in the Inspector)

## Graphics presets
Built to run first on older PCs with integrated graphics (the main player's machine).
- **Lite** - integrated graphics: no ambient occlusion, bloom or real-time shadows (baked canopy shade
  instead), fewer ferns and grass, simplified trees from 22 m, 1k textures, FXAA edge smoothing
- **Medium** - mid-range PCs: half-resolution AO, two 1024 shadow cascades, 1x resolution
- **High** - dedicated graphics cards
- **Auto** (default) - Lite on integrated graphics, Medium otherwise; then, if frames take over ~30 ms,
  it turns things down one step at a time (AO, shadows, bloom, resolution, grass, ferns) and remembers
  where it settled. Picking a preset in the Inspector turns Auto off; picking Auto starts fresh.

## Playing
You are Oscar. **WASD / arrows** move (relative to the camera), **Shift** trots, **drag** to look around
him, **mouse wheel** zooms. **Space** sniffs: faint golden wisps drift toward anything hidden - more and
brighter the closer you are, and his tail wags harder near it. Find the clue and a pedestal rises in the
clearing; walk up to it and press **E** to study it (E / Esc to step back). **B** barks.
On the board: click Oscar's face to start, trace along the lines to the exit at the top right, right-click
to cancel. Rules as in ForestWitness2: pass every dot, never cross a broken line, keep different-coloured
squares apart, and give every star exactly one partner of its colour in its region.
**Full game or Gentle.** The first time the game opens it asks how to play. *Full game* is the thirty
puzzles described below. *Gentle* walks the same five groves and solves the same clues, but each pedestal
holds small introductory boards (3x3 and 4x4) that bring in each symbol one idea at a time - a warm-up
before the full game. Each mode keeps its own save and remembers its own grove; the **Mode** button in the
top bar switches at any time, and finishing Gentle invites you on to the full game. A link with
`?mode=gentle` (or `?mode=full`) opens straight into that mode - handy for sharing. Someone already
partway through the full game is never asked; they simply carry on. Gentle's boards live in
`src/puzzles/gentle1.js`-`gentle5.js`, designed by `node scripts/gen-puzzles.mjs g1` (to `g5`).
**Stuck on what the symbols mean?** The small **?** at the left of the bar under the board opens a card
explaining the symbol that stand introduces (with a drawing of it), plus a reminder of the older rules
still in play. It never gives away an answer. Close it with x, Esc or the ? again.

## Controls (developer)
**H** (or backtick) opens the Inspector: effects, tuning, quality, texture sets, progress (Reset progress
needs a second click to confirm; "Jump: clue found" skips the search), and "Free camera" to roam without Oscar.
The Inspector's Stats show fps and frame time (ms); toggle effects to see what each one costs.

## Rendering
- Three.js WebGPU renderer (falls back to WebGL2 automatically) with TSL node materials
- HDRI image-based lighting (Poly Haven *Misty Pines*), hazy sun with cascaded shadow maps
- GTAO ambient occlusion at half resolution (depth-reconstructed normals), two shadow cascades to 60 m,
  gentle bloom, colour grade + vignette,
  Neutral tone mapping (AgX in the Inspector)
- Terrain: three CC0 scanned PBR sets blended per vertex (mossy litter / pine needles / stream mud),
  height-aware transitions and two texture scales to hide tiling
- Procedural Douglas firs (root flare, moss at the base, drooping needle sprays with volume normals),
  sword ferns, grass tufts - all instanced, all moving in one shared breeze. Trees beyond ~40 m switch
  to a simplified crown (about 1/12 of the triangles), hidden by the mist
- Patchy moss on rocks and logs, adjustable with the Inspector's "Moss on rocks" slider (0 = bare)
- Stream with downstream-scrolling ripples, sky reflections and bank foam; mossy boulders, fallen logs;
  misty backdrop of fir silhouettes

## Layout
- `src/config.js` - asset list, quality presets, world settings
- `src/render/pipeline.js` - post-processing chain and grading controls
- `src/world/` - terrain + stream path, trees, understory, props, wind, painted foliage textures
- `src/oscar/` - stand-in Oscar (built from shapes, fluffy fur shells, trot / sniff / wag) and his controller
- `src/game/` - game loop: clue, scent wisps, pedestal, sounds, saved progress
- `src/puzzles/` - rules engine + fast solver, board drawing and tracing, stand data
- `scripts/verify-puzzles.mjs` - runs before every build; proves every puzzle has a solution
- `scripts/gen-puzzles.mjs` - designs new puzzles (winding solution path + elements until near-unique)
- `src/player/walkCam.js` - free camera (Inspector)
- `src/ui/inspector.js` - effect toggles, sliders, stats

## Assets
CC0 from Poly Haven (polyhaven.com), downloaded by the setup script into `public/assets/`:
Misty Pines HDRI; Forest Leaves 02, Forest Ground 03, Brown Mud Leaves 01, Pine Bark textures.

From ForestWitness2 (copied into `public/assets/fw2/` by patch 01): textures (ground, bark, rock,
pebbles, pedestal wood, Oscar, squirrel, clue objects...) and sounds (birds, bark, sniff).
Oscar's own sounds in `public/assets/audio/`: `one_bark.wav` (B key, a right sniff), `bark_long.mp3`
(FW2's long, excited barking, 275 KB; the original `bark_long.wav` is the fallback - a different stretch of it plays when a clue is found, about 7 s, and when
a stand is finished, about 12 s; without it the shorter `five_barks.wav` plays) and `dog_sneeze.wav`
(a wrong sniff; without it a made-up sneeze plays).

**Texture sets** (Inspector, or `?tex=`): `mixed` (default: FW2 moss ground, Poly Haven needle litter
around the trunks, FW2 pebbles along the stream, FW2 bark and rock), `polyhaven`, `fw2`. Colour-only FW2 textures get normal
and roughness maps generated in the browser so they respond to the lighting. Edit `TEXTURE_SETS` in
`src/config.js` to mix your own; `scale` > 1 makes a texture's detail smaller.

If a file is missing the game uses a plain stand-in and logs a warning.
