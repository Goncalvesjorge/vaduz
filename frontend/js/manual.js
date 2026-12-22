import { html } from './ui.js';

const TOPICS = [
  ['Gestor: cadastrar veículos', ['Abra Veículos e toque em "Cadastrar Veículo".', 'Preencha placa, marca e modelo.', 'Para auditar, informe também o IMEI do rastreador e a capacidade do tanque. O e-mail libera o veículo para o motorista. Dá para completar depois em "Editar".']],
  ['Gestor: área permitida (cerca eletrônica)', ['Cada veículo pode ter um círculo permitido (padrão de 80 km). Ainda não há mapa nem tela para configurar: o administrador define a área pela API.', 'A situação aparece no cartão do veículo. O alerta é criado no momento da saída.']],
  ['Gestor: auditar combustível', ['Em Auditoria, compare litros informados e detectados.', 'A tolerância é de 10% ou 3 litros, o que for maior. Em caso de divergência, confira o comprovante e converse com o motorista.']],
  ['Gestor: exportar para o Excel', ['Em Histórico, aplique os filtros.', '"Copiar tabela" permite colar direto na planilha; "Baixar Excel (.csv)" gera o arquivo.']],
  ['Motorista: registrar abastecimento', ['Toque em Abastecer, escolha o veículo e informe litros, valor e quilometragem.', 'Envie logo após abastecer. O registro não pode ser alterado.']],
  ['Instalar no celular', ['Android (Chrome): menu ⋮ e "Adicionar à tela inicial" ou "Instalar app".', 'iPhone (Safari): botão Compartilhar e "Adicionar à Tela de Início".']],
  ['O que significa cada situação', ['Dentro da área (INSIDE): veículo na área permitida.', 'Fora da área (OUT_OF_BOUNDS): saiu da área.', 'Sem comunicação (SIGNAL_LOST): mais de 45 minutos sem sinal.', 'Conferido (MATCHED): litros compatíveis com o rastreador.', 'Divergente (DIVERGENT): diferença acima da tolerância.', 'Aguardando sinal (PENDING): ainda faltam leituras para conferir.']],
];

const screen = async () => ({
  view: html`<h1>Manual de Uso</h1>${TOPICS.map(([title, items]) => html`<details class="card">
    <summary>${title}</summary><ul>${items.map((i) => html`<li>${i}</li>`)}</ul></details>`)}`,
});
const icon = html`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/></svg>`;

export const manual = ['Manual de Uso', screen, icon];
