// Situational decisions. Amounts are for a country of weight 5 and scale with size.
// The last choice is always free: it is what happens when nobody answers.
const c = (label, o = {}) => ({ label, ...o });
export const DECISIONS = [
  { id: 'dockers', title: 'The dockers walk out', text: 'The port unions want a raise. The ships are queueing and the fish is losing patience.', choices: [
    c('Pay them', { cost: { gold: 250 }, groups: { workers: 8, merchants: 3 } }),
    c('Send in troops', { groups: { workers: -12, military: 3 }, stab: -3, gain: { gold: 60 } }),
    c('Wait it out', { groups: { merchants: -8 }, mod: ['gold', -0.08, 6] })] },
  { id: 'grain', title: 'Grain in the silos', text: 'A bumper harvest. Farmers want to sell abroad, the towns want cheap bread.', choices: [
    c('Export it', { gain: { gold: 300 }, groups: { farmers: 8, workers: -6 } }),
    c('Store it', { gain: { food: 250 }, groups: { farmers: -3 } }),
    c('Sell cheap at home', { groups: { workers: 8, farmers: -6 }, stab: 2 })] },
  { id: 'bridge', prov: true, title: 'A bridge with opinions', text: 'The main bridge in {p} has started swaying. Engineers call it a feature. They cross by boat.', choices: [
    c('Rebuild it', { cost: { gold: 200, steel: 120 }, pstab: 8, groups: { industry: 4 } }),
    c('Paint it', { cost: { gold: 30 }, pstab: 2, groups: { industry: -3 } }),
    c('Close it', { pstab: -8, mod: ['gold', -0.03, 8] })] },
  { id: 'general', title: 'The general writes a book', text: 'A retired general has published a memoir. In it, everyone else is wrong. Including you.', choices: [
    c('Give him a medal', { cost: { influence: 20 }, groups: { military: 8 } }),
    c('Ban the book', { groups: { military: -8, workers: -4 }, rep: -3, stab: 2 }),
    c('Let him sell it', { groups: { military: -4 } })] },
  { id: 'oilmen', title: 'An offer for the oil', text: 'Investors offer cash now for a slice of your fields. Their smiles have a lot of teeth.', choices: [
    c('Take the money', { gain: { gold: 500 }, mod: ['oil', -0.15, 12], groups: { merchants: 5, industry: -5 } }),
    c('Drill more yourself', { cost: { gold: 200, steel: 100 }, mod: ['oil', 0.2, 12], groups: { industry: 5 } }),
    c('Show them the door', { groups: { industry: 3, merchants: -5 } })] },
  { id: 'miners', prov: true, title: 'Trouble below ground', text: 'Miners in {p} say the tunnels are unsafe. The owner says the miners are dramatic.', choices: [
    c('Shore up the tunnels', { cost: { gold: 150, steel: 80 }, pstab: 6, groups: { workers: 7 } }),
    c('Back the owner', { gain: { steel: 150 }, pstab: -10, groups: { workers: -10, industry: 6 } }),
    c('Order an inquiry', { groups: { workers: -3 }, pstab: -3 })] },
  { id: 'parade', title: 'Parade season', text: 'The army would like a parade. A big one. With jets, if it is not too much trouble.', choices: [
    c('Jets and all', { cost: { gold: 200, oil: 40 }, groups: { military: 12 }, stab: 3 }),
    c('Just marching', { cost: { gold: 60 }, groups: { military: 4 } }),
    c('Cancel it', { groups: { military: -8 } })] },
  { id: 'smugglers', prov: true, title: 'Night traffic', text: 'Smugglers in {p} run better roads than the state does.', choices: [
    c('Crack down', { cost: { gold: 120 }, pstab: 5, groups: { merchants: -5, military: 3 } }),
    c('Tax them quietly', { gain: { gold: 200 }, rep: -4, pstab: -4 }),
    c('See nothing', { pstab: -5 })] },
  { id: 'teachers', title: 'Chalk and patience', text: 'Teachers want pay that survives contact with a grocery bill.', choices: [
    c('Fund the schools', { cost: { gold: 300 }, groups: { workers: 7 }, mod: ['influence', 0.15, 24] }),
    c('A plaque for each school', { cost: { gold: 40 }, groups: { workers: -2 } }),
    c('Say there is no money', { groups: { workers: -9 }, stab: -2 })] },
  { id: 'factory', prov: true, title: 'A foreign factory', text: 'A company wants to open in {p}. It asks for no taxes and offers many promises.', choices: [
    c('Roll out the carpet', { cost: { gold: 100 }, mod: ['steel', 0.12, 24], groups: { industry: -4, workers: 5 }, pstab: 4 }),
    c('Make them pay tax', { gain: { gold: 150 }, groups: { merchants: -3 } }),
    c('No thank you', { groups: { industry: 5, workers: -3 } })] },
  { id: 'locust', prov: true, title: 'Pests in the fields', text: 'Something small and hungry is eating {p}.', choices: [
    c('Spray everything', { cost: { gold: 180, oil: 20 }, groups: { farmers: 7 } }),
    c('Pay the farmers for losses', { cost: { food: 200 }, pstab: 4, groups: { farmers: 3 } }),
    c('Hope for wind', { mod: ['food', -0.1, 12], pstab: -5, groups: { farmers: -8 } })] },
  { id: 'newspaper', title: 'Front page', text: 'A newspaper has the receipts from a minister. There are a lot of receipts.', choices: [
    c('Sack the minister', { cost: { influence: 25 }, rep: 4, groups: { military: -3, workers: 5 } }),
    c('Buy the newspaper', { cost: { gold: 300 }, rep: -3, stab: 2 }),
    c('Deny everything', { rep: -5, stab: -3 })] },
  { id: 'refugees', title: 'People at the border', text: 'Families are arriving with what they could carry.', choices: [
    c('Take them in', { cost: { food: 250, gold: 100 }, rep: 8, gain: { manpower: 60 }, groups: { workers: -4 } }),
    c('Send supplies, keep the gate shut', { cost: { food: 120 }, rep: 1 }),
    c('Turn them away', { rep: -8, groups: { workers: 2 } })] },
  { id: 'scientist', title: 'A promising madman', text: 'A scientist has a machine that either saves fuel or sets sheds on fire. So far, both.', choices: [
    c('Fund him', { cost: { gold: 250, steel: 60 }, mod: ['oil', 0.18, 36], groups: { industry: 6 } }),
    c('Buy him a fire extinguisher', { cost: { gold: 30 }, groups: { industry: 1 } }),
    c('Ignore him', { groups: { industry: -3 } })] },
  { id: 'veterans', title: 'Old soldiers', text: 'Veterans are camped outside the ministry. They brought chairs.', choices: [
    c('Raise pensions', { cost: { gold: 220 }, groups: { military: 9, workers: 3 } }),
    c('Offer them jobs as drill instructors', { cost: { gold: 90 }, units: { inf: 10 }, groups: { military: 3 } }),
    c('Wait for winter', { groups: { military: -10 }, stab: -2 })] },
  { id: 'currency', title: 'The coin wobbles', text: 'Traders have opinions about your currency. None of them are kind.', choices: [
    c('Defend it', { cost: { gold: 400 }, groups: { merchants: 9 } }),
    c('Let it fall', { groups: { merchants: -8, industry: 6, workers: -5 }, mod: ['steel', 0.08, 12] }),
    c('Blame foreigners', { rep: -4, stab: 1, groups: { merchants: -5 } })] },
  { id: 'dam', prov: true, title: 'Cracks in the dam', text: 'The dam above {p} is leaking. Downstream, people are sleeping with their shoes on.', choices: [
    c('Repair it now', { cost: { gold: 260, steel: 100 }, pstab: 7, groups: { farmers: 5 } }),
    c('Lower the water', { mod: ['food', -0.08, 24], groups: { farmers: -6 } }),
    c('Trust the concrete', { pstab: -12 })] },
  { id: 'festival', prov: true, title: 'Festival week', text: '{p} wants a holiday. A long one. They have already bought the drums.', choices: [
    c('Pay for the whole thing', { cost: { gold: 140, food: 100 }, pstab: 10, groups: { workers: 5 } }),
    c('Allow it, unpaid', { pstab: 4, mod: ['prod', -0.04, 6] }),
    c('Work as usual', { pstab: -6, groups: { workers: -5 } })] },
  { id: 'contract', title: 'Boots for the army', text: 'The cheapest bid for army boots comes from a minister\'s cousin. The boots are mostly cardboard.', choices: [
    c('Buy good boots', { cost: { gold: 200 }, groups: { military: 7 } }),
    c('Buy the cousin\'s boots', { gain: { gold: 80 }, groups: { military: -10, merchants: 3 }, rep: -2 }),
    c('Old boots will do', { groups: { military: -5 } })] },
  { id: 'rails', title: 'Iron roads', text: 'The railway men want new track. The old track is now largely theoretical.', choices: [
    c('Lay new track', { cost: { gold: 250, steel: 200 }, mod: ['prod', 0.08, 48], groups: { industry: 6 } }),
    c('Patch the worst bits', { cost: { steel: 60 }, groups: { industry: 1 } }),
    c('Buses exist', { groups: { industry: -6 }, mod: ['prod', -0.03, 12] })] },
  { id: 'land', title: 'Who owns the fields', text: 'Tenant farmers want the land they work. The landlords want them to keep wanting it.', choices: [
    c('Hand out the land', { cost: { influence: 40 }, groups: { farmers: 14, merchants: -8 }, stab: 2 }),
    c('Compensate both sides', { cost: { gold: 350 }, groups: { farmers: 7, merchants: 2 } }),
    c('Side with landlords', { groups: { farmers: -12, merchants: 6 }, gain: { gold: 120 } })] },
  { id: 'deserters', title: 'Absent without leave', text: 'Some soldiers went home for the harvest and forgot the return trip.', choices: [
    c('Amnesty if they come back', { units: { inf: 8 }, groups: { military: -4, farmers: 4 } }),
    c('Arrest them', { units: { inf: 3 }, groups: { farmers: -7, military: 5 }, stab: -2 }),
    c('Cross them off the list', { groups: { military: -2 } })] },
  { id: 'embassy', title: 'A dinner abroad', text: 'Your ambassador wants to host a dinner that will be remembered. The quote is memorable already.', choices: [
    c('Fund the feast', { cost: { gold: 180, food: 60 }, gain: { influence: 60 }, rep: 3 }),
    c('Soup and speeches', { cost: { gold: 40 }, gain: { influence: 15 } }),
    c('Stay home', { rep: -1 })] },
  { id: 'fuel', title: 'Queues at the pumps', text: 'Fuel is short in the towns. Tempers are not.', choices: [
    c('Release army fuel', { cost: { oil: 80 }, stab: 4, groups: { workers: 6, military: -4 } }),
    c('Import at any price', { cost: { gold: 300 }, groups: { workers: 4, merchants: 4 } }),
    c('Ration it', { stab: -3, groups: { workers: -6, merchants: -4 } })] },
  { id: 'governor', prov: true, title: 'A governor with plans', text: 'The governor of {p} has ordered a statue of himself. Life size, he says, only bigger.', choices: [
    c('Replace him', { cost: { influence: 30 }, pstab: 9, groups: { military: 2 } }),
    c('Let him have the statue', { cost: { gold: 90, steel: 40 }, pstab: -5 }),
    c('Look away', { pstab: -7, groups: { workers: -3 } })] },
  { id: 'arms', title: 'A crate with no labels', text: 'A dealer offers surplus guns. He does not offer a surname.', choices: [
    c('Buy the crate', { cost: { gold: 250 }, units: { inf: 25 }, rep: -3, groups: { military: 5 } }),
    c('Seize the crate', { units: { inf: 8 }, rep: 1, groups: { merchants: -6 } }),
    c('Send him away', {})] },
  { id: 'flu', title: 'Something going round', text: 'Half the ministry is coughing. The other half is in the first half\'s chairs.', choices: [
    c('Pay for clinics', { cost: { gold: 240 }, stab: 3, groups: { workers: 6 } }),
    c('Close the markets for a while', { mod: ['gold', -0.12, 12], groups: { merchants: -8 } }),
    c('Advise fresh air', { mod: ['manpower', -0.2, 24], stab: -2 })] },
  { id: 'students', title: 'Students in the square', text: 'They have banners, a list of demands and one very loud drum.', choices: [
    c('Meet their leaders', { cost: { influence: 30 }, stab: 3, groups: { workers: 6, military: -3 }, rep: 2 }),
    c('Clear the square', { stab: -4, rep: -5, groups: { military: 6, workers: -10 } }),
    c('Let them shout', { stab: -2 })] },
  { id: 'steelworks', title: 'Cold furnaces', text: 'The steelworks needs a new lining. Management suggests hoping.', choices: [
    c('Reline the furnaces', { cost: { gold: 280 }, mod: ['steel', 0.15, 36], groups: { industry: 8 } }),
    c('Run them hot', { gain: { steel: 250 }, mod: ['steel', -0.12, 24], groups: { workers: -4 } }),
    c('Carry on', { groups: { industry: -4 } })] },
];
