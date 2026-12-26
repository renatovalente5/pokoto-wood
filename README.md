# Pokóto Wood — o site

Loja da **Pokóto Wood** (Sandro Hora e Célia Marques, Vila Nova de Famalicão): torres de
aprendizagem, peças Pikler e mobiliário Montessori em madeira, feitos à mão e personalizados.

**Não há pagamentos no site.** O carrinho junta os artigos, mostra os portes da zona escolhida
(levantamento grátis, Portugal Continental, Madeira e Açores, Espanha) e acaba no WhatsApp, com a
encomenda escrita numa mensagem. A encomenda fica feita quando a Pokóto a confirma por lá.

- No ar: **https://pokotowood.pt** (desde 11 out 2026; o www vai para o domínio sem www). Até aí, a
  pré-visualização no GitHub Pages (renatovalente5.github.io/pokoto-wood).
- Referência de desenho escolhida pela cliente: https://atoca.pt/
- Plano, decisões e perguntas em aberto: [`docs/PLANO.md`](docs/PLANO.md)
- O painel (backoffice) da loja vive noutro repositório, `pokoto-painel`: grava aqui, um commit por
  «Gravar», e só em `content/` e `media/fotos/`. As regras dos dados são as deste repositório
  (`src/lib/regras.mjs`, copiado para lá byte a byte).

## Como se constrói

Node 22 e Python 3 com Pillow. Sem dependências npm.

```bash
node scripts/build.mjs                        # local → _site/ (servir em http://localhost:4810)
python3 -m http.server 4810 --directory _site
node scripts/build.mjs --producao              # pokotowood.pt (recusa dados legais por preencher)
node scripts/build.mjs --base=/pokoto-wood     # a pré-visualização antiga, numa base
```

O GitHub Actions (`.github/workflows/publicar.yml`) constrói com `--producao` e publica na
Cloudflare a cada push e todos os dias à meia-noite de Lisboa (as promoções e o aviso do topo têm
data de fim). O site é o Worker `pokoto-wood-site` (`wrangler.jsonc` e `worker/www.js`, que manda
o www para o domínio sem www), na conta Cloudflare do Renato; os termos do GitHub Pages não deixam
lá uma loja. O workflow precisa do segredo `CLOUDFLARE_API_TOKEN` (Account › Workers Scripts:
Edit e Account › Account Settings: Read) e da variável `CLOUDFLARE_ACCOUNT_ID`.

## Onde está cada coisa

| | |
|---|---|
| `content/site.json` | marca, contactos, dados legais, aviso do topo, zonas de entrega, prazos, pagamento |
| `content/produtos/*.json` | um ficheiro por artigo (o nome do ficheiro é o endereço) |
| `content/categorias.json` | as quatro categorias |
| `content/inicio.json` | os textos e as fotografias da página inicial |
| `content/paginas/*.md` | páginas de texto (sobre nós, personalização, legais…), com marcadores `{{…}}` |
| `content/fotos.json` | texto alternativo e ponto de foco de cada fotografia |
| `media/fotos/` | as fotografias que o site usa (as versões web, e a miniatura e a grande que o painel mostra, faz o `scripts/imagens.py`) |
| `src/lib/regras.mjs` | as regras dos dados: as mesmas no gerador, no painel e no Worker dele |
| `media/video/` | vídeos (MP4 sem som) e a imagem de capa de cada um |
| `media/legal/` | o aviso oficial da garantia da Comissão Europeia — **não se edita** |
| `src/` | modelos das páginas, CSS, JavaScript (carrinho incluído) e letras |
| `scripts/preparar-fotos.py` | só num Mac: tira o fundo às fotografias de produto (Vision) e corta as colagens |

O material do cliente (conversa do WhatsApp, fotografias originais, áudios) está em `_cliente/`,
fora do git.

## Regras que o gerador faz cumprir

- Os dados legais (identificação, NIF, morada, WhatsApp, prazos, pagamento) vêm só de
  `content/site.json`, por marcadores — nunca escritos à mão nas páginas. Em pré-visualização o que
  falta aparece marcado «[por confirmar: …]»; em produção a construção pára.
- Sem alegações ambientais genéricas («ecológico», «sustentável»…) nem certificações que não
  temos (CE, EN 71, FSC): a construção pára (Diretiva (UE) 2024/825).
- Toda a ligação interna, imagem e cartão de partilha tem de existir; nenhuma página sai com
  `undefined`, `NaN` ou `{{`.
- O preço de uma promoção acaba sozinho na data de fim (no site e no carrinho, com a mesma regra).
- **O que se escreve ou se esconde no painel nunca pára a publicação por isso** (26 dez 2026): uma ligação para
  um artigo que saiu do site, ou para uma categoria que ficou sem artigos (numa descrição, no «Como segue», numa
  categoria, no aviso do topo, no botão da capa, na entrega e no IVA), deixa só as palavras; um `{{` que venha
  desses textos ou de uma opinião não conta como resto. Uma categoria sem artigos sai dos menus, do rodapé, da
  loja e do Google; a página dela diz que de momento não há artigos. Nas páginas de texto, que são do Renato, um
  endereço que nunca existiu continua a parar.
- Os portes de uma zona por dizer são «a confirmar», e 0 é grátis. O pagamento do carrinho e da mensagem é o de
  `entrega.pagamento`: a frase curta («MB WAY ou transferência bancária») vale enquanto esse texto for o de
  origem (`PAGAMENTO`, em `scripts/build.mjs`); mudado no painel, vai o texto novo por inteiro.
