# Código de acesso do paciente gerado pela clínica

Data: 2026-11-16. Aprovado pelo responsável do projeto na conversa.

## Por quê

O paciente só entra com um código enviado por SMS, e o envio de SMS ainda não existe. Enquanto isso, ninguém consegue entrar como paciente fora do ambiente de desenvolvimento. A clínica precisa de um jeito de entregar o código em mãos (balcão, WhatsApp, telefone).

## O que muda

- Ao cadastrar um paciente, o admin recebe na tela um código de entrada daquele paciente.
- Na página do paciente, o admin vê se há um código ativo e até quando vale, e pode gerar um novo.
- O paciente entra pelo fluxo de hoje: digita o celular em `/entrar` e, na tela do código, digita o código que a clínica passou.

## Regras

> Atualizado por `2026-11-28-ajustes-de-usabilidade-design.md`: dois códigos (paciente e responsáveis).

- Código de 6 números, de uso único, válido por **24 horas**.
- Só o hash é gravado (mesmo HMAC do OTP). O código aparece para o admin uma única vez: logo depois do cadastro e logo depois de "Gerar novo código". Não dá para consultar depois; só gerar outro.
- Gerar um novo código invalida o anterior da clínica para aquele celular.
- O código vale para o celular, não para a pessoa: casal no mesmo número continua passando pela tela "Quem é você?".
- Pedir um código por SMS (digitar o celular em `/entrar`) **não** derruba o código da clínica. Os dois convivem: na conferência, vale o que bater.
- O limite de 5 tentativas continua valendo por código.
- Só ADMIN gera código. Cada geração entra no registro de auditoria, sem o código.
- Paciente inativo ou anonimizado não recebe código.
- Depois de entrar, a sessão segue como hoje. O código serve para a primeira entrada ou para um aparelho novo.

## Fora do escopo

- Envio real de SMS.
- Tela nova para o paciente ou entrada só com o código, sem celular.
- Mudar a validade pela tela de configurações.
- Dar a profissionais (não admin) o poder de gerar código.

## O que seria um fracasso

- O código ficar legível no banco, em log ou no registro de auditoria.
- O código da clínica morrer quando o paciente digita o celular.
- A tela de entrada passar a revelar se um número é de paciente.

## Abordagens

1. **Reaproveitar o desafio de OTP (escolhida).** O código da clínica é um `OtpChallenge` marcado como emitido por um usuário da equipe, com validade de 24 h. O paciente não vê tela nova e a conferência, o limite de tentativas e o hash já existem. Custo: `requestOtp` e `verifyOtp` precisam distinguir as duas origens.
2. **Entrada só com o código, sem celular.** Menos um passo para o paciente, mas o código passa a identificar a pessoa sozinho: 6 números ficam fracos, exige código maior e tela nova. Descartada.
3. **Senha fixa por paciente.** Contraria o pedido (código que some e é gerado de novo) e cria um segredo permanente para um público que esquece senha. Descartada.

## Decisões do construtor (não do responsável)

- Marcar a origem em `OtpChallenge` com uma coluna opcional apontando para o usuário da equipe que emitiu.
- Texto exato dos avisos e posição do bloco na página do paciente.
