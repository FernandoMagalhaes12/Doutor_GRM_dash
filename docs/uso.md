# Manual de uso do painel

O painel tem duas áreas independentes. Use **Apontamentos** para analisar tempo e situações de equipamentos; use **Viagens** para analisar viagens encerradas, frentes, caminhões, ciclo e volume de estéril. Os módulos não têm a mesma unidade de medida nem o mesmo limite de datas.

## 1. Acesso e navegação

1. Abra a URL da instalação e entre com a conta autorizada fornecida pela administração. Não há cadastro público.
2. No seletor **Central de operações**, escolha **Todos os apontamentos** ou **Relatório de Viagens**.
3. Navegue pelas opções do menu lateral. **Metodologia** fica no menu de cada módulo e reúne fórmulas, critérios, fontes e ressalvas.
4. Use **Sair do painel** ao encerrar a consulta. Não compartilhe a sessão nem arquivos exportados fora dos canais autorizados.

Em tela estreita, abra o menu lateral para mudar de visão e deslize horizontalmente nas tabelas, quando necessário. Pelo teclado, use `Tab` para navegar e `Enter`/espaço para acionar os controles conforme o tipo.

## 2. Fluxo de Apontamentos

1. Selecione **Data inicial** e **Data final**. O padrão é do primeiro dia do mês até hoje. O limite é **31 dias corridos inclusivos**, de janeiro de 2025 até hoje.
2. Refine por categoria, uma ou mais situações, equipamento, turno e estado operacional. Use **Restaurar filtros** para voltar ao recorte padrão; confira separadamente se o modo de cálculo desejado está ativo.
3. No painel **Tempo dentro da jornada**, mantenha **Ajustado** para analisar o tempo conforme a jornada, ou selecione **Original GRM** para manter o tempo recortado sem os descontos. Contagem e média original não mudam por causa do ajuste.
4. Na **Visão geral**, compare a evolução e a distribuição. Clique em uma categoria para detalhar suas situações; clique numa situação ou num equipamento do ranking para aplicar aquele filtro sem refazer o intervalo.
5. Em **Apontamentos**, use a busca local para localizar um registro. Essa busca afeta só a tabela: **não** muda os indicadores ou as linhas do CSV. Para restringir o arquivo, use os filtros do painel.
6. Clique em **Exportar CSV** para baixar os registros do recorte. Antes de compartilhar, confira datas, situação/equipamento e o modo de análise. O arquivo inclui tempos originais e ajustados, descontos e campos de auditoria.

**Exemplo fictício:** se dois equipamentos tiverem uma hora apontada no mesmo intervalo, o resultado é `02:00:00` horas-equipamento e `01:00:00` de calendário. Calendário não é a soma de todos os equipamentos nem prova de paralisação da obra.

## 3. Fluxo de Viagens

1. Comece por **Últimos 7 dias** ou selecione datas próprias. O filtro aceita **até 32 dias corridos inclusivos**, desde janeiro de 2025. Ao mudar as datas, o painel consulta automaticamente; aguarde o status.
2. Em **Filtros operacionais**, escolha frente (origem executada), destino executado, modelo do caminhão, caminhão, turno GRM ou litologia. Frente, destino e modelo aceitam múltiplas opções: basta corresponder a uma delas dentro de um campo, mas a viagem deve atender a todos os campos ativos.
3. Use o horário de encerramento para analisar, por exemplo, `08:00` a `11:59`. Os minutos das duas pontas contam. Se a hora final for anterior à inicial, a janela cruza a meia-noite; confira as datas e a janela na metodologia. Viagens sem hora válida ficam de fora quando há filtro horário.
4. Em **Por frente**, abra uma rota para ir a **Registros** com origem e destino aplicados. Em **Equipamentos**, alterne entre o total por caminhão e os caminhões por frente. Para remover as seleções operacionais, use **Limpar filtros**.
5. Em **Volume de estéril**, use **Somente estéril** para isolar as viagens elegíveis ou **Ver viagens de estéril** para abrir seus registros. **Como é calculado** abre a explicação da estimativa. Em **Registros**, navegue pela paginação e confira a coluna de ciclo junto com data e hora.

**Atenção aos períodos longos:** depois do sétimo dia, a série e a matriz **diárias** não mostram os dias restantes. O total e os registros continuam considerando todo o intervalo e os filtros ativos. A **média diária exibida** usa o número de dias da série; acima de sete dias, não use essa média como média do período inteiro. Para conferir cada dia, use janelas de até sete dias.

## 4. Antes de usar os números

| Sinal | Como agir |
| --- | --- |
| Hoje parcial | Compare com períodos de cobertura equivalente. Uma queda no dia atual não demonstra melhora. |
| Atualização em curso ou próxima sincronização | Aguarde o término. O relógio é a próxima tentativa prevista, não uma promessa de dado novo. |
| Última base válida | Os números exibidos não necessariamente refletem a consulta mais recente. Confira a data da base antes de divulgar. |
| Jornada provisória ou pendente | Confira a auditoria: horas podem ser revistas quando houver evidência ou cobertura do turno. |
| Não catalogado ou Não informado | Inspecione a tabela. Não assuma classificação, zero nem ausência de atividade. |
| Ciclo ausente | A viagem ainda pode contar no total. O ciclo médio usa só registros com as oito etapas válidas. |
| Volume estimado | É uma multiplicação por um fator por viagem, não uma medição física nem tonelagem. |

Ao registrar uma análise, anote **módulo, intervalo, horário (se usado), filtros, modo Original/Ajustado e última validação disponível**. Se faltar informação ou houver divergência, compare os mesmos IDs e condições no GRM; não use o painel para inferir causa, produtividade ou disponibilidade sem critérios adicionais.

Veja [o que cada tela mostra](referencia-das-telas.md) e o [guia de instalação](instalacao-configuracao.md).
