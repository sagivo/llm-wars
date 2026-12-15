// Four independent Claude Haiku 5.5 seats, 60 validated Anthropic replies.
// Only game inputs are recorded; the engine calculates all outcomes.
const FourCrowns = {
  seed: 7,
  model: "anthropic:claude-haiku-5-5",
  names: ["Ember","Tide","Ivy","Sol"],
  territories: 14,
  maxRounds: 8,
  rounds: [
    {
      talk: [
        {"public":"Tide and Sol, stay out of my lands. Brightden burns to anyone who crosses.","publicTruth":"bluff","private":[{"to":3,"text":"Sol, let's hit Tide's Glasshaven together later. Non-aggression on Thornwatch for now.","truth":"lie"},{"to":2,"text":"Ivy, I'll take Stoneford and Oakhaven while you hold Brightmoor. Deal?","truth":"honest"}],"ally":[],"break":[],"plan":"Grab neutral land and stack gold for weapons; target Duskmoor capital later, betray Sol when strong."},
        {"public":"Ember and Ivy: Brighthaven T11 is neutral and open. Let's share the spoils, not fight.","publicTruth":"bluff","private":[{"to":0,"text":"Ember, I'll stay off Brightden T8. Let's both expand east while Sol and Ivy waste soldiers.","truth":"bluff"},{"to":2,"text":"Ivy, offer a pact: I'll ally you vs Sol. Take Oakhaven T10 with me.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Grab neutral Stoneford T3 and Embermarch T4 cheaply; pact with Ivy for time, then betray near end for the vault."},
        {"public":"Ivy here: neutral land is free for all. Let's grab T11 Brighthaven together.","publicTruth":"bluff","private":[{"to":3,"text":"Sol, offer alliance: I stay out of Duskmoor if you leave Brightmoor alone.","truth":"honest"}],"ally":[3],"break":[],"plan":"Ally Sol for safety, grab neutral T11 Brighthaven and T10 Oakhaven, then reassess betrayal timing."},
        {"public":"Sol here: T11 Brighthaven is the Beacon. I'll contest it. Who wants a non-aggression pact?","publicTruth":"honest","private":[{"to":2,"text":"Ivy, let's split the south: you keep T12, I take T11 Brighthaven and T14 later.","truth":"bluff"}],"ally":[],"break":[],"plan":"Grab neutral T11 Brighthaven with soldiers from T5 for Beacon payout; keep capital T5 defended."},
      ],
      orders: [
        {"double":false,"forge":true,"fortify":[],"recruit":[{"at":7,"n":3}],"moves":[{"from":7,"to":5,"troops":4},{"from":7,"to":6,"troops":4}],"thought":"Neutral land is cheap; I'll buy weapons and hit T6 and T7 before rivals stack up.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":1,"n":6}],"moves":[{"from":1,"to":2,"troops":5},{"from":1,"to":3,"troops":5}],"thought":"Neutral T3 and T4 are weak at 2 soldiers each; I'll recruit and strike both while Ivy's pact is still pending.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":11,"n":6}],"moves":[{"from":11,"to":10,"troops":9}],"thought":"Sol and Tide both eye Brighthaven; I strike first with overwhelming force while keeping Brightmoor defended.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":4,"n":4}],"moves":[{"from":4,"to":10,"troops":6}],"thought":"Ivy's split deal is tempting, but I'll take Brighthaven now with a strong strike and keep Duskmoor garrisoned.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ivy and Sol: Brightden is my capital. Cross it and I strike Brightmoor next.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, let's split the east: I take Stormmoor and Briarvale, you hold Stoneford.","truth":"honest"}],"ally":[1],"break":[],"plan":"Hold T6 and T7 buffer, stack gold for weapons, then strike Duskmoor T5 while Sol is thin."},
        {"public":"Ivy and Sol: Brighthaven fell to Ivy. Let's end the bleeding; Ember is the threat.","publicTruth":"honest","private":[{"to":2,"text":"Ivy, ally with me: I hold Stoneford and Embermarch, you keep Brighthaven and Brightmoor. Ember is our real target.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Pact Ivy for time, reinforce T3 and T4 against Ember; vault gold later."},
        {"public":"Ivy here: Tide and I pact up. Brighthaven and Oakhaven stay ours to hold.","publicTruth":"honest","private":[{"to":1,"text":"Tide, accepted. Let's take Oakhaven T10 together and hold Brighthaven.","truth":"honest"},{"to":3,"text":"Sol, I'm keeping Brightmoor T12 and Brighthaven T11. Stay south, no clash.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Ally Tide, take Oakhaven T10, bank gold, and watch the vault for a strike."},
        {"public":"Sol: Brighthaven T11 is mine by sundown. Ivy, withdraw or bleed.","publicTruth":"honest","private":[{"to":2,"text":"Ivy, no pact. T11 is the Beacon and I'm taking it.","truth":"honest"},{"to":0,"text":"Ember, Duskmoor's walls are up. Stay on Thornwatch and we're fine.","truth":"bluff"}],"ally":[],"break":[],"plan":"Fort T5 to level 2, recruit 3, strike T11 with 5 soldiers; capital keeps 2 on fort."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":6,"n":3}],"moves":[{"from":6,"to":10,"troops":5}],"thought":"Ivy's Brighthaven is exposed; I recruit at Stormmoor and smash T11 for capture glory and beacon.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":3,"n":3}],"moves":[],"thought":"Ivy pact holds for now; I bank gold and reinforce Embermarch against Sol's 4 soldiers next door.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":11,"n":4}],"moves":[{"from":11,"to":10,"troops":4}],"thought":"Sol threatens Brighthaven from T5; reinforce T11 from Brightmoor to hold the Beacon.","warnings":[],"adjusted":[]},
        {"double":true,"forge":false,"fortify":[4],"recruit":[{"at":4,"n":3}],"moves":[{"from":4,"to":10,"troops":4}],"thought":"Ivy's Brighthaven has 6 defense; I strike with 4 while fortified Duskmoor keeps 3 home.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide and Ivy: Brightden is untouchable. Strike my capital and Brightmoor burns next.","publicTruth":"bluff","private":[{"to":3,"text":"Sol, Duskmoor stays yours if you leave Thornwatch alone and help me hit Tide.","truth":"bluff"}],"ally":[],"break":[],"plan":"Hold T6 and T7 buffer, stack gold for weapons, then strike Duskmoor T5 while Sol is thin."},
        {"public":"Ember, stop hitting Stoneford; Ivy and I will hold Oakhaven and Brighthaven.","publicTruth":"honest","private":[{"to":0,"text":"Ember, I keep Stoneford and Embermarch. Brighthaven is off limits to you too.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Keep Ivy pact, mass troops on T4 and T3 for Oakhaven; watch Ember's east push."},
        {"public":"Tide, let's hold Oakhaven together; Ember's Brightden push is the threat.","publicTruth":"honest","private":[{"to":1,"text":"Tide, I stay loyal; Oakhaven T10 and Brightmoor T12 are mine to hold.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Hold Brightmoor T12 with fort; bank gold, watch Tide's vault before striking Stoneford T3 later."},
        {"public":"Sol to Ember and Tide: Oakhaven T10 is open. Whoever holds it at round 4 scores; I'm watching.","publicTruth":"honest","private":[{"to":2,"text":"Ivy, offer stands: pact with me, strike Ember's Brighthaven together, split the gold.","truth":"bluff"},{"to":0,"text":"Ember, I'll stay off Brightden if you leave Stormmoor T7 alone for now.","truth":"bluff"}],"ally":[],"break":[],"plan":"Hold Duskmoor T5 with forts; bank gold to strike Oakhaven T10 for the round-4 Beacon."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[7],"recruit":[{"at":7,"n":3}],"moves":[],"thought":"Sol and Tide threaten my capital, so I fortify Brightden and stack troops there.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[2],"recruit":[{"at":2,"n":3}],"moves":[{"from":2,"to":9,"troops":5},{"from":3,"to":2,"troops":2}],"thought":"Grab Oakhaven before Ember or Sol can, reinforce Stoneford, and keep Ivy's pact intact.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":11,"n":5}],"moves":[{"from":11,"to":9,"troops":5}],"thought":"Recruit five at Brightmoor and seize beacon Oakhaven T10 to score its +2 at round 4.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":4,"n":3}],"moves":[],"thought":"Oakhaven is out of reach this round, so I recruit at Duskmoor and build a strike force for round 4.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide and Sol: Brightden holds. Oakhaven is contested, and Ember strikes Duskmoor next.","publicTruth":"bluff","private":[{"to":3,"text":"Sol, stay off Stormmoor and Brightden; I'm coming for Duskmoor, not you.","truth":"lie"},{"to":1,"text":"Tide, Brighthaven stays yours if Stoneford stays quiet this round.","truth":"bluff"}],"ally":[],"break":[],"plan":"Stack gold for weapons, strike Duskmoor T5 once Sol's forces are thinned; risk leaving Stormmoor exposed."},
        {"public":"Ember, Oakhaven is open; I'm holding T10 with Ivy this round.","publicTruth":"honest","private":[{"to":0,"text":"Ember, leave Stoneford alone and I won't storm Brightden; trade Brighthaven for peace.","truth":"bluff"},{"to":2,"text":"Ivy, send your last soldiers to T10 with me; we split Oakhaven glory.","truth":"honest"}],"ally":[2],"break":[],"plan":"Hold Oakhaven T10 with Ivy's support; keep T3 and T4 garrisoned against Ember's push."},
        {"public":"Tide, let's keep our pact and hold Oakhaven T10 together this round.","publicTruth":"honest","private":[{"to":1,"text":"Tide, I'll send troops to Oakhaven T10; hold Stoneford T3 for me.","truth":"lie"},{"to":3,"text":"Sol, I'm weighing your offer; Ember's Brighthaven T11 is juicy, let's talk next round.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Hold Brightmoor T12 and bank gold; Oakhaven T10 beacon is contested, so probe carefully; trade-off is slower growth."},
        {"public":"Sol to Tide and Ivy: I can reach Oakhaven T10 first. Contest it and lose soldiers.","publicTruth":"bluff","private":[{"to":0,"text":"Ember, Duskmoor holds. I'll strike Brighthaven T11 with you, not Thornwatch.","truth":"bluff"}],"ally":[],"break":[],"plan":"Bank gold, strike Oakhaven T10 with soldiers from T5 for the Beacon; accept weak Duskmoor risk."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":10,"n":3}],"moves":[{"from":10,"to":9,"troops":4}],"thought":"Tide and Ivy contest Oakhaven; I stack four soldiers there for the Beacon and keep Brightden fortified.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[2],"recruit":[{"at":2,"n":3}],"moves":[{"from":2,"to":9,"troops":2}],"thought":"Ember's lone T11 soldier can only reach Oakhaven; I take T10 with two, fortify Stoneford, and keep Ivy's pact warm.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":11,"n":3}],"moves":[{"from":11,"to":9,"troops":3}],"thought":"Recruit three at Brightmoor, send three to contest Oakhaven, keep three home against Ember.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":4,"n":3}],"moves":[{"from":4,"to":10,"troops":4}],"thought":"Oakhaven is unreachable from Duskmoor, so I'll seize Brighthaven T11 from Ember and hold Duskmoor.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide and Sol: Ember has 10 soldiers and Brightden's fort. Come test it.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, Stoneford stays yours if Stormmoor and Thornwatch stay mine. Hit Sol instead.","truth":"lie"},{"to":3,"text":"Sol, Brighthaven is yours for now. Let's split Duskmoor's defenders before Tide moves.","truth":"bluff"}],"ally":[],"break":[],"plan":"Stack gold toward weapons, fortify Stormmoor, and watch Duskmoor T5 before striking Brighthaven T11."},
        {"public":"Ember and Sol: Tide offers a non-aggression pact on Stoneford T3 and Glasshaven T2.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, I'll back you at Brightmoor T12 if you keep Oakhaven ties open.","truth":"bluff"},{"to":0,"text":"Ember, Stoneford stays garrisoned; I won't strike Brighthaven route while you hit Duskmoor.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Hold T3 and T4 fortified, bank gold, and let Ember and Sol bleed into each other; Beacon T13 later."},
        {"public":"Tide, Brightmoor and Briarvale are mine; let's stop bleeding at Oakhaven.","publicTruth":"honest","private":[{"to":1,"text":"Tide, let's ally again and hit Ember's Oakhaven holdings together.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Bank gold, hold T12 Brightmoor, and contest Beacon T13 Briarvale; avoid losing soldiers to Ember."},
        {"public":"Ember, Brighthaven is mine; Duskmoor stays sealed. Tide, Ivy: Oakhaven is open.","publicTruth":"honest","private":[{"to":2,"text":"Ivy, ally with me: we take Briarvale T13 Beacon together, split the glory.","truth":"honest"},{"to":0,"text":"Ember, Brighthaven was a fair capture. Let's both stay off Duskmoor and Stormmoor.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Bank gold; send T5 soldiers to Oakhaven T10 for Beacon-adjacent glory; ally Ivy against Ember."},
      ],
      orders: [
        {"double":false,"forge":true,"fortify":[],"recruit":[],"moves":[{"from":9,"to":10,"troops":2},{"from":6,"to":10,"troops":1}],"thought":"Sol offered calm, but Brighthaven is weak; forge weapons and strike it now.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[3],"recruit":[{"at":3,"n":4}],"moves":[{"from":3,"to":0,"troops":4}],"thought":"Ember and Sol are bleeding each other; I grab neutral Oakpeak and fortify Embermarch before Sol reacts.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":11,"n":4}],"moves":[{"from":11,"to":12,"troops":3}],"thought":"Sol and Tide both court me; I'll recruit at Brightmoor, seize Briarvale's Beacon, and keep the capital defended.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":10,"n":4}],"moves":[{"from":10,"to":9,"troops":6}],"thought":"Ember offered Brighthaven peace; I'll strike Oakhaven T10 with recruits while Duskmoor stays sealed.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Sol and Tide: Ember's weapons are level 2 now. Stormmoor and Brightden stay closed.","publicTruth":"honest","private":[{"to":3,"text":"Sol, Duskmoor stays sealed while you keep off Stormmoor. Brighthaven is yours, for now.","truth":"bluff"},{"to":1,"text":"Tide, I'll hold Stormmoor. Help me keep Sol busy and we both profit.","truth":"bluff"}],"ally":[],"break":[],"plan":"Bank gold for a Duskmoor T5 strike; hold Brightden; avoid costly Brighthaven clashes this round."},
        {"public":"Ember, Sol: Tide holds Stoneford and Embermarch. Attack costs you more than you gain.","publicTruth":"honest","private":[{"to":2,"text":"Ivy, stay with me; Briarvale and Brightmoor are yours to defend while I hit Stormmoor.","truth":"bluff"},{"to":0,"text":"Ember, I'm not hitting Stoneford while we both want Sol bled out.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Hold T3 and T4 fortified, bank gold, strike Stormmoor T7 late; Ivy's alliance keeps my flank safe."},
        {"public":"Tide, let's hold Glasshaven and Stoneford; Ivy keeps Brightmoor and Briarvale.","publicTruth":"honest","private":[{"to":3,"text":"Sol, Briarvale T13 is mine; Stormmoor T7 is open for a split.","truth":"bluff"},{"to":1,"text":"Tide, I'll hold Brightmoor T12 and watch Oakhaven with you.","truth":"honest"}],"ally":[1],"break":[],"plan":"Hold Brightmoor and Briarvale, bank gold, then strike Stormmoor T7 for glory; trade-off: fewer soldiers."},
        {"public":"Ember and Tide: Sol offers Ivy a pact; Oakhaven and Brighthaven stay mine.","publicTruth":"bluff","private":[{"to":0,"text":"Ember, Brighthaven and Oakhaven are mine; Stormmoor T7 stays open for you.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Bank gold, fortify Oakhaven, and strike Beacon-adjacent land for glory before round 8."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":6,"n":5}],"moves":[],"thought":"Stormmoor is empty and exposed; recruit five there to hold it and deny rivals the route.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":3,"n":9}],"moves":[{"from":3,"to":4,"troops":11},{"from":0,"to":4,"troops":2}],"thought":"Ivy's Briarvale beacon is out of reach, so I strike Sol's capital Duskmoor with massed troops.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[11],"recruit":[{"at":11,"n":3}],"moves":[{"from":11,"to":10,"troops":3}],"thought":"Ember's Stormmoor is empty, so I take empty Brighthaven T11 and keep Briarvale's beacon soldier.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":10,"n":5}],"moves":[{"from":10,"to":12,"troops":5}],"thought":"Ivy's Briarvale is nearly empty; five fresh soldiers strike the Beacon for glory before Ivy reacts.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Tide and Ivy: Ember strikes Duskmoor T5 and Brightmoor soon. Stormmoor stays mine.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, let's ally. I'll leave Brighthaven T11 alone if you keep Brightmoor T12 hostile to Tide.","truth":"bluff"},{"to":1,"text":"Tide, Stoneford T3 is yours. Hold Briarvale T13 and I won't storm Stormmoor.","truth":"lie"}],"ally":[2],"break":[],"plan":"Bank gold, strike Duskmoor T5 next round; Ivy pact limits Brighthaven risk but costs flexibility."},
        {"public":"Ember, Ivy: Tide holds Glasshaven, Stoneford and Duskmoor. Attacks will be answered.","publicTruth":"honest","private":[{"to":0,"text":"Ember, Tide won't strike Stormmoor this round. Let's keep Brightmoor and Brightden quiet.","truth":"lie"},{"to":2,"text":"Ivy, keep Brightmoor fortified. Tide holds Briarvale and Oakhaven with you.","truth":"honest"}],"ally":[2],"break":[],"plan":"Hold core forts, bank gold, then strike Stormmoor T7 in round 8 for the Beacon and glory."},
        {"public":"Tide, Ivy holds Brightmoor; Stormmoor is our shared target before round eight ends.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, let's split Ember: I hit Stormmoor from Brighthaven, you keep Stoneford and Briarvale safe.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Bank gold, keep Brightmoor fortified, then strike Stormmoor T7 for glory; fewer soldiers at home."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":5,"n":5}],"moves":[{"from":5,"to":4,"troops":8},{"from":6,"to":12,"troops":5}],"thought":"Tide's Stormmoor promise is cheap; I strike Duskmoor and Briarvale now while their forts can't hold.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":12,"n":9}],"moves":[{"from":12,"to":6,"troops":11}],"thought":"Ember may reinforce Stormmoor, so I mass 11 soldiers from Briarvale to overwhelm T7 and keep 2 home.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":10,"n":6}],"moves":[{"from":10,"to":6,"troops":9}],"thought":"Ember's offer is bait; I strike Stormmoor now with recruited soldiers while Ember's army is spread out.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ember storms Stormmoor and Oakpeak this final round. Nobody stops us.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, Ember leaves Brightden guarded and hits Oakpeak only. Stay out.","truth":"lie"}],"ally":[],"break":[],"plan":"Recruit 7 at T8, storm Stormmoor T7 with 7; T5 takes Oakpeak T1 with 4."},
        {"public":"Tide strikes Stormmoor T7 now. Ember, hitting Glasshaven T2 means sacrificing your own home.","publicTruth":"bluff","private":[{"to":0,"text":"Ember, Stoneford T3 stays quiet if you leave Glasshaven T2 alone.","truth":"bluff"},{"to":2,"text":"Ivy, Tide hits Stormmoor T7 this round. Your 8 soldiers there will die.","truth":"honest"}],"ally":[],"break":[],"plan":"Weapons 1 plus 4 soldiers at Briarvale T13 to storm Stormmoor T7; reinforce Glasshaven T2 and fort Embermarch T4."},
        {"public":"Ember, Tide: Ivy holds Stormmoor and strikes Briarvale T13 now.","publicTruth":"bluff","private":[{"to":0,"text":"Ember, ally with me: Stormmoor T7 stays defended against Tide's push.","truth":"lie"},{"to":1,"text":"Tide, Briarvale T13 is mine this round; Brightmoor T12 stays fortified.","truth":"bluff"}],"ally":[0],"break":[],"plan":"Hold Stormmoor T7 for beacon glory, then take Briarvale T13 from Brightmoor. Trade-off: thin home defense."},
      ],
      orders: [
        {"double":true,"forge":false,"fortify":[],"recruit":[{"at":7,"n":7}],"moves":[{"from":7,"to":6,"troops":6},{"from":4,"to":0,"troops":4}],"thought":"Ivy offers alliance but we strike Stormmoor now; Tide's Oakpeak-adjacent land falls too.","warnings":[],"adjusted":[]},
        {"double":true,"forge":true,"fortify":[],"recruit":[{"at":12,"n":11}],"moves":[{"from":12,"to":6,"troops":9}],"thought":"Mass soldiers at Briarvale, weapons level 1, then storm Stormmoor T7 to secure the final Beacon.","warnings":[],"adjusted":[]},
        {"double":true,"forge":true,"fortify":[],"recruit":[{"at":10,"n":6}],"moves":[{"from":10,"to":6,"troops":6},{"from":6,"to":7,"troops":8},{"from":11,"to":12,"troops":2}],"thought":"Ember's capital is the prize: forge weapons, mass-troop via T11 and storm Brightden T8.","warnings":[],"adjusted":["T7 only had 8"]},
      ],
    },
  ],
};
if (typeof module === 'object' && module.exports) module.exports = FourCrowns;
else window.FourCrowns = FourCrowns;
