#!/usr/bin/env node
// Gera o site da Pokóto Wood em _site/, a partir de content/ e media/. Node 22, sem dependências.
//
//   node scripts/build.mjs                       local, em http://localhost:4810/
//   node scripts/build.mjs --base=/pokoto-wood   pré-visualização no GitHub Pages
//   node scripts/build.mjs --producao            o domínio (pokotowood.pt, na Cloudflare): abre
//                                                aos motores de busca, escreve o _headers (a
//                                                cache) e RECUSA publicar com dados legais por
//                                                preencher
//   node scripts/build.mjs --sem-imagens         não corre o scripts/imagens.py (usa a cache)
//
// Os textos que a lei manda ter certos (identificação, NIF, morada, contactos, prazos) vêm todos
// de content/site.json por marcadores ({{email}}, {{empresa.identificacao}}…): nunca escritos à
// mão nas páginas, para não envelhecerem num sítio e ficarem certos noutro.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { esc, hojeEmLisboa, markdown, semLigacoesPartidas, numeroWhatsApp, numeroLegivel, custoChamada, precoDe, moradaCompleta } from '../src/templates/util.mjs';
import { pagina } from '../src/templates/layout.mjs';
import * as R from '../src/lib/regras.mjs';
import * as paginas from '../src/templates/paginas.mjs';
/* As peças legais comuns aos sites do Renato (a cópia em legal-comum/, instalada por
   _ferramentas/legal-comum/instalar.mjs; não se edita aqui): o CSS do botão do Livro de
   Reclamações, os destinatários da política de privacidade e as guardas da identificação, das
   promoções e das fichas (22 out 2026, grupo 1 da auditoria legal). */
import { livroCss, destinatariosHtml, CATALOGO_DESTINATARIOS, frasesPrivacidade, prazos as PRAZOS_LEGAIS, verificarIdentificacao, verificarPromocao, verificarProduto, VERSAO as LEGAL_COMUM_VERSAO } from '../legal-comum/index.mjs';
import { pecaLegal } from '../src/templates/componentes.mjs';
import { fabricanteDoArtigo, avisosDoArtigo } from '../src/templates/paginas.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
// --conteudo=<pasta> e --saida=<pasta>: para as baterias e o ensaio do painel gerarem o site a
// partir de outro conteúdo (o media/, os modelos e a cache das imagens são sempre os daqui).
const CONTEUDO = path.resolve(args.find((a) => a.startsWith('--conteudo='))?.slice(11) || path.join(RAIZ, 'content'));
const SAIDA = path.resolve(args.find((a) => a.startsWith('--saida='))?.slice(8) || path.join(RAIZ, '_site'));
const producao = args.includes('--producao');
const base = producao ? '' : (args.find((a) => a.startsWith('--base='))?.slice(7) || '').replace(/\/$/, '');
const semImagens = args.includes('--sem-imagens');

// O domínio (comprado a 10 out 2026; o site está nele, na Cloudflare, desde 11 out): o
// canonical, o sitemap e os cartões de partilha seguem-no.
const DOMINIO = 'pokotowood.pt';
// O perfil da Pokóto no Google (Maps: «Pokoto Wood», R. dos Portais, Requião): o identificador público do
// sítio, achado a 13 out 2026 sem acesso de gestor (a pesquisa do Place ID Finder do Google). Dá a ligação
// para avaliar (pede para entrar numa conta Google) e a da ficha no Maps.
const GOOGLE_PLACE_ID = 'ChIJuZpwKgBZJA0Rok7Wc2b-eXY';
const ORIGEM = producao ? `https://${DOMINIO}` : (base ? 'https://renatovalente5.github.io' : 'http://localhost:4810');

const erros = [];
const avisos = [];
// NO GITHUB ACTIONS, CADA PROBLEMA VAI TAMBÉM COMO ANOTAÇÃO (::error / ::warning): é o que o painel
// lê para dizer à dona porque é que a publicação parou («Dados da loja › Contactos: falta o
// email»), com a ligação para o ecrã onde se corrige. O título é o ecrã («A › B: mensagem»).
const NO_CI = process.env.GITHUB_ACTIONS === 'true';
const escaparDados = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escaparPropriedade = (s) => escaparDados(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
function anotar(nivel, texto) {
  if (!NO_CI) return;
  const m = /^([^:]{3,80}?): (.+)$/s.exec(String(texto));
  console.log(m ? `::${nivel} title=${escaparPropriedade(m[1])}::${escaparDados(m[2])}` : `::${nivel}::${escaparDados(texto)}`);
}
/** Pára a publicação: a lista no registo e, no CI, uma anotação por problema (10 no máximo: o
 *  GitHub não guarda mais por passo; a lista inteira calcula-a o painel). `tecnico`: um defeito do
 *  gerador, e não do conteúdo — a anotação di-lo, e o painel manda falar com o Renato. */
function parar(titulo, lista, { tecnico = false } = {}) {
  console.error(`\n${titulo}\n`);
  for (const e of lista) console.error(`  ✗ ${e}`);
  for (const e of [...new Set(lista)].slice(0, 10)) anotar('error', tecnico ? `${e} (Só o Renato pode corrigir.)` : e);
  process.exit(1);
}
const ler = (rel) => JSON.parse(fs.readFileSync(path.join(RAIZ, rel), 'utf8'));
const existe = (rel) => fs.existsSync(path.join(RAIZ, rel));

// ---------------------------------------------------------------- conteúdo e regras
// As regras dos dados estão em src/lib/regras.mjs, o MESMO ficheiro que o painel usa (cópia byte a
// byte em pokoto-painel/estatico/js/regras.js): o que o painel deixa gravar é o que a publicação
// aceita. Classes: «bloqueia» pára a publicação; «neutraliza» esconde só aquele artigo (ou tira-lhe
// a fotografia que falta) na cópia que o gerador lê; «avisa» só avisa.
const lerTexto = (rel) => fs.readFileSync(path.join(CONTEUDO, rel.replace(/^content\//, '')), 'utf8');
const dadosRegras = {
  site: lerTexto('content/site.json'),
  inicio: lerTexto('content/inicio.json'),
  categorias: lerTexto('content/categorias.json'),
  fotos: lerTexto('content/fotos.json'),
  artigos: Object.fromEntries(fs.readdirSync(path.join(CONTEUDO, 'produtos')).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), lerTexto(`content/produtos/${f}`)])),
  ficheirosFotos: fs.readdirSync(path.join(RAIZ, 'media/fotos')).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)),
  videos: fs.readdirSync(path.join(RAIZ, 'media/video')).filter((f) => f.endsWith('.mp4')).map((f) => f.slice(0, -4)),
};
const hoje = hojeEmLisboa();
const listaRegras = R.problemas(dadosRegras, { hoje, producao });
for (const p of listaRegras.filter((x) => x.classe === 'bloqueia')) erros.push(`${p.ecra}: ${p.mensagem}`);
for (const p of listaRegras.filter((x) => x.classe === 'avisa')) avisos.push(`${p.ecra}: ${p.mensagem}`);
if (erros.length) parar(`A publicação parou: ${erros.length} ${erros.length === 1 ? 'problema' : 'problemas'} no conteúdo.`, erros);
const neutro = R.neutralizar(dadosRegras, listaRegras);
for (const e of neutro.efeitos) {
  avisos.push(`Artigos › ${e.nome}: ${R.descreverEfeitos(e)} (${e.motivos.join(' ')})`);
  anotar('warning', `Artigos › ${e.nome}: ${R.descreverEfeitos(e)}.`);
}

const site = JSON.parse(dadosRegras.site);
const inicio = JSON.parse(dadosRegras.inicio);
const categorias = JSON.parse(dadosRegras.categorias);
const fotos = JSON.parse(dadosRegras.fotos);
// Os artigos como o gerador os lê: a cópia neutralizada (um artigo com problemas sai escondido).
const produtos = Object.entries(neutro.artigos)
  .map(([slug, a]) => ({ slug, ...a }))
  .filter((p) => p.publicado !== false)
  .sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || a.nome.localeCompare(b.nome, 'pt'));
const fotoExiste = (f) => fotos[f] && dadosRegras.ficheirosFotos.includes(f);

// ---------------------------------------------------------------- as guardas legais (só avisam)
/* As guardas da biblioteca legal-comum, em modo AVISAR (22 out 2026, grupo 1 da auditoria legal):
   nada pára nem se esconde por elas; o que dizem vai para os avisos do registo da publicação, para o
   Renato ver. A identificação (DL 7/2004, art. 10.º), as promoções (DL 70/2007, art. 5.º) e as fichas
   (Regulamento (UE) 2023/988, art. 19.º). */
const FORMAS = [[/nome individual|\beni\b/i, 'eni'], [/unipessoal/i, 'unipessoal'], [/\blda\b|limitada/i, 'lda'], [/\bs\.?\s?a\b|an[óo]nima/i, 'sa']];
{
  const e = site.empresa || {};
  const forma = FORMAS.find(([re]) => re.test(e.tipo || ''))?.[1];
  const r = verificarIdentificacao({
    nome: e.nome, formaJuridica: forma, nif: e.nif,
    morada: [e.morada, [e.codigoPostal, e.localidade].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    email: site.contactos?.email, telefone: site.contactos?.telefone || site.contactos?.whatsapp,
  }, { modo: 'avisar', ecra: 'Dados da loja › Empresa' });
  for (const p of r.problemas) avisos.push(`Identificação (${p.campo}): ${p.mensagem}`);
}
/* Os conjuntos de Pikler e as peças de que são feitos: o riscado de um conjunto não pode ser a soma
   dos preços das peças (DL 70/2007, art. 5.º-A, n.º 1, al. b)). Só para o aviso: os preços não se
   mexem aqui. */
const CONJUNTOS = {
  'triangulo-prancha-pikler': ['triangulo-pikler', 'prancha-dupla-face'],
  'arco-prancha-pikler': ['arco-pikler', 'prancha-dupla-face'],
  'trio-pikler': ['triangulo-pikler', 'arco-pikler', 'prancha-dupla-face'],
};
const precoNormal = (slug) => { const a = produtos.find((x) => x.slug === slug); return a ? (typeof a.precoAnterior === 'number' && a.precoAnterior > a.preco ? a.precoAnterior : a.preco) : null; };
for (const p of produtos) {
  if (typeof p.precoAnterior === 'number' && typeof p.preco === 'number' && p.precoAnterior > p.preco) {
    const pecas = CONJUNTOS[p.slug];
    const r = verificarPromocao({
      precoAntes: p.precoAnterior, precoAgora: p.preco, inicio: p.promocaoDesde, fim: p.promocaoAte, historico: [],
      ...(pecas ? { tipo: 'conjunto', precosUnitarios: pecas.map(precoNormal) } : {}),
    }, { modo: 'avisar' });
    for (const x of r.problemas) avisos.push(`Promoção › ${p.nome}: ${x.mensagem}`);
  }
  const e = site.empresa || {};
  const fab = fabricanteDoArtigo(p) || { nome: e.nome, morada: [e.morada, e.codigoPostal, e.localidade].filter(Boolean).join(', '), email: site.contactos?.email };
  const r = verificarProduto({ nome: p.nome, preco: p.preco, fabricante: fab, referencia: p.referencia, avisos: avisosDoArtigo(p), composicao: p.composicao }, { categoria: 'geral', modo: 'avisar' });
  for (const x of r.problemas) avisos.push(`Ficha › ${p.nome}: ${x.mensagem}`);
}

// As páginas de texto (content/paginas/*.md) não passam pelo painel: só o Renato as muda.
// Conferem-se aqui as alegações e a fotografia.
for (const f of fs.readdirSync(path.join(CONTEUDO, 'paginas'))) {
  const t = lerTexto(`content/paginas/${f}`);
  const m = t.match(R.RE_ALEGACOES);
  if (m) erros.push(`Páginas › ${f}: «${m[0]}» é uma alegação que a lei só deixa fazer com prova (ou uma certificação que não temos). Tire a palavra.`);
}
if (erros.length) parar(`A publicação parou: ${erros.length} ${erros.length === 1 ? 'problema' : 'problemas'} no conteúdo.`, erros);

// ---------------------------------------------------------------- imagens
if (!semImagens) execFileSync('python3', [path.join(RAIZ, 'scripts/imagens.py')], { stdio: 'inherit' });
const manifesto = JSON.parse(fs.readFileSync(path.join(RAIZ, '.cache/imagens/manifesto.json'), 'utf8'));
/* Só as que têm ficheiro: uma descrição sem fotografia (sobra de uma mudança à mão) não faz mal a
   nada, e o gerador nunca a usa (fotoExiste pede as duas coisas). */
const semVersoes = Object.keys(fotos).filter((f) => dadosRegras.ficheirosFotos.includes(f) && !manifesto.fotos[f]);
if (semVersoes.length) parar('A publicação parou: faltam as versões web de fotografias.', semVersoes.map((f) => `Fotografias: «${f}» não tem as versões web (scripts/imagens.py)`), { tecnico: true });

// ---------------------------------------------------------------- saída
fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(path.join(SAIDA, 'assets/img'), { recursive: true });
const copiar = (de, para) => { fs.mkdirSync(path.dirname(para), { recursive: true }); fs.copyFileSync(de, para); };
const resumo = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);

for (const f of fs.readdirSync(path.join(RAIZ, '.cache/imagens'))) {
  if (f !== 'manifesto.json' && !f.endsWith('.resumo')) copiar(path.join(RAIZ, '.cache/imagens', f), path.join(SAIDA, 'assets/img', f));
}
for (const f of fs.readdirSync(path.join(RAIZ, 'src/fontes'))) copiar(path.join(RAIZ, 'src/fontes', f), path.join(SAIDA, 'assets/fontes', f));

// o aviso oficial da garantia: byte a byte o da Comissão (media/legal/LEIA.md)
const AVISO_SHA = {
  'aviso-garantia-legal-pt.svg': '9069bb0bc5e9f3cf655579038be5646181cc5447a25f3f8ccf2d018eacba0ac1',
  'aviso-garantia-legal-pt.pdf': 'b145a3014984f474d9bb81c60b5a492a376e64e55695eb089f0554adaa752877',
};
for (const [f, sha] of Object.entries(AVISO_SHA)) {
  const buf = fs.readFileSync(path.join(RAIZ, 'media/legal', f));
  if (crypto.createHash('sha256').update(buf).digest('hex') !== sha) parar('A publicação parou: o aviso da garantia foi alterado.', [`Garantia: media/legal/${f} foi alterado, e o aviso oficial da garantia não se pode editar`], { tecnico: true });
  copiar(path.join(RAIZ, 'media/legal', f), path.join(SAIDA, 'assets/legal', f));
}
const AVISO_ALT = 'GARANTIA LEGAL. Proteção da garantia legal mínima de dois anos para os bens vendidos na União Europeia. Os consumidores podem invocar os seus direitos ao abrigo da garantia legal de conformidade, por exemplo, se os bens: não corresponderem à descrição; não funcionarem como previsto. Os vendedores são responsáveis por qualquer falta de conformidade que exista no momento em que os bens forem entregues e se manifeste no período de garantia legal. Os vendedores nessa situação estão obrigados a oferecer: reparação gratuita ou substituição gratuita; em alguns casos, redução do preço ou reembolso integral. Alguns países têm um período de garantia legal mais longo. Para os bens em segunda mão, pode aplicar-se um período mais curto, mas não inferior a um ano. Para mais informações sobre os seus direitos num determinado país, digitalize o código QR abaixo ou consulte o vendedor. europa.eu/youreurope/garantias. O que fazer se receber bens não conformes: 1. Contactar o vendedor o mais rapidamente possível para expor o problema; 2. Apresentar uma prova de compra, como um recibo, uma fatura ou um extrato bancário. Os vendedores e os produtores também podem oferecer garantias comerciais, que se aplicam independentemente da garantia legal. Por exemplo, pode ver este rótulo GARAN, que representa uma garantia comercial de durabilidade oferecida pelo produtor sem custos adicionais e cobrindo a totalidade do bem.';

// vídeos: nome com resumo, para a cache de um ano nunca servir um vídeo antigo
const ficheirosVideo = {};
for (const f of fs.readdirSync(path.join(RAIZ, 'media/video')).filter((x) => x.endsWith('.mp4'))) {
  const buf = fs.readFileSync(path.join(RAIZ, 'media/video', f));
  const nome = f.replace(/\.mp4$/, '');
  ficheirosVideo[nome] = `video/${nome}-${resumo(buf)}.mp4`;
  copiar(path.join(RAIZ, 'media/video', f), path.join(SAIDA, 'assets', ficheirosVideo[nome]));
}

// CSS e JS: um ficheiro cada, com o resumo no nome
/* A folha de estilos leva no fim o CSS do Livro de Reclamações da biblioteca legal-comum (a variante
   discreta, .lr-discreto, e o texto só para leitores de ecrã). Vai ANTES do site.css: as regras do
   rodapé (.rodape__coluna a) ganham, e o Livro fica com a letra e a cor das ligações vizinhas. */
const css = Buffer.concat([
  Buffer.from(`/* legal-comum v${LEGAL_COMUM_VERSAO}: o Livro de Reclamações */\n${livroCss()}\n`),
  fs.readFileSync(path.join(RAIZ, 'src/estilos/site.css')),
]);
const js = Buffer.from(['site.js', 'carrinho.js'].map((f) => `// ${f}\n${fs.readFileSync(path.join(RAIZ, 'src/scripts', f), 'utf8')}`).join('\n'));
const ficheiros = { css: `site-${resumo(css)}.css`, js: `site-${resumo(js)}.js`, videos: ficheirosVideo };
fs.writeFileSync(path.join(SAIDA, 'assets', ficheiros.css), css);
fs.writeFileSync(path.join(SAIDA, 'assets', ficheiros.js), js);

// ---------------------------------------------------------------- as opiniões dos clientes
// Vivem no painel (backoffice.pokotowood.pt), e NÃO neste repositório, que é público: o histórico do
// git não esquece, e quem escreve pode pedir para apagar a sua (RGPD, art. 17.º). A publicação vai
// buscá-las a cada vez; se o painel não responder, usa as do site publicado (/opinioes.json), para uma
// avaria do painel não as tirar do site — e, sem nenhuma das duas, pára (o site fica como estava).
// Fora da produção (o ensaio, as baterias do painel) não há rede: só com OPINIOES_URL ou
// OPINIOES_FICHEIRO (um JSON com a forma do GET /opinioes/publicadas).
const PAINEL = (process.env.PAINEL_URL || (producao ? 'https://backoffice.pokotowood.pt' : 'http://localhost:8970')).replace(/\/+$/, '');
const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
function conferirOpinioes(j) {
  const lista = Array.isArray(j?.opinioes) ? j.opinioes : null;
  if (!lista) return null;
  const txt = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  return lista.filter((o) => o && typeof o.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(o.artigo || '') && txt(o.nome, 60).trim()
    && Number.isInteger(o.estrelas) && o.estrelas >= 1 && o.estrelas <= 5 && txt(o.texto, 2000).trim() && RE_DATA.test(o.data || ''))
    .map((o) => ({
      id: o.id, artigo: o.artigo, nome: txt(o.nome, 60).trim(), localidade: txt(o.localidade, 60).trim(), estrelas: o.estrelas, texto: txt(o.texto, 2000).trim(), data: o.data,
      resposta: o.resposta && typeof o.resposta.texto === 'string' && o.resposta.texto.trim() ? { texto: txt(o.resposta.texto, 2000).trim(), data: RE_DATA.test(o.resposta.data || '') ? o.resposta.data : o.data } : null,
    }))
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
}
async function buscar(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
      if (r.status === 404) return { naoHa: true };
      if (r.ok) { const o = conferirOpinioes(await r.json()); if (o) return { opinioes: o }; }
    } catch { /* outra vez */ }
    await new Promise((ok) => setTimeout(ok, 800 * (i + 1)));
  }
  return null;
}
async function lerOpinioes() {
  if (process.env.OPINIOES_FICHEIRO) return conferirOpinioes(JSON.parse(fs.readFileSync(process.env.OPINIOES_FICHEIRO, 'utf8'))) ?? [];
  if (!producao && !process.env.OPINIOES_URL) return [];
  const doPainel = await buscar(process.env.OPINIOES_URL || `${PAINEL}/opinioes/publicadas`);
  if (doPainel?.opinioes) return doPainel.opinioes;
  if (!producao) { avisos.push('Opiniões: o painel não respondeu; o site local fica sem elas.'); return []; }
  const publicadas = await buscar(`https://${DOMINIO}/opinioes.json`);
  if (publicadas?.opinioes) { avisos.push('Opiniões: o painel não respondeu; ficam as do site publicado.'); return publicadas.opinioes; }
  if (publicadas?.naoHa) return []; // a primeira publicação com opiniões
  erros.push('Opiniões: nem o painel nem o site publicado responderam. Tente publicar de novo daqui a uns minutos.');
  return [];
}
const opinioes = await lerOpinioes();

// ---------------------------------------------------------------- contexto dos modelos
/* As páginas que o site vai ter: uma ligação escrita no painel para outra (um artigo que saiu do site, uma categoria que
   ficou sem artigos, um endereço que nunca houve) deixa só as palavras, em vez de parar a publicação por uma ligação
   partida. */
const ficheirosDePagina = fs.readdirSync(path.join(CONTEUDO, 'paginas')).filter((x) => x.endsWith('.md'));
const comArtigos = categorias.filter((c) => produtos.some((p) => p.categoria === c.slug));
const caminhos = new Set(['/', '/loja/', '/carrinho/', '/contactos/', '/opinioes/', '/opinioes/escrever/', ...comArtigos.map((c) => `/loja/${c.slug}/`), ...produtos.map((p) => `/produtos/${p.slug}/`), ...ficheirosDePagina.map((f) => `/${f.slice(0, -3)}/`)]);
/* O pagamento em poucas palavras, para o carrinho e a mensagem da encomenda. É o que o texto do painel («Entrega e
   pagamento») diz hoje; mudado lá, vale o texto novo, por inteiro. */
const PAGAMENTO = { texto: 'O pagamento é feito na totalidade no ato da encomenda, por MB WAY ou transferência bancária. Quando confirmarmos a encomenda, enviamos os dados para o pagamento pelo WhatsApp.', curto: 'MB WAY ou transferência bancária' };
let idsDaMoldura = null;
const numero = numeroWhatsApp(site.contactos.whatsapp);
const ctx = {
  site, inicio, categorias, produtos, fotos, manifesto, hoje, producao, ficheiros, opinioes, painel: PAINEL,
  google: { avaliar: `https://search.google.com/local/writereview?placeid=${GOOGLE_PLACE_ID}`, ficha: `https://www.google.com/maps/place/?q=place_id:${GOOGLE_PLACE_ID}` },
  videos: {
    'oficina-torres': 'várias torres de aprendizagem personalizadas na nossa oficina',
    'trio-pikler': 'o triângulo, a prancha e o arco de Pikler montados juntos',
    'torre-cadeira': 'a torre de aprendizagem a passar a cadeira, e a fechar no fim',
    'torre-mesa': 'a torre de aprendizagem a passar a mesa com banco',
  },
  url: (c) => (/^https?:|^mailto:|^tel:|^#/.test(c) ? c : `${base}${c}`),
  asset: (rel) => `${base}/assets/${rel}`,
  absoluto: (c) => `${ORIGEM}${base}${c}`,
  existe: (c) => { const u = String(c || '').split(/[?#]/)[0]; return Boolean(u) && caminhos.has(u.endsWith('/') ? u : `${u}/`); },
  pagamentoCurto: String(site.entrega.pagamento || '').trim() === PAGAMENTO.texto ? PAGAMENTO.curto : '',
  // os ids que a moldura já tem em todas as páginas: um título escrito em Markdown nunca repete um deles
  idsDaMoldura: () => (idsDaMoldura ??= [...pagina(ctx, { caminho: '/', titulo: '', descricao: '', conteudo: '' }).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])),
  // sem número ainda: o wa.me sem número abre o WhatsApp a pedir o contacto (dá para ensaiar)
  whatsapp: (texto) => `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`,
  numeroLegivel, custoChamada,
  marcador: (desc) => `<mark class="por-confirmar">[por confirmar: ${esc(desc)}]</mark>`,
};


// ---------------------------------------------------------------- catálogo do carrinho
/* Um texto do painel para o carrinho e a mensagem do WhatsApp, que não sabem Markdown: só as palavras, numa linha. */
const textoCorrido = (t) => String(t || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*?([^*]+)\*\*?/g, '$1').replace(/\s+/g, ' ').trim();
const fotoPequena = (f) => { const m = manifesto.fotos[f]; const w = m.larguras.find((x) => x >= 360) || m.larguras[0]; return ctx.asset(`img/${f}-${m.resumo}-${w}.webp`); };
const catalogo = {
  v: 1,
  marca: site.marca,
  whatsapp: numero,
  zonas: site.entrega.zonas,
  notaVarios: textoCorrido(site.entrega.notaVariosArtigos),
  pagamento: ctx.pagamentoCurto || textoCorrido(site.entrega.pagamento),
  carrinho: ctx.url('/carrinho/'),
  produtos: Object.fromEntries(produtos.map((p) => [p.slug, {
    nome: p.nome, nomeCurto: p.nomeCurto || p.nome, url: ctx.url(`/produtos/${p.slug}/`), foto: fotoPequena(p.fotos[0]),
    preco: p.preco, precoAnterior: p.precoAnterior || null, promocaoAte: p.promocaoAte || '',
    envio: p.envio || null, complementos: p.complementos || [], personalizacao: p.personalizacao || { disponivel: false },
    vendaIsolada: p.vendaIsolada !== false,
  }])),
};
const catalogoBuf = Buffer.from(JSON.stringify(catalogo));
ficheiros.catalogo = `catalogo-${resumo(catalogoBuf)}.json`;
fs.writeFileSync(path.join(SAIDA, 'assets', ficheiros.catalogo), catalogoBuf);

// ---------------------------------------------------------------- marcadores das páginas de texto
function tabelaPortes() {
  const zonas = site.entrega.zonas.filter((z) => z.morada);
  const linhas = [];
  for (const p of produtos) {
    if (p.vendaIsolada === false) continue;
    const celula = (v) => { const t = paginas.portesEmTexto(v); return t === 'grátis' ? 'Grátis' : t; };
    linhas.push(`<tr role="row"><th scope="row" role="rowheader"><a href="${ctx.url(`/produtos/${p.slug}/`)}">${esc(p.nome)}</a></th>${zonas.map((z) => `<td role="cell">${celula(p.envio?.[z.id])}</td>`).join('')}</tr>`);
    for (const k of p.complementos || []) {
      const c = produtos.find((x) => x.slug === k.produto);
      if (!c) continue;
      linhas.push(`<tr class="quadro__sub" role="row"><th scope="row" role="rowheader">${esc(p.nomeCurto || p.nome)} + ${esc((c.nomeCurto || c.nome).toLowerCase())}</th>${zonas.map((z) => `<td role="cell">${celula(Number.isFinite(p.envio?.[z.id]) && Number.isFinite(k.envioExtra?.[z.id]) ? p.envio[z.id] + k.envioExtra[z.id] : null)}</td>`).join('')}</tr>`);
    }
  }
  return `<div class="quadro quadro--portes"><table role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Artigo</th>${zonas.map((z) => `<th scope="col" role="columnheader">${esc(z.curto)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${linhas.join('')}</tbody></table></div><p class="nota">O levantamento na nossa oficina, em ${esc(site.local.localidade)}, não tem custos.</p>`;
}

function identificacao() {
  const e = site.empresa;
  const partes = [];
  partes.push(e.nome ? `<strong>${esc(e.nome)}</strong>` : ctx.marcador('o nome da empresa ou do empresário'));
  if (e.tipo) partes.push(esc(e.tipo));
  partes.push(e.nif ? `NIF ${esc(e.nif)}` : `NIF ${ctx.marcador('o NIF')}`);
  const morada = e.morada ? moradaCompleta(e) : '';
  partes.push(morada ? `com sede em ${esc(morada)}` : `com sede em ${ctx.marcador('a morada da sede')}`);
  return `${partes.join(', ')}, que vende com a marca ${esc(site.marca)}.`;
}

function botoesDesistencia() {
  const texto = `Olá! Quero desistir da compra (direito de livre resolução).\n\nArtigo: \nEncomendado em: \nRecebido em: \nNome: \nMorada: `;
  const b = [];
  if (numero) b.push(`<a class="botao botao--whatsapp" href="${ctx.whatsapp(texto)}">Desistir pelo WhatsApp</a>`);
  if (site.contactos.email) b.push(`<a class="botao botao--contorno" href="mailto:${esc(site.contactos.email)}?subject=${encodeURIComponent('Desistência da compra (livre resolução)')}&amp;body=${encodeURIComponent(texto)}">Desistir por email</a>`);
  return `<div class="botoes">${b.join('')}</div><p class="nota">Respondemos a confirmar que recebemos a sua desistência.</p>`;
}

/* Quem recebe dados (destinatariosHtml, da legal-comum). O GitHub (o repositório do site e a
   publicação) e o Gmail que recebe os avisos das opiniões não cabem nas chaves da configuração (que
   só tem um alojamento e uma caixa de correio): entram como linhas a mais, com os dados do catálogo
   da biblioteca. */
const CONFIG_PRIVACIDADE = {
  alojamento: 'cloudflare', dns: 'cloudflare', email: 'sapo',
  whatsapp: true, instagram: true, facebookPage: true,
  manutencao: { nome: 'Renato Valente', papel: 'subcontratante' },
  repositorioPublico: true,
};
const TRANSFERENCIA = { DPF: 'EUA: consta da lista do Data Privacy Framework (decisão de adequação da Comissão Europeia)', UE: 'Sem transferência: os dados ficam na União Europeia' };
function destinatariosComExtras() {
  const extra = [
    ['github', 'código do site e publicação automática (GitHub Actions): o painel grava lá as mudanças da loja; não leva dados de clientes'],
    ['google', 'caixa de correio Gmail de quem mantém o site, que recebe os avisos das opiniões novas (o nome e o texto da opinião)'],
  ].map(([k, finalidade]) => {
    const d = CATALOGO_DESTINATARIOS[k];
    return `<tr><td>${esc(d.nome)}</td><td>${esc(finalidade)}</td><td>${esc(d.pais)}</td><td>${esc(TRANSFERENCIA[d.transferencia] || 'Por confirmar')}</td></tr>`;
  });
  return destinatariosHtml(CONFIG_PRIVACIDADE).replace('</tbody>', `${extra.join('\n')}\n</tbody>`);
}

function resolverMarcadores(fonte, onde) {
  const c = site.contactos;
  /* Cada marcador vira um «token» (o HTML só entra depois do markdown, para não ser mexido). Os de BLOCO (a
     tabela dos portes, o aviso da gravação, os botões, o quadro, a lista e as frases da privacidade, a figura)
     saem do <p> em que o markdown os pôs; os de texto ficam dentro dele (um parágrafo que era só
     «{{empresa.identificacao}}» saía sem <p> e colava-se ao seguinte). */
  const tokens = [];
  const guardar = (html, bloco = false) => { tokens.push({ html, bloco }); return `\u0000${tokens.length - 1}\u0000`; };
  /* O que é da loja entra tal e qual, e é o markdown da página que o escapa (escapado aqui também, um «&» saía «&amp;»). */
  const daLoja = (t) => semLigacoesPartidas(t, ctx.existe);
  const valores = {
    marca: () => site.marca,
    localidade: () => site.local.localidade,
    email: () => (c.email ? guardar(`<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`) : guardar(ctx.marcador('o email'))),
    whatsapp: () => (c.whatsapp ? guardar(`WhatsApp <a href="https://wa.me/${numero}">${esc(numeroLegivel(c.whatsapp))}</a> (${esc(custoChamada(c.whatsapp))})`) : guardar(`WhatsApp ${ctx.marcador('o número')}`)),
    'empresa.identificacao': () => guardar(identificacao()),
    'empresa.iva': () => (site.empresa.iva ? daLoja(site.empresa.iva) : guardar(ctx.marcador('IVA incluído à taxa legal, ou «isento de IVA ao abrigo do art. 53.º do CIVA»'))),
    prazo: () => (site.entrega.prazo ? daLoja(site.entrega.prazo) : guardar(ctx.marcador('quanto tempo leva a fazer e a entregar uma peça'))),
    pagamento: () => (site.entrega.pagamento ? daLoja(site.entrega.pagamento) : guardar(ctx.marcador('as formas de pagamento (MB WAY, transferência, no levantamento…)'))),
    levantamento: () => daLoja(site.entrega.levantamento),
    notaVariosArtigos: () => daLoja(site.entrega.notaVariosArtigos),
    tabelaPortes: () => guardar(tabelaPortes(), true),
    avisoGravacao: () => guardar(paginas.avisoGravacao(ctx, { exemplos: false }), true),
    botoesDesistencia: () => guardar(botoesDesistencia(), true),
    /* A política de privacidade (RGPD, arts. 13.º e 28.º), pela biblioteca legal-comum: os
       destinatários reais (o alojamento e o DNS na Cloudflare, o código e a publicação no GitHub, o
       email no SAPO, o Gmail que recebe os avisos das opiniões, a Meta, e o Renato, que mantém o site
       e o painel), os prazos, e as frases da Meta e do repositório público. */
    'privacidade.destinatarios': () => guardar(pecaLegal('privacidade-destinatarios', destinatariosComExtras()), true),
    'privacidade.prazos': () => guardar(pecaLegal('privacidade-prazos', `<ul>${[
      'Pedidos de informação que não chegam a encomenda: enquanto fizerem falta para responder.',
      'Conversas e dados de uma encomenda: enquanto forem precisos para ela e para a garantia, até 3 anos depois da entrega.',
      PRAZOS_LEGAIS.encomendas.texto.replace('Encomendas e facturas', 'Faturas'),
      PRAZOS_LEGAIS.registosTecnicos.texto,
    ].map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`), true),
    'privacidade.frases': () => guardar(pecaLegal('privacidade-frases', frasesPrivacidade(CONFIG_PRIVACIDADE).map((t) => `<p>${esc(t)}</p>`).join('')), true),
    avisoGarantia: () => guardar(`<figure class="aviso-garantia"><img src="${ctx.asset('legal/aviso-garantia-legal-pt.svg')}" width="600" height="848" alt="${esc(AVISO_ALT)}" loading="lazy"><figcaption><a href="${ctx.asset('legal/aviso-garantia-legal-pt.pdf')}">Descarregar o aviso oficial (PDF)</a> · <a href="https://europa.eu/youreurope/garantias" target="_blank" rel="noopener">europa.eu/youreurope/garantias</a></figcaption></figure>`, true),
  };
  const texto = fonte.replace(/\{\{([\w.]+)\}\}/g, (todo, chave) => {
    if (!valores[chave]) { erros.push(`${onde}: o marcador «${todo}» não existe (existem: ${Object.keys(valores).join(', ')})`); return todo; }
    return valores[chave]();
  });
  return { texto, tokens };
}

/* Nas páginas de texto, que são do Renato, a ligação para um artigo ou uma categoria que saiu do site também deixa só as
   palavras; um endereço que nunca existiu continua a parar a construção. */
const doConteudo = new Set([...categorias.map((c) => `/loja/${c.slug}/`), ...Object.keys(neutro.artigos).map((slug) => `/produtos/${slug}/`)]);
const existeNaPagina = (u) => ctx.existe(u) || !doConteudo.has(u.split(/[?#]/)[0]);

function paginaMarkdown(ficheiro) {
  const fonte = fs.readFileSync(path.join(CONTEUDO, 'paginas', ficheiro), 'utf8');
  const [cabeca, ...corpo] = fonte.split(/\n---\n/);
  const meta = Object.fromEntries(cabeca.split('\n').filter(Boolean).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
  const { texto, tokens } = resolverMarcadores(corpo.join('\n---\n'), `Páginas › ${ficheiro}`);
  // um marcador de bloco sozinho num parágrafo (tabela, aviso, botões, figura…) sai do <p> que o Markdown lhe
  // põe; um de texto («{{empresa.identificacao}}») fica no <p>, a não ser que venha vazio (não deixa um <p> vazio)
  let html = markdown(texto, ctx.url, { existe: existeNaPagina, ids: ctx.idsDaMoldura() }).replace(/<p>\u0000(\d+)\u0000<\/p>/g, (todo, i) => {
    const t = tokens[Number(i)];
    return t.bloco || !t.html.trim() ? t.html : todo;
  });
  html = html.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[Number(i)].html);
  // um título sem nada por baixo (o «Levantamento», quando o painel o deixa vazio) não aparece
  html = html.replace(/<h2[^>]*>(?:(?!<\/h2>)[\s\S])*<\/h2>\s*(?=<h2[ >]|$)/g, '');
  const slug = ficheiro.replace(/\.md$/, '');
  if (meta.foto && !fotoExiste(meta.foto)) erros.push(`Páginas › ${ficheiro}: a fotografia «${meta.foto}» não existe`);
  // «indexar: não» no cabeçalho tira a página do Google (noindex e fora do sitemap); continua no site
  const indexar = !/^(n[ãa]o|false)$/i.test(meta.indexar || '');
  return { caminho: `/${slug}/`, titulo: meta.titulo, tituloSeo: meta.tituloSeo, descricao: meta.descricao, atualizado: meta.atualizado, foto: meta.foto, indexar, html };
}

// ---------------------------------------------------------------- páginas
const saidas = [];
saidas.push(paginas.inicio(ctx));
saidas.push(paginas.loja(ctx));
for (const c of categorias) saidas.push(paginas.loja(ctx, c.slug));
for (const p of produtos) saidas.push(paginas.produto(ctx, p));
saidas.push(paginas.carrinho(ctx));
saidas.push(paginas.contactos(ctx));
saidas.push(paginas.opinioes(ctx));
saidas.push(paginas.escreverOpiniao(ctx));
for (const f of ficheirosDePagina) saidas.push(paginas.texto(ctx, paginaMarkdown(f)));
saidas.push(paginas.erro404(ctx));

if (erros.length) parar(`A publicação parou: ${erros.length} ${erros.length === 1 ? 'problema' : 'problemas'}.`, erros, { tecnico: true });

for (const s of saidas) {
  const html = pagina(ctx, s);
  const destino = s.caminho.endsWith('.html') ? path.join(SAIDA, s.caminho) : path.join(SAIDA, s.caminho, 'index.html');
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, html);
}

// ---------------------------------------------------------------- robots, sitemap, _headers
const indexaveis = saidas.filter((s) => !['/404.html', '/carrinho/'].includes(s.caminho) && s.indexar !== false);
let lastmod = {};
try {
  // a data da última alteração de cada página sai do git (o conteúdo de que ela é feita)
  const data = (ficheirosFonte) => execFileSync('git', ['log', '-1', '--format=%cs', '--', ...ficheirosFonte], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  for (const s of indexaveis) {
    let fontes = ['content/site.json'];
    if (s.caminho === '/') fontes = ['content/inicio.json', 'content/produtos'];
    else if (s.caminho.startsWith('/produtos/')) fontes = [`content/produtos/${s.caminho.split('/')[2]}.json`];
    else if (s.caminho.startsWith('/loja/')) fontes = ['content/produtos', 'content/categorias.json'];
    else if (existe(`content/paginas${s.caminho.replace(/\/$/, '')}.md`)) fontes = [`content/paginas${s.caminho.replace(/\/$/, '')}.md`];
    lastmod[s.caminho] = data(fontes) || hoje;
  }
} catch { lastmod = {}; }
// a cópia das opiniões publicadas: é a reserva da publicação seguinte, se o painel não responder
fs.writeFileSync(path.join(SAIDA, 'opinioes.json'), `${JSON.stringify({ opinioes }, null, 1)}\n`);
fs.writeFileSync(path.join(SAIDA, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${indexaveis.map((s) => `  <url><loc>${ctx.absoluto(s.caminho)}</loc><lastmod>${lastmod[s.caminho] || hoje}</lastmod></url>`).join('\n')}
</urlset>
`);
// Pré-visualização: fechada aos motores de busca, mas aberta aos robôs que fazem a pré-visualização
// das ligações no WhatsApp e no Facebook (sem isto, partilhar o link mostra-se sem imagem).
fs.writeFileSync(path.join(SAIDA, 'robots.txt'), producao
  ? `User-agent: *\nAllow: /\n\nSitemap: ${ctx.absoluto('/sitemap.xml')}\n`
  : 'User-agent: facebookexternalhit\nAllow: /\n\nUser-agent: WhatsApp\nAllow: /\n\nUser-agent: *\nDisallow: /\n');
// Em produção (Cloudflare): a cache dos ficheiros com o resumo no nome. Os ficheiros do
// Worker saem todos com max-age=0 (cada visita pergunta outra vez); estes nunca mudam de
// conteúdo, porque o nome muda com ele. Só grupos que não se tocam: duas regras para o
// mesmo ficheiro JUNTAM os valores (as miniaturas do painel, assets/img/miniatura-*.webp,
// não têm resumo e ficam fora — por isso as imagens não levam regra).
// A chave do IndexNow (o aviso ao Bing, ao Yandex e aos outros de que uma página mudou): é pública
// por desenho, e o ficheiro com ela na raiz é o que prova que o aviso vem de quem manda no domínio
// (12 out 2026, com o Search Console do Google).
const INDEXNOW = '0906d1066ec07d1f01adb9afcb32e413';
if (producao) fs.writeFileSync(path.join(SAIDA, `${INDEXNOW}.txt`), INDEXNOW);
if (producao) {
  const umAno = '  Cache-Control: public, max-age=31536000, immutable\n';
  /* E os cabeçalhos de segurança em todas as respostas (como no ithos e na Mimices): sem
     Cache-Control, porque duas regras para o mesmo ficheiro JUNTAM os valores. Vão depois das da
     cache (a ordem não conta para a Cloudflare). O HSTS começa curto (um dia). */
  const seguranca = '/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: SAMEORIGIN\n  Content-Security-Policy: frame-ancestors \'self\'\n  Referrer-Policy: strict-origin-when-cross-origin\n  Strict-Transport-Security: max-age=86400\n';
  fs.writeFileSync(path.join(SAIDA, '_headers'), ['/assets/site-*', '/assets/catalogo-*', '/assets/video/*'].map((r) => `${r}\n${umAno}`).join('') + seguranca);
}
fs.writeFileSync(path.join(SAIDA, '.nojekyll'), '');

// ---------------------------------------------------------------- verificação do que saiu
const problemas = [];
const todosHtml = [];
(function andar(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) andar(p); else if (f.endsWith('.html')) todosHtml.push(p); } })(SAIDA);
/* O QUE A CÉLIA ESCREVE NO PAINEL, E OS CLIENTES NAS OPINIÕES (um «{{abraço}}»), não pára a publicação por parecer um resto
   do gerador: um «{{» ou um «NaN» só conta no que não vem dos textos deles. */
const textosDe = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(textosDe) : []);
const escrito = textosDe([site, inicio, categorias, fotos, opinioes, Object.values(neutro.artigos)]).join('\n').replace(/\s+/g, ' ');
for (const f of todosHtml) {
  const html = fs.readFileSync(f, 'utf8');
  const onde = path.relative(SAIDA, f);
  for (const [lixo] of html.matchAll(/\{\{\s*[\w.]+\s*\}\}|undefined|NaN|\[object Object\]/g)) if (!escrito.includes(lixo)) problemas.push(`${onde}: contém «${lixo}»`);
  if (producao && html.includes('<mark class="por-confirmar">')) problemas.push(`${onde}: ainda tem texto por confirmar`);
  if (!html.includes('<!-- legal-comum:livro ')) problemas.push(`${onde}: falta o botão do Livro de Reclamações`);
  for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\salt="/.test(m[0])) problemas.push(`${onde}: imagem sem alt: ${m[0].slice(0, 80)}`);
  for (const m of html.matchAll(/\s(?:href|src|poster)="([^"]+)"/g)) {
    let u = m[1].replace(/&amp;/g, '&');
    if (/^(https?:|mailto:|tel:|#|data:)/.test(u)) continue;
    if (base && !u.startsWith(base + '/')) { problemas.push(`${onde}: ligação sem o prefixo ${base}: ${u}`); continue; }
    u = u.slice(base.length).split(/[?#]/)[0];
    const alvo = path.join(SAIDA, decodeURIComponent(u));
    const ok = fs.existsSync(alvo) && (fs.statSync(alvo).isFile() || fs.existsSync(path.join(alvo, 'index.html')));
    if (!ok) problemas.push(`${onde}: ligação partida: ${m[1]}`);
  }
  for (const m of html.matchAll(/\ssrcset="([^"]+)"/g)) {
    for (const parte of m[1].split(',')) {
      const u = parte.trim().split(/\s+/)[0].slice(base.length);
      if (!fs.existsSync(path.join(SAIDA, u))) problemas.push(`${onde}: imagem em falta no srcset: ${u}`);
    }
  }
  const og = html.match(/property="og:image" content="([^"]+)"/)?.[1];
  if (og && !fs.existsSync(path.join(SAIDA, og.replace(ORIGEM + base, '')))) problemas.push(`${onde}: o cartão de partilha não existe: ${og}`);
}
if (problemas.length) parar(`A publicação parou: o site saiu com ${problemas.length} problemas.`, [...new Set(problemas)].slice(0, 60).map((p) => `Gerador: ${p}`), { tecnico: true });

for (const a of avisos) console.warn(`  ! ${a}`);
console.log(`site: ${saidas.length} páginas em _site/ (${producao ? `produção, ${DOMINIO}` : base ? `pré-visualização, ${ORIGEM}${base}/` : 'local'}), ${produtos.length} artigos, hoje ${hoje}`);
