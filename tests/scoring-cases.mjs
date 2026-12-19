// Times are milliseconds. Use a nonzero spawn time to catch absolute clocks.
export const cases = [
  ["immediate kitten", "pointsForKitten", { spawnTime: 1000 }, 1000, 5000],
  ["kitten after ten seconds", "pointsForKitten", { spawnTime: 1000 }, 11000, 3000],
  ["kitten minimum", "pointsForKitten", { spawnTime: 1000 }, 90000, 500],
  ["kitten half point rounds up", "pointsForKitten", { spawnTime: 1000 }, 1002.5, 5000],
  ["kitten rounds down", "pointsForKitten", { spawnTime: 1000 }, 1003, 4999],
  ["immediate boss", "pointsForBoss", { spawnTime: 1000, totalInvulnTime: 0 }, 1000, 15000],
  ["boss after ten seconds", "pointsForBoss", { spawnTime: 1000, totalInvulnTime: 0 }, 11000, 9000],
  ["boss minimum", "pointsForBoss", { spawnTime: 1000, totalInvulnTime: 0 }, 90000, 1500],
  ["boss pauses during immunity", "pointsForBoss", { spawnTime: 1000, totalInvulnTime: 10000 }, 21000, 9000],
  ["boss active time clamps at zero", "pointsForBoss", { spawnTime: 1000, totalInvulnTime: 5000 }, 4000, 15000],
  ["boss half point rounds up", "pointsForBoss", { spawnTime: 1000, totalInvulnTime: 0 }, 1002.5, 14999],
  ["boss rounds down", "pointsForBoss", { spawnTime: 1000, totalInvulnTime: 0 }, 1001, 14999],
];
