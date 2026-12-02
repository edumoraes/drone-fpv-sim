# FPV Bando: simulador de drone FPV

Simulador de drone FPV freestyle num bando industrial (silos, chaminé, fábrica em ruínas),
inspirado no vídeo [THE MEGA FPV LINE](https://www.youtube.com/shorts/YSL8-A-ah6Y).
Foco desta primeira versão: **física e controles**.

## Rodar

```bash
npm install
npm run dev        # abre em http://127.0.0.1:5173
npm test           # testes da física e do input (Vitest)
npm run build      # typecheck + build de produção em dist/
```

## Controles

| Teclado (Mode 2)       |                                  |
| ---------------------- | -------------------------------- |
| `W` / `S`              | acelerador (fica onde parar)     |
| `A` / `D`              | yaw                              |
| `↑` `↓` ou `I` `K`     | pitch                            |
| `←` `→` ou `J` `L`     | roll                             |
| `X`                    | corta o acelerador               |
| `Espaço`               | armar / desarmar                 |
| `R`                    | recomeçar na plataforma          |
| `M`                    | modo Acro ⇄ Angle                |
| `C`                    | câmera FPV / perseguição / visada |
| `Esc`                  | configurações                    |
| `H` / `N` / `F`        | ajuda / som / tela cheia         |

**Gamepad** (Xbox e similares, Mode 2): stick esquerdo = acelerador + yaw, direito = pitch + roll.
`A` arma, `B` recomeça, `Y` modo, `X` câmera, `Start` configurações.

**DualShock 4 (PS4)**: reconhecido sozinho ao conectar (USB ou Bluetooth), com a mesma disposição Mode 2.
`✕` arma, `○` recomeça, `△` modo, `□` câmera, `Options` configurações, e vibra ao bater.
O acelerador fica no stick esquerdo, que volta para o meio (50%): para armar, segure-o embaixo e aperte `✕`.
O jogo escolhe a predefinição conforme o layout que o navegador entrega: "standard" (Chrome/Chromium)
ou o layout bruto do kernel Linux, em que os gatilhos L2/R2 ocupam os eixos 2 e 5. Um mapeamento
personalizado nunca é sobrescrito.

**Curvas do controle** (gamepad e DualShock 4; `Esc` → Controle): como o "weight"/"expo" do EdgeTX.
Sticks de gamepad são curtos, então o padrão é peso 85% e expo 0,45 em roll/pitch/yaw (meio stick ≈ 70°/s,
stick todo ≈ 420°/s), e o meio do stick do acelerador vale o hover (23%, com expo 0,4): soltando o stick
o drone quase para no ar. O rádio fica linear (ele tem as próprias curvas). As curvas não afetam o teclado.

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
- Colisão esfera × chão / caixas / cilindros, com restituição e atrito de Coulomb.
  Impacto acima de 7 m/s derruba o drone (crash pode ser desligado nas configurações).

Convenções: eixos do corpo +X direita, +Y topo, −Z frente; stick de pitch +1 = para frente (nariz para baixo).

## Estrutura

```
src/physics/   rates.ts (curva Betaflight), drone.ts (dinâmica + controlador), collision.ts
src/input/     keyboard.ts (sticks virtuais), gamepad.ts (mapeamento, predefinições, detecção),
               controllers.ts (identifica o controle, nomes dos botões, escolhe o controle ativo)
src/world/     world.ts (cenário + colisores), textures.ts (texturas procedurais)
src/game/      game.ts (loop), cameraRig.ts, droneModel.ts, hud.ts, settingsPanel.ts, settings.ts, motorSound.ts
```

As configurações ficam salvas no `localStorage` do navegador.
