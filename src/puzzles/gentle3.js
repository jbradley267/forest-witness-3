// Gentle mode, stand 3 - triangles: counting sides on 3x3 boards, then with squares, dots and stars on 4x4.
// Small introductory boards designed by scripts/gen-puzzles.mjs g3; scripts/verify-puzzles.mjs proves each
// one solvable before every build.
export const GENTLE3 = [
  {"id":"g3-1","name":"One Two Three","w":3,"h":3,"start":[0,3],"exit":[3,0,"up"],"broken":[],"dots":[],"cells":[{"x":0,"y":1,"type":"triangle","count":3},{"x":1,"y":1,"type":"triangle","count":3}]},
  {"id":"g3-2","name":"Small Steps","w":3,"h":3,"start":[0,3],"exit":[3,0,"up"],"broken":[],"dots":[],"cells":[{"x":0,"y":0,"type":"triangle","count":2},{"x":0,"y":2,"type":"triangle","count":3},{"x":1,"y":2,"type":"triangle","count":2}]},
  {"id":"g3-3","name":"Twig Count","w":4,"h":4,"start":[0,4],"exit":[4,0,"up"],"broken":["v:3,3","h:2,2"],"dots":[],"cells":[{"x":3,"y":1,"type":"triangle","count":1},{"x":1,"y":0,"type":"triangle","count":3},{"x":1,"y":2,"type":"triangle","count":3},{"x":0,"y":1,"type":"triangle","count":3}]},
  {"id":"g3-4","name":"Maple Squares","w":4,"h":4,"start":[0,4],"exit":[4,0,"up"],"broken":[],"dots":[],"cells":[{"x":0,"y":2,"type":"triangle","count":3},{"x":3,"y":3,"type":"square","color":"yellow"},{"x":2,"y":1,"type":"triangle","count":3},{"x":1,"y":2,"type":"triangle","count":3},{"x":0,"y":0,"type":"square","color":"blue"}]},
  {"id":"g3-5","name":"Lantern Path","w":4,"h":4,"start":[0,4],"exit":[4,0,"up"],"broken":["h:1,4"],"dots":["h:2,1","n:1,0"],"cells":[{"x":3,"y":1,"type":"triangle","count":3},{"x":2,"y":0,"type":"triangle","count":1},{"x":1,"y":0,"type":"triangle","count":2}]},
  {"id":"g3-6","name":"Hollow Warden","w":4,"h":4,"start":[0,4],"exit":[4,0,"up"],"broken":[],"dots":[],"cells":[{"x":1,"y":3,"type":"star","color":"blue"},{"x":2,"y":3,"type":"star","color":"blue"},{"x":3,"y":3,"type":"triangle","count":3},{"x":3,"y":1,"type":"triangle","count":3},{"x":3,"y":0,"type":"triangle","count":3},{"x":0,"y":3,"type":"triangle","count":3},{"x":0,"y":2,"type":"star","color":"green"},{"x":1,"y":2,"type":"star","color":"green"}]},
];
