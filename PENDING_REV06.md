# PENDÊNCIAS PARA REV06 — Blade Repair Materials Estimate

**Documento gerado em:** 2026-04-28
**Aplicável à versão de referência:** `Blade_Repair_Materials_Estimate - REV05.xlsx`
**Status do app:** alinhado a REV05 estritamente. **Nenhum dado inferido.**

> **Para o gestor da calculadora**: este documento lista materiais que o REV05 introduziu **parcialmente** e que precisam ser finalizados em REV06 antes de poderem ser calculados pelo aplicativo. O motivo é simples: a planilha REV05 declarou esses materiais em uma sheet de roadmap (`Blades_Fabrics`), mas **não atualizou o restante do workbook** (form de entrada, fórmulas SUMIF, catálogo de SAPs, tabela de overlaps). Sem esses dados originais da planilha, o app não tem como calcular sem inventar valores — e o requisito é zero mock data.

---

## Resumo executivo

REV05 trouxe duas evoluções em relação a REV04:

1. **✅ Sheet `Blades_Fabrics` (NOVA, 13×7)** — matriz que mapeia, por modelo de pá, quais fabrics são válidos. **O app já implementa essa filtragem** corretamente em `engine.js → bladeSupports()`. Resolve o bug histórico de SPL/Core sendo plotados em V82/V90/V100/V112.

2. **⚠️ 5 novos materiais listados apenas como rótulos** em `Blades_Fabrics`, mas não conectados ao pipeline de cálculo da REV05. **Estes precisam ser fechados em REV06.**

---

## Materiais pendentes — precisam de fechamento em REV06

| # | Material | Pá | Onde está em REV05 | Onde NÃO está em REV05 |
|---|----------|----|---------------------|------------------------|
| 1 | **Quadrax 850 g/m²** | V82 | `Blades_Fabrics!A7` | LAYUP overlap, Fabrics_aux SUMIF, Fabrics catálogo (SAP), Materials linha de fórmula, Layer Data Input form, Lists |
| 2 | **Quadrax 566 g/m²** | V82 | `Blades_Fabrics!A8` | (idem) |
| 3 | **Biax ±45° 450 g/m²** | V136 | `Blades_Fabrics!F11` | (idem) |
| 4 | **Biax ±45° 200 g/m²** | V136 | `Blades_Fabrics!F12` | (idem) |
| 5 | **Biax ±80° 1200 g/m² (E-glass)** | V136 | `Blades_Fabrics!F13` | (idem). REV05 só tem BIAX1200 HM (`Fabrics!A19 = 29110146`, exclusivo V150) |

---

## Para cada material acima, REV06 precisa preencher:

### A. `Lists` sheet — habilitar tipo/GSM no master de validação
- `Lists!E2:E7` precisa incluir `QUADRAX` (atualmente: BIAX, UD, TRIAX, CORE, SPL, CFM50)
- `Lists!G2:G8` precisa incluir GSMs `200, 450, 566, 850` (atualmente: 600, 900, 936, 1000, 1140, 1200, 1500)

### B. `Layer Data Input` sheet — habilitar combinação no form do usuário
Atualmente C4:E16 tem 13 linhas — uma por combinação válida `MaterialType / GSM / Grade(E ou HM)`. Adicionar:

| Material type | Aerial Weight (GSM) | Grades aplicáveis |
|---------------|---------------------|-------------------|
| QUADRAX       | 850                 | (E ou HM?)        |
| QUADRAX       | 566                 | (E ou HM?)        |
| BIAX          | 450                 | (E)               |
| BIAX          | 200                 | (E)               |
| BIAX          | 1200                | hoje só HM — V136 vai usar E? |

### C. `LAYUP` sheet — overlap span/chord
Atualmente `LAYUP!H4:J16` tem 14 linhas (uma por fabric). Adicionar 5 linhas com **valores reais de engenharia** (dimensões de scarffing/overlap em mm — não vale proporção GSM):

| FABRIC      | SPAN (mm) | CHORD (mm) |
|-------------|-----------|------------|
| QUADRAX850  | ?         | ?          |
| QUADRAX566  | ?         | ?          |
| BIAX450     | ?         | ?          |
| BIAX200     | ?         | ?          |
| BIAX1200 (E-glass, se diferente do HM) | ? | ? |

### D. `Fabrics_aux` sheet — fórmula SUMIF para o weight kg
Adicionar 5 linhas após G26 (TRIAX1500), no mesmo padrão das existentes:
```
G27 = QUADRAX850
H27 = =SUMIF(LAYUP!$A$18:$A$70, Table22[[#This Row],[Material]], LAYUP!$N$18:$N$70) * Table22[[#This Row],[Factor]]
I27 = KG
J27 = 1.2  (ou outro fator de waste)
K27 = Lamination
```
…e renumerar as linhas CFM50/SPL/CORE em sequência.

### E. `Fabrics` catálogo — SAP, descrição completa, unidade
Adicionar linhas em `Fabrics!A_:I_`:

| IN (SAP) | Material | Spec doc | Unit | Unit (antigo) | H (key) | I (kgPerUnit) | Grade |
|----------|----------|----------|------|---------------|---------|---------------|-------|
| ?        | QUADRAX 850g/m² ... | ?      | KG/M²/EA | ?             | QUADRAX850 | ?         | E ou HM |
| ?        | QUADRAX 566g/m² ... | ?      | ?    | ?             | QUADRAX566 | ?         | ?     |
| ?        | BIAX ±45 450g/m² ... | ?     | ?    | ?             | BIAX450   | ?         | E     |
| ?        | BIAX ±45 200g/m² ... | ?     | ?    | ?             | BIAX200   | ?         | E     |
| ?        | BIAX ±80 1200g/m² (E-glass, se distinta da HM 29110146) | ? | ? | ? | BIAX1200_E | ? | E |

### F. `Materials` sheet — linhas com fórmula de quantidade
Adicionar 5 linhas (entre as linhas 78–87 dos outros fabrics) seguindo o padrão:
```
F_n = =IF('Damage Data Input'!$C$1="V150", _xlfn.XLOOKUP(...), _xlfn.XLOOKUP(...))
G_n = QUADRAX850   (ou outro material key)
H_n = =IF('Damage Data Input'!$C$1="V150", ROUNDUP(Fabrics_aux!H_n / Materials!M_n, 0), ROUNDUP(Fabrics_aux!H_n / M_n, 0))
I_n = =_xlfn.XLOOKUP(Table2[[#This Row],[IN]], Fabrics!$A$2:$A$_, Fabrics!$D$2:$D$_)
J_n = 1.2
K_n = Lamination
M_n = =_xlfn.XLOOKUP(Table2[[#This Row],[IN]], Fabrics!$A$2:$A$_, Fabrics!$I$2:$I$_)
```

---

## O que o app faz HOJE com esses materiais pendentes

- O dropdown de Material Type em `Layer Data Input` (Step 2 do app) **não exibe** as opções pendentes — `BLADE_MATERIAL_MAP` em [data.js](static/data.js) lista apenas as combinações de REV05 que estão totalmente conectadas.
- Os 5 materiais são **representados fielmente** via a constante `BLADE_REFERENCE_FABRICS` em [data.js](static/data.js), que espelha exatamente os rótulos da sheet `Blades_Fabrics` do REV05 (sem SAP, sem overlaps, sem dados invenados). Um painel de leitura exclusiva exibe essas fabrics no Step 2 abaixo da tabela de camadas, identificando cada item com a célula de origem (`Blades_Fabrics!A7`, etc.) e o status `SAP: not assigned`.
- Um teste automatizado em [test.js](static/test.js) (`testBladeReferenceFabricsStructure`) verifica que a estrutura de `BLADE_REFERENCE_FABRICS` está correta (V82 = 2 entradas, V136 = 3 entradas, sources corretos).
- Um segundo teste (`testRev05PendingMaterialsAreNotInjected`) **falha intencionalmente** se alguém futuramente tentar adicionar essas opções sem updates correspondentes em STANDARD_OVERLAPS / FABRICS_DB / Lists.
- Os comentários nas linhas correspondentes de [data.js](static/data.js) referenciam este documento e citam as células exatas de `Blades_Fabrics` (`A7`, `A8`, `F11`, `F12`, `F13`).

---

## Checklist de aceite para REV06

Quando o gestor entregar REV06, confirmar:

- [ ] `Lists!E_` inclui `QUADRAX` se aplicável
- [ ] `Lists!G_` inclui GSMs novos
- [ ] `Layer Data Input!C_:E_` tem linha para cada nova combinação
- [ ] `LAYUP!H_:J_` tem **span/chord reais de engenharia** para as 5 fabrics
- [ ] `Fabrics_aux!G_:K_` tem linha SUMIF para cada nova fabric com factor confirmado
- [ ] `Fabrics!A_:I_` tem **SAP real** (não TBD), descrição completa, kgPerUnit
- [ ] `Materials!F_:M_` tem linha com fórmula `IF/XLOOKUP` espelhando as linhas 78–87
- [ ] `Blades_Fabrics` continua como single source of truth da disponibilidade por modelo (sem mudança esperada)
- [ ] Verificar se o BIAX 200gsm (V136) e Quadrax 566 são tão leves que possam exigir tratamento especial (ex.: unidade EA em vez de KG, factor de waste maior)

Após receber REV06, esta pendência deve ser fechada em PR único atualizando:
- `data.js` (BLADE_MATERIAL_MAP, STANDARD_OVERLAPS, FABRICS_DB, MATERIAL_TYPES, GSM_OPTIONS; remover entradas de `BLADE_REFERENCE_FABRICS` conforme migradas)
- `engine.js` (fabricTypes array)
- `test.js` (re-habilitar `testRev05NewMaterials` validando contra os SAPs/overlaps reais de REV06; atualizar `testBladeReferenceFabricsStructure` para refletir entradas removidas)
- `CALCULATION_LOGIC.md` (atualizar a tabela de modelos)
- Apagar este arquivo (`PENDING_REV06.md`).

---

## Anexos — comprovação técnica da pendência

Busca textual exaustiva por `Quadrax`, `850gsm`, `566gsm`, `450gsm`, `200gsm`, `±45`, `±80`, `BI80`, `BI45` em todas as 11 sheets de REV05 retorna apenas:

```
[Fabrics]        B17  'FABRIC HM BI45 600G 1260'   ← BIAX600 HM, V150 (já mapeado, SAP 29116888)
[Fabrics]        B19  'FABRIC HM BI80 1200G 1260'  ← BIAX1200 HM, V150 (já mapeado, SAP 29110146)
[Blades_Fabrics] A7   'Quadrax 850gsm'             ← V82  — APENAS rótulo
[Blades_Fabrics] A8   'Quadrax 566gsm'             ← V82  — APENAS rótulo
[Blades_Fabrics] F11  'Biax ±45 450gsm'            ← V136 — APENAS rótulo
[Blades_Fabrics] F12  'Biax ±45 200gsm'            ← V136 — APENAS rótulo
[Blades_Fabrics] F13  'Biax ±80 1200gsm'           ← V136 — APENAS rótulo
```

Os hits em `Fabrics!B17` e `B19` são as fabrics HM do V150 já completamente mapeadas (`BIAX600 HM` = SAP 29116888, `BIAX1200 HM` = SAP 29110146). `BI45`/`BI80` é abreviação Vestas para o ângulo do weave (Biax ±45° / Biax ±80°) — não são GSMs.

Conclusão: os 5 materiais novos do `Blades_Fabrics` existem em REV05 **somente como labels**.


---

## Prato suporte (backing pad) de 150mm — aguardando número de item

**Situação:** a revisão de ferramentas (ago/2026) consolidou o desbaste nas
excêntricas de **125mm** e deixou a de **150mm** exclusivamente para o
acabamento, porque o **K220 só existe em 150mm** no catálogo.

**A lacuna:** o catálogo tem prato suporte apenas em 125mm
(`29196703`, REAR DISK RUBBER 125mm). Não há prato de 150mm — ou seja, a lista
manda comprar o disco K220 de 150 sem o suporte para montá-lo. A inconsistência
é anterior a esta revisão: já existiam discos de 150 sem prato correspondente.

**O que falta:** o número de item do backing pad de **150mm com 9 furos**.

A busca oficial por K220 (ago/2026) confirmou dois pontos: **não existe K220 em
125mm** — todos os grãos de acabamento são Ø150, o que torna a excêntrica de 150
insubstituível — e o prato de acabamento adotado (`29196720`, GRIND PLATE ø150
K220) é de **9 furos**, para extração de pó. O suporte precisa do mesmo padrão
de furos; o de 125mm que temos (`29196703`) é sem furos, ou seja, os dois
sistemas não são intercambiáveis.

**Por que não foi preenchido:** política de zero-mock — número de item não se
deduz. Assim que o almoxarifado confirmar, basta adicionar em
`CONSUMABLE_TOOLS` com `calcQty` espelhando o de 125mm.

**Alternativa descartada:** padronizar tudo em 125mm não é possível — a busca
oficial mostrou que K220 só existe em Ø150.


---

## Kits de serration versão 1 — V112 / V117 / V126 sem número

A WI 0052-7690 V03 (Installation and removal of version 1 serration, tabela
8-1) lista os kits versão 1 de **V112, V117 e V126 como "TBC"** — o próprio
documento não tem o número. Só V90 (`29058631`) e V100 (`29057488`) têm número
de kit v1 e entraram no catálogo `SPECIAL_REPAIRS`.

Se aparecer pá com serration **versão 1** nesses três modelos, buscar o número
no SAP antes do pedido (ou tratar por componente individual — tabela 8-2 da
mesma WI, SAPs 29037908–29043964). Lembrete da WI 0061-8905: versões 2 e 2.1
não são intercambiáveis com a 1.


---

## Kit de serration V110 — RESOLVIDO: não existe kit fechado

Confirmado pelo usuário (ago/2026): o V110 **não tem número de kit** — as
peças de serration (1A–6A, SAPs 29058910–29058915) são pedidas
**individualmente**. A variante no dropdown reflete isso ("no kit — order
parts by radius") e a busca por raio identifica a peça de cada posição. Não
há pendência.


---

## V112 — peso do rolo do item 78000366 (BIAX ±45 450)

As camadas BIAX 450 e BIAX 1800 da V112 entraram em set/2026 com número de item
próprio da pá (`78000366` e `78000311`), informados pelo time.

**O que está fechado:** `78000311` (BIAX 1800) é rolo fechado de **20,1 kg** —
confirmado, e é isso que divide o peso calculado para virar quantidade.

**O que falta:** o peso do rolo do **`78000366`**. Como ele é o mesmo tecido
biax ±45 450 do `29219676`, só que com o número da V112, o catálogo **herda** o
rolo do item padrão (35 m / 20 kg) via spread em `BLADE_FABRIC_OVERRIDES`, em
vez de repetir um tamanho de rolo não conferido. Se o almoxarifado confirmar que
o `78000366` vem em rolo diferente (a descrição *55M DRY BIAX SHELL* foi lida
como "pá de 55 m", não "rolo de 55 m"), basta trocar `kgPerUnit` na entrada
`V112.BIAX450` de [data.js](static/data.js) — nada mais muda.

**Também pendente:** a descrição oficial do `78000311`. Hoje o catálogo usa
`BIAX 1800 G/M2 (roll 20.1 kg)`, montada a partir dos dados informados.


---

## AMPREG 30 com core PVC — contagem de kits ou área de core?

Com o Grade A PVC (`78000056`) entrando em set/2026, apareceu uma pergunta que
a REV05 não tinha como responder: o termo `H29` da fórmula do AMPREG 30 é uma
**contagem de kits de core**, somada ao peso de tecido antes de dividir por
1,26. Na REV05 só existia um tamanho de kit, então "contagem de kits" e "área
de core" davam na mesma. Agora não dão: o kit de PVC tem 1,21 m² contra 2,4 m²
do PET, então **a mesma área de core vira o dobro de kits** — e, pela fórmula,
mais resina.

Exemplo real (4,774 m² de core, V136, Middle): PET → 2 kits → 8 EA de AMPREG;
PVC → 4 kits → 9 EA.

**O que o app faz hoje:** segue a leitura literal da REV05 — conta kits, cada
grade com o divisor dele. Escolhi esse lado porque erra para cima (sobra
resina, não falta em campo) e porque não altera nenhum número de pilha sem PVC.

**O que decidir:** se a resina deve acompanhar a **área de core** em vez da
contagem de kits, a mudança é pequena — trocar o termo `c` no `calcQty` do
`29157769` em [data.js](static/data.js) por algo baseado em m². Vale confirmar
com quem consome a resina em campo se 4 painéis menores realmente pedem mais
resina que 2 painéis maiores da mesma área total.


---

## Phase-out "Sep 26" — três pontas soltas

A lista de descontinuação de set/2026 atingiu 5 itens do catálogo. Dois foram
trocados e o veil ficou com os dois números. Sobraram três pendências:

**1. UD 600 (`29007004`) — RESOLVIDO (out/2026).** A coluna *Followup material*
de set/26 dizia apenas "Refer Md04 Text", sem número, e o item ficou intocado.
O time confirmou depois o substituto: **`29238496`** — *FABRIC,E-GLASS,UD 0,
600 g/m², 600 mm*, rolo de 14 m com peso líquido **6,17 kg**, vendido por
unidade. Já está no catálogo. Fecha também a ressalva da substituição do
UD 1140, que agora desemboca num item em linha.

**1b. UD 1140 (`S096486`) — RESOLVIDO** por substituição guiada, não por troca
de número. A lista `phase_Out_to_new_material` (out/2026) aponta `29238496`,
que é um UD de **600 g/m²**, não de 1140. Por decisão do time, escolher UD 1140
no seletor avisa que não há número de item e oferece **2× UD 600**; confirmando,
as duas telas entram no lugar. Ver `FABRIC_ITEM_SUBSTITUTIONS` em `data.js` e a
seção correspondente de `CALCULATION_LOGIC.md`.

**2. Unidade do veil CFM50** — a planilha marca os substitutos
(`29264730`/`29264731`) como **EA**, mas não veio tamanho de embalagem. O
catálogo segue em **KG** (0,05 kg/unidade), que é o que a fórmula usa hoje.
Quando o tamanho da embalagem aparecer, dá para converter.

**3. Nenhum substituto em KG** — a preferência do time é comprar por quilo, não
por rolo. Na lista inteira (133 itens com substituto) **só um** followup é
vendido por KG (`29301909`, resina Sikaforce), e não é item nosso. Os dois
tecidos trocados foram de KG para rolo porque não havia alternativa. Se
aparecer versão em quilo desses biax, vale trocar de volta.


---

## Veil CFM50 — as duas listas oficiais discordam

- `Phased out - Sep 26` diz que o substituto de `29023582` é
  **"29264730 & 29264731"** (dois IDs de veil).
- `phase_Out_to_new_material` (out/2026) diz que é **`29227309`**, que é
  **BREATEX 150 GSM** — o respirador que já temos no catálogo como consumível,
  e que não cumpre a função de um veil de superfície na infusão.

O catálogo **mantém `29264730 / 29264731`** (decisão do time, out/2026), por ser
o que faz sentido funcionalmente. Se a área de materiais confirmar que o veil
saiu de linha sem equivalente, a conversa muda: aí é decidir se o CFM50 some do
BOM (afeta V110, V136, V150 e V162) em vez de apontar para um breatex.


---

## Luvas Ansel XL preta (`218455`) — consumo não definido

Em out/2026 as luvas **nitrílicas descartáveis** (`218173`) passaram a ser
calculadas por par: **6 pares por técnico por dia**, com 4 técnicos no reparo
interno e 3 no externo. Antes saíam como quantidade fixa herdada da REV05.

A **Ansel XL preta** (`218455`) ficou de fora dessa regra de propósito: é luva
de trabalho reutilizável, e 6 pares por técnico por dia daria 144 pares num
reparo de 6 dias — número sem sentido para luva que não é descartável. Ela
segue na **quantidade fixa de 3** que vem da REV05.

**O que falta:** quantos pares de Ansel por técnico (por reparo, ou a cada
quantos dias). Com esse número, é trocar o `calcQty` dela em `PPE_ITEMS`
([data.js](static/data.js)) no mesmo padrão da nitrílica.


---

## Pistola para a SikaForce 7818 (`29035907`) — não definida

Em dez/2026 entrou a etapa **Bonding (SikaForce 7818)** (`Bonding7818`), para
pedir 7818 em reparo sem core, como erosão. A quantidade de cartuchos usa a
mesma conta do Sikapower 1200.

As três pistolas dispensadoras do catálogo (`VT20020580`, `29035578`,
`20032802`) continuam saindo **só com a etapa Bonding do Sikapower 1200**. A
etapa nova não puxa nenhuma delas de propósito: não há fonte dizendo qual
pistola serve o cartucho de 195 mL da 7818.

**O que falta:** qual pistola (item number) se usa com a 7818. Com esse dado, é
acrescentar `s.Bonding7818 > 0` na condição do item certo em `TOOLS`
([data.js](static/data.js)).
