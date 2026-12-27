#!/usr/bin/env node
// AS PÁGINAS DE TEXTO (content/paginas, com os marcadores {{…}}) E O QUE SE MUDA NO PAINEL: o HTML que
// o gerador escreve.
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
import { conferirAssinatura } from '../src/assinatura-r-digital.mjs';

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
function construir(dir, args = [], ambiente = {}) {
  const saida = path.join(path.dirname(dir), '_site');
  const r = spawnSync(process.execPath, ['scripts/build.mjs', '--sem-imagens', `--conteudo=${dir}`, `--saida=${saida}`, ...args], { cwd: RAIZ, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', ...ambiente } });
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
  const dir = conteudo('desistencia');
  // (o prazo, o pagamento, o levantamento e o IVA entram nestas páginas, e são o que lá se escrever no painel)
  json(dir, 'site.json', (s) => { Object.assign(s.entrega, { prazo: PRAZO, pagamento: PAGAMENTO, levantamento: '', notaVariosArtigos: '' }); s.empresa.iva = 'IVA incluído.'; });
  const r = construir(dir);
  assert.equal(r.codigo, 0, `não construiu\n${r.texto}`);
  for (const rel of ['desistir', 'termos-e-condicoes', 'perguntas-frequentes']) {
    const html = fs.readFileSync(path.join(r.saida, rel, 'index.html'), 'utf8');
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    assert.match(main, /14 dias/, `${rel}: sem os 14 dias`);
    assert.doesNotMatch(main, /(?<!in)justifica|motivo|basta|vê como|veja como/i, `${rel}: uma frase que empurra para desistir`);
  }
  assert.match(fs.readFileSync(path.join(r.saida, 'termos-e-condicoes/index.html'), 'utf8'), /Para desistir, diga-nos pelo WhatsApp, por email/);
});

/* (27 dez 2026) Uma promoção acaba à meia-noite, o carrinho muda logo e o site só muda quando se publica: cada preço
   de promoção leva a data e o preço que vem a seguir, para o site.js os trocar, e o robô publica às 00:15 de Lisboa
   tanto no verão (23:15 UTC) como no inverno (00:15 UTC). */
teste('uma promoção que acaba leva, em cada preço e em cada selo, a data e o preço normal que vem a seguir', () => {
  const dir = conteudo('fim-da-promocao');
  const slug = fs.readdirSync(path.join(dir, 'produtos')).map((f) => f.slice(0, -5)).find((s) => { const p = JSON.parse(fs.readFileSync(path.join(dir, `produtos/${s}.json`), 'utf8')); return p.publicado !== false && p.vendaIsolada !== false; });
  json(dir, `produtos/${slug}.json`, (p) => Object.assign(p, { preco: 111, precoAnterior: 222, promocaoAte: '2099-12-31' }));
  const r = construir(dir);
  assert.equal(r.codigo, 0, `não construiu\n${r.texto}`);
  for (const rel of ['', 'loja', `produtos/${slug}`]) {
    const html = fs.readFileSync(path.join(r.saida, rel, 'index.html'), 'utf8');
    const precos = [...html.matchAll(/<(?:p|span) class="(?:nav__)?preco [^"]*--promocao[^"]*"([^>]*)>([\s\S]*?)<\/s>/g)];
    assert.ok(precos.some(([, a]) => a.includes('data-ate="2099-12-31"') && /data-depois="222\s€"/.test(a)), `${rel || 'início'}: o preço de promoção não diz quando acaba nem o que vem a seguir`);
    for (const [, atributos, dentro] of precos) assert.equal(/data-depois="([^"]+)"/.exec(atributos)?.[1], /<\/span>([^<]+)$/.exec(dentro)[1], `${rel || 'início'}: o preço que vem a seguir não é o riscado`);
    for (const [selo] of html.matchAll(/<span class="selo selo--promocao"[^>]*>/g)) assert.match(selo, /data-ate="\d{4}-\d\d-\d\d"/, `${rel || 'início'}: um selo de promoção sem a data`);
  }
  const robo = fs.readFileSync(path.join(RAIZ, '.github/workflows/publicar.yml'), 'utf8');
  for (const hora of ["cron: '15 23 * * *'", "cron: '15 0 * * *'"]) assert.ok(robo.includes(hora), `o robô não publica às ${hora}`);
});

/* (27 dez 2026) O carrinho não pede o email: nada de prometer uma confirmação por email. As condições vão na própria
   mensagem, e a privacidade não diz que não há dados de clientes nas páginas (há peças com nomes nas fotografias). */
teste('as páginas dizem o que se faz: a confirmação fica na conversa, com a ligação para as condições', () => {
  const r = construir(conteudo('o-que-se-faz'));
  assert.equal(r.codigo, 0, `não construiu\n${r.texto}`);
  for (const rel of ['termos-e-condicoes', 'como-encomendar', 'carrinho', 'perguntas-frequentes']) assert.doesNotMatch(fs.readFileSync(path.join(r.saida, rel, 'index.html'), 'utf8'), /enviamos-lhe (a confirmação )?por email/, `${rel}: promete um email que o carrinho não pede`);
  assert.match(fs.readFileSync(path.join(RAIZ, 'src/scripts/carrinho.js'), 'utf8'), /`Condições: \$\{new URL\('termos-e-condicoes\/'/, 'a mensagem não leva a ligação para as condições');
  const privacidade = fs.readFileSync(path.join(r.saida, 'politica-de-privacidade/index.html'), 'utf8');
  assert.doesNotMatch(privacidade, /não publicamos dados pessoais de clientes|e\/ou perfil/);
  assert.match(privacidade, /quiser que os tiremos/);
});

// ---------------------------------------------------------------- o que se muda no painel
console.log('o que se escreve, esconde e deixa vazio no painel');
const ler = (r, rel) => fs.readFileSync(path.join(r.saida, rel, 'index.html'), 'utf8');
const semMarcas = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const daSecao = (html, de, ate) => { const i = html.indexOf(de); return i < 0 ? '' : html.slice(i, html.indexOf(ate, i)); };
/* O conteúdo de que estes testes precisam: os artigos da loja saem do site, e ficam três só deles, na primeira categoria.
   → { dir, cat, vazias: [slugs das outras categorias], slugs } */
function comArtigos(nome) {
  const dir = conteudo(nome);
  const cats = JSON.parse(fs.readFileSync(path.join(dir, 'categorias.json'), 'utf8')).map((c) => c.slug);
  const foto = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'fotos.json'), 'utf8'))).find((f) => fs.existsSync(path.join(RAIZ, 'media/fotos', `${f}.jpg`)));
  for (const f of fs.readdirSync(path.join(dir, 'produtos'))) json(dir, `produtos/${f}`, (a) => { a.publicado = false; });
  const slugs = ['ensaio-um', 'ensaio-dois', 'ensaio-tres'];
  for (const s of slugs) fs.writeFileSync(path.join(dir, 'produtos', `${s}.json`), `${JSON.stringify({ nome: `Artigo ${s}`, categoria: cats[0], resumo: 'Uma peça de ensaio.', descricao: 'Só dos testes.', preco: 5, fotos: [foto], envio: { continente: 5, ilhas: 9, espanha: 12.5 } }, null, 2)}\n`);
  json(dir, 'site.json', (s) => { Object.assign(s.entrega, { prazo: PRAZO, pagamento: PAGAMENTO, notaVariosArtigos: '' }); });
  return { dir, cat: cats[0], vazias: cats.slice(1), slugs };
}

teste('uma ligação para um artigo ou uma categoria que saiu do site (numa descrição, no «Como segue», numa categoria, no aviso do topo, no botão da capa, numa página de texto e nos textos da entrega e do IVA) deixa só as palavras, e não pára a publicação; um «{{» dos textos do painel ou de uma opinião também não', () => {
  const { dir, cat, vazias, slugs: [UM, DOIS] } = comArtigos('ligacoes');
  const texto = `Veja [a que saiu](/produtos/${DOIS}/), [a vazia](/loja/${vazias[0]}/), [a que nunca houve](/nada/) e [a loja](/loja/).`;
  const SAI = 'Veja a que saiu, a vazia, a que nunca houve e <a href="/loja/">a loja</a>.';
  json(dir, `produtos/${DOIS}.json`, (a) => { a.publicado = false; });
  json(dir, `produtos/${UM}.json`, (a) => { a.nome = 'Cama NaNa'; a.descricao = `${texto}\n\n## Carrinho\n\nUma chaveta {{ sozinha, e {{nome}}.`; a.montagem = `**Vai montada.** ${texto}`; });
  json(dir, 'categorias.json', (c) => { c[0].resumo = `${texto}\n\n## Carrinho\n\nMais texto.`; });
  const comSinais = (n) => `${n}: ${texto} Feito & entregue com "amor" <3.`;
  json(dir, 'site.json', (s) => {
    s.aviso = { texto: 'Aviso de ensaio', ate: '', ligacao: `/produtos/${DOIS}/` };
    Object.assign(s.entrega, { prazo: comSinais('Prazo'), pagamento: comSinais('Pagamento'), levantamento: comSinais('Levantamento'), notaVariosArtigos: comSinais('Vários') }); s.empresa.iva = comSinais('IVA');
  });
  json(dir, 'inicio.json', (h) => { h.capa.ligacao = `/loja/${vazias[0]}/`; });
  fs.appendFileSync(path.join(dir, 'paginas/garantia.md'), `\n\nVeja [esta peça](/produtos/${DOIS}/) e [estas](/loja/${vazias[0]}/).\n`);
  const opinioes = path.join(path.dirname(dir), 'opinioes.json');
  fs.writeFileSync(opinioes, JSON.stringify({ opinioes: [{ id: 'ensaio', artigo: UM, nome: 'Ana', localidade: '', estrelas: 5, texto: 'Um {{abraço}} & obrigada', data: '2026-01-02' }] }));
  const r = construir(dir, [], { OPINIOES_FICHEIRO: opinioes });
  assert.equal(r.codigo, 0, `não construiu\n${r.texto}`);
  const ficha = ler(r, `produtos/${UM}`);
  for (const [onde, html] of [['a descrição', daSecao(ficha, 'class="produto__resumo"', '</div>')], ['«Como segue»', daSecao(ficha, '<strong>Vai montada.</strong>', '</p>')], ['a categoria', ler(r, `loja/${cat}`)]]) assert.ok(html.includes(SAI), `${onde}: as ligações`);
  for (const [onde, html] of [['a ficha', ficha], ['a categoria', ler(r, `loja/${cat}`)]]) {
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], `um id repetido n${onde}`);
  }
  assert.ok(ficha.includes('Um {{abraço}} &amp; obrigada'), 'a opinião não saiu como foi escrita');
  const inicio = ler(r, '');
  assert.match(inicio, /<div class="aviso"><p>Aviso de ensaio<\/p><\/div>/);
  assert.match(daSecao(inicio, 'class="capa__texto"', '</div>'), /<a class="botao botao--mel" href="\/loja\/">/);
  assert.ok(ler(r, 'garantia').includes('Veja esta peça e estas.'), 'a página de texto');
  for (const [rel, nomes] of [['como-encomendar', ['Prazo', 'Pagamento', 'Levantamento', 'Vários']], ['termos-e-condicoes', ['Prazo', 'Pagamento', 'IVA', 'Vários']]]) for (const n of nomes) assert.ok(ler(r, rel).includes(`${n}: ${SAI} Feito &amp; entregue com &quot;amor&quot; &lt;3.`), `${rel}: ${n}, e os sinais escapados uma vez`);
  // numa página do Renato, um endereço que nunca houve continua a parar a construção
  fs.appendFileSync(path.join(dir, 'paginas/garantia.md'), '\n\n[Nada](/nada/)\n');
  const mau = construir(dir);
  assert.ok(mau.codigo !== 0 && /garantia\/index\.html: ligação partida: \/nada\//.test(mau.texto), `não parou\n${mau.texto}`);
});

teste('uma categoria sem artigos no site sai dos menus, do rodapé, da loja e do Google, e a página dela di-lo; e o que fica vazio (a frase do rodapé, as redes, o telefone, o levantamento) não deixa um sítio vazio', () => {
  const { dir, cat, vazias, slugs: [UM, ...outros] } = comArtigos('vazios');
  for (const s of outros) json(dir, `produtos/${s}.json`, (a) => { a.publicado = false; });
  json(dir, 'site.json', (s) => { s.assinatura = ''; s.entrega.levantamento = ''; Object.assign(s.contactos, { telefone: '', instagram: '', facebook: '' }); });
  const r = construir(dir);
  assert.equal(r.codigo, 0, `não construiu\n${r.texto}`);
  const [inicio, loja] = [ler(r, ''), ler(r, 'loja')];
  for (const [onde, html] of [['o menu', daSecao(inicio, '<nav class="nav"', '</nav>')], ['o menu do telemóvel', daSecao(inicio, '<nav class="menu__nav"', '</nav>')], ['o rodapé', daSecao(inicio, '<footer', '</footer>')], ['a loja', daSecao(loja, '<nav class="chips"', '</nav>')]]) {
    assert.ok(html.includes(`href="/loja/${cat}/"`), `${onde}: falta a que tem artigos`);
    for (const v of vazias) assert.ok(!html.includes(`href="/loja/${v}/"`), `${onde}: tem uma categoria vazia, ${v}`);
  }
  const vazia = ler(r, `loja/${vazias[0]}`);
  assert.match(vazia, /<p class="loja__vazia">De momento não temos artigos aqui\. <a href="\/loja\/">Ver toda a loja<\/a><\/p>/);
  assert.ok(!vazia.includes('loja__conta') && !fs.readFileSync(path.join(r.saida, 'sitemap.xml'), 'utf8').includes(`/loja/${vazias[0]}/`), 'a categoria vazia conta artigos, ou está no mapa do site');
  assert.ok(!inicio.includes('rodape__assinatura') && !/<ul class="redes[^"]*"><\/ul>/.test(inicio) && !inicio.includes('redes--menu'), 'o rodapé ou o menu têm um sítio vazio');
  assert.deepEqual(conferirAssinatura(inicio), []);
  assert.ok(!ler(r, `produtos/${UM}`).includes('class="relacionados"'), '«Os pequenos também adoram» sem nada');
  const como = ler(r, 'como-encomendar');
  assert.ok(/<h2[^>]*>Pagamento<\/h2>/.test(como) && !/<h2[^>]*>Levantamento<\/h2>/.test(como), 'o título do levantamento sem nada por baixo');
  const contactos = ler(r, 'contactos');
  assert.match(contactos, /<meta name="description" content="[^"]*: WhatsApp e email\. Oficina em /);
  assert.ok(contactos.includes('Respondemos pelo WhatsApp ou por email.'), 'os contactos prometem redes que não há');
});

teste('os portes por dizer são «a confirmar» e 0 é grátis, na ficha, no quadro e em «Como encomendar»; uma peça que só se vende com outra manda para ela, ou para o WhatsApp se nenhuma a oferece', () => {
  const { dir, slugs: [UM, DOIS, TRES] } = comArtigos('portes');
  json(dir, `produtos/${UM}.json`, (a) => { a.nome = 'Banco'; a.envio = { continente: 12, ilhas: null, espanha: 0 }; a.complementos = [{ produto: DOIS, envioExtra: { continente: 5.5, ilhas: 0, espanha: 0 } }]; a.personalizacao = { disponivel: true, obrigatoria: true }; });
  for (const s of [DOIS, TRES]) json(dir, `produtos/${s}.json`, (a) => { a.vendaIsolada = false; });
  const r = construir(dir);
  assert.equal(r.codigo, 0, `não construiu\n${r.texto}`);
  const ficha = ler(r, `produtos/${UM}`);
  assert.match(semMarcas(daSecao(ficha, '<strong>Envio:</strong>', '</p>')), /12 € · .* a confirmar · .* grátis · levantamento grátis na oficina$/);
  const linhas = (html) => [...html.matchAll(/<tr[^>]*><th scope="row"[^>]*>([\s\S]*?)<\/th>([\s\S]*?)<\/tr>/g)].map((m) => [semMarcas(m[1]), ...[...m[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => semMarcas(x[1]).replace(/\s/g, ' '))]);
  const quadro = linhas(daSecao(ficha, '<th scope="col">Entrega</th>', '</table>')).map(([, ...x]) => x);
  assert.deepEqual(quadro, [['Grátis', 'Grátis'], ['12 €', '17,50 €'], ['a confirmar', 'a confirmar'], ['Grátis', 'Grátis']]);
  const tabela = linhas(daSecao(ler(r, 'como-encomendar'), 'quadro--portes', '</table>'));
  assert.deepEqual(tabela, [['Banco', '12 €', 'a confirmar', 'Grátis'], [`Banco + artigo ${DOIS}`, '17,50 €', 'a confirmar', 'Grátis']]);
  assert.ok(ficha.includes('O nome vai gravado na peça.'), 'a gravação obrigatória de uma peça que não é a régua');
  assert.ok(!ler(r, `produtos/${DOIS}`).includes('<strong>Envio:</strong>') && !ler(r, `produtos/${DOIS}`).includes('shippingDetails'), 'os portes de uma peça que só se vende com outra são os da outra');
  const so = daSecao(ler(r, `produtos/${DOIS}`), 'class="so-complemento"', '</form>');
  assert.ok(semMarcas(so).includes('Esta peça só se vende com outra: Banco . Junte-a na página dela:') && so.includes(`href="/produtos/${UM}/?com=${DOIS}"`), 'a peça que só se vende com outra');
  assert.match(daSecao(ler(r, `produtos/${TRES}`), 'class="so-complemento"', '</div>\n      </div>'), /fale connosco pelo WhatsApp:<\/p>\s*<div class="so-complemento__botoes"><a class="botao botao--whatsapp" href="https:\/\/wa\.me\//);
});

teste('o carrinho, a mensagem da encomenda e o que se diz ao Google seguem o que está escrito no painel: o pagamento, o prazo e a conta do Instagram', () => {
  const { dir, slugs: [UM] } = comArtigos('segue');
  const HOJE = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  const catalogo = (r) => JSON.parse(fs.readFileSync(path.join(r.saida, 'assets', fs.readdirSync(path.join(r.saida, 'assets')).find((f) => /^catalogo-/.test(f))), 'utf8'));
  const dias = (r) => { const p = [...ler(r, `produtos/${UM}`).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((x) => x['@type'] === 'Product'); const h = p.offers.shippingDetails[0].deliveryTime.handlingTime; return h ? [h.minValue, h.maxValue] : null; };
  const DE_ORIGEM = 'O pagamento é feito na totalidade no ato da encomenda, por MB WAY ou transferência bancária. Quando confirmarmos a encomenda, enviamos os dados para o pagamento pelo WhatsApp.';
  for (const [pagamento, noCarrinho, naMensagem, prazo, tempo] of [
    [DE_ORIGEM, 'Pagamento por MB WAY ou transferência bancária, na totalidade: enviamos-lhe os dados depois de confirmar.', 'MB WAY ou transferência bancária', 'Fica pronta em 2 a 3 semanas, a contar do pagamento.', [10, 15]],
    ['Metade **na encomenda** e metade antes do envio, por MB WAY.', 'Metade <strong>na encomenda</strong> e metade antes do envio, por MB WAY.', 'Metade na encomenda e metade antes do envio, por MB WAY.', 'Fica pronta em 4 semanas.', [20, 20]],
    [DE_ORIGEM, 'Pagamento por MB WAY', 'MB WAY ou transferência bancária', 'Combinamos o prazo consigo.', null],
  ]) {
    json(dir, 'site.json', (s) => { Object.assign(s.entrega, { pagamento, prazo }); s.contactos = { ...HOJE.contactos, instagram: 'ensaio.conta' }; });
    const r = construir(dir);
    assert.equal(r.codigo, 0, `não construiu\n${r.texto}`);
    assert.ok(ler(r, 'carrinho').includes(`<li>${noCarrinho}`), `o carrinho não diz «${noCarrinho}»`);
    assert.equal(catalogo(r).pagamento, naMensagem);
    assert.deepEqual(dias(r), tempo, `«${prazo}» para o Google`);
    assert.ok(ler(r, '').includes('<span>Seguir @ensaio.conta</span>'), 'o botão do Instagram');
  }
});

console.log(process.exitCode ? '\nHá testes a falhar.' : `\n${certos} ${certos === 1 ? 'teste passou' : 'testes passaram'}.`);
