# Smart Lists · validação manual

## Pré-requisitos

1. Instale a versão Stable publicada do X3.
2. Configure a credencial do Mosaico no painel do X3.
3. Confirme que a conta ativa possui as listas de origem e a lista master.
4. Use somente listas próprias na origem e no destino.

## Fluxo normal

1. Abra Smart Lists.
2. Escolha a lista master.
3. Selecione uma ou mais listas de origem.
4. Execute **Simular sincronização**.
5. Salve a regra pausada.
6. Ative a regra.
7. Observe os contadores:
   - **pendentes**: fila local ainda não confirmada no X;
   - **confirmados**: membros já confirmados pelo X3;
   - **na fila Mosaico**: operações persistidas remotamente.
8. Confirme que a operação aparece como `pending` ou `running` na fila remota.

## Retomada

Para testar uma interrupção:

1. Ative uma regra com adições pendentes.
2. Feche o navegador durante o processamento.
3. Abra novamente com a mesma conta.
4. A operação deve renovar o lease e continuar.
5. A UI deve mostrar os membros concluídos e os restantes.

Se uma operação falhar, use **Retomar**. Para descartar uma operação ativa, use **Cancelar**.

## Cooldown e 429

1. Inicie uma sincronização com várias adições.
2. Interrompa ou simule uma resposta limitada do X.
3. A operação deve permanecer na fila.
4. O scheduler deve respeitar o cooldown sem duplicar membros.
5. Depois do cooldown, a fila deve continuar automaticamente.

## Fonte Mosaico sem Twitter

Com os snapshots do Mosaico atualizados:

1. Mantenha o X indisponível.
2. Execute a simulação.
3. O preview deve usar `source: mosaico`.
4. A operação deve ser criada remotamente.
5. Quando o X voltar, o executor deve aplicar os membros pendentes.

## Troca de conta

1. Inicie uma regra na conta A.
2. Troque para a conta B.
3. A fila da conta A não pode aparecer nem sofrer mutação.
4. Volte para A e confirme que a operação continua retomável.

## Resultado esperado

Build, lint, format, typecheck, testes e smoke tests precisam permanecer verdes. A publicação Stable do X3 deve apontar para a versão mais recente da `main`.
