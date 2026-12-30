/* Pokóto Wood — o comportamento das páginas (sem dependências).
   O carrinho está em carrinho.js; os dois vão no mesmo ficheiro, este primeiro. */
/* As visitas do site: a página e de onde se veio, sem cookies nem nada guardado no browser. Recarregar ou voltar atrás não é outra visita. */
try { if (!navigator.webdriver) navigator.sendBeacon('/visita', JSON.stringify({ c: location.pathname, o: /^(reload|back_forward)$/.test((performance.getEntriesByType('navigation')[0] || {}).type) ? location.hostname : document.referrer ? new URL(document.referrer).hostname : '' })); } catch (e) { /* contar nunca estraga a página */ }

(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const menosMovimento = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hojeLisboa = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const ICONE_PAUSA = '<svg class="icone" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M9 6.5v11M15 6.5v11"/></svg>';
  const ICONE_TOCAR = '<svg class="icone" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 5.5v13l10.5-6.5L8 5.5Z"/></svg>';

  // ---------------------------------------------------------------- o anel do foco
  // Ao abrir o menu, o foco vai para o primeiro elemento (o logótipo), como deve, e o Safari do
  // iPhone desenha-lhe o anel mesmo depois de um toque: uma moldura verde que só confunde. Guarda-se
  // como foi a última interacção: um toque ou um clique escondem o anel (o CSS, em
  // html[data-entrada="ponteiro"]); uma tecla volta a mostrá-lo, para quem navega pelo teclado.
  const raiz = document.documentElement;
  addEventListener('pointerdown', () => { raiz.dataset.entrada = 'ponteiro'; }, { capture: true, passive: true });
  addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey) delete raiz.dataset.entrada; }, { capture: true });

  // ---------------------------------------------------------------- a origem dos anúncios
  // Os links dos anúncios levam ?origem=meta ou ?origem=google (plano de anúncios, 16 out 2026).
  // Sem cookies nem armazenamento: a marca segue no endereço, de ligação interna em ligação
  // interna, até ao carrinho, que a junta à mensagem do WhatsApp (carrinho.js). Quem chega de
  // outra forma não leva nada.
  const origem = new URLSearchParams(location.search).get('origem');
  if (/^(meta|google)$/.test(origem || '')) {
    const marcar = (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.searchParams.has('origem')) return;
      if (url.pathname === location.pathname && url.hash) return; // âncora na mesma página
      url.searchParams.set('origem', origem);
      a.href = url.href;
    };
    addEventListener('click', marcar, { capture: true });
    addEventListener('auxclick', marcar, { capture: true });
  }

  // ---------------------------------------------------------------- etiquetas em duas linhas
  // Partido em duas linhas, o texto deixava a caixa com a largura toda e um vazio à direita. Mede-se
  // a linha mais comprida e a caixa fica à medida dela (outra vez quando as letras chegam e quando
  // a janela muda de largura).
  const etiquetas = $$('.etiqueta');
  function ajustarEtiquetas() {
    for (const e of etiquetas) {
      e.style.width = '';
      e.classList.remove('etiqueta--linhas');
      const r = document.createRange();
      r.selectNodeContents(e);
      const linhas = Array.from(r.getClientRects()).filter((l) => l.width > 0);
      if (linhas.length < 2) continue;
      const cs = getComputedStyle(e);
      const lados = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((t, k) => t + parseFloat(cs[k]), 0);
      e.style.width = `${Math.ceil(Math.max(...linhas.map((l) => l.width)) + lados + 1)}px`;
      e.classList.add('etiqueta--linhas');
    }
  }
  if (etiquetas.length) {
    ajustarEtiquetas();
    if (document.fonts) document.fonts.ready.then(ajustarEtiquetas);
    let pedido = 0;
    addEventListener('resize', () => { cancelAnimationFrame(pedido); pedido = requestAnimationFrame(ajustarEtiquetas); });
  }

  // ---------------------------------------------------------------- o que acaba numa data
  // O site só muda quando se publica; o aviso «até 15 de outubro» sai sozinho no dia 16, e os preços de
  // promoção dão lugar ao normal (data-depois) à mesma hora a que o carrinho passa a cobrá-lo.
  $$('[data-ate]').forEach((e) => {
    if (hojeLisboa() <= e.dataset.ate) return;
    if (!e.dataset.depois) { e.hidden = true; return; }
    $('s', e).remove();
    e.classList.remove('preco--promocao', 'nav__preco--promocao');
    ($('.preco__atual, b', e) || e).lastChild.nodeValue = e.dataset.depois;
  });

  // ---------------------------------------------------------------- menu e gaveta do carrinho
  // A página por trás fica trancada pelo CSS (html:has(dialog[open])): derivado do próprio
  // diálogo, nunca de uma classe que se põe e tira (um «close» perdido deixava-a presa).
  const dialogos = $$('dialog');
  dialogos.forEach((d) => {
    if (d.open) d.close(); // o Chrome repõe o «open» ao voltar atrás: abre-se outra vez à mão
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); // clique no fundo
    // por delegação: o conteúdo da gaveta é desenhado depois, pelo carrinho.js
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-fechar]')) { d.close(); return; }
      const a = e.target.closest('a[href]');
      if (a && !a.target) d.close();
    });
  });
  function abrir(id, origem) {
    const d = document.getElementById(id);
    if (!d || d.open) return;
    d.showModal();
    d._origem = origem || null;
    if (id === 'carrinho' && window.PokotoCarrinho) window.PokotoCarrinho.desenharGaveta();
  }
  dialogos.forEach((d) => d.addEventListener('close', () => { if (d._origem && document.contains(d._origem)) d._origem.focus(); }));
  $$('[data-abrir]').forEach((b) => b.addEventListener('click', (e) => {
    if (b.dataset.abrir === 'carrinho' && document.body.classList.contains('pagina-carrinho')) return; // já está no carrinho
    e.preventDefault();
    abrir(b.dataset.abrir, b);
  }));
  window.PokotoAbrir = abrir;

  // ---------------------------------------------------------------- a loja no menu do computador
  // «Loja» abre o painel com as categorias e os artigos todos: com um clique (ou Enter e Espaço) e,
  // com o rato, também ao parar em cima dele. Passar por cima a caminho de «Sobre nós» não abre
  // nada; o que o rato abriu, o rato fecha ao sair. Fecha com Escape, com um clique fora e quando
  // o foco sai dele.
  const loja = $('.nav__loja');
  if (loja) {
    const item = loja.parentElement;
    let peloRato = 0; // quando o rato o abriu; 0 se foi um clique (fica aberto) ou está fechado
    let espera = 0;
    const aberto = () => loja.getAttribute('aria-expanded') === 'true';
    const definir = (abrir, rato = false) => {
      clearTimeout(espera);
      loja.setAttribute('aria-expanded', String(abrir));
      peloRato = abrir && rato ? Date.now() : 0;
    };
    loja.addEventListener('click', () => {
      // O rato abriu-o há um instante: o clique que vinha a caminho segura-o aberto.
      if (peloRato && Date.now() - peloRato < 600) { peloRato = 0; return; }
      definir(!aberto());
    });
    item.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(espera);
      if (!aberto()) espera = setTimeout(() => definir(true, true), 150);
    });
    item.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(espera);
      if (peloRato) espera = setTimeout(() => definir(false), 300);
    });
    item.addEventListener('focusout', (e) => { if (aberto() && e.relatedTarget && !item.contains(e.relatedTarget)) definir(false); });
    document.addEventListener('click', (e) => { if (aberto() && !item.contains(e.target)) definir(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !aberto()) return;
      const dentro = item.contains(document.activeElement);
      definir(false);
      if (dentro) loja.focus();
    });
    window.matchMedia('(min-width: 1180px)').addEventListener('change', () => definir(false));
    loja.closest('.nav').dataset.pronta = '';
  }

  // ---------------------------------------------------------------- carrossel
  $$('[data-carrossel]').forEach((c) => {
    const pista = $('.carrossel__pista', c);
    const barra = $('.carrossel__progresso span', c);
    const ant = $('[data-anterior]', c);
    const seg = $('[data-seguinte]', c);
    const actualizar = () => {
      const max = pista.scrollWidth - pista.clientWidth;
      const frac = pista.scrollWidth ? pista.clientWidth / pista.scrollWidth : 1;
      barra.style.width = `${Math.min(100, frac * 100)}%`;
      barra.style.left = `${max > 0 ? (pista.scrollLeft / max) * (100 - frac * 100) : 0}%`;
      ant.disabled = pista.scrollLeft <= 2;
      seg.disabled = pista.scrollLeft >= max - 2;
      c.classList.toggle('carrossel--parado', max <= 2);
    };
    const passo = () => {
      const cartao = $('.cartao', pista);
      const largura = cartao ? cartao.getBoundingClientRect().width + parseFloat(getComputedStyle(pista).columnGap || 0) : pista.clientWidth;
      return Math.max(largura, Math.floor(pista.clientWidth / largura) * largura);
    };
    const mover = (d) => pista.scrollBy({ left: d * passo(), behavior: menosMovimento.matches ? 'auto' : 'smooth' });
    ant.addEventListener('click', () => mover(-1));
    seg.addEventListener('click', () => mover(1));
    pista.addEventListener('scroll', actualizar, { passive: true });
    window.addEventListener('resize', actualizar);
    actualizar();
  });

  // ---------------------------------------------------------------- faixa em movimento
  // Movimento em JavaScript (scrollLeft), nunca uma animação CSS infinita: com «reduzir
  // movimento» fica parada, e os cliques acertam sempre (as posições são as verdadeiras).
  $$('[data-faixa]').forEach((f) => {
    const pista = $('.faixa__pista', f);
    const botao = $('[data-faixa-pausa]', f);
    const rotulo = $('.visualmente-escondido', botao);
    let pos = 0;
    let parada = menosMovimento.matches;
    let visivel = false;
    let ultimo = 0;
    const desenharBotao = () => {
      botao.setAttribute('aria-pressed', String(parada));
      botao.firstElementChild.outerHTML = parada ? ICONE_TOCAR : ICONE_PAUSA;
      rotulo.textContent = parada ? 'Pôr a faixa a andar' : 'Parar o movimento';
    };
    const passo = (t) => {
      if (!parada && visivel) {
        const dt = ultimo ? Math.min(64, t - ultimo) : 16;
        pos += dt * 0.035; // ~35 px por segundo
        const volta = pista.scrollWidth / 4; // há quatro voltas iguais das palavras
        if (pos >= volta) pos -= volta;
        pista.scrollLeft = pos;
      }
      ultimo = t;
      requestAnimationFrame(passo);
    };
    new IntersectionObserver((es) => { visivel = es[0].isIntersecting; }).observe(f);
    botao.addEventListener('click', () => { parada = !parada; desenharBotao(); });
    // O botão não se vê (só com o teclado): tocar na faixa pára-a e põe-na a andar.
    f.addEventListener('click', (e) => { if (e.target.closest('[data-faixa-pausa]')) return; parada = !parada; desenharBotao(); });
    desenharBotao();
    requestAnimationFrame(passo);
  });

  // ---------------------------------------------------------------- vídeos
  // Sem som e em ciclo. Começam sozinhos quando aparecem no ecrã — excepto com «reduzir
  // movimento» ou «poupar dados» (ou se o telemóvel recusar, como no modo de poupança de bateria do
  // iPhone); aí ficam na imagem de capa, com o botão de ver à vista. A tocar, não há botão à vista
  // (a Célia, 9 out 2026): tocar no vídeo pára-o, e aparece o de ver; com o teclado, o botão
  // aparece quando se chega a ele.
  const poupar = navigator.connection && navigator.connection.saveData;
  const automatico = !menosMovimento.matches && !poupar;
  $$('[data-video]').forEach((v) => {
    const video = $('video', v);
    const botao = $('[data-video-botao]', v);
    const rotulo = $('.visualmente-escondido', botao);
    let escolhaDaPessoa = false;
    let recusado = false;
    const desenhar = () => {
      const tocar = video.paused;
      botao.setAttribute('aria-pressed', String(!tocar));
      botao.firstElementChild.outerHTML = tocar ? ICONE_TOCAR : ICONE_PAUSA;
      rotulo.textContent = tocar ? 'Ver o vídeo' : 'Parar o vídeo';
      v.classList.toggle('video--parado', tocar && (!automatico || escolhaDaPessoa || recusado));
    };
    const alternar = () => {
      escolhaDaPessoa = true;
      if (video.paused) video.play().catch(() => {}); else video.pause();
    };
    video.addEventListener('play', desenhar);
    video.addEventListener('pause', desenhar);
    botao.addEventListener('click', alternar);
    video.addEventListener('click', alternar);
    if (automatico) {
      new IntersectionObserver((es) => {
        if (escolhaDaPessoa) return;
        if (es[0].isIntersecting) video.play().catch(() => { recusado = true; desenhar(); }); else video.pause();
      }, { threshold: 0.4 }).observe(v);
    }
    desenhar();
  });

  // ---------------------------------------------------------------- loja: a categoria aberta à vista
  // No telemóvel a fila das categorias desliza, e a categoria aberta (a quinta, «Decoração») ficava
  // para lá da borda: não se via qual estava escolhida. Centra-se na fila, sem mexer na página; e
  // outra vez quando as letras chegam, porque mudam a largura dos botões.
  const fila = $('.chips ul');
  const aberta = fila && $('[aria-current]', fila);
  if (aberta) {
    const centrar = () => {
      if (fila.scrollWidth <= fila.clientWidth) return;
      const li = aberta.parentElement;
      fila.scrollLeft = li.offsetLeft - (fila.clientWidth - li.offsetWidth) / 2;
    };
    centrar();
    if (document.fonts) document.fonts.ready.then(centrar);
  }

  // ---------------------------------------------------------------- opiniões: o formulário do convite
  // /opinioes/escrever/#c=<convite> (a ligação pessoal que a loja manda pelo WhatsApp depois da entrega)
  // ou #e=<edição> (a ligação que a pessoa recebe ao enviar, para ver, alterar ou retirar a sua). Fala
  // com o painel (data-api). O fragmento não vai nos pedidos ao servidor do site nem nos registos; e lê-se
  // também quando muda sem recarregar (memória fragmento-nao-recarrega).
  const escrever = $('[data-escrever]');
  if (escrever) {
    const api = escrever.dataset.api.replace(/\/+$/, '');
    const titulo = $('[data-escrever-titulo]');
    const form = $('form', escrever);
    const erro = $('[data-erro]', form);
    const passos = $$('[data-passo]', escrever);
    const ESTRELAS = (n) => `${'★'.repeat(n)}${'☆'.repeat(5 - n)}`;
    const escH = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const nomeDoArtigo = (slug) => ($(`#op-artigo option[value="${CSS.escape(slug || '')}"]`)?.textContent || '').trim();
    let modo = null; // { c } ou { e }
    const mostrar = (passo, { focar = true } = {}) => {
      passos.forEach((p) => { p.hidden = p.dataset.passo !== passo; });
      if (focar) titulo.focus({ preventScroll: false });
    };
    const aviso = (texto) => { $('[data-aviso]', escrever).textContent = texto; mostrar('aviso'); };
    const SEM_REDE = 'Sem ligação à internet, ou o nosso servidor não respondeu. Tente de novo daqui a um minuto.';
    async function pedir(caminho, corpo) {
      const r = await fetch(`${api}${caminho}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
      let j = {}; try { j = await r.json(); } catch (_) { /* sem corpo */ }
      return { estado: r.status, j };
    }
    const FRASES = {
      convite_invalido: 'Esta ligação não é válida. Confirme que a abriu inteira, a partir da mensagem que lhe enviámos, ou peça-nos outra.',
      convite_usado: 'Esta ligação já foi usada para enviar uma opinião. Para a ver ou alterar, use a ligação que recebeu quando a enviou.',
      convite_caducado: 'Esta ligação já caducou (cada uma serve 90 dias). Peça-nos outra, e obrigada pela paciência.',
      nao_existe: 'Não encontrámos a opinião desta ligação: pode já ter sido retirada.',
      muitos_envios: 'Foram enviadas muitas opiniões a partir desta ligação à internet. Tente de novo daqui a uma hora.',
      indisponivel: SEM_REDE,
    };
    const CAMPOS = {
      estrelas: 'Escolha quantas estrelas dá à peça.',
      texto: 'Escreva a sua opinião (pelo menos 10 letras).',
      nome: 'Escreva o seu nome, como quer que apareça.',
      artigo: 'Escolha a peça que comprou.',
      autorizo: 'Para publicarmos a sua opinião, marque a autorização.',
    };
    const pedirOutra = () => {
      const a = $('[data-passo="aviso"] a', escrever);
      if (!a) $('[data-passo="aviso"]', escrever).insertAdjacentHTML('beforeend', `<p><a href="${escH(escrever.dataset.whatsapp)}">Falar connosco pelo WhatsApp</a></p>`);
    };

    function valores() {
      const d = new FormData(form);
      return { nome: d.get('nome') || '', localidade: d.get('localidade') || '', texto: d.get('texto') || '', estrelas: Number(d.get('estrelas') || 0), artigo: d.get('artigo') || '', autorizo: form.elements.autorizo.checked, site: d.get('site') || '' };
    }
    function errar(campo, texto) {
      $$('[aria-invalid]', form).forEach((x) => x.removeAttribute('aria-invalid'));
      erro.textContent = texto; erro.hidden = !texto;
      if (!campo) return;
      const alvo = campo === 'estrelas' ? $('#op-e1') : campo === 'autorizo' ? form.elements.autorizo : form.elements[campo];
      if (alvo) { alvo.setAttribute('aria-invalid', 'true'); alvo.focus(); }
    }
    function conferir(v) {
      if (!$('[data-campo-artigo]', form).hidden && !v.artigo) return 'artigo';
      if (!(v.estrelas >= 1 && v.estrelas <= 5)) return 'estrelas';
      if (v.texto.trim().length < 10) return 'texto';
      if (!v.nome.trim()) return 'nome';
      if (!v.autorizo) return 'autorizo';
      return null;
    }
    function preencher(o) {
      form.reset();
      if (!o) return;
      form.elements.nome.value = o.nome || ''; form.elements.localidade.value = o.localidade || ''; form.elements.texto.value = o.texto || '';
      const r = $(`#op-e${o.estrelas}`); if (r) r.checked = true;
    }
    function sobre(artigo) {
      const nome = nomeDoArtigo(artigo);
      const s = $('[data-sobre]', form);
      s.hidden = !nome; s.textContent = nome ? `Sobre: ${nome}` : '';
      $('[data-campo-artigo]', form).hidden = Boolean(artigo);
    }

    async function abrirConvite(c) {
      modo = { c };
      mostrar('a-abrir', { focar: false });
      let r;
      try { r = await pedir('/opinioes/convite', { c }); } catch (_) { aviso(SEM_REDE); return; }
      if (!r.j.ok) { aviso(FRASES[r.j.erro] || SEM_REDE); pedirOutra(); return; }
      preencher(null); sobre(r.j.artigo || '');
      $('[data-enviar]', form).textContent = 'Enviar a opinião';
      erro.hidden = true;
      mostrar('formulario');
    }
    async function abrirMinha(e, mensagem = '') {
      modo = { e };
      mostrar('a-abrir', { focar: false });
      let r;
      try { r = await pedir('/opinioes/minha', { e }); } catch (_) { aviso(SEM_REDE); return; }
      if (!r.j.ok) { aviso(FRASES[r.j.erro] || SEM_REDE); return; }
      const o = r.j.opiniao;
      const estados = {
        pendente: 'A sua opinião está à espera de ser publicada (até 5 dias úteis depois de a enviar).',
        publicada: 'A sua opinião está publicada.',
        recusada: `Não publicámos a sua opinião porque: ${o.motivo || 'não cumpria as regras'} Pode alterá-la e enviá-la de novo.`,
      };
      let estado = estados[o.estado] || '';
      if (o.alteracao) estado += ' A alteração que fez está à espera de ser publicada; até lá fica a de antes.';
      if (o.motivoAlteracao) estado += ` A última alteração não foi publicada porque: ${o.motivoAlteracao}`;
      $('[data-minha-estado]', escrever).textContent = `${mensagem ? `${mensagem} ` : ''}${estado}`;
      const mostrada = o.alteracao ? { ...o, ...o.alteracao } : o;
      $('[data-minha-cartao]', escrever).innerHTML = `<li class="opiniao"><p class="opiniao__topo"><span class="estrelas" role="img" aria-label="${mostrada.estrelas} de 5 estrelas">${ESTRELAS(mostrada.estrelas)}</span></p><blockquote class="opiniao__texto"><p>${escH(mostrada.texto).replace(/\n/g, '<br>')}</p></blockquote><p class="opiniao__quem">${escH(mostrada.nome)}${mostrada.localidade ? `, ${escH(mostrada.localidade)}` : ''}${nomeDoArtigo(o.artigo) ? ` · ${escH(nomeDoArtigo(o.artigo))}` : ''}</p></li>`;
      const retirar = $('[data-retirar]', escrever);
      retirar.textContent = 'Retirar a opinião'; delete retirar.dataset.certeza;
      $('[data-alterar]', escrever).onclick = () => {
        preencher(mostrada); sobre(o.artigo);
        $('[data-enviar]', form).textContent = 'Enviar a alteração';
        erro.hidden = true; mostrar('formulario');
      };
      retirar.onclick = async () => {
        if (!retirar.dataset.certeza) { retirar.dataset.certeza = '1'; retirar.textContent = 'Sim, retirar de vez'; return; }
        retirar.disabled = true;
        try {
          const x = await pedir('/opinioes/retirar', { e });
          if (!x.j.ok) { aviso(FRASES[x.j.erro] || SEM_REDE); return; }
          history.replaceState(null, '', location.pathname);
          aviso('A sua opinião foi retirada do site. Obrigada por nos ter dito o que pensa.');
        } catch (_) { aviso(SEM_REDE); } finally { retirar.disabled = false; }
      };
      mostrar('minha');
    }

    // o erro sai quando a pessoa mexe no formulário (o seguinte só aparece ao enviar outra vez)
    const limparErro = () => { if (!erro.hidden) errar(null, ''); };
    form.addEventListener('input', limparErro);
    form.addEventListener('change', limparErro);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const v = valores();
      const falta = conferir(v);
      if (falta) { errar(falta, CAMPOS[falta]); return; }
      errar(null, '');
      const botao = $('[data-enviar]', form);
      botao.disabled = true;
      try {
        if (modo?.c) {
          const r = await pedir('/opinioes/enviar', { c: modo.c, ...v });
          if (!r.j.ok) { if (r.j.campo && CAMPOS[r.j.campo]) errar(r.j.campo, CAMPOS[r.j.campo]); else { aviso(FRASES[r.j.erro] || SEM_REDE); } return; }
          if (!r.j.edicao) { aviso('Obrigada!'); return; } // a armadilha (um robô): nada a guardar
          // a página passa a ser a da ligação de edição: guardar o separador guarda a ligação
          const ligacao = `${location.origin}${location.pathname}#e=${r.j.edicao}`;
          history.replaceState(null, '', `#e=${r.j.edicao}`);
          modo = { e: r.j.edicao };
          $('[data-ligacao]', escrever).value = ligacao;
          mostrar('enviada');
        } else if (modo?.e) {
          const r = await pedir('/opinioes/alterar', { e: modo.e, ...v });
          if (!r.j.ok) { if (r.j.campo && CAMPOS[r.j.campo]) errar(r.j.campo, CAMPOS[r.j.campo]); else { aviso(FRASES[r.j.erro] || SEM_REDE); } return; }
          await abrirMinha(modo.e, 'Alteração enviada.');
        }
      } catch (_) {
        errar(null, SEM_REDE);
      } finally {
        botao.disabled = false;
      }
    });
    $('[data-copiar]', escrever).addEventListener('click', async (ev) => {
      const botao = ev.currentTarget; // depois do await, o currentTarget já é null (memória currenttarget-depois-de-await)
      const campo = $('[data-ligacao]', escrever);
      try { await navigator.clipboard.writeText(campo.value); botao.textContent = 'Copiada'; } catch (_) { campo.select(); }
    });

    const ler = () => {
      const m = /^#([ce])=([A-Za-z0-9_-]{16,64})$/.exec(location.hash);
      if (!m) { modo = null; mostrar('sem-ligacao', { focar: false }); return; }
      if (m[1] === 'c') abrirConvite(m[2]); else abrirMinha(m[2]);
    };
    window.addEventListener('hashchange', ler);
    ler();
  }

  // ---------------------------------------------------------------- galeria da ficha
  $$('[data-galeria]').forEach((g) => {
    const pista = $('.galeria__pista', g);
    const minis = $$('[data-foto]', g);
    if (!minis.length) return;
    minis.forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.foto);
      pista.scrollTo({ left: i * pista.clientWidth, behavior: menosMovimento.matches ? 'auto' : 'smooth' });
    }));
    pista.addEventListener('scroll', () => {
      const i = Math.round(pista.scrollLeft / pista.clientWidth);
      minis.forEach((b, n) => (n === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    }, { passive: true });
  });

  // ---------------------------------------------------------------- quantidades (+ / −)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mais], [data-menos]');
    if (!b) return;
    const q = b.closest('[data-quantidade]');
    if (!q || q.hasAttribute('data-linha')) return; // as do carrinho são do carrinho.js
    const input = $('input', q);
    const n = Math.min(20, Math.max(1, (parseInt(input.value, 10) || 1) + (b.hasAttribute('data-mais') ? 1 : -1)));
    input.value = n;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // ---------------------------------------------------------------- juntar ao carrinho
  $$('form[data-comprar]').forEach((form) => {
    const slug = form.dataset.comprar;
    const erro = $('[data-erro]', form);
    const total = $('[data-total]', form);
    const pers = form.elements.personalizacao;
    /* O aviso dos 14 dias aparece quando se escreve a gravação (o Renato, 8 nov 2026). */
    const desistir = $('[data-aviso-ao-escrever]', form);
    const pintarDesistir = () => { if (pers && desistir) desistir.hidden = pers.value.trim() === ''; };
    if (pers && desistir) { pers.addEventListener('input', pintarDesistir); pintarDesistir(); }
    // ?com=prancha-dupla-face vem da página da prancha: já vem escolhida
    const com = new URLSearchParams(location.search).get('com');
    if (com) $$('input[name="complemento"]', form).forEach((c) => { if (c.value === com) c.checked = true; });
    const escolhidos = () => $$('input[name="complemento"]:checked', form).map((c) => c.value);
    const quantidade = () => Math.min(20, Math.max(1, parseInt(form.elements.quantidade.value, 10) || 1));
    const mostrarTotal = async () => {
      if (!window.PokotoCarrinho) return;
      const t = await window.PokotoCarrinho.totalDe({ produto: slug, complementos: escolhidos(), qtd: quantidade() });
      total.textContent = t ? `Total: ${t}` : '';
    };
    form.addEventListener('input', mostrarTotal);
    form.addEventListener('change', mostrarTotal);
    mostrarTotal();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      erro.hidden = true;
      if (pers) pers.removeAttribute('aria-invalid');
      const texto = pers ? pers.value.trim() : '';
      if (pers && pers.required && !texto) {
        erro.textContent = 'Escreva o nome a gravar: está incluído no preço.';
        erro.hidden = false;
        pers.setAttribute('aria-invalid', 'true');
        pers.focus();
        return;
      }
      await window.PokotoCarrinho.juntar({ produto: slug, complementos: escolhidos(), personalizacao: texto, qtd: quantidade() });
      if (pers) pers.value = '';
      pintarDesistir();
      form.elements.quantidade.value = 1;
      $$('input[name="complemento"]', form).forEach((c) => { c.checked = false; });
      mostrarTotal();
      abrir('carrinho', $('button[type="submit"]', form));
    });
  });
})();

/* ——— assinatura-r-digital 1.5.0: vem de ~/Websites/_ferramentas/assinatura-r-digital; atualiza-se com o instalar.mjs de lá ——— */
/* No iPhone, por trás da barra do Safari vê-se a página até ao fundo do ecrã; por baixo do fim dela, só a cor de fundo da página: a faixa parecia cortada.
   Ao chegar devagar, o fundo da página passa a ser o da faixa, e a cor de sempre fica por cima dele, numa imagem lisa: à vista não muda nada, e por baixo
   da faixa a cor segue. Mas o Safari mostra o fundo em tudo o que ainda não pintou, e mudá-lo obriga-o a pintar tudo: num impulso, o ecrã ficava escuro 0,1 s.
   Por isso, num impulso até ao fim, e com a página parada nele, a cor vem de uma tira fixa de 12 px, que o Safari estica até ao fundo do ecrã.
   Nos outros programas do iPhone, e com ele deitado, em que os lados também mostram o fundo, há só a tira, que entra quando a faixa a tapa. Por baixo da
   faixa vai mais um bocado da mesma cor, que só se vê no ressalto. Num rodapé em cartão não faz nada.
   Em todos os aparelhos, o <html> tem a classe assinatura-rd-rodape enquanto o rodapé está no ecrã, e assinatura-rd-vista enquanto está a faixa: com a
   primeira sai a barra de compra, com a segunda desviam-se os botões. O ponto e vírgula do princípio separa-o do que o site tiver antes. */
;(function () {
  var html = document.documentElement, body = document.body, faixa = document.querySelector('.assinatura-rd'), rodape, safari, tira, cauda, cimo, pagina = '', escrito, fechada = false, posta = false, dentro = false,
    suja = false, olhou = -1e3, prazo = 0, vez, desce = false, calmo = true, pressa = 0, sobe = 0, toques, andou, dedo, passos = [[0, 0]], seguidas = 0, impulso = 0, partida = 0, tocou = 0, entrada = 0, vem, calma,
    capa, menu, corDoMenu, atento, quadro, espera;
  if (!faixa || !window.IntersectionObserver) return;
  rodape = faixa.closest('footer') || faixa;
  function diz(quem, classe) { new IntersectionObserver(function (es) { html.classList.toggle(classe, es[es.length - 1].isIntersecting); }).observe(quem); }
  diz(faixa, 'assinatura-rd-vista');
  if (!window.CSS || !CSS.supports('-webkit-touch-callout', 'none')) return diz(rodape, 'assinatura-rd-rodape'); // no iPhone é o ver() que a põe
  safari = /iPhone.+Version\/(2[6-9]|[3-9]\d)\./.test(navigator.userAgent); // o Safari com a barra por cima da página: desde o iOS 26
  // a cor de um elemento tal como se vê: o véu dele por cima do que tiver atrás
  function cor(e) {
    var soma = [0, 0, 0], falta = 1, c, n, k, i;
    for (; falta > .001; e = e && e.parentElement) {
      c = e === body && pagina || (e ? getComputedStyle(e).backgroundColor : 'rgb(255, 255, 255)');
      n = (c.match(/[\d.]+(?:e-?\d+)?/g) || []).map(Number); k = /^rgb/.test(c) ? 1 : /^color\(srgb /.test(c) ? 255 : 0;
      if (!k || n.length < 3) return '';
      if (n.length < 4) n[3] = 1;
      for (i = 0; i < 3; i++) soma[i] += n[i] * k * n[3] * falta;
      falta *= 1 - n[3];
    }
    return 'rgb(' + soma.map(Math.round).join(', ') + ')';
  }
  // o que está preso a uma altura do ecrã, de lado a lado: é a meio dela que o Safari lê
  function largo(e) { return e.offsetWidth >= innerWidth * .9; }
  function preso(e) { return largo(e) && /fixed|sticky/.test(getComputedStyle(e).position); }
  function presoEm(y) { for (var e = document.elementFromPoint(innerWidth / 2, y); e; e = e.parentElement) if (e !== tira && preso(e)) return e; }
  // A faixa da hora é ele que a pinta, com a cor do que estiver preso no cimo. Mas se essa cor for meio transparente, ou se houver desfoque, entra nela a do
  // fundo da página: enquanto essa for a da faixa, uma peça que não se vê, por cima do cabeçalho, dá-lhe a cor que lá estava. Por baixo de um menu aberto, não.
  // Num cabeçalho sem cor nenhuma ele não a pinta (vê-se a página a passar), e a peça não entra
  function doCimo() {
    var e = document.elementFromPoint(innerWidth / 2, 4), z = 'auto', turva, c, s;
    if (!presoEm(4)) e = [].find.call(document.querySelectorAll('header'), function (h) { var r = h.getBoundingClientRect(); return preso(h) && r.top < 4 && r.bottom > 4; }); // não se deixa tocar
    for (;; e = e.parentElement) {
      if (!e || e === body) return;
      s = getComputedStyle(e);
      if ((s.backdropFilter || s.webkitBackdropFilter || 'none') !== 'none') turva = true;
      else if (!c && largo(e) && !/, 0\)$/.test(s.backgroundColor)) c = e;
      if ((turva || c) && preso(e)) break;
    }
    if (!turva && /^rgb\(/.test(getComputedStyle(c).backgroundColor)) return;
    cimo.style.backgroundColor = cor(turva ? body : c);
    for (; e; e = e.parentElement) if ((s = getComputedStyle(e).zIndex) !== 'auto') z = s;
    cimo.style.zIndex = z; cimo.style.display = 'block';
  }
  // Por baixo do fim da página o Safari mostra a cor do <body> por cima da do <html>, e às imagens não liga: por isso a cor de sempre passa a imagem, no
  // <html>, que fica atrás de tudo
  function fundo(c) {
    var i = getComputedStyle(html).backgroundImage, d = c && cor(body), h = html.style, b = body.style;
    if (!c === !pagina || c && !d) return;
    cimo.style.display = 'none';
    if (c) { doCimo(); escrito = [h.backgroundColor, h.backgroundImage, b.backgroundColor]; }
    pagina = d;
    h.backgroundColor = c || escrito[0]; b.backgroundColor = c ? 'transparent' : escrito[2];
    h.backgroundImage = c ? (i === 'none' ? '' : i + ', ') + 'linear-gradient(' + d + ', ' + d + ')' : escrito[1];
  }
  // A tira entra na página e sai dela (display), e não só da vista: o Safari só torna a ler o que está fixo na borda de baixo quando uma peça fixa entra ou sai
  function por(c) {
    tira.style.display = 'none';
    if (!c) return;
    tira.getBoundingClientRect(); tira.style.backgroundColor = c; tira.style.display = 'block';
  }
  function presa() { return !!presoEm(innerHeight - 4); }
  // Uma barra de compra ou um aviso que saem a deslizar continuam a existir, e o Safari guardava a cor deles por trás da barra dele. Com o sítio livre, e fora
  // do ressalto (onde não lê), a tira entra um instante com a cor do que lá está a passar e sai: ele larga a cor, e torna a ver-se a página. Se ela for a
  // caminho do fim num impulso, espera: a tira vai entrar para ficar, e faz o mesmo
  function larga() {
    cancelAnimationFrame(vez); if (!posta) por(''); prazo = performance.now() + 2000;
    vez = requestAnimationFrame(function tenta() {
      if (!dentro || posta) return;
      if (presa() || pressa > 4 && entrada < 1 / 0 || scrollY > html.scrollHeight - innerHeight + .5) { if (performance.now() < prazo) vez = requestAnimationFrame(tenta); return; }
      por(cor([faixa, rodape].filter(function (e) { return e.getBoundingClientRect().top < innerHeight + 30; })[0] || body));
      vez = requestAnimationFrame(function () { if (posta) return; por(''); suja = presa(); if (suja) vez = requestAnimationFrame(tenta); });
    });
  }
  // De pé, no Safari, de onde vem a cor: 1 do fundo da página, 2 da tira, 0 de lado nenhum. Até 4 px por ms é o fundo, que só muda com o rodapé a entrar (ou
  // um pouco antes, se ele for baixo): o que aparece por pintar enquanto o Safari pinta tudo outra vez já é o rodapé, e não a página clara
  function sitio(falta, vista, ressalta) {
    var ja = posta ? 2 : pagina ? 1 : 0, livre = scrollY > 0 || !scrollY && (calmo || desce); // em cima, ao puxar a página para baixo, também se vê o fundo
    if (ressalta) return ja || 1; // aqui o Safari não lê a tira: não se troca nada
    if (calmo) return falta > 160 ? 0 : falta > 1 && livre ? 1 : 2;
    if (desce) return ja || (pressa > 4 ? performance.now() > entrada ? 2 : 0 : vista || falta < pressa * 150 + 130 ? 1 : 0);
    // a subir devagar, já é o fundo; num impulso, é a tira até o fim da página sair de trás da barra
    return !ja || falta > 160 ? 0 : livre && sobe < (posta ? .5 : 2) ? 1 : falta < 120 ? 2 : 0;
  }
  function ver() {
    var f = faixa.getBoundingClientRect(), topo = rodape.getBoundingClientRect().top, alto = html.scrollHeight, dePe = safari && innerHeight > innerWidth, t = performance.now(), tapada = f.top <= innerHeight - 11.5, c,
      fecha = f.bottom + scrollY >= alto - 1 && f.width >= html.clientWidth - 1, // a faixa tem de fechar a página, de lado a lado
      lugar = !fecha ? 0 : dePe ? sitio(f.bottom - innerHeight, topo - pressa * 40 < innerHeight, scrollY > alto - innerHeight + .5) : tapada ? 2 : 0, quer = lugar > 1,
      entra = dePe && quer || topo - pressa * 120 < innerHeight && (dentro || !dePe || pressa <= 4 || entrada === 1 / 0); // com a tira a caminho, é quando ela entrar
    if (safari && !suja && (entra !== dentro || t - olhou > 250)) { olhou = t; suja = presa(); }
    if (entra !== dentro) { // já, e não quando o observador avisar: a barra de compra tem de largar o sítio antes de o Safari ler
      html.classList.toggle('assinatura-rd-rodape', dentro = entra);
      if (suja && entra) larga();
    }
    c = fecha ? cor(faixa) : '';
    fundo(lugar === 1 ? c : '');
    if (fecha !== fechada || quer !== posta) { cauda.style.color = c; cauda.style.display = c ? 'block' : 'none'; } // a cauda está sempre posta: a meio de um impulso, o Safari já não a mostrava a tempo
    fechada = fecha;
    if (quer === posta) return;
    posta = quer; por(quer ? c : '');
    if (safari && !quer) { suja = presa(); if (suja && dentro) larga(); }
  }
  function peca(nome, onde) { var e = document.createElement('i'); e.className = 'assinatura-rd__' + nome; e.setAttribute('aria-hidden', 'true'); e.style.display = 'none'; return onde.appendChild(e); }
  tira = peca('tira', faixa); cauda = peca('cauda', faixa); cimo = peca('cimo', body);
  new IntersectionObserver(ver, { threshold: [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1] }).observe(rodape);
  addEventListener('resize', ver);
  // Num impulso forte, o Safari só diz por onde vai a página de 100 em 100 ms, ou menos vezes ainda: a primeira notícia já vinha do fim. Por isso conta-se com a
  // pressa e faz-se a conta às horas: um impulso a tantos px por ms ainda anda 499 vezes isso, sempre a abrandar. A tira entra com o rodapé, mas nunca mais de
  // 0,2 s nem menos de 0,11 s antes de a página chegar ao fim. Se afinal ela parar antes, volta tudo atrás; acabado de largar o dedo espera-se mais, que com o
  // telemóvel ocupado ela pode demorar a mexer-se
  function corre(v, largou) {
    var t = performance.now(), x, fim;
    function hora(d) { return d <= 0 ? t : d < x ? t + Math.log(x / (x - d)) * 499 : 1 / 0; } // a que horas já terá andado d px
    calmo = false; pressa = Math.max(0, Math.min(v, 12)); sobe = Math.max(0, -v); x = pressa * 499; fim = hora(faixa.getBoundingClientRect().bottom - innerHeight);
    entrada = Math.max(fim - 200, Math.min(fim - 110, hora(rodape.getBoundingClientRect().top - innerHeight)));
    ver(); clearTimeout(vem); clearTimeout(calma);
    if (entrada > t && entrada < t + 300) vem = setTimeout(ver, entrada - t + 5); // mais do que isto sem notícias é a página que ainda não arrancou
    calma = setTimeout(function () { clearTimeout(vem); calmo = true; pressa = sobe = 0; ver(); }, Math.abs(v) > 1 ? largou ? 1000 : 400 : 200);
  }
  // Sem dedo há pouco tempo, é a própria página que anda: ao deslizar, com um link do menu, avisa a cada desenho; um salto de uma vez só não tem pressa.
  // A pressa mede-se em 60 ms, ou na última notícia se vier de mais longe: entre duas seguidas, um atraso do telemóvel fazia-a parecer metade, ou o dobro.
  // Depois de um impulso do dedo há uma conta mais segura, que não depende das horas: por cada 499 px andados perdeu 1 px por ms. Vale a maior das duas
  addEventListener('scroll', function () {
    var t = performance.now(), u = passos[passos.length - 1], d = scrollY - u[1], w = impulso - (scrollY - partida) / 499, a, v;
    passos = passos.filter(function (x) { return x === u || t - x[0] < 60 && (u[1] - x[1]) * d > 0; }).concat([[t, scrollY]]);
    a = passos[0]; v = (scrollY - a[1]) / Math.max(16, Math.min(t - a[0], calmo ? 100 : 400)); // parada, não se sabe quando arrancou
    if (d && !toques && u[1] >= 0 && u[1] <= html.scrollHeight - innerHeight) desce = d > 0; // o regresso de um ressalto não conta
    if (!toques && t - Math.max(u[0], tocou) > 1500) dedo = false;
    seguidas = t - u[0] < 40 ? seguidas + 1 : 0;
    if (d && (dedo || seguidas > 1)) corre(w * impulso > 0 && w / v > 1 ? w : v); else ver();
  }, { passive: true });
  if (safari) ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (nome, i) {
    addEventListener(nome, function (e) {
      var y = i < 2 ? e.touches[0].clientY : 0, d, a; // o clientY, que é a posição do dedo no ecrã: o pageY e o screenY andam com a página
      if (i < 1) { toques = []; andou = false; dedo = true; impulso = 0; }
      if (i < 2) {
        toques = (toques || []).concat([[e.timeStamp, y]]).slice(-6); d = toques[0][1] - y;
        if (Math.abs(d) <= 10) return; // um dedo a tremer
        andou = true; desce = d > 0;
      }
      a = (toques || []).filter(function (x) { return e.timeStamp - x[0] < 100; }); if (i > 1) toques = null; tocou = performance.now(); partida = scrollY;
      dedo = i < 2 || i < 3 && andou; // um toque num link não é impulso: o salto que se segue é da própria página
      impulso = dedo && a[1] ? (a[0][1] - a[a.length - 1][1]) / Math.max(16, e.timeStamp - a[0][0]) : 0;
      if (andou) corre(impulso, i > 1);
    }, { passive: true });
  });
  // Um menu que vai de cima a baixo do ecrã fica com a cor que o Safari já tiver para a borda de baixo, em vez de lhe dar a dele: aberto no fim da página, ficava
  // por baixo dele uma barra da cor da faixa. E se só mudar de sítio ou de opacidade, sem entrar na página nem sair dela, o Safari nem torna a ler. Por isso,
  // depois de cada toque olha-se para a borda e, no desenho em que o menu lá chega, entra por cima dele uma peça da cor dele, que não se vê nem se deixa tocar:
  // a essa o Safari lê-a sempre. Quando o menu já não se vê, a peça sai, e ele torna a ler o que lá estava.
  // O visto() diz se um menu chega à borda, a meio dela, e se tem mais do que tanto de opacidade. O elementFromPoint não chega para isso: num <dialog>, também dá
  // com o véu que ele põe à volta, e não dá com um menu que, ao fechar, já não se deixa tocar
  function visto(e, tanto) {
    var r = e.getBoundingClientRect(), s = getComputedStyle(e), x = innerWidth / 2, y = innerHeight - 4;
    if (r.left > x || r.right < x || r.top > y || r.bottom < y || s.visibility !== 'visible') return;
    if (s.clipPath !== 'none' && s.pointerEvents !== 'none' && !e.contains(document.elementFromPoint(x, y))) return; // um que se feche em círculo larga a borda antes de sair
    for (y = 1; e; e = e.parentElement) y *= getComputedStyle(e).opacity;
    return y > tanto;
  }
  function alto(e) { return e.offsetHeight > innerHeight * .8; }
  function tapa() {
    for (var e = document.elementFromPoint(innerWidth / 2, innerHeight - 4), c, s; e; e = e.parentElement) {
      s = getComputedStyle(e);
      if (!c && e.offsetWidth > innerWidth / 2 && /^rgb\(|^color\([^/]+$|[,/] 0?\.9\d*\)$/.test(s.backgroundColor)) c = e; // um véu, que deixa ver a página, não conta
      // preso ao ecrã, ou pendurado de um cabeçalho que o está; uma secção que pare a meio da página (sticky, da altura do ecrã) não é um menu
      if (c && (s.position === 'fixed' || s.position === 'sticky' && !alto(e) && alto(c))) return (alto(e) || alto(c)) && visto(c, .5) && { menu: c, cor: cor(c) };
    }
  }
  // Por cima de um <dialog> só fica o que está dentro dele (um popover também ficaria, mas o Safari não o lê). O estilo vai aqui, para o do menu não lhe chegar
  function cobre(c) {
    corDoMenu = c;
    if (capa) capa.remove();
    if (!c) return;
    capa = peca('capa', menu.closest('dialog') || body);
    capa.style.cssText = ['all:initial', 'position:fixed', 'inset:auto 0 0', 'z-index:2147483647', 'height:12px', 'pointer-events:none', '-webkit-background-clip:text', 'background-clip:text', 'background-color:' + c, ''].join('!important;');
  }
  function olha() {
    var t = tapa();
    if (t && t.cor) { if (t.menu !== menu || t.cor !== corDoMenu) { menu = t.menu; cobre(t.cor); } } else if (menu && !visto(menu, .05)) { menu = null; cobre(''); }
    clearTimeout(espera); cancelAnimationFrame(quadro);
    if (performance.now() < atento) quadro = requestAnimationFrame(olha); else if (menu) espera = setTimeout(olha, 150); // com ele aberto, para o caso de se fechar sem um toque
  }
  if (safari) addEventListener('click', function () { atento = performance.now() + 1500; cancelAnimationFrame(quadro); quadro = requestAnimationFrame(olha); }, true);
  // acabou de sair o que estava fixo por cima: o Safari tem de tornar a ler
  addEventListener('transitionend', function (e) {
    var q = e.target;
    if (q.nodeType !== 1 || getComputedStyle(q).position !== 'fixed') return;
    if (posta) por(cor(faixa));
    else if (safari && q.offsetWidth >= innerWidth * .9 && q.getBoundingClientRect().top > innerHeight / 2) { suja = true; larga(); }
  });
})();
/* ——— fim da assinatura-r-digital ——— */
