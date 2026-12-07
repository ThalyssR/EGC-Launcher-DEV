# Seguranca e procedencia — EGC Launcher DEV

O EGC Launcher e um launcher independente mantido pela comunidade ElGatoCarioca, sem afiliacao com Mojang ou Microsoft. A licenca MIT aplica-se ao codigo proprio, nao aos componentes de terceiros.

## Publicacao

Os artefatos publicados em https://github.com/ThalyssR/EGC-Launcher-DEV/releases sao compilados pelo GitHub Actions apos os testes. O manifesto e os hashes SHA-256 sao gerados a partir dos arquivos finais. Em repositorios publicos, o workflow gera atestados de procedencia para EXE, ZIP e manifesto. Em repositorios privados, a etapa fica desativada para nao exigir GitHub Enterprise Cloud.

A assinatura Authenticode depende de um certificado legitimo de assinatura de codigo. Este pacote nao fornece um certificado nem afirma que os executaveis estejam assinados. Nao desativamos o Windows Defender, o SmartScreen ou o Smart App Control, nem criamos exclusoes automaticas.

## Verificacao

No PowerShell, dentro da pasta do EXE baixado:

```powershell
Get-FileHash .\EGC-Launcher-DEV.exe -Algorithm SHA256
Get-AuthenticodeSignature .\EGC-Launcher-DEV.exe
```

Compare o hash com o arquivo .sha256 da mesma release. NotSigned significa sem assinatura Authenticode. Com GitHub CLI instalado e autenticado, para uma release atestada:

```powershell
gh attestation verify .\EGC-Launcher-DEV.exe -R ThalyssR/EGC-Launcher-DEV
```

A atestacao comprova origem e integridade, nao ausencia de malware nem reputacao SmartScreen. Se houver suspeita de falso positivo, analise a deteccao e envie o executavel publico final a https://www.microsoft.com/en-us/wdsi/filesubmission. Nao envie arquivos privados ao VirusTotal.
