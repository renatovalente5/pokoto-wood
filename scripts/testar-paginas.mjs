#!/usr/bin/env node
// AS PÁGINAS DE TEXTO (content/paginas, com os marcadores {{…}}): o HTML que o gerador escreve.
//
//   node scripts/testar-paginas.mjs          (precisa da cache das imagens: python3 scripts/imagens.py)
//
// Cada construção faz-se com o --conteudo= e o --saida= do gerador, numa pasta temporária, a partir de
// uma cópia do content/ e com a cache das imagens (--sem-imagens): nunca se mexe no content/ nem no
// _site/. O conteúdo é da Pokóto, que o muda no painel: os testes não afirmam o que o content/ diz hoje;
// cada um põe na sua cópia os dados de que precisa (e as páginas de ensaio são só dele).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { esc } from '../src/templates/util.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let certos = 0;
function teste(nome, fn) {
  try {
    fn();
    certos++;
    console.log(`  ✓ ${nome}`);
  } catch (e) {
    process.exitCode = 1;
    console.error(`  ✗ ${nome}\n${e.stack}`);
  }
}

if (!fs.existsSync(path.join(RAIZ, '.cache/imagens/manifesto.json'))) {
  console.error('  ✗ Faltam as imagens (.cache/imagens): corra primeiro «python3 scripts/imagens.py».');
  process.exit(1);
}
const temporaria = fs.mkdtempSync(path.join(os.tmpdir(), 'pokoto-paginas-'));
process.on('exit', () => fs.rmSync(temporaria, { recursive: true, force: true }));

/* Uma cópia do content/ (o media/, os modelos e a cache das imagens são sempre os do repositório). */
function conteudo(nome) {
  const destino = path.join(temporaria, nome, 'content');
  fs.cpSync(path.join(RAIZ, 'content'), destino, { recursive: true });
  return destino;
}
/* O gerador sobre essa cópia, para o _site/ ao lado dela. Sem o GITHUB_ACTIONS: as anotações ::error
   das construções que param de propósito não podem chegar ao painel. */
function construir(dir, args = []) {
  const saida = path.join(path.dirname(dir), '_site');
  const r = spawnSync(process.execPath, ['scripts/build.mjs', '--sem-imagens', `--conteudo=${dir}`, `--saida=${saida}`, ...args], { cwd: RAIZ, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '' } });
  return { saida, codigo: r.status, texto: `${r.stdout}\n${r.stderr}` };
}
function json(dir, rel, mudar) {
  const f = path.join(dir, rel);
  const dados = JSON.parse(fs.readFileSync(f, 'utf8'));
  mudar(dados);
  fs.writeFileSync(f, `${JSON.stringify(dados, null, 2)}\n`);
}

/* Os parágrafos partidos no <main> de uma página: o texto que fica solto onde entra o Markdown das
   páginas de texto (o <article class="texto">), fora de um <p>, de um título ou de uma lista (um
   parágrafo que perdeu o <p> e se cola ao de baixo), e um bloco dentro de um <p> (o browser fecha o
   <p> antes dele). → as descrições */
const DO_MARKDOWN = /(^|\s)texto(\s|$)/;
const BLOCOS = new Set(['article', 'aside', 'blockquote', 'details', 'div', 'dl', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul']);
const COM_TEXTO = new Set([...BLOCOS, 'li', 'dd', 'dt', 'td', 'th', 'caption', 'figcaption', 'summary', 'legend', 'label', 'button']);
const VAZIOS = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
function paragrafosPartidos(html) {
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>')).replace(/<!--[\s\S]*?-->|<(svg|script|style|template)\b[\s\S]*?<\/\1>/g, '');
  const pilha = [];
  const out = [];
  for (const [, fecho, etiqueta, atributos, texto] of main.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g)) {
    if (texto !== undefined) {
      if (!texto.trim()) continue;
      for (let i = pilha.length - 1; i >= 0; i--) {
        if (/^(a|button)$/.test(pilha[i].nome) && pilha[i].classe) break; // um botão ou uma ligação dos modelos
        if (COM_TEXTO.has(pilha[i].nome)) {
          if (DO_MARKDOWN.test(pilha[i].classe)) out.push(`texto fora de um parágrafo: «${texto.trim().slice(0, 60)}»`);
          break;
        }
      }
      continue;
    }
    const nome = etiqueta.toLowerCase();
    if (fecho) {
      const i = pilha.map((x) => x.nome).lastIndexOf(nome);
      if (i >= 0) pilha.length = i;
      continue;
    }
    if (BLOCOS.has(nome) && pilha.some((x) => x.nome === 'p')) out.push(`<${nome}> dentro de um <p>`);
    if (!VAZIOS.has(nome) && !atributos.endsWith('/')) pilha.push({ nome, classe: /\sclass="([^"]*)"/.exec(atributos)?.[1] || '' });
  }
  return out;
}

console.log('páginas de texto');
const PRAZO = 'Entre duas e três semanas, depois de confirmada a encomenda.';
const PAGAMENTO = 'MB WAY ou transferência bancária.';

teste('um parágrafo que é só um marcador fica num <p> (a identificação, o email, o prazo e o pagamento por dizer…) e os de bloco não (a tabela dos portes, o aviso da gravação, os botões, a privacidade, a figura)', () => {
  const dir = conteudo('marcadores-sozinhos');
  const pagina = path.join(dir, 'paginas/ensaio-marcadores.md');
  // os marcadores que existem, pelo próprio gerador (um marcador que não existe pára-o e diz quais há)
  fs.writeFileSync(pagina, 'titulo: Ensaio dos marcadores\n---\n{{ensaio.inexistente}}\n');
  const lista = construir(dir);
  const marcadores = /o marcador «\{\{ensaio\.inexistente\}\}» não existe \(existem: ([^)]+)\)/.exec(lista.texto)?.[1].split(', ') || [];
  assert.ok(lista.codigo !== 0 && marcadores.includes('empresa.identificacao') && marcadores.includes('avisoGarantia'), `o gerador não disse os marcadores que existem:\n${lista.texto}`);
  // uma página só dos testes (as de content/paginas são do Renato), com cada marcador sozinho num parágrafo
  fs.writeFileSync(pagina, `titulo: Ensaio dos marcadores\n---\n${marcadores.map((m) => `## Ensaio ${m}\n\n{{${m}}}\n`).join('\n')}`);
  const paginas = fs.readdirSync(path.join(dir, 'paginas')).filter((f) => f.endsWith('.md')).map((f) => `${f.slice(0, -3)}/index.html`);
  // com os dados legais por dizer (os «[por confirmar: …]») e ditos
  for (const [quando, nome, prazo, pagamento] of [['por dizer', '', '', ''], ['ditos', 'Nome de Ensaio', PRAZO, PAGAMENTO]]) {
    json(dir, 'site.json', (s) => {
      Object.assign(s.empresa, { nome, nif: nome ? '123456789' : '' });
      Object.assign(s.entrega, { prazo, pagamento });
    });
    const r = construir(dir);
    assert.equal(r.codigo, 0, `dados legais ${quando}: não construiu\n${r.texto}`);
    const ensaio = fs.readFileSync(path.join(r.saida, 'ensaio-marcadores/index.html'), 'utf8');
    for (const m of ['empresa.identificacao', 'email', 'prazo', 'pagamento']) assert.match(ensaio, new RegExp(`Ensaio ${m.replace('.', '\\.')}</h2>\\s*<p>`), `dados legais ${quando}: o {{${m}}} sozinho não ficou num <p>`);
    if (nome) {
      assert.ok(ensaio.includes(`<p><strong>${esc(nome)}</strong>`), 'a identificação sozinha não ficou num <p>');
      for (const t of [PAGAMENTO, PRAZO]) assert.ok(ensaio.includes(`<p>${esc(t)}</p>`), `«${t}» sozinho não ficou num <p>`);
    }
    for (const rel of paginas) assert.deepEqual(paragrafosPartidos(fs.readFileSync(path.join(r.saida, rel), 'utf8')), [], `dados legais ${quando}: ${rel}`);
  }
});

/* (22 nov 2026, o Renato) A livre resolução diz o prazo e onde estão as condições, sem empurrar o cliente
   para desistir: nada de «sem dar justificação», «sem indicar o motivo», «basta dizer-nos» nem «veja como».
   O «sem demora injustificada» (o dever de quem devolve) é legítimo. */
teste('a desistência sem frases que empurram o cliente para desistir (desistir, termos e perguntas frequentes)', () => {
  const r = construir(conteudo('desistencia'));
  assert.equal(r.codigo, 0, `não construiu\n${r.texto}`);
  for (const rel of ['desistir', 'termos-e-condicoes', 'perguntas-frequentes']) {
    const html = fs.readFileSync(path.join(r.saida, rel, 'index.html'), 'utf8');
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    assert.match(main, /14 dias/, `${rel}: sem os 14 dias`);
    assert.doesNotMatch(main, /(?<!in)justifica|motivo|basta|vê como|veja como/i, `${rel}: uma frase que empurra para desistir`);
  }
  assert.match(fs.readFileSync(path.join(r.saida, 'termos-e-condicoes/index.html'), 'utf8'), /Para desistir, diga-nos pelo WhatsApp, por email/);
});

console.log(process.exitCode ? '\nHá testes a falhar.' : `\n${certos} ${certos === 1 ? 'teste passou' : 'testes passaram'}.`);
