/**
 * Warehouse Go levels.
 *
 * Map legend:  A = robot start (pickup)   B = drop-off
 *              . = floor   # = storage rack   X = restricted zone
 * Movers: route is a list of [x, y] waypoints (straight segments).
 *   mode 'pingpong' walks there and back, 'loop' walks the circuit.
 * optimal: fewest moves for a safe route. Recompute with
 *   node scripts/check-levels.mjs   after editing a level.
 * par: seconds for full speed bonus. timeLimit: seconds before a deadline
 *   penalty (null = none).
 */
export const LEVELS = [
  {
    id: 1,
    name: 'First Delivery',
    hint: 'Drag from the robot to the blue drop-off, then press GO.',
    par: 8,
    timeLimit: null,
    map: [
      '......',
      '....B.',
      '......',
      '......',
      '.A....',
      '......',
    ],
    movers: [],
    optimal: 6,
  },
  {
    id: 2,
    name: 'Rack Rows',
    hint: 'Storage racks block the way. Route around them.',
    par: 10,
    timeLimit: null,
    map: [
      'A......',
      '.##.##.',
      '.##.##.',
      '.......',
      '.##.##.',
      '.##.##.',
      '......B',
    ],
    movers: [],
    optimal: 12,
  },
  {
    id: 3,
    name: 'Narrow Aisles',
    hint: 'Yellow hatched areas are restricted. Find the one way through.',
    par: 14,
    timeLimit: null,
    map: [
      'A..#...',
      '##.#.#.',
      '...#.#.',
      '.###.#.',
      '.....#.',
      'XXX#...',
      'XXX#.#B',
    ],
    movers: [],
    optimal: 16,
  },
  {
    id: 4,
    name: 'Crossing Traffic',
    hint: 'A picker walks the middle aisle. Time your crossing.',
    par: 14,
    timeLimit: null,
    map: [
      '.......',
      '.##.##.',
      '.##.##.',
      'A.....B',
      '.##.##.',
      '.##.##.',
      '.......',
    ],
    movers: [
      { kind: 'person', route: [[3, 0], [3, 6]], mode: 'pingpong' },
    ],
    optimal: 12,
  },
  {
    id: 5,
    name: 'Robot Rush',
    hint: 'Other robots patrol fixed loops. Watch their tracks.',
    par: 16,
    timeLimit: null,
    map: [
      'A.......',
      '#.##.##.',
      '........',
      '.##.##.#',
      '.##.##.#',
      '........',
      '.##.#.##',
      '.......B',
    ],
    movers: [
      { kind: 'bot', route: [[0, 2], [7, 2]], mode: 'pingpong', offset: 4 },
      { kind: 'bot', route: [[7, 5], [0, 5]], mode: 'pingpong', offset: 2 },
    ],
    optimal: 16,
  },
  {
    id: 6,
    name: 'Shift Deadline',
    hint: 'Beat the deadline or lose time. Plan fast!',
    par: 16,
    timeLimit: 25,
    map: [
      'A.#.....',
      '..#.##.#',
      '.##..#..',
      '....##.#',
      '#.#.....',
      '..#.#X#.',
      '.##.#X..',
      '....#X.B',
    ],
    movers: [
      { kind: 'person', route: [[3, 0], [3, 7]], mode: 'pingpong' },
      { kind: 'bot', route: [[6, 2], [6, 4], [7, 4], [7, 7]], mode: 'pingpong' },
    ],
    optimal: 16,
  },
  {
    id: 7,
    name: 'Cross Dock',
    hint: 'Three movers, one robot. Read the patterns first.',
    par: 18,
    timeLimit: 30,
    map: [
      '........',
      '.#.##.#.',
      '.#.##.#.',
      'A.......',
      '.#.##.#B',
      '.#.##.#.',
      '........',
      'XXX..XXX',
    ],
    movers: [
      { kind: 'person', route: [[2, 0], [2, 6]], mode: 'pingpong', offset: 1 },
      { kind: 'bot', route: [[5, 6], [5, 0]], mode: 'pingpong', offset: 2 },
      { kind: 'bot', route: [[0, 0], [7, 0]], mode: 'pingpong' },
    ],
    optimal: 14,
  },
  {
    id: 8,
    name: 'Peak Season',
    hint: 'Everything at once. Good luck, operator.',
    par: 20,
    timeLimit: 30,
    map: [
      'A...#...',
      '.##.#.#.',
      '.#......',
      '...##.#.',
      '.#.##.#.',
      '.#......',
      '.####.#.',
      'X......B',
    ],
    movers: [
      { kind: 'person', route: [[1, 7], [6, 7]], mode: 'pingpong' },
      { kind: 'bot', route: [[2, 2], [7, 2]], mode: 'pingpong' },
      { kind: 'person', route: [[7, 0], [7, 6]], mode: 'pingpong' },
      { kind: 'bot', route: [[5, 2], [5, 5]], mode: 'pingpong', offset: 5 },
    ],
    optimal: 16,
  },
];
