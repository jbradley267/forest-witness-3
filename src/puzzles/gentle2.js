// Gentle mode, stand 2 - shape blocks: one block, then two, then mixed with squares, a turning block, and a dot.
// Small introductory boards designed by scripts/gen-puzzles.mjs g2; scripts/verify-puzzles.mjs proves each
// one solvable before every build.
export const GENTLE2 = [
  {"id":"g2-1","name":"One Block","w":3,"h":3,"start":[0,3],"exit":[3,0,"up"],"broken":[],"dots":[],"cells":[{"x":1,"y":2,"type":"shape","blocks":[[1,0],[1,1],[2,1],[0,1]],"color":"yellow"}]},
  {"id":"g2-2","name":"Two Blocks","w":3,"h":3,"start":[0,3],"exit":[3,0,"up"],"broken":[],"dots":[],"cells":[{"x":0,"y":2,"type":"shape","blocks":[[0,0],[0,1]],"color":"yellow"},{"x":2,"y":1,"type":"shape","blocks":[[0,0],[0,1],[0,2]],"color":"yellow"}]},
  {"id":"g2-3","name":"Log Pile","w":4,"h":4,"start":[0,4],"exit":[4,0,"up"],"broken":["h:1,4","v:0,3"],"dots":[],"cells":[{"x":2,"y":0,"type":"shape","blocks":[[0,0],[1,0]],"color":"yellow"},{"x":1,"y":3,"type":"shape","blocks":[[1,0],[1,1],[0,1],[2,1]],"color":"yellow"}]},
  {"id":"g2-4","name":"Mossy Blocks","w":4,"h":4,"start":[0,4],"exit":[4,0,"up"],"broken":[],"dots":[],"cells":[{"x":2,"y":1,"type":"square","color":"blue"},{"x":1,"y":0,"type":"shape","blocks":[[0,0],[1,0],[2,0]],"color":"yellow"},{"x":3,"y":2,"type":"square","color":"yellow"},{"x":0,"y":2,"type":"shape","blocks":[[0,0],[1,0],[1,1]],"color":"yellow"}]},
  {"id":"g2-5","name":"A Turn","w":4,"h":4,"start":[0,4],"exit":[4,0,"up"],"broken":["v:0,0"],"dots":[],"cells":[{"x":1,"y":3,"type":"shape","blocks":[[2,0],[2,1],[1,1],[0,1]],"rotatable":true,"color":"yellow"},{"x":3,"y":0,"type":"shape","blocks":[[0,0],[1,0],[2,0],[0,1]],"rotatable":true,"color":"yellow"}]},
  {"id":"g2-6","name":"Den Door","w":4,"h":4,"start":[0,4],"exit":[4,0,"up"],"broken":[],"dots":["v:2,1"],"cells":[{"x":0,"y":0,"type":"shape","blocks":[[0,0],[1,0],[1,1],[1,2]],"rotatable":true,"color":"yellow"},{"x":1,"y":2,"type":"shape","blocks":[[0,0],[1,0]],"rotatable":true,"color":"yellow"},{"x":3,"y":3,"type":"shape","blocks":[[0,0],[0,1],[1,0]],"color":"yellow"},{"x":2,"y":1,"type":"shape","blocks":[[0,0],[1,0],[1,1]],"color":"yellow"}]},
];
