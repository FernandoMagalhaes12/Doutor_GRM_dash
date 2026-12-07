 # Ajuste de troca de turno/inspeção — plano de implementação

## Objetivo
Separar a duração original do GRM da duração gerencial ajustada de TROCA DE TURNO/INSPECAO, por equipamento e jornada. Não alterar a fonte, os snapshots ou as horas das demais situações.

## Regras já confirmadas
- Diurno de referência: segunda a sexta, 07:00–18:00 (inclui as duas horas extras informadas). Sábado trabalhado: 07:00–16:00.
- Noturno: segunda a quinta, 18:00–04:20 do dia seguinte; sexta, 18:00–03:20 de sábado. A noite pertence à data em que começa, não à data da madrugada.
- Participação noturna: qualquer situação com duração positiva na janela do noturno, exceto manutenção, aguardando manutenção e a própria troca de turno/inspeção. Usar a base completa antes dos filtros de situação, categoria, turno e estado.
- Manutenção e aguardando manutenção não qualificam participação, mas suas horas permanecem integrais. Classificação deve distinguir manutenção de equipamento de situações operacionais como MANUT DE SUMP/CANAL.
- Equipamento com participação comprovada: preservar troca entre saída do diurno e entrada no noturno, além dos intervalos de troca dentro da jornada; desconsiderar troca após o encerramento do noturno até o próximo diurno.
- Equipamento sem participação: desconsiderar troca fora da jornada diurna; retomar às 07:00 do próximo diurno previsto se o registro continuar nesse estado.
- Turno ainda em andamento: classificação provisória, recalculada quando chegar evidência de participação. Não tratar ausência de registro como certeza de ausência de efetivo.
- Dados insuficientes ou cobertura incompleta: identificar como pendente, sem aplicar desconto definitivo com base em ausência não verificável.

## Parâmetros e rastreabilidade
- Jornadas editáveis e versionadas por data de vigência, para acomodar mudanças de horários, horas extras e escala 6x1/5x2 sem reescrever a lógica.
- Decisão aprovada: aplicar a todos os períodos pesquisáveis, inclusive históricos; vigência inicial em 01/01/2025. Sábado trabalhado identificado por equipamento com evidência de operação ou parada operacional na jornada diurna de sábado, usando a base completa antes dos filtros.
- Exibir modo Ajustado e modo Original GRM, identificando claramente qual alimenta os gráficos e tabelas.
- Mostrar tempo original no filtro, tempo desconsiderado e tempo ajustado, além das classificações provisórias/pendentes.
- CSV: conservar ID, início/fim, duração original, valores brutos e timestamps decodificados; acrescentar duração ajustada, desconto e identificação dos parâmetros usados. Não substituir silenciosamente colunas originais.
- Contagem de inícios e média da duração original continuam identificadas como métricas GRM; cortes de jornada não criam novos eventos nem novos IDs.

## Implementação prevista
- Serviços novos em packages/web/src/api/services: parâmetros de jornada e motor de intervalos ajustados, com testes de bordas e participação.
- Integrar ao cálculo de todos os apontamentos em analysis.ts e ao RPC autenticado dashboard.analysis; preservar dashboard.read e a visão original de filas.
- Persistência de versões de parâmetros no banco, sem modificar ou apagar snapshots GRM e sem mudar credenciais/autenticação.
- Interface na visão de apontamentos: parâmetros de jornada, alternância Original/Ajustado, resumo de auditoria e detalhes por equipamento/noite.
- Gráficos diários, categorias, situações, Pareto, ranking e tabelas devem usar a mesma duração selecionada. União de calendário calculada sobre os intervalos efetivamente mantidos, não por subtração de totais.
- Manter layout, cores Vale, responsividade, sincronização global de 60 segundos, Retry-After, backoff e limite visual de 31 dias.

## Verificação
- Testes: equipamento com/sem participação; manutenção isolada; aguardando manutenção; noite de sexta; troca atravessando meia-noite; sábado trabalhado/não trabalhado; mudança de vigência; turno provisório; ausência de cobertura; filtros não alteram classificação.
- Garantir original = ajustado + desconsiderado, segundos não negativos, manutenção intacta e soma dos agregados igual aos registros exportados.
- Regressão do relógio GRM, consulta mensal e visão de filas; build/lint; navegador HTTPS com dados reais, CSV, acesso e mobile.
- Entregar prévia após validação. Publicação no endereço público continua pelo fluxo da plataforma.