// Wszystkie wartości balansu i opisy gatunków w jednym miejscu.
export const CONFIG = {
  score: {
    goal: 15, // porcje na „cel dnia”
    predatorHit: 10,
    nightTick: 2,
    nightInterval: 2.5, // s
  },
  day: { day: 135, dusk: 45, night: 10 }, // s
  weather: { interval: 60, blend: 7 }, // s
  food: { respawn: 30, eatTime: 0.95, reachFactor: 0.5 }, // zasięg = połowa długości pancerza
  // płochliwość zdobyczy; odległości w metrach od pyska żółwia
  shy: {
    view: [1.75, 2.35], // rad od kierunku patrzenia: do pierwszej wartości widzi dobrze, za drugą jest „tył”
    quiet: 0.3, // część zasięgu, gdy żółw stoi lub dryfuje
    silt: 0.5, // o tyle zmniejsza zasięg pełna warstwa mułu na skorupie
    hidden: 0.25, // żółw zakopany lub schowany
    freeze: 0.9, // s znieruchomienia przed ucieczką na granicy zasięgu…
    panic: 1.5, // …i o tyle szybszy strach tuż przy pysku
    calm: 1.2, // s do uspokojenia
    wary: 5, // s po ucieczce, gdy zwierzę rozgląda się także do tyłu…
    alarmed: 6, // …i reaguje tyle razy szybciej
    leash: 8, // najdalej od swojego miejsca
    tire: 0.62, // każda kolejna ucieczka jest o tyle krótsza…
    spent: 0.2, // poniżej tej siły zwierzę jest wyczerpane i nie ucieka
    rest: 14, // …a pełne siły wracają po tylu sekundach
    swim: { cruise: 0.9, turn: 1.6, alertTurn: 1.2, evadeTurn: 3.2, burstTurn: 8 }, // ryby: m/s odpływania po zrywie i największe skręty (rad/s)
    bonus: 5, // dodatkowe punkty za płochliwą zdobycz
    kinds: {
      ukleja: { front: 2.7, back: 0.65, v: 6.8, dist: 3.9, bonus: true },
      okon: { front: 2.5, back: 0.65, v: 4.2, dist: 3.2, bonus: true },
      sum: { front: 2.3, back: 0.6, v: 3.8, dist: 2.8, bonus: true },
      rak: { front: 2.4, back: 0.55, v: 3.8, dist: 2.3, bonus: true, reverse: true },
      zaba: { front: 2.4, back: 0.6, v: 3.2, dist: 2.0, bonus: true, hop: true, ground: [-0.45, 0.6] },
      kijanka: { front: 1.3, back: 0.35, v: 1.5, dist: 0.9 },
    },
  },
  predator: {
    warning: 3, // s ostrzeżenia przed atakiem
    retreat: 32, // s – co najmniej 30 s spokoju po ataku
    startGrace: 28, // s spokoju na początku wyprawy
    globalGap: 14, // s odstępu między różnymi drapieżnikami
  },
  shelter: { range: 1.9, vertical: 2.0 },
  bask: { delay: 4 }, // s bezruchu na pniu
  snap: { cooldown: 0.7, lunge: 4.2, scareRange: 3.6 },
  camera: {
    fov: 48,
    distance: 3.05,
    min: 1.9,
    max: 7,
    height: 0.95,
    yawOffset: 0.3,
    recenterDelay: 2.2,
  },
  quality: {
    // poziomy automatycznej jakości: 0 = najwyższa
    levels: [
      { name: 'Wysoka', pixelRatio: 1.5, shadow: 1024, veg: 1.0, reflect: 448, rays: true, post: true },
      { name: 'Średnia', pixelRatio: 0.9, shadow: 1024, veg: 0.8, reflect: 320, rays: true },
      { name: 'Niska', pixelRatio: 0.8, shadow: 512, veg: 0.62, reflect: 224, rays: true },
      { name: 'Bardzo niska', pixelRatio: 0.62, shadow: 512, veg: 0.48, reflect: 0, rays: false },
    ],
    minFps: 38, // poniżej tej średniej jakość spada o poziom
  },
};

export const SPECIES = {
  galapagos: {
    id: 'galapagos',
    cardTitle: 'ŻÓŁW SŁONIOWY',
    cardRegion: '(Galapagos)',
    latin: 'Chelonoidis niger',
    location: 'Wyspa wulkaniczna na Pacyfiku',
    style: 'Eksploracja i opuncje',
    level: 'Łatwy / Relaksujący',
    controls: '[E] / LPM – jedzenie, [SHIFT] – skorupa',
    shellLength: 1.25,
    radius: 0.62,
    bodyHeight: 0.98,
    points: 10,
    speed: { land: 1.2, water: 1.2, back: 0.6, turn: 1.15 },
    accel: 2.2,
    canSwim: false,
    canDive: false,
    canSnap: false,
    mouseEat: true,
    maxWade: 0.28,
    maxSlope: 1.05,
    climbStep: 0.22,
    mouth: { z: 1.12, y: 0.62 },
    vReach: 0.75,
    hud: {
      land: [['WASD', 'Ruch'], ['E / LPM', 'Jedzenie'], ['SHIFT', 'Skorupa']],
      night: [['WASD', 'Ruch'], ['E', 'Schronienie'], ['SHIFT', 'Skorupa']],
    },
    shelterHint: 'Znajdź schronienie pod krzewem lub w skale, aby przeczekać noc',
  },
  polska: {
    id: 'polska',
    cardTitle: 'ŻÓŁW BŁOTNY',
    cardRegion: '(Polska)',
    latin: 'Emys orbicularis',
    location: 'Polski las, staw i starorzecze',
    style: 'Pływanie i nurkowanie',
    level: 'Średni / Zręcznościowy',
    controls: '[SPACJA] w górę, [C] w dół, [SHIFT] – nurkowanie w wodzie, pancerz na lądzie',
    shellLength: 1.2,
    radius: 0.52,
    bodyHeight: 0.62,
    points: 10,
    speed: { land: 1.35, water: 2.5, back: 0.8, turn: 1.9, hide: 1.85 }, // hide: opadanie do mułu (Shift)
    accel: 3.4,
    canSwim: true,
    canDive: true,
    canSnap: false,
    mouseEat: false,
    maxWade: 99,
    maxSlope: 1.25,
    climbStep: 0.8,
    mouth: { z: 1.0, y: 0.4 },
    vReach: 0.75,
    hud: {
      land: [['WASD', 'Ruch'], ['E', 'Jedzenie'], ['SHIFT', 'Pancerz']],
      water: [['WASD', 'Pływanie'], ['SPACJA', 'Wynurzanie'], ['C', 'Zanurzanie'], ['E', 'Jedzenie'], ['SHIFT', 'Ukryj się w mule']],
      night: [['WASD', 'Ruch'], ['E', 'Schronienie'], ['SHIFT', 'Ukryj się']],
    },
    shelterHint: 'Znajdź norę w trzcinach lub zamulone dno pod korzeniami, aby przeczekać noc',
  },
  ameryka: {
    id: 'ameryka',
    cardTitle: 'ŻÓŁW JASZCZUROWATY',
    cardRegion: '(Ameryka Płn.)',
    latin: 'Chelydra serpentina',
    location: 'Moczary i zatopiony las cyprysowy',
    style: 'Zasadzki i kłapanie [SPACJA]',
    level: 'Trudniejszy / Akcja',
    controls: '[SPACJA] – kłapnięcie, [E] – jedzenie, [SHIFT] – przywarcie do dna lub błota',
    shellLength: 1.25,
    radius: 0.58,
    bodyHeight: 0.72,
    points: 15,
    speed: { land: 1.35, water: 1.75, back: 0.75, turn: 1.5 },
    accel: 3,
    canSwim: false,
    canDive: false,
    canSnap: true,
    mouseEat: false,
    maxWade: 99,
    maxSlope: 1.25,
    climbStep: 0.8,
    mouth: { z: 1.14, y: 0.42 },
    vReach: 0.95,
    hud: {
      land: [['WASD', 'Ruch'], ['SPACJA', 'Kłapnięcie paszczą'], ['E', 'Zjedz'], ['SHIFT', 'Przywrzyj do błota']],
      water: [['WASD', 'Brodzenie'], ['SPACJA', 'Kłapnięcie paszczą'], ['E', 'Zjedz'], ['SHIFT', 'Przywrzyj do dna']],
      night: [['WASD', 'Ruch'], ['E', 'Schronienie'], ['SPACJA', 'Kłapnięcie'], ['SHIFT', 'Przywrzyj']],
    },
    shelterHint: 'Znajdź schronienie pod korzeniami lub w błocie pod pniem, aby przeczekać noc',
  },
};

export const SPECIES_ORDER = ['galapagos', 'polska', 'ameryka'];
