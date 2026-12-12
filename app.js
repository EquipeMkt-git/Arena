import {FIREBASE, FUSO, MIN_VIS, MIN_CONV, CONF, JANELA_PADRAO, METRICAS, LIMITES, VERSAO_RASTREIO} from './config.js';
import {comparar, veredito, pesosValidos, temperatura, saude, conexaoMeta, PESOS_TEMPERATURA} from './calculo.js';

const LETRAS = 'ABCDEFGH';
const CORES = {A: '#0069b5', B: '#bd944d', C: '#1f8a5b', D: '#7b4fb5', E: '#d9622b', F: '#18a0a6', G: '#c0397a', H: '#5b6b7c'};
const DEMO = new URLSearchParams(location.search).has('demo');
const {codigoEntrada, codigoRastreio, rotaDe, caminhoDe} = window.ArenaSnippets;
const DIA = 864e5, HORA = 36e5;

const S = {
  usuario: null, admin: false, exps: {}, cfgs: {}, rotas: {}, atual: null, aba: 'geral', rascunho: null,
  visitas: {}, diretas: {}, cadastros: {}, erros: {}, historico: {}, vendas: undefined, meta: null, saude: {}, admins: {}, dadosEm: 0,
  resumo: {}, filtros: {periodo: 'tudo', origem: '', campanha: '', dispositivo: '', cfgv: ''}, verArquivados: false, medindo: {},
};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const num = n => (n ?? 0).toLocaleString('pt-BR');
const IND = '<span class="indisp">–</span>';
const pct = (x, c = 1) => x == null ? IND : (x * 100).toLocaleString('pt-BR', {minimumFractionDigits: c, maximumFractionDigits: c}) + '%';
const quando = t => new Date(t).toLocaleString('pt-BR', {timeZone: FUSO, dateStyle: 'short', timeStyle: 'short'});
const ha = t => { if (!t) return 'nunca'; const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} d`; };
const sinal = (x, suf) => x == null ? IND : `<span class="${x >= 0 ? 'sobe' : 'desce'}">${x >= 0 ? '+' : '−'}${Math.abs(x).toLocaleString('pt-BR', {maximumFractionDigits: 2})}${suf}</span>`;
const tempo = s => s == null ? '–' : `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s`;
const seg = ms => ms == null ? IND : (ms / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + ' s';
const probTxt = p => p > .99 ? '>99%' : p < .01 ? '<1%' : Math.round(p * 100) + '%';
const atual = () => S.exps[S.atual] || null;
const chave = e => e.replace(/\./g, ',');
const metricaDe = e => METRICAS[e?.metrica] ? e.metrica : 'cadastro';
const chip = id => `<i class="chip" style="--c:${CORES[id]}">${id}</i>`;
const ICONE = {
  erro: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9"/><path d="M10 5.5v5.5M10 14.2v.3" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  alerta: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8 19 18H1z"/><path d="M10 7.5v4.6M10 14.8v.3" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  info: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9"/><path d="M10 9v5.5M10 5.8v.3" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
  ok: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9"/><path d="m6 10.3 2.7 2.7L14.2 7.5" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

let toastT;
function toast(msg, tipo) {
  const el = $('#toast'); el.textContent = msg; el.className = 'toast' + (tipo ? ' ' + tipo : ''); el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 6000);
}

/* ---------- Dados ---------- */
let db;
const fb = {};
const ouvintes = [];

async function iniciarFirebase() {
  const V = '10.14.1', G = `https://www.gstatic.com/firebasejs/${V}/`;
  const [{initializeApp}, A, D] = await Promise.all(['firebase-app', 'firebase-auth', 'firebase-database'].map(m => import(`${G}${m}.js`)));
  const app = initializeApp(FIREBASE);
  fb.auth = A.getAuth(app); fb.A = A;
  db = D.getDatabase(app); fb.D = D;
  A.onAuthStateChanged(fb.auth, aoLogar);
}

async function aoLogar(u) {
  ouvintes.splice(0).forEach(f => f());
  S.usuario = u; S.admin = false;
  if (!u) return telaLogin();
  try {
    const s = await fb.D.get(fb.D.ref(db, 'admins/' + chave(u.email)));
    S.admin = s.val() === true;
  } catch (e) { S.admin = false; }
  if (!S.admin) return telaLogin(`A conta ${u.email} não está autorizada. Peça a um administrador para incluí-la.`);
  const hash = location.hash.slice(1);
  ouvir('experimentos', v => {
    S.exps = v || {};
    if (hash && S.exps[hash] && !S.atual) { S.atual = hash; S.aba = 'resultados'; ligarExperimento(hash); }
    carregarResumo();
    render();
  });
  ouvir('rotas', v => { S.rotas = v || {}; });
  ouvir('admins', v => { S.admins = v || {}; if (S.aba === 'acesso') render(); });
  setInterval(() => { if (S.aba === 'geral') carregarResumo(); }, 60000);
}

function ouvir(caminho, cb) {
  ouvintes.push(fb.D.onValue(fb.D.ref(db, caminho), s => cb(s.val()), () => toast('Sem permissão de leitura: ' + caminho, 'erro')));
}
let expLigado = null, ouvintesExp = [];
function ligarExperimento(id) {
  if (expLigado === id) return;
  ouvintesExp.splice(0).forEach(f => f());
  expLigado = id; S.dadosEm = 0;
  Object.assign(S, {visitas: {}, diretas: {}, cadastros: {}, erros: {}, historico: {}, vendas: undefined, meta: null, saude: {}});
  if (DEMO) { Object.assign(S, S.demoDados[id] || {}); S.dadosEm = Date.now(); return; }
  for (const base of ['visitas', 'diretas', 'cadastros', 'erros', 'historico', 'vendas', 'meta', 'saude']) {
    ouvintesExp.push(fb.D.onValue(fb.D.ref(db, `${base}/${id}`), s => {
      const v = s.val();
      S[base] = base === 'vendas' ? v : base === 'meta' ? v : (v || {});
      S.dadosEm = Date.now(); agendar();
    }, () => {}));
  }
  ouvintesExp.push(fb.D.onValue(fb.D.ref(db, `config/${id}`), s => { S.cfgs[id] = s.val(); agendar(); }));
}
let agendado;
/* Não redesenha telas com formulário em edição. */
function agendar() { clearTimeout(agendado); agendado = setTimeout(() => { if (!['geral', 'novo', 'acesso', 'ajustes', 'distribuicao'].includes(S.aba)) render(); }, 400); }

/* Visão geral: só as últimas 48 h de cada teste ativo, para ser leve mesmo com muitas campanhas. */
async function carregarResumo() {
  const ids = Object.values(S.exps).filter(e => !e.arquivado).map(e => e.id);
  if (DEMO) { ids.forEach(id => { const d = S.demoDados[id]; S.resumo[id] = {visitas: d.visitas, erros: d.erros, diretas: d.diretas, vendas: d.vendas, cfg: S.cfgs[id], em: Date.now()}; }); return; }
  const desde = Date.now() - 2 * DIA;
  await Promise.all(ids.map(async id => {
    try {
      const q = base => fb.D.get(fb.D.query(fb.D.ref(db, `${base}/${id}`), fb.D.orderByChild('t'), fb.D.startAt(desde)));
      const comVendas = metricaDe(S.exps[id]) !== 'cadastro';
      const [v, er, di, cf, ve] = await Promise.all([q('visitas'), q('erros'), q('diretas'), fb.D.get(fb.D.ref(db, `config/${id}`)), comVendas ? fb.D.get(fb.D.ref(db, `vendas/${id}`)).catch(() => null) : null]);
      S.cfgs[id] = cf.val();
      S.resumo[id] = {visitas: v.val() || {}, erros: er.val() || {}, diretas: di.val() || {}, vendas: ve ? ve.val() : undefined, cfg: cf.val(), em: Date.now()};
    } catch (e) { S.resumo[id] = {falhou: e.message}; }
  }));
  if (S.aba === 'geral') render();
}

async function gravar(mudancas) {
  if (DEMO) {
    Object.entries(mudancas).forEach(([c, v]) => {
      const p = c.split('/'); let o = {config: S.cfgs, experimentos: S.exps, rotas: S.rotas, historico: {[S.atual]: S.historico}, saude: {[S.atual]: S.saude}}[p[0]];
      if (!o) return; for (let i = 1; i < p.length - 1; i++) o = o[p[i]] = o[p[i]] || {};
      if (v === null) delete o[p[p.length - 1]]; else o[p[p.length - 1]] = v;
    });
    return;
  }
  await fb.D.update(fb.D.ref(db), mudancas);
}
const idHist = () => DEMO ? 'h' + Date.now() + Math.random().toString(36).slice(2, 5) : fb.D.push(fb.D.ref(db, 'historico/x')).key;
const emailAdm = () => DEMO ? 'demo@4blue.com.br' : S.usuario.email;

/* ---------- Estrutura ---------- */
function telaLogin(erro) {
  $('#raiz').innerHTML = `<div class="login"><div class="login-arte" aria-hidden="true"><img src="assets/logo-branco.png" alt=""></div>
    <div class="login-caixa"><img class="login-simbolo" src="assets/simbolo-azul.png" alt="4blue"><h1>Arena</h1>
    <p>Testes de página da 4blue: divide o tráfego, mede cada página e avisa quando algo quebra no caminho.</p>
    ${erro ? `<p class="aviso">${esc(erro)}</p>` : ''}
    <button class="btn principal grande" data-acao="${S.usuario ? 'sair' : 'entrar'}">${S.usuario ? 'Trocar de conta' : 'Entrar com Google'}</button>
    <p class="nota">Só contas @4blue.com.br autorizadas.</p></div></div>`;
}

function render() {
  const foco = document.activeElement?.id;
  $('#raiz').innerHTML = `<div class="app"><aside class="lateral">${lateral()}</aside><main id="principal">${principal()}</main></div>`;
  if (foco && document.getElementById(foco)) document.getElementById(foco).focus();
}

function saudeResumo(id) {
  const e = S.exps[id], r = S.resumo[id];
  if (!e || !r || r.falhou) return null;
  return saude({exp: e, cfg: r.cfg || S.cfgs[id], visitas: r.visitas, diretas: r.diretas, erros: r.erros, vendas: r.vendas, psi: {}, LIM: LIMITES, metrica: metricaDe(e), agora: Date.now(), ehRobo: provavelRobo});
}

function lateral() {
  const lista = Object.values(S.exps).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  const ativos = lista.filter(e => !e.arquivado), arq = lista.filter(e => e.arquivado);
  const item = e => {
    const st = S.cfgs[e.id]?.status || '';
    const al = saudeResumo(e.id), ne = al ? al.filter(a => a.nivel === 'erro').length : 0, na = al ? al.filter(a => a.nivel === 'alerta').length : 0;
    const marca = ne ? `<span class="ponto erro" title="${ne} erro(s)"></span>` : na ? `<span class="ponto alerta" title="${na} alerta(s)"></span>` : al ? '<span class="ponto ok" title="Sem alertas"></span>' : '';
    return `<li><button data-exp="${esc(e.id)}" aria-current="${e.id === S.atual && !['geral', 'novo', 'acesso'].includes(S.aba)}">${marca}<span class="nome">${esc(e.nome)}</span>
      <small>${METRICAS[metricaDe(e)].curto} · ${e.variantes.length} páginas · ${esc(st)}</small></button></li>`;
  };
  return `<div class="marca"><img src="assets/simbolo-branco.png" alt=""><div>Arena<small>Testes de página · 4blue</small></div></div>
    <button class="btn ouro" data-acao="novo">+ Novo teste</button>
    <nav aria-label="Navegação"><ul class="lista">
      <li><button data-aba="geral" aria-current="${S.aba === 'geral'}"><span class="nome">Visão geral</span><small>Todas as campanhas</small></button></li></ul>
      <p class="secao">Testes ativos</p><ul class="lista">${ativos.map(item).join('') || '<li class="vazio-lista">Nenhum</li>'}</ul>
      ${arq.length ? `<button class="link-claro" data-acao="verArquivados">${S.verArquivados ? 'Esconder' : 'Ver'} arquivados (${arq.length})</button>${S.verArquivados ? `<ul class="lista">${arq.map(item).join('')}</ul>` : ''}` : ''}
    </nav>
    <div class="rodape"><span>${esc(emailAdm())}</span><button data-aba="acesso">Administradores</button>${DEMO ? '<span>Modo demonstração: dados fictícios</span>' : '<button data-acao="sair">Sair</button>'}</div>`;
}

function principal() {
  if (S.aba === 'geral') return telaGeral();
  if (S.aba === 'novo') return `<header class="topo"><div><p class="sobre">Novo teste</p><h1>Ligar uma campanha</h1><p class="meta">Cole os links das páginas. O resto o Arena monta.</p></div></header>${telaEditor()}`;
  if (S.aba === 'acesso') return `<header class="topo"><div><h1>Administradores</h1></div></header>${telaAcesso()}`;
  const e = atual();
  if (!e) { S.aba = 'geral'; return telaGeral(); }
  const c = S.cfgs[e.id] || {};
  const al = S.dadosEm || DEMO ? alertas() : [];
  const nAl = al.filter(a => a.nivel !== 'info').length, temErro = al.some(a => a.nivel === 'erro');
  const abas = [['resultados', 'Resultados'], ['saude', `Saúde do fluxo${nAl ? ` <b class="contador ${temErro ? 'erro' : ''}">${nAl}</b>` : ''}`], ['desempenho', 'Desempenho da página'], ['distribuicao', 'Distribuição'], ['instalacao', 'Instalação'], ['historico', 'Histórico'], ['ajustes', 'Ajustes']];
  const telas = {resultados: telaResultados, saude: telaSaude, desempenho: telaDesempenho, distribuicao: telaDistribuicao, historico: telaHistorico, instalacao: telaInstalacao, ajustes: telaAjustes};
  const M = METRICAS[metricaDe(e)];
  return `<header class="topo"><div><p class="sobre">${esc(M.nome)} · janela de ${e.janelaDias} dias${e.arquivado ? ' · arquivado' : ''}</p>
      <h1>${esc(e.nome)}<span class="selo ${esc(c.status)}">${esc(c.status || '')}</span></h1>
      <p class="meta">Métrica principal: ${esc(M.taxa.toLowerCase())}${legado(e) ? ' · <span class="tag-legado">rastreio antigo, por página</span>' : ''}</p></div></header>
    ${faixaEntrada(e)}
    <div class="abas" role="tablist">${abas.map(([k, r]) => `<button role="tab" aria-selected="${S.aba === k}" data-aba="${k}">${r}</button>`).join('')}</div>
    ${(telas[S.aba] || telaResultados)()}`;
}
const legado = e => !S.rotas[e.id] && !DEMO && !e.arquivado;
const UTM_META = '?utm_source=facebook&utm_medium=pago&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}';
/* Link de entrada sempre à vista no topo do teste, pronto para copiar para o Meta. */
function faixaEntrada(e) {
  if (e.arquivado) return '';
  const link = e.entrada || sugestaoEntrada(e);
  if (!link) return '';
  return `<section class="faixa-entrada" aria-label="Link de entrada dos anúncios">
    <div class="fe-txt"><span class="rotulo">Link de entrada dos anúncios${e.entrada ? '' : ' <em>(sugerido: confirme em Ajustes)</em>'}</span>
      <a id="fe-link" href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a><span id="fe-utm" hidden>${esc(UTM_META.slice(1))}</span></div>
    <div class="fe-acoes"><button class="btn principal" data-copiar="fe-link">Copiar link</button><button class="btn" data-copiar="fe-utm" data-rotulo="Copiar parâmetros">Copiar parâmetros</button></div></section>`;
}

/* ---------- Visão geral ---------- */
function telaGeral() {
  const ativos = Object.values(S.exps).filter(e => !e.arquivado).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
  if (!ativos.length) return `<header class="topo"><div><h1>Visão geral</h1></div></header><div class="vazio"><h2>Nenhum teste ativo</h2><p>Cadastre as páginas que vão disputar o tráfego.</p>
    <div class="acoes"><button class="btn principal" data-acao="novo">Criar o primeiro teste</button></div></div>`;
  const cartao = e => {
    const r = S.resumo[e.id], c = S.cfgs[e.id] || {}, M = METRICAS[metricaDe(e)];
    if (!r) return `<article class="cartao-exp"><h2>${esc(e.nome)}</h2><p class="nota">Carregando…</p></article>`;
    if (r.falhou) return `<article class="cartao-exp"><h2>${esc(e.nome)}</h2><p class="aviso">Não carregou: ${esc(r.falhou)}</p></article>`;
    const vis = Object.values(r.visitas).filter(x => !x.x), h24 = vis.filter(x => Date.now() - x.t < DIA);
    const vistos = h24.filter(x => x.ver), conv = vistos.filter(x => x[M.campo]).length;
    const ult = vis.reduce((a, x) => Math.max(a, x.t), 0);
    const al = saudeResumo(e.id) || [], er = al.filter(a => a.nivel === 'erro'), avs = al.filter(a => a.nivel === 'alerta');
    const est = er.length ? 'erro' : avs.length ? 'alerta' : 'ok';
    const rotEst = er.length ? `${er.length} erro${er.length > 1 ? 's' : ''} no fluxo` : avs.length ? `${avs.length} ponto${avs.length > 1 ? 's' : ''} de atenção` : 'Fluxo saudável';
    return `<article class="cartao-exp ${est}">
      <div class="cartao-topo"><h2><button class="link-titulo" data-exp="${esc(e.id)}">${esc(e.nome)}</button></h2><span class="selo ${esc(c.status)}">${esc(c.status || '')}</span></div>
      <p class="nota">${esc(M.nome)} · ${e.variantes.length} páginas · último visitante ${ha(ult)}</p>
      <dl class="numeros"><div><dt>Entradas 24 h</dt><dd>${num(h24.length)}</dd></div><div><dt>Viram a página</dt><dd>${num(vistos.length)}</dd></div>
        <div><dt>${esc(M.curto[0].toUpperCase() + M.curto.slice(1))}</dt><dd>${num(conv)}</dd></div><div><dt>${esc(M.taxa)}</dt><dd>${pct(vistos.length ? conv / vistos.length : null)}</dd></div></dl>
      <div class="estado ${est}">${ICONE[est]}<span>${rotEst}</span></div>
      ${[...er, ...avs].slice(0, 3).map(a => `<p class="mini-alerta ${a.nivel}">${esc(a.titulo)}</p>`).join('')}
      <div class="acoes"><button class="btn" data-exp="${esc(e.id)}">Abrir</button>${al.length ? `<button class="btn" data-exp="${esc(e.id)}" data-ir="saude">Ver saúde</button>` : ''}</div></article>`;
  };
  return `<header class="topo"><div><p class="sobre">Últimas 24 horas · atualiza a cada minuto</p><h1>Visão geral</h1>
    <p class="meta">Cada teste guarda seus dados separados. Vários podem rodar ao mesmo tempo, inclusive no mesmo site.</p></div></header>
    <div class="grade-exp">${ativos.map(cartao).join('')}</div>`;
}

/* ---------- Resultados ---------- */
function intervalo() {
  const p = S.filtros.periodo, h = Date.now();
  return {desde: p === 'tudo' ? 0 : h - Number(p) * DIA, ate: 0};
}
function vigencias() {
  const h = Object.values(S.historico).filter(x => x.para?.pesos).sort((a, b) => a.quando - b.quando);
  return h.map(x => ({cfgv: x.cfgv, desde: x.quando, pesos: x.para.pesos}));
}
function calcular(flt) {
  const e = atual(), c = S.cfgs[e.id] || {};
  return comparar({...e, variantes: e.variantes.map(v => ({...v, peso: c.pesos?.[v.id] ?? 0}))}, S.visitas, S.cadastros, S.erros, flt || {}, Date.now(), METRICAS[metricaDe(e)].campo);
}

function telaResultados() {
  const e = atual(), c = S.cfgs[e.id] || {}, f = S.filtros, M = METRICAS[metricaDe(e)];
  if (!S.dadosEm && !DEMO) return `<p class="carregando">Carregando dados…</p>`;
  const reg = Object.values(S.visitas).filter(r => !r.x);
  const op = (campo, vazio) => [...new Set(reg.map(r => r[campo] || vazio))].sort();
  const flt = {...intervalo(), origem: f.origem, campanha: f.campanha, dispositivo: f.dispositivo, cfgv: f.cfgv};
  const R = calcular(flt);
  const vig = vigencias();
  const pesosDe = v => JSON.stringify(vig.find(x => x.cfgv === v)?.pesos ?? null);
  const mudou = new Set(R.versoes.map(pesosDe)).size > 1;
  const V = veredito(R, c.pesos || {}, {MIN_VIS, MIN_CONV, CONF}, mudou);

  const sel = (id, rot, val, ops) => `<label>${rot}<select class="campo" data-filtro="${id}">${ops.map(([k, t]) => `<option value="${esc(k)}" ${String(val) === String(k) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const filtros = `<div class="filtros">
    ${sel('periodo', 'Período de entrada', f.periodo, [['tudo', 'Todo o teste'], ['1', 'Últimas 24 horas'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias']])}
    ${sel('cfgv', 'Vigência da distribuição', f.cfgv, [['', 'Todas'], ...vig.map(x => [x.cfgv, `v${x.cfgv}: ${Object.entries(x.pesos).map(([k, p]) => k + ' ' + p + '%').join(' · ')}`])])}
    ${sel('origem', 'Origem', f.origem, [['', 'Todas'], ...op('src', '(sem origem)').map(o => [o, o])])}
    ${sel('campanha', 'Campanha', f.campanha, [['', 'Todas'], ...op('cmp', '(sem campanha)').map(o => [o, o])])}
    ${sel('dispositivo', 'Dispositivo', f.dispositivo, [['', 'Todos'], ...op('disp', '').filter(Boolean).map(o => [o, o])])}
  </div>`;

  const avisos = [];
  if (mudou) avisos.push('O período selecionado abrange mudanças na distribuição. Para uma comparação limpa, filtre por uma vigência. Nesse recorte o painel não declara vencedora.');
  if (R.emJanela) avisos.push(`Visitantes ainda dentro da janela de ${e.janelaDias} dias: ${num(R.emJanela)}. Eles podem converter, e as taxas tendem a subir.`);
  const al = alertas().filter(a => a.nivel === 'erro');
  const faixa = al.length ? `<button class="faixa-erro" data-aba="saude">${ICONE.erro}<span><b>${al.length} erro${al.length > 1 ? 's' : ''} no fluxo podem estar distorcendo estes números.</b> ${esc(al[0].titulo)}${al.length > 1 ? ' e outros' : ''}. Ver saúde do fluxo →</span></button>` : '';

  return `${faixa}${filtros}${avisos.map(a => `<p class="aviso">${esc(a)}</p>`).join('')}${placar(V, R, e)}${tabela(R, e)}${funil(R, e)}${vendasPorPagina(e)}${errosPorCampo(e, flt)}${trafegoDireto(e, flt)}
    <section class="bloco"><h2>Como ler</h2><p class="nota">${esc(M.taxa)} = visitantes que fizeram “${esc(M.nome.toLowerCase())}” ÷ visitantes únicos. Visitante único = sorteado no link de entrada e com a página carregada. Cada pessoa conta uma vez, com conversão em até ${e.janelaDias} dias da entrada. Os percentuais de distribuição são probabilidades: a divisão observada varia, principalmente com poucos visitantes.</p></section>
    <p class="nota rodape-dados">Dados de ${quando(S.dadosEm || Date.now())}. Atualiza sozinho.${R.teste ? ` ${num(R.teste)} registros de teste excluídos.` : ''}</p>`;
}

function placar(V, R, e) {
  const nome = l => `${l.id} · ${l.nome}`, M = METRICAS[metricaDe(e)];
  const L = V.lider; let frase, sub;
  if (V.estado === 'vazio') { frase = 'Nenhum visitante ainda.'; sub = 'Quando o anúncio rodar pelo link de entrada, o placar aparece aqui.'; }
  else if (V.estado === 'coletando') { frase = `${nome(L)} está na frente, mas ainda é cedo.`; sub = `Falta amostra. O resultado só vale com ${MIN_VIS} visitantes em cada página e ${MIN_CONV} ${M.curto} no teste. Menor página: ${num(V.menor)}. ${M.curto[0].toUpperCase() + M.curto.slice(1)}: ${num(R.totalConv)}.`; }
  else if (V.estado === 'vencedora') { frase = `${nome(L)} venceu, com ${probTxt(V.probs[L.id])} de chance de ser a melhor.`; sub = 'Critério atingido. Para mandar todo mundo para ela, use Ajustes › Encerrar.'; }
  else if (V.estado === 'indicativa') { frase = `${nome(L)} lidera com ${probTxt(V.probs[L.id])}, mas o recorte mistura distribuições.`; sub = 'Filtre por uma vigência antes de decidir.'; }
  else if (V.estado === 'tendencia') { frase = `${nome(L)} tende a vencer: ${probTxt(V.probs[L.id])} de chance de ser a melhor.`; sub = `O critério é ${pct(CONF, 0)}. Deixe rodar mais.`; }
  else { frase = 'Nenhuma página se destacou até agora.'; sub = 'As taxas estão próximas. Deixe rodar mais ou teste páginas mais diferentes entre si.'; }
  const barra = V.estado === 'vazio' ? '' : `<div class="prob" role="img" aria-label="Chance de cada página ser a melhor">${R.linhas.map(l => `<i style="--c:${CORES[l.id]};width:${(V.probs[l.id] || 0) * 100}%"></i>`).join('')}</div>
    <div class="legenda">${R.linhas.map(l => `<span>${chip(l.id)}${esc(l.nome)} <b>${probTxt(V.probs[l.id] ?? 0)}</b></span>`).join('')}</div>`;
  return `<section class="placar ${V.estado === 'vencedora' ? 'ganhou' : ''}"><p class="sobre">Placar</p><p class="veredito">${frase}</p><p class="veredito-sub">${esc(sub)}</p>${barra}</section>`;
}

function tabela(R, e) {
  const L = R.linhas, m = metricaDe(e), M = METRICAS[m];
  const c = (rot, fn, cls = '') => `<tr class="${cls}"><td>${rot}</td>${L.map(l => `<td>${fn(l)}</td>`).join('')}</tr>`;
  const linhasForm = m === 'cadastro' ? `
    ${c('Inícios do formulário', l => num(l.inicios))}
    ${c('Cadastros totais', l => num(l.cadastrosTotais))}
    ${c('Taxa de conclusão do formulário', l => pct(l.conclusao))}
    ${c('Erros de validação', l => num(l.errosValidacao))}
    ${c('Erros de integração', l => l.errosIntegracao ? `<span class="desce">${num(l.errosIntegracao)}</span>` : '0')}` : `
    ${c('Idas ao checkout', l => num(l.checkouts))}
    ${c('Taxa de ida ao checkout', l => pct(l.taxaCheckout, 2), m === 'checkout' ? '' : 'sec')}
    ${c('Compras aprovadas', l => S.vendas === undefined || S.vendas === null ? IND : num(l.compras))}
    ${c('Taxa de compra', l => S.vendas === undefined || S.vendas === null ? IND : pct(l.taxaCompra, 2))}
    ${c('Compra ÷ ida ao checkout', l => S.vendas === undefined || S.vendas === null ? IND : pct(l.compraPorCheckout))}`;
  return `<section class="bloco"><h2>Comparação</h2><p class="nota">A página A é a referência. Compare taxas: o número absoluto não define a melhor página.</p>
    <div class="rolagem"><table><thead><tr><th>Indicador</th>${L.map(l => `<th>${chip(l.id)}${esc(l.nome)}</th>`).join('')}</tr></thead><tbody>
    ${c(`${esc(M.taxa)} (principal)`, l => pct(l.taxa, 2), 'principal')}
    ${c('Visitantes únicos', l => num(l.unicos))}
    ${c('Distribuição configurada · observada', l => `${l.peso}% · ${pct(l.observada)}`)}
    ${c(esc(M.nome), l => num(l.convertidos))}
    ${c('Diferença em pontos percentuais', l => l.id === L[0].id ? 'referência' : sinal(l.difPP, ' p.p.'))}
    ${c('Melhoria relativa', l => l.id === L[0].id ? 'referência' : sinal(l.melhoria, '%'))}
    ${linhasForm}
    ${c('Tempo ativo médio', l => tempo(l.tempoMedio))}
    ${c('Rolagem média', l => l.rolagemMedia == null ? '–' : Math.round(l.rolagemMedia) + '%')}
    </tbody></table></div>
    ${m === 'cadastro' ? '<p class="nota">Lead qualificado: indisponível, porque ainda não há integração do CRM com o Arena.</p>' : S.vendas == null ? '<p class="nota">Compras: o coletor da Hotmart ainda não mandou nenhuma venda para este teste. Veja a aba Instalação.</p>' : ''}</section>`;
}

function funil(R, e) {
  const m = metricaDe(e);
  const et = m === 'cadastro'
    ? [['Viram a página', 'unicos'], ['Clicaram em botão', 'cliques'], ['Iniciaram o formulário', 'inicios'], ['Tentaram enviar', 'envios'], ['Cadastro confirmado', 'cadastros'], ['Chegaram ao obrigado', 'obrigado']]
    : [['Viram a página', 'unicos'], ['Clicaram em botão', 'cliques'], ['Foram ao checkout', 'checkouts'], ['Compraram', 'compras']];
  const max = Math.max(1, ...R.linhas.map(l => l.unicos));
  return `<section class="bloco"><h2>Funil</h2><p class="nota">${m === 'cadastro' ? 'Cadastro confirmado só conta com a resposta de sucesso do servidor. Chegar ao obrigado é só uma conferência.' : 'Ida ao checkout conta o clique no botão de compra. A compra vem da Hotmart, pelo coletor, e casa com o visitante pelo xcod.'}</p>
    <div class="funil">${et.map(([r, k], i) => `<div class="funil-linha"><span>${r}</span><div class="barras">${R.linhas.map(l => {
      const ant = i ? l[et[i - 1][1]] : null, queda = ant ? 1 - l[k] / ant : null;
      return `<div class="barra"><i style="--c:${CORES[l.id]};width:${l[k] / max * 78}%"></i>${l.id}: ${num(l[k])}${queda != null && i ? `<small>${queda > 0 ? '−' : '+'}${Math.abs(Math.round(queda * 100))}%</small>` : ''}</div>`;
    }).join('')}</div></div>`).join('')}</div></section>`;
}

/* Vendas por página: inclui quem comprou sem passar pelo sorteio (identificadas pelo sck). Só referência. */
function vendasPorPagina(e) {
  if (metricaDe(e) === 'cadastro' || !S.vendas) return '';
  const vs = Object.values(S.vendas).filter(v => !v.x);
  const st = s => vs.filter(v => v.st === s);
  const linha = id => { const d = vs.filter(v => v.v === id); return {ap: d.filter(v => v.st === 'aprovada').length, sor: d.filter(v => v.st === 'aprovada' && v.vid && !v.d).length, re: d.filter(v => v.st === 'reembolsada' || v.st === 'chargeback').length, valor: d.filter(v => v.st === 'aprovada').reduce((a, v) => a + (v.valor || 0), 0)}; };
  const sem = vs.filter(v => !v.v);
  return `<section class="bloco"><h2>Vendas da Hotmart por página</h2>
    <p class="nota">Todas as vendas que chegaram pelo webhook, inclusive de quem não passou pelo sorteio (identificadas pelo sck). Só as do sorteio entram na comparação. ${num(st('aprovada').length)} aprovadas, ${num(st('reembolsada').length + st('chargeback').length)} reembolsos ou chargebacks${sem.length ? `, ${num(sem.length)} sem página identificada` : ''}.</p>
    <div class="rolagem"><table><thead><tr><th>Página</th><th>Aprovadas</th><th>Pelo sorteio</th><th>Reembolsos</th><th>Faturamento</th></tr></thead><tbody>
    ${e.variantes.map(v => { const l = linha(v.id); return `<tr><td>${chip(v.id)}${esc(v.nome)}</td><td>${num(l.ap)}</td><td>${num(l.sor)}</td><td>${num(l.re)}</td><td>${l.valor.toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'})}</td></tr>`; }).join('')}
    </tbody></table></div></section>`;
}

function errosPorCampo(e, flt) {
  const nome = Object.fromEntries(e.variantes.map(v => [v.id, v.nome]));
  const ehRobo = errosDoRobo();
  const todosErros = Object.values(S.erros).filter(x => !x.x && x.tipo === 'validacao' && (!flt.desde || x.t >= flt.desde));
  const lista = todosErros.filter(x => !ehRobo(x)), robos = todosErros.length - lista.length;
  if (!lista.length) return '';
  const comCampo = lista.filter(x => x.campos);
  const porCampo = {};
  comCampo.forEach(x => [...new Set(x.campos.split('|').map(c => c.trim()).filter(Boolean))].forEach(k => { (porCampo[k] = porCampo[k] || {total: 0}); porCampo[k].total++; porCampo[k][x.v] = (porCampo[k][x.v] || 0) + 1; }));
  const linhas = Object.entries(porCampo).sort((a, b) => b[1].total - a[1].total);
  const ids = e.variantes.map(v => v.id);
  const tab = linhas.length ? `<div class="rolagem"><table><thead><tr><th>Campo</th><th>Total</th>${ids.map(i => `<th>${chip(i)}${esc(nome[i])}</th>`).join('')}</tr></thead><tbody>
    ${linhas.map(([k, o]) => `<tr><td>${esc(k)}</td><td>${num(o.total)}</td>${ids.map(i => `<td>${num(o[i] || 0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
  const semCampo = lista.length - comCampo.length;
  return `<section class="bloco"><h2>Erros de preenchimento por campo</h2>
    <p class="nota">${num(lista.length)} envios voltaram com erro de validação no período, contando sorteio e visitas diretas.${semCampo ? ` ${num(semCampo)} são de antes do registro do campo.` : ''}${robos ? ` ${num(robos)} erros de robô foram tirados.` : ''}</p>${tab}</section>`;
}

/* Padrão do robô visto em nov/2026: sem UTM, computador, envia em menos de 60 s e nunca chega ao obrigado. */
function provavelRobo(d) { const fim = d.ok || d.env; return !d.src && d.disp === 'computador' && !!fim && !d.obr && (fim - d.t) < 60000; }
function errosDoRobo() {
  const t = Object.values(S.diretas).filter(d => !d.x && provavelRobo(d)).map(d => d.t);
  return x => x.d && t.some(r => x.t >= r && x.t - r < 90000);
}
function trafegoDireto(e, flt) {
  const nome = Object.fromEntries(e.variantes.map(v => [v.id, v.nome])), campo = METRICAS[metricaDe(e)].campo;
  const todas = Object.values(S.diretas).filter(d => !d.x && (!flt.desde || d.t >= flt.desde));
  if (!todas.length) return '';
  const robos = todas.filter(provavelRobo), lista = todas.filter(d => !provavelRobo(d));
  const linha = arr => { const vis = arr.filter(d => d.ver).length, ok = arr.filter(d => d[campo]).length; return {vis, ok, taxa: vis ? ok / vis : null}; };
  const porPag = e.variantes.map(v => ({id: v.id, ...linha(lista.filter(d => d.v === v.id))}));
  const cmps = {};
  lista.forEach(d => { const k = (d.cmp || (d.src ? '(sem campanha)' : '(sem UTM)')) + '|' + d.v; (cmps[k] = cmps[k] || []).push(d); });
  const topo = Object.entries(cmps).map(([k, arr]) => ({cmp: k.split('|')[0], v: k.split('|')[1], ...linha(arr)})).sort((a, b) => b.vis - a.vis).slice(0, 12);
  return `<section class="bloco"><h2>Tráfego direto (fora do sorteio)</h2>
    <p class="nota">Visitas que entraram direto nas páginas, por links antigos ou outras campanhas. Os públicos são diferentes, então é referência, não comparação.${robos.length ? ` ${num(robos.length)} visitas de robô foram tiradas.` : ''}</p>
    <div class="rolagem"><table><thead><tr><th>Página</th><th>Visitas</th><th>Conversões</th><th>Taxa</th></tr></thead><tbody>
    ${porPag.map(l => `<tr><td>${chip(l.id)}${esc(nome[l.id])}</td><td>${num(l.vis)}</td><td>${num(l.ok)}</td><td>${pct(l.taxa)}</td></tr>`).join('')}
    </tbody></table></div>
    <h3>Principais campanhas diretas</h3>
    <div class="rolagem"><table><thead><tr><th>Campanha</th><th>Página</th><th>Visitas</th><th>Conversões</th><th>Taxa</th></tr></thead><tbody>
    ${topo.map(l => `<tr><td class="quebra">${esc(l.cmp)}</td><td>${esc(nome[l.v] || l.v)}</td><td>${num(l.vis)}</td><td>${num(l.ok)}</td><td>${pct(l.taxa)}</td></tr>`).join('')}
    </tbody></table></div></section>`;
}

/* ---------- Saúde do fluxo ---------- */
function alertas() {
  const e = atual(); if (!e) return [];
  return saude({exp: e, cfg: S.cfgs[e.id] || {}, visitas: S.visitas, diretas: S.diretas, erros: S.erros, vendas: S.vendas, psi: S.saude?.psi || {}, meta: S.meta, semFiltroMeta: !e.metaFiltro, LIM: LIMITES, metrica: metricaDe(e), agora: Date.now(), ehRobo: provavelRobo, versaoAtual: VERSAO_RASTREIO});
}

function telaSaude() {
  const e = atual(), al = alertas(), m = metricaDe(e);
  if (!S.dadosEm && !DEMO) return `<p class="carregando">Carregando dados…</p>`;
  const vis = Object.values(S.visitas).filter(r => !r.x), dir = Object.values(S.diretas).filter(r => !r.x);
  const ultimo = (arr, k) => arr.reduce((a, r) => Math.max(a, r[k] || 0), 0);
  const sinais = [
    ['Entrada no link dos anúncios', ultimo(vis, 't')],
    ['Página carregada (rastreio)', Math.max(ultimo(vis, 'ver'), ultimo(dir, 'ver'))],
    ['Clique em botão', Math.max(ultimo(vis, 'clk'), ultimo(dir, 'clk'))],
    ...(m === 'cadastro' ? [['Cadastro confirmado', Math.max(ultimo(vis, 'ok'), ultimo(dir, 'ok'))], ['Página de obrigado', ultimo(vis, 'obr')]]
      : [['Ida ao checkout', Math.max(ultimo(vis, 'ck'), ultimo(dir, 'ck'))], ['Compra recebida da Hotmart', Object.values(S.vendas || {}).reduce((a, v) => Math.max(a, v.t || 0), 0)]]),
    ['Erro registrado', ultimo(Object.values(S.erros).filter(x => !x.x), 't')],
  ];
  const grupo = nivel => al.filter(a => a.nivel === nivel);
  const cartaoAl = a => `<li class="alerta-item ${a.nivel}">${ICONE[a.nivel]}<div><b>${esc(a.titulo)}</b><p>${esc(a.detalhe)}</p></div></li>`;
  const resumo = grupo('erro').length ? `<div class="estado grande erro">${ICONE.erro}<span>${grupo('erro').length} erro${grupo('erro').length > 1 ? 's' : ''} no fluxo. Resolva antes de confiar nos números.</span></div>`
    : grupo('alerta').length ? `<div class="estado grande alerta">${ICONE.alerta}<span>${grupo('alerta').length} ponto${grupo('alerta').length > 1 ? 's' : ''} de atenção. Os números valem, mas vale olhar.</span></div>`
    : `<div class="estado grande ok">${ICONE.ok}<span>Nenhum problema encontrado no fluxo.</span></div>`;
  return `${resumo}
    ${al.length ? `<section class="bloco"><h2>O que o Arena encontrou</h2><ul class="alertas">${al.map(cartaoAl).join('')}</ul></section>` : ''}
    <section class="bloco"><h2>Últimos sinais recebidos</h2><p class="nota">Cada etapa do caminho e quando ela mandou sinal pela última vez. Etapa parada enquanto as anteriores chegam indica onde o fluxo quebrou.</p>
      <ol class="sinais">${sinais.map(([r, t]) => `<li class="${t ? (Date.now() - t < 6 * HORA ? 'vivo' : 'parado') : 'nunca'}"><span>${r}</span><b>${t ? ha(t) : 'nunca'}</b>${t ? `<small>${quando(t)}</small>` : ''}</li>`).join('')}</ol></section>
    <section class="bloco"><h2>O que é verificado</h2><p class="nota">Página que ninguém carrega · perda entre anúncio e página · distribuição observada diferente da configurada · entrada sorteando sem ler o banco · visitas sem UTM · excesso de tráfego direto · falhas do formulário e da integração · envios sem resposta · cadastro que não chega ao obrigado e obrigado sem cadastro · botão de checkout sem link · compras da Hotmart que não chegam · Clarity ausente · página lenta no celular · nota baixa no PageSpeed · connect rate do Meta abaixo de 70% · horas sem visitas com o teste ativo.</p></section>`;
}

/* ---------- Desempenho da página ---------- */
function telaDesempenho() {
  const e = atual(), R = calcular({}), psi = S.saude?.psi || {}, m = metricaDe(e);
  if (!S.dadosEm && !DEMO) return `<p class="carregando">Carregando dados…</p>`;
  const melhor = Math.max(0, ...R.linhas.map(l => l.taxa || 0));
  const T = Object.fromEntries(R.linhas.map(l => [l.id, temperatura(l, melhor)]));
  const CM = conexaoMeta(S.meta, S.visitas, Date.now());
  const nomesPartes = {conversao: 'Conversão', intencao: 'Intenção (cliques)', engajamento: 'Engajamento', velocidade: 'Velocidade', conexao: 'Conexão'};
  const termo = n => n == null ? '' : n >= 80 ? 'brasa' : n >= 60 ? 'quente' : n >= 40 ? 'morna' : 'fria';
  const cartoes = R.linhas.map(l => { const t = T[l.id]; return `<article class="termo ${termo(t.nota)}">
      <div class="termo-topo">${chip(l.id)}<b>${esc(l.nome)}</b></div>
      <div class="termo-nota"><span>${t.nota ?? '–'}</span><small>${esc(t.rotulo)}</small></div>
      <div class="termo-barra">${t.nota != null ? `<i style="--x:${t.nota}%"></i>` : ''}</div>
      <ul>${Object.keys(PESOS_TEMPERATURA).map(k => `<li><span>${nomesPartes[k]}</span><i><b style="width:${t.partes[k] == null ? 0 : Math.round(t.partes[k] * 100)}%"></b></i><em>${t.partes[k] == null ? '–' : Math.round(t.partes[k] * 100)}</em></li>`).join('')}</ul></article>`; }).join('');
  const c = (rot, fn, dica = '') => `<tr><td>${rot}${dica ? `<small>${dica}</small>` : ''}</td>${R.linhas.map(l => `<td>${fn(l)}</td>`).join('')}</tr>`;
  const corLcp = ms => ms == null ? IND : `<span class="${ms <= 2500 ? 'sobe' : ms <= 4000 ? 'medio' : 'desce'}">${seg(ms)}</span>`;
  const corPsi = p => p?.nota == null ? IND : `<span class="${p.nota >= 90 ? 'sobe' : p.nota >= 50 ? 'medio' : 'desce'}">${p.nota}</span><small>${ha(p.t)}</small>`;
  return `<section class="bloco"><h2>Temperatura das páginas</h2>
      <p class="nota">Nota de 0 a 100 que resume a página. Pesos: conversão relativa à melhor página ${PESOS_TEMPERATURA.conversao}, intenção ${PESOS_TEMPERATURA.intencao}, engajamento (rolagem e tempo) ${PESOS_TEMPERATURA.engajamento}, velocidade no celular ${PESOS_TEMPERATURA.velocidade}, conexão ${PESOS_TEMPERATURA.conexao}. Fria abaixo de 40, morna até 60, quente até 80. Com menos de 30 visitantes não dá nota. A temperatura ajuda a entender a página; quem decide a vencedora é o placar.</p>
      <div class="termos">${cartoes}</div></section>
    <section class="bloco"><h2>Conexão</h2>
      <p class="nota">Connect rate é quanto do clique no anúncio vira página aberta. O Arena mede a parte dele (sorteio → página) e, com o coletor ligado, cruza com os cliques do Meta.</p>
      ${CM ? `<dl class="numeros largo"><div><dt>Cliques no link (Meta, 7 d)</dt><dd>${num(CM.cliques)}</dd></div><div><dt>Entradas no Arena</dt><dd>${num(CM.entradas)}</dd></div><div><dt>Connect rate</dt><dd class="${CM.taxa == null ? '' : CM.taxa >= .8 ? 'sobe' : CM.taxa >= .7 ? 'medio' : 'desce'}">${pct(CM.taxa)}</dd></div><div><dt>Visualizações da página (Meta)</dt><dd>${num(CM.lpv)} · ${pct(CM.taxaMeta)}</dd></div></dl>`
        : `<p class="aviso">Connect rate do Meta desligado. Ligue o coletor (aba Instalação, passo 5) e preencha em Ajustes o filtro da campanha no Meta.</p>`}
    </section>
    <section class="bloco"><h2>Medidas por página</h2>
      <div class="rolagem"><table><thead><tr><th>Indicador</th>${R.linhas.map(l => `<th>${chip(l.id)}${esc(l.nome)}</th>`).join('')}</tr></thead><tbody>
      ${c('Conexão sorteio → página', l => pct(l.conexao), 'sorteados que viram a página')}
      ${c('Velocidade real no celular (LCP p75)', l => corLcp(l.lcp75Cel), 'boa até 2,5 s, ruim acima de 4 s')}
      ${c('Velocidade real, todos (LCP p75)', l => corLcp(l.lcp75))}
      ${c('Resposta do servidor (TTFB p75)', l => l.ttfb75 == null ? IND : seg(l.ttfb75))}
      ${c('Nota PageSpeed (celular)', l => corPsi(psi[l.id]), 'teste de laboratório do Google')}
      ${c('Tempo ativo médio', l => tempo(l.tempoMedio))}
      ${c('Rolagem média', l => l.rolagemMedia == null ? '–' : Math.round(l.rolagemMedia) + '%')}
      ${c('Clicaram em algum botão', l => pct(l.taxaClique))}
      ${m !== 'cadastro' ? c('Foram ao checkout', l => pct(l.taxaCheckout)) : c('Iniciaram o formulário', l => pct(l.unicos ? l.inicios / l.unicos : null))}
      ${c('Visitas com Clarity ativo', l => l.medidos ? pct(l.comClarity / l.medidos, 0) : IND)}
      </tbody></table></div>
      <div class="acoes"><button class="btn principal" data-acao="psi" ${Object.keys(S.medindo).length ? 'disabled' : ''}>${Object.keys(S.medindo).length ? 'Medindo no PageSpeed…' : 'Medir todas no PageSpeed'}</button>
        ${e.clarity ? `<a class="btn" href="https://clarity.microsoft.com/projects/view/${encodeURIComponent(e.clarity)}/dashboard" target="_blank" rel="noopener">Abrir no Clarity ↗</a>` : ''}</div>
      <p class="nota">O PageSpeed mede cada página no servidor do Google, em celular simulado, e leva uns 30 s por página.</p></section>
    <section class="bloco"><h2>Arena, Clarity e PageSpeed: quem mede o quê</h2>
      <div class="tres"><div><h3>Arena</h3><p>Mede cada visitante real, por página do teste: conexão, velocidade real (LCP), rolagem, tempo, cliques, conversão. É o que entra na temperatura e no placar.</p></div>
      <div><h3>Clarity</h3><p>Fica com o que só ele faz bem: gravações, mapas de calor, cliques de raiva e cliques mortos. O Arena marca cada sessão com <code>arena_teste</code> e <code>arena_pagina</code>: no Clarity, filtre por essas tags para ver só as gravações de uma variante.</p></div>
      <div><h3>PageSpeed</h3><p>Teste de laboratório: diz o que deixa a página lenta (imagem pesada, script travando). Use para corrigir; para comparar páginas, vale a velocidade real medida pelo Arena.</p></div></div></section>`;
}

async function medirPsi() {
  const e = atual();
  for (const v of e.variantes) S.medindo[v.id] = 1;
  render(); toast('Medindo no PageSpeed. Pode levar alguns minutos.');
  let falhas = 0;
  await Promise.all(e.variantes.map(async (v, i) => {
    await new Promise(r => setTimeout(r, i * 1500));
    try {
      const u = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(v.url)}&strategy=mobile&category=performance`;
      const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), L = j.lighthouseResult, A = L.audits;
      const res = {t: Date.now(), nota: Math.round(L.categories.performance.score * 100), lcp: Math.round(A['largest-contentful-paint'].numericValue), cls: Math.round(A['cumulative-layout-shift'].numericValue * 1000) / 1000, tbt: Math.round(A['total-blocking-time'].numericValue), fcp: Math.round(A['first-contentful-paint'].numericValue)};
      const campo = j.loadingExperience?.metrics?.LARGEST_CONTENTFUL_PAINT_MS?.percentile; if (campo) res.lcpCampo = campo;
      await gravar({[`saude/${e.id}/psi/${v.id}`]: res});
      if (DEMO) { S.saude.psi = S.saude.psi || {}; S.saude.psi[v.id] = res; }
    } catch (err) { falhas++; }
    delete S.medindo[v.id];
  }));
  toast(falhas ? `${falhas} página(s) não foram medidas. O PageSpeed limita chamadas sem chave; tente de novo em alguns minutos.` : 'PageSpeed medido.', falhas ? 'erro' : '');
  render();
}

/* ---------- Distribuição ---------- */
function telaDistribuicao() {
  const e = atual(), c = S.cfgs[e.id] || {pesos: {}};
  const r = S.rascunhoPesos && S.rascunhoPesos.exp === e.id ? S.rascunhoPesos.pesos : {...c.pesos};
  S.rascunhoPesos = {exp: e.id, pesos: r};
  const soma = e.variantes.reduce((a, v) => a + (Number(r[v.id]) || 0), 0);
  return `<section class="bloco"><h2>Em vigor agora</h2>
      <p class="nota">Versão ${c.cfgv || '–'}${c.atualizadoEm ? ', desde ' + quando(c.atualizadoEm) : ''}</p>
      <div class="prob grosso">${e.variantes.map(v => `<i style="--c:${CORES[v.id]};width:${c.pesos?.[v.id] ?? 0}%" title="${v.id} ${c.pesos?.[v.id] ?? 0}%"></i>`).join('')}</div>
      <div class="legenda">${e.variantes.map(v => `<span>${chip(v.id)}${esc(v.nome)} <b>${c.pesos?.[v.id] ?? 0}%</b></span>`).join('')}</div></section>
    <section class="bloco"><h2>Alterar distribuição</h2>
      <p class="aviso">A mudança vale em segundos e só para novos visitantes. Quem já foi sorteado continua na mesma página. Para levar todo mundo a uma página, use Ajustes › Encerrar.</p>
      ${e.variantes.map(v => `<div class="dist-linha"><div>${chip(v.id)}<b>${esc(v.nome)}</b><div class="url">${esc(v.url)}</div></div>
        <input class="campo" type="number" min="0" max="100" step="1" aria-label="Percentual da página ${v.id}" data-peso="${v.id}" value="${esc(r[v.id] ?? 0)}"><output>${esc(r[v.id] ?? 0)}%</output></div>`).join('')}
      <p class="soma ${soma === 100 ? 'certo' : 'erro'}" id="soma">Soma: ${soma}%${soma === 100 ? '' : '. Precisa ser 100%.'}</p>
      <div class="acoes"><button class="btn principal" data-acao="salvarPesos">Salvar distribuição</button>
      <button class="btn" data-acao="igualar">Dividir igualmente</button></div></section>
    ${e.variantes.length < LETRAS.length && c.status !== 'encerrado' ? `<section class="bloco"><h2>Adicionar página ao teste</h2>
      <p class="nota">Entra com 0% e sem mexer em quem já está no teste. Depois de adicionar, dê a ela um percentual acima e salve. Não precisa recolar o código da página de entrada: ela lê as páginas do painel a cada visita. A página nova precisa estar publicada, no mesmo site, com o rastreio universal (ele já está no site inteiro).</p>
      <div class="grade2">
        <div class="largura-toda"><label class="rotulo" for="np-url">Link da página nova</label><input id="np-url" class="campo" placeholder="https://cont.4blue.com.br/minha-pagina-e/" inputmode="url"></div>
        <div><label class="rotulo" for="np-nome">Nome curto</label><input id="np-nome" class="campo" placeholder="Ex.: LP E"><p class="nota">Como ela aparece no placar.</p></div>
        ${metricaDe(e) !== 'cadastro' ? `<div><label class="rotulo" for="np-sck">sck da página</label><input id="np-sck" class="campo" placeholder="ex.: ${esc((e.variantes.map(v => v.sck).filter(Boolean)[0] || 'wpe_20270201_fbads_lpa').replace(/[a-h]$/i, LETRAS[e.variantes.length].toLowerCase()))}"><p class="nota">O mesmo sck que está no link do botão de compra dessa página. Identifica a compra feita em outro aparelho.</p></div>` : ''}
      </div>
      <div class="acoes"><button class="btn principal" data-acao="addPagina">Adicionar como página ${LETRAS[e.variantes.length]}</button></div></section>` : ''}`;
}

async function addPagina() {
  const e = atual(), c = S.cfgs[e.id] || {};
  const url = ($('#np-url')?.value || '').trim(), nomeIn = ($('#np-nome')?.value || '').trim(), sck = ($('#np-sck')?.value || '').trim();
  if (!/^https:\/\/[^\s]+$/.test(url)) return toast('Cole o link completo, começando com https://', 'erro');
  if (e.variantes.length >= LETRAS.length) return toast('O teste já tem o máximo de 8 páginas.', 'erro');
  let host, cam; try { host = new URL(url).host; cam = caminhoDe(url); } catch { return toast('Link inválido.', 'erro'); }
  if (host !== new URL(e.variantes[0].url).host) return toast('A página nova precisa estar no mesmo site das outras (' + new URL(e.variantes[0].url).host + ').', 'erro');
  if (e.variantes.some(v => caminhoDe(v.url) === cam)) return toast('Essa página já está neste teste.', 'erro');
  const outro = Object.values(S.exps).find(x => x.id !== e.id && !x.arquivado && x.variantes.some(v => { try { return caminhoDe(v.url) === cam; } catch { return false; } }));
  if (outro && !confirm('Essa página também está no teste “' + outro.nome + '”. Ela será contada nos dois. Adicionar mesmo assim?')) return;
  const i = e.variantes.length, L = LETRAS[i], nome = nomeIn || nomeDoLink(url, i);
  const nova = {id: L, nome, url, ...(sck ? {sck} : {})};
  const exp2 = {...e, variantes: [...e.variantes, nova]}, agora = Date.now(), m = {};
  m[`experimentos/${e.id}/variantes/${i}`] = nova;
  m[`config/${e.id}/paginas/${L}`] = url;
  m[`config/${e.id}/pesos/${L}`] = 0;
  m[`config/${e.id}/atualizadoEm`] = agora;
  if (!e.arquivado) m[`rotas/${e.id}`] = rotaDe(exp2);
  m[`historico/${e.id}/${idHist()}`] = {quando: agora, por: emailAdm(), tipo: 'ajuste', detalhe: `Página ${L} adicionada: ${nome} (${url})`};
  try { await gravar(m); S.rascunhoPesos = null; toast(`Página ${L} adicionada com 0%. Dê um percentual a ela e salve a distribuição.`); render(); }
  catch (err) { toast('Não salvou: ' + err.message, 'erro'); }
}

function atualizaSoma() {
  const e = atual(), r = S.rascunhoPesos.pesos, soma = e.variantes.reduce((a, v) => a + (Number(r[v.id]) || 0), 0);
  const el = $('#soma'); el.className = 'soma ' + (soma === 100 ? 'certo' : 'erro'); el.textContent = `Soma: ${soma}%${soma === 100 ? '' : '. Precisa ser 100%.'}`;
}

async function salvarPesos() {
  const e = atual(), c = S.cfgs[e.id], pesos = {};
  e.variantes.forEach(v => pesos[v.id] = Number(S.rascunhoPesos.pesos[v.id]));
  const erro = pesosValidos(pesos);
  if (erro) return toast(erro, 'erro');
  if (e.variantes.every(v => pesos[v.id] === c.pesos[v.id])) return toast('Nada mudou.');
  const cfgv = c.cfgv + 1, agora = Date.now(), m = {};
  m[`config/${e.id}/pesos`] = pesos; m[`config/${e.id}/cfgv`] = cfgv; m[`config/${e.id}/atualizadoEm`] = agora;
  m[`historico/${e.id}/${idHist()}`] = {quando: agora, por: emailAdm(), tipo: 'distribuicao', cfgv, de: {pesos: c.pesos}, para: {pesos}};
  try { await gravar(m); S.rascunhoPesos = null; const vis = Object.values(S.visitas).filter(r => r.tv && !r.x), res = vis.filter(r => r.res).length; toast(vis.length >= 30 && res / vis.length > 0.1 ? `Distribuição salva. ${pct(res / vis.length, 0)} das entradas usam a distribuição embutida na página de entrada quando o banco demora: recole o código dela (aba Instalação) para a mudança valer para todos.` : 'Distribuição salva. Já vale para novos visitantes.'); render(); }
  catch (err) { toast('Não salvou: ' + err.message, 'erro'); }
}

/* ---------- Histórico ---------- */
function telaHistorico() {
  const h = Object.values(S.historico).sort((a, b) => b.quando - a.quando);
  const fmt = p => Object.entries(p || {}).map(([k, v]) => `${k} ${v}%`).join(' · ');
  const rot = {criacao: 'Teste criado', distribuicao: 'Distribuição alterada', pausa: 'Teste pausado', retomada: 'Teste retomado', encerramento: 'Teste encerrado', limpeza: 'Registros de teste apagados', ajuste: 'Ajustes alterados', arquivamento: 'Teste arquivado', desarquivamento: 'Teste reativado'};
  return `<section class="bloco"><h2>Histórico de alterações</h2>${h.length ? `<ul class="hist">${h.map(x => `<li><b>${rot[x.tipo] || esc(x.tipo)}</b><span>${quando(x.quando)} · ${esc(x.por)}</span>
    ${x.de?.pesos ? `<p class="nota">De ${esc(fmt(x.de.pesos))} para ${esc(fmt(x.para?.pesos))}</p>` : ''}${x.detalhe ? `<p class="nota">${esc(x.detalhe)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="nota">Sem alterações.</p>'}</section>`;
}

/* ---------- Instalação ---------- */
function bloco(id, txt) { return `<div class="codigo"><pre id="${id}"><code>${esc(txt)}</code></pre><button class="btn" data-copiar="${id}">Copiar</button></div>`; }
const sugestaoEntrada = e => {
  try { const u = new URL(e.variantes[0].url); const p = u.pathname.replace(/\/$/, '').replace(/-(lp)?[a-h0-9]{1,3}$/i, ''); return u.origin + p + '/'; } catch { return ''; }
};

function telaInstalacao() {
  const e = atual(), c = S.cfgs[e.id] || {}, m = metricaDe(e);
  const x = {...e, cfgv: c.cfgv, variantes: e.variantes.map(v => ({...v, peso: c.pesos?.[v.id] ?? 0}))};
  const utm = UTM_META;
  const testes = Object.values(S.visitas).filter(r => r.x), testesDir = Object.values(S.diretas).filter(r => r.x);
  const ok = b => b ? `<span class="ok-tag">${ICONE.ok} feito</span>` : '<span class="pend-tag">pendente</span>';
  const reais = Object.values(S.visitas).filter(r => !r.x);
  const temRastreio = [...reais, ...Object.values(S.diretas)].some(r => r.ver);
  const temEntrada = Object.values(S.visitas).some(r => r.tv >= 2);
  const check = [
    ['Entrada sorteou', testes.length > 0],
    ['Página carregou', testes.some(r => r.ver) || testesDir.some(r => r.ver)],
    ['Clique em botão', testes.some(r => r.clk)],
    ...(m === 'cadastro' ? [['Cadastro confirmado', testes.some(r => r.ok)]] : [['Ida ao checkout', testes.some(r => r.ck)]]),
  ];
  const ent = sugestaoEntrada(e);
  return `${guiaCompleto(false, e)}${legado(e) ? '<p class="aviso">Este teste usa o rastreio antigo, colado por página. Ele continua funcionando. Os testes novos usam o rastreio universal abaixo.</p>' : ''}
    <ol class="passos">
    <li><div class="passo-topo"><h3>Rastreio universal no site</h3>${ok(temRastreio)}</div>
      <p>Uma vez só, para todos os testes, presentes e futuros. No WordPress, WPCode › Adicionar snippet › HTML, local <b>rodapé do site inteiro</b>, ativo. Ele só age nas páginas de algum teste ativo. Se já estiver instalado, pule.</p>
      <details><summary>Ver código do rastreio universal</summary>${bloco('c-ras', codigoRastreio(FIREBASE.databaseURL))}</details></li>
    <li><div class="passo-topo"><h3>Página de entrada: o link dos anúncios</h3>${ok(temEntrada)}</div>
      <p>Crie no Elementor uma página em branco, modelo Elementor Canvas, em <b>${esc(new URL(e.variantes[0].url).host)}</b>${ent ? `, por exemplo <b>${esc(ent)}</b>` : ''}. Arraste um widget HTML, cole o código e publique. Nada além dele nessa página.</p>
      ${bloco('c-ent', codigoEntrada(x, FIREBASE.databaseURL))}
      <p class="nota">Mudar percentuais não exige recolar. Só recole se trocar o link de alguma página.</p></li>
    ${m !== 'cadastro' ? `<li><div class="passo-topo"><h3>Botão de checkout</h3>${ok(reais.some(r => r.ck))}</div>
      <p>O Arena conta a ida ao checkout quando a pessoa clica num link com <code>data-checkout-btn</code> ou que aponta para <code>pay.hotmart.com</code>. Ele acrescenta <code>xcod=ar…</code> ao link para a Hotmart devolver a compra com o visitante. Mantenha um <b>sck</b> diferente por página (ex.: <code>${esc(e.variantes.map(v => v.sck).filter(Boolean)[0] || 'wpe_20270201_fbads_lpa')}</code>): é ele que identifica a página quando a compra vem de outro aparelho.</p></li>
    <li><div class="passo-topo"><h3>Compras da Hotmart</h3>${ok(S.vendas != null)}</div>
      <p>Na Hotmart, Ferramentas › Webhook, cadastre a URL do coletor do Arena (Apps Script) para os eventos de compra aprovada, reembolso e chargeback do produto. O coletor guarda a compra, acha o visitante pelo xcod e marca a conversão. Passo a passo em <code>apps-script/LEIA-ME.md</code>.</p></li>` : ''}
    <li><div class="passo-topo"><h3>Parâmetros no Meta Ads</h3></div><p>Use o link da página de entrada, com estes parâmetros de URL:</p>${bloco('c-utm', utm)}</li>
    <li><div class="passo-topo"><h3>Teste antes de rodar</h3></div>
      <p>Abra o link de entrada com <b>?arena=teste</b> no fim, navegue e ${m === 'cadastro' ? 'envie o formulário' : 'clique no botão de compra'}. Tudo desse navegador fica marcado como teste e sai da comparação. Para voltar ao normal, <b>?arena=normal</b>. Esta lista atualiza sozinha:</p>
      <ul class="checklist">${check.map(([r, b]) => `<li class="${b ? 'feito' : ''}">${b ? ICONE.ok : '<span class="circ"></span>'}${r}</li>`).join('')}</ul>
      <p class="nota">Depois apague os registros de teste em Ajustes.</p></li>
    <li><div class="passo-topo"><h3>Cache</h3></div><p>Depois de publicar, limpe o cache do LiteSpeed da página de entrada.</p></li>
  </ol>`;
}

/* Campanhas do Meta (últimos 7 dias), trazidas pelo coletor uma vez por dia em metaCampanhas. Lidas só quando abre Ajustes. */
function carregarMetaCampanhas() {
  if (S.metaCamp !== undefined) return;
  if (DEMO) { S.metaCamp = S.demoMetaCampanhas || {}; return; }
  S.metaCamp = null;
  fb.D.get(fb.D.ref(db, 'metaCampanhas')).then(s => { S.metaCamp = s.val() || {}; atualizaListaMeta(); })
    .catch(() => { S.metaCamp = {erro: true}; atualizaListaMeta(); });
}
function atualizaListaMeta() { const el = $('#lista-meta'), inp = $('#aj-meta'); if (el) el.innerHTML = listaMeta(inp ? inp.value : ''); }
function listaMeta(filtro) {
  carregarMetaCampanhas();
  const M = S.metaCamp;
  if (M === null) return '<p class="nota">Carregando campanhas do Meta…</p>';
  if (M && M.tokenErro) return `<p class="aviso"><b>O token do Meta parou de funcionar</b> (${ha(M.tokenErroEm)}): ${esc(M.tokenErro)}. Peça ao gestor de tráfego um token novo com permissão ads_read e troque em Apps Script “Arena” › Configurações do projeto › Propriedades do script › <code>META_TOKEN</code>. Sem ele, o connect rate para de atualizar.</p>`;
  if (!M || M.erro || !M.c) return '<p class="nota aviso">Ainda não há lista de campanhas do Meta. O coletor (Apps Script) atualiza uma vez por dia, se <code>META_TOKEN</code> e <code>META_CONTA</code> estiverem nas Propriedades do script. Dá para digitar o filtro mesmo assim.</p>';
  const f = String(filtro || '').trim().toLowerCase();
  const todas = Object.values(M.c).sort((a, b) => (b.k || 0) - (a.k || 0));
  const bate = c => f && String(c.n || '').toLowerCase().includes(f);
  const batem = todas.filter(bate), cliques = batem.reduce((a, c) => a + (c.k || 0), 0);
  const outrosTestes = f ? Object.values(S.exps).filter(x => x.id !== S.atual && !x.arquivado && x.metaFiltro && x.metaFiltro.toLowerCase() === f) : [];
  const resumo = !f ? '<p class="nota">Sem filtro: o connect rate deste teste fica desligado.</p>'
    : batem.length ? `<p class="nota ok-txt"><b>${batem.length} campanha${batem.length > 1 ? 's batem' : ' bate'}</b> com “${esc(filtro.trim())}”: ${num(cliques)} cliques no link em 7 dias.</p>`
    : `<p class="nota aviso">Nenhuma campanha com entrega nos últimos 7 dias tem “${esc(filtro.trim())}” no nome. Se a campanha ainda não começou, tudo bem: o coletor passa a somar quando ela rodar.</p>`;
  const conflito = outrosTestes.length ? `<p class="nota aviso">O teste “${esc(outrosTestes[0].nome)}” usa o mesmo filtro: os cliques serão contados nos dois.</p>` : '';
  const lista = [...batem, ...todas.filter(c => !bate(c))].slice(0, 20);
  return `${resumo}${conflito}
    <div class="lista-meta"><table><thead><tr><th>Campanhas com entrega nos últimos 7 dias</th><th>Cliques</th><th></th></tr></thead><tbody>
    ${lista.map(c => `<tr class="${bate(c) ? 'bate' : ''}"><td class="quebra">${esc(c.n)}</td><td>${num(c.k)}</td><td><button class="btn mini" type="button" data-usarmeta="${esc(c.n)}">Usar nome</button></td></tr>`).join('')}
    </tbody></table></div>
    <p class="nota">Lista do Meta atualizada ${ha(M.em)}. ${todas.length > 20 ? `Mostrando 20 de ${todas.length}.` : ''}</p>`;
}

/* Passo a passo do que se faz fora do painel. Aparece no Novo teste e na Instalação. */
function guiaCompleto(aberto, e) {
  const ex = e ? `<b>${esc(e.nome)}</b>` : 'o teste';
  const p = (t, itens) => `<li><b>${t}</b><ol type="a">${itens.map(i => `<li>${i}</li>`).join('')}</ol></li>`;
  return `<details class="bloco guia" ${aberto ? 'open' : ''}><summary><b>Passo a passo completo: do zero ao teste rodando</b> <span class="nota">(o que se faz no WordPress, no Meta e na Hotmart)</span></summary>
    <ol class="guia-passos">
    ${p('1. Páginas que vão disputar (WordPress)', [
      'No WordPress, Páginas › passe o mouse na página-base › <b>Duplicar</b> (ou crie com o Elementor). Uma página por variante.',
      'Em cada uma, ajuste o endereço (slug) para terminar em <code>-a</code>, <code>-b</code>, <code>-c</code>… Ex.: <code>workshop-x-fbads-a</code>. Todas no mesmo site.',
      'Venda: no botão de compra de cada página, o link da Hotmart leva um <b>sck</b> diferente no fim: <code>?sck=wpe_20270201_fbads_lpa</code> na A, <code>..._lpb</code> na B. É o que identifica a página quando a pessoa compra em outro aparelho.',
      'Publique e limpe o cache: barra do topo › <b>LiteSpeed Cache › Limpar esta página</b>.',
      'Captação (levantada de mão, sem compra): o formulário tem de ser o <b>widget Formulário do Elementor Pro</b>, com a ação para o ActiveCampaign (Ações após o envio › ActiveCampaign ou Webhook). O Arena conta o cadastro quando o Elementor responde “enviado com sucesso”; se o Active recusar, aparece como erro de integração na Saúde do fluxo. Formulário embutido do próprio Active (código colado) <b>não</b> é contado. Se houver página de obrigado, informe no Novo teste: ela confirma o caminho.',
      'Nada de código nas páginas: o rastreio universal do Arena já está no site inteiro (WPCode).'])}
    ${p('2. Cadastrar no Arena (este painel)', [
      '<b>+ Novo teste</b> › escolha o que conta como conversão, cole os links das páginas (um por linha, a A primeiro), dê nome e, em venda, o sck de cada página.',
      'Filtro do Meta: o trecho comum aos nomes das campanhas. Ex.: com <code>N4_VENDAS_20270201_WORKSHOP_PE_MDL</code> e <code>N4_RMKT_20270201_WORKSHOP_PE_MDL</code>, use <code>20270201_WORKSHOP_PE_MDL</code>. Pode deixar para depois (Ajustes mostra a lista de campanhas).',
      'Captação: escolha <b>Cadastro confirmado</b> e pule sck e Hotmart. Venda: <b>Clique para o checkout</b> (mais rápido) ou <b>Compra aprovada</b> (mais fiel).', 'Clique em <b>Criar teste</b>. O painel abre a aba Instalação.'])}
    ${p('3. Página de entrada (WordPress, 1 vez por teste)', [
      'Páginas › <b>Adicionar nova</b>. Título interno qualquer; o endereço (slug) é o link dos anúncios. Ex.: <code>workshop-x-fbads</code> (sem a letra).',
      'No painel da direita, Página › <b>Modelo: Elementor Canvas</b>. Clique em <b>Editar com o Elementor</b>.',
      'Arraste um widget <b>HTML</b> para a página. Na aba Instalação do Arena, clique em <b>Copiar</b> no código da página de entrada e cole no widget. Só esse widget, nada mais.',
      'Publique e limpe o cache do LiteSpeed. Se o endereço ficou diferente do sugerido, corrija em Ajustes › Link de entrada.',
      'Mudar percentuais ou adicionar páginas depois <b>não</b> exige recolar esse código.'])}
    ${p('4. Anúncios (Meta)', [
      'O nome das campanhas precisa ter o trecho do filtro (passo 2).',
      'No anúncio, campo <b>Site</b> (URL do site): botão <b>Copiar link</b> no topo de ${ex}.',
      'Mais abaixo, <b>Parâmetros de URL</b>: botão <b>Copiar parâmetros</b> no topo de ${ex}. Eles trazem campanha, conjunto e anúncio para os filtros do Arena.',
      'Nunca use o link das páginas A, B, C direto no anúncio: sem a entrada não há sorteio.'])}
    ${p('5. Compras (Hotmart, só em teste de venda)', [
      'Hotmart › Ferramentas › <b>Webhook</b>. Se o produto já está na configuração “Arena coletor”, pule.',
      'Produto novo: edite a configuração “Arena coletor” e acrescente o produto (eventos: compra aprovada, completa, reembolsada, cancelada e chargeback). A URL do coletor é a mesma para todos os produtos; não troque.',
      'Salvar. Na Hotmart o envio aparece como “302 / em retentativa”: é normal, o coletor recebe mesmo assim.'])}
    ${p('6. Teste antes de gastar', [
      'Abra o link de entrada com <code>?arena=teste</code> no fim, navegue e clique no botão de compra (ou envie o formulário).',
      'Na aba <b>Instalação</b>, a lista de conferência fica toda verde. Em <b>Saúde do fluxo</b>, nada vermelho.',
      'Volte o navegador ao normal com <code>?arena=normal</code> e, em <b>Ajustes</b>, apague os registros de teste.'])}
    ${p('Depois de no ar', [
      '<b>Distribuição</b>: muda percentuais e adiciona páginas (entram com 0%).',
      '<b>Ajustes</b>: filtro do Meta, link de entrada, sck, pausar, encerrar e arquivar quando a campanha acabar.',
      '<b>Saúde do fluxo</b>: avisa página fora do ar, lenta, sem UTM, connect rate baixo, compra sem visitante.'])}
    </ol></details>`;
}

/* ---------- Ajustes ---------- */
function telaAjustes() {
  const e = atual(), c = S.cfgs[e.id] || {};
  const qtdTeste = Object.values(S.visitas).filter(r => r.x).length + Object.values(S.diretas).filter(r => r.x).length;
  const m = metricaDe(e);
  return `<section class="bloco"><h2>Medição</h2>
      <div class="grade2">
        <div><label class="rotulo" for="aj-metrica">Métrica principal</label><select id="aj-metrica" class="campo">${Object.entries(METRICAS).map(([k, M]) => `<option value="${k}" ${k === m ? 'selected' : ''}>${esc(M.nome)}</option>`).join('')}</select>
          <p class="nota">Trocar a métrica não apaga dados: o placar passa a comparar outra etapa.</p></div>
        <div class="largura-toda"><label class="rotulo" for="aj-meta">Filtro da campanha no Meta</label><input id="aj-meta" class="campo" value="${esc(e.metaFiltro || '')}" placeholder="Ex.: 2027.02.01 WPE"><p class="nota">Um trecho que aparece no nome de <b>todas</b> as campanhas deste teste (e de nenhuma outra). O coletor soma os cliques delas para o connect rate. Sem maiúsculas e minúsculas: “wpe” e “WPE” dão no mesmo. Clique numa campanha abaixo para usar o nome dela e apague o que for específico.</p>
          <div id="lista-meta">${listaMeta(e.metaFiltro || '')}</div></div>
        <div class="largura-toda"><label class="rotulo" for="aj-entrada">Link de entrada dos anúncios</label><input id="aj-entrada" class="campo" value="${esc(e.entrada || sugestaoEntrada(e))}" placeholder="https://…" inputmode="url"><p class="nota">É o link que vai no anúncio do Meta. Aparece no topo do teste para copiar.</p></div>
        <div><label class="rotulo" for="aj-clarity">Projeto do Clarity (id)</label><input id="aj-clarity" class="campo" value="${esc(e.clarity || '')}" placeholder="Ex.: abc12def3"><p class="nota">Só para o atalho “Abrir no Clarity”.</p></div>
        ${m !== 'cadastro' ? `<div><label class="rotulo" for="aj-ck">Endereço do checkout (opcional)</label><input id="aj-ck" class="campo" value="${esc(e.checkout || '')}" placeholder="pay\\.hotmart\\.com"><p class="nota">Padrão: pay.hotmart.com ou link com “checkout”.</p></div>` : ''}
      </div>
      ${m !== 'cadastro' ? `<label class="rotulo">sck de cada página</label>${e.variantes.map((v, i) => `<div class="linha-sck">${chip(v.id)}<span>${esc(v.nome)}</span><input class="campo" data-sck="${i}" value="${esc(v.sck || '')}" placeholder="ex.: wpe_20270201_fbads_lp${v.id.toLowerCase()}"></div>`).join('')}` : ''}
      <div class="acoes"><button class="btn principal" data-acao="salvarAjustes">Salvar ajustes</button></div></section>
    <section class="bloco"><h2>Pausar</h2>
      <p class="nota">Pausado, ninguém novo entra no teste: novos visitantes vão para a página A e não são contados. Quem já foi sorteado continua na sua página.</p>
      <div class="acoes"><button class="btn" data-acao="${c.status === 'pausado' ? 'retomar' : 'pausar'}" ${c.status === 'encerrado' ? 'disabled' : ''}>${c.status === 'pausado' ? 'Retomar teste' : 'Pausar teste'}</button></div></section>
    <section class="bloco"><h2>Encerrar</h2>
      <p class="nota">Colocar 100%/0% muda só os novos visitantes. Encerrar leva <b>todos</b> para a página escolhida, inclusive quem já tinha sido sorteado, e preserva o histórico.</p>
      <div class="grade2"><div><label class="rotulo" for="venc">Página que fica</label>
        <select id="venc" class="campo">${e.variantes.map(v => `<option value="${v.id}" ${c.vencedora === v.id ? 'selected' : ''}>${v.id} · ${esc(v.nome)}</option>`).join('')}</select></div></div>
      <div class="acoes"><button class="btn perigo" data-acao="encerrar">${c.status === 'encerrado' ? 'Trocar página final' : 'Encerrar teste'}</button></div></section>
    <section class="bloco"><h2>Registros de teste</h2>
      <p class="nota">${num(qtdTeste)} registros marcados como teste. Eles nunca entram na comparação. Apague antes de iniciar a coleta real.</p>
      <div class="acoes"><button class="btn" data-acao="limparTeste" ${qtdTeste ? '' : 'disabled'}>Apagar registros de teste</button></div></section>
    <section class="bloco"><h2>${e.arquivado ? 'Reativar' : 'Arquivar'}</h2>
      <p class="nota">${e.arquivado ? 'Volta para a lista de ativos e o rastreio universal volta a agir nas páginas.' : 'Tira o teste da visão geral e o rastreio universal deixa de agir nas páginas dele. Os dados ficam guardados. Use quando a campanha terminar.'}</p>
      <div class="acoes"><button class="btn" data-acao="${e.arquivado ? 'desarquivar' : 'arquivar'}">${e.arquivado ? 'Reativar teste' : 'Arquivar teste'}</button></div></section>`;
}

async function salvarAjustes() {
  const e = atual(), m = {}, mud = [];
  const val = id => document.getElementById(id)?.value.trim() ?? '';
  const novo = {metrica: val('aj-metrica'), metaFiltro: val('aj-meta'), clarity: val('aj-clarity'), entrada: val('aj-entrada')};
  if (novo.entrada && !/^https:\/\/[^\s]+$/.test(novo.entrada)) return toast('O link de entrada precisa começar com https://', 'erro');
  if (document.getElementById('aj-ck')) novo.checkout = val('aj-ck');
  if (novo.checkout) { try { new RegExp(novo.checkout); } catch { return toast('Endereço do checkout inválido.', 'erro'); } }
  for (const [k, v] of Object.entries(novo)) if ((e[k] || '') !== v) { m[`experimentos/${e.id}/${k}`] = v || null; mud.push(k); }
  document.querySelectorAll('[data-sck]').forEach(el => { const i = Number(el.dataset.sck), v = el.value.trim(); if ((e.variantes[i].sck || '') !== v) { m[`experimentos/${e.id}/variantes/${i}/sck`] = v || null; mud.push('sck ' + e.variantes[i].id); } });
  if (!mud.length) return toast('Nada mudou.');
  const exp2 = {...e, ...novo};
  if (!e.arquivado && (mud.includes('metrica') || mud.includes('checkout'))) m[`rotas/${e.id}`] = rotaDe(exp2);
  m[`historico/${e.id}/${idHist()}`] = {quando: Date.now(), por: emailAdm(), tipo: 'ajuste', detalhe: 'Alterado: ' + mud.join(', ')};
  try { await gravar(m); toast('Ajustes salvos.'); render(); } catch (err) { toast('Não salvou: ' + err.message, 'erro'); }
}

async function mudarStatus(status, tipo, extra = {}, detalhe) {
  const e = atual(), m = {};
  m[`config/${e.id}/status`] = status; m[`config/${e.id}/atualizadoEm`] = Date.now();
  Object.entries(extra).forEach(([k, v]) => m[`config/${e.id}/${k}`] = v);
  m[`historico/${e.id}/${idHist()}`] = {quando: Date.now(), por: emailAdm(), tipo, ...(detalhe ? {detalhe} : {})};
  try { await gravar(m); toast('Feito.'); render(); } catch (err) { toast('Não salvou: ' + err.message, 'erro'); }
}

async function arquivar(sim) {
  const e = atual(), m = {};
  m[`experimentos/${e.id}/arquivado`] = sim ? true : null;
  m[`rotas/${e.id}`] = sim ? null : rotaDe(e);
  m[`historico/${e.id}/${idHist()}`] = {quando: Date.now(), por: emailAdm(), tipo: sim ? 'arquivamento' : 'desarquivamento'};
  try { await gravar(m); toast(sim ? 'Teste arquivado.' : 'Teste reativado.'); if (sim) { S.aba = 'geral'; } render(); } catch (err) { toast('Não salvou: ' + err.message, 'erro'); }
}

async function limparTeste() {
  const e = atual(), m = {}; let n = 0;
  for (const base of ['visitas', 'diretas', 'cadastros', 'erros'])
    Object.entries(S[base]).forEach(([k, v]) => { if (v.x) { m[`${base}/${e.id}/${k}`] = null; n++; } });
  m[`historico/${e.id}/${idHist()}`] = {quando: Date.now(), por: emailAdm(), tipo: 'limpeza', detalhe: `${n} registros apagados`};
  try { await gravar(m); toast(`${n} registros apagados.`); render(); } catch (err) { toast('Não apagou: ' + err.message, 'erro'); }
}

/* ---------- Novo teste ---------- */
function novoRascunho() {
  return {nome: '', janelaDias: JANELA_PADRAO, obrigado: '', metaFiltro: '', metrica: 'cadastro', links: '', variantes: []};
}
/* Nome curto a partir do link: …-fbads-a/ vira "LP A"; …-lpd/ vira "LPD". */
function nomeDoLink(url, i) {
  try {
    const s = new URL(url).pathname.replace(/\/$/, '').split('/').pop();
    const fim = s.split('-').pop();
    if (/^lp[a-z0-9]{1,3}$/i.test(fim)) return fim.toUpperCase();
    if (/^[a-h]$/i.test(fim)) return 'LP ' + fim.toUpperCase();
    return s.slice(0, 24) || 'Página ' + LETRAS[i];
  } catch { return 'Página ' + LETRAS[i]; }
}
function lerLinks() {
  const r = S.rascunho;
  const urls = r.links.split(/[\s,]+/).map(s => s.trim()).filter(s => /^https?:\/\//i.test(s)).slice(0, 8);
  const ant = Object.fromEntries(r.variantes.map(v => [v.url, v]));
  r.variantes = urls.map((u, i) => ant[u] ? {...ant[u], id: LETRAS[i]} : {id: LETRAS[i], nome: nomeDoLink(u, i), url: u, sck: ''});
}

function telaEditor() {
  const r = S.rascunho, M = METRICAS;
  const ent = r.variantes.length ? sugestaoEntrada({variantes: r.variantes}) : '';
  const ocupadas = Object.values(S.exps).filter(e => !e.arquivado).flatMap(e => e.variantes.map(v => ({e, v})));
  const conflito = r.variantes.map(v => ocupadas.find(o => { try { return caminhoDe(o.v.url) === caminhoDe(v.url); } catch { return false; } })).filter(Boolean);
  return `${guiaCompleto(Object.keys(S.exps).length < 3)}
    <section class="bloco passo-novo"><span class="num">1</span><div><h2>O que conta como conversão</h2>
      <div class="opcoes">${Object.entries(M).map(([k, m]) => `<label class="opcao ${r.metrica === k ? 'sel' : ''}"><input type="radio" name="metrica" value="${k}" data-campo="metrica" ${r.metrica === k ? 'checked' : ''}><b>${esc(m.nome)}</b><small>${k === 'cadastro' ? 'Formulário do Elementor. Conta só com a resposta de sucesso do servidor.' : k === 'checkout' ? 'Clique no botão que leva ao checkout (Hotmart ou outro). Resultado mais rápido.' : 'Venda aprovada na Hotmart, devolvida pelo coletor. Mais lenta, mais fiel.'}</small></label>`).join('')}</div></div></section>
    <section class="bloco passo-novo"><span class="num">2</span><div><h2>Páginas que vão disputar</h2>
      <label class="rotulo" for="f-links">Cole os links, um por linha (de 2 a 8). A primeira é a referência.</label>
      <textarea id="f-links" class="campo" rows="4" data-campo="links" placeholder="https://cont.4blue.com.br/minha-pagina-a/&#10;https://cont.4blue.com.br/minha-pagina-b/">${esc(r.links)}</textarea>
      ${r.variantes.length ? `<div class="var-lista">${r.variantes.map((v, i) => `<div class="form-var">${chip(v.id)}
        <input class="campo" aria-label="Nome da página ${v.id}" data-var="${i}" data-campo="nome" value="${esc(v.nome)}">
        <span class="url">${esc(v.url)}</span>
        ${r.metrica !== 'cadastro' ? `<input class="campo" aria-label="sck da página ${v.id}" data-var="${i}" data-campo="sck" value="${esc(v.sck || '')}" placeholder="sck (opcional)">` : ''}</div>`).join('')}</div>${r.metrica !== 'cadastro' ? '<p class="nota">sck: o mesmo código que está no link do botão da Hotmart de cada página. Identifica a compra quando a pessoa paga em outro aparelho.</p>' : ''}` : ''}
      ${conflito.length ? `<p class="aviso">Atenção: ${conflito.map(o => esc(o.v.nome) + ' já está no teste “' + esc(o.e.nome) + '”').join('; ')}. Uma página em dois testes ativos é contada nos dois.</p>` : ''}
      </div></section>
    <section class="bloco passo-novo"><span class="num">3</span><div><h2>Detalhes</h2><div class="grade2">
      <div><label class="rotulo" for="f-nome">Nome do teste</label><input id="f-nome" class="campo" data-campo="nome" value="${esc(r.nome)}" placeholder="Ex.: Workshop PE 2027 · FBADS"><p class="nota">Só para a equipe reconhecer o teste no painel.</p></div>
      <div><label class="rotulo" for="f-jan">Janela de atribuição (dias)</label><input id="f-jan" class="campo" type="number" min="1" max="30" data-campo="janelaDias" value="${esc(r.janelaDias)}"><p class="nota">Até quantos dias depois da primeira visita uma conversão ainda conta para a página. Padrão: ${JANELA_PADRAO}.</p></div>
      ${r.metrica === 'cadastro' ? `<div><label class="rotulo" for="f-obr">Página de obrigado (opcional)</label><input id="f-obr" class="campo" data-campo="obrigado" value="${esc(r.obrigado)}" placeholder="https://…" inputmode="url"><p class="nota">Se o formulário leva a uma página de obrigado, ela também confirma o cadastro.</p></div>` : ''}
      <div><label class="rotulo" for="f-meta">Filtro da campanha no Meta (opcional)</label><input id="f-meta" class="campo" data-campo="metaFiltro" value="${esc(r.metaFiltro || '')}" placeholder="Ex.: 2027.02.01 WPE"><p class="nota">Trecho do nome das campanhas deste teste. Liga o connect rate. Dá para preencher depois em Ajustes, vendo a lista de campanhas.</p></div>
    </div>${ent ? `<p class="nota">Link de entrada sugerido para os anúncios: <b>${esc(ent)}</b></p>` : ''}
    <p class="nota">Todo teste começa com divisão igual. Ajuste depois na aba Distribuição.</p>
    <div class="acoes"><button class="btn principal grande" data-acao="criar">Criar teste e ver instalação</button></div></div></section>`;
}

const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);

async function criar() {
  const r = S.rascunho; lerLinks();
  if (!r.nome.trim()) return toast('Dê um nome ao teste.', 'erro');
  if (r.variantes.length < 2) return toast('Cole pelo menos 2 links completos, começando com https://', 'erro');
  if (r.variantes.some(v => !/^https:\/\/\S+$/i.test(v.url))) return toast('Use links com https://', 'erro');
  const hosts = new Set(r.variantes.map(v => new URL(v.url).host));
  if (r.obrigado.trim()) hosts.add(new URL(r.obrigado.trim()).host);
  if (hosts.size > 1) return toast('Todas as páginas precisam estar no mesmo domínio.', 'erro');
  if (new Set(r.variantes.map(v => caminhoDe(v.url))).size < r.variantes.length) return toast('Há links repetidos.', 'erro');
  const id = slug(r.nome) + '-' + Date.now().toString(36).slice(-4);
  const n = r.variantes.length, base = Math.floor(100 / n), pesos = {}, paginas = {};
  r.variantes.forEach((v, i) => { pesos[v.id] = base + (i < 100 - base * n ? 1 : 0); paginas[v.id] = v.url; });
  const agora = Date.now();
  const exp = {id, nome: r.nome.trim(), metrica: r.metrica, janelaDias: Number(r.janelaDias) || JANELA_PADRAO, obrigado: r.metrica === 'cadastro' ? r.obrigado.trim() : '', criadoEm: agora, criadoPor: emailAdm(),
    ...((r.metaFiltro || '').trim() ? {metaFiltro: r.metaFiltro.trim()} : {}),
    ...(sugestaoEntrada({variantes: r.variantes}) ? {entrada: sugestaoEntrada({variantes: r.variantes})} : {}),
    variantes: r.variantes.map(v => ({id: v.id, nome: v.nome.trim() || 'Página ' + v.id, url: v.url, ...(v.sck ? {sck: v.sck.trim()} : {})}))};
  const m = {[`experimentos/${id}`]: exp, [`config/${id}`]: {status: 'ativo', pesos, paginas, cfgv: 1, atualizadoEm: agora},
    [`rotas/${id}`]: rotaDe(exp),
    [`historico/${id}/${idHist()}`]: {quando: agora, por: emailAdm(), tipo: 'criacao', cfgv: 1, para: {pesos}}};
  try {
    await gravar(m); S.atual = id; S.aba = 'instalacao'; S.rascunho = null; location.hash = id;
    if (DEMO) S.demoDados[id] = {visitas: {}, diretas: {}, cadastros: {}, erros: {}, historico: S.historico, vendas: undefined, meta: null, saude: {}};
    ligarExperimento(id); toast('Teste criado. Siga a instalação.'); render();
  } catch (err) { toast('Não salvou: ' + err.message, 'erro'); }
}

/* ---------- Administradores ---------- */
function telaAcesso() {
  return `<section class="bloco"><h2>Quem acessa o painel</h2>
    <ul class="hist">${Object.keys(S.admins).map(k => `<li>${esc(k.replace(/,/g, '.'))}</li>`).join('')}</ul>
    <div class="grade2"><div><label class="rotulo" for="novo-adm">Novo administrador (@4blue.com.br)</label><input id="novo-adm" class="campo" type="email"></div></div>
    <div class="acoes"><button class="btn" data-acao="addAdm">Adicionar</button></div></section>`;
}

/* ---------- Eventos ---------- */
document.addEventListener('click', async ev => {
  const el = ev.target.closest('button'); if (!el) return;
  const d = el.dataset;
  if (d.usarmeta != null) { const inp = $('#aj-meta'); if (inp) { inp.value = d.usarmeta; inp.focus(); atualizaListaMeta(); } return; }
  if (d.exp) { S.atual = d.exp; S.aba = d.ir || 'resultados'; location.hash = d.exp; ligarExperimento(d.exp); window.scrollTo(0, 0); return render(); }
  if (d.aba) { S.aba = d.aba; S.rascunhoPesos = null; if (d.aba === 'geral') { location.hash = ''; carregarResumo(); } window.scrollTo(0, 0); return render(); }
  if (d.copiar) {
    const t = document.getElementById(d.copiar).textContent;
    try { await navigator.clipboard.writeText(t); el.textContent = 'Copiado'; } catch { el.textContent = 'Selecione e use Ctrl+C'; }
    const r0 = d.rotulo || (d.copiar === 'fe-link' ? 'Copiar link' : 'Copiar'); return setTimeout(() => el.textContent = r0, 2000);
  }
  const e = atual();
  switch (d.acao) {
    case 'entrar': try { await fb.A.signInWithPopup(fb.auth, new fb.A.GoogleAuthProvider()); } catch (err) { toast('Não entrou: ' + err.message, 'erro'); } return;
    case 'sair': return fb.A.signOut(fb.auth);
    case 'novo': S.aba = 'novo'; S.rascunho = S.rascunho || novoRascunho(); return render();
    case 'verArquivados': S.verArquivados = !S.verArquivados; return render();
    case 'criar': return criar();
    case 'salvarPesos': return salvarPesos();
    case 'addPagina': return addPagina();
    case 'igualar': { const n = e.variantes.length, b = Math.floor(100 / n); e.variantes.forEach((v, i) => S.rascunhoPesos.pesos[v.id] = b + (i < 100 - b * n ? 1 : 0)); return render(); }
    case 'pausar': return mudarStatus('pausado', 'pausa');
    case 'retomar': return mudarStatus('ativo', 'retomada');
    case 'encerrar': {
      const v = $('#venc').value;
      if (!confirm(`Encerrar e levar todos os visitantes para a página ${v}?`)) return;
      return mudarStatus('encerrado', 'encerramento', {vencedora: v}, `Página final: ${v}`);
    }
    case 'arquivar': if (!confirm('Arquivar este teste? O rastreio deixa de agir nas páginas dele.')) return; return arquivar(true);
    case 'desarquivar': return arquivar(false);
    case 'limparTeste': return limparTeste();
    case 'salvarAjustes': return salvarAjustes();
    case 'psi': return medirPsi();
    case 'addAdm': {
      const v = $('#novo-adm').value.trim().toLowerCase();
      if (!v.endsWith('@4blue.com.br')) return toast('Use um e-mail @4blue.com.br.', 'erro');
      try { await gravar({[`admins/${chave(v)}`]: true}); toast('Administrador incluído.'); } catch (err) { toast(err.message, 'erro'); }
    }
  }
});

document.addEventListener('input', ev => {
  const el = ev.target, d = el.dataset;
  if (el.id === 'aj-meta') { clearTimeout(S.tMeta); S.tMeta = setTimeout(atualizaListaMeta, 200); return; }
  if (d.peso) { S.rascunhoPesos.pesos[d.peso] = el.value === '' ? '' : Number(el.value); el.nextElementSibling.textContent = el.value + '%'; return atualizaSoma(); }
  if (d.campo && S.rascunho) {
    if (d.var != null) S.rascunho.variantes[Number(d.var)][d.campo] = el.value;
    else if (d.campo !== 'metrica') S.rascunho[d.campo] = el.value;
  }
});

document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.dataset.filtro) { S.filtros[el.dataset.filtro] = el.value; return render(); }
  if (el.dataset.campo === 'metrica' && S.rascunho) { S.rascunho.metrica = el.value; return render(); }
  if (el.dataset.campo === 'links' && S.rascunho) { S.rascunho.links = el.value; lerLinks(); if (!S.rascunho.nome) S.rascunho.nome = ''; return render(); }
});

/* ---------- Início ---------- */
if (DEMO) {
  const d = (await import('./demo.js')).dados();
  Object.assign(S, {exps: d.exps, cfgs: d.cfgs, rotas: d.rotas, demoDados: d.porTeste, admins: d.admins, demoMetaCampanhas: d.metaCampanhas, usuario: {email: 'demo@4blue.com.br'}, admin: true, dadosEm: Date.now()});
  const h = location.hash.slice(1);
  if (h && S.exps[h]) { S.atual = h; S.aba = 'resultados'; ligarExperimento(h); }
  await carregarResumo();
  render();
} else {
  iniciarFirebase().catch(e => { $('#raiz').innerHTML = `<div class="centro"><p class="aviso">Não foi possível carregar o Firebase: ${esc(e.message)}</p></div>`; });
  /* Aba aberta em segundo plano às vezes não termina o primeiro carregamento. */
  setTimeout(() => {
    if ($('#raiz .carregando')) $('#raiz').innerHTML = `<div class="centro"><div class="cartao-login"><p>O painel demorou para carregar.</p><button class="btn principal" onclick="location.reload()">Recarregar</button></div></div>`;
  }, 12000);
}

/* Só para testes locais. */
if (location.hostname === 'localhost') window.__arena = {gravar, S, render};
