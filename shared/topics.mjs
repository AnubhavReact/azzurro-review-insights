// Operational topic classification.
//
// Method: Booking splits every review into "Liked" (positive_text) and
// "Disliked" (negative_text). We match topic keyword patterns against each
// half separately, so a topic found in the Disliked half is a complaint and in
// the Liked half is praise — no sentiment model needed to know which way a
// mention points. Patterns use word stems and a few phrases, tuned by reading
// real reviews from these four properties.
//
// Known limits: misses sarcasm, misspellings and non-English text; a review
// mentioning "not clean" in the Liked box would count as praise; "nothing" /
// "n/a" style answers are filtered out as empty.

export const TOPICS = [
  {
    key: 'cleanliness',
    label: 'Cleanliness',
    patterns: [/\bclean/, /\bdirt/, /\bfilth/, /\bdust/, /\bstain/, /\bsmell/, /\bstink/, /\bodou?r/, /\bmou?ld/, /\bhair\b/, /\bhairs\b/, /\bbug/, /\bcockroach/, /\broach/, /\bspotless/, /\bhygien/, /\bgross\b/, /\bdisgust/, /\bsheets?\b/, /\btowels?\b/, /\bhousekeep/],
  },
  {
    key: 'checkin',
    label: 'Check-in experience',
    patterns: [/check[\s-]?in/, /check[\s-]?out/, /\bkey ?(box|code|card|pick)/, /\bself[\s-]check/, /\barriv/, /\bwait(ed|ing)?\b/, /\bcode\b/, /\baccess\b/, /\bluggage/, /\blate night\b/, /\bafter hours\b/],
  },
  {
    key: 'staff',
    label: 'Staff & reception',
    patterns: [/\bstaff/, /\brecep/, /\bfront desk/, /\bmanager/, /\bowner/, /\bfriendly/, /\brude/, /\bhelpful/, /\bunhelpful/, /\bwelcom/, /\bpolite/, /\bhost\b/, /\bservice\b/, /\bcustomer service/, /\bresponsive/, /\bmanagement/],
  },
  {
    key: 'noise',
    label: 'Noise',
    patterns: [/\bnois/, /\bloud/, /\bquiet/, /\bsound/, /\bthin walls?/, /\btraffic\b/, /\bparty\b/, /\bmusic\b/, /\bscream/, /\bshout/, /\bsleep/, /\bearplug/],
  },
  {
    key: 'facilities',
    label: 'Facilities',
    patterns: [/\bkitchen/, /\blift\b/, /\belevator/, /\bwifi\b/, /\bwi-fi/, /\binternet/, /\bparking/, /\blaundry/, /\bair ?con/, /\baircon/, /\b(a\/c|ac)\b/, /\bheat(er|ing)\b/, /\bfridge/, /\bmicrowave/, /\bbreakfast/, /stairs/, /\bfacilit/, /\bshared bath/, /\bcommon (area|room)/, /\bhot water/, /\bpressure\b/],
  },
  {
    key: 'location',
    label: 'Location',
    patterns: [/\blocat/, /\bwalk(ing)? distance/, /\bclose to\b/, /\bnear(by)?\b/, /\bcentral\b/, /\bstation\b/, /\btrain\b/, /\bbus\b/, /\bstadium/, /\bcbd\b/, /\bcity\b/, /\bneighbou?rhood/, /\barea\b/, /\brestaurants?\b/, /\bcafes?\b/],
  },
  {
    key: 'room',
    label: 'Room condition',
    patterns: [/\broom\b/, /\brooms\b/, /\bbed\b/, /\bbeds\b/, /\bmattress/, /\bpillow/, /\bbathroom/, /\bshower/, /\btoilet/, /\bwindow/, /\bsmall\b/, /\btiny\b/, /\bcramped/, /\bspacious/, /\bcomfort/, /\bbroken/, /\bold\b/, /\bdated\b/, /\brun[\s-]?down/, /\brenovat/, /\bcarpet/, /\bfurniture/, /\btv\b/],
  },
  {
    // Not in the brief's list, but it came up repeatedly in real reviews:
    // long-stay residents and safety concerns are an operations issue of their own.
    key: 'safety',
    label: 'Safety & other guests',
    patterns: [/\btenant/, /\bresident/, /\bdrug/, /\baddict/, /\bjunkie/, /\bdrunk/, /\bother guests/, /\bpeople (living|staying)/, /\blong[\s-]?term/, /\bunsafe/, /\bsafety/, /\bsecurity/, /\bpolice/, /\bhomeless/, /\bsketchy/, /\bdodgy/, /\bscary/, /\bthreat/, /\bsteal|stolen|theft/],
  },
  {
    key: 'value',
    label: 'Value for money',
    patterns: [/\bvalue\b/, /\bprice/, /\bcheap/, /\bexpensive/, /\boverpriced/, /\bworth\b/, /\bmoney\b/, /\bafford/, /\bcost/, /\bbudget/, /\brefund/, /\bfee\b/, /\bcharge/, /\bdeposit/, /\bbond\b/],
  },
];

// Answers people type into the box when they have nothing to say.
const EMPTY = /^(n\/?a|na|none|nothing|nothing really|nothing so far|nothing to (say|complain|report)|no complaints?|all good|everything|nil|no|-|\.+)[.!]*$/i;

export function meaningful(text) {
  if (!text) return false;
  const t = text.trim();
  return t.length > 2 && !EMPTY.test(t);
}

export function topicsIn(text) {
  if (!meaningful(text)) return [];
  const t = text.toLowerCase();
  return TOPICS.filter(topic => topic.patterns.some(p => p.test(t))).map(topic => topic.key);
}

// Booking score bands. Booking itself calls 9+ "Superb" and <5 "Poor".
export function sentimentOf(rating) {
  if (rating >= 8) return 'positive';
  if (rating < 6) return 'negative';
  return 'neutral';
}

export function classify(review) {
  return {
    sentiment: sentimentOf(review.rating),
    complaints: topicsIn(review.negative_text),
    praise: topicsIn(review.positive_text),
  };
}
