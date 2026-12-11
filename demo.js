/* Dados 100% fictícios, só para ver o painel com ?demo=1. Dois testes rodando juntos: um de cadastro e um de checkout. */
export function dados() {
  const agora = Date.now(), dia = 864e5;
  let sem = 7;
  const rnd = () => (sem = (sem * 16807) % 2147483647) / 2147483647;

  /* Teste 1: captação com formulário */
  const id1 = 'demo-captacao';
  const var1 = [{id: 'A', nome: 'LPD', url: 'https://exemplo.com.br/captacao-lpd/'}, {id: 'B', nome: 'LPE', url: 'https://exemplo.com.br/captacao-lpe/'}];
  const t1 = {visitas: {}, cadastros: {}, erros: {}, diretas: {}, vendas: undefined, meta: null, saude: {}};
  for (let i = 0; i < 900; i++) {
    const cfgv = i < 400 ? 1 : 2, v = rnd() < (cfgv === 1 ? .5 : .7) ? 'A' : 'B';
    const t = agora - (cfgv === 1 ? 6 : 2) * dia * rnd() - 3600e3 * rnd(), taxa = v === 'A' ? .11 : .16;
    const r = {v, t, cfgv, tv: 2, src: rnd() < .8 ? 'facebook' : 'instagram', cmp: rnd() < .5 ? 'CP01' : 'CP02', disp: rnd() < .85 ? 'celular' : 'computador'};
    if (rnd() < .04) r.res = 'r';
    if (rnd() < .95) {
      r.ver = t + 800; r.seg = 20 + rnd() * 200; r.rol = 30 + rnd() * 70; r.lcp = Math.round(1500 + rnd() * (v === 'A' ? 2500 : 4200)); r.ttfb = Math.round(200 + rnd() * 500);
      if (rnd() < .8) r.cl = 1;
      if (rnd() < .4) { r.clk = t + 9000; r.ini = t + 11000; }
      if (r.ini && rnd() < .6) r.env = t + 30000;
      if (r.env && rnd() < taxa * 5) { r.ok = t + 31000; t1.cadastros['c' + i] = {v, t: r.ok, vid: 'v' + i, d: false}; if (rnd() < .92) r.obr = t + 33000; }
      else if (r.env) t1.erros['e' + i] = {v, t: t + 31000, tipo: rnd() < .93 ? 'validacao' : 'integracao', d: false, campos: rnd() < .7 ? 'Seu Whatsapp com DDD aqui' : 'Seu melhor E-mail aqui'};
    }
    t1.visitas['v' + i] = r;
  }
  for (let i = 0; i < 120; i++) { const v = rnd() < .5 ? 'A' : 'B', t = agora - rnd() * 5 * dia, r = {v, t, ver: t + 500, src: 'facebook_ads', cmp: rnd() < .5 ? 'CAMP_DIRETA_1' : 'CAMP_DIRETA_2', disp: 'celular'}; if (rnd() < .1) { r.ini = t + 5000; r.ok = t + 40000; } t1.diretas['d' + i] = r; }
  t1.historico = {
    h1: {quando: agora - 7 * dia, por: 'demo@4blue.com.br', tipo: 'criacao', cfgv: 1, para: {pesos: {A: 50, B: 50}}},
    h2: {quando: agora - 2 * dia, por: 'demo@4blue.com.br', tipo: 'distribuicao', cfgv: 2, de: {pesos: {A: 50, B: 50}}, para: {pesos: {A: 70, B: 30}}},
  };

  /* Teste 2: ingresso pago, com checkout na Hotmart */
  const id2 = 'demo-workshop';
  const var2 = ['a', 'b', 'c', 'd'].map(l => ({id: l.toUpperCase(), nome: 'LP ' + l.toUpperCase(), url: `https://exemplo.com.br/workshop-fbads-${l}/`, sck: `demo_fbads_lp${l}`}));
  const t2 = {visitas: {}, cadastros: {}, erros: {}, diretas: {}, vendas: {}, meta: {}, saude: {psi: {A: {t: agora - 3600e3, nota: 78, lcp: 2900, cls: .02, tbt: 180, fcp: 1300}, B: {t: agora - 3600e3, nota: 64, lcp: 3600, cls: .05, tbt: 320, fcp: 1500}, C: {t: agora - 3600e3, nota: 41, lcp: 5200, cls: .11, tbt: 640, fcp: 2100}, D: {t: agora - 3600e3, nota: 82, lcp: 2500, cls: .01, tbt: 120, fcp: 1100}}}};
  const ck = {A: .16, B: .19, C: .12, D: .17}, pg = {A: .22, B: .25, C: .2, D: .21};
  for (let i = 0; i < 1600; i++) {
    const v = 'ABCD'[Math.floor(rnd() * 4)], t = agora - rnd() * 3 * dia;
    const r = {v, t, cfgv: 1, tv: 2, src: rnd() < .97 ? 'facebook' : undefined, cmp: 'WPE_2027_FBADS', disp: rnd() < .9 ? 'celular' : 'computador'};
    if (!r.src) delete r.src;
    if (rnd() < (v === 'C' ? .8 : .93)) {
      r.ver = t + 900; r.seg = 15 + rnd() * 240; r.rol = 25 + rnd() * 75; r.lcp = Math.round(1600 + rnd() * (v === 'C' ? 6000 : 2600)); r.ttfb = Math.round(250 + rnd() * 400);
      if (rnd() < .3) r.clk = t + 8000;
      if (rnd() < ck[v]) { r.ck = t + 20000; r.clk = r.clk || r.ck; if (rnd() < pg[v]) { r.pg = t + 600000; t2.vendas['tx' + i] = {v, vid: 'w' + i, d: false, t: r.pg, st: 'aprovada', valor: 47, sck: `demo_fbads_lp${v.toLowerCase()}`}; } }
    }
    t2.visitas['w' + i] = r;
  }
  for (let i = 0; i < 9; i++) { const v = 'ABCD'[i % 4]; t2.vendas['sem' + i] = {v, t: agora - rnd() * 2 * dia, st: i === 3 ? 'reembolsada' : 'aprovada', valor: 47, sck: `demo_fbads_lp${v.toLowerCase()}`}; }
  for (let d = 0; d < 3; d++) { const k = new Date(agora - d * dia).toLocaleDateString('en-CA', {timeZone: 'America/Sao_Paulo'}); t2.meta[k] = {cliques: 690, lpv: 540, gasto: 820, impr: 41000}; }
  t2.historico = {h1: {quando: agora - 3 * dia, por: 'demo@4blue.com.br', tipo: 'criacao', cfgv: 1, para: {pesos: {A: 25, B: 25, C: 25, D: 25}}}};

  const exps = {
    [id1]: {id: id1, nome: 'Demonstração: captação', metrica: 'cadastro', janelaDias: 7, obrigado: 'https://exemplo.com.br/obrigado/', criadoEm: agora - 7 * dia, variantes: var1},
    [id2]: {id: id2, nome: 'Demonstração: workshop pago', metrica: 'checkout', janelaDias: 7, obrigado: '', criadoEm: agora - 3 * dia, variantes: var2, clarity: 'demo123'},
  };
  const metaCampanhas = {em: agora - 3 * 36e5, c: {
    c1: {n: "[2027.02.01] WPE FBADS | Conversão | LP A", k: 1840, g: 912.4},
    c2: {n: "[2027.02.01] WPE FBADS | Conversão | LP B", k: 1622, g: 870.1},
    c3: {n: "[2027.02.01] WPE FBADS | Remarketing", k: 410, g: 230},
    c4: {n: "[PERPETUO] MDL | Prova do Empresário", k: 2250, g: 1100},
    c5: {n: "[PERPETUO] Pró-labore | Salário de Dono", k: 980, g: 455.5},
  }};
  return {
    metaCampanhas,
    exps,
    cfgs: {
      [id1]: {status: 'ativo', pesos: {A: 70, B: 30}, paginas: {A: var1[0].url, B: var1[1].url}, cfgv: 2, atualizadoEm: agora - 2 * dia},
      [id2]: {status: 'ativo', pesos: {A: 25, B: 25, C: 25, D: 25}, paginas: Object.fromEntries(var2.map(v => [v.id, v.url])), cfgv: 1, atualizadoEm: agora - 3 * dia},
    },
    rotas: {[id1]: {}, [id2]: {}},
    porTeste: {[id1]: t1, [id2]: t2},
    admins: {'demo@4blue,com,br': true},
  };
}
