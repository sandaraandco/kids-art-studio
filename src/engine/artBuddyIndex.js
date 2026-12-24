export const BUDDY_INTENTS = [
  {
    id: 'stay-inside',
    cardTitle: 'Color inside lines',
    target: 'lock',
    keywords: ['inside', 'line', 'lines', 'lock', 'padlock', 'stay', 'scribble', 'outside', 'spill'],
    tipTitle: 'Stay Inside the Lines',
    answer: 'Tap the Lock button so it glows gold! When it says Inside, your colors stay neatly inside the shape you tap.'
  },
  {
    id: 'bucket',
    cardTitle: 'Fill whole shape',
    target: 'bucket',
    keywords: ['bucket', 'fill', 'paint', 'splash', 'fast', 'pour', 'color'],
    tipTitle: '1-Tap Paint Bucket',
    answer: 'Tap the Paint Bucket, pick a color crayon at the bottom, and tap inside any shape to fill it in 1 second!'
  },
  {
    id: 'undo',
    cardTitle: 'Fix a mistake',
    target: 'undo',
    keywords: ['undo', 'oops', 'mistake', 'back', 'wrong', 'erase', 'fix', 'redo'],
    tipTitle: 'Magic Undo Arrow',
    answer: 'Tap the Undo arrow anytime to go back one step—even if you cleared your page!'
  },
  {
    id: 'pictures',
    cardTitle: 'Pick a new picture',
    target: 'packs',
    keywords: ['pictures', 'pack', 'packs', 'theme', 'themes', 'unicorn', 'dino', 'space', 'castle', 'ocean', 'blank', 'mandala'],
    tipTitle: 'Picture Packs',
    answer: 'Tap Pictures to explore Animals, Space, Castles, Ocean, Unicorns, Blank Paper, and Mandala!'
  },
  {
    id: 'photo',
    cardTitle: 'Turn photo into art',
    target: 'photo',
    keywords: ['photo', 'photos', 'camera', 'import', 'selfie', 'convert', 'upload', 'real'],
    tipTitle: 'Photo to Coloring Page',
    answer: 'Tap Photo to pick any real picture from your tablet and turn it into a colorable coloring sheet!'
  },
  {
    id: 'trace',
    cardTitle: 'Trace over lines',
    target: 'trace',
    keywords: ['trace', 'tracing', 'fade', 'ghost', 'transparent', 'see', 'copy'],
    tipTitle: 'Tracing Paper Mode',
    answer: 'Tap Lines 100% to fade the black lines down to 50%, 25%, or 0% so you can trace your own drawing!'
  },
  {
    id: 'outline-pen',
    cardTitle: 'Draw my own lines',
    target: 'outline',
    keywords: ['draw', 'lines', 'outline', 'pen', 'wall', 'modify', 'add', 'hat'],
    tipTitle: 'Outline Pen',
    answer: 'Tap Line Pen to draw your own black outlines that the Paint Bucket and Lock can fill inside!'
  },
  {
    id: 'stickers',
    cardTitle: 'Add stickers or stamps',
    target: 'stickers',
    keywords: ['sticker', 'stickers', 'stamp', 'stamps', 'star', 'make'],
    tipTitle: 'Stickers & Stamps',
    answer: 'Tap Stickers to place fun shapes you can move and resize, or turn your own drawing into a custom stamp!'
  },
  {
    id: 'save-gallery',
    cardTitle: 'Save my drawing',
    target: 'save',
    keywords: ['save', 'keep', 'gallery', 'lost', 'find', 'art'],
    tipTitle: 'Save to Gallery',
    answer: 'The studio saves as you draw, and tapping Save puts a copy into your Gallery forever!'
  },
  {
    id: 'print',
    cardTitle: 'Print on paper',
    target: 'print',
    keywords: ['print', 'printer', 'paper', 'sheet'],
    tipTitle: 'Print Your Art',
    answer: 'Tap Print to print either your colored masterpiece or a blank coloring sheet for real markers!'
  },
  {
    id: 'brushes',
    cardTitle: 'Magic brushes',
    target: 'glitter',
    keywords: ['brush', 'glitter', 'rainbow', 'glow', 'neon', 'crayon', 'marker', 'mandala', 'symmetry'],
    tipTitle: 'Magic Brushes',
    answer: 'Try Crayon, Rainbow, Glitter, Glow, or Mandala on the left side—and pick S, M, or L dots below them!'
  },
  {
    id: 'sound',
    cardTitle: 'Turn sound on/off',
    target: 'sound',
    keywords: ['sound', 'mute', 'quiet', 'loud', 'music', 'volume', 'noise'],
    tipTitle: 'Sound Toggle',
    answer: 'Tap Sound in the top bar anytime to mute or unmute the musical pops and sparkles.'
  }
];

const STOP_WORDS = new Set([
  'the', 'is', 'on', 'in', 'to', 'do', 'it', 'my', 'me', 'how', 'what',
  'why', 'can', 'for', 'and', 'or', 'of', 'with', 'this', 'that', 'are', 'you'
]);

export function matchBuddyQuestion(query) {
  const clean = (query || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
  if (!clean) return { matched: false };

  const tokens = clean.split(/\s+/).filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  if (!tokens.length) return { matched: false };

  let best = null;
  let bestScore = 0;

  for (const intent of BUDDY_INTENTS) {
    let score = 0;
    for (const tok of tokens) {
      let tokBest = 0;
      for (const kw of intent.keywords) {
        if (tok === kw) {
          tokBest = Math.max(tokBest, 3);
        } else if (tok.length >= 3 && (kw.startsWith(tok) || tok.startsWith(kw))) {
          tokBest = Math.max(tokBest, 1.5);
        }
      }
      score += tokBest;
    }
    if (score > bestScore) {
      bestScore = score;
      best = intent;
    }
  }

  if (best && bestScore >= 2.5) {
    return { matched: true, intent: best };
  }
  return { matched: false };
}
