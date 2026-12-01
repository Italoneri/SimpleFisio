# Histórico com avaliações e tela por nota

Data: 2026-12-01. Aprovado pelo dono na conversa.

## Por quê

O paciente (ou o responsável) quer rever a avaliação que deu, tirar ou refazer. A tela depois da nota
hoje é igual para todo mundo; nota baixa merece um pedido de desculpas e nota alta um agradecimento.
Mais coisas vão entrar no Histórico depois: o cartão da consulta precisa aceitar novas linhas.

## O que muda

### Tela depois da nota (`/inicio/avaliar/[id]/mais`)
- Nota 1 a 3: título "Sentimos muito pelo que aconteceu.", pergunta "O que podemos melhorar?",
  temas, texto e "Quero que a clínica me ligue sobre isso".
- Nota 4 e 5: título "Que bom que você gostou!", pergunta "O que foi bom?", temas e texto.
  Sem o "me ligue": o servidor ignora `querContato` nessas notas.

### Histórico (`/historico`)
- Cada consulta mostra a avaliação **da pessoa da sessão** (chave `respondentKey`): nota,
  "Você preferiu não avaliar", ou nada.
- Link "Ver minha avaliação" abre `/historico/[id]`: nota, temas, comentário (ou aviso de que foi
  apagado), pedido de ligação.
- Consulta sem avaliação e ainda no prazo: link "Avaliar esta consulta" (fluxo normal).
- **Excluir**: página de confirmação `/historico/[id]/excluir` (sem diálogo do navegador, funciona sem
  JavaScript). Sempre permitido. Apaga a linha: sai do painel do admin e de "Pediram contato".
- **Enviar de novo**: só até 7 dias depois da consulta (mesmo prazo de hoje). Abre o fluxo de nota
  em modo refazer. A avaliação antiga só é trocada quando a nova nota chega.
- Depois do prazo: só ver e excluir.

### Regra do cartão do Início
Refazer não estende a espera de uma semana do cartão: a troca atualiza a linha existente e mantém o
`createdAt` original (a retenção de 12 meses do comentário também continua contando dele).

## Abordagens consideradas

1. **Refazer pelo mesmo fluxo, atualizando a linha** (escolhida): reaproveita nota → tela por nota →
   obrigado. Atualizar em vez de apagar+criar mantém `createdAt`, não quebra o `@@unique` e a pessoa
   que desiste no meio não perde nada.
2. Editar no lugar com formulário preenchido: mais telas novas, outro caminho para manter, e "enviar
   novamente" pede refazer, não corrigir.
3. Apagar e mandar avaliar do zero: quem desiste no meio perde a avaliação, e o `createdAt` novo
   seguraria o cartão do Início por mais uma semana.

## Decisões do construtor
- Refazer limpa temas, comentário, `wantsContact`, `detailsAt`, `calledAt`, `calledById` e
  `commentErasedAt`: é uma avaliação nova na mesma linha.
- "Não quero avaliar" durante o refazer grava nota nula (vira dispensa).
- A página "Obrigado" ganha o link "Ver histórico" ao lado de "Voltar para o início".
- As páginas novas ficam fora do `loading.tsx` do Histórico (mesmo motivo do Início: sem JavaScript o
  fallback do streaming nunca troca). A lista vai para o grupo `historico/(com-carregamento)/`.
- Log `avaliacao.excluida` e `avaliacao.refeita` com `appointmentId` e tipo de pessoa.

## Fora do escopo
- Indicar a clínica a alguém na tela de nota boa.
- Os outros atalhos do Histórico que o dono ainda vai lembrar.
