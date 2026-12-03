# FPV Bando: simulador de drone FPV

Simulador de drone FPV com seis cenários de treino, cada um com um circuito de gates cronometrado.
O primeiro foi o bando industrial (silos, chaminé, fábrica em ruínas), inspirado no vídeo
[THE MEGA FPV LINE](https://www.youtube.com/shorts/YSL8-A-ah6Y).

## Rodar

```bash
npm install
npm run dev        # abre em http://127.0.0.1:5173
npm test           # testes da física e do input (Vitest)
npm run build      # typecheck + build de produção em dist/
npm run deploy     # build + publica na Cloudflare (precisa de `npx wrangler login` uma vez)
```

No ar em **https://fpv.edumoraes.dev.br**: um Worker da Cloudflare só com arquivos estáticos (o build em `dist/`),
configurado em `wrangler.jsonc`. O `wrangler deploy` cria sozinho o registro DNS e o certificado do subdomínio.

## Cenários

O jogo abre na lista de cenários; durante o voo, `T` (ou `Back`/`Share` no controle) volta para ela, e o
painel de configurações (`Esc`) também troca. Cada cenário carrega sob demanda e fica salvo como o último usado.

| Cenário | Nível | Circuito | Treina |
| --- | --- | --- | --- |
| Campo de treino | Iniciante | plataformas de pouso em quatro alturas, slalom de bandeiras, gate no topo de uma torre, túnel de 18 m, anéis e paredes com janelas cada vez menores | pairar, pousar, curvas fechadas, aberturas pequenas |
| Pista de corrida | Intermediário | 8 gates no estilo MultiGP: arcos, gate duplo, dive gate numa torre de 10 m, com arquibancadas e boxes | linha de corrida e constância |
| Floresta | Avançado | trilha em laço na mata fechada: troncos para passar por baixo, anel de pedra, gruta num paredão, vãos entre árvores e pedras | voo de proximidade e mudanças rápidas de direção |
| Cidade | Intermediário | 9 gates pelas ruas: pórticos de sinalização, por baixo e por cima de um viaduto, obra na pista, vão entre caminhões | esquinas e voo baixo entre obstáculos |
| Pista de skate | Avançado | pirâmide, estrutura de madeira (vão de 2,6 × 1,7 m), half-pipe, bowl de 4 m e corredor de 3 m entre rampas | freestyle de proximidade e gaps apertados |
| Bando industrial | Avançado | fábrica em ruínas, silos com frestas, chaminé, torre do elevador oca, caixa d'água | freestyle: mergulhos e voo por dentro de prédios |

O gate branco é a largada: o cronômetro começa ao passar por ele armado, e o próximo gate pisca na cor
verde. Os gates só contam no sentido do circuito. A melhor volta de cada cenário fica salva no navegador.

## Controles

| Teclado (Mode 2)       |                                  |
| ---------------------- | -------------------------------- |
| `W` / `S`              | acelerador (fica onde parar)     |
| `A` / `D`              | yaw                              |
| `↑` `↓` ou `I` `K`     | pitch                            |
| `←` `→` ou `J` `L`     | roll                             |
| `X`                    | corta o acelerador               |
| `Espaço`               | armar / desarmar                 |
| `R`                    | recomeçar do início              |
| `T`                    | trocar de cenário                |
| `M`                    | modo Acro ⇄ Angle                |
| `C`                    | câmera FPV / perseguição / visada |
| `Esc`                  | configurações                    |
| `H` / `N` / `F`        | ajuda / som / tela cheia         |

**Gamepad** (Xbox e similares): stick esquerdo = só acelerador, direito = pitch + roll. Sem yaw no stick
esquerdo: o eixo X dele não tem trava, e o polegar escorregando ao acelerar girava o drone sem querer. A curva
sai do stick direito, com a curva coordenada (veja Física). Para voltar a ter yaw: `Esc` → Controle → Yaw → Eixo 0.
`A` arma, `B` recomeça, `Y` modo, `X` câmera, `Back` cenário, `Start` configurações. Na lista de cenários,
o stick direito ou o direcional escolhe, `A` confirma e `B` fecha.

**DualShock 4 (PS4)**: reconhecido sozinho ao conectar (USB ou Bluetooth), com a mesma disposição.
`✕` arma, `○` recomeça, `△` modo, `□` câmera, `Share` cenário, `Options` configurações, e vibra ao bater.
O acelerador fica no stick esquerdo, que volta para o meio (50%): para armar, segure-o embaixo e aperte `✕`.
O jogo escolhe a predefinição conforme o layout que o navegador entrega: "standard" (Chrome/Chromium)
ou o layout bruto do kernel Linux, em que os gatilhos L2/R2 ocupam os eixos 2 e 5. Um mapeamento
personalizado nunca é sobrescrito.

**Curvas do controle** (gamepad e DualShock 4; `Esc` → Controle): como o "weight"/"expo" do EdgeTX.
Sticks de gamepad são curtos, então o padrão é peso 100% e expo 0,5 em roll/pitch/yaw: até 60% do curso
o drone só muda de direção (meio stick ≈ 70°/s, 60% ≈ 105°/s), e o fim do curso vai até a rate toda
(667°/s), então o flip sai de um movimento brusco, com um roll de 360° em ~0,55 s. O meio do stick do
acelerador vale o hover (23%, com expo 0,4): soltando o stick o drone quase para no ar. O rádio fica
linear (ele tem as próprias curvas). As curvas não afetam o teclado.

**Como voar para a frente** (Acro, como no drone de verdade): dê um toque no pitch para inclinar o drone
e solte o stick, porque ele fica nessa inclinação. Daí o acelerador (stick esquerdo) dá a velocidade e o
stick direito só muda a direção. Segurar o stick direito faz o drone continuar girando (é assim que se faz
um flip). A câmera FPV vem inclinada 30° para cima: voando com o horizonte no meio da tela, o drone está
deitado ~30° e o acelerador empurra mais para a frente do que para cima.

**Rádio RC** (EdgeTX/OpenTX como joystick USB): em `Esc` → Controle, escolha a predefinição
"Rádio RC USB (AETR)" e use **Detectar** em cada canal (mexa o stick no sentido indicado:
o jogo descobre o eixo e se precisa inverter). A chave de armar pode ser um eixo (CH5).

O jogo usa a entrada que foi mexida por último (teclado ou controle), ou a que for fixada nas configurações.

## Física (src/physics)

- Corpo rígido 6DOF integrado a 240 Hz (passo fixo, render interpolado).
- Quad 5" de freestyle: 650 g, empuxo/peso 7:1 (ajustável), hover em ~23% de acelerador,
  ~140 km/h de velocidade máxima, ~17 m/s de queda livre "de barriga".
- Motores com atraso de primeira ordem (25 ms), curva empuxo ∝ comando^1.5, idle de airmode.
- Perda de empuxo quando o ar entra rápido pela hélice (subidas e mergulhos com acelerador).
- Arrasto linear + quadrático anisotrópico (o topo do quad, com as hélices, tem mais área).
- **Acro** (padrão): os sticks comandam velocidade angular pela curva de rates do Betaflight
  (RC Rate / Super Rate / Expo); com o stick no centro o drone mantém a atitude.
  **Angle**: auto-nivelado, inclinação máxima de 55°.
- **Curva coordenada** (padrão ligada, `Esc` → Voo): como o "Coordinated Turn" do DJI FPV. Em voo, o
  controlador soma um yaw em torno da vertical igual à taxa com que a trajetória faz a curva (aceleração
  lateral do empuxo / velocidade). Inclinar com o stick direito e soltar já faz a curva, com o nariz
  seguindo a trajetória. Some parado, voando para trás, sem empuxo e de cabeça para baixo (o flip volta
  ao mesmo rumo). No rádio RC o yaw continua no stick esquerdo (Mode 2); no gamepad o esquerdo só acelera.
- Colisão esfera × chão / caixas / cilindros / malha de triângulos (os modelos prontos colidem pela própria
  malha, indexada numa grade de 4 m), com restituição e atrito de Coulomb. Um teste contínuo com a posição do
  passo anterior impede atravessar paredes finas em alta velocidade.
  Impacto acima de 7 m/s derruba o drone (crash pode ser desligado nas configurações).

Convenções: eixos do corpo +X direita, +Y topo, −Z frente; stick de pitch +1 = para frente (nariz para baixo).

## Estrutura

```
src/physics/   rates.ts (curva Betaflight), drone.ts (dinâmica + controlador), collision.ts
src/input/     keyboard.ts (sticks virtuais), gamepad.ts (mapeamento, predefinições, detecção),
               controllers.ts (identifica o controle, nomes dos botões, escolhe o controle ativo)
src/world/     scenario.ts (montagem e descarte de um cenário), scenarios/ (um arquivo por cenário),
               models.ts (carrega os GLB e instancia), builder.ts (geometria procedural + colisão),
               gates.ts, environment.ts (céu, luz, chão), textures.ts (texturas procedurais)
src/game/      game.ts (loop), course.ts (gates e voltas), scenarioPicker.ts, records.ts, gateMarker.ts,
               cameraRig.ts, droneModel.ts, hud.ts, settingsPanel.ts, settings.ts, motorSound.ts
public/models/ modelos 3D usados pelos cenários, um diretório por kit
```

As configurações e os recordes ficam salvos no `localStorage` do navegador.

## Créditos

Os modelos 3D em `public/models/` são dos kits da [Kenney](https://kenney.nl) (Prototype, Nature, Racing,
Space, City, Car e Mini Skate), em domínio público ([CC0](http://creativecommons.org/publicdomain/zero/1.0/));
veja `public/models/LICENSE.txt`. Só os modelos que os cenários usam estão no repositório.
