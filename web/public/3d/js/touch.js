// On-screen controls for phones and tablets (a touch screen as the main pointer): a stick under the left thumb and a few
// buttons under the right one, changing with what is being done - walking, flying, driving, the airplane, the game.
// The stick is read as it is (controls.touch: x to the right, y towards the user, each -1..1) for walking, steering and
// flying; the buttons press the same keys as the keyboard does (KeyboardEvent on window), held while a finger is on them,
// or switched on and off (running). Dragging anywhere else on the picture still looks round, two fingers still zoom.
const SETS = {
  'game:foot': [['Nastoupit', 'KeyF'], ['Skok', 'Space'], ['Úder / výstřel', 'KeyG'], ['Kop', 'KeyV'], ['Pistole', 'KeyQ'], ['Běh', 'ShiftLeft', 'toggle'], ['Sednout', 'KeyC'], ['Menu', 'Escape']],
  'game:car': [['Vystoupit', 'KeyF'], ['Ruční brzda', 'Space', 'hold'], ['Menu', 'Escape']],
  'game:car:tuned': [['Vystoupit', 'KeyF'], ['Ruční brzda', 'Space', 'hold'], ['Nitro', 'ShiftLeft', 'hold'], ['Menu', 'Escape']],
  'game:plane': [['Plyn +', 'KeyE', 'hold'], ['Plyn −', 'KeyQ', 'hold'], ['Brzdy', 'Space', 'hold'], ['Vystoupit', 'KeyF'], ['Menu', 'Escape']],
  walk: [['Běh', 'ShiftLeft', 'toggle'], ['Nastoupit', 'KeyF'], ['Úder', 'KeyG'], ['Kop', 'KeyV']],
  fly: [['Nahoru', 'KeyE', 'hold'], ['Dolů', 'KeyQ', 'hold'], ['Rychle', 'ShiftLeft', 'toggle']],
  car: [['Ruční brzda', 'Space', 'hold'], ['Jede samo', 'KeyR']],
  'car:tuned': [['Ruční brzda', 'Space', 'hold'], ['Nitro', 'ShiftLeft', 'hold'], ['Jede samo', 'KeyR']],
  plane: [['Plyn +', 'KeyE', 'hold'], ['Plyn −', 'KeyQ', 'hold'], ['Brzdy', 'Space', 'hold'], ['Vystoupit', 'KeyF'], ['Znovu', 'KeyR']],
};
const KEYNAME = { Space: ' ', Escape: 'Escape', ShiftLeft: 'Shift' };

export function touchDevice() { return matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches); }

export class TouchUI {
  constructor(controls) {
    this.C = controls; const T = controls.touch = { x: 0, y: 0, on: false };
    const st = document.createElement('style'); st.textContent = `
#touchUI{position:fixed;inset:0;z-index:26;pointer-events:none;display:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
#touchUI.show{display:block}
#touchUI .stick{position:absolute;left:calc(16px + env(safe-area-inset-left));bottom:calc(20px + env(safe-area-inset-bottom));width:138px;height:138px;border-radius:50%;background:rgba(14,19,22,.32);border:1.5px solid rgba(255,255,255,.32);pointer-events:auto;touch-action:none;backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
#touchUI .knob{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;background:rgba(238,242,238,.62);box-shadow:0 2px 10px rgba(0,0,0,.35)}
#touchUI .btns{position:absolute;right:calc(12px + env(safe-area-inset-right));bottom:calc(20px + env(safe-area-inset-bottom));display:flex;flex-wrap:wrap-reverse;flex-direction:row-reverse;gap:10px;max-width:146px;pointer-events:none}
@media (orientation:landscape){#touchUI .btns{right:calc(66px + env(safe-area-inset-right));max-width:310px}}
#touchUI .tb{pointer-events:auto;touch-action:none;width:68px;height:68px;border-radius:50%;background:rgba(14,19,22,.5);color:#eef2ee;border:1.5px solid rgba(255,255,255,.38);font:600 12.5px/1.1 Barlow,system-ui,sans-serif;display:grid;place-items:center;text-align:center;padding:4px;backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px)}
#touchUI .tb.on,#touchUI .tb.down{background:rgba(141,224,191,.85);color:#0c1512;border-color:#8de0bf}
body.touching #liveBox,body.touching #hint{display:none}
@media (max-height:440px){#touchUI .stick{width:118px;height:118px}#touchUI .tb{width:58px;height:58px;font-size:11.5px}#touchUI .btns{max-width:272px}}
@media (max-width:640px){#wanted{top:auto!important;bottom:auto!important;top:184px!important;left:16px!important;right:auto!important;font-size:22px!important}#hpbar{top:214px!important;left:16px!important;right:auto!important;width:118px!important}}`;
    document.head.append(st);
    this.el = document.createElement('div'); this.el.id = 'touchUI';
    this.stick = document.createElement('div'); this.stick.className = 'stick'; this.knob = document.createElement('div'); this.knob.className = 'knob'; this.stick.append(this.knob);
    this.btns = document.createElement('div'); this.btns.className = 'btns'; this.el.append(this.stick, this.btns); document.body.append(this.el);
    this.key = null; this.held = new Set(); this.toggled = new Set(); this.pid = null;
    // the stick: from where the thumb went down, up to 50 px either way
    const move = (e) => {
      const r = this.stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R0 = r.width * 0.38;
      let dx = (e.clientX - cx) / R0, dy = (e.clientY - cy) / R0; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      this.knob.style.transform = `translate(${dx * R0}px,${dy * R0}px)`;
      const dz = 0.14, m = Math.hypot(dx, dy), k = m < dz ? 0 : (m - dz) / (1 - dz) / (m || 1); T.x = dx * k; T.y = dy * k; T.on = true;
    };
    this.stick.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pid = e.pointerId; try { this.stick.setPointerCapture(e.pointerId); } catch { /* (a synthetic event) */ } move(e); });
    this.stick.addEventListener('pointermove', (e) => { if (e.pointerId === this.pid) move(e); });
    const end = (e) => { if (e.pointerId !== this.pid) return; this.pid = null; T.x = 0; T.y = 0; T.on = false; this.knob.style.transform = ''; };
    this.stick.addEventListener('pointerup', end); this.stick.addEventListener('pointercancel', end);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  press(code, down) { window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: KEYNAME[code] || code.replace(/^Key/, '').toLowerCase(), bubbles: true })); }
  // which set of buttons: 'game:foot', 'walk', ... or null (nothing on screen)
  set(key) {
    if (key === this.key) return; this.key = key;
    for (const c of this.held) this.press(c, false); for (const c of this.toggled) this.press(c, false); this.held.clear(); this.toggled.clear();
    const T = this.C.touch; T.x = 0; T.y = 0; T.on = false; this.knob.style.transform = ''; this.pid = null;
    this.el.classList.toggle('show', !!key); document.body.classList.toggle('touching', !!key); this.btns.textContent = '';
    for (const [label, code, how] of (key && SETS[key]) || []) {
      const b = document.createElement('button'); b.className = 'tb'; b.type = 'button'; b.textContent = label; b.setAttribute('aria-label', label);
      if (how === 'toggle') b.onpointerdown = (e) => { e.preventDefault(); const on = !this.toggled.has(code); if (on) this.toggled.add(code); else this.toggled.delete(code); b.classList.toggle('on', on); this.press(code, on); };
      else if (how === 'hold') {
        b.onpointerdown = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* (a synthetic event) */ } this.held.add(code); b.classList.add('down'); this.press(code, true); };
        b.onpointerup = b.onpointercancel = () => { this.held.delete(code); b.classList.remove('down'); this.press(code, false); };
      } else b.onpointerdown = (e) => { e.preventDefault(); b.classList.add('down'); this.press(code, true); setTimeout(() => { this.press(code, false); b.classList.remove('down'); }, 140); };
      this.btns.append(b);
    }
  }
}
