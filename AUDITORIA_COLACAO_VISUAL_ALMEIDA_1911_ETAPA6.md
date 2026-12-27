# Auditoria de colação visual Almeida 1911 — Etapa 6

Data: 2026-12-15 (America/Sao_Paulo)

## Estado do repositório

- Diretório: `/data/data/com.termux/files/home/biblia-app`.
- Branch inicial e final: `comentarios-biblicos`.
- HEAD inicial e final: `54c20fff3320f2bc6ea7c718f504301ff385c16d`.
- Estado inicial capturado antes da auditoria: 109 linhas em `git status --short`, 4.533 bytes, SHA-256 `a42a1731c30e90a0c0a773b1765374f016e3fac3a08daf8d413a539acf34bf10`. O estado contém alterações preexistentes; todas foram preservadas.
- Não houve checkout, reset, stash, commit, merge ou push.

## Método e cobertura

O relatório da Etapa 5 foi lido integralmente. Os arquivos temporários da Etapa 5 foram recuperados e as imagens dos quatro casos sensíveis foram reabertas. O conjunto recuperado não contém scans das páginas para a lista dos 46 candidatos A. Para cada referência, o texto local foi consultado; não se afirma colação visual nem comparação com Gutenberg. Cada uma permanece INCONCLUSIVO e pendente, sem ser contabilizada como colação concluída. A lista original foi mantida integralmente.

## Correções documentais da Etapa 5

Os placeholders de hash para Levítico 16:10 e 1 Samuel 20:42–43 foram resolvidos. Os hashes SHA-256 dos TIFFs e PNGs foram recalculados e conferidos com o inventário existente. Os valores e a limitação documental estão em [relatório complementar](AUDITORIA_COLACAO_VISUAL_ALMEIDA_1911_ETAPA5_CORRECOES_DOCUMENTAIS.md). O relatório da Etapa 5 não foi modificado.

## Reexame dos quatro casos sensíveis

### Deuteronômio 4:4

- **Texto local:** “Porém vós, que vos che*astes ao Senhor vosso Deus, hoje todos estaes vivos.”
- **Impressão:** “Porém vós, que vos chegastes ao Senhor vosso Deus, hoje todos estais vivos.” A palavra está na coluna de Deuteronômio 4, página impressa 177; o caractere `g` tem dano localizado, mas é discernível na imagem integral reaberta.
- **Gutenberg:** “chegastes” (registro da Etapa 5).
- **Fac-símile/evidência:** `A1911VT (89).tif`, PNG reaberto `20__pt__Portuguese__1911__Deuteronomio__A1911VT%20(89).png`. TIFF SHA-256 `2836d8895630ebfd6a19bae3742269f9bff3fa476b25bb174bcb5b473fcf0737`; PNG SHA-256 `05cad7cb2d158886a657c5a35f205c317220e32cfe98368b652acc581328b5f8`. Os números dos vv. 4 e 5 e o texto do v. 4 são visíveis.
- **Confiança/classificação:** média; **ERRO_CONFIRMADO_NO_CORPUS**, conforme a transcrição local reportada na Etapa 5 e a leitura impressa reexaminada. Dano pontual permanece registrado como limitação.

### Salmos 38:1

- **Texto local:** “A Senhor, não me reprehendas na tua ira, nem me castigues em teu furor.”
- **Impressão:** “A SENHOR, não me reprehendas na tua ira, nem me castigues em teu furor.” A inicial observada é `A`; a caixa alta de SENHOR foi preservada como característica tipográfica. A imagem não sustenta `Ó`.
- **Gutenberg:** “Ó Senhor, não me reprehendas na tua ira, nem me castigues em teu furor.”
- **Fac-símile/evidência:** `A1911VT (264).tif`, página impressa 526; PNG reaberto `10__pt__Portuguese__1911__Psalmos__A1911VT%20(264).png`. TIFF SHA-256 `e99385c7a364d0aed9eb18813ae7453f7c2edcabd2b48174edb687d210b37661`; PNG SHA-256 `c471c4fe5691b098c9f94e0b8f9dcea6c1ee16a0524c2eb46267bd945e2b5da4`. Cabeçalho “PSALMOS 37, 38” e v. 1 estão identificáveis.
- **Confiança/classificação:** média; **DIFERENCA_EXCLUSIVA_DO_GUTENBERG**. A impressão e o corpus local coincidem na inicial A. A divergência de Gutenberg não constitui erro local.

### 2 Samuel 23:27

- **Texto local:** “Abiezer, anathothita, Mebunnai, hsathita,”.
- **Impressão:** a linha do v. 27 mostra “Abiezer, anathothita, Mebunnai, h[?]sathita”. O primeiro sinal da palavra disputada continua danificado/ambíguo e não decide entre a forma local e a do Gutenberg.
- **Gutenberg:** “husathita” (registro da Etapa 5).
- **Fac-símile/evidência:** `A1911VT (163).tif`, página impressa 324; PNG reaberto `21__pt__Portuguese__1911__2Samuel__A1911VT%20(163).png`. TIFF SHA-256 `6dcec6e28377f50ebae0345f0bb4690d2fca639c0cd25f3163d0df7964da01d`; PNG SHA-256 `27ccfcd34c9d3f278f1378cfe948950faad429442245c086f8f0f3d4b2ac18c6`. O v. 27 e os números adjacentes estão visíveis, mas não a letra decisiva.
- **Confiança/classificação:** baixa para leitura lexical; **INCONCLUSIVO**. Não se promove a forma a leitura confirmada.

### Josué 14:12

- **Texto local:** “Agora pois dá-me este monte de que o Senhor fallou aquelle dia: pois n'aquelle dia tu ouviste que os enakins estão ali, e grandes e fortes cidades ha ali: porventura o Senhor será comigo, para os expellir, como o Senhor disse.”
- **Impressão:** o trecho de Josué 14:12 não aparece na imagem indexada; ela exibe Josué 15–17.
- **Gutenberg:** não comparado nesta etapa.
- **Fac-símile/evidência:** índice indicado na Etapa 5 como `14:12–17:13`; `A1911VT (114).tif`, PNG reaberto `19__pt__Portuguese__1911__Josue__A1911VT%20(114).png`, páginas impressas 226–227. TIFF SHA-256 `ca8c14fbff7a68edc6c2cd81b5cf22012b42487290036b6e3d9c57c047a4d277`; PNG SHA-256 `5b5703672ddbcf9af1d30af0a94a36f7dd7d25f5173d8630f669b1fa01cb5ad5`.
- **Confiança/classificação:** alta quanto à divergência visível índice-imagem; **PROBLEMA_DE_ALINHAMENTO_OU_VERSIFICACAO** para o mapeamento. A leitura de 14:12 continua não colacionada.

## Continuidade dos 46 candidatos A

O texto local abaixo foi consultado em `www/data/bible/alm1911/`. Para todos, não foi localizado nesta etapa o fac-símile da página-alvo; texto impresso, evidência visual e Gutenberg ficam explicitamente não disponíveis. Todos são INCONCLUSIVO e continuam pendentes, sem inferência de erro do corpus.

1. **1 Crônicas 27:32** — “E Jonathan, tio de David, era do conselho, homem entendido, e tambem escriba: e Jehiel, filho de Hacmoni, estava com os filhos do rei.” A imagem anterior mostra apenas o início do v. 32; a palavra disputada não está legível integralmente. **INCONCLUSIVO.**
2. **1 João 2:13** — “Paes, escrevo-vos, porque conhecestes Mancebos, escrevo-vos, porque vencestes o maligno. Filhos, escrevi-vos, porque conhecestes o Pae.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
3. **1 Reis 10:2** — “E veiu a Jerusalem com um mui grande exercito; com camelos carregados de especiarias, e muitissimo oiro, e pedras preciosas: e veiu a Salom o, e disse-lhe tudo quanto tinha no seu coração.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
4. **1 Reis 11:20** — “E a irmã de Tachpenes lhe pariu a seu filho Genubath, o qual Tachpenes criou na casa de Pharaó: a Genubath estava na casa de Pharaó, entre os filhos de Pharaó.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
5. **1 Reis 8:46** — “Quando peccarem contra ti (pois não ha homem que não peque), e tu te indignares contra elles, e os entregares ás mãos do inimigo, para que os que os captivarem os levem em captiveiro á terra do inimigo, quer longe ou perto esteja,” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
6. **2 Coríntios 3:13** — “E não somos como Moysés, que punha um véu sobre a sua face, para que os filhos de Israel não fitassem os olhos no fim do que era transitorio.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
7. **Atos 15:7** — “E, havendo grande contenda, levanou-se Pedro e disse-lhes: Varões irmãos, bem sabeis que já ha muito tempo Deus me elegeu d'entre nós, para que os gentios ouvissem da minha bocca a palavra do evangelho, e cressem.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
8. **Cânticos 2:15** — “Tomae-nos as raposas, as raposinhas, que fazem mal ás vinhas, poque as nossas vinhas estão em flor.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
9. **Efésios 4:16** — “Do qual todo o corpo, bem ajustado, e ligado pelo que todas as juntas lhe subministram, segundo a operação de cada parte na sua medida, toma augmento do corpo, para sua edificação em amor.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
10. **Ezequiel 16:11** — “E te ornei com ornamentos, e te puz braceletes nas mãos e um collar á rodo do teu pescoço.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
11. **Ezequiel 16:17** — “E tomaste as tuas joias de enfeite, que eu te dei do meu oiro e da minha prata, e fizeste imagens do homens, e fornicaste com ellas.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
12. **Ezequiel 16:18** — “E tomaste os teus vestidos bordados, e os cobriste; e o meu oleo e o meu perfume pozeste diante d'ellas.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
13. **Ezequiel 22:15** — “E espalhar-te-hei entre as nações, e espalhar-te-hei pelas terras, e cosumirei a tua immundicia.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
14. **Ezequiel 26:6** — “E suas filhas, que estiveram no campo, serão mortas a espada; e saberão que eu sou o Senhor.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
15. **Ezequiel 35:5** — “Porquanto guardas inimizade perpetua, e fizeste derramar os filhos d'Israel pela violencia da espada no tepmo da extrema iniquidade,” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
16. **Ezequiel 43:13** — “E estas são as medidas do altar, pelos covados; o covado é um covado e um palmo: e o seio d'um covado de altura, e um covado de largura, e o seu contorno da sua borda ao redor, d'um palmo; e zesta é a base do altar.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
17. **Ezequiel 4:16** — “Então me disse: Filho do homem, eis que eu quebranto o sustento do pão em Jerusalem, e comerão o pão por peso, e com desgosto; e a agua beberão por medida, e com espanto;” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
18. **Hebreus 11:25** — “Escolhendo antes ser maltratado com o povo de Deus de que por um pouco de tempo ter o gozo do peccado;” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
19. **Hebreus 12:27** — “E esta palavra: Ainda uma vez, mostra a mudança das coisas moveis, co*uo coisas feitas, para que as immoveis permaneçam.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
20. **Hebreus 8:8** — “Porque, reprehendendo-os, lhes diz: Eis que virão dias, diz o Senhor, em que com a casa de Israel e com a casa de Judah estabelecerei um novo concerto,” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
21. **Isaías 11:9** — “Não se fará mal mem damno algum em nenhuma parte de todo o monte da minha sanctidade, porque a terra se encherá do conhecimento do Senhor, como as aguas cobrem o fundo do mar.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
22. **Isaías 32:11** — “Tremei vós que estaes em repouso, e turbae-vos vós, filhas, que estaes tão seguras: despi-vos, e ponde-vos nuas, e cingi com sacco os vossoss lombos.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
23. **Isaías 36:3** — “Então saiu a elle Eliakim, filho de d'Hilkias, o mordomo, e Sebna, o escrivão, e Joah, filho d'Asaph, o chanceller.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
24. **Isaías 58:14** — “Então te deleitarás no Senhor, e te farei cavalgar sobre as alturas da terra, a te sustentarei com a herança de teu pae Jacob; porque a bocca do Senhor o fallou.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
25. **Isaías 60:15** — “Em logar de que foste deixada, e aborrecida, e ninguem passava por ti, te porei uma excellencia perpetua, um gozo de geração em geração.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
26. **Jeremias 10:15** — “Vaidade são, obra d'enganos: no tempo da sua visitação virão o perecer.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
27. **Jeremias 32:24** — “Eis aqui os vallados! já vieram contra a cidade para tomal-a, e a cidade está dada na mão dos chaldeos, que pelejam contra ella, por causa da espada, e da fome, e da pestilencia; e o que fallaste se ez, e eis aqui o estás presenciando.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
28. **Jeremias 37:14** — “E Jeremias disse: Isso é falso, não fujo para o chaldeos. Porém não lhe deu ouvidos; antes Jerias prendeu a Jeremias, e o levou aos principes.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
29. **Jeremias 44:18** — “Mas desde que cessámos de queimar insenso á rainha dos céus, e de lhe offerecer libações, tivemos falta de tudo, e fomos consumidos pela espada e pela fome” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
30. **Jeremias 52:34** — “E, quanto á sua pitança, foi-he dada pitança ordinaria do rei de Babylonia, porção quotidiana, no seu dia, até o dia da sua morte, todos os dias da sua vida.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
31. **Jeremias 6:28** — “Todos elles são os mais rebeldes; que andam murmurando; são duros”. A página consultada anteriormente termina antes do restante do segmento disputado; não permite concluir. **INCONCLUSIVO.**
32. **Joel 2:20** — “E aquelle que é do norte farei partir para longe de vós, e lançal-o-hei em uma terra secca e deserta: a sua face para o mar oriental, e a sua extremidade para o mal occidental; e subirá o seu fedor, e subirá a sua podridão; porque fez grandes coisas.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
33. **Josué 14:12** — “Agora pois dá-me este monte de que o Senhor fallou aquelle dia: pois n'aquelle dia tu ouviste que os enakins estão ali, e grandes e fortes cidades ha ali: porventura o Senhor será comigo, para os expellir, como o Senhor disse.” A imagem indexada não contém o versículo; ver reexame acima. **INCONCLUSIVO** para a leitura; problema de alinhamento registrado separadamente.
34. **João 15:2** — “Toda a vara em mim, que não dá fructo, a tira; e alimpa toda o que dá fructo, para que dê mais fructo.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
35. **João 6:27** — “Trabalhae, não pela comida que perece, mas pela comida que permanece para a vida eterna, a qual o Filho do homem vos dará; porque a este sellou o Pae, Deus.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
36. **Lucas 2:36** — “E estava ali a prophetiza Anna, filha de Fanuel, da tribo de Aser. Esta era já avançada em edade, e tinha vivido com o marido sete annos, desde a sua virgindade,” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
37. **Marcos 1:7** — “E prégava, dizendo: Após mim vem aquelle que é mais forte do que eu, ao qual não sou digno de, encurvando-me, desatar a correia das suas alparcas.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
38. **Naum 2:1** — “O destruidor subiu diante de ti, guarda tu a fortaleza, observa o caminho, esforça as lombos, fortalece muito a força.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
39. **Oséias 6:5** — “Por isso os cortei pelos prophetas: pela palavras da minha bocca os matei; e os teus juizos sairão como a luz.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
40. **Provérbios 1:4** — “Para dar aos simplice prudencia, e aos moços conhecimento e bom siso;” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
41. **Provérbios 25:9** — “Pleiteia o teu pleito com o teu proximo, e não descubras o segredo d'ontro:” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
42. **Romanos 1:11** — “Porque desejo ver-vos, para vos communicar algum dom espiritual, afim de que sejaes confortados;” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
43. **Romanos 2:26** — “Pois, se a incircumcisão guarda os preceitos da lei, porventura a sua incircumcisão não será reputada como circumcisão?” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
44. **Salmos 111:2** — “Grandes são as obras do Senhor, procuradas por todos os que n'elles tomam prazer.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
45. **Salmos 138:8** — “O Senhor aprefeiçoará o que me toca; a tua benignidade, ó Senhor, dura para sempre; não desampares as obras das tuas mãos.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**
46. **Zacarias 14:10** — “Toda a terra ao redor se tornará em planicie, desde Geba até Rimmon, da banda do sul de Jerusalem, e será exalçada, e habitada no seu logar, desde a porta de Benjamin até ao logar da primeira porta, até á porta da esquina, e desde a torre de Hananeel até aos logares do rei.” Scan-alvo não localizado; Gutenberg não comparado. **INCONCLUSIVO.**

## Controle de duplicação e totais

As 46 referências acima continuam pendentes e não entram na contagem de colações concluídas. Os reexames especiais também não são candidatos novos. Totais cumulativos herdados da Etapa 5: 54 candidatos lexicais visualmente examinados; 22 erros confirmados; 7 variantes confirmadas da impressão; 20 diferenças exclusivas do Gutenberg; 4 problemas de alinhamento/versificação; 1 inconclusivo; 46 candidatos A pendentes. Deuteronômio 4:4 é reclassificação, não nova referência. Salmos 38:1 permanece diferença exclusiva do Gutenberg. 2 Samuel 23:27 permanece inconclusivo. Josué 14:12 tem desalinhamento índice-imagem documentado, sem colação lexical completa. Os totais anteriores foram herdados, não recalculados a partir das tabelas integrais das etapas 1–4; não se afirma auditoria independente dessas somas.

## Pendências para a Etapa 7

1. Recuperar scans autenticados das páginas correspondentes aos 46 candidatos, conferindo índice, página impressa e numeração de versículos antes da leitura.
2. Localizar a página correta de Josué 14:12, sem inferir o mapeamento a partir de uma página incompatível.
3. Buscar imagem mais nítida para resolver a palavra de 2 Samuel 23:27; manter inconclusivo até haver evidência suficiente.
4. Comparar Gutenberg como testemunho secundário e separar suas divergências da leitura impressa.
5. Preservar grafia, pontuação, caixa e formas históricas sem normalização.

## Integridade do corpus

Nenhum arquivo do corpus bíblico foi modificado. Nenhuma correção textual foi aplicada. O estado Git do diretório `www/data/bible/alm1911/` permaneceu sem alterações. Branch e HEAD permaneceram iguais aos registrados no início. Os relatórios novos são documentos de auditoria; todas as alterações preexistentes do repositório foram preservadas.
