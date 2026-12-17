# ClipFlow Studio

## Recursos profissionais adicionados
- Timeline multi-faixa com divisão, junção, reordenação por arrastar e seleção de transição.
- Música externa aplicada ao exportador do navegador e ao modo FFmpeg local.
- Legendas com destaque palavra por palavra no exportador do navegador e legendas incorporadas pelo FFmpeg/Whisper.
- Rastreamento facial sob demanda com MediaPipe. O modelo é baixado apenas ao ativar o recurso; a centralização 9:16 usa o rosto detectado no Canvas.
- Seleção inteligente local por transcrição, mudanças de cena e silêncio, sem API paga.
- Título, descrição e hashtags gerados localmente a partir das legendas.
- Geração de capa JPEG a partir de um frame real do vídeo.
- Transições Fade/Crossfade aplicadas na exportação.

- Editor por corte com velocidade, volume, áudio, texto, brilho, contraste, saturação, zoom e rotação aplicados no exportador FFmpeg.
- Player ampliado com controles, download e fechamento por ESC.
- Modelos prontos para TikTok, Reels, Shorts, podcast, gameplay, narrativas, curiosidades, motivacional, tela dividida e legendas dinâmicas.
- Detecção real de silêncio e mudanças de cena pelo FFmpeg; transcrição com Whisper.cpp quando instalado localmente.
- Perfis de usuário, tema claro/escuro, favoritos, renomeação e painel administrativo protegido por funções RLS/RPC no Supabase.
- Exportação opcional 4K no servidor local, além de 480p, 720p e 1080p.

### Limitações gratuitas
- Face tracking com MediaPipe funciona no navegador somente após o usuário ativar o recurso e a CDN/modelo serem acessíveis. Computadores muito limitados podem usar o enquadramento central tradicional.
- IA semântica de melhores momentos não é inferida automaticamente sem um modelo local. A seleção disponível usa som, silêncio e mudanças reais de cena detectadas pelo FFmpeg.
- A timeline atual permite dividir, juntar e reorganizar os clipes gerados, mas não edita áudio original por waveform nem textos por quadro com avançados keyframes.
- Facebook/Instagram/WhatsApp não são API pagas, mas publicação externa não foi integrada sem OAuth/credenciais dos provedores.


Editor web de cortes de vídeo em português. Motor FFmpeg para uso local e motor MediaRecorder para publicação estática. Não exige API paga nem envia os vídeos à nuvem.

## 1. Rodar no Windows 11 (recomendado)
1. Instale o Node.js 22 LTS ou mais recente: https://nodejs.org/
2. Instale uma distribuição completa do FFmpeg com ffmpeg e ffprobe no PATH: https://ffmpeg.org/download.html (Windows builds, Gyan ou BtbN). Uma opção pelo PowerShell, se o pacote estiver disponível no winget:
   ```powershell
   winget install --id Gyan.FFmpeg -e
   ```
   Feche e reabra o VS Code/terminal, confira `ffmpeg -version` e `ffprobe -version`.
3. Extraia o ZIP em Downloads. Abra o terminal PowerShell no VS Code:
   ```powershell
   cd "$HOME\Downloads\clipflow-studio\ClipFlow"
   npm start
   ```
   O caminho depende do nome de pasta criado pelo extrator. Abra a pasta que contém package.json e server.mjs para executar os comandos.
4. Abra http://localhost:4173 no Chrome ou Edge. Na barra superior deve aparecer **FFmpeg local**. Se aparecer "Motor no navegador", verifique o PATH.
5. Importe um vídeo; escolha duração, formato e resolução; clique em Gerar cortes.

Não há pacotes NPM de terceiros. O projeto usa Node.js nativo. Se desejar, execute `npm test` antes de iniciar (requer FFmpeg para o teste real).

### Funções do motor local
- Cortes de 15, 30, 60 ou duração personalizada (1–600s), com intervalo e descarte opcional do último corte.
- MP4 H.264/AAC, formato 9:16, 16:9, 1:1 ou original; enquadramento central com preenchimento ou encaixe; até 1080p selecionado (1080 × 1920 no vertical).
- Prévia do original quando o navegador suporta seu codec e prévia dos cortes; download individual e ZIP.
- Marca-d'água, remoção de áudio, legendas SRT/VTT gravadas no vídeo; cor e tamanho configuráveis.
- Análise de silêncio com FFmpeg (limiar -35 dB, duração mínima 0,6s), ranking simples por percentual de som, opção para pular cortes quase silenciosos ou retirar as pausas detectadas, com contexto de 120 ms nas bordas. Isto não é seleção semântica de melhores momentos nem mede potencial viral.
- Cancelamento, indicador de progresso, arquivos temporários removidos ao iniciar novo projeto, após 1h de inatividade ou quando o servidor encerra normalmente.
- Limites de segurança/recursos: arquivo de até 2 GB, 300 cortes por projeto, até 5 sessões temporárias, apenas um processamento por vez. Faça download antes de fechar o servidor.
- Os arquivos do editor ficam no PC. O servidor é restrito a 127.0.0.1 e não foi projetado para hospedagem pública como backend multiusuário.

## 2. Conectar Supabase
1. Crie ou use um projeto em https://supabase.com/dashboard.
2. No SQL Editor, cole e execute o conteúdo de `supabase/schema.sql`. Ele cria tabelas, políticas RLS para que cada usuário veja somente os próprios projetos e funções administrativas protegidas.
3. No painel do projeto, localize a Project URL e a **Publishable key** (ou anon public). Não use service_role nem secret key.
4. Abra o ClipFlow → Configurações → Conta Supabase. Cole a URL e a chave pública, clique em Salvar conexão. A configuração será salva neste navegador. Para preconfigurar o site para todos os visitantes, edite as duas constantes em `public/config.js` antes de publicar: as chaves públicas são próprias para uso no cliente e a segurança deve ser garantida por RLS.
5. No Supabase → Authentication → URL Configuration, defina o Site URL com sua URL publicada (ou http://localhost:4173 para uso local) e inclua os redirecionamentos que pretende usar na lista permitida. Mantenha confirmação de email conforme sua preferência e configure um SMTP próprio caso necessário.
6. No ClipFlow, clique em Visitante → Criar uma conta e confirme o email, se solicitado. A opção Esqueci minha senha envia um email de recuperação e a página permite definir uma nova senha quando recebe o token de recuperação do Supabase. Configure o redirecionamento para a página raiz do ClipFlow.
7. Para acessar Administração, crie sua conta normalmente, depois execute no SQL Editor:
   ```sql
   insert into public.clip_admins(user_id)
   select id from auth.users where email='SEU_EMAIL'
   on conflict do nothing;
   ```
   Substitua SEU_EMAIL pelo email da sua conta. Saia e entre novamente. Não conceda administração a usuários não autorizados.

O admin consulta usuários (até 100 mais recentes) e totais de projetos/cortes. Não tem acesso aos vídeos. O histórico local usa IndexedDB, salva os arquivos de projetos com até 200 MB quando o navegador permite; projetos maiores conservam apenas os metadados. O histórico remoto guarda título, data, contagem, formato, resolução e duração — não o arquivo. Em um computador compartilhado, limpe os dados do site se necessário; IndexedDB não é um cofre criptografado.

**Importante:** a integração foi implementada com Supabase Auth e Data API diretamente por HTTP, e preparada para RLS. Os testes automatizados verificam o cliente com respostas simuladas. A conexão real requer as suas credenciais públicas e a execução do SQL. Não há uma conta remota pré-configurada.

Documentação:
- https://supabase.com/docs/guides/auth
- https://supabase.com/docs/guides/auth/managing-user-data

## 3. Legendas automáticas com Whisper local (opcional)
O projeto inclui integração com whisper.cpp. É necessário baixar o programa e um modelo multilíngue por conta própria; não há cobrança por chamada de API.
1. Obtenha whisper.cpp e baixe um modelo multilíngue, por exemplo ggml-base.bin: https://github.com/ggml-org/whisper.cpp
2. Copie .env.example para .env. Configure caminhos absolutos para o executável whisper-cli e o modelo (no Windows, use caminhos válidos):
   ```dotenv
   WHISPER_BIN=C:/whisper/whisper-cli.exe
   WHISPER_MODEL=C:/whisper/models/ggml-base.bin
   ```
3. Reinicie npm start. Importe um vídeo e abra Personalizar → Gerar legendas com Whisper.
O servidor extrai áudio WAV 16 kHz, roda Whisper local com idioma automático e converte SRT para o editor. No Ryzen 5 4600G, a transcrição pode levar vários minutos. O Whisper não estava instalado no ambiente de testes, portanto essa integração precisa de um teste com o executável/modelo real.

## 4. Publicar gratuitamente na Netlify / GitHub Pages
Este repositório inclui netlify.toml. No GitHub, envie a pasta com os arquivos do projeto e conecte o repositório à Netlify.
- Base directory: vazio.
- Build command: `npm run build`.
- Publish directory: `dist`.
- Configure em Netlify **Site configuration > Environment variables**:
  - `SUPABASE_URL=https://SEU_PROJETO.supabase.co`
  - `SUPABASE_PUBLIC_KEY=SUA_CHAVE_PUBLICA`
- Alternativas aceitas para a chave pública: `SUPABASE_PUBLISHABLE_KEY` ou `SUPABASE_ANON_KEY`.
- Não configure `SUPABASE_SERVICE_ROLE_KEY`, `service_role` ou chaves secretas.
- No Supabase Authentication, permita `https://SEU_DOMINIO.netlify.app`, `https://SEU_DOMINIO.netlify.app/index.html` e URLs de recuperação usadas pelo site.
- Não publique `.env`, chaves secretas ou vídeos pessoais.

No site hospedado, o navegador executa os cortes via Canvas/MediaRecorder, em tempo real; use Chrome/Edge recentes, mantenha a aba visível e evite arquivos longos. MP4 é disponibilizado se o navegador suportar a gravação MP4; caso contrário os arquivos são WebM. Os formatos de entrada dependem dos codecs do navegador. Não há serviço de processamento ilimitado em nuvem. O motor FFmpeg, análise/remoção de silêncio e Whisper só estão disponíveis quando rodando o server.mjs localmente. O site público conserva upload, prévia, cortes, formatos, resolução, marca-d'água, legendas importadas, download, histórico e autenticação Supabase. O plano gratuito da hospedagem/Supabase tem cotas e limites; confira antes de abrir ao público.

## 5. Testes e limitações
```powershell
npm test
```
10 testes executados com sucesso neste ambiente Linux, FFmpeg 7.1.6 e Node 24. Incluem:
- cálculos de intervalos, formatos, resolução, parsing de legendas, ranking, nomes e ZIP;
- cliente Supabase testado com HTTP simulado;
- API local com vídeo real, detecção de pausa, exportação de três MP4, verificações com FFprobe de duração, áudio, dimensão, exportação sem áudio, remoção de pausa, e validação de ZIP;
- requisição local sem token é bloqueada, intervalo inválido falha.
O executável de navegador gráfico não estava disponível no ambiente, por isso a interface e o motor MediaRecorder não foram testados ponta a ponta. Não fizemos teste real do Supabase ou Whisper sem credenciais/modelo. Execute os testes no Windows e valide o navegador escolhido antes de produção. O software não inclui cobrança de assinatura nem análise semântica de conteúdo/viralidade.

## Estrutura
- public/ — site estático e editor
- server.mjs — servidor local e processamento de vídeo
- supabase/schema.sql — banco e segurança Supabase
- tests/ — testes automatizados
- .env.example — configurações locais sem segredos
- netlify.toml — publicação estática
