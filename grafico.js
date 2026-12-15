// Gráfico de linha do menor preço ao longo do tempo, com média dos 90 dias tracejada e dica ao passar o dedo/mouse.
const brl = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataCurta = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

export function desenharGrafico(el, historico, media, rotulo = 'Histórico do menor preço') {
  el.innerHTML = '';
  const pts = (historico || []).map(([t, p]) => ({ t: new Date(t), p })).filter((x) => x.p);
  if (pts.length < 2) { el.innerHTML = '<p class="dica">O gráfico aparece depois de algumas checagens.</p>'; return; }
  // Linha em degraus: o preço vale até a próxima leitura; estende até agora.
  const fim = new Date();
  const W = 640, H = 220, m = { e: 64, d: 12, t: 12, b: 26 };
  const t0 = +pts[0].t, t1 = Math.max(+fim, +pts.at(-1).t + 1);
  let min = Math.min(...pts.map((x) => x.p)), max = Math.max(...pts.map((x) => x.p));
  if (media) { min = Math.min(min, media); max = Math.max(max, media); }
  const folga = (max - min) * 0.12 || max * 0.05;
  min -= folga; max += folga;
  const x = (t) => m.e + ((t - t0) / (t1 - t0)) * (W - m.e - m.d);
  const y = (p) => m.t + (1 - (p - min) / (max - min)) * (H - m.t - m.b);

  let d = `M${x(+pts[0].t)},${y(pts[0].p)}`;
  for (let i = 1; i < pts.length; i++) d += `H${x(+pts[i].t)}V${y(pts[i].p)}`;
  d += `H${x(t1)}`;

  const ticksY = [0, 1, 2, 3].map((i) => min + folga + ((max - min - 2 * folga) * i) / 3);
  const ticksX = [0, 1, 2, 3].map((i) => new Date(t0 + ((t1 - t0) * i) / 3));
  const NS = 'http://www.w3.org/2000/svg';
  el.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${rotulo}">
      <g class="grade">${ticksY.map((v) => `<line x1="${m.e}" x2="${W - m.d}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}</g>
      <g class="eixo">
        ${ticksY.map((v) => `<text x="${m.e - 6}" y="${y(v) + 4}" text-anchor="end">${brl(v).replace(/,\d\d$/, '')}</text>`).join('')}
        ${ticksX.map((t, i) => `<text x="${x(+t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 3 ? 'end' : 'middle'}">${dataCurta(t)}</text>`).join('')}
      </g>
      ${media ? `<line class="media" x1="${m.e}" x2="${W - m.d}" y1="${y(media)}" y2="${y(media)}"/>
        <text class="media-rot" x="${W - m.d}" y="${y(media) - 5}" text-anchor="end">média 90 dias ${brl(media)}</text>` : ''}
      <path class="linha-preco" d="${d}"/>
      <line class="cursor" y1="${m.t}" y2="${H - m.b}" visibility="hidden"/>
      <circle class="ponto" r="5" visibility="hidden"/>
      <rect class="alvo" x="${m.e}" y="0" width="${W - m.e - m.d}" height="${H}" fill="transparent"/>
    </svg>`;
  const svg = el.querySelector('svg');
  const cursor = svg.querySelector('.cursor'), ponto = svg.querySelector('.ponto');
  const dica = document.createElement('div');
  dica.className = 'dica-graf'; dica.hidden = true; el.append(dica);
  const mover = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const t = t0 + ((px - m.e) / (W - m.e - m.d)) * (t1 - t0);
    let atual = pts[0];
    for (const p of pts) if (+p.t <= t) atual = p;
    const cx = x(Math.min(Math.max(t, t0), t1));
    cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx); cursor.setAttribute('visibility', 'visible');
    ponto.setAttribute('cx', cx); ponto.setAttribute('cy', y(atual.p)); ponto.setAttribute('visibility', 'visible');
    dica.hidden = false;
    dica.innerHTML = `<b>${brl(atual.p)}</b><br>${new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}`;
    const left = (cx / W) * r.width;
    dica.style.left = Math.min(Math.max(left - 50, 0), r.width - 120) + 'px';
    dica.style.top = '0px';
  };
  const sair = () => { cursor.setAttribute('visibility', 'hidden'); ponto.setAttribute('visibility', 'hidden'); dica.hidden = true; };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', sair);
}
