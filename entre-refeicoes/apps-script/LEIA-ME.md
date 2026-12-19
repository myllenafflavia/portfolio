# Entre Refeições no Google Apps Script

1. Abra a planilha "Entre Refeições — registros" → **Extensões → Apps Script**.
2. Apague o conteúdo de `Código.gs` e cole o de `Code.gs` (desta pasta).
3. Clique em **+ → HTML**, chame o arquivo de **index** e cole o conteúdo de `index.html` (desta pasta).
4. **Implantar → Nova implantação → App da Web** — Executar como: **Eu**; Quem tem acesso: **Somente eu**.
5. Autorize quando o Google pedir (o script precisa editar a planilha) e abra a URL gerada.
6. Adicione o link à tela inicial do celular.

Se mudar o app, rode `python3 apps-script/build.py`, cole o novo `index.html` e use **Implantar → Gerenciar implantações → Editar → Nova versão**.
