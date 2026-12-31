// A small animated screen, drawn in code, that shows how to add the app to an iPhone Home Screen.
const LENGTH = 17000;
const W = 270; // the phone screen, in its own pixels
const H = 560;

const html = `
<div class="ph">
  <div class="ph-screen">
    <div class="ph-page">
      <b class="ph-word">Sincerely Aditi</b>
      <div class="ph-seg"><i></i></div>
      <div class="ph-books"><i></i><i></i><i></i><i></i></div>
      <div class="ph-safari"><i class="round"></i><i class="pill">sincerely-aditi</i><i class="round" data-k="dots"><em></em><em></em><em></em></i></div>
    </div>
    <div class="ph-pop" data-k="pop"><p data-k="share">Share<u class="s"></u></p><p>Add to Bookmarks</p><p>New Tab</p><p>All Tabs</p></div>
    <div class="ph-sheet" data-k="sheet">
      <div class="ph-head"><img src="icons/icon-180.png" alt=""><span><b>Sincerely Aditi</b>github.io</span></div>
      <div class="ph-round"><span><i></i>Copy</span><span><i></i>Bookmark</span><span><i></i>Reading</span><span><i data-k="more"><u class="v"></u></i>View More</span></div>
      <div class="ph-rows"><p>Add Bookmark to…</p><p>Add to Favourites</p><p>Find on Page</p><p data-k="row">Add to Home Screen<u class="p"></u></p></div>
    </div>
    <div class="ph-sheet ph-add" data-k="add">
      <div class="ph-bar"><span>Add to Home Screen</span><b data-k="ok">Add</b></div>
      <div class="ph-name"><img src="icons/icon-180.png" alt=""><span><b>Sincerely Aditi</b>github.io</span></div>
      <div class="ph-toggle"><span>Open as Web App</span><i></i></div>
    </div>
    <div class="ph-home" data-k="home"><div class="ph-icons"><i></i><i></i><i></i><i></i><i></i><i></i><span data-k="icon"><img src="icons/icon-180.png" alt=""><b>Sincerely Aditi</b></span></div><div class="ph-dock"><i></i><i></i><i></i><i></i></div></div>
    <div class="ph-open" data-k="open"><b class="ph-word">Sincerely Aditi</b><div class="ph-seg"><i></i></div><div class="ph-books"><i></i><i></i><i></i><i></i></div></div>
    <div class="ph-island"></div>
    <div class="ph-finger" data-k="finger"></div>
  </div>
</div>
<ol class="ph-steps"></ol>`;

export const STEPS = [
  ['Tap ••• at the bottom of Safari', 0],
  ['Tap Share', 2600],
  ['Tap View More', 5000],
  ['Tap Add to Home Screen', 7400],
  ['Tap Add', 9900],
  ['Open it from your Home Screen', 12000],
];

// Each track is [milliseconds, styles]; the pose holds between two equal entries.
const track = (node, frames, easing = 'cubic-bezier(.3, 0, .2, 1)') => {
  const list = frames.map(([t, style]) => ({ offset: t / LENGTH, easing, ...style }));
  if (list[0].offset > 0) list.unshift({ ...list[0], offset: 0 });
  if (list.at(-1).offset < 1) list.push({ ...list.at(-1), offset: 1 });
  return node.animate(list, { duration: LENGTH, iterations: Infinity });
};

export function build(host) {
  host.innerHTML = html; // fixed markup from this file
  const k = Object.fromEntries([...host.querySelectorAll('[data-k]')].map((n) => [n.dataset.k, n]));
  const steps = host.querySelector('.ph-steps');
  steps.append(...STEPS.map(([text]) => { const li = document.createElement('li'); li.textContent = text; return li; }));

  const down = { transform: 'translateY(105%)' };
  const up = { transform: 'translateY(0)' };
  const half = { transform: 'translateY(218px)' };
  const all = [
    track(k.pop, [[1900, { opacity: 0, transform: 'scale(.3)' }], [2200, { opacity: 1, transform: 'scale(1)' }], [4250, { opacity: 1, transform: 'scale(1)' }], [4450, { opacity: 0, transform: 'scale(.6)' }]]),
    track(k.sheet, [[4300, down], [4750, half], [6700, half], [7150, up], [9350, up], [9351, down]]),
    track(k.add, [[9000, down], [9450, up], [11350, up], [11700, down]]),
    track(k.home, [[11300, { opacity: 0 }], [11650, { opacity: 1 }], [16500, { opacity: 1 }], [16999, { opacity: 0 }]]),
    track(k.icon, [[11900, { opacity: 0, transform: 'scale(.2)' }], [12250, { opacity: 1, transform: 'scale(1.12)' }], [12450, { opacity: 1, transform: 'scale(1)' }]]),
    track(k.open, [[13900, { opacity: 0, transform: 'scale(.16)', borderRadius: '90px' }], [14000, { opacity: 1, transform: 'scale(.2)', borderRadius: '90px' }], [14500, { opacity: 1, transform: 'scale(1)', borderRadius: '0px' }], [16500, { opacity: 1, transform: 'scale(1)', borderRadius: '0px' }], [16999, { opacity: 0, transform: 'scale(1)', borderRadius: '0px' }]]),
  ];

  // The finger goes to where each control really is, so the drawing can change without retiming anything.
  const screen = host.querySelector('.ph-screen');
  const spot = (node, dy = 0) => {
    let x = node.offsetWidth / 2;
    let y = node.offsetHeight / 2 + dy;
    for (let n = node; n && n !== screen; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return [x, y];
  };
  const taps = [[1700, spot(k.dots)], [4100, spot(k.share)], [6500, spot(k.more, 218)], [8900, spot(k.row)], [11200, spot(k.ok)], [13700, spot(k.icon.querySelector('img'))]];
  const at = ([x, y], scale, opacity) => ({ transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity });
  const path = [[0, at([W * 0.55, H * 0.7], 1.5, 0)], [600, at([W * 0.55, H * 0.7], 1.5, 0)]];
  taps.forEach(([t, p], i) => {
    path.push([t - 500, at(p, 1.25, 1)], [t, at(p, 0.8, 1)], [t + 200, at(p, 1.25, 1)]);
    path.push(i === taps.length - 1 ? [t + 500, at(p, 1.5, 0)] : [t + 700, at(p, 1.25, 1)]);
  });
  all.push(track(k.finger, path));
  [k.dots, k.share, k.more, k.row, k.ok].forEach((n, i) => {
    const t = taps[i][0];
    const plain = getComputedStyle(n).backgroundColor;
    all.push(track(n, [[t - 60, { backgroundColor: plain }], [t, { backgroundColor: n === k.ok ? '#0057c2' : '#ff9dbd' }], [t + 320, { backgroundColor: plain }]]));
  });
  [...steps.children].forEach((li, i) => {
    const from = STEPS[i][1];
    const to = STEPS[i + 1]?.[1] ?? LENGTH - 300;
    const off = { opacity: 0, transform: 'translateY(6px)' };
    const on = { opacity: 1, transform: 'none' };
    all.push(track(li, i ? [[from, off], [from + 220, on], [to - 160, on], [to, { opacity: 0, transform: 'translateY(-6px)' }]] : [[0, on], [to - 160, on], [to, { opacity: 0, transform: 'translateY(-6px)' }]]));
  });
  return all;
}

export function play(host) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  host.classList.toggle('still', still);
  const all = build(host);
  if (still) { all.forEach((a) => a.cancel()); return () => host.replaceChildren(); }
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'text-btn';
  toggle.textContent = 'Pause';
  toggle.onclick = () => {
    const paused = all[0].playState === 'paused';
    all.forEach((a) => (paused ? a.play() : a.pause()));
    toggle.textContent = paused ? 'Pause' : 'Play';
  };
  host.append(toggle);
  return () => { all.forEach((a) => a.cancel()); host.replaceChildren(); };
}

export function seek(all, ms) { all.forEach((a) => { a.pause(); a.currentTime = ms; }); }
export { LENGTH };
