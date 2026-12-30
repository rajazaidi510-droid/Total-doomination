// Shared rules table. Single source of truth: the UI shows these numbers, the sim uses these numbers.
export const RES = ['gold', 'food', 'steel', 'oil', 'manpower', 'influence'];
export const TRADABLE = ['food', 'steel', 'oil'];
export const SPEEDS = [0, 1, 5, 10, 60, 300]; // game seconds per real second; 0 = paused
export const H = 60, DAY = 1440; // game time is counted in whole minutes
export const START = { res: { gold: 1200, food: 700, steel: 500, oil: 120, manpower: 150, influence: 50 }, units: { inf: 100 }, protectionH: 24 };
export const BASE_CAP = { gold: 6000, food: 5000, steel: 4000, oil: 2500, manpower: 1500, influence: 1000 };

// base output per hour of one province, by economy type
export const ECON = {
  balanced:   { gold: 55, food: 42, steel: 24, oil: 9,  manpower: 14, influence: 1 },
  farming:    { gold: 45, food: 82, steel: 12, oil: 6,  manpower: 14, influence: 1 },
  industrial: { gold: 38, food: 36, steel: 40, oil: 7,  manpower: 14, influence: 1 },
  oil:        { gold: 40, food: 36, steel: 14, oil: 18, manpower: 14, influence: 1 },
  trade:      { gold: 84, food: 36, steel: 14, oil: 6,  manpower: 14, influence: 2 },
};
export const DEV_LEVELS = [0, 15, 30, 60, 100]; // building levels needed for development 1..5
export const DEV_BONUS = [0, 0.15, 0.3, 0.5, 0.75]; // output bonus at development 1..5

export const TERRAIN = { plains: 1, hills: 1.15, forest: 1.2, desert: 1.05, mountains: 1.4, arctic: 1.25 }; // defence multiplier

// cost of level n = base * 1.4^(n-1); minutes of level n = min * 1.45^(n-1)
export const MAX_LEVEL = 10;
export const BUILDINGS = {
  farm:      { name: 'Farm',            cost: { gold: 75, steel: 20 },  min: 2, per: '+25% food' },
  mine:      { name: 'Mine',            cost: { gold: 90, steel: 15 },  min: 2, per: '+25% steel' },
  refinery:  { name: 'Refinery',        cost: { gold: 110, steel: 45 }, min: 3, per: '+25% oil' },
  market:    { name: 'Trade Centre',    cost: { gold: 125, steel: 25 }, min: 2, per: '+20% gold, market fee -1.2 points' },
  factory:   { name: 'Factory',         cost: { gold: 150, steel: 70 }, min: 3, per: '+10% gold and steel, +8% machine recruiting speed' },
  barracks:  { name: 'Barracks',        cost: { gold: 100, steel: 40 }, min: 2, per: '+15% manpower, +25% recruiting speed, +30 batch size' },
  fortress:  { name: 'Fortress',        cost: { gold: 125, steel: 90 }, min: 3, per: '+12% defence' },
  research:  { name: 'Research Centre', cost: { gold: 150, steel: 50 }, min: 3, per: '+1 influence per hour, opens technologies' },
  school:    { name: 'Education Centre',cost: { gold: 140, steel: 30 }, min: 3, per: '+4 education in this province over time, which raises gold and research' },
  infra:     { name: 'Infrastructure',  cost: { gold: 100, steel: 50 }, min: 2, per: '+6% all output, +8% storage' },
  port:      { name: 'Port',            cost: { gold: 130, steel: 60 }, min: 2, coastal: true, per: '+10% gold, sea crossings 8% faster (max 40%), +5% defence against landings' },
};

// att/def per unit; min = training minutes for a batch of 10; seats = fleet places used; upkeep per hour
export const UNITS = {
  inf:       { name: 'Infantry',         att: 0.6, def: 1,   cost: { gold: 12, food: 12, manpower: 1 },              upkeep: { food: 0.5, gold: 0.2 },        min: 2,  speed: 1,   seats: 1 },
  tank:      { name: 'Tanks',            att: 6.5, def: 4.3, cost: { gold: 51, steel: 40, oil: 10, manpower: 3 },    upkeep: { food: 1, oil: 1, gold: 1 },    min: 6,  speed: 1.4, seats: 2.5, tech: 'armour',   factory: 1 },
  art:       { name: 'Artillery',        att: 4,   def: 2,   cost: { gold: 34, steel: 30, manpower: 2 },             upkeep: { food: 0.5, gold: 0.6 },        min: 5,  speed: 0.8, seats: 1.5, tech: 'ballistics' },
  aa:        { name: 'Anti-Air',         att: 0,   def: 1,   cost: { gold: 70, steel: 45, manpower: 1 },             upkeep: { food: 0.3, gold: 0.5 },        min: 5,  speed: 0.9, seats: 1.5, tech: 'ballistics' },
  air:       { name: 'Aircraft',         att: 9.5, def: 4,   cost: { gold: 120, steel: 50, oil: 40, manpower: 2 },   upkeep: { oil: 2, gold: 2 },             min: 10, speed: 6,   seats: 0, tech: 'aviation', factory: 3, range: 4 },
  drone:     { name: 'Drones',           att: 4.6, def: 1.5, cost: { gold: 45, steel: 15, oil: 10 },                 upkeep: { oil: 0.6, gold: 0.4 },         min: 4,  speed: 6,   seats: 0, tech: 'aviation', factory: 2, range: 3 },
  transport: { name: 'Transport Planes', att: 0,   def: 0.5, cost: { gold: 80, steel: 40, oil: 20, manpower: 1 },    upkeep: { oil: 1.5, gold: 1 },           min: 8,  speed: 6,   seats: 0, tech: 'aviation', factory: 3, range: 4, carries: 15 },
  fleet:     { name: 'Fleet',            att: 5,   def: 6,   cost: { gold: 120, steel: 80, oil: 25, manpower: 5 },   upkeep: { oil: 2, gold: 2.5, food: 1 },  min: 12, speed: 2,   seats: 0, tech: 'naval', coastal: true, holds: 35 },
  sf:        { name: 'Special Forces',   att: 0,   def: 0.5, cost: { gold: 30, food: 30, manpower: 3 },              upkeep: { food: 0.5, gold: 0.6 },        min: 6,  speed: 1.2, seats: 1, research: 3 },
};

// research = Research Centre level needed; pick = you may hold only one tech of that group; hours = research time
export const TECHS = {
  ballistics:  { name: 'Ballistics',          research: 1, cost: { gold: 400, steel: 200 },            hours: 1,   fx: {}, text: 'Unlocks Artillery and Anti-Air' },
  armour:      { name: 'Armoured Warfare',    research: 2, cost: { gold: 800, steel: 400, oil: 50 },   hours: 2,   fx: {}, text: 'Unlocks Tanks' },
  naval:       { name: 'Shipbuilding',        research: 2, cost: { gold: 700, steel: 400, oil: 50 },   hours: 2,   fx: {}, text: 'Unlocks Fleets' },
  forts:       { name: 'Fortification',       research: 2, cost: { gold: 600, steel: 300 },            hours: 2,   fx: { def: 0.15 }, text: '+15% defence' },
  logistics:   { name: 'Logistics',           research: 2, cost: { gold: 600, steel: 100, oil: 100 },  hours: 2,   fx: { march: 0.3, admin: 3 }, text: '30% shorter marches, +3 administration' },
  drill:       { name: 'Combined Drill',      research: 1, cost: { gold: 500, steel: 150 },            hours: 1.5, fx: { att: 0.1 }, text: '+10% attack' },
  industry:    { name: 'Mass Production',     research: 3, cost: { gold: 1000, steel: 300, oil: 50 },  hours: 3,   fx: { prod: 0.15 }, text: '+15% all output' },
  blitz:       { name: 'Rapid Assault',       research: 3, needs: ['drill'], pick: 'doctrine', cost: { gold: 1200, steel: 400, oil: 100 }, hours: 3, fx: { att: 0.08, march: 0.1, def: -0.05 }, text: '+8% attack, 10% shorter marches, -5% defence' },
  depth:       { name: 'Layered Defence',     research: 3, needs: ['drill'], pick: 'doctrine', cost: { gold: 1200, steel: 400, oil: 100 }, hours: 3, fx: { def: 0.1, att: -0.05 }, text: '+10% defence, -5% attack' },
  aviation:    { name: 'Aviation',            research: 4, needs: ['armour'], cost: { gold: 1500, steel: 600, oil: 200 }, hours: 4, fx: {}, text: 'Unlocks Aircraft, Drones and Transport Planes' },
  guns:        { name: 'Precision Guns',      research: 3, needs: ['ballistics'], cost: { gold: 1100, steel: 350, oil: 50 }, hours: 3, fx: { u_art: 0.12 }, text: '+12% artillery attack' },
  tanks2:      { name: 'Heavy Armour',        research: 4, needs: ['armour'], cost: { gold: 1400, steel: 600, oil: 150 }, hours: 4, fx: { u_tank: 0.12 }, text: '+12% tank attack' },
  landing:     { name: 'Landing Craft',       research: 3, needs: ['naval'], cost: { gold: 1000, steel: 450, oil: 100 }, hours: 3, fx: { landing: 0.1 }, text: '+10% attack in sea landings' },
  warecon:     { name: 'War Economy',         research: 4, needs: ['industry'], pick: 'economy', cost: { gold: 1600, steel: 500, oil: 150 }, hours: 4, fx: { recruitCost: -0.12, gold: -0.05 }, text: '-12% unit cost, -5% gold' },
  freetrade:   { name: 'Free Trade',          research: 4, needs: ['industry'], pick: 'economy', cost: { gold: 1600, steel: 500, oil: 150 }, hours: 4, fx: { gold: 0.1, recruitCost: 0.05 }, text: '+10% gold, +5% unit cost' },
  signals:     { name: 'Signals Intelligence',research: 3, cost: { gold: 900, steel: 200, oil: 50 },   hours: 3,   fx: { intel: 0.5, counter: 0.1 }, text: 'Sharper estimates, spies caught less often' },
  fighters:    { name: 'Air Dominance',       research: 5, needs: ['aviation'], cost: { gold: 2400, steel: 900, oil: 400 }, hours: 5, fx: { u_air: 0.12, strike: 0.1 }, text: '+12% aircraft attack, +10% strike damage' },
  paras:       { name: 'Paratroopers',        research: 6, needs: ['aviation'], cost: { gold: 3000, steel: 1200, oil: 500 }, hours: 6, fx: { airlift: 0.25 }, text: 'Transport Planes carry 25% more' },
  satellites:  { name: 'Satellites',          research: 6, needs: ['aviation', 'signals'], cost: { gold: 9000, steel: 5000, oil: 3000 }, hours: 8, fx: { sat: 1 }, text: 'See every army on the map' },
  project:     { name: 'The Meridian Project',research: 8, needs: ['aviation', 'industry'], cost: { gold: 12000, steel: 5000, oil: 1500 }, hours: 12, fx: {}, text: 'Lets you start the project: hold its province for 48 h and win' },
};

export const SPECS = {
  naval:    { name: 'Naval Power',      fx: { crossing: 0.15, coastGold: 0.1 }, text: 'Sea crossings 15% faster, coastal provinces +10% gold' },
  air:      { name: 'Air Power',        fx: { airRange: 1, airCost: -0.15 }, text: '+1 air range, planes and drones 15% cheaper' },
  trade:    { name: 'Trade Empire',     fx: { fee: -0.5, gold: 0.08 }, text: 'Market fee halved, +8% gold' },
  industry: { name: 'Industrial Giant', fx: { buildTime: -0.1, machineCost: -0.1, steel: 0.08 }, text: 'Building 10% faster, tanks and artillery 10% cheaper, +8% steel' },
  fortress: { name: 'Fortress Nation',  fx: { fort: 0.03, upkeep: -0.15 }, text: 'Fortress levels give +15%, upkeep 15% lower' },
  diplomat: { name: 'Diplomatic Power', fx: { influence: 0.5, repGain: 1 }, text: '+50% influence, reputation grows twice as fast' },
};
export const SPEC_UNLOCK = { provinces: 8, research: 3 };

export const POLICIES = {
  conscription: { name: 'Conscription',     fx: { manpower: 0.3, stab: -4 },            likes: { military: 10, workers: -10 },     text: '+30% manpower, -4 stability' },
  subsidies:    { name: 'Farm Subsidies',   fx: { food: 0.15, gold: -0.04 },            likes: { farmers: 12, merchants: -4 },      text: '+15% food, -4% gold' },
  lowtax:       { name: 'Low Taxes',        fx: { gold: -0.1, stab: 6 },                likes: { workers: 8, merchants: 8 },        text: '-10% gold, +6 stability' },
  hightax:      { name: 'High Taxes',       fx: { gold: 0.15, stab: -6 },               likes: { workers: -12, merchants: -8 },     text: '+15% gold, -6 stability' },
  steeldrive:   { name: 'Steel Drive',      fx: { steel: 0.15, food: -0.05 },           likes: { industry: 12, farmers: -6 },       text: '+15% steel, -5% food' },
  schooling:    { name: 'Education Drive',  fx: { edu: 1, gold: -0.06 },               likes: { workers: 8, industry: 5, military: -5 }, text: 'Education grows twice as fast, -6% gold' },
  propaganda:   { name: 'State Media',      fx: { stab: 5, influence: -0.2 },           likes: { military: 5, industry: -3 },       text: '+5 stability, -20% influence' },
  openborders:  { name: 'Open Markets',     fx: { fee: -0.25, gold: 0.04, stab: -2 },   likes: { merchants: 12, workers: -4 },      text: 'Market fee -25%, +4% gold, -2 stability' },
  martial:      { name: 'Martial Law',      fx: { stab: 10, prod: -0.08 },              likes: { military: 8, workers: -10 },       text: '+10 stability, -8% all output' },
};
export const GROUPS = { industry: 'Industrialists', military: 'Military', merchants: 'Merchants', workers: 'Workers', farmers: 'Farmers' };

export const WAR = {
  roundMin: 15, breakAt: 0.33, capitalBreakAt: 0.25, warInfluence: 10, landingDef: 0.2, retreatLoss: 0.1,
  holdOwnedMin: 60, holdNeutralMin: 30, occupationH: 48, attackAfterCaptureMin: 30, readinessPerH: 15,
  strikeMax: 0.2, strikeMaxAdv: 0.3, superiorityH: 2, strikeCooldownMin: 10, maxOverland: 8, neutralInf: 60, neutralGrowth: 0.08, neutralGrowthMax: 3,
};
export const DIPLO = { pactLockH: 24, repStart: 60, breakPact: -15, breakAllianceInWar: -20, betrayFriend: -25, pactDay: 1, truceH: 24, coalitionAtt: 0.15, allianceMax: 5 };
export const SPY = { cost: 300, trainMin: 30, travelMin: 15, max: 3, reconH: 24, caught: 0.4, restH: 6, stab: -10 };
export const WIN = { fromDay: 3, mapShare: 0.5, gdpShare: 0.4, holdH: 24, projectH: 48, maxDays: 30, project: { cost: { gold: 45000, steel: 18000, oil: 5000 }, research: 8, factory: 5, infra: 5 } };
export const EDU = { goldAt0: 0.65, goldAt100: 1.5, researchAt0: 1.4, researchAt100: 0.7, growthDay: 1.2, perSchool: 4, policyCost: 0.06 };
export const INVEST = { companyShare: 0.3, min: 0.15, max: 0.6, rounds: 3, days: [10, 30], boost: [0.3, 0.9], maxPerNation: 6, exposure: 0.5 };
export const MARKET = { base: { food: 1, steel: 2, oil: 4 }, fee: 0.15, feePerLevel: 0.012, minFee: 0.03 };
export const LOAN = { interestDay: [0.01, 0.03], cooldownH: 24 };
export const ADMIN = { base: 6, perInfra: 0.5, penalty: 0.04, max: 0.4 };
export const DIFFICULTY = {
  easy:   { name: 'Easy',   aiOut: 0.8, aiAggr: 0.6, sfNeutral: false },
  normal: { name: 'Normal', aiOut: 1,   aiAggr: 1,   sfNeutral: false },
  hard:   { name: 'Hard',   aiOut: 1.15,aiAggr: 1.3, sfNeutral: true },
  brutal: { name: 'Brutal', aiOut: 1.35,aiAggr: 1.6, sfNeutral: true },
};
