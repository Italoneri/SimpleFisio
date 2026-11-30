# Requisitos e onde cada um está no código

Este documento liga cada requisito do projeto ao código que o atende e ao teste que o confere. O desenho completo está em [`superpowers/specs/2026-11-13-simplefisio-design.md`](superpowers/specs/2026-11-13-simplefisio-design.md).

Testes de unidade e integração ficam ao lado do arquivo testado (`*.test.ts`, `*.int.test.ts`). Os de ponta a ponta ficam em `e2e/`.

## Objetivos de Desenvolvimento Sustentável

| ODS | Como o sistema contribui | Onde |
| --- | --- | --- |
| **ODS 3** — Saúde e bem-estar | Menos faltas e mais adesão ao tratamento: lembretes automáticos e uma tela que diz por extenso quando é a próxima consulta. | `src/features/lembretes/`, `src/app/(paciente)/inicio/(com-carregamento)/page.tsx` |
| | Ouvir quem é atendido (RF04): a clínica-escola ouve quem atende e melhora o cuidado: lê as avaliações das consultas e procura quem pediu contato. | `src/features/avaliacoes/`, `src/app/(equipe)/admin/avaliacoes/` |
| **ODS 10** — Redução das desigualdades | Inclusão digital de idosos: letra grande, botões grandes com texto, uma ação por tela, entrada sem senha. | `src/app/(paciente)/`, `src/components/`, `src/app/globals.css` |

## Requisitos funcionais

### RF01 — Paciente e recepção, com autorização no servidor

| O que | Código | Teste |
| --- | --- | --- |
| Entrada do paciente só pelo código de 6 números que a recepção gera (24 h, uso único, 5 tentativas); sem SMS | `src/features/auth/otp.ts`, `src/features/pacientes/cadastro.ts` | `otp.int.test.ts`, `cadastro.int.test.ts`, `e2e/entrada.spec.ts`, `e2e/admin.spec.ts` |
| Dois códigos de entrada: um do paciente e um dos responsáveis (o mesmo para todos os que acompanham só este paciente; quem tem outro cadastro na clínica recebe um código só dele). Gerar outro código ou adicionar responsável não desconecta ninguém (`Session` não é tocada) | `issueSharedClinicCode` em `otp.ts`, `emitirCodigosDosResponsaveis` em `responsaveis.ts`, `gerarCodigoDeAcesso` em `cadastro.ts`, avisos em `actions.ts`, "Códigos de entrada" em `src/app/(equipe)/admin/pacientes/[id]/page.tsx` | `cadastro.int.test.ts`, `responsaveis.int.test.ts`, `otp.int.test.ts`, `e2e/admin.spec.ts` |
| Limite por IP só das tentativas erradas (20 em 15 min) | `src/features/auth/limites.ts`, `verifyOtp` em `otp.ts` | `limites.int.test.ts`, `otp.int.test.ts` |
| Celular compartilhado: tela "Quem é você?" e "Trocar de pessoa" | `src/app/(paciente)/entrar/quem/page.tsx`, `switchPatient` em `sessao.ts` | `sessao.int.test.ts`, `e2e/entrada.spec.ts`, `e2e/paciente.spec.ts` |
| Responsáveis (até 3): entram pelo próprio celular, veem as consultas de quem acompanham ("De quem você quer ver as consultas?", "Consultas de Maria") e recebem os avisos | `src/features/pacientes/responsaveis.ts`, `pacientesDoTelefone` em `otp.ts`, `src/features/auth/escolha.ts`, `salvarInscricao` em `src/features/lembretes/inscricao.ts` | `responsaveis.int.test.ts`, `escolha.test.ts`, `route.int.test.ts`, `e2e/admin.spec.ts` |
| Número que perde o acesso (responsável removido, celular trocado, paciente anonimizado ou excluído) | `retirarAcessoDoNumero` em `src/features/pacientes/responsaveis.ts` | `responsaveis.int.test.ts`, `cadastro.int.test.ts`, `lgpd.int.test.ts` |
| Sessão própria, token guardado só como hash | `src/features/auth/sessao.ts` | `sessao.int.test.ts` |
| Entrada da equipe com e-mail e senha (argon2id) | `src/features/auth/loginEquipe.ts`, `senha.ts` | `sessao.int.test.ts`, `senha.test.ts` |
| Toda página e action confere o perfil antes de qualquer coisa | `requirePatient` e `requireStaff` em `src/features/auth/http.ts` | `e2e/admin.spec.ts` ("autorização entre perfis"), `e2e/lgpd.spec.ts` |
| Regras de negócio recusam o perfil errado mesmo se chamadas direto | checagem de `actor.role` em `src/features/*/` | `cadastros.int.test.ts`, `consultas.int.test.ts`, `lgpd.int.test.ts` |
| Paciente só vê os próprios dados | consultas sempre filtradas pelo `patientId` da sessão, em `src/features/agenda/consultas.ts` | `consultas.int.test.ts`, `e2e/paciente.spec.ts` |

### RF02 — Lembretes automáticos, sem repetição, com canal trocável

| O que | Código | Teste |
| --- | --- | --- |
| Textos sem link, só com primeiro nome, dia, horário e clínica; em terceira pessoa quando o paciente tem responsável | `src/features/lembretes/textos.ts` | `textos.test.ts`, `job.int.test.ts` |
| Fila com chave única por lembrete | `src/features/lembretes/fila.ts` | `job.int.test.ts` |
| Job que cria, reserva e envia; rodar duas vezes não duplica | `src/features/lembretes/job.ts` | `job.int.test.ts` |
| Aviso de atendimento suspenso: um por paciente, sem consulta ligada, com o intervalo e "Sua consulta foi cancelada" ou "Suas consultas foram canceladas" | `ATENDIMENTO_SUSPENSO` em `job.ts` e `textos.ts` | `avisos.int.test.ts`, `textos.test.ts` |
| Rota de cron protegida por segredo | `src/app/api/cron/lembretes/route.ts` | `route.int.test.ts` |
| Agendadores | `.github/workflows/lembretes.yml`, `scripts/cron.ts` | — |
| Canal escolhido por `NOTIFICATION_CHANNEL`: só `console` (desenvolvimento) e `webpush`, sem custo | `src/features/lembretes/canais/` | `webpush.int.test.ts`, `console.test.ts`, `env.test.ts` |
| Registro dos envios para a recepção | `src/app/(equipe)/admin/lembretes/page.tsx` | `e2e/admin.spec.ts` |
| Quem ativou os lembretes no celular ("Ativado em", "Não ativado") e filtro "Só quem não ativou" | `listarPacientes` e `lembretesAtivadosEm` em `src/features/pacientes/cadastro.ts`, `src/app/(equipe)/admin/pacientes/` | `lembretesAtivados.int.test.ts`, `e2e/admin.spec.ts` |

### RF03 — Histórico de consultas do paciente

| O que | Código | Teste |
| --- | --- | --- |
| Consultas passadas com data, horário e situação | `historico` em `src/features/agenda/consultas.ts`, `src/app/(paciente)/historico/page.tsx` | `consultas.int.test.ts`, `e2e/paciente.spec.ts` |

O histórico não é prontuário: não há campo para anotação clínica.

### RF04 — Avaliação da consulta

| O que | Código | Teste |
| --- | --- | --- |
| Quem responde: o paciente ou cada responsável do paciente, separadamente (uma avaliação por pessoa e por consulta); quem não se encaixa não avalia | `quemResponde` em `src/features/avaliacoes/regras.ts` | `regras.test.ts`, `avaliacoes.int.test.ts` |
| Qual consulta pedir: a que terminou por último e não foi falta nem cancelada, até 7 dias depois; no máximo um pedido por semana para cada pessoa e paciente (a dispensa conta como resposta) | `consultaParaAvaliar` em `regras.ts`, `avaliacaoPendente` em `avaliacoes.ts` | `regras.test.ts`, `avaliacoes.int.test.ts` |
| Cartão "Como foi sua consulta?" no Início, abaixo da próxima consulta | `src/app/(paciente)/inicio/(com-carregamento)/page.tsx` | `e2e/avaliacao.spec.ts` |
| Nota de 1 a 5 com o nome de cada nota ("Muito ruim" a "Muito boa"); um toque grava, também sem JavaScript, e "Não quero avaliar" dispensa | `src/app/(paciente)/inicio/avaliar/[id]/page.tsx`, `actions.ts`, `avaliacoes.ts` | `avaliacoes.int.test.ts`, `e2e/avaliacao.spec.ts` |
| "Quer contar mais?": temas, comentário de até 500 caracteres com o aviso de não escrever dados de saúde e a caixa "Quero que a clínica me ligue sobre isso"; só depois da nota e uma vez | `src/app/(paciente)/inicio/avaliar/[id]/mais/`, `avaliar/[id]/obrigado/`, `avaliacoes.ts` | `avaliacoes.int.test.ts`, `regras.test.ts`, `e2e/avaliacao.spec.ts` |
| Recepção: resumo do período (média, distribuição, temas, taxa de resposta), "Pediram contato" com "Já liguei" e respostas sem nome; o nome só aparece para quem pediu contato | `src/features/avaliacoes/recepcao.ts`, `src/app/(equipe)/admin/avaliacoes/page.tsx` | `recepcao.int.test.ts`, `regras.test.ts`, `e2e/avaliacao.spec.ts` |
| Planilha CSV sem nomes nem telefones, que abre no Excel, com proteção contra fórmula | `src/features/avaliacoes/csv.ts`, `exportarAvaliacoes` em `recepcao.ts`, `src/app/(equipe)/admin/avaliacoes/exportar/route.ts` | `csv.test.ts`, `recepcao.int.test.ts`, `e2e/avaliacao.spec.ts` |

**Limitação:** a avaliação é da consulta, não do estagiário. O aplicativo não registra quem atendeu (decisão de 2026-11-27, por causa da rotatividade), então a coordenação da UCB não consegue ler a nota por estagiário. Se um dia o atendente passar a ser registrado, o desenho precisa ser revisto. O desenho completo está em [`superpowers/specs/2026-11-29-avaliacao-da-consulta-design.md`](superpowers/specs/2026-11-29-avaliacao-da-consulta-design.md).

### Agenda feita pelo admin

| O que | Código | Teste |
| --- | --- | --- |
| Criar, remarcar e cancelar consulta | `src/features/agenda/consultas.ts`, `src/app/(equipe)/admin/agenda/` | `consultas.int.test.ts`, `e2e/admin.spec.ts` |
| Recorrência (dias da semana, por N semanas), com o resumo do aviso dizendo as datas puladas por suspensão | `src/features/agenda/recorrencia.ts` | `regras.test.ts`, `e2e/admin.spec.ts` |
| Sem profissional, sala nem limite por horário; o mesmo paciente não fica em dois horários que se sobrepõem, mesmo com gravações simultâneas | `buscarConflitos` e `travarAgenda` em `consultas.ts`, restrição `appointment_patient_no_overlap` em `prisma/migrations/` | `conflito.int.test.ts`, `consultas.int.test.ts` |
| Mudança de situação (confirmada, realizada, faltou, cancelada), toda feita pela recepção | `src/features/agenda/status.ts` | `regras.test.ts`, `e2e/admin.spec.ts` |
| Suspender atendimento num intervalo: cancela só o que ainda não começou, um aviso por paciente, bloqueio de novas marcações (a série pula as datas suspensas e o aviso diz quais), "Reabrir" sem restaurar | `src/features/suspensao/suspender.ts`, `bloqueio.ts`, `src/app/(equipe)/admin/agenda/suspender/` | `suspender.int.test.ts`, `e2e/suspensao.spec.ts` |
| Tela de avisos da suspensão ("Precisa ligar", "Já liguei", "Ciente") e recado no Início do paciente | `src/features/suspensao/avisos.ts`, `regras.ts`, `src/app/(equipe)/admin/agenda/suspensoes/`, `src/app/(paciente)/inicio/(com-carregamento)/` | `avisos.int.test.ts`, `regras.test.ts`, `e2e/suspensao.spec.ts` |
| "Vou comparecer" e "Não vou poder ir" | `responderPresenca` em `consultas.ts`, `src/app/(paciente)/inicio/(com-carregamento)/` | `consultas.int.test.ts`, `e2e/paciente.spec.ts` |
| Cadastro de paciente em página própria (`/admin/pacientes/novo`), com 1 a 3 responsáveis ("Novo responsável") | `src/app/(equipe)/admin/pacientes/novo/`, `criarPaciente` em `cadastro.ts` | `cadastro.int.test.ts`, `e2e/admin.spec.ts` |
| Busca de pacientes sem acento e filtro enquanto se digita (`unaccent`, até 1000 ids) | `LIMITE_DA_BUSCA` em `cadastro.ts`, `src/lib/busca.ts`, `BuscaDePacientes.tsx`, migration `unaccent` | `busca.int.test.ts`, `busca.test.ts`, `e2e/admin.spec.ts` |
| "Nova consulta" escolhe o paciente por nome, sem acento e pelo teclado (até 1000 pacientes no cliente, 50 sugestões) | `src/components/EscolherPaciente.tsx`, `pacientesParaAgendar` em `cadastro.ts` | `busca.test.ts`, `e2e/admin.spec.ts` |
| Estados de carregamento e medição dos tempos de navegação | `loading.tsx` em `src/app/(equipe)/admin/` e nas rotas do menu do paciente, `scripts/medir-navegacao.ts` | sem teste automatizado |
| Cadastros de pacientes, equipe (só recepção, sem perfil) e configurações ("Como chegar à recepção") | `src/features/pacientes/cadastro.ts`, `equipe/`, `configuracoes/` | `cadastros.int.test.ts`, `e2e/admin.spec.ts` |
| Início do paciente leva à recepção: dia, hora e "Venha à recepção da Fisioterapia" | `src/app/(paciente)/inicio/(com-carregamento)/page.tsx` | `e2e/paciente.spec.ts` |

### Aplicativo instalável (PWA) com Web Push

| O que | Código | Teste |
| --- | --- | --- |
| Manifest e ícones | `src/app/manifest.ts`, `public/icons/` | `manifest.test.ts`, `e2e/pwa.spec.ts` |
| Service worker: push, toque na notificação, tela "Sem internet", sem cache | `public/sw.js` | `src/features/lembretes/sw.test.ts`, `e2e/pwa.spec.ts` |
| Tela "Lembretes no celular" | `src/app/(paciente)/notificacoes/` | `e2e/pwa.spec.ts` |
| Inscrição do aparelho | `src/app/api/push/inscricao/route.ts`, `src/features/lembretes/inscricao.ts` | `route.int.test.ts` |

## Requisitos não funcionais

### RNF01 — Segurança, minimização de dados e LGPD

| O que | Código | Teste |
| --- | --- | --- |
| Do paciente: nome e celular; do responsável (opcional): nome e celular | `model Patient` e `model PatientGuardian` em `prisma/schema.prisma` | `cadastros.int.test.ts`, `cadastro.int.test.ts` |
| Responsável cadastrado só com autorização do paciente ou do responsável legal (aviso na tela) | `src/app/(equipe)/admin/pacientes/` | `e2e/admin.spec.ts` |
| Resposta igual para número cadastrado ou não | `informarTelefone` em `src/features/auth/actions.ts`, `verifyOtp` em `otp.ts` | `otp.int.test.ts`, `e2e/entrada.spec.ts` |
| Telefone, código e token nunca vão para o log | `maskPhoneForLog` em `src/lib/telefone.ts`, `src/lib/logger.ts` | `telefone.test.ts` |
| Cabeçalhos de segurança (CSP com nonce, HSTS, sem cache) | `src/proxy.ts` | — |
| Segredos só em variáveis de ambiente, validadas | `src/lib/env.ts` | — |
| Auditoria de quem fez o quê, sem telefone | `src/features/auditoria/`, `src/app/(equipe)/admin/auditoria/page.tsx` | `lgpd.int.test.ts`, `e2e/lgpd.spec.ts` |
| Exportar (com os responsáveis), encerrar sessões (do celular próprio ou de um responsável), anonimizar e excluir sem derrubar o responsável nos outros pacientes | `src/features/pacientes/lgpd.ts`, `responsaveis.ts`, `src/app/(equipe)/admin/pacientes/[id]/` | `lgpd.int.test.ts`, `responsaveis.int.test.ts`, `e2e/lgpd.spec.ts` |
| Avaliações da consulta: entram no exportar, no anonimizar e no excluir; o texto do comentário é apagado depois de 12 meses (rotina do cron de lembretes, `apagarComentariosAntigos`); a CSV e a lista da recepção não mostram nome nem telefone | `src/features/pacientes/lgpd.ts`, `src/features/avaliacoes/avaliacoes.ts`, `src/app/api/cron/lembretes/route.ts` | `lgpd.int.test.ts`, `avaliacoes.int.test.ts`, `route.int.test.ts` |
| Página de privacidade pública, em linguagem simples | `src/app/(paciente)/privacidade/page.tsx` | `e2e/paciente.spec.ts` |
| Tela "Como saber se é mesmo a clínica?" | `src/app/(paciente)/e-a-clinica/page.tsx` | `e2e/paciente.spec.ts` |

### RNF02 — Acessibilidade (WCAG 2.2 AA) e regras para idosos

| O que | Código | Teste |
| --- | --- | --- |
| Letra base de 20 px e contraste alto | `src/app/globals.css` | axe em `e2e/` |
| "Aumentar letra", com três tamanhos lembrados no aparelho | `src/components/AumentarLetra.tsx` | `e2e/paciente.spec.ts` |
| Botões com pelo menos 56 px de altura, sempre com texto | `src/components/Botao.tsx` | `esperarBotoesGrandes` em `e2e/apoio.ts` |
| Navegação fixa de quatro itens | `src/components/NavPaciente.tsx` | `e2e/paciente.spec.ts` |
| Uma ação principal por tela, confirmação em página própria, sem pop-up | `src/app/(paciente)/inicio/(com-carregamento)/nao-vou/`, `sair/`, `src/app/(equipe)/admin/agenda/suspender/confirmar/`, `admin/agenda/suspensoes/[id]/reabrir/` | `e2e/paciente.spec.ts`, `e2e/suspensao.spec.ts` |
| Recado da consulta cancelada por suspensão no Início, com "Ligar para a clínica" (sem um segundo botão igual na tela) | `src/app/(paciente)/inicio/(com-carregamento)/page.tsx` | `e2e/suspensao.spec.ts` |
| Telas da equipe usáveis no celular da recepção: tabelas viram cartões | `.tabela-empilhada` em `src/app/globals.css` | `esperarTabelasSemRolagem` em `e2e/apoio.ts` |
| Data por extenso ("Quinta-feira, 20 de novembro, às 14h") | `formatDataPorExtenso` em `src/lib/datas.ts` | `datas.test.ts` |
| Campo de celular com máscara e teclado numérico | `src/components/CampoTelefone.tsx` | `e2e/entrada.spec.ts` |
| Nenhuma tela mais larga que 360 px | — | `esperarSemRolagemLateral` em `e2e/apoio.ts` |
| Todas as telas do paciente e as principais do admin passam no axe | — | `e2e/paciente.spec.ts`, `e2e/admin.spec.ts`, `e2e/entrada.spec.ts`, `e2e/pwa.spec.ts`, `e2e/lgpd.spec.ts`, `e2e/suspensao.spec.ts` |
| Formulários funcionam mesmo antes de o JavaScript carregar | Server Actions, `src/proxy.ts` | `e2e/entrada.spec.ts` |

## O que ainda falta para o uso real

- **Segundo fator para a equipe.** Só existe o ponto de extensão (`secondFactorRequired` em `loginEquipe.ts`).
- **Suspender vários dias de uma vez (recesso).** Por enquanto, uma suspensão por dia.
- **Atalhos Manhã, Tarde e Noite na suspensão.** Dependem dos horários que a clínica vai informar; entram em `ATALHOS_DE_HORARIO` (`src/features/suspensao/regras.ts`).
