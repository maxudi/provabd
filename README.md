# TechAcademy — Avaliação Prática Online de MySQL

## Como publicar no Easypanel
1. Suba `Dockerfile`, `package.json`, `server.js`, `README.md` e `public/index.html` para seu repositório GitHub.
2. No Easypanel, crie um serviço **App**, conecte o repositório e selecione **Build -> Dockerfile**.
3. Em **Environment**, adicione `ADMIN_PASSWORD=prof2026`.
4. Em **Storage**, monte um Volume em `/app/data`.
5. Em **Domains**, aponte para a porta `3000` e clique em **Deploy**.