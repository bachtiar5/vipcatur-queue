class SlotCounter {
  constructor(el, slotHeightPx = 30) {
    this.el = el;
    this.slotH = Math.round(slotHeightPx);
    this.el.classList.add('slot-counter');
    this.el.style.setProperty('--slot-h', `${this.slotH}px`);
    this.signature = '';
    this.reels = [];
  }

  getSignature(str) {
    return str.replace(/\d/g, 'D');
  }

  setValue(rawValue, immediate = false) {
    const str = String(rawValue);
    const sig = this.getSignature(str);

    if (sig !== this.signature) {
      this.signature = sig;
      this.reels = [];
      const frag = document.createDocumentFragment();

      for (const ch of str) {
        if (/\d/.test(ch)) {
          const col = document.createElement('span');
          col.className = 'slot-col';
          const reel = document.createElement('span');
          reel.className = 'slot-reel no-anim';
          for (let d = 0; d <= 9; d++) {
            const cell = document.createElement('span');
            cell.className = 'slot-digit';
            cell.textContent = String(d);
            reel.appendChild(cell);
          }
          col.appendChild(reel);
          frag.appendChild(col);
          this.reels.push(reel);
        } else {
          const stat = document.createElement('span');
          stat.className = 'slot-static';
          stat.textContent = ch;
          frag.appendChild(stat);
        }
      }

      this.el.innerHTML = '';
      this.el.appendChild(frag);
      void this.el.offsetHeight;
    }

    const digits = str.match(/\d/g) || [];
    digits.forEach((digitChar, i) => {
      const reel = this.reels[i];
      if (!reel) return;
      const offset = -Number(digitChar) * this.slotH;
      if (immediate) {
        reel.classList.add('no-anim');
        reel.style.transform = `translate3d(0, ${offset}px, 0)`;
        void reel.offsetHeight;
        reel.classList.remove('no-anim');
      } else {
        reel.classList.remove('no-anim');
        reel.style.transform = `translate3d(0, ${offset}px, 0)`;
      }
    });
  }
}

window.SlotCounter = SlotCounter;
