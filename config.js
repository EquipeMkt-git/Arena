/* Identificação pública do projeto Firebase. Não é segredo: quem protege os dados são as regras do banco. */
export const FIREBASE = {
  apiKey: 'AIzaSyCUyO_K_cZ-YDTzjaw6fA6nlzd5dUM4tmI',
  authDomain: 'arena-4blue.firebaseapp.com',
  databaseURL: 'https://arena-4blue-default-rtdb.firebaseio.com',
  projectId: 'arena-4blue',
  appId: '1:669365653804:web:f91dd170755cca158e9c89',
};
export const FUSO = 'America/Sao_Paulo';
export const MIN_VIS = 100, MIN_CONV = 10, CONF = 0.95;
export const JANELA_PADRAO = 7;
/* Versão do código de rastreio. O painel avisa quando uma página manda sinais de uma versão antiga. */
export const VERSAO_RASTREIO = 2;

/* O que conta como conversão em cada tipo de teste. Campo = etapa gravada na visita. */
export const METRICAS = {
  cadastro: {campo: 'ok', nome: 'Cadastro confirmado', taxa: 'Taxa de captura', curto: 'cadastros'},
  checkout: {campo: 'ck', nome: 'Clique para o checkout', taxa: 'Taxa de ida ao checkout', curto: 'idas ao checkout'},
  compra: {campo: 'pg', nome: 'Compra aprovada', taxa: 'Taxa de compra', curto: 'compras'},
};

/* Limites dos alertas de saúde do fluxo. */
export const LIMITES = {
  perdaRedirecionamento: 0.15,  // sorteados que não carregaram a página
  desvioDistribuicao: 0.08,     // diferença entre % configurado e observado (com 200+ visitas)
  semUtm: 0.3,                  // visitas sem utm_source
  semSinalHoras: 3,             // teste ativo sem nenhuma visita
  lcpLento: 4000,               // ms, p75 no celular
  diretasAlto: 0.5,             // diretas ÷ sorteadas
  usoReserva: 0.1,              // entradas que não leram o banco a tempo
};
