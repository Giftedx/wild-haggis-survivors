/** What folk say. See docs/VOICE_CARD.md before adding to it. */
import type { ChiefKind, EnemyKind } from '../sim/data.ts';
import type { BossKind } from '../sim/terrain.ts';

/**
 * Tourists, guides, skiers and whoever is on the jet ski are up from somewhere else, so they speak English whichever
 * words you play in. It's funnier. Everybody else has a line in `scots.ts`.
 */
export const CHATTER: Partial<Record<EnemyKind | 'warden', readonly string[]>> = {
  tourist: [
    'Is this the Highlands?', 'Where’s the gift shop?', 'It’s smaller than the photo.', 'Does it do tricks?', 'Here, haggis haggis!', 'I was told there’d be a castle.',
    'Smile for the camera!', 'Is it always this damp?', 'My phone says it’s a hamster.', 'Do they bite?', 'It’s going round AGAIN.', 'I’ve left the iron on.', 'Is it included in the ticket?',
  ],
  hunter: ['I’ve got it. I’ve not got it.', 'My granda caught one. He said.', 'Hold still!', 'It’ll look grand over the fireplace.', 'Shh. It can hear us.', 'Is this net on backwards?'],
  guide: ['And on your left… RUN.', 'Follow the umbrella!', 'This isn’t on the itinerary.', 'Keep together, please!', 'We’re behind schedule.'],
  walker: ['Lovely day for it.', 'That’s three Munros before lunch.', 'Grand views. Terrible haggis.', 'I’ve a flask if anybody’s wanting.', 'This was meant to be a quiet one.', 'You’ll want layers.'],
  skier: ['Can’t stop! Can’t stop!', 'How do you brake?', 'Mind your backs!'],
  bather: ['It’s fine once you’re in.', 'It’s NOT fine once you’re in.', 'I can’t feel my legs.', 'Who’s watching the towels?', 'There’s sand in everything.', 'Was that a seal?', 'Is that thing allowed on the beach?'],
  jet: ['WOOOO!', 'It’s only hired!', 'Is this sand meant to be here?'],
  coo: ['Moo.', 'Moo?'],
  gull: ['MINE.', 'Chips?'],
  warden: ['Have you a permit for that?', 'There’s a form for this.', 'That’s a trip hazard AND a fire.', 'It’s for your own safety.'],
};
/** On the way past, upside down. Mostly visitors, so in English too. */
export const FLYING = ['Worth it!', 'My hat!', 'One star!', 'Did you get that?', 'I can see the bus!', 'Tell Moira!', 'Ooft.', 'Again! Again!'];

export const CHIEFS: Record<ChiefKind, { name: string; comes: string; goes: string }> = {
  coo: { name: 'Muckle Morag', comes: 'Muckle Morag’s out. Shift her and you get a card for nothing.', goes: 'That’s Morag away home. Have a card on her.' },
  snowman: { name: 'The Abominable Shug', comes: 'The Abominable Shug. Shift him and you get a card for nothing.', goes: 'Shug’s a puddle. Have a card on him.' },
  partan: { name: 'The Laird of the Rockpool', comes: 'The Laird of the Rockpool. Shift him and you get a card for nothing.', goes: 'Back under his rock. Have a card on him.' },
};
export const BOSS_SAYS: Record<BossKind, { comes: string; rages: string; soft: string }> = {
  bus: { comes: 'And here’s your photo stop, folks!', rages: 'Right. NOBODY’S getting their deposit back.', soft: 'Everybody out and push!' },
  cailleach: { comes: 'Who lit fires on my hill?', rages: 'Winter’s patient. I’m no’.', soft: 'Ye’ll be the death of me, wee one.' },
  worm: { comes: 'HRRRNK.', rages: 'HRRRRRRNK!', soft: 'hrnk?' },
};
/** What the bosses are called, what the clock says before they come, and the end of it. */
export const BOSS: Record<BossKind, { name: string; due: string; won: string; tip: string }> = {
  worm: { name: 'The Stoor Worm', due: 'Stoor Worm in', won: 'You beached the worm', tip: 'Next time, light all six cairns before the worm comes.' },
  bus: { name: 'McTavish See-It-All Tours', due: 'Bus due in', won: 'You saw off the bus', tip: 'Next time, light all six cairns before the bus comes.' },
  cailleach: { name: 'The Cailleach', due: 'Cailleach in', won: 'You thawed the winter', tip: 'Next time, light all six cairns before the Cailleach comes.' },
};
export const WON: Record<BossKind, readonly string[]> = {
  bus: ["The bus is on its side in a bog and the driver's asking for his mammy.", 'Fifty-two seats, one star. The moor is yours.'],
  worm: ['It’s away back out past the lighthouse, and it’s taken the smell with it.', 'You’ve left it lying on the sand like a dropped sock.'],
  cailleach: ['She says it was a draw. She says she’ll be back in November.', 'The auld yin’s away to her bed. Spring can come now.'],
};
export const STAYED = ['You’d won already. You just didn’t want to go home.', 'Nobody made you stay. We’re awful glad you did.'];
export const LOST = [
  'Flat on your back with your wee legs in the air. We have all had Fridays like it.',
  "They'll have you on a tea towel by Tuesday.",
  'Gran says you were very brave. Gran says that about everybody.',
  'You went down swinging. Well. Rolling.',
];
/** What to call whatever did the damage. */
export const BLAMED: Record<string, string> = {
  cairn: 'Your cairns', ram: 'Running straight at them', tumble: 'Falling on them', leap: 'Landing on them', gran: 'Gran', bus: 'The bus itself', worm: 'The worm itself', hail: 'Her own hail',
};
