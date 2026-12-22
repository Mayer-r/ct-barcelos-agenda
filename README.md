# CT Barcelos · Agenda de Treinos

App web instalável (PWA) para agendamento de aulas de Muay Thai, em produção no **Centro de Treinamento Barcelos**. Os professores criam as aulas, os alunos marcam presença ou reservam aulas particulares pelo celular, e a confirmação de presença sai pelo WhatsApp.

**Em produção:** [ctbarcelos.netlify.app](https://ctbarcelos.netlify.app)

<p align="center">
  <img src="docs/aluno.png" width="260" alt="Tela do aluno com os próximos treinos">
  <img src="docs/professor-aulas.png" width="260" alt="Painel do professor com a lista de aulas">
  <img src="docs/professor-particular.png" width="260" alt="Criação de aula particular com preços por formato">
</p>

## Objetivo

Dar ao professor uma visão clara de quem vai em cada treino e evitar que dois alunos marquem o mesmo horário particular, sem custo de servidor e sem o aluno precisar baixar nada da loja de aplicativos.

## Funcionalidades

**Aluno**
- Login com Google ou com e-mail e senha
- Lista dos próximos treinos, com "Vou" ou "Não vou" em cada aula coletiva
- Aula particular: o primeiro aluno escolhe **individual, dupla ou trio** e vê o preço de cada formato. As vagas que sobram na dupla ou no trio ficam abertas para outros alunos, e a aula trava quando enche
- Lembrete no dia da aula para confirmar a presença

**Professor**
- Criação de aulas avulsas ou recorrentes (dias da semana × número de semanas)
- Três tipos de aula: **coletiva mista**, **coletiva feminina** e **particular**, com preço por aluno em cada formato
- Contagem de quem vai, quem não vai e quem confirmou no dia
- Envio da confirmação pelo WhatsApp, aluno por aluno, com a mensagem já personalizada (nome, aula, dia e hora)
- Opção de tirar um aluno de uma aula particular

**Master**
- Cadastro e remoção de professores dentro do próprio app, sem mexer em código

## Stack

| Camada | Tecnologia |
|---|---|
| Front-end | HTML, CSS e JavaScript puro (ES Modules), sem framework e sem etapa de build |
| App instalável | PWA: Web App Manifest e Service Worker (rede primeiro, cache quando está offline) |
| Autenticação | Firebase Authentication (Google e e-mail/senha, com verificação de e-mail) |
| Banco de dados | Cloud Firestore, com atualização em tempo real (`onSnapshot`) |
| Segurança | Firestore Security Rules |
| Hospedagem | Netlify |

## Pontos técnicos

**Autorização no servidor.** Toda regra de negócio sensível é aplicada nas [Firestore Security Rules](firestore.rules), não só na interface:
- os papéis (master, professor e aluno) são verificados pelo e-mail confirmado no token e pela existência de um documento em `professores/{email}`, que só o master pode gravar;
- cada aluno lê e grava apenas a própria ficha;
- na aula particular, o aluno só consegue alterar o campo `reservas`, e as regras validam cada transição: entrar só se houver vaga, sair só da própria reserva, e o primeiro aluno só pode escolher um formato que o professor ofereceu, com o número de vagas correto para ele.

**Concorrência.** A reserva usa `runTransaction`. Se dois alunos tentam pegar a última vaga ao mesmo tempo, só um consegue, e o outro recebe uma mensagem clara.

**Custo zero.** O app roda inteiro nos planos gratuitos do Firebase (Spark) e do Netlify. Para manter as leituras baixas, a consulta de aulas é limitada às dos últimos 45 dias em diante.

**Compatibilidade.** Os dados antigos continuam funcionando: aulas e reservas criadas por versões anteriores do app são lidas e respeitadas pelas regras.

## Estrutura

```
app/
  index.html            telas e estilos
  app.js                lógica do app (login, papéis, aulas, reservas, WhatsApp)
  config.example.js     modelo de configuração do Firebase
  manifest.webmanifest  dados do app instalável
  sw.js                 service worker
  icons/
firestore.rules         regras de segurança do banco
docs/                   prints usados neste README
```

## Como rodar

1. Crie um projeto no [Firebase](https://console.firebase.google.com) e ative o **Authentication** (provedores Google e E-mail/senha) e o **Firestore**.
2. Troque `seu-email@gmail.com` em `firestore.rules` pelo e-mail do master e publique as regras em Firestore > Regras.
3. Copie `app/config.example.js` para `app/config.js` e preencha com o `firebaseConfig` do seu app Web e o e-mail do master.
4. Sirva a pasta `app/` com qualquer servidor estático. Para testar localmente:
   ```bash
   npx serve app
   ```
5. Para publicar, envie a pasta `app/` para o Netlify e adicione o domínio em Authentication > Configurações > Domínios autorizados.

## Autor

**Rodrigo Mayer** · [github.com/Mayer-r](https://github.com/Mayer-r)
