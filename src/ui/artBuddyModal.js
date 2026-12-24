import { BUDDY_INTENTS, matchBuddyQuestion } from '../engine/artBuddyIndex.js';

export class ArtBuddyModal {
  constructor({ sfx }) {
    this.dialog = document.getElementById('buddyDialog');
    this.input = document.getElementById('buddySearchInput');
    this.btnAsk = document.getElementById('btnBuddyAsk');
    this.btnMic = document.getElementById('btnBuddyMic');
    this.answerBox = document.getElementById('buddyAnswerBox');
    this.answerText = document.getElementById('buddyAnswerText');
    this.btnShowMe = document.getElementById('btnBuddyShowMe');
    this.quickGrid = document.getElementById('buddyQuickGrid');

    this.spotlight = document.getElementById('buddySpotlight');
    this.ring = document.getElementById('buddyRing');
    this.callout = document.getElementById('buddyCallout');
    this.tipTitle = document.getElementById('buddyTipTitle');
    this.tipBody = document.getElementById('buddyTipBody');
    this.btnDismiss = document.getElementById('btnDismissSpotlight');

    this.sfx = sfx;
    this.activeIntent = null;
    this.bind();
  }

  bind() {
    // Only reveal Voice Mic button when browser exposes SpeechRecognition
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      this.btnMic.hidden = false;
      this.btnMic.addEventListener('click', () => {
        if (!navigator.onLine) {
          this.showUnknown('Voice mic needs internet on most tablets—tap one of the picture cards below instead!');
          return;
        }
        const rec = new SpeechRec();
        rec.lang = 'en-US';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        this.btnMic.textContent = 'Listening...';
        rec.onresult = (ev) => {
          const spoken = ev.results?.[0]?.[0]?.transcript || '';
          this.input.value = spoken;
          this.handleQuery(spoken);
        };
        rec.onerror = () => {
          this.showUnknown('Could not hear voice clearly—tap a help card or type a word!');
        };
        rec.onend = () => {
          this.btnMic.textContent = 'Speak';
        };
        rec.start();
      });
    }

    this.btnAsk.addEventListener('click', () => this.handleQuery(this.input.value));
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.handleQuery(this.input.value);
      }
    });

    this.btnShowMe.addEventListener('click', () => {
      if (this.activeIntent) {
        this.dialog.close();
        this.spotlightIntent(this.activeIntent);
      }
    });

    this.btnDismiss.addEventListener('click', () => {
      this.spotlight.hidden = true;
    });

    // Build quick picture question tiles (works 100% offline with zero reading barriers)
    this.quickGrid.innerHTML = '';
    for (const intent of BUDDY_INTENTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pick-card';
      btn.style.minBlockSize = '78px';
      btn.innerHTML = `<strong>${intent.cardTitle}</strong>`;
      btn.addEventListener('click', () => {
        this.sfx.swatchTap();
        this.dialog.close();
        this.spotlightIntent(intent);
      });
      this.quickGrid.appendChild(btn);
    }
  }

  open() {
    this.answerBox.hidden = true;
    this.dialog.showModal();
  }

  handleQuery(q) {
    const res = matchBuddyQuestion(q);
    if (!res.matched) {
      this.showUnknown("I don't know that one yet—try tapping one of the help cards below or asking Dad!");
      return;
    }
    this.sfx.sparkle();
    this.activeIntent = res.intent;
    this.answerBox.hidden = false;
    this.answerText.textContent = res.intent.answer;
    this.btnShowMe.hidden = false;
  }

  showUnknown(message) {
    this.sfx.undoBoing();
    this.activeIntent = null;
    this.answerBox.hidden = false;
    this.answerText.textContent = message;
    this.btnShowMe.hidden = true;
  }

  spotlightIntent(intent) {
    const targetEl = document.querySelector(`[data-buddy-target="${intent.target}"]`);
    if (!targetEl) return;
    targetEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });

    const r = targetEl.getBoundingClientRect();
    this.ring.style.left = `${Math.max(4, r.left - 6)}px`;
    this.ring.style.top = `${Math.max(4, r.top - 6)}px`;
    this.ring.style.width = `${r.width + 12}px`;
    this.ring.style.height = `${r.height + 12}px`;

    const calloutTop = r.bottom + 14 + 170 < window.innerHeight ? r.bottom + 14 : Math.max(12, r.top - 175);
    const calloutLeft = Math.min(window.innerWidth - 350, Math.max(12, r.left));
    this.callout.style.top = `${calloutTop}px`;
    this.callout.style.left = `${calloutLeft}px`;

    this.tipTitle.textContent = intent.tipTitle;
    this.tipBody.textContent = intent.answer;
    this.spotlight.hidden = false;

    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(intent.answer);
        utter.rate = 0.95;
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore TTS restrictions
      }
    }
  }
}
