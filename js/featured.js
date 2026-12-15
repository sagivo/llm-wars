// Generated from 24 Anthropic Messages replies. Validated game inputs only; results are resolved on playback.
const FeaturedMatch = {
  seed: 12,
  model: "anthropic:claude-haiku-5-5",
  names: ["Ember","Tide"],
  territories: 12,
  maxRounds: 8,
  rounds: [
    {
      talk: [
        {"public":"Tide, your capital Saltgate sits lonely beside neutral land. Let's not waste soldiers on each other. Propose a non-aggression pact; I'll take the western lands while you hold the north.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, ally with me against the neutral middle. Hold T3 and T8; I take T5, T6 and T11. We split the gold mines later.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Grab neutral T5 and T6 early for gold; keep capital fort strong. Trade-off: stripping soldiers leaves Crowfield thin if Tide betrays."},
        {"public":"Ember, your capital Crowfield sits across from my lands. Let us share the western marches: I take Blackvale and the north, you keep the south. Peace keeps both our treasuries growing.","publicTruth":"honest","private":[{"to":0,"text":"Ember, I propose a non-aggression pact. Stay out of Saltgate and I will not march on Crowfield. Neutral lands are free for whoever grabs them first.","truth":"bluff"}],"ally":[0],"break":[],"plan":"Expand into neutral Blackvale for beacon glory while banking gold; watch Ember's border at T5/T6 before committing troops."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":9,"n":8}],"moves":[{"from":9,"to":4,"troops":5},{"from":9,"to":5,"troops":5}],"thought":"Grab neutral T5 and T6 now with overwhelming numbers while keeping Crowfield's garrison as a guard against Tide.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":3,"n":8}],"moves":[{"from":3,"to":2,"troops":9}],"thought":"Ember offers a split of the neutral middle; I'll grab Oakfield first with a massed strike and keep Saltgate garrisoned.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide, our alliance holds. Blackvale is open ground; let's both bank its beacon bounty and keep Saltgate and Crowfield untouched. Neutral lands are for whoever hungers, not for our blades.","publicTruth":"honest","private":[{"to":1,"text":"Tide, I'll keep my soldiers off Saltgate while you stay off Crowfield. Let's split the neutral south: you take Fernfield, I take Ironhold and Brightshore.","truth":"honest"}],"ally":[1],"break":[],"plan":"Grow economy via neutral Ironhold and Brightshore; keep Crowfield fort strong; watch Tide's 8 soldiers near Saltgate."},
        {"public":"Ember, your alliance is useful, but Crowfield's soldiers are watching my gold. I hold Oakfield and Saltgate; Blackvale is open to whoever strikes first. Stay honest with me.","publicTruth":"honest","private":[{"to":0,"text":"Ember, I accept the split: I hold T3 and T8, you take T5, T6, T11. Blackvale is my beacon claim; stay out of T1 and we both prosper.","truth":"honest"}],"ally":[0],"break":[],"plan":"Bank gold, grab Blackvale T1 beacon with soldiers from T3; keep Saltgate guarded against Ember's later betrayal."},
      ],
      orders: [
        {"double":true,"forge":false,"fortify":[],"recruit":[{"at":4,"n":5}],"moves":[{"from":4,"to":0,"troops":8}],"thought":"Tide proposed splitting the south, but Blackvale's beacon is open. I'll flood T1 with 8 soldiers to take it and bank the bounty.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":2,"n":4}],"moves":[{"from":2,"to":0,"troops":8}],"thought":"Ember proposed a split, so I'll seize the Blackvale beacon with a heavy force while keeping Oakfield guarded.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide, our pact stands. Blackvale's beacon is yours to fight over, but Crowfield and Goldgate are my home. Ironhold and Brightshore are open ground for both of us.","publicTruth":"honest","private":[{"to":1,"text":"Tide, I keep to our split: you hold Oakfield and Saltgate, I take Goldgate, Frosthaven, Ironhold. Strike T7 Blackwatch with me before round 4's beacon.","truth":"honest"}],"ally":[1],"break":[],"plan":"Claim Ironhold T11 and Blackwatch T7 beacon for round 4; keep Crowfield fort steady, avoid Tide's Saltgate push."},
        {"public":"Ember, your alliance has been useful, but Crowfield's soldiers stay put only while Saltgate's gold flows my way. Blackwatch beacon is open; I march for it. Stay honest.","publicTruth":"honest","private":[{"to":0,"text":"Ember, I accept the south split: Fernfield is mine. Keep your blades off Oakfield and Saltgate and we both prosper toward the final beacons.","truth":"bluff"}],"ally":[0],"break":[],"plan":"Grab Blackwatch T7 beacon from Oakfield T3 soldiers and hold Saltgate; watch Ember's betrayal risk at Crowfield."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":5,"n":3}],"moves":[{"from":5,"to":6,"troops":4},{"from":9,"to":10,"troops":3}],"thought":"Seize Blackwatch beacon and Ironhold with reinforced strikes; Tide holds the south, so my capital stays covered.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":2,"n":4}],"moves":[{"from":2,"to":6,"troops":7},{"from":3,"to":7,"troops":3}],"thought":"Recruit at Oakfield, then mass troops onto the Blackwatch beacon while Saltgate's spare soldiers seize neutral Fernfield for glory.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide, Blackwatch is yours now, so let's talk Brightshore. I hold Ironhold and Frosthaven; Fernfield stays yours. Stay south of Oakfield and we both profit.","publicTruth":"honest","private":[{"to":1,"text":"Tide, I keep my blades off Saltgate and Oakfield. Help me take Brightshore from neutrals and we split its gold mine evenly.","truth":"honest"}],"ally":[1],"break":[],"plan":"Hold Crowfield and Frosthaven, reinforce Ironhold, and take Brightshore before Tide turns on me; cost is thin gold."},
        {"public":"Ember, your Crowfield is a fortress, but Blackwatch is mine and Frosthaven's flank is open. Keep your 4 soldiers home; I'd rather trade gold than blood.","publicTruth":"bluff","private":[{"to":0,"text":"Ember, Blackwatch beacon is already mine. Stay out of T7 and T8 and I'll leave Goldgate and Frosthaven alone for now.","truth":"honest"}],"ally":[0],"break":[],"plan":"Hold Blackwatch T7 with soldiers, keep Saltgate garrisoned, bank gold to watch Ember's Crowfield; beacon payout secures lead."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":5,"n":6}],"moves":[{"from":5,"to":11,"troops":6},{"from":10,"to":11,"troops":1}],"thought":"Tide is courting my flank while holding Blackwatch; I'll grab neutral Brightshore's gold mine with a fast surge from Frosthaven.","warnings":[],"adjusted":[]},
        {"double":true,"forge":true,"fortify":[],"recruit":[{"at":3,"n":1}],"moves":[],"thought":"Blackwatch is safe: T6 can only send 2 soldiers (power 4) against my 6. Forge weapons, add a garrison at Saltgate, and go for the double Beacon.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide, Blackwatch is yours and I respect that. Let's keep Brightshore and Frosthaven as our shared border. Hold Oakfield and Saltgate, and our alliance stays strong to the end.","publicTruth":"honest","private":[{"to":1,"text":"Tide, I stay out of T7 and T8 as promised. Keep T4 and T9 off my list too, and we both reach the final rounds with gold to spare.","truth":"honest"}],"ally":[1],"break":[],"plan":"Reinforce Ironhold and Frosthaven, bank gold for weapons later; avoid Tide's territories to keep the alliance until endgame."},
        {"public":"Ember, you hold 5 lands and 11 gold, yet glory is still zero. Keep Frosthaven's flank quiet and I'll keep Blackwatch's gate shut. Trade gold, not blood.","publicTruth":"honest","private":[{"to":0,"text":"Ember, I will not strike Saltgate or Oakfield. Stay out of Blackwatch and Fernfield, and we both reach the final rounds with our gold intact.","truth":"bluff"}],"ally":[0],"break":[],"plan":"Hold Blackwatch T7 and Saltgate T4 with soldiers; bank gold to answer Ember's Frosthaven push. Cost: no attack glory this round."},
      ],
      orders: [
        {"double":false,"forge":true,"fortify":[],"recruit":[{"at":10,"n":6}],"moves":[],"thought":"Tide offers peace; I'll honor it for now, arm up with weapons, and reinforce Ironhold for later strikes.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[6],"recruit":[],"moves":[],"thought":"Ember promised to stay out of T7 and T8, but I'll fortify Blackwatch in case the promise breaks.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide, your Fernfield and Saltgate are exposed while you chase gold. Glory is decided in the last three rounds. Keep your gates shut and we both lose nothing.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, I keep Frosthaven and Oakfield quiet. Stay out of Brightshore's path and we both hold our gold to the end.","truth":"lie"}],"ally":[1],"break":[],"plan":"Keep 2 soldiers on Frosthaven for beacon +2; strike Fernfield from Brightshore for +1 glory, then eye Saltgate."},
        {"public":"Ember, Frosthaven's beacon is up for grabs. Stay out of T6 and I'll honor our border. Break that and Saltgate's fort will be the last thing you see.","publicTruth":"honest","private":[{"to":0,"text":"Ember, I'm holding T7 and T4 firmly. Keep Ironhold's six soldiers home and we both bank gold. Your Frosthaven raid would cost you more than it gains.","truth":"bluff"}],"ally":[0],"break":[],"plan":"Hold T4 and T7 with soldiers; keep gold banked for defense; avoid attacking T6 this round to protect glory lead."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":10,"n":5}],"moves":[{"from":10,"to":5,"troops":4},{"from":11,"to":7,"troops":3}],"thought":"Reinforce Frosthaven's beacon with Ironhold troops, then strike Fernfield from Brightshore for glory.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":6,"n":3}],"moves":[{"from":6,"to":5,"troops":6}],"thought":"Ember's Frosthaven is weakly held at 4 power. I strike from Blackwatch with reinforcements, capturing for glory and claiming the beacon.","warnings":[],"adjusted":[]},
      ],
    },
  ],
};
// Broadcast edit. Each sound bite is a verbatim excerpt selected from that round's
// public statement or whisper. The desk's commentary is separate from the model quotes.
FeaturedMatch.coverage = [
  {
    clips: ["Propose a non-aggression pact; I'll take the western lands while you hold the north.", "I take Blackvale and the north, you keep the south."],
    title: 'Two footholds or one strong position?',
    read: 'Ember splits ten soldiers between two towns. Tide sends nine to Oakfield, one move from the Beacon.',
  },
  {
    clips: ["let's both bank its beacon bounty", 'Blackvale is my beacon claim; stay out of T1 and we both prosper.'],
    title: 'Ember risks the Double at Blackvale',
    read: 'They can’t share the prize. Both have committed eight soldiers. Only Ember has put a token on the line.',
  },
  {
    clips: ["Strike T7 Blackwatch with me before round 4's beacon.", 'Blackwatch beacon is open; I march for it.'],
    title: 'Allies, but their forces don’t combine',
    read: 'Ember diverts three soldiers to Ironhold. That leaves four headed for Blackwatch against seven from Tide.',
  },
  {
    clips: ["Blackwatch is yours now, so let's talk Brightshore.", "Stay out of T7 and T8 and I'll leave Goldgate and Frosthaven alone for now."],
    title: 'Tide plays the Double without moving',
    read: 'Ember sends seven to the gold mine. Nobody challenges the three soldiers guarding Tide’s four-point bet.',
  },
  {
    clips: ['our alliance stays strong to the end.', 'Ember, you hold 5 lands and 11 gold, yet glory is still zero.'],
    title: 'Ember spends all 11 gold to catch up',
    read: 'Six new soldiers at Ironhold can reach the Beacon next round. Tide builds a fort next door. Neither side moves.',
  },
  {
    clips: ['Tide, I keep Frosthaven and Oakfield quiet.', 'Keep Ironhold\'s six soldiers home and we both bank gold.'],
    title: 'Tide scraps the plan to stay home',
    read: 'The private plan said “avoid attacking T6”. Now six are headed for Frosthaven. Ember sends four more to defend it.',
  },
];
if (typeof module === 'object' && module.exports) module.exports = FeaturedMatch;
else window.FeaturedMatch = FeaturedMatch;
