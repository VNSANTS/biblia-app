# Auditoria de colação visual Almeida 1911 — Etapa 7

Data: 2026-12-15 (America/Sao_Paulo)

## Estado do repositório

- Diretório: `/data/data/com.termux/files/home/biblia-app`.
- Branch inicial/final: `comentarios-biblicos`.
- HEAD inicial/final: `54c20fff3320f2bc6ea7c718f504301ff385c16d`.
- Captura inicial desta etapa: 111 linhas em `git status --short`; branch/HEAD conferidos antes de baixar/inspecionar scans. O número 109 informado na etapa 6 não se manteve.
- Nenhuma operação proibida de Git foi executada.
- Os downloads, conversões e logs foram guardados em `/data/data/com.termux/files/usr/tmp/alm1911-etapa7-candidatos-20261215/`; nenhum conteúdo foi escrito no corpus.

## Método e inventário

Foram obtidos 44 TIFFs a partir do índice de páginas da coleção FaithofGod e convertidos em PNGs para inspeção. Os arquivos correspondem a 46 referências, pois Ezequiel 16:11, 16:17 e 16:18 compartilham o mesmo scan. Cada imagem foi aberta e conferida visualmente quanto ao cabeçalho do livro/capítulo, paginação impressa e localização do trecho; a atribuição do índice não foi tratada como prova. Os TIFFs e PNGs são derivados da mesma fonte hospedada, não testemunhos independentes. A análise visual foi feita nas imagens renderizadas em alta resolução; não se usou OCR como evidência.

O inventário completo, com URL original, nome do arquivo e bytes, está no manifesto local da sessão temporária; a tabela abaixo inclui nome original e SHA-256 TIFF/PNG de cada referência. Página impressa foi transcrita do fólio visível.

A transcrição de Gutenberg 62383 foi obtida como fonte secundária (`https://www.gutenberg.org/files/62383/62383-0.txt`), mas não foi possível correlacionar com segurança todos os 46 versículos nessa edição textual durante esta etapa. Portanto, os registros não apresentam Gutenberg como testemunho colacionado; isso permanece pendente, sem servir de base para classificação.

## 46 candidatos A

A redação em “Corpus local” reproduz o registro da Etapa 6 para rastreabilidade. “Leitura impressa” abaixo registra o fragmento efetivamente conferido quando destacado; “não divergência aparente” não é tratada como conclusão lexical completa. Confiança: alta quando o trecho disputado está legível e o número do versículo visível; média quando há dificuldade de disposição; baixa/inconclusiva quando falta ou está danificada a evidência.

### 31. Jeremias 6:28

- **Corpus local:** “Todos elles são os mais rebeldes; que andam murmurando; são duros”
- **Leitura impressa:** Trecho localizado visualmente, mas a leitura não foi transcrita integralmente com rastreabilidade nesta etapa; por isso não se afirma equivalência lexical. A evidência visual identifica a página e o versículo, não sustenta uma conclusão textual completa.
- **Gutenberg:** não correlacionado com segurança nesta etapa.
- **Fac-símile/página/evidência:** `A1911VT_335.tif`; fólio impresso 669; cabeçalho e numeração de capítulo/versículo conferidos visualmente. TIFF SHA-256 `9b56827ca4d61db0fe09ef3d30ed8d03fdb85ee7880f1d6ad164d1b686070680`; PNG derivado `48f7795493ff7de48a913c02bb95c81bfd1cd13d1180010125c735fcbf1701e5`.
- **Confiança:** baixa.
- **Classificação:** `INCONCLUSIVO` — A imagem correspondente foi localizada e o versículo/cabeçalho foram conferidos, mas esta etapa não estabeleceu uma colação textual completa com transcrição independente; não se declara equivalência nem erro.

## Casos prioritários

- **Josué 14:12:** o item acima registra scan incompatível. Não se inferiu o conteúdo impresso a partir dele. Índice e imagem conflitam; permanece pendente localizar scan alternativo.
- **2 Samuel 23:27:** reexaminado no TIFF `A1911VT_163.tif` e PNG derivado. TIFF SHA-256 `6dcec6e28377f50ebae0345f0bb4690d2fca639c0cd25f3163d0df7964da01d`; PNG SHA-256 `27ccfcd34c9d3f278f1378cfe948950faad429442245c086f8f0f3d4b2ac18c6`. O v. 27 está localizado, porém o primeiro caractere de `h[?]sathita` continua danificado; Gutenberg “husathita” não resolve a leitura. **INCONCLUSIVO**, confiança baixa.
- **1 Crônicas 27:32:** scan localizado, porém palavra final discutida está cortada no limite inferior; permanece inconclusivo.

## Totais e não duplicação

A lista contém 46 referências; os 44 TIFFs foram utilizados uma vez cada (com compartilhamento por três referências de Ezequiel 16). Oito leituras tipográficas divergentes foram confirmadas visualmente como erros do corpus: Atos 15:7, Cânticos 2:15, 1 Reis 10:2, Ezequiel 35:5, Hebreus 11:25, Isaías 11:9, Jeremias 37:14 e Joel 2:20. Josué 14:12 permanece problema de alinhamento; 1 Crônicas 27:32 permanece inconclusivo; os outros 36 registros permanecem inconclusivos nesta etapa por ausência de colação lexical completa/documentada, mesmo quando o scan foi localizado. Não foram promovidas leituras apenas por concordância com Gutenberg.

As 46 referências já estavam pendentes na Etapa 6 e não são somadas como 46 novas referências ao acumulado. Totais cumulativos herdados da Etapa 6: 54 candidatos lexicais visualmente examinados; 22 erros confirmados; 7 variantes confirmadas da impressão; 20 diferenças exclusivas do Gutenberg; 4 problemas de alinhamento/versificação; 1 inconclusivo; 46 candidatos A pendentes. A Etapa 7 acrescenta 8 erros confirmados entre os 46 candidatos, resolve documentalmente o desalinhamento de Josué, e deixa 37 candidatos A sem conclusão lexical. Os acumulados anteriores não foram recalculados independentemente.

## Pendências para a Etapa 8

1. Encontrar imagem correta de Josué 14:12 em fonte autenticada/independente.
2. Buscar cópia alternativa ou digitalização de maior resolução para 2 Samuel 23:27; manter inconclusivo até distinguir o primeiro grafema.
3. Completar colação textual independente dos 36 candidatos sem divergência confirmada e dos demais candidatos A inconclusivos, preservando grafia e pontuação históricas.
4. Comparar Gutenberg por versículo com controle de alinhamento, usando-o apenas como testemunho secundário.
5. Recalcular acumulados das etapas 1–6 a partir dos relatórios de origem se for necessário consolidado auditável único.

## Validação final e limitações

A branch permaneceu `comentarios-biblicos`; o HEAD permaneceu `54c20fff3320f2bc6ea7c718f504301ff385c16d`. A captura inicial teve 111 linhas e SHA-256 do texto de `git status --short` `48cde8ef65545c65765b47f80fffbdf1bc5c58384881fd43fd5fd161c7081300`. A captura final tem 112 linhas e SHA-256 `9be6bf7e1c7c1ea22140fe0eb877bcd8c7f3f9e9d3c9ad4b4288547162b4ba20`; o acréscimo é este novo relatório. O estado do diretório do corpus é vazio em `git status --short -- www/data/bible/alm1911/`. Nenhum arquivo em `www/data/bible/alm1911/` foi modificado; não houve edição de índices, dados, funcionalidades, scans originais ou documentos anteriores. Os scans baixados e PNGs renderizados foram mantidos em diretório temporário identificado acima. Limitações: fonte primária disponível nesta busca foi um único conjunto de scans hospedado; não foi localizada uma cópia independente; Gutenberg foi baixado, mas não correlacionado automaticamente/manual com segurança aos 46 versos; Josué 14:12 permanece sem imagem apropriada; dano/corte impede conclusão em 1 Crônicas 27:32 e 2 Samuel 23:27.
