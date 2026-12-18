// Acesso aos dados guardados no repositório privado, pela API do GitHub.
const API = 'https://api.github.com';

export function config() {
  return { repo: localStorage.getItem('repo') || '', token: localStorage.getItem('token') || '' };
}
export function salvarConfig(repo, token) {
  localStorage.setItem('repo', repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, ''));
  localStorage.setItem('token', token.trim());
}

async function chamar(caminho, opcoes = {}) {
  const { repo, token } = config();
  if (!repo || !token) throw new Error('Configure o GitHub na aba Ajustes.');
  const res = await fetch(`${API}/repos/${repo}${caminho}`, {
    ...opcoes,
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opcoes.headers || {}) },
  });
  if (res.status === 404) return null;
  if (res.status === 401) throw new Error('Token inválido ou expirado (aba Ajustes).');
  if (!res.ok) {
    const e = new Error(`GitHub respondeu ${res.status}`); e.status = res.status;
    try { e.detalhe = (await res.json()).message; } catch {}
    throw e;
  }
  return res.status === 204 ? true : res.json();
}

const decodificar = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
const codificar = (txt) => { const b = new TextEncoder().encode(txt); let s = ''; b.forEach((x) => (s += String.fromCharCode(x))); return btoa(s); };

/** Lê um arquivo JSON da pasta dados/. Devolve { dados, sha } (dados = padrao se não existir). */
export async function lerArquivo(caminho, padrao = null) {
  const r = await chamar(`/contents/dados/${caminho}?ref=main&t=${Date.now()}`);
  if (!r) return { dados: padrao, sha: null };
  let texto;
  if (r.content) texto = decodificar(r.content);
  else { // arquivos > 1 MB vêm sem conteúdo
    const raw = await chamar(`/git/blobs/${r.sha}`);
    texto = decodificar(raw.content);
  }
  return { dados: JSON.parse(texto), sha: r.sha };
}

/**
 * Altera um arquivo com segurança: lê a versão mais nova, aplica `mudar` e grava.
 * Se o robô gravou ao mesmo tempo (conflito), tenta de novo.
 */
export async function alterarArquivo(caminho, padrao, mudar, mensagem) {
  for (let i = 0; i < 4; i++) {
    const { dados, sha } = await lerArquivo(caminho, padrao);
    const novo = (await mudar(structuredClone(dados))) ?? dados;
    try {
      await chamar(`/contents/dados/${caminho}`, {
        method: 'PUT',
        body: JSON.stringify({ message: mensagem, content: codificar(JSON.stringify(novo, null, 1) + '\n'), sha: sha || undefined, branch: 'main' }),
      });
      return novo;
    } catch (e) {
      if (e.status !== 409 && e.status !== 422) throw e;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw new Error('Não consegui salvar (conflito). Tente de novo.');
}

/** Pede para a nuvem checar agora (um produto, ou todos). */
export function checarAgora(produtoId = '', manual = false) {
  return chamar('/actions/workflows/checar.yml/dispatches', {
    method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { produto: produtoId, manual: manual ? 'sim' : '' } }),
  });
}

export async function ultimaExecucao() {
  const r = await chamar('/actions/workflows/checar.yml/runs?per_page=1');
  return r?.workflow_runs?.[0] || null;
}
