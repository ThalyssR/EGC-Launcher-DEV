# EGC Launcher DEV 0.1.25 — candidato

Base: EGC-Launcher-DEV-0.1.24-Arco.zip + EGC-DEV-Pacote-Seguranca.zip, disponibilizados anteriormente. O conteúdo atual do GitHub/Azure não foi recuperado. Compare alterações recentes antes de sobrescrever; use uma branch para teste. Não implante hub.py no Azure. Oficial/Store não alteradas.

- Java privado: prepara o perfil base do Minecraft antes do Fabric, usa o componente Java indicado no JSON oficial, verifica caminho e versão com `java -version`, tenta reparar e passa o caminho absoluto ao Fabric e à execução. Para versões antigas sem metadados, usa jre-legacy (Java 8). O Java fica no runtime do slot EGC; não usa JAVA_HOME nem PATH; não instala JDK no sistema. O runtime da outra sessão continua separado, como antes.
- WebView2: detecta o runtime, pede consentimento se ausente e chama o bootstrapper oficial Microsoft, com validação Authenticode e instalação sem solicitar elevação. É um componente compartilhado, não uma versão fixa privada. Falhas de política ou conexão ainda exigem diagnóstico. Windows 10/11 x64, .NET Framework e drivers compatíveis permanecem requisitos de sistema.
- Python: mantém a distribuição privada existente e reforça a verificação de módulos durante o CI, incluindo Tcl/Tk, SSL e bibliotecas de jogo. O bootstrap verifica arquivos essenciais antes de reutilizar a extração. Não removemos bibliotecas arbitrariamente para reduzir tamanho.
- API GitHub: o código local só contém referências diretas à API na instrumentação/testes. O manifesto de atualização permanece em URL estática e sob demanda. Diagnóstico inicia antes da interface; registra tentativas, categoria da rota, origem e respostas de requests sem URLs completas, tokens ou parâmetros. Não cobre WebView2, processos Java, tráfego de terceiros ou Azure. Ainda não comprovamos a origem das 60 chamadas; precisamos do github-*.log do usuário e do catálogo remoto. Não use tokens no cliente.
- CI: preserva metadados, atestação, SHA-256 e publicação automática sem sobrescrever tags. Limpa runtime antigo no runner e ignora árvores de distribuição na compilação. Novo teste real de instalação Fabric 1.21.1/0.16.0 com PATH sem Java, em diretório temporário, antes do build. Requer rede para downloads oficiais; não testa o modpack real. Teste a branch via PR antes do merge (não publica).

## Validação realizada neste ambiente
- 53 testes Python passaram (incluindo 6 novos testes simulados); 8 verificações JS passaram; compileall passou. Não houve compilador Windows, WebView2 real, biblioteca de jogo instalada nem execução do smoke test real aqui. O GitHub Actions deve confirmar esses itens e a compilação nativa. Não foi publicado EXE nem release.

## Como validar
1. Aplique a correção na DEV, em uma branch. Compare arquivos com mudanças mais recentes. Não copie Python, AppData ou modpacks para Git.
2. Abra PR para main e aguarde CI. Não faça merge se o smoke test falhar.
3. Baixe o artifact EGC-Launcher-DEV-Build, extraia e teste EXE em Windows limpo com usuário comum, sem Java/Python/Minecraft instalados. Teste o Cobblemon real, reparo, rede interrompida e limite API esgotado.
4. Confirme que o Java é baixado para LocalAppData do EGC, teste o WebView2 ausente, Microsoft e recursos sociais. Após sucesso, merge para publicar automaticamente a 0.1.25 (se a tag ainda não existir).
