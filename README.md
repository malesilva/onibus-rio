# Ônibus Rio — Tempo Real (PWA)

PWA mobile-first (otimizado para Safari no iPhone) em **Next.js (App Router + TypeScript + Tailwind CSS)** para acompanhar ônibus municipais (SPPO) e BRT (MOBI-Rio) do Rio de Janeiro em tempo real.

## Recursos

- **Mapa vetorial Aero Neutro** (OpenFreeMap dentro do Leaflet via MapLibre GL): visual limpo e respirável com prédios ocultos abaixo do zoom 16.5, modo **Claro / Escuro automático** (`05:00–17:59` claro · `18:00–04:59` escuro) e botão de alternância manual.
- **GTFS-Realtime oficial da SMTR**: consome exclusivamente `https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions` e `/brt/vehicle-positions` via `/api/vehicles` com cache em memória de 20s, filtro `?lines=`, velocidade em km/h e fallback mínimo de 16 km/h no cálculo de ETA.
- **Busca de linhas + Favoritos + Filtro de sentido (`Ida` / `Volta`)**: suporte a ônibus SPPO (433 linhas) e BRT MOBI-Rio (34 linhas) com busca instantânea.
- **Endereços de Casa e Trabalho + Paradas Favoritas**: salve seus endereços reais no Rio para centralizar e ver imediatamente as linhas que passam perto.
- **Bottom Sheet "Próximos ônibus"**: combina previsões ao vivo (GTFS-RT) com a grade programada do GTFS estático + botão **"Me avise"** para alerta quando faltar ≤ 3 minutos.
- **Classificação real da frota SMTR**: mais de 4.500 veículos reais sincronizados (`Micro-ônibus`, `Midiônibus`, `Convencional / Ônibus grande`, com fallback `Não identificado`).
- **Atualização automática via GitHub Actions**: workflow semanal em `.github/workflows/sync-rio-data.yml` que executa `gtfs:index` e `fleet:sync` toda segunda-feira de madrugada.

## Como executar localmente

```bash
npm install
npm run gtfs:index   # baixa e indexa o GTFS estático oficial da SMTR
npm run fleet:sync   # sincroniza o cadastro de veículos da SMTR
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000).

## Deploy para usar no iPhone (HTTPS)

1. Suba este repositório para o GitHub.
2. Importe o repositório na [Vercel](https://vercel.com) (ou Netlify/Cloudflare) — deploy gratuito com HTTPS automático (necessário para Geolocation API e instalação como PWA no Safari iOS via *Compartilhar → Adicionar à Tela de Início*).
3. Opcional: defina `NEXT_PUBLIC_CARTO_API_KEY` (veja `.env.example`) caso queira habilitar o estilo extra CartoDB Positron.
