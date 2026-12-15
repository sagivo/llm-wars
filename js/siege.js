// Siege season. Validated decisions and quotes only, replayed by the referee.
const Siege = {
  seed: 56,
  siege: true,
  model: "anthropic:claude-haiku-5-5",
  names: ["Ember","Tide","Ivy","Sol"],
  territories: 14,
  maxRounds: 8,
  rounds: [
    {
      talk: [
        {"public":"Tide and Ivy, stay out of Redshore. Whoever touches T4 meets my full army.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, let's hit Tide's Redpeak together. You take T12, I take T13 route.","truth":"lie"},{"to":3,"text":"Sol, I won't touch Ashhaven. Keep T9 and T11 open for me.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Ally Ivy to hit Saltmere later; grab neutral T3 and T5 now, build forts toward a capital strike."},
        {"public":"Tide here: Frostford is the beacon. Let's keep Mistwood and Wolfmarch quiet; I won't hit Ember.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, let's ally. I'll hold Mistwood and Wolfmarch; you take Sunreach and Saltmere's south.","truth":"honest"}],"ally":[2],"break":[],"plan":"Ally with Ivy to secure the south; grab neutral Wolfmarch and Mistwood for gold, save for fort upgrades. Risk: Ivy may betray later."},
        {"public":"Ivy proposes peace: no attacks on Saltmere, Redshore or Redpeak this round. Build quietly.","publicTruth":"bluff","private":[{"to":3,"text":"Sol, let's ally against Ember. I'll take Redfall and Frostford; you hold Briarwood.","truth":"honest"}],"ally":[3],"break":[],"plan":"Ally with Sol, grab neutral Redfall and Frostford, stack forts before any rival attacks Saltmere."},
        {"public":"Sol offers peace: Ashhaven and Frostford stay untouched if nobody strikes first.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, let's split the south: I take Briarwood and Frostford, you keep Saltmere's neighbors.","truth":"bluff"}],"ally":[],"break":[],"plan":"Grab Frostford beacon early for +2 glory; recruit in T14 first, then strike T11 when defended thinly."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":3,"n":6}],"moves":[{"from":3,"to":2,"troops":5},{"from":3,"to":4,"troops":5}],"thought":"Rivals are stalling with peace offers; I grab neutral T3 and T5 while Redshore stays unreachable.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":6,"n":3}],"moves":[{"from":6,"to":11,"troops":5}],"thought":"Grab neutral Mistwood now while keeping four defenders home; Ivy's peace offer stays unanswered.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[5],"recruit":[{"at":5,"n":4}],"moves":[{"from":5,"to":9,"troops":5},{"from":5,"to":10,"troops":4}],"thought":"Grab neutral Redfall and Frostford fast while fortifying Saltmere, keeping Sol's pact on track.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":13,"n":6}],"moves":[{"from":13,"to":10,"troops":6}],"thought":"Ivy wants a split, but I'll seize Frostford's beacon myself with overwhelming force now.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ember warns Sol and Tide: Redshore falls only over my dead soldiers. Frostford is open for talks.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, ally with me and we hit Saltmere together; your fort there is the prize.","truth":"honest"},{"to":1,"text":"Tide, stay off Blackfield and Duskwood; Sol is the real threat to us both.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Ally Ivy, bank toward a Saltmere strike; hold Redshore with forts. Trade-off: slower army growth."},
        {"public":"Tide proposes alliance with Ivy: south stays calm, Saltmere and Mistwood untouched by us.","publicTruth":"honest","private":[{"to":2,"text":"Ivy, let's pact: I take Wolfmarch, you hold Saltmere and Redfall against Ember.","truth":"honest"},{"to":0,"text":"Ember, I'm no threat to Redshore; I'm eyeing neutral Wolfmarch only.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Ally Ivy, grab neutral Wolfmarch T13 for gold; watch Ember's Redshore buildup and fort at Redpeak."},
        {"public":"Ivy accepts alliance with Tide. Let's hold Saltmere and Redfall together; no first strikes.","publicTruth":"honest","private":[{"to":3,"text":"Sol, I'll keep Saltmere's neighbors quiet; Frostford is yours for the beacon.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Ally Tide to secure Saltmere; stack Redfall and fort up before Sol or Ember strike."},
        {"public":"Sol backs Ivy's pact: Frostford and Ashhaven hold; Redfall is not my target.","publicTruth":"honest","private":[{"to":0,"text":"Ember, Ashhaven stays closed. Briarwood and Frostford are my lines; cross them and I respond.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Hold Frostford beacon with 6 soldiers via T14 recruits; Ivy pact keeps Redfall threat low. Risk: Ivy betrays."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[3],"recruit":[{"at":3,"n":3}],"moves":[{"from":3,"to":9,"troops":2},{"from":4,"to":9,"troops":3}],"thought":"Ivy's pact leaves Redfall weak; I strike it with a pincer while fortifying Redshore.","warnings":[],"adjusted":[]},
        {"double":false,"forge":true,"fortify":[],"recruit":[{"at":11,"n":3}],"moves":[{"from":11,"to":10,"troops":6}],"thought":"Sol promised Frostford holds, so I strike it now with weapons-armed Mistwood troops for beacon glory.","warnings":[],"adjusted":[]},
        {"double":true,"forge":false,"fortify":[],"recruit":[{"at":9,"n":3}],"moves":[{"from":9,"to":10,"troops":4}],"thought":"Sol's Frostford beacon is open; I'll take it with recruits from Redfall while keeping Tide's pact.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":13,"n":6}],"moves":[{"from":13,"to":10,"troops":4},{"from":13,"to":8,"troops":4}],"thought":"Ivy's pact holds Frostford for me; reinforce the beacon and seize neutral Briarwood.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ember warns Tide: Saltmere and Redpeak are not yours forever; Wolfmarch is open.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, Saltmere strike is coming; I want Redfall held and Saltmere's fort weakened together.","truth":"honest"},{"to":1,"text":"Tide, I'll take Wolfmarch with you untouched; Mistwood stays yours if you stay off Redshore.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Hold Redshore with forts, bank gold, strike Saltmere with Ivy later; trade-off slower army growth."},
        {"public":"Tide to Ivy and Sol: Frostford stays ours; Wolfmarch and Ashhaven are open for trade.","publicTruth":"honest","private":[{"to":0,"text":"Ember, Blackfield and Duskwood stay untouched by me while Sol stays the target.","truth":"bluff"},{"to":3,"text":"Sol, Redfall is Ember's now. Let's split Ember's southern land if you strike Redshore.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Grab neutral Wolfmarch T13 with Ivy's help; keep Redpeak fortified and watch Ember's Redshore buildup."},
        {"public":"Ivy keeps Tide's pact: Saltmere and Mistwood stay quiet while we retake Redfall.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, let's stack Saltmere with forts and hit Redfall together next round.","truth":"honest"}],"ally":[1],"break":[],"plan":"Hold Saltmere, bank gold, and eye Tide's vault; Redfall retake needs more soldiers first."},
        {"public":"Sol offers Ember a non-aggression pact: Briarwood and Redshore border stays quiet this round.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, Frostford is yours now; I want Wolfmarch and Mistwood left to neutrals.","truth":"bluff"},{"to":2,"text":"Ivy, Saltmere holds if you keep Redfall quiet; I strike Frostford.","truth":"honest"}],"ally":[],"break":[],"plan":"Retake Frostford from Tide with recruits at Ashhaven; bluff peace to Ember; watch Ivy's betrayal risk."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":4,"n":4}],"moves":[{"from":4,"to":5,"troops":4}],"thought":"Ivy's capital Saltmere is nearly empty; I strike it from Blackfield with four fresh soldiers.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":6,"n":3}],"moves":[{"from":6,"to":12,"troops":4}],"thought":"Ember and Sol both court me; I take neutral Wolfmarch now while Redpeak keeps a garrison.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":5,"n":4}],"moves":[],"thought":"Ember and Sol both circle Saltmere; I need bodies, not forts, so I recruit four at home.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":13,"n":4}],"moves":[{"from":8,"to":10,"troops":2},{"from":13,"to":10,"troops":5}],"thought":"Ivy and Tide are split; I strike Frostford with a pincer while Ember gets bluffed.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ember warns Sol: Briarwood and Frostford are next; Ashhaven will fall to my weapons.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, Blackfield stays empty of threats from me; strike Sol at Frostford together.","truth":"bluff"}],"ally":[],"break":[],"plan":"Hold Redshore with forts, bank gold, pressure Saltmere by Redfall; avoid overextending before the final rounds."},
        {"public":"Tide proposes Ivy and Sol keep Wolfmarch and Mistwood off-limits; Redpeak and Ashhaven stay untouched.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, let's hit Redfall together now; I'll reinforce Wolfmarch and Mistwood for you.","truth":"honest"},{"to":3,"text":"Sol, Frostford is contested; back off Wolfmarch and I'll leave Ashhaven alone.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Hold Redpeak, reinforce Wolfmarch, strike Redfall with Ivy; watch Sol's Frostford."},
        {"public":"Ivy keeps Tide's pact; Saltmere holds, Redfall stays contested this round.","publicTruth":"honest","private":[{"to":1,"text":"Tide, keep Mistwood and Wolfmarch steady; Ivy won't strike Redpeak while pact holds.","truth":"honest"}],"ally":[1],"break":[],"plan":"Hold Saltmere T6 with fort, bank gold, keep Tide pact until vault is ripe; 15 words max."},
        {"public":"Sol to Tide: Frostford is mine now. Redfall stays neutral ground for Beacon takers.","publicTruth":"honest","private":[{"to":0,"text":"Ember, Briarwood holds. Let's share Redfall's Beacon points, not fight over them.","truth":"bluff"}],"ally":[],"break":[],"plan":"Hold Frostford and Ashhaven; raid Redfall Beacon next scoring round. Trade-off: thin defense at Briarwood."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[3],"recruit":[{"at":3,"n":4}],"moves":[{"from":3,"to":9,"troops":4}],"thought":"Sol's Frostford stack threatens Redfall; I reinforce Beacon T10 from Redshore and harden the capital.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[6],"recruit":[{"at":11,"n":4}],"moves":[{"from":11,"to":10,"troops":4},{"from":12,"to":10,"troops":3}],"thought":"Sol broke my Wolfmarch truce; I strike Frostford with a pincer from Mistwood and Wolfmarch.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[],"moves":[],"thought":"Tide wants Redfall, but my 3 soldiers would lose to Ember's 4. Hold Saltmere, bank gold, keep the vault growing.","warnings":[],"adjusted":[]},
        {"double":true,"forge":false,"fortify":[],"recruit":[{"at":8,"n":2}],"moves":[{"from":8,"to":9,"troops":2},{"from":10,"to":9,"troops":4}],"thought":"Ember warned me, but Redfall's beacon is weakly held; pincer from Briarwood and Frostford.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ember warns Sol: Tide is your real threat; Redshore's walls will hold.","publicTruth":"","private":[{"to":3,"text":"Sol, Redfall split is fine, but Briarwood stays off my list only if you stop hitting Duskwood.","truth":"bluff"},{"to":1,"text":"Tide, Saltmere is ripe. Stay off Blackfield and I stay out of Frostford.","truth":"bluff"}],"ally":[],"break":[],"plan":"Bank gold, fortify Redshore, and strike Redfall or Saltmere only when power clearly favors me."},
        {"public":"Tide offers Ember a non-aggression pact: Blackfield and Redshore stay off-limits to me.","publicTruth":"bluff","private":[{"to":0,"text":"Ember, let's hit Briarwood together; I take Frostford's flank, you take Briarwood.","truth":"bluff"},{"to":2,"text":"Ivy, Saltmere is yours while we both bleed Sol; Redfall is for me.","truth":"honest"}],"ally":[2],"break":[],"plan":"Hold Redpeak and Frostford, bank gold, strike Sol at Ashhaven later; stay flexible with Ivy."},
        {"public":"Ivy proposes Sol and Ivy hold Saltmere and Redfall; no attacks on Sunreach this round.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, I'm not hitting Redfall. Let's keep Mistwood quiet and watch Sol.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Bank gold, hold Saltmere with fort, and consider Tide pact vault timing; avoid spending on soldiers."},
        {"public":"Sol offers Ivy a pact: hit Tide at Frostford together, split the Sunreach Beacon.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, I stay out of Wolfmarch. Frostford is yours only if you leave Ashhaven alone.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Ivy alliance for pincer on Frostford; keep Ashhaven and Briarwood defended; contest Sunreach Beacon via Ivy's border."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":4,"n":5}],"moves":[{"from":4,"to":9,"troops":4},{"from":3,"to":9,"troops":2},{"from":2,"to":3,"troops":2}],"thought":"Tide offers a pact, but I'm striking Redfall now while Sol's garrison is nearly empty.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[10],"recruit":[{"at":10,"n":6}],"moves":[{"from":10,"to":8,"troops":2},{"from":10,"to":9,"troops":3}],"thought":"Sol is my rival for the lead, so I'm striking Briarwood and Redfall while Sol's garrisons are thin.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[5],"recruit":[],"moves":[],"thought":"Staying loyal to Tide's pact, fortifying Saltmere and banking gold while Sol and Ember bleed.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[13],"recruit":[{"at":13,"n":3}],"moves":[],"thought":"Tide's 6 soldiers can hit Ashhaven; doubling its fort and garrison makes that attack fail.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ember warns Tide: Frostford and Briarwood are your graves; Redshore stands firm.","publicTruth":"bluff","private":[{"to":1,"text":"Tide, Saltmere is Ivy's fortress; let's split it after I break Ivy's walls.","truth":"lie"},{"to":3,"text":"Sol, I can hit Briarwood with you; Tide is the bigger threat.","truth":"bluff"}],"ally":[],"break":[],"plan":"Bank gold, strengthen Redshore, and strike Redfall only if Tide's forces move away."},
        {"public":"Tide proposes Ivy keeps Saltmere; we split Sol and Ember, Ashhaven first.","publicTruth":"honest","private":[{"to":0,"text":"Ember, Blackfield stays quiet from me if Redpeak and Mistwood stay quiet too.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Hold Frostford and Redpeak, bank gold, strike weakened Ashhaven later; keep Ivy allied for Sunreach glory."},
        {"public":"Ivy keeps Tide pact; Saltmere stays closed to Ember and Sol this round.","publicTruth":"honest","private":[{"to":1,"text":"Tide, Saltmere holds. Let's take Frostford's soldiers together before Sol does.","truth":"bluff"}],"ally":[1],"break":[],"plan":"Bank gold, hold Saltmere fort; watch Tide vault timing before any betrayal, avoid soldier spending."},
        {"public":"Sol proposes Ivy and Sol split Sunreach's Beacon; I will not attack Saltmere.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, join me on Sunreach: my 3 soldiers march T14 to T2 with yours.","truth":"bluff"}],"ally":[2],"break":[],"plan":"Ivy alliance may pincer Frostford; I need Beacon glory at T2 and keep Ashhaven safe."},
      ],
      orders: [
        {"double":true,"forge":false,"fortify":[],"recruit":[{"at":4,"n":5}],"moves":[{"from":4,"to":1,"troops":6}],"thought":"Sunreach Beacon is worth +4 with double; recruit at Blackfield and rush 6 troops into T2.","warnings":[],"adjusted":[]},
        {"double":true,"forge":false,"fortify":[],"recruit":[{"at":11,"n":4}],"moves":[{"from":11,"to":1,"troops":4}],"thought":"Ember and Sol are pressuring the flanks, so I grab Sunreach's Beacon with fresh soldiers from empty Mistwood.","warnings":[],"adjusted":[]},
        {"double":false,"forge":true,"fortify":[],"recruit":[{"at":5,"n":3}],"moves":[{"from":5,"to":1,"troops":4}],"thought":"Sol eyes Sunreach; I'll seize the Beacon first with upgraded weapons, keeping Saltmere defended.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":13,"n":4}],"moves":[],"thought":"Tide's pincer on Ashhaven could reach 36 power; recruiting four defenders holds it at 40.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ember warns Sol: Ashhaven's 10 soldiers won't save you from Redshore's wrath.","publicTruth":"bluff","private":[{"to":2,"text":"Ivy, Saltmere is your last capital; ally with me and I skip it for two rounds.","truth":"bluff"},{"to":1,"text":"Tide, Blackfield stays quiet while you keep Frostford and Mistwood off Redfall.","truth":"honest"}],"ally":[2],"break":[],"plan":"Bank gold, fortify Redshore, then strike Saltmere's empty-walled capital in round 8 via Redfall pincer."},
        {"public":"Tide proposes Ivy and Tide strike Frostford's neighbours; Ashhaven stays a target.","publicTruth":"honest","private":[{"to":2,"text":"Ivy, hold Saltmere; I will strike Ashhaven and Redshore while you guard Sunreach.","truth":"bluff"},{"to":0,"text":"Ember, Redshore is yours to lose; Sol is my target, not you.","truth":"lie"}],"ally":[2],"break":[],"plan":"Pincer Ashhaven T14 from Frostford and Briarwood; trade Redpeak safety for glory race."},
        {"public":"Ivy keeps the Tide pact and holds Saltmere; no attacks from me.","publicTruth":"honest","private":[{"to":3,"text":"Sol, I hold Saltmere this round; Sunreach is not worth my last soldiers.","truth":"honest"}],"ally":[1],"break":[],"plan":"Hold Saltmere, bank gold, keep Tide pact intact; avoid spending soldiers and watch vault timing."},
        {"public":"Sol proposes Briarwood stays unclaimed; whoever holds T9 at round 8 end scores, so no clashes there.","publicTruth":"bluff","private":[{"to":0,"text":"Ember, I will not hit Briarwood; I need Ashhaven held and T2 glory.","truth":"bluff"},{"to":1,"text":"Tide, stay out of Ashhaven and I leave Frostford alone this round.","truth":"bluff"}],"ally":[],"break":[],"plan":"Hold Ashhaven with 10 soldiers; contest Beacon T9 only if Tide leaves it thin. Low gold limits options."},
      ],
      orders: [
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":4,"n":4},{"at":9,"n":3}],"moves":[{"from":4,"to":5,"troops":4},{"from":9,"to":5,"troops":6}],"thought":"Saltmere's capital is unwalled and weakly held; a pincer from Blackfield and Redfall takes it.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[10],"recruit":[{"at":10,"n":4}],"moves":[{"from":10,"to":9,"troops":5}],"thought":"Ember's Redfall is weakly held; a Frostford strike takes it for glory while Sol is bound by our pact.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":5,"n":3}],"moves":[],"thought":"Ember eyes Saltmere; I'll recruit three defenders behind fort 3 and keep the Tide pact.","warnings":[],"adjusted":[]},
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":13,"n":3}],"moves":[{"from":13,"to":8,"troops":6}],"thought":"Tide's T11 army threatens my capital, so I keep 7 home and strike weakly held Briarwood.","warnings":[],"adjusted":[]},
      ],
    },
    {
      talk: [
        {"public":"Ember storms Briarwood this round; Sol's beacon glory ends here.","publicTruth":"honest","private":[{"to":1,"text":"Tide, Redshore keeps 4 soldiers. Hit Redfall or Frostford, not my capital.","truth":"honest"},{"to":3,"text":"Sol, your Briarwood beacon ends now. Pull Ashhaven soldiers back or lose more.","truth":"honest"}],"ally":[],"break":[],"plan":"Take T9 with 6 soldiers at strength 3; keep 4 defending Redshore against Tide's 15."},
        {"public":"Tide takes Briarwood tonight; Sol's T9 garrison falls before the beacon scores.","publicTruth":"honest","private":[{"to":0,"text":"Ember, Redfall and Frostford stay put; Blackfield is yours if you stay quiet.","truth":"bluff"},{"to":3,"text":"Sol, your 4 soldiers at Briarwood can't hold. Surrender T9 and keep Ashhaven unhurt.","truth":"bluff"}],"ally":[],"break":[],"plan":"Buy weapons 2, strike T9 Briarwood from T10 and T11 for pincer; capture plus beacon."},
        null,
        {"public":"Sol holds Briarwood and Ashhaven; any attack on T9 or T14 is a declaration of war.","publicTruth":"honest","private":[{"to":1,"text":"Tide, Briarwood is mine this round. Hit Frostford or Redfall instead, and we both live.","truth":"bluff"},{"to":0,"text":"Ember, a clash over T9 only helps Tide. Keep Redshore's troops home and we both score.","truth":"honest"}],"ally":[0],"break":[],"plan":"Hold T9 Briarwood with 4 soldiers for +3 Beacon; Ember's alliance stops the T4 threat. Trade-off: 4 gold leaves no spare soldiers."},
      ],
      orders: [
        {"double":false,"forge":true,"fortify":[],"recruit":[{"at":3,"n":6}],"moves":[{"from":3,"to":8,"troops":6},{"from":2,"to":3,"troops":1}],"thought":"Sol's T9 garrison is the only beacon I can reach; weapons first, then a six-soldier strike while Redshore keeps four.","warnings":[],"adjusted":[]},
        {"double":false,"forge":true,"fortify":[],"recruit":[{"at":10,"n":13}],"moves":[{"from":10,"to":13,"troops":16}],"thought":"Sol's bluff holds Briarwood; I strike the undefended capital Ashhelm's neighbor Ashhaven with massed weapons-2 troops.","warnings":[],"adjusted":[]},
        null,
        {"double":false,"forge":false,"fortify":[],"recruit":[{"at":13,"n":4}],"moves":[{"from":13,"to":10,"troops":6},{"from":8,"to":10,"troops":4}],"thought":"Ember and Tide both threaten Briarwood, so I strike Frostford with a two-origin pincer instead.","warnings":[],"adjusted":[]},
      ],
    },
  ],
};
if (typeof module === 'object' && module.exports) module.exports = Siege;
else window.Siege = Siege;
