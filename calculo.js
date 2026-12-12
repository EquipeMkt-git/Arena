/* Cálculo do painel. Sem dependência do Firebase, para poder ser testado fora do navegador. */
const DIA = 864e5, HORA = 36e5;

export function filtrar(lista, f) {
  return lista.filter(r =>
    (!f.desde || r.t >= f.desde) && (!f.ate || r.t < f.ate) &&
    (!f.origem || (r.src || '(sem origem)') === f.origem) &&
    (!f.campanha || (r.cmp || '(sem campanha)') === f.campanha) &&
    (!f.dispositivo || r.disp === f.dispositivo) &&
    (f.cfgv == null || f.cfgv === '' || r.cfgv === Number(f.cfgv)));
}

export function percentil(arr, p) {
  const v = arr.filter(x => typeof x === 'number' && x > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  return v[Math.min(v.length - 1, Math.floor(p * v.length))];
}
function media(arr) {
  const v = arr.filter(x => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
const razao = (a, b) => b ? a / b : null;

/* visitas: {vid: registro}. Visitante único = atribuído pelo sorteio e com a página efetivamente carregada.
   campo: etapa que conta como conversão (ok = cadastro, ck = ida ao checkout, pg = compra aprovada). */
export function comparar(exp, visitas, cadastros, erros, filtros, agora, campo = 'ok') {
  const janela = (exp.janelaDias || 7) * DIA;
  const todas = Object.entries(visitas || {}).map(([id, r]) => ({id, ...r}));
  const teste = todas.filter(r => r.x).length;
  const reais = todas.filter(r => !r.x);
  const lista = filtrar(reais, filtros);
  const ids = new Set(lista.map(r => r.id));
  const convDentro = r => r[campo] && r[campo] - r.t <= janela;

  const linhas = exp.variantes.map(v => {
    const dela = lista.filter(r => r.v === v.id);
    const vistos = dela.filter(r => r.ver);
    const conv = vistos.filter(convDentro);
    const iniciou = vistos.filter(r => r.ini || r.env || r.ok);
    const cads = Object.values(cadastros || {}).filter(c => c.v === v.id && !c.d && !c.x && ids.has(c.vid));
    const errs = Object.values(erros || {}).filter(c => c.v === v.id && !c.d && !c.x);
    const cel = vistos.filter(r => r.disp === 'celular');
    return {
      id: v.id, nome: v.nome, url: v.url, peso: v.peso,
      atribuidos: dela.length, unicos: vistos.length,
      cliques: vistos.filter(r => r.clk || r.ck).length,
      inicios: iniciou.length,
      envios: vistos.filter(r => r.env || r.ok).length,
      cadastros: vistos.filter(r => r.ok && r.ok - r.t <= janela).length,
      checkouts: vistos.filter(r => r.ck && r.ck - r.t <= janela).length,
      compras: vistos.filter(r => r.pg && r.pg - r.t <= janela).length,
      convertidos: conv.length,
      cadastrosTotais: cads.length,
      obrigado: vistos.filter(r => r.obr).length,
      okSemObrigado: vistos.filter(r => r.ok && !r.obr).length,
      obrigadoSemOk: vistos.filter(r => r.obr && !r.ok).length,
      errosValidacao: errs.filter(e => e.tipo === 'validacao').length,
      errosIntegracao: errs.filter(e => e.tipo === 'integracao').length,
      errosCheckout: errs.filter(e => e.tipo === 'checkout').length,
      emJanela: vistos.filter(r => !r[campo] && agora - r.t < janela).length,
      tempoMedio: media(vistos.map(r => r.seg)),
      rolagemMedia: media(vistos.map(r => r.rol)),
      lcp75: percentil(vistos.map(r => r.lcp), .75),
      lcp75Cel: percentil(cel.map(r => r.lcp), .75),
      ttfb75: percentil(vistos.map(r => r.ttfb), .75),
      comVelocidade: vistos.filter(r => r.lcp).length,
      comClarity: vistos.filter(r => r.cl).length,
      medidos: vistos.filter(r => r.seg != null || r.lcp).length,
    };
  });

  const totalUnicos = linhas.reduce((a, l) => a + l.unicos, 0);
  linhas.forEach(l => {
    l.observada = totalUnicos ? l.unicos / totalUnicos : null;
    l.taxa = razao(l.convertidos, l.unicos);
    l.conclusao = razao(l.convertidos, l.inicios);
    l.conexao = razao(l.unicos, l.atribuidos);
    l.taxaClique = razao(l.cliques, l.unicos);
    l.taxaCheckout = razao(l.checkouts, l.unicos);
    l.taxaCompra = razao(l.compras, l.unicos);
    l.compraPorCheckout = razao(l.compras, l.checkouts);
  });
  const base = linhas[0];
  linhas.forEach((l, i) => {
    l.difPP = i && l.taxa != null && base.taxa != null ? (l.taxa - base.taxa) * 100 : null;
    l.melhoria = i && l.taxa != null && base.taxa ? (l.taxa / base.taxa - 1) * 100 : null;
  });

  const versoes = new Set(lista.map(r => r.cfgv));
  return {
    linhas, teste, totalUnicos,
    totalAtribuidos: lista.length,
    totalConv: linhas.reduce((a, l) => a + l.convertidos, 0),
    emJanela: linhas.reduce((a, l) => a + l.emJanela, 0),
    versoes: [...versoes].filter(v => v != null).sort((a, b) => a - b),
    semCarregar: linhas.reduce((a, l) => a + l.atribuidos - l.unicos, 0),
    reserva: lista.filter(r => r.res).length,
    semUtm: lista.filter(r => !r.src).length,
    ultima: lista.reduce((a, r) => Math.max(a, r.t || 0), 0),
  };
}

/* Probabilidade de cada página ser a melhor: Beta(1+c, 1+n-c) por simulação de Monte Carlo. */
export function probMelhor(lista, N = 12000, rnd = Math.random) {
  const normal = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const gama = k => {
    if (k < 1) return gama(k + 1) * Math.pow(rnd(), 1 / k);
    const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x, v; do { x = normal(); v = 1 + c * x; } while (v <= 0);
      v = v * v * v; const u = rnd();
      if (u < 1 - 0.0331 * x ** 4) return d * v;
      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  };
  const vit = lista.map(() => 0);
  for (let i = 0; i < N; i++) {
    let melhor = -1, idx = 0;
    lista.forEach((l, j) => { const a = gama(1 + l.c), b = gama(1 + Math.max(0, l.n - l.c)), s = a / (a + b); if (s > melhor) { melhor = s; idx = j; } });
    vit[idx]++;
  }
  return vit.map(v => v / N);
}

/* Só declara vencedora com amostra mínima, 95% e sem mudança de distribuição no período analisado. */
export function veredito(R, peso, {MIN_VIS, MIN_CONV, CONF}, mudouDistribuicao) {
  const ativas = R.linhas.filter(l => l.unicos > 0);
  if (!R.totalUnicos) return {estado: 'vazio', probs: {}};
  const p = ativas.length >= 2 ? probMelhor(ativas.map(l => ({c: l.convertidos, n: l.unicos}))) : [1];
  const probs = {}; ativas.forEach((l, i) => probs[l.id] = p[i]);
  const lider = ativas.reduce((a, b) => probs[b.id] > probs[a.id] ? b : a);
  const menor = Math.min(...R.linhas.filter(l => peso[l.id] > 0 || l.unicos > 0).map(l => l.unicos));
  let estado;
  if (menor < MIN_VIS || R.totalConv < MIN_CONV) estado = 'coletando';
  else if (probs[lider.id] >= CONF) estado = mudouDistribuicao ? 'indicativa' : 'vencedora';
  else if (probs[lider.id] >= 0.8) estado = 'tendencia';
  else estado = 'empate';
  return {estado, probs, lider, menor};
}

export function pesosValidos(pesos) {
  const v = Object.values(pesos);
  if (v.some(x => !Number.isInteger(x) || x < 0 || x > 100)) return 'Use números inteiros de 0 a 100.';
  if (v.reduce((a, b) => a + b, 0) !== 100) return 'A soma precisa ser 100%.';
  return null;
}

/* ---------- Temperatura da página ----------
   Nota de 0 a 100 que junta, com pesos fixos e à vista:
   conversão relativa à melhor página (35), intenção = cliques nos botões (20), engajamento = rolagem e tempo (20),
   velocidade real no celular (15) e conexão = sorteados que viram a página (10).
   Componente sem dado sai da conta e os pesos se redistribuem. Com menos de 30 visitantes não dá nota. */
export const PESOS_TEMPERATURA = {conversao: 35, intencao: 20, engajamento: 20, velocidade: 15, conexao: 10};
const lim = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));

export function temperatura(l, melhorTaxa) {
  if (!l || l.unicos < 30) return {nota: null, rotulo: 'Amostra pequena', partes: {}};
  const partes = {
    conversao: l.taxa != null && melhorTaxa ? Math.min(1, l.taxa / melhorTaxa) : null,
    intencao: l.taxaClique != null ? lim(l.taxaClique, 0.05, 0.45) : null,
    engajamento: l.rolagemMedia != null || l.tempoMedio != null
      ? ((l.rolagemMedia != null ? lim(l.rolagemMedia, 20, 75) : 0) + (l.tempoMedio != null ? lim(l.tempoMedio, 10, 120) : 0)) / ((l.rolagemMedia != null) + (l.tempoMedio != null))
      : null,
    velocidade: (l.lcp75Cel ?? l.lcp75) != null ? 1 - lim(l.lcp75Cel ?? l.lcp75, 2500, 6000) : null,
    conexao: l.conexao != null ? lim(l.conexao, 0.7, 0.97) : null,
  };
  let soma = 0, pesos = 0;
  for (const [k, w] of Object.entries(PESOS_TEMPERATURA)) if (partes[k] != null) { soma += partes[k] * w; pesos += w; }
  const nota = pesos ? Math.round(soma / pesos * 100) : null;
  const rotulo = nota == null ? 'Sem dados' : nota >= 80 ? 'Em brasa' : nota >= 60 ? 'Quente' : nota >= 40 ? 'Morna' : 'Fria';
  return {nota, rotulo, partes};
}

/* ---------- Saúde do fluxo ----------
   Lista de alertas, do mais grave ao mais leve. nivel: erro (dado errado ou perdido), alerta (vale olhar), info. */
export function saude(ctx) {
  const {exp, cfg = {}, visitas = {}, diretas = {}, erros = {}, vendas, ckv, psi = {}, meta, LIM, metrica = 'cadastro', agora, ehRobo = () => false, versaoAtual = 2} = ctx;
  const out = [];
  const add = (nivel, titulo, detalhe, pagina) => out.push({nivel, titulo, detalhe, pagina});
  const reais = Object.values(visitas).filter(r => !r.x);
  const nome = Object.fromEntries(exp.variantes.map(v => [v.id, `${v.id} · ${v.nome}`]));
  const status = cfg.status || 'ativo';
  const ult = reais.reduce((a, r) => Math.max(a, r.t || 0), 0);
  const pct = x => Math.round(x * 100) + '%';

  /* Chegada de tráfego */
  if (!reais.length) add(status === 'ativo' ? 'alerta' : 'info', 'Nenhuma visita pelo link de entrada ainda', 'Confira se os anúncios usam o link da página de entrada, e não o link direto das páginas. Teste o link com ?arena=teste.');
  else if (status === 'ativo' && agora - ult > LIM.semSinalHoras * HORA) add('alerta', `Sem visitas há ${Math.round((agora - ult) / HORA)} horas`, 'Os anúncios podem estar pausados, sem verba, ou a página de entrada saiu do ar.');
  if (status !== 'ativo' && reais.some(r => agora - r.t < HORA)) add('info', `Teste ${status}, mas ainda chegam visitas`, status === 'pausado' ? 'Pausado, os novos vão para a página A e não contam na comparação.' : 'Encerrado, todos vão para a página escolhida.');

  /* Por página: carregamento, conexão, velocidade, Clarity */
  const ult7 = reais.filter(r => agora - r.t < 7 * DIA);
  for (const v of exp.variantes) {
    const dela = ult7.filter(r => r.v === v.id), vistos = dela.filter(r => r.ver);
    const peso = cfg.pesos?.[v.id] ?? 0;
    if (peso > 0 && dela.length >= 20 && !vistos.length) add('erro', `${nome[v.id]}: ninguém carregou a página`, `${dela.length} pessoas foram sorteadas para ela nos últimos 7 dias e nenhuma visualização chegou. O rastreio não está nessa página, o link mudou ou a página está fora do ar.`, v.id);
    else if (dela.length >= 30 && (dela.length - vistos.length) / dela.length > LIM.perdaRedirecionamento)
      add('alerta', `${nome[v.id]}: ${pct((dela.length - vistos.length) / dela.length)} se perdem entre o anúncio e a página`, 'Sorteados que não chegaram a carregar a página. Causas comuns: página pesada, redirecionamento lento, gente que fecha antes de carregar.', v.id);
    const cel = vistos.filter(r => r.disp === 'celular' && r.lcp);
    const p75 = percentil(cel.map(r => r.lcp), .75);
    if (cel.length >= 20 && p75 > LIM.lcpLento) add('alerta', `${nome[v.id]}: lenta no celular`, `Maior elemento aparece em ${(p75 / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 1})} s para 1 em cada 4 visitantes (meta: até 2,5 s). Reduza imagens e vídeos do topo.`, v.id);
    const medidos = vistos.filter(r => r.seg != null || r.lcp);
    if (medidos.length >= 30 && vistos.filter(r => r.cl).length / medidos.length < 0.5) add('alerta', `${nome[v.id]}: Clarity não detectado`, 'Menos da metade das visitas tinha o Clarity carregado. Sem ele não há gravações nem mapas de calor dessa página.', v.id);
    const nota = psi[v.id];
    if (nota && nota.nota != null && nota.nota < 50) add('alerta', `${nome[v.id]}: nota ${nota.nota} no PageSpeed (celular)`, 'Abaixo de 50 costuma derrubar a conexão dos anúncios. Veja a aba Desempenho.', v.id);
  }

  /* Distribuição: o observado precisa bater com o configurado na vigência atual */
  const vig = ult7.filter(r => r.ver && r.cfgv === cfg.cfgv);
  if (vig.length >= 200) for (const v of exp.variantes) {
    const obs = vig.filter(r => r.v === v.id).length / vig.length, conf = (cfg.pesos?.[v.id] ?? 0) / 100;
    if (Math.abs(obs - conf) > LIM.desvioDistribuicao) add('alerta', `${nome[v.id]}: recebe ${pct(obs)}, configurado ${pct(conf)}`, 'A divisão observada fugiu do configurado. Pode ser cache na página de entrada ou uma página que perde mais visitantes no carregamento.', v.id);
  }

  /* Página de entrada */
  const comTv = ult7.filter(r => r.tv);
  const comRes = comTv.filter(r => r.res);
  if (comTv.length >= 30 && comRes.length / comTv.length > LIM.usoReserva) {
    /* A reserva é a distribuição embutida no código colado na página de entrada. Código antigo grava cfgv 0 = a distribuição da criação (v1). */
    const vReserva = Math.max(...comRes.map(r => r.cfgv || 1)), vAtual = cfg.cfgv || 1, taxa = pct(comRes.length / comTv.length);
    if (vReserva >= vAtual) add('info', `${taxa} das entradas usaram a reserva, sem efeito hoje`, `O banco demorou mais de 1,2 s para responder (comum no celular, pelo navegador do Facebook), e a página de entrada usou a distribuição embutida no código. Ela é igual à atual (v${vAtual}), então o sorteio e os números não mudam. Só passa a importar se a distribuição mudar.`);
    else add('alerta', `${taxa} das entradas ainda seguem a distribuição antiga`, `Quando o banco demora mais de 1,2 s, a página de entrada usa a distribuição embutida no código (v${vReserva}), e a atual é a v${vAtual}. Para valer para todos, recole o código da página de entrada (aba Instalação, passo 2): ele já vem com a distribuição nova.`);
  }
  if (ult7.length >= 30 && ult7.some(r => !r.tv) && comTv.length < ult7.length * 0.5) add('info', 'Página de entrada com código antigo', 'Recole o código da página de entrada (aba Instalação) para ganhar os alertas de conexão.');
  if (ult7.length >= 30 && ult7.filter(r => !r.src).length / ult7.length > LIM.semUtm) add('alerta', `${pct(ult7.filter(r => !r.src).length / ult7.length)} das visitas chegam sem UTM`, 'Os anúncios estão sem os parâmetros de URL. Sem eles não dá para filtrar por campanha nem cruzar com o Meta.');

  /* Tráfego direto */
  const dir7 = Object.values(diretas).filter(d => !d.x && agora - d.t < 7 * DIA && !ehRobo(d));
  if (ult7.length >= 30 && dir7.length / ult7.length > LIM.diretasAlto) add('alerta', `${dir7.length} visitas diretas contra ${ult7.length} pelo sorteio`, 'Muita gente chega direto nas páginas. Confira se algum anúncio aponta para a página em vez do link de entrada.');

  /* Formulário */
  const err = Object.values(erros).filter(e => !e.x && agora - e.t < 7 * DIA);
  const integ = err.filter(e => e.tipo === 'integracao');
  if (integ.length) add('erro', `${integ.length} envios de formulário falharam no servidor`, 'O Elementor devolveu erro sem campo inválido: costuma ser falha na integração com o Active ou no webhook. Os leads podem ter sido perdidos.');
  const ckErr = err.filter(e => e.tipo === 'checkout');
  if (ckErr.length) add('erro', `${ckErr.length} cliques em botão de checkout sem link`, 'O botão apontava para a própria página quando a pessoa clicou. Confira o link de checkout na página.');
  if (metrica === 'cadastro') {
    const vistos = ult7.filter(r => r.ver);
    const env = vistos.filter(r => r.env).length, ok = vistos.filter(r => r.ok).length, val = err.filter(e => e.tipo === 'validacao' && !e.d).length;
    if (env >= 20 && (env - ok - val - integ.length) / env > 0.2) add('alerta', 'Envios de formulário sem resposta', `${env - ok} pessoas apertaram enviar e não tiveram confirmação. O formulário pode estar travando ou demorando.`);
    if (exp.obrigado && ok >= 10 && vistos.filter(r => r.ok && !r.obr).length / ok > 0.3) add('alerta', 'Cadastros que não chegam ao obrigado', 'Mais de 30% confirmaram o cadastro e não abriram a página de obrigado. O redirecionamento do formulário pode estar errado.');
    const obr = vistos.filter(r => r.obr).length;
    if (obr >= 10 && vistos.filter(r => r.obr && !r.ok).length / obr > 0.15) add('erro', 'Obrigado sem cadastro registrado', 'Gente chegando ao obrigado sem o Arena ver o sucesso do formulário. O formulário pode não ser do Elementor, e aí os cadastros estão sendo subcontados.');
  }

  /* Checkout e compras */
  if (metrica !== 'cadastro') {
    const cks = ult7.filter(r => r.ck).length;
    const ckIds = Object.values(ckv || {}).filter(c => c.e === exp.id && !c.x);
    if (ult7.filter(r => r.ver).length >= 50 && !cks && !ckIds.length) add('alerta', 'Nenhum clique no checkout registrado', 'Se houve vendas, o botão não está sendo reconhecido. Ele precisa ter data-checkout-btn ou apontar para pay.hotmart.com.');
    const vend = Object.values(vendas || {}).filter(v => !v.x);
    const ckAntigos = ckIds.filter(c => agora - c.t > DIA).length;
    if (vendas == null && cks >= 10) add(metrica === 'compra' ? 'erro' : 'alerta', 'Compras da Hotmart não estão chegando', 'Nenhuma venda registrada. Confira se o webhook da Hotmart aponta para o coletor do Arena (Apps Script) e se o gatilho está ativo.');
    else if (ckAntigos >= 30 && !vend.length) add('alerta', `${ckAntigos} idas ao checkout e nenhuma compra`, 'Ou a oferta não está convertendo, ou o webhook da Hotmart parou. Compare com o painel da Hotmart.');
    const semAtrib = vend.filter(v => !v.vid && v.st === 'aprovada').length;
    if (vend.length >= 5 && semAtrib / vend.length > 0.4) add('info', `${semAtrib} compras sem visitante identificado`, 'Compraram em outro aparelho ou navegador, ou o link perdeu o xcod. Elas aparecem por página pelo sck, fora da comparação.');
  }

  /* Meta: conexão do clique no anúncio até a entrada */
  if (ctx.semFiltroMeta && !exp.arquivado && cfg.status !== 'encerrado') add('info', 'Connect rate desligado', 'Falta o filtro da campanha no Meta. Em Ajustes, escolha na lista as campanhas deste teste: qualquer administrador pode preencher.');
  if (meta) {
    const dias = Object.entries(meta).filter(([d]) => agora - Date.parse(d + 'T12:00:00-03:00') < 7 * DIA);
    const cliques = dias.reduce((a, [, m]) => a + (m.cliques || 0), 0);
    if (cliques >= 100) {
      const entradas = ult7.length, taxa = entradas / cliques;
      if (taxa < 0.7) add('alerta', `Connect rate de ${pct(taxa)}`, `${cliques} cliques no link do anúncio e ${entradas} entradas registradas em 7 dias. Abaixo de 70% indica página lenta, link errado ou clique acidental.`);
    }
  }

  const ordem = {erro: 0, alerta: 1, info: 2};
  return out.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
}

/* Connect rate do Meta: entradas registradas ÷ cliques no link, por dia. */
export function conexaoMeta(meta, visitas, agora, dias = 7) {
  if (!meta) return null;
  const ini = agora - dias * DIA;
  const ds = Object.entries(meta).filter(([d]) => Date.parse(d + 'T12:00:00-03:00') >= ini);
  const cliques = ds.reduce((a, [, m]) => a + (m.cliques || 0), 0), lpv = ds.reduce((a, [, m]) => a + (m.lpv || 0), 0), gasto = ds.reduce((a, [, m]) => a + (m.gasto || 0), 0);
  const entradas = Object.values(visitas || {}).filter(r => !r.x && r.t >= ini).length;
  return {cliques, lpv, gasto, entradas, taxa: cliques ? entradas / cliques : null, taxaMeta: cliques ? lpv / cliques : null};
}
