// MOOPI's ribbon — thin lines of glass flowing across, as in the app's voice screen. They rest and breathe;
// rise and quicken when listening; swirl when thinking; pulse with the voice when speaking. One drawing for
// the voice bar under Claude's panel and for the large "Ovozli suhbat" view.
// moopiRibbon(canvas, () => 'idle' | 'listening' | 'thinking' | 'speaking', { lines, reach })
window.moopiRibbon = function (cv, getState, look) {
  const g = cv.getContext('2d');
  const LINES = (look && look.lines) || 9, REACH = (look && look.reach) || 70;
  let seen = 0;
  // A canvas loses its drawing when its size changes: it is drawn again at once, so a view that changes
  // shape (the large one gives its room to the words once there are words) does not blink.
  function size() {
    const r = cv.getBoundingClientRect(), w = Math.max(200, Math.round(r.width * 2)), h = Math.max(40, Math.round(r.height * 2));
    if (w === cv.width && h === cv.height) return;
    cv.width = w; cv.height = h;
    if (seen) paint(seen);
  }
  size();
  if (window.ResizeObserver) new ResizeObserver(size).observe(cv); else addEventListener('resize', size);
  function paint(now) {
    seen = now;
    const state = getState();
    const t = now / 1000, W = cv.width, H = cv.height, mid = H / 2;
    const light = document.body.classList.contains('vscode-light') || document.body.classList.contains('vscode-high-contrast-light');
    g.clearRect(0, 0, W, H);
    const energy = state === 'listening' ? .55 : state === 'thinking' ? .7 : state === 'speaking' ? .5 + Math.abs(Math.sin(t * 7.3)) * .35 + Math.abs(Math.sin(t * 11.1)) * .2 : .22;
    const speed = state === 'thinking' ? 2.6 : state === 'listening' ? 1.4 : state === 'speaking' ? 1.9 : .7;
    const amp = Math.min(H * .32, REACH) * energy;
    g.globalCompositeOperation = light ? 'source-over' : 'lighter';
    for (let k = 0; k < LINES; k++) {
      const ph = k / LINES, off = (ph - .5) * amp * .9;
      g.beginPath();
      for (let i = 0; i <= 160; i++) {
        const x = (i / 160) * W, u = i / 160;
        const env = Math.sin(u * Math.PI); // quiet at the edges, alive in the middle
        const y = mid + off * env + env * amp * (Math.sin(u * 6.2 + t * speed + k * .9) * .55 + Math.sin(u * 11.3 - t * speed * .8 + k * 1.7) * .3 + Math.sin(u * 2.1 + t * .6 + k) * .25);
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      const a = (light ? .35 : .25) + .55 * (1 - Math.abs(ph - .5) * 1.4);
      g.strokeStyle = light
        ? (k % 3 === 0 ? `rgba(0,122,96,${a})` : k % 3 === 1 ? `rgba(14,156,124,${a * .9})` : `rgba(0,150,125,${a * .7})`)
        : (k % 3 === 0 ? `rgba(127,245,218,${a})` : k % 3 === 1 ? `rgba(0,200,164,${a * .9})` : `rgba(0,150,125,${a * .7})`);
      g.lineWidth = k % 3 === 0 ? 2.2 : 1.3;
      g.shadowColor = light ? 'rgba(0,122,96,.35)' : 'rgba(0,200,164,.8)'; g.shadowBlur = state === 'idle' ? 4 : 12;
      g.stroke();
    }
    g.shadowBlur = 0; g.globalCompositeOperation = 'source-over';
    if (state === 'listening') { // a soft beat under the ribbon
      // An oval of light that ends inside the canvas, whatever its shape: a round one was cut off square
      // above and below wherever the ribbon is wider than it is tall.
      const pulse = (Math.sin(t * 3.2) + 1) / 2, r = W * .22;
      g.save(); g.translate(W / 2, mid); g.scale(1, Math.min(1, (H * .5) / r));
      const gl = g.createRadialGradient(0, 0, 4, 0, 0, r);
      gl.addColorStop(0, light ? `rgba(0,122,96,${.08 + pulse * .08})` : `rgba(127,245,218,${.14 + pulse * .12})`); gl.addColorStop(1, 'rgba(127,245,218,0)');
      g.fillStyle = gl; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
    }
    if (state === 'thinking') for (let k = 0; k < 3; k++) { // sparks travelling along it
      const u = ((t * .35 + k / 3) % 1), x = u * W, y = mid + Math.sin(u * 6.2 + t * speed) * amp * .5;
      g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fillStyle = light ? 'rgba(0,122,96,.9)' : 'rgba(255,255,255,.9)'; g.shadowColor = light ? '#007A60' : '#7FF5DA'; g.shadowBlur = 12; g.fill(); g.shadowBlur = 0;
    }
  }
  function draw(now) { paint(now); requestAnimationFrame(draw); }
  requestAnimationFrame(draw);
};
