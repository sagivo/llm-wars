/* The Four Crowns broadcast sheet. Pairs address the actual tape by seat and message
   (0 = public, 1/2 = whisper). Commentary is editorial; the referee settles each pick. */
const Director = [
  {
    title: 'Four crowns. One island.',
    setup: 'First to 10 glory. A capital is worth five. The Beacon pays every other round.',
    voices: [[2, 1], [3, 1]], target: 10, question: 'Who takes Brighthaven?', choices: [2, 3, -1],
    play: 'Two offers of peace. Two armies marching.',
    read: 'Ivy and Sol both want the Beacon. Their private deal protects the capitals, not the prize.',
    audio: {
      intro: 'Four crowns. One island. First to ten wins. Watch the diamond.',
      talk: 'Ivy offers peace. Sol wants the prize. Can either trust the other?',
      play: 'Here they come! Nine in green, six in gold, straight for the same town.',
      b10: 'Ivy takes it! But she has to hold on for another round.',
    },
  },
  {
    title: 'Sol wants a rematch', setup: 'Ivy holds Brighthaven with three. No recruiting on the Beacon. Help has to march in.',
    voices: [[3,1], [2,2]], target: 10, question: 'Who risks their Double?', choices: [0,2,3,-1], rule: 'double',
    play: 'Sol goes double or nothing', read: 'Ivy brings four from home. But watch Ember: each attacker hits for three instead of two.',
    audio: {
      intro: 'Sol wants a rematch. Ivy has just three defenders.',
      talk: 'No deal! Sol tells Ivy exactly where to expect him.',
      pact: 'Tide and Ivy sign. Four gold goes into their vault.',
      play: 'Sol risks the Double! But here comes Ember, with an upgrade.',
      b10: 'Fifteen to fourteen! Ember wins it by a single point of power.',
      bell: 'Three glory for Ember. Sol burns his only Double.',
    },
  },
  {
    title: 'One vault. Two private agendas.', setup: 'Stay together and the vault grows to eight gold. Can Tide and Ivy agree who gets the next Beacon?',
    voices: [[2,1], [3,1]], target: 9, question: 'Who holds Oakhaven after this round?', choices: [1,2,-1],
    play: 'Allies race each other', read: 'The vault is shared. The armies are not. Each ally has committed five to Oakhaven.',
    audio: {
      intro: 'The Beacon moves. Now the allies have a problem.',
      talk: 'Ivy pledges loyalty to Tide. Sol tries to poach her.',
      play: 'Both allies send five. They share gold, but their armies fight separately.',
      b9: 'A dead heat! Ten soldiers gone. Neither ally gets the town.',
    },
  },
  {
    title: 'The vault is ready to pay out', setup: 'Tide and Ivy can split twelve gold. Betray and take land, and one keeps it all.',
    voices: [[1,2], [2,1]], target: 10, question: 'Who ends up holding Brighthaven?', choices: [0,1,2,3],
    play: 'Ember empties Brighthaven', read: 'Four march out to take the Beacon at Oakhaven. Sol spots the empty town behind them.',
    audio: {
      intro: 'Twelve gold at stake. Stay loyal and split it. Or steal the lot.',
      talk: 'Tide offers to split the glory. That is one promise the rules won’t let him keep.',
      play: 'Ember empties Bright Haven. And Sol spots the open door.',
      b10: 'Sol walks right in.', b9: 'But Ember gets the bigger prize.',
      vault: 'The pact pays out. Six gold each.', bell: 'Ember makes it five.',
    },
  },
  {
    title: 'A truce on paper', setup: 'Ember leads Sol by four. Both are within a single march of the other’s land.',
    voices: [[0,2], [3,2]], target: 10, question: 'Who breaks through on the border?', choices: [0,3,-1], rule: 'clash',
    play: 'They both go back on the deal', read: 'Ember has upgraded again. Sol has three times as many soldiers crossing this border.',
    audio: {
      intro: 'Ember leads by four. Listen to these two.',
      talk: 'Each offers peace. Neither is making a firm promise.',
      pact: 'Tide and Ivy renew their pact.',
      play: 'So much for peace. They’re marching straight at each other!',
      clash: 'Sol breaks through! Two left on their feet.', b10: 'Ember’s second wave falls short.', b9: 'Sol takes Oak Haven.',
    },
  },
  {
    title: 'The capital or the Beacon?', setup: 'Sol can reach the prize at Briarvale. Back home his capital faces Tide on two borders.',
    voices: [[3,0], [1,1]], target: 12, question: 'Who actually gets the Beacon points?', choices: [0,1,2,3], rule: 'beacon',
    play: 'Tide goes for the crown', read: 'Eleven from Embermarch. Two from Oakpeak. Sol has sent five the other way.',
    audio: {
      intro: 'Sol can take the Beacon. But who’s watching his capital?',
      talk: 'Tide hints at Storm Moor. Keep your eye on his actual orders.',
      play: 'He’s changed the target! Thirteen soldiers straight at Sol’s capital!',
      b10: 'Ivy takes Bright Haven.', b12: 'Sol gets the Beacon! Can he keep it?',
      b4: 'The capital falls! Five for Tide!', out: 'Sol is out. Tide inherits his land.',
      bell: 'And that includes the Beacon! From zero to seven in a single round!',
    },
  },
  {
    title: 'A promise to the former leader', setup: 'Tide leads by two. The last Beacon has moved to Ember’s land at Stormmoor.',
    voices: [[1,1], [2,1]], target: 6, question: 'Who controls the final Beacon going in?', choices: [0,1,2,-1],
    play: 'Tide sends eleven after promising zero', read: 'Ember meets them on the border. Ivy has another nine coming in from the side.',
    audio: {
      intro: 'Tide leads. But Ember starts with the final Beacon.',
      talk: 'Tide promises to stay away. His own ally wants to split the spoils.',
      play: 'Eleven soldiers! That promise didn’t even last a round.',
      lie: 'Caught on the march.', clash: 'Ember takes out ten of the eleven!',
      b4: 'Ember cuts the gap to one.', b6: 'Ivy sweeps in. Eight defenders left.', vault: 'Six gold each. Now the alliance is over.',
    },
  },
  {
    title: 'Three Doubles left. One last Beacon.', setup: 'The final Beacon pays six with a Double. Even Ivy, five behind, can still win.',
    voices: [[1,2], [2,1]], target: 6, question: 'Who takes the crown?', choices: [0,1,2], rule: 'winner',
    play: 'All three risk everything', read: 'Ivy’s plan said hold. Her orders send all eight defenders after Ember’s capital instead.',
    audio: {
      intro: 'Final round! Three Doubles left. Six points at stake. Anyone can win.',
      talk: 'Tide gives fair warning. Ivy offers Ember an alliance.',
      play: 'All three double! And Ivy abandons the Beacon to chase a capital!',
      lie: 'That offer was a lie.', clash: 'Twenty four against twenty four. Both armies wiped out!',
      b0: 'Ember ties the score!', b12: 'Tide holds on by one soldier.', b6: 'Tide takes Storm Moor!',
      bell: 'Six more for Tide! And one different order would have changed the winner.',
      win: 'Tide wins the Beacon Cup!',
    },
  },
];
if (typeof module === 'object' && module.exports) module.exports = Director;
else window.Director = Director;
