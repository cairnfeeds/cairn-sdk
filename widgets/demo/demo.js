// Theme switch of the demo page: sets the theme attribute on every widget.
const order = ['auto', 'dark', 'light'];
let i = 0;
const btn = document.getElementById('theme');
btn.addEventListener('click', () => {
  i = (i + 1) % order.length;
  const t = order[i];
  btn.textContent = 'Theme: ' + t;
  document.body.classList.toggle('dark', t === 'dark');
  document.body.classList.toggle('light', t === 'light');
  for (const el of document.querySelectorAll('cairn-price, cairn-chart, cairn-feed-status, cairn-badge')) {
    if (t === 'auto') el.removeAttribute('theme');
    else el.setAttribute('theme', t);
  }
});
