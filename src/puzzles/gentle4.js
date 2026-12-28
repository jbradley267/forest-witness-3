// Gentle mode, stand 4 - symmetry: the twin line with dots and gaps first, then squares and triangles.
// Small introductory boards designed by scripts/gen-puzzles.mjs g4; scripts/verify-puzzles.mjs proves each
// one solvable before every build.
export const GENTLE4 = [
  {"id":"g4-1","name":"Reflection","w":4,"h":3,"start":[0,3],"exit":[0,0,"up"],"symmetry":true,"broken":[],"dots":["v:4,2"],"cells":[]},
  {"id":"g4-2","name":"Mirror Dots","w":4,"h":4,"start":[0,4],"exit":[0,0,"up"],"symmetry":true,"broken":[],"dots":["h:0,4","h:3,0"],"cells":[]},
  {"id":"g4-3","name":"Still Water","w":4,"h":4,"start":[0,4],"exit":[0,0,"up"],"symmetry":true,"broken":["v:1,1","h:3,0"],"dots":["n:1,3"],"cells":[]},
  {"id":"g4-4","name":"Two Shores","w":4,"h":4,"start":[0,4],"exit":[0,0,"up"],"symmetry":true,"broken":[],"dots":[],"cells":[{"x":0,"y":3,"type":"square","color":"blue"},{"x":2,"y":3,"type":"square","color":"yellow"},{"x":0,"y":2,"type":"square","color":"blue"}]},
  {"id":"g4-5","name":"Falling Steps","w":5,"h":4,"start":[0,4],"exit":[0,0,"up"],"symmetry":true,"broken":[],"dots":[],"cells":[{"x":3,"y":2,"type":"triangle","count":3},{"x":3,"y":3,"type":"triangle","count":3}]},
  {"id":"g4-6","name":"Pool Warden","w":5,"h":4,"start":[0,4],"exit":[0,0,"up"],"symmetry":true,"broken":["h:0,4"],"dots":["v:1,1"],"cells":[{"x":3,"y":2,"type":"square","color":"blue"},{"x":4,"y":1,"type":"square","color":"blue"},{"x":3,"y":3,"type":"square","color":"yellow"}]},
];
