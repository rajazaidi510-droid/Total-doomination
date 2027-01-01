// H's numbers and tables. Hours are game hours, chances are per roll.
export const CHAOS = {
  // stories per game day, how many of them near the player, days between world-shaking ones
  calm:   { world: 3,   near: 0.6, bigDays: 7 },
  normal: { world: 4.5, near: 1,   bigDays: 5 },
  wild:   { world: 6,   near: 1.6, bigDays: 3 },
  quietH: 12, heavyGapH: 24, daysPerMonth: 5,
};
export const STAGE_AT = [60, 48, 38, 28, 18]; // mood below these = grumbling, protests, strikes, riots, revolt
export const REVOLT = { warnH: 6, coolH: 48, graceH: 24, drift: 3, floor: 22 };
// brakes so one bad week cannot shatter the whole world: days between AI revolts, breakaways and civil wars anywhere
export const SPLIT = { revoltDays: 1, breakawayDays: 4, civilDays: 8 };
export const RESPONSE = { // cost is scaled by province size
  concede:   { cost: { gold: 150, food: 100 }, good: 16, cdH: 12 },
  invest:    { cost: { gold: 300, steel: 100 }, good: 24, cdH: 24, repair: 20 },
  autonomy:  { cost: { influence: 40 }, bonus: 14, output: 0.9 },
  speech:    { cost: { influence: 25 }, good: 8, cdH: 12 },
  police:    { cost: { gold: 120, manpower: 20 }, hours: 24, cdH: 24 },
  crackdown: { cost: { manpower: 30 }, hours: 48, cdH: 48, shock: -10, rep: -6, troops: 30 },
};
export const SUBVERT = {
  propaganda:  { name: 'Spread propaganda', cost: { gold: 150, influence: 10 }, drop: 12, provs: 4, risk: 0.12, wobble: 5 },
  protests:    { name: 'Fund protests',     cost: { gold: 250 },                drop: 22, provs: 3, risk: 0.2, wobble: 5 },
  bribe:       { name: 'Bribe officials',   cost: { gold: 400 },                drop: 5,  provs: 3, risk: 0.2, wobble: 10, desert: 0.08 },
  separatists: { name: 'Arm separatists',   cost: { gold: 500, steel: 200 },    drop: 16, provs: 2, risk: 0.3, arms: 60, wobble: 4 },
  scandal:     { name: 'Fake a scandal',    cost: { gold: 100, influence: 25 }, drop: 5,  provs: 99, risk: 0.25, wobble: 8 },
  coup:        { name: 'Back a coup',       cost: { gold: 900, influence: 40 }, drop: 4,  provs: 1, risk: 0.4, coup: true },
};

export const LEADER_NAMES = ['Aurel Danek', 'Mbali Serote', 'Tariq Benhalim', 'Sunniva Roed', 'Ilario Fonte', 'Ayumi Sorata', 'Kwame Aduo', 'Marta Velling', 'Ruslan Daro', 'Priya Natesan',
  'Oren Vask', 'Celeste Armah', 'Bashir Loun', 'Hedda Krall', 'Tomas Irun', 'Noor Zaman', 'Pavel Ostry', 'Luana Teixe', 'Idris Kanou', 'Freya Moln'];
export const NEW_NAMES = ['Republic of {p}', '{p} Free State', 'United {p}', '{p} Commonwealth', 'Free {p}', '{p} Federation'];
export const CIVIL_NAMES = ['{n} National Council', 'Free {n}', '{n} Provisional Government', 'Second Republic of {n}'];
export const REGIME_NAMES = ['New {n}', 'Republic of {n}', 'People\'s Republic of {n}', 'Second Republic of {n}', '{n} National Union'];

// fallback hazard lists where the map has none
export const VOLCANIC = ['IDN', 'JPN', 'PHL', 'ITA', 'ISL', 'MEX', 'ECU', 'GTM', 'NZL', 'CHL', 'PNG', 'VUT', 'TON', 'ETH', 'COD', 'NIC', 'CRI', 'SLV', 'COL', 'PER'];
export const SMOGGY = ['PAK', 'IND', 'CHN', 'BGD', 'IRN', 'EGY', 'MNG', 'POL', 'IDN', 'NPL', 'THA', 'MEX'];

/* EVENTS. grief is a slow-fading grievance in that province. at: p province, n nation, w world, r neighbouring pair, d dispute.
   fx: mood (that province) | nmood (whole nation) | gold food steel oil manpower influence (below 1 and above -1 = share of stockpile)
       dmg, smog, units (share lost), bld (building levels lost), output (multiplier while it lasts), price {res: mult},
       rel (between the pair), rep, heat (dispute), climate. choices: [id, label, text, fx, cost] */
const E = (key, at, sev, w, title, text, fx, more = {}) => ({ key, at, sev, w, title, text, fx, hours: sev * 6, ...more });
const DIS = { dis: true };
const c = (id, label, text, fx = {}, cost) => ({ id, label, text, fx, ...(cost && { cost }) });

export const EVENTS = [
  // earth and weather
  E('quake_small', 'p', 1, 6, 'Tremors in {p}', 'A moderate earthquake cracks walls across {p}. Schools close for checks.', { mood: -3, dmg: 4 }, { hz: 'quake' }),
  E('quake', 'p', 2, 3, 'Earthquake in {p}', 'A strong earthquake has struck {p}. Many are trapped and rescue teams are working through the night.', { mood: -8, dmg: 18, output: 0.8 }, { hz: 'quake', ...DIS }),
  E('quake_great', 'p', 3, 1, 'Great earthquake in {p}', 'A great earthquake has devastated {p}. The dead are still being counted.', { mood: -12, dmg: 35, output: 0.6, bld: 2 }, { hz: 'quake', ...DIS }),
  E('flood', 'p', 2, 4, 'Floods in {p}', 'Rivers in {p} have burst their banks. Villages are cut off and crops are under water.', { mood: -7, food: -0.15, dmg: 10, output: 0.85 }, { hz: 'flood', season: ['summer', 'autumn'], clim: true, ...DIS }),
  E('flood_great', 'p', 3, 1, 'Historic flood in {p}', 'The worst flood in living memory has covered much of {p}. Hundreds of thousands have left their homes.', { mood: -10, food: -0.3, dmg: 25, output: 0.65 }, { hz: 'flood', clim: true, ...DIS }),
  E('flash_flood', 'p', 1, 4, 'Flash floods in {p}', 'Sudden rain washes out roads in {p}.', { mood: -3, dmg: 5 }, { hz: 'flood', clim: true }),
  E('cyclone', 'p', 2, 4, 'Cyclone hits {p}', 'A violent storm has come ashore in {p}. Power is out and the harbours are wrecked.', { mood: -6, dmg: 15, output: 0.8 }, { hz: 'cyclone', season: ['summer', 'autumn'], clim: true, ...DIS }),
  E('cyclone_great', 'p', 3, 1, 'Monster storm over {p}', 'The strongest storm on record has torn through {p}. Whole districts are gone.', { mood: -10, dmg: 32, output: 0.6, bld: 2 }, { hz: 'cyclone', season: ['summer', 'autumn'], clim: true, ...DIS }),
  E('drought', 'p', 2, 3, 'Drought in {p}', 'The rains have failed in {p}. Wells are low and herds are being sold.', { mood: -7, food: -0.2, output: 0.85 }, { hz: 'drought', clim: true, hours: 36, ...DIS }),
  E('wildfire', 'p', 2, 3, 'Wildfires in {p}', 'Fires are moving through the dry country of {p}. The sky has turned orange.', { mood: -5, dmg: 9, smog: 20, climate: 0.5 }, { hz: 'fire', season: ['summer'], clim: true, ...DIS }),
  E('heatwave', 'p', 1, 5, 'Heatwave in {p}', '{p} is baking. Hospitals are busy and the power grid is complaining.', { mood: -5, output: 0.92 }, { hz: 'heat', season: ['spring', 'summer'], clim: true }),
  E('cold_snap', 'p', 1, 4, 'Cold snap in {p}', 'Pipes freeze across {p}. Fuel is being burned at speed.', { mood: -4, oil: -0.08 }, { hz: 'cold', season: ['winter'] }),
  E('blizzard', 'p', 2, 2, 'Blizzard buries {p}', 'Snow has closed every road in {p}. The army is delivering bread.', { mood: -5, output: 0.75, oil: -0.1 }, { hz: 'cold', season: ['winter'], ...DIS }),
  E('volcano_smoke', 'p', 1, 2, 'A volcano clears its throat', 'Ash drifts over {p}. Flights are cancelled and every car needs washing.', { mood: -2, smog: 10 }, { hz: 'volcano' }),
  E('eruption', 'p', 3, 1, 'Eruption in {p}', 'A volcano has erupted in {p}. Towns are being cleared and ash is falling for miles.', { mood: -8, dmg: 25, smog: 35, food: -0.15, climate: -1 }, { hz: 'volcano', ...DIS }),
  E('tsunami', 'p', 3, 0.6, 'Tsunami strikes {p}', 'A wave has swept the coast of {p}. The loss of life is heavy.', { mood: -12, dmg: 35, output: 0.6 }, { hz: 'tsunami', ...DIS }),
  E('locusts', 'p', 2, 2, 'Locust swarms in {p}', 'Locusts have arrived in {p} and they are not leaving hungry.', { mood: -5, food: -0.25 }, { hz: 'locust', ...DIS }),
  E('landslide', 'p', 1, 3, 'Landslide in {p}', 'A hillside has come down on a road in {p}. Crews are digging.', { mood: -3, dmg: 5 }, { hz: 'quake' }),
  E('dust_storm', 'p', 1, 3, 'Dust storm over {p}', 'A wall of dust rolls across {p}. Everything indoors is now also outdoors.', { mood: -2, smog: 15 }, { hz: 'drought' }),
  E('smog_winter', 'p', 2, 4, 'Smog chokes {p}', 'A grey blanket sits on {p}. Schools are shut and masks are sold out.', { mood: -9, smog: 30, output: 0.9 }, { hz: 'smog', season: ['autumn', 'winter'], choices: [
    c('close', 'Close the factories for a day', 'Lost output now, clearer air after.', { mood: 8, smog: -25, output: 0.85 }),
    c('filters', 'Buy filters and clean fuel', 'Expensive, popular and it works.', { mood: 6, smog: -18 }, { gold: 250 }),
    c('wait', 'Wait for wind', 'Wind is free. It is also late.', { mood: -4 })] }),
  E('river_foam', 'p', 1, 2, 'The river in {p} is foaming', 'Nobody ordered a bubble bath. The water board would like a word with several factories.', { mood: -5, smog: 8 }, { hz: 'smog' }),
  E('coral', 'p', 1, 2, 'The reefs off {p} turn white', 'Warm water is bleaching the reefs. Fishing boats come back light.', { mood: -3, food: -0.06, climate: 0.3 }, { hz: 'cyclone', clim: true }),
  E('glacier', 'p', 2, 1, 'A glacier lake bursts in {p}', 'Meltwater has broken through high above {p}. Bridges and farms downstream are gone.', { mood: -7, dmg: 16 }, { hz: 'quake', season: ['summer'], clim: true, ...DIS }),
  E('good_rains', 'p', 1, 4, 'Kind rains in {p}', 'The rain in {p} arrived on time, in the right amount. Farmers are suspicious.', { mood: 5, food: 220 }, { hz: 'flood' }),
  // health, industry, accidents
  E('epidemic', 'n', 2, 2, 'Outbreak in {n}', 'A fast fever is spreading through {n}. Hospitals are asking for help.', { nmood: -6, manpower: -0.2 }, { hours: 36, choices: [
    c('lockdown', 'Close what must be closed', 'Slower economy, fewer sick.', { nmood: -2, output: 0.88 }),
    c('vaccines', 'Buy medicine for everyone', 'Costs a lot. Ends it sooner.', { nmood: 6 }, { gold: 500 }),
    c('carry_on', 'Carry on as usual', 'The fever will carry on too.', { nmood: -5, manpower: -0.15 })] }),
  E('flu', 'n', 1, 3, 'A dreary flu in {n}', 'Half the offices in {n} are coughing. The other half are working from home, allegedly.', { nmood: -2, manpower: -0.06 }, { season: ['winter', 'autumn'] }),
  E('factory_fire', 'p', 2, 3, 'Factory fire in {p}', 'A plant in {p} has burned. Workers were hurt and questions are being asked about the locks on the doors.', { mood: -6, bld: 1, smog: 10 }, { choices: [
    c('inquiry', 'Open an honest inquiry', 'Costs money, restores trust.', { mood: 8 }, { gold: 150 }),
    c('rebuild', 'Rebuild quickly', 'Work resumes. Questions stay.', { mood: -2 }, { steel: 100 }),
    c('hush', 'Call it an isolated incident', 'Free today.', { mood: -6 })] }),
  E('mine_collapse', 'p', 2, 2, 'Mine collapse in {p}', 'Miners are trapped under {p}. The whole country is waiting at the shaft.', { mood: -5, steel: -0.08 }),
  E('oil_spill', 'p', 2, 2, 'Oil spill off {p}', 'A tanker has split open off {p}. The beaches are black.', { mood: -6, oil: -0.12, smog: 8, climate: 0.4, price: { oil: 1.05 } }, { coast: true, choices: [
    c('clean', 'Pay for the clean up', 'Fishermen remember who helped.', { mood: 8 }, { gold: 250 }),
    c('owner', 'Sue the shipping company', 'Justice, in about nine years.', { mood: -2, gold: 80 })] }),
  E('blackout', 'p', 1, 4, 'Blackout in {p}', 'The lights are out across {p}. Candle sellers are having the year of their lives.', { mood: -5, output: 0.85 }),
  E('grid_fail', 'n', 2, 1, 'The national grid trips in {n}', 'One fault, then another, and {n} is dark from end to end.', { nmood: -4, output: 0.8 }),
  E('dam_crack', 'p', 2, 1, 'Cracks in a dam above {p}', 'Engineers have found a crack. They are using their calm voices, which is worrying.', { mood: -4 }, { choices: [
    c('repair', 'Repair it now', 'Dull, costly, correct.', { mood: 6 }, { gold: 200, steel: 120 }),
    c('patch', 'Patch and pray', 'Cheaper. The valley would prefer the first option.', { mood: -5, dmg: 6 })] }),
  E('derail', 'p', 1, 3, 'Rail crash in {p}', 'A freight train has left the rails in {p}. The line is closed.', { mood: -3, steel: -0.04 }),
  E('bridge', 'p', 1, 2, 'A new bridge in {p} falls down', 'It opened last month with a ribbon. The ribbon survived.', { mood: -6, gold: -0.05 }),
  E('space_junk', 'p', 1, 2, 'Something falls from orbit on {p}', 'A lump of old rocket lands in a field. The farmer is charging admission.', { mood: 2, influence: 5 }),
  E('meteor', 'p', 1, 1, 'Fireball over {p}', 'A meteor lights up {p}. Windows break, and several people revise their plans for the week.', { mood: -1, dmg: 3 }),
  // money
  E('bank_run', 'n', 2, 2, 'Queues at the banks of {n}', 'A rumour about one bank has become a queue at all of them.', { gold: -0.15, nmood: -5 }, { choices: [
    c('guarantee', 'Guarantee every deposit', 'The queues go home.', { nmood: 6 }, { gold: 400 }),
    c('limit', 'Limit withdrawals', 'Orderly and hated.', { nmood: -6, gold: 150 })] }),
  E('market_crash', 'w', 3, 1, 'Markets crash', 'Shares everywhere fall through the floor. Experts who saw it coming are only now mentioning it.', { gold: -0.15, nmood: -3, price: { steel: 0.8, oil: 0.75 } }),
  E('crypto_crash', 'n', 1, 3, 'A coin collapses in {n}', 'The future of money has gone to zero again. Several uncles are not speaking.', { gold: -0.06, nmood: -2 }),
  E('currency_slide', 'n', 2, 2, 'The currency of {n} slides', 'Prices change between the shelf and the till.', { gold: -0.12, nmood: -6 }),
  E('oil_shock', 'w', 3, 1, 'Oil supply shock', 'Producers quarrel and the taps tighten. Every government discovers an interest in bicycles.', { price: { oil: 1.5 }, nmood: -3 }),
  E('oil_glut', 'w', 1, 2, 'Too much oil', 'Tankers wait offshore with nowhere to go.', { price: { oil: 0.8 } }),
  E('grain_shock', 'w', 2, 2, 'Grain prices jump', 'A poor harvest in the great wheat belts puts up the price of bread everywhere.', { price: { food: 1.35 }, nmood: -2 }, { clim: true }),
  E('steel_boom', 'w', 1, 2, 'A building boom abroad', 'Cranes everywhere. Steel costs more.', { price: { steel: 1.2 } }),
  E('oil_find', 'p', 2, 1, 'Oil found in {p}', 'A test well in {p} has struck oil. Many new friends are expected.', { oil: 500, mood: 4 }),
  E('mineral_find', 'p', 2, 1, 'Minerals found in {p}', 'Geologists in {p} have found something rich and are trying not to grin.', { steel: 600, mood: 4 }),
  E('gas_find', 'p', 1, 1, 'Gas off {p}', 'A modest gas field is confirmed off {p}.', { oil: 250 }, { coast: true }),
  E('harvest', 'p', 1, 4, 'Bumper harvest in {p}', 'Silos in {p} are full and the price of onions has become reasonable.', { food: 350, mood: 6 }),
  E('tourism', 'p', 1, 3, '{p} is suddenly fashionable', 'A film was shot there. Now every visitor wants a photo on the same rock.', { gold: 300, mood: 3 }),
  E('startup', 'n', 1, 2, 'A tech boom in {n}', 'Investors pour money into {n} for an app that nobody can quite explain.', { gold: 350, influence: 10 }),
  E('remittance', 'n', 1, 2, 'Money flows home to {n}', 'Workers abroad send record sums to their families.', { gold: 280, nmood: 2 }),
  E('strike_dock', 'p', 1, 3, 'Dockers walk out in {p}', 'Ships wait, containers stack, and a man with a megaphone is having a very good week.', { gold: -0.06, mood: -3 }, { coast: true, choices: [
    c('pay', 'Meet their demands', 'Ships move by lunch.', { mood: 7 }, { gold: 150 }),
    c('sit', 'Sit it out', 'Patience has a daily cost.', { gold: -0.06, mood: -3 })] }),
  // politics and society
  E('scandal', 'n', 1, 4, 'A scandal in {n}', 'A minister of {n} cannot explain the villa, the boat or the second villa.', { nmood: -4, influence: -0.1 }, { choices: [
    c('sack', 'Sack the minister', 'Popular. Costs you a loyal man.', { nmood: 4, influence: -15 }),
    c('defend', 'Stand by the minister', 'Loyal. Expensive.', { nmood: -5 }),
    c('distract', 'Announce a festival', 'Old trick, still works a bit.', { nmood: 3 }, { gold: 200 })] }),
  E('assassin', 'n', 2, 1, 'A killing shakes {n}', 'Deputy premier Aren Voss of {n} has been shot dead. The country is in mourning.', { nmood: -8, influence: -0.2 }, { once: true }),
  E('election_row', 'n', 2, 2, 'Disputed vote in {n}', 'Both sides in {n} have declared victory. The counting continues, loudly.', { nmood: -7 }, { gov: ['democracy', 'hybrid'], choices: [
    c('recount', 'Order a full recount', 'Slow and fair.', { nmood: 5, influence: -10 }, { gold: 150 }),
    c('declare', 'Declare it settled', 'Fast. Half the country disagrees.', { nmood: -5, influence: 10 })] }),
  E('leak', 'n', 1, 3, 'Cables leak from {n}', 'Private messages from the foreign service of {n} are now extremely public. One calls an ally "tiring".', { influence: -0.15, rel: -8 }, { pairWith: true }),
  E('insult', 'r', 1, 4, 'A remark goes round the world', 'An envoy from {n} called the cooking of {o} "an acquired taste". {o} has recalled its ambassador, briefly.', { rel: -10 }, { choices: [
    c('apologise', 'Apologise', 'A small dinner heals it.', { rel: 14 }, { influence: 10 }),
    c('double', 'Double down', 'The crowd at home loves it.', { rel: -10, nmood: 3 }),
    c('silent', 'Say nothing', 'It fades.')] }),
  E('derby', 'r', 1, 3, '{n} and {o} meet in the final', 'Two rivals, one ball. The streets are empty and the diplomats are nervous.', { nmood: 4, rel: -4 }),
  E('handshake', 'r', 1, 3, 'A warm meeting', 'The leaders of {n} and {o} met by accident in a corridor and got on. Staff are alarmed.', { rel: 12 }),
  E('border_fire', 'r', 2, 3, 'Shots on the border', 'Patrols from {n} and {o} have exchanged fire. Soldiers are dead on both sides.', { rel: -14, units: 0.04 }, { badRel: true, choices: [
    c('calm', 'Call their leader', 'It takes pride to do it.', { rel: 12 }, { influence: 20 }),
    c('protest', 'Lodge a formal protest', 'Paper, stamped.', { rel: -2 }),
    c('reinforce', 'Send more troops to the line', 'Home cheers. They notice.', { rel: -10, nmood: 4 }, { gold: 120 })] }),
  E('border_war', 'r', 3, 0.5, 'War out of nowhere', 'A frontier quarrel between {n} and {o} has turned into open war.', { rel: -30, war: true }, { badRel: true, aiOnly: true }),
  E('pirates', 'p', 1, 3, 'Pirates off {p}', 'Raiders are taking cargo off {p}. The insurers have noticed.', { gold: -0.07 }, { coast: true, choices: [
    c('escort', 'Escort the shipping', 'Costs fuel. Ends it.', { mood: 3 }, { oil: 60 }),
    c('pay', 'Pay them to go', 'They will remember your address.', {}, { gold: 150 }),
    c('endure', 'Let the insurers worry', 'They will, loudly.', { gold: -0.04 })] }),
  E('canal_block', 'w', 2, 1, 'A canal is blocked', 'One very long ship has wedged itself sideways. World trade waits for one very small digger.', { gold: -0.05, price: { oil: 1.15, food: 1.08 } }),
  E('cyber', 'n', 2, 2, 'Cyber attack on {n}', 'Hospitals and banks in {n} are locked out of their own computers. Nobody has claimed it.', { gold: -0.08, output: 0.88 }, { choices: [
    c('rebuild', 'Rebuild the systems', 'Costly. Safer after.', { nmood: 3 }, { gold: 300 }),
    c('pay', 'Pay the ransom', 'Quick. The word gets around.', { rep: -3 }, { gold: 180 }),
    c('cope', 'Use pen and paper', 'Slow.', { nmood: -4 })] }),
  E('refugees', 'p', 2, 2, 'Families arrive in {p}', 'Thousands fleeing trouble elsewhere have reached {p}. They need shelter tonight.', { mood: -3, food: -0.08 }, { choices: [
    c('welcome', 'Take them in properly', 'Food and roofs. The world sees it.', { rep: 6, manpower: 40, mood: 2 }, { gold: 200, food: 150 }),
    c('camps', 'Set up camps', 'The minimum.', { mood: -2 }, { food: 80 }),
    c('close', 'Close the border', 'They will not forget, and neither will others.', { rep: -8 })] }),
  E('protest_song', 'p', 1, 3, 'A song catches on in {p}', 'Everyone in {p} is singing it. The third verse is about you.', { mood: -5 }),
  E('festival', 'p', 1, 4, 'A great festival in {p}', 'Three days of food, music and nobody mentioning politics.', { mood: 7 }),
  E('hero', 'n', 1, 3, '{n} brings home gold', 'An athlete from {n} wins the race of the year. Grown officials cry on camera.', { nmood: 6, influence: 8 }),
  E('peace_prize', 'n', 1, 1, 'A peace prize for {n}', 'A committee in a cold city has noticed {n}. Please act surprised.', { influence: 40, rep: 6, nmood: 3 }),
  E('relic', 'p', 1, 2, 'A buried city in {p}', 'Diggers laying a pipe in {p} find something two thousand years old. The pipe can wait.', { influence: 15, mood: 4, gold: 100 }),
  E('animal', 'p', 1, 2, 'A goat becomes mayor', 'A village in {p} elects a goat in protest. Early reports say services have not got worse.', { mood: 3, influence: -5 }),
  E('influencer', 'n', 1, 2, 'A dance breaks out in {n}', 'The whole world is copying it, including your ambassadors, unfortunately.', { influence: 20 }),
  E('brain_drain', 'n', 1, 2, 'The clever are leaving {n}', 'Engineers queue for visas. The airport has never been so well educated.', { nmood: -3, manpower: -0.08, gold: -0.04 }),
  E('baby_boom', 'n', 1, 2, 'A baby boom in {n}', 'Maternity wards are full. Planners quietly reopen a few schools.', { manpower: 80, nmood: 3 }),
  E('corruption', 'p', 1, 3, 'Missing funds in {p}', 'The road money for {p} has become somebody\'s swimming pool.', { mood: -8 }, { choices: [
    c('jail', 'Prosecute them', 'Slow, clean, popular.', { mood: 12 }, { influence: 15 }),
    c('replace', 'Quietly replace the officials', 'Fixes little.', { mood: 3 }, { gold: 100 }),
    c('shrug', 'Say you will look into it', 'Nobody believes this.', { mood: -3 })] }),
  E('mutiny', 'n', 2, 1, 'Unpaid soldiers in {n}', 'A garrison in {n} has locked its officers in the mess and would like its wages.', { units: 0.05, nmood: -4 }, { broke: true }),
  // slow-burning grievances: they build, they warn, and they can be answered
  E('bread', 'p', 2, 3, 'Bread queues in {p}', 'The price of bread in {p} has doubled. The queues are long and the talk is political.', { grief: -14 }, { choices: [
    c('subsidy', 'Subsidise bread', 'The queues shorten.', { grief: 12 }, { gold: 200 }),
    c('grain', 'Open the grain stores', 'Cheaper, if you have it.', { grief: 10 }, { food: 250 }),
    c('speech', 'Explain the global situation', 'Bread is not improved by context.', { grief: -3 })] }),
  E('fuel', 'p', 2, 3, 'Fuel protests in {p}', 'Drivers in {p} have blocked the main roads over the price of fuel.', { grief: -12, output: 0.9 }, { choices: [
    c('cut', 'Cut the fuel tax', 'Popular by nightfall.', { grief: 11 }, { gold: 220 }),
    c('talk', 'Send ministers to talk', 'Slow, and they keep the sandwiches.', { grief: 5 }, { influence: 15 }),
    c('clear', 'Clear the roads', 'Quick. Remembered.', { grief: -6 })] }),
  E('police_death', 'p', 2, 2, 'A death in custody in {p}', 'A young man has died in police custody in {p}. His family wants answers, and so does the street.', { grief: -16 }, { choices: [
    c('inquiry', 'Open a public inquiry', 'Slow justice is still justice.', { grief: 12 }, { influence: 20 }),
    c('silent', 'Say nothing', 'The silence is heard.', { grief: -6 })] }),
  E('layoffs', 'p', 2, 2, 'The big employer leaves {p}', 'The largest works in {p} is closing. Thousands get the news by text.', { grief: -13, gold: -0.04 }, { choices: [
    c('save', 'Buy time for the works', 'Costly, and it keeps people in work.', { grief: 12 }, { gold: 300 }),
    c('retrain', 'Fund retraining', 'Helps, slowly.', { grief: 6 }, { gold: 120 }),
    c('market', 'Leave it to the market', 'The market has already left.', { grief: -4 })] }),
  E('school_row', 'p', 1, 2, 'A school row in {p}', 'A new rule from the capital about schooling has gone down badly in {p}.', { grief: -10 }, { choices: [
    c('drop', 'Withdraw the rule', 'A retreat, gracefully.', { grief: 9, influence: -10 }),
    c('hold', 'Hold firm', 'The capital likes it.', { grief: -5, influence: 8 })] }),
  E('taps_dry', 'p', 2, 2, 'The taps run dry in {p}', 'Water is rationed in {p} and tempers are not.', { grief: -12, food: -0.08 }, { hz: 'drought', clim: true, choices: [
    c('tankers', 'Send water by tanker', 'Expensive water, grateful people.', { grief: 10 }, { gold: 150, oil: 40 }),
    c('ration', 'Ration fairly and say so', 'Honest, unpopular.', { grief: -2 })] }),
  // disputes (worker G's S.disputes)
  E('shelling', 'd', 2, 3, 'Shelling over {d}', 'Guns have fired across the line at {d}. Civilians are sheltering on both sides.', { heat: 0.5, rel: -12, units: 0.02 }, { dtype: ['territory'] }),
  E('flags', 'd', 1, 3, 'Flags over {d}', 'Survey teams from two countries planted flags on the same rock at {d}.', { heat: 0.2, rel: -5 }),
  E('march', 'd', 1, 2, 'Crowds march over {d}', 'Large crowds demand that their government stand firm on {d}.', { heat: 0.2, nmood: -2 }),
  E('water_cut', 'd', 2, 2, 'The water slows at {d}', 'Gates have closed upstream. Fields downstream are waiting.', { heat: 0.6, rel: -12, food: -0.12 }, { dtype: ['water'] }),
  E('boat', 'd', 2, 3, 'Boat seized near {d}', 'A fishing crew has been taken near {d}. Both capitals say the water is theirs.', { heat: 0.3, rel: -9 }, { dtype: ['sea', 'territory'] }),
  E('surprise_hand', 'd', 1, 2, 'A surprise handshake over {d}', 'Envoys met quietly and came out smiling. {d} is calmer for now.', { heat: -0.6, rel: 14 }),
  E('swap', 'd', 1, 2, 'Prisoners come home', 'A swap linked to {d} brings captives back to their families.', { heat: -0.3, rel: 8, nmood: 2 }),
];
