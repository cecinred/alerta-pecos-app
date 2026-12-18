import { config, salvarConfig, lerArquivo, alterarArquivo, checarAgora, ultimaExecucao } from './github.js';
import { desenharGrafico } from './grafico.js';

const $ = (s, el = document) => el.querySelector(s);
const brl = (n) => n == null ? '—' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const quandoFoi = (iso) => {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 2) return 'agora há pouco';
  if (min < 60) return `há ${min} min`;
  if (min < 60 * 24) return `há ${Math.round(min / 60)} h`;
  return new Date(iso).toLocaleDateString('pt-BR');
};
const NIVEL = { abaixo: 'Abaixo da média', media: 'Na média', acima: 'Muito acima da média', novo: 'Juntando histórico', 'sem-preco': 'Sem preço' };
const NOMES_LOJA = { kabum: 'Kabum', pichau: 'Pichau', amazon: 'Amazon', mercadolivre: 'Mercado Livre', shopee: 'Shopee' };
const nomeLoja = (id) => NOMES_LOJA[id] || String(id).replace(/^outra:/, '');

function aviso(txt, ms = 3500) {
  const a = $('#aviso'); a.textContent = txt; a.classList.add('mostrar');
  clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.remove('mostrar'), ms);
}

const estado = { produtos: [], montagens: [], resumo: {}, lojas: {} };
const CATEGORIAS = ['Processador', 'Placa-mãe', 'Memória RAM', 'Placa de vídeo', 'SSD / HD', 'Fonte', 'Gabinete', 'Cooler / Water cooler', 'Ventoinhas', 'Monitor', 'Periféricos', 'Outro'];
const ordemCat = (c) => { const i = CATEGORIAS.indexOf(c); return i < 0 ? 99 : i; };

// ---------- Abas ----------
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.aba)));
function abrirAba(nome) {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === nome));
  for (const s of ['lista', 'montagens', 'alertas', 'ajustes']) $(`#aba-${s}`).hidden = s !== nome;
  if (nome === 'alertas') carregarAlertas();
  if (nome === 'montagens') desenharMontagens();
}

// ---------- Carregar e desenhar a lista ----------
async function carregar() {
  if (!config().token) { abrirAba('ajustes'); return; }
  try {
    const [p, r, l] = await Promise.all([
      lerArquivo('produtos.json', { produtos: [] }), lerArquivo('resumo.json', { produtos: {} }), lerArquivo('lojas.json', {}),
    ]);
    estado.produtos = p.dados.produtos || [];
    estado.montagens = p.dados.montagens || [];
    estado.resumo = r.dados.produtos || {};
    estado.lojas = l.dados || {};
    desenhar();
    if (!$('#aba-montagens').hidden) desenharMontagens();
  } catch (e) { aviso(e.message, 6000); }
}

function nomeDe(p) { return p.nome || estado.resumo[p.id]?.nomeSugerido || 'Produto sem nome'; }

function desenhar() {
  const sel = $('#novo-grupo');
  sel.innerHTML = '<option value="">— produto novo —</option>' +
    estado.produtos.map((p) => `<option value="${p.id}">${esc(nomeDe(p)).slice(0, 60)}</option>`).join('');

  $('#status-lojas').innerHTML = Object.entries(estado.lojas).map(([id, e]) =>
    `<span title="${e.modo === 'pc' ? 'A loja bloqueia a nuvem; preencha os preços à mão. A nuvem tenta de novo a cada 12 horas.' : 'Checando sozinho pela nuvem'}">${esc(nomeLoja(id))}: ${e.modo !== 'pc' ? 'automático' : LOJAS_A_MAO.includes(id) ? 'à mão' : 'bloqueada'}</span>`).join('');

  desenharChecarMao();
  const lista = $('#lista');
  if (!estado.produtos.length) { lista.innerHTML = '<p class="vazio">Nenhum produto ainda. Cole um link acima.</p>'; return; }
  const ordem = { abaixo: 0, media: 1, novo: 2, acima: 3, 'sem-preco': 4 };
  const prods = [...estado.produtos].sort((a, b) =>
    (ordem[estado.resumo[a.id]?.nivel] ?? 5) - (ordem[estado.resumo[b.id]?.nivel] ?? 5));
  lista.innerHTML = prods.map((p) => {
    const r = estado.resumo[p.id] || {};
    const nivel = r.nivel || (r.melhor ? 'novo' : null);
    const lojas = (r.links || []).map((l) => `${esc(nomeLoja(l.loja))} ${l.preco ? brl(l.preco) : LOJAS_A_MAO.includes(l.loja) && estado.lojas[l.loja]?.modo === 'pc' ? 'preencher à mão' : (l.erro ? 'erro' : '…')}${l.confiavel === false ? ' (não confiável)' : ''}`).join(' · ');
    return `<article class="cartao produto" data-id="${p.id}" tabindex="0">
      ${r.imagem ? `<img src="${esc(r.imagem)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<div class="sem-img">sem foto</div>'}
      <div>
        ${p.categoria ? `<span class="categoria">${esc(p.categoria)}</span>` : ''}
        <h3>${esc(nomeDe(p))}${p.pausado ? ' (pausado)' : ''}</h3>
        ${r.melhor ? `<div class="preco">${brl(r.melhor.preco)}</div><div class="loja-min">mais barato na ${esc(nomeLoja(r.melhor.loja))}</div>` : `<div class="loja-min">${r.atualizadoEm ? 'Sem preço válido no momento' : 'Aguardando a primeira checagem…'}</div>`}
        ${nivel ? `<div class="selo ${nivel}">${NIVEL[nivel]}${r.menorDoPeriodo ? ' · menor dos 90 dias' : ''}</div>` : ''}
        ${lojas ? `<div class="mini-lojas">${lojas}</div>` : ''}
      </div>
    </article>`;
  }).join('');
  lista.querySelectorAll('.produto').forEach((el) => {
    el.addEventListener('click', () => abrirDetalhe(el.dataset.id));
    el.addEventListener('keydown', (e) => e.key === 'Enter' && abrirDetalhe(el.dataset.id));
  });
}

// ---------- Checar à mão (lojas que bloqueiam a leitura automática) ----------
const LOJAS_A_MAO = ['pichau']; // só a Pichau é preenchida à mão
function linksAMao() {
  const out = [];
  for (const p of estado.produtos) {
    if (p.pausado) continue;
    for (const { url } of p.links) {
      const l = (estado.resumo[p.id]?.links || []).find((x) => x.url === url) || {};
      const loja = l.loja || lojaPorHost(url);
      if (LOJAS_A_MAO.includes(loja) && estado.lojas[loja]?.modo === 'pc') out.push({ p, url, loja, l });
    }
  }
  return out;
}
const lojaPorHost = (url) => { try { const h = new URL(url).hostname; return /pichau/.test(h) ? 'pichau' : /kabum/.test(h) ? 'kabum' : /amazon/.test(h) ? 'amazon' : /mercadoli/.test(h) ? 'mercadolivre' : /shopee/.test(h) ? 'shopee' : 'outra:' + h.replace(/^www\./, ''); } catch { return ''; } };
const numBR = (v) => { const s = String(v || '').replace(/[^\d,.]/g, ''); if (!s) return null; const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
const fmtCampo = (n) => n == null ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Um link some da janela depois de atualizado; volta a aparecer depois de 20 horas.
const PRAZO_MAO_MS = 20 * 3600e3;
const salvosAgora = () => JSON.parse(localStorage.getItem('salvosMao') || '{}');
function emDia(x) {
  const t = Math.max(Date.parse(x.l.ultimaLeitura || 0) || 0, salvosAgora()[x.url] || 0);
  return Date.now() - t < PRAZO_MAO_MS;
}
let mostrarTodosMao = false;

function desenharChecarMao() {
  const el = $('#checar-mao');
  const todos = linksAMao();
  if (!todos.length) { el.innerHTML = ''; return; }
  const itens = mostrarTodosMao ? todos : todos.filter((x) => !emDia(x));
  if (!itens.length) {
    el.innerHTML = `<div class="janela janela-min"><div class="barra">Checar à mão: tudo em dia
      <span class="botoes-janela"><button type="button" class="mini" id="mao-mostrar" aria-label="Mostrar">□</button></span></div></div>`;
    $('#mao-mostrar').onclick = () => { mostrarTodosMao = true; desenharChecarMao(); };
    return;
  }
  el.innerHTML = `<div class="janela" id="janela-mao">
    <div class="barra">Checar à mão (${itens.length})<span class="botoes-janela"><button type="button" class="mini" id="mao-min" aria-label="Minimizar">_</button></span></div>
    <div class="conteudo">
      <p class="dica" style="margin:0 0 10px">Estas lojas não deixam a leitura automática. Abra o link, veja o preço e preencha aqui.</p>
      ${itens.map((x, k) => `<div class="item-mao" data-k="${k}">
        <div class="item-mao-topo"><b>${esc(nomeLoja(x.loja))}</b> · ${esc(nomeDe(x.p))}
          <span class="obs">${x.l.preco ? `atual ${brl(x.l.preco)} · ` : ''}atualizado ${quandoFoi(estado.resumo[x.p.id]?.atualizadoEm && x.l.preco ? estado.resumo[x.p.id].atualizadoEm : null)}</span></div>
        <div class="linha item-mao-campos">
          <a class="botao-link" href="${esc(x.url)}" target="_blank" rel="noopener">Abrir página</a>
          <label>À vista <input inputmode="decimal" data-avista placeholder="0,00" value="${fmtCampo(x.l.preco)}"></label>
          <label>A prazo <input inputmode="decimal" data-prazo placeholder="0,00"></label>
        </div>
        <div class="linha" style="margin-top:6px">
          <label class="check"><input type="checkbox" data-esgotado> Sem estoque</label>
          <button type="button" data-salvar-mao>Salvar</button>
        </div>
      </div>`).join('')}
    </div></div>`;
  $('#mao-min').onclick = () => { mostrarTodosMao = false; localStorage.setItem('salvosMao', JSON.stringify({ ...salvosAgora(), ...Object.fromEntries(itens.map((x) => [x.url, Date.now()])) })); desenharChecarMao(); };
  el.querySelectorAll('.item-mao').forEach((div) => {
    const x = itens[+div.dataset.k];
    $('[data-salvar-mao]', div).onclick = async (ev) => {
      const esgotado = $('[data-esgotado]', div).checked;
      const preco = numBR($('[data-avista]', div).value);
      const precoParcelado = numBR($('[data-prazo]', div).value);
      if (!esgotado && !preco) return aviso('Preencha o preço à vista (ou marque "Sem estoque").');
      ev.target.disabled = true;
      try {
        await alterarArquivo('manual.json', [], (fila) => {
          (fila ||= []).push({ id: novoId(), produtoId: x.p.id, url: x.url, preco: esgotado ? null : preco, precoParcelado: esgotado ? null : precoParcelado, disponivel: !esgotado, quando: new Date().toISOString() });
          return fila;
        }, 'Preço preenchido à mão');
        await checarAgora('', true).catch(() => {});
        aviso('Salvo! O histórico e os alertas atualizam em 1 ou 2 minutos.');
        localStorage.setItem('salvosMao', JSON.stringify({ ...salvosAgora(), [x.url]: Date.now() }));
        mostrarTodosMao = false;
        desenharChecarMao();
      } catch (e) { aviso(e.message); ev.target.disabled = false; }
    };
  });
}

// ---------- Adicionar link ----------
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function limparLink(url) {
  const u = url.trim();
  const m = u.match(/amazon\.com\.br\/.*?\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
  if (m) return `https://www.amazon.com.br/dp/${m[1].toUpperCase()}`;
  try { const x = new URL(u); if (!/shopee|mercadoli/.test(x.hostname)) x.search = ''; x.hash = ''; return x.toString(); } catch { return u; }
}

$('#form-novo').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const url = limparLink($('#novo-link').value);
  const grupo = $('#novo-grupo').value;
  const botao = ev.submitter; botao.disabled = true;
  try {
    let alvo = grupo;
    await alterarArquivo('produtos.json', { produtos: [] }, (d) => {
      d.produtos ||= [];
      if (d.produtos.some((p) => p.links.some((l) => l.url === url))) throw new Error('Esse link já está na lista.');
      const agora = new Date().toISOString();
      if (grupo) d.produtos.find((p) => p.id === grupo)?.links.push({ url, adicionadoEm: agora });
      else { alvo = novoId(); d.produtos.push({ id: alvo, nome: '', criadoEm: agora, links: [{ url, adicionadoEm: agora }] }); }
      return d;
    }, 'Adiciona link pelo app');
    $('#novo-link').value = '';
    aviso('Adicionado! Já pedi pra checar o preço (leva uns 2 minutos).');
    await checarAgora(alvo).catch(() => {});
    await carregar();
  } catch (e) { aviso(e.message, 5000); }
  finally { botao.disabled = false; }
});

// ---------- Detalhe ----------
async function abrirDetalhe(id) {
  const dlg = $('#detalhe');
  const p = estado.produtos.find((x) => x.id === id);
  dlg.innerHTML = '<p>Carregando…</p>'; dlg.showModal();
  const { dados: reg } = await lerArquivo(`precos/${id}.json`, { links: {} }).catch(() => ({ dados: { links: {} } }));
  const c = reg.classificacao || {};
  const linhas = p.links.map(({ url }) => {
    const l = reg.links?.[url] || {};
    const melhor = reg.melhor?.url === url;
    const obs = [];
    if (l.confiavel === false) obs.push('não conta: ' + (l.motivo || 'vendedor não confiável'));
    if (l.disponivel === false) obs.push('sem estoque');
    if (l.lojaOficial) obs.push('loja oficial');
    if (l.reputacao) obs.push(l.reputacao);
    if (l.vendedor && !['Kabum', 'Pichau'].includes(l.vendedor)) obs.push('vendido por ' + l.vendedor);
    if (l.erro) obs.push(LOJAS_A_MAO.includes(l.loja) && estado.lojas[l.loja]?.modo === 'pc' ? 'a loja bloqueia a leitura automática; preencha à mão na lista' : 'erro: ' + l.erro);
    obs.push(`atualizado ${quandoFoi(l.ultimaLeitura || l.ultimaTentativa)}${l.origem === 'manual' ? ' à mão' : l.origem === 'pc' ? ' pelo PC' : ''}`);
    return `<tr class="${melhor ? 'melhor' : ''}">
      <td><a href="${esc(url)}" target="_blank" rel="noopener">${esc(nomeLoja(l.loja || lojaDoHost(url)))}</a>${melhor ? ' <b class="tag">mais barato</b>' : ''}<span class="obs">${esc(obs.join(' · '))}</span></td>
      <td class="num">${brl(l.preco)}${l.precoParcelado ? `<span class="obs">${brl(l.precoParcelado)} a prazo</span>` : ''}</td>
      <td><button class="perigo" data-remover="${esc(url)}" aria-label="Remover link">×</button></td></tr>`;
  }).join('');
  dlg.innerHTML = `
    <form method="dialog">
      <h2>${esc(nomeDe(p))}</h2><button aria-label="Fechar">×</button>
    </form>
    ${reg.melhor ? `<p style="margin:8px 0 0"><span class="preco">${brl(reg.melhor.preco)}</span> na ${esc(nomeLoja(reg.melhor.loja))}<br>
      ${c.nivel ? `<span class="selo ${c.nivel}">${NIVEL[c.nivel]}</span>` : ''}
      ${c.media ? `<span class="obs">Média 90 dias ${brl(c.media)} · mínimo ${brl(c.minimo)} · máximo ${brl(c.maximo)}</span>` : ''}</p>` : ''}
    <div class="grafico" id="graf"></div>
    <table class="tabela"><thead><tr><th>Loja</th><th class="num">Preço à vista</th><th></th></tr></thead><tbody>${linhas}</tbody></table>
    <label>Nome <input id="det-nome" value="${esc(p.nome || reg.nomeSugerido || '')}"></label>
    <label>Categoria <select id="det-cat" style="display:block;width:100%;margin-top:4px">
      <option value="">—</option>${CATEGORIAS.map((c) => `<option ${p.categoria === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <div class="linha" style="margin:8px 12px 0">
      <select id="det-montagem"><option value="">Adicionar à montagem…</option>
        ${estado.montagens.map((m) => `<option value="${m.id}" ${m.itens.some((i) => i.produtoId === id) ? 'disabled' : ''}>${esc(m.nome)}${m.itens.some((i) => i.produtoId === id) ? ' (já está)' : ''}</option>`).join('')}</select>
      <button id="det-add-montagem" class="secundario">Adicionar</button>
    </div>
    <div class="acoes">
      <button id="det-salvar">Salvar</button>
      <button id="det-checar" class="secundario">Atualizar agora</button>
      <button id="det-pausar" class="secundario">${p.pausado ? 'Voltar a checar' : 'Pausar'}</button>
      <button id="det-apagar" class="perigo">Apagar produto</button>
    </div>
    <details><summary class="dica">Ver histórico em tabela</summary>
      <table class="tabela"><thead><tr><th>Quando</th><th class="num">Menor preço</th></tr></thead><tbody>
      ${(reg.melhorHistorico || []).slice(-60).reverse().map(([t, v]) => `<tr><td>${new Date(t).toLocaleString('pt-BR')}</td><td class="num">${brl(v)}</td></tr>`).join('')}
      </tbody></table></details>`;
  desenharGrafico($('#graf', dlg), reg.melhorHistorico, c.media);

  const mudarProduto = async (fn, msg) => {
    await alterarArquivo('produtos.json', { produtos: [] }, (d) => { const x = d.produtos.find((q) => q.id === id); if (x) fn(x, d); return d; }, msg);
  };
  $('#det-salvar', dlg).onclick = async () => {
    await mudarProduto((x) => { x.nome = $('#det-nome', dlg).value.trim(); x.categoria = $('#det-cat', dlg).value || undefined; }, 'Edita produto');
    aviso('Salvo.'); dlg.close(); carregar();
  };
  $('#det-add-montagem', dlg).onclick = async () => {
    const mid = $('#det-montagem', dlg).value;
    if (!mid) return aviso('Escolha uma montagem (crie na aba Montagens).');
    await mudarMontagem(mid, (m) => { if (!m.itens.some((i) => i.produtoId === id)) m.itens.push({ produtoId: id, qtd: 1 }); });
    aviso('Adicionado à montagem.'); dlg.close(); carregar();
  };
  $('#det-checar', dlg).onclick = async () => { try { await checarAgora(id); aviso('Pedido enviado! Em uns 2 minutos o preço atualiza.'); } catch (e) { aviso(e.message); } };
  $('#det-pausar', dlg).onclick = async () => { await mudarProduto((x) => { x.pausado = !x.pausado; }, 'Pausa/retoma produto'); dlg.close(); carregar(); };
  $('#det-apagar', dlg).onclick = async () => {
    if (!confirm('Apagar este produto e parar de acompanhar?')) return;
    await alterarArquivo('produtos.json', { produtos: [] }, (d) => {
      d.produtos = d.produtos.filter((q) => q.id !== id);
      for (const m of d.montagens || []) m.itens = m.itens.filter((i) => i.produtoId !== id);
      return d;
    }, 'Apaga produto');
    dlg.close(); carregar();
  };
  dlg.querySelectorAll('[data-remover]').forEach((b) => b.onclick = async () => {
    const url = b.dataset.remover;
    if (!confirm('Tirar esta loja do produto?')) return;
    await mudarProduto((x, d) => { x.links = x.links.filter((l) => l.url !== url); if (!x.links.length) d.produtos = d.produtos.filter((q) => q.id !== id); }, 'Remove link');
    dlg.close(); carregar();
  });
}
const lojaDoHost = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

// ---------- Montagens (tipo "Monte seu PC") ----------
async function mudarMontagem(mid, fn, msg = 'Edita montagem') {
  await alterarArquivo('produtos.json', { produtos: [] }, (d) => {
    const m = (d.montagens || []).find((x) => x.id === mid);
    if (m) fn(m, d);
    return d;
  }, msg);
}

/** Calcula o total de uma montagem com a loja mais barata de cada peça, e quanto daria comprando tudo numa loja só. */
function calcularMontagem(m) {
  const itens = m.itens.map((i) => {
    const p = estado.produtos.find((x) => x.id === i.produtoId);
    const r = estado.resumo[i.produtoId] || {};
    return { ...i, produto: p, resumo: r, preco: r.melhor?.preco ?? null };
  }).filter((i) => i.produto).sort((a, b) => ordemCat(a.produto.categoria) - ordemCat(b.produto.categoria));
  const total = itens.reduce((s, i) => s + (i.preco || 0) * i.qtd, 0);
  const semPreco = itens.filter((i) => !i.preco).length;
  // Totais por loja (só quando a loja tem todas as peças com preço válido).
  const lojas = new Set(itens.flatMap((i) => (i.resumo.links || []).map((l) => l.loja)));
  const porLoja = [];
  for (const loja of lojas) {
    let soma = 0, ok = true;
    for (const i of itens) {
      const ls = (i.resumo.links || []).filter((l) => l.loja === loja && l.preco && l.confiavel && l.disponivel);
      if (!ls.length) { ok = false; break; }
      soma += Math.min(...ls.map((l) => l.preco)) * i.qtd;
    }
    if (ok && itens.length) porLoja.push({ loja, soma });
  }
  porLoja.sort((a, b) => a.soma - b.soma);
  return { itens, total, semPreco, porLoja };
}

function desenharMontagens() {
  const el = $('#montagens');
  if (!estado.montagens.length) { el.innerHTML = '<p class="vazio">Nenhuma montagem ainda. Crie uma acima e adicione peças pela tela de cada produto (ou por aqui).</p>'; return; }
  el.innerHTML = estado.montagens.map((m) => {
    const c = calcularMontagem(m);
    return `<article class="cartao" data-montagem="${m.id}" tabindex="0" style="cursor:pointer">
      <h3 style="margin:0 24px 4px 0">${esc(m.nome)}</h3>
      <div class="montagem-total">${brl(c.total)}</div>
      <div class="loja-min">${c.itens.length} peça(s)${c.semPreco ? ` · ${c.semPreco} sem preço ainda` : ''}</div>
      ${c.porLoja[0] ? `<p class="resumo-lojas">Tudo numa loja só: ${esc(nomeLoja(c.porLoja[0].loja))} ${brl(c.porLoja[0].soma)}</p>` : ''}
    </article>`;
  }).join('');
  el.querySelectorAll('[data-montagem]').forEach((a) => {
    a.addEventListener('click', () => abrirMontagem(a.dataset.montagem));
    a.addEventListener('keydown', (e) => e.key === 'Enter' && abrirMontagem(a.dataset.montagem));
  });
}

$('#form-montagem').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const nome = $('#nova-montagem').value.trim();
  if (!nome) return;
  ev.submitter.disabled = true;
  try {
    await alterarArquivo('produtos.json', { produtos: [] }, (d) => {
      (d.montagens ||= []).push({ id: novoId(), nome, criadoEm: new Date().toISOString(), itens: [] });
      return d;
    }, 'Cria montagem');
    $('#nova-montagem').value = '';
    await carregar();
  } catch (e) { aviso(e.message); }
  finally { ev.submitter.disabled = false; }
});

/** Soma o histórico do menor preço de cada peça (só nos momentos em que todas têm preço). */
function historicoTotal(hists, qtds) {
  const tempos = [...new Set(hists.flatMap((h) => h.map(([t]) => t)))].sort();
  const idx = hists.map(() => -1);
  const serie = [];
  for (const t of tempos) {
    let soma = 0, ok = true;
    hists.forEach((h, k) => {
      while (idx[k] + 1 < h.length && h[idx[k] + 1][0] <= t) idx[k]++;
      if (idx[k] < 0) ok = false; else soma += h[idx[k]][1] * qtds[k];
    });
    if (ok) serie.push([t, Math.round(soma * 100) / 100]);
  }
  return serie;
}

async function abrirMontagem(mid) {
  const m = estado.montagens.find((x) => x.id === mid);
  if (!m) return;
  const dlg = $('#detalhe');
  const c = calcularMontagem(m);
  const foraDaMontagem = estado.produtos.filter((p) => !m.itens.some((i) => i.produtoId === p.id));
  dlg.innerHTML = `
    <form method="dialog">
      <h2>${esc(m.nome)}</h2><button aria-label="Fechar">×</button>
    </form>
    <div class="montagem-total" style="margin:12px 12px 0">${brl(c.total)}</div>
    <div class="loja-min" style="margin:0 12px">somando a loja mais barata de cada peça${c.semPreco ? ` · ${c.semPreco} peça(s) ainda sem preço` : ''}</div>
    ${c.porLoja.length ? `<p class="resumo-lojas" style="margin:4px 12px 0">Comprando tudo numa loja só: ${c.porLoja.map((x) => `${esc(nomeLoja(x.loja))} ${brl(x.soma)}`).join(' · ')}</p>` : ''}
    <div class="grafico" id="graf-montagem"><p class="dica">Carregando histórico…</p></div>
    <table class="tabela">
      <thead><tr><th>Peça</th><th>Qtd</th><th class="num">Preço</th><th></th></tr></thead>
      <tbody>${c.itens.map((i) => `<tr>
        <td>${i.produto.categoria ? `<span class="categoria">${esc(i.produto.categoria)}</span>` : ''}<a href="#" data-produto="${i.produtoId}">${esc(nomeDe(i.produto))}</a>
          <span class="obs">${i.resumo.melhor ? `na ${esc(nomeLoja(i.resumo.melhor.loja))}` : 'sem preço ainda'}${i.resumo.nivel && NIVEL[i.resumo.nivel] ? ` · ${NIVEL[i.resumo.nivel]}` : ''}</span></td>
        <td><input type="number" min="1" max="16" value="${i.qtd}" data-qtd="${i.produtoId}" aria-label="Quantidade"></td>
        <td class="num">${brl(i.preco != null ? i.preco * i.qtd : null)}</td>
        <td><button class="perigo" data-tirar="${i.produtoId}" aria-label="Tirar da montagem">×</button></td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="2">Total</td><td class="num">${brl(c.total)}</td><td></td></tr></tfoot>
    </table>
    ${foraDaMontagem.length ? `<div class="linha" style="margin:0 12px"><select id="mont-add"><option value="">Adicionar peça da lista…</option>
      ${foraDaMontagem.map((p) => `<option value="${p.id}">${esc((p.categoria ? p.categoria + ' · ' : '') + nomeDe(p)).slice(0, 80)}</option>`).join('')}</select>
      <button id="mont-add-btn" class="secundario">Adicionar</button></div>` : '<p class="dica" style="margin:0 12px">Para adicionar mais peças, cole os links na aba Lista primeiro.</p>'}
    <div class="acoes">
      <button id="mont-renomear" class="secundario">Renomear</button>
      <button id="mont-apagar" class="perigo">Apagar montagem</button>
    </div>`;
  if (!dlg.open) dlg.showModal();

  const recarregar = async () => { await carregar(); abrirMontagem(mid); };
  dlg.querySelectorAll('[data-produto]').forEach((a) => a.onclick = (e) => { e.preventDefault(); abrirDetalhe(a.dataset.produto); });
  dlg.querySelectorAll('[data-qtd]').forEach((inp) => inp.onchange = async () => {
    const q = Math.max(1, Math.min(16, parseInt(inp.value, 10) || 1));
    await mudarMontagem(mid, (mm) => { const it = mm.itens.find((i) => i.produtoId === inp.dataset.qtd); if (it) it.qtd = q; });
    recarregar();
  });
  dlg.querySelectorAll('[data-tirar]').forEach((b) => b.onclick = async () => {
    await mudarMontagem(mid, (mm) => { mm.itens = mm.itens.filter((i) => i.produtoId !== b.dataset.tirar); });
    recarregar();
  });
  const addBtn = $('#mont-add-btn', dlg);
  if (addBtn) addBtn.onclick = async () => {
    const pid = $('#mont-add', dlg).value;
    if (!pid) return;
    await mudarMontagem(mid, (mm) => { if (!mm.itens.some((i) => i.produtoId === pid)) mm.itens.push({ produtoId: pid, qtd: 1 }); });
    recarregar();
  };
  $('#mont-renomear', dlg).onclick = async () => {
    const nome = prompt('Novo nome da montagem:', m.nome);
    if (!nome?.trim()) return;
    await mudarMontagem(mid, (mm) => { mm.nome = nome.trim(); });
    recarregar();
  };
  $('#mont-apagar', dlg).onclick = async () => {
    if (!confirm('Apagar esta montagem? (As peças continuam na sua lista.)')) return;
    await alterarArquivo('produtos.json', { produtos: [] }, (d) => { d.montagens = (d.montagens || []).filter((x) => x.id !== mid); return d; }, 'Apaga montagem');
    dlg.close(); carregar();
  };

  // Histórico do total
  try {
    const regs = await Promise.all(c.itens.map((i) => lerArquivo(`precos/${i.produtoId}.json`, {}).then((r) => r.dados?.melhorHistorico || [])));
    const serie = historicoTotal(regs, c.itens.map((i) => i.qtd));
    const el = $('#graf-montagem', dlg);
    if (el) desenharGrafico(el, serie, null, 'Histórico do preço total');
  } catch { /* sem histórico */ }
}

// ---------- Alertas ----------
async function carregarAlertas() {
  const el = $('#alertas');
  el.innerHTML = '<p class="vazio">Carregando…</p>';
  try {
    const { dados } = await lerArquivo('alertas.json', []);
    el.innerHTML = dados.length ? dados.map((a) => `<article class="cartao alerta">
      <time>${new Date(a.quando).toLocaleString('pt-BR')}</time>
      <h3 style="margin:2px 0">${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.titulo)}</a>` : esc(a.titulo)}</h3>
      <p>${esc(a.texto)}</p></article>`).join('') : '<p class="vazio">Nenhuma queda de preço ainda.</p>';
  } catch (e) { el.innerHTML = `<p class="vazio">${esc(e.message)}</p>`; }
}

// ---------- Ajustes ----------
$('#cfg-repo').value = config().repo || 'cecinred/alerta-precos';
$('#cfg-token').value = config().token;
$('#form-ajustes').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  salvarConfig($('#cfg-repo').value, $('#cfg-token').value);
  try { await lerArquivo('produtos.json', {}); aviso('Conectado!'); abrirAba('lista'); carregar(); }
  catch (e) { aviso('Não conectou: ' + e.message, 6000); }
});

// ---------- Notificações push ----------
function b64ParaBytes(b64) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
async function statusPush() {
  const el = $('#push-status');
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) { el.textContent = 'Este navegador não aceita notificações de app.'; $('#btn-push').disabled = true; return; }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  el.textContent = sub ? 'Notificações ativadas neste aparelho.' : 'Notificações desligadas neste aparelho.';
  $('#btn-push').textContent = sub ? 'Enviar teste de novo cadastro' : 'Ativar notificações neste aparelho';
}
$('#btn-push').addEventListener('click', async () => {
  try {
    const { dados: cfg } = await lerArquivo('config.json', {});
    if (!cfg?.vapidPublica) throw new Error('Falta a chave de notificações no repositório (config.json).');
    if (await Notification.requestPermission() !== 'granted') throw new Error('Permissão de notificação negada.');
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ||
      await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ParaBytes(cfg.vapidPublica) });
    const json = sub.toJSON();
    await alterarArquivo('inscricoes.json', [], (lista) => {
      lista = (lista || []).filter((s) => s.endpoint !== json.endpoint);
      lista.push({ ...json, aparelho: navigator.userAgent.slice(0, 80), criadoEm: new Date().toISOString() });
      return lista;
    }, 'Cadastra aparelho para notificações');
    reg.showNotification('Alerta de Preços', { body: 'Pronto! Você vai receber os avisos de queda aqui.', icon: 'icons/icone-192.png' });
    statusPush();
  } catch (e) { aviso(e.message, 6000); }
});

// ---------- Início ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(statusPush).catch(() => {});
const abrir = new URLSearchParams(location.search).get('produto');
const irParaChecar = new URLSearchParams(location.search).has('checar');
carregar().then(() => { if (irParaChecar) $('#janela-mao')?.scrollIntoView({ behavior: 'smooth' }); if (abrir && estado.produtos.some((p) => p.id === abrir)) abrirDetalhe(abrir); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) carregar(); });
