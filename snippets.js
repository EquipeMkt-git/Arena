/* Arena: gera os códigos colados no WordPress. Nenhum segredo aqui: só a URL pública do banco.
   Regra do WordPress: ele troca && por &#038;&#038; no conteúdo da página, então os códigos gerados não usam &. */
(function (raiz) {
  'use strict';

  const VERSAO = 2;

  const JS_COMUM = db => `var DB = ${JSON.stringify(db)}, TV = ${VERSAO};
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function aleatorio(n) { var s = "", a = new Uint8Array(n), i; (window.crypto || window.msCrypto).getRandomValues(a); for (i = 0; i < n; i++) s += (a[i] % 36).toString(36); return s; }
  function enviar(caminho, dados, metodo) {
    var u = DB + "/" + caminho + ".json?x-http-method-override=" + metodo, b = JSON.stringify(dados);
    try { if (navigator.sendBeacon) { if (navigator.sendBeacon(u, new Blob([b], {type: "text/plain;charset=UTF-8"}))) return; } } catch (e) {}
    try { fetch(u, {method: "POST", body: b, keepalive: true, headers: {"Content-Type": "text/plain;charset=UTF-8"}}); } catch (e) {}
  }
  /* Etapa do funil: depende do registro já existir no banco, então confere a resposta e tenta de novo. */
  function enviarEtapa(caminho, tentativa) {
    var u = DB + "/" + caminho + ".json?x-http-method-override=PUT", n = tentativa || 0;
    try {
      fetch(u, {method: "POST", body: '{".sv":"timestamp"}', keepalive: true, headers: {"Content-Type": "text/plain;charset=UTF-8"}})
        .then(function (r) { if (!r.ok) { if (n < 3) setTimeout(function () { enviarEtapa(caminho, n + 1); }, 1500 * (n + 1)); } })
        .catch(function () { if (n < 3) setTimeout(function () { enviarEtapa(caminho, n + 1); }, 1500 * (n + 1)); });
    } catch (e) {}
  }
  function dispositivo() { var u = navigator.userAgent;
    if (/iPad|Tablet/i.test(u)) return "tablet"; if (/Mobi|iPhone/i.test(u)) return "celular"; if (/Android/i.test(u)) return "tablet"; return "computador"; }`;

  function caminhoDe(url) {
    const p = new URL(url).pathname;
    return p.endsWith('/') ? p : p + '/';
  }

  /* Rota de um teste: o que o rastreio universal precisa saber para agir numa página. Fica pública em rotas/<id>. */
  /* Chave do Firebase não aceita "/", então fica letra → caminho, e o rastreio inverte. */
  function rotaDe(exp) {
    const p = {};
    exp.variantes.forEach(v => { p[v.id] = caminhoDe(v.url); });
    const r = {p, m: exp.metrica || 'cadastro'};
    if (exp.obrigado) r.o = caminhoDe(exp.obrigado);
    if (exp.checkout) r.ck = exp.checkout;
    return r;
  }

  /* ---------- Página de entrada: o link único dos anúncios ----------
     Sorteia, grava a atribuição e redireciona sem acrescentar parâmetro nenhum.
     Parâmetro novo fura o cache do LiteSpeed (medido: 0,3 s para 1,3 s). UTM e fbclid não furam.
     Versão publicada: o script vira assíncrono (data: URI) para não esperar o CSS do tema,
     e um preload busca a configuração em paralelo desde o início da página. */
  function codigoEntrada(exp, db) {
    const html = codigoEntradaInline(exp, db);
    const ini = html.indexOf('<script'), abre = html.indexOf('>', ini) + 1, fim = html.lastIndexOf('</script>');
    const js = html.slice(abre, fim);
    const b64 = typeof Buffer !== 'undefined' ? Buffer.from(js, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(js)));
    const cfg = `${db}/config/${exp.id}.json`;
    return html.slice(0, ini).replace('crossorigin>\n', `crossorigin>\n<link rel="preload" href="${cfg}" as="fetch" crossorigin="anonymous">\n`) +
      `<script async data-no-optimize="1" data-no-defer="1" data-cfasync="false" src="data:text/javascript;base64,${b64}"></script>`;
  }

  function codigoEntradaInline(exp, db) {
    const pag = {}, pesos = {};
    exp.variantes.forEach(v => { pag[v.id] = v.url; pesos[v.id] = Number(v.peso) || 0; });
    const reserva = JSON.stringify({status: 'ativo', pesos, paginas: pag, cfgv: Number(exp.cfgv) || 0}).replace(/</g, '\\u003c');
    const rota = JSON.stringify(rotaDe(exp)).replace(/</g, '\\u003c');
    const primeira = exp.variantes[0].url;
    return `<!-- Arena v${VERSAO} · página de entrada · ${exp.id}. Não precisa recolar ao mudar percentuais no painel. -->
<link rel="preconnect" href="${db}" crossorigin>
<style>html,body{background:#030047!important}</style>
<noscript><meta http-equiv="refresh" content="0;url=${primeira}"></noscript>
<script data-no-optimize="1" data-no-defer="1" data-cfasync="false">
(function () {
  ${JS_COMUM(db)}
  var EXP = ${JSON.stringify(exp.id)}, RESERVA = ${reserva}, ROTA = ${rota}, ESPERA = 1200, feito = false, origem = "";
  var q = new URLSearchParams(location.search);
  if (q.get("arena") === "teste") ls("arena_teste", "1");
  if (q.get("arena") === "normal") { try { localStorage.removeItem("arena_teste"); } catch (e) {} }
  var robo = /bot|crawl|spider|facebookexternalhit|meta-external|adsbot|lighthouse|preview/i.test(navigator.userAgent);
  /* Deixa a rota pronta para o rastreio universal da página de destino, sem esperar o banco. */
  try { var rc = JSON.parse(ls("arena_rotas") || "null") || {t: 0, r: {}}; rc.r[EXP] = ROTA; ls("arena_rotas", JSON.stringify(rc)); } catch (e) {}

  function ir(url) {
    var d; try { d = new URL(url); } catch (e) { return; }
    q.forEach(function (valor, chave) { if (chave !== "arena") { if (!d.searchParams.has(chave)) d.searchParams.set(chave, valor); } });
    location.replace(d.toString());
  }
  function sortear(c) {
    var ids = Object.keys(c.paginas), ativos = ids.filter(function (l) { return (c.pesos[l] || 0) > 0; }), total = 0, i;
    if (!ativos.length) { ativos = ids; ativos.forEach(function (l) { c.pesos[l] = 1; }); }
    ativos.forEach(function (l) { total += c.pesos[l]; });
    var a = new Uint32Array(1); window.crypto.getRandomValues(a);
    var r = a[0] / 4294967296 * total;
    for (i = 0; i < ativos.length; i++) { r -= c.pesos[ativos[i]]; if (r < 0) return ativos[i]; }
    return ativos[ativos.length - 1];
  }
  function decidir(c) {
    var guardada = null;
    try { guardada = JSON.parse(ls("arena_" + EXP)); } catch (e) {}
    if (c.status === "encerrado") { if (c.vencedora ? c.paginas[c.vencedora] : false) return ir(c.paginas[c.vencedora]); }
    if (guardada ? c.paginas[guardada.v] : false) return ir(c.paginas[guardada.v]);
    if (c.status === "pausado") return ir(c.paginas[Object.keys(c.paginas).sort()[0]]);
    var v = sortear(c);
    if (robo) return ir(c.paginas[v]);
    var id = aleatorio(16), registro = {v: v, t: {".sv": "timestamp"}, cfgv: c.cfgv || 0, disp: dispositivo(), tv: TV};
    if (origem) registro.res = origem;
    ["src:utm_source", "med:utm_medium", "cmp:utm_campaign", "ad:utm_content", "con:utm_term"].forEach(function (p) {
      var par = p.split(":"), val = q.get(par[1]); if (val) registro[par[0]] = val.slice(0, 120); });
    if (ls("arena_teste")) registro.x = true;
    ls("arena_" + EXP, JSON.stringify({id: id, v: v}));
    enviar("visitas/" + EXP + "/" + id, registro, "PUT");
    ir(c.paginas[v]);
  }
  function seguir(c) {
    if (feito) return; feito = true;
    function valida(x) { return x ? (x.paginas ? !!x.pesos : false) : false; }
    if (valida(c)) ls("arena_cfg_" + EXP, JSON.stringify(c));
    else { try { c = JSON.parse(ls("arena_cfg_" + EXP)); origem = "c"; } catch (e) { c = null; } }
    if (!valida(c)) { c = RESERVA; origem = "r"; }
    decidir(c);
  }
  var ctrl = window.AbortController ? new AbortController() : null;
  setTimeout(function () { if (ctrl) ctrl.abort(); seguir(null); }, ESPERA);
  fetch(DB + "/config/" + EXP + ".json", {signal: ctrl ? ctrl.signal : undefined})
    .then(function (r) { return r.ok ? r.json() : null; }).then(seguir).catch(function () { seguir(null); });
})();
<\/script>`;
  }

  /* ---------- Rastreio universal: um código só, colado uma vez no WPCode (rodapé do site inteiro) ----------
     Lê a lista de testes ativos em rotas.json (guardada 10 min no navegador) e só age nas páginas de algum teste.
     Funciona para formulário do Elementor (cadastro) e para botão de checkout (Hotmart ou outro). */
  function codigoRastreio(db) {
    return `<!-- Arena v${VERSAO} · rastreio universal. Cole uma vez no WPCode, no rodapé do site inteiro. Novos testes não precisam de código novo nas páginas. -->
<script data-no-optimize="1" data-no-defer="1" data-cfasync="false">
(function () {
  if (window.__arena) return; window.__arena = 1;
  /* Robôs e medições (PageSpeed, pré-visualização do Meta) não contam. */
  if (/bot|crawl|spider|facebookexternalhit|meta-external|adsbot|lighthouse|pagespeed|preview|headless/i.test(navigator.userAgent)) return;
  ${JS_COMUM(db)}
  var p = location.pathname; if (p.charAt(p.length - 1) !== "/") p += "/";
  var ligados = {}, cache = null;
  try { cache = JSON.parse(ls("arena_rotas") || "null"); } catch (e) {}
  function rodar(R) {
    Object.keys(R || {}).forEach(function (exp) {
      var r = R[exp]; if (!r) return; if (!r.p) return; if (ligados[exp]) return;
      var pagina = null; Object.keys(r.p).forEach(function (l) { if (r.p[l] === p) pagina = l; });
      if (!pagina) { if (r.o !== p) return; }
      ligados[exp] = 1;
      try { iniciar(exp, r, pagina); } catch (e) {}
    });
  }
  if (cache) rodar(cache.r);
  if (!cache ? true : (Date.now() - (cache.t || 0) > 600000)) {
    fetch(DB + "/rotas.json").then(function (x) { return x.ok ? x.json() : null; }).then(function (R) {
      if (!R) return; ls("arena_rotas", JSON.stringify({t: Date.now(), r: R})); rodar(R);
    }).catch(function () {});
  }

  function iniciar(EXP, rota, pagina) {
    var ctx = null, direta = false, base, vid, v, teste = !!ls("arena_teste");
    try { ctx = JSON.parse(ls("arena_" + EXP)); } catch (e) {}
    if (ctx ? (!pagina || ctx.v === pagina) : false) { vid = ctx.id; v = ctx.v; base = "visitas/" + EXP + "/" + vid; }
    else if (pagina) {
      /* Veio direto, sem passar pelo sorteio, ou abriu outra variante: fica fora da comparação. */
      direta = true; v = pagina;
      var did = ls("arena_dir_" + EXP); if (!did) { did = aleatorio(16); ls("arena_dir_" + EXP, did); }
      vid = did + "_" + pagina; base = "diretas/" + EXP + "/" + vid;
      if (!ls("arena_m_" + vid)) {
        ls("arena_m_" + vid, "1");
        var q = new URLSearchParams(location.search), r = {v: v, t: {".sv": "timestamp"}, disp: dispositivo(), tv: TV};
        if (q.get("utm_source")) r.src = q.get("utm_source").slice(0, 120);
        if (q.get("utm_campaign")) r.cmp = q.get("utm_campaign").slice(0, 120);
        if (teste) r.x = true;
        r.ver = {".sv": "timestamp"}; ls("arena_ver_" + vid, "1");
        enviar(base, r, "PUT");
      }
    } else return;

    function marca(campo) {
      var k = "arena_" + campo + "_" + vid; if (ls(k)) return; ls(k, "1");
      enviarEtapa(base + "/" + campo);
    }
    if (pagina) marca("ver"); else return marca("obr");

    /* Integração com o Clarity: marca a sessão com teste e página, para filtrar as gravações e mapas de calor. */
    var tentouClarity = 0;
    (function clarity() {
      if (typeof window.clarity === "function") {
        try { window.clarity("set", "arena_teste", EXP); window.clarity("set", "arena_pagina", v); } catch (e) {}
        var kc = "arena_cl_" + vid; if (!ls(kc)) { ls(kc, "1"); enviar(base + "/cl", 1, "PUT"); }
        return;
      }
      if (++tentouClarity < 20) setTimeout(clarity, 1500);
    })();

    var ultimo = 0;
    function sucesso() {
      var agora = Date.now(); if (agora - ultimo < 3000) return; ultimo = agora;
      marca("ok");
      var r = {v: v, t: {".sv": "timestamp"}, vid: vid, d: direta}; if (teste) r.x = true;
      enviar("cadastros/" + EXP + "/" + aleatorio(24), r, "PUT");
    }
    /* Nome do campo que deu erro: o rótulo do campo na página, nunca o que a pessoa digitou. */
    function rotulo(chave) {
      var el = document.querySelector('[name="form_fields[' + chave + ']"]'), g = el ? el.closest(".elementor-field-group") : null;
      var lb = g ? g.querySelector("label") : null, t = lb ? lb.textContent.replace(/\\s+/g, " ").trim() : "";
      return (t || chave).slice(0, 40);
    }
    function falha(tipo, chaves) {
      var r = {v: v, t: {".sv": "timestamp"}, tipo: tipo, d: direta}; if (teste) r.x = true;
      if (chaves) { if (chaves.length) r.campos = chaves.map(rotulo).join(" | ").slice(0, 120); }
      enviar("erros/" + EXP + "/" + aleatorio(24), r, "PUT");
    }
    function ehForm(el) { return (el ? !!el.closest : false) ? el.closest("form.elementor-form") : null; }

    /* Checkout: botão marcado com data-checkout-btn ou link para o domínio de pagamento. */
    var reCk = new RegExp(rota.ck || "pay\\\\.hotmart\\\\.com|checkout", "i");
    function ehCheckout(a) {
      if (a.hasAttribute("data-checkout-btn")) return true;
      var h = a.getAttribute("href") || ""; return h.charAt(0) === "#" ? false : reCk.test(h);
    }
    function irCheckout(a) {
      var h = a.href || "", cru = a.getAttribute("href") || "", mesma = false;
      try { mesma = new URL(h).host === location.host; } catch (e) { mesma = true; }
      if (cru.charAt(0) === "#" ? true : mesma) {
        /* O botão ainda aponta para a própria página: o código da página não montou o link. */
        var kf = "arena_ckf_" + vid; if (!ls(kf)) { ls(kf, "1"); falha("checkout"); }
        return;
      }
      marca("ck");
      var cid = ls("arena_cid_" + vid); if (!cid) { cid = aleatorio(14); ls("arena_cid_" + vid, cid); }
      var kk = "arena_ckv_" + cid;
      if (!ls(kk)) { ls(kk, "1"); var c = {e: EXP, v: v, b: direta ? "diretas" : "visitas", vid: vid, t: {".sv": "timestamp"}}; if (teste) c.x = true; enviar("ckv/" + cid, c, "PUT"); }
      try { var u = new URL(h); if (!u.searchParams.has("xcod")) { u.searchParams.set("xcod", "ar" + cid); a.href = u.toString(); } } catch (e) {}
    }

    document.addEventListener("click", function (ev) {
      var a = (ev.target ? !!ev.target.closest : false) ? ev.target.closest("a,button") : null;
      if (!a) return; if (ehForm(a)) return;
      if (a.tagName === "A" ? ehCheckout(a) : false) { marca("clk"); return irCheckout(a); }
      var h = a.getAttribute("href") || ""; if (h.charAt(0) === "#" || /elementor-button|wpa-btn/.test(a.className)) marca("clk");
    }, true);
    document.addEventListener("focusin", function (ev) { if (ehForm(ev.target)) marca("ini"); }, true);
    document.addEventListener("submit", function (ev) { if (ehForm(ev.target)) { marca("ini"); marca("env"); } }, true);

    /* Cadastro só conta com a resposta de sucesso do servidor do Elementor. */
    var esperou = 0;
    (function ligar() {
      var $ = window.jQuery; if (!$) { if (++esperou < 60) setTimeout(ligar, 300); return; }
      $(document).ajaxComplete(function (e, xhr, o) {
        var d = o ? o.data : null; if (!d || !d.get || d.get("action") !== "elementor_pro_forms_send_form") return;
        var j = xhr.responseJSON || {}, dj = j.data || {};
        if (j.success === true) return sucesso();
        if (dj.errors ? Object.keys(dj.errors).length : 0) return falha("validacao", Object.keys(dj.errors));
        falha("integracao");
      });
      $(document).on("submit_success", "form.elementor-form", sucesso);
    })();

    /* Velocidade real de quem visitou: LCP e tempo de resposta do servidor. */
    var lcp = 0, ttfb = 0;
    try { var nav = performance.getEntriesByType("navigation")[0]; if (nav) ttfb = Math.round(nav.responseStart); } catch (e) {}
    try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (x) { lcp = Math.round(x.startTime); }); }).observe({type: "largest-contentful-paint", buffered: true}); } catch (e) {}

    /* Tempo ativo e rolagem. */
    var rol = 0, ativo = 0, desde = document.visibilityState === "visible" ? Date.now() : 0, enviado = "", velOk = false;
    function medir() { var h = document.documentElement; rol = Math.max(rol, Math.min(100, Math.round((window.scrollY + window.innerHeight) / Math.max(h.scrollHeight, 1) * 100))); }
    window.addEventListener("scroll", medir, {passive: true});
    function fechar() {
      if (desde) { ativo += Date.now() - desde; desde = 0; }
      if (!velOk) { velOk = true; if (lcp > 0) enviar(base + "/lcp", Math.min(lcp, 60000), "PUT"); if (ttfb > 0) enviar(base + "/ttfb", Math.min(ttfb, 60000), "PUT"); }
      var s = Math.min(86400, Math.round(ativo / 1000)), c = s + "|" + rol; if (c === enviado) return; enviado = c;
      enviar(base + "/seg", s, "PUT"); enviar(base + "/rol", rol, "PUT");
    }
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") fechar(); else desde = Date.now(); });
    window.addEventListener("pagehide", fechar);
  }
})();
<\/script>`;
  }

  const api = {codigoEntrada, codigoEntradaInline, codigoRastreio, rotaDe, caminhoDe, VERSAO};
  if (typeof module !== 'undefined') module.exports = api; else raiz.ArenaSnippets = api;
})(typeof window !== 'undefined' ? window : globalThis);
