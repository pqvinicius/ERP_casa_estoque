# PWA em vez de app nativo

O objetivo era uma experiência "de app" no celular. No iPhone, um app nativo só se instala pela App Store ou com conta paga de desenvolvedor, e alguém teria de publicá-lo e mantê-lo: isso é infraestrutura central, o contrário de cada **Casa** rodar a própria cópia sem depender de ninguém. Por isso o celular usa o mesmo frontend web como PWA, instalada pelo navegador (ícone, tela cheia, câmera e offline com Service Worker), servida em HTTPS pelo `tailscale serve`.

## Considered Options

- **React Native ou Flutter**: descartados; reescrita total da interface e, no iPhone, a mesma dependência de loja.
- **Empacotar o frontend com Capacitor (APK Android)**: adiado, não descartado; continua possível sem reescrever nada, se faltar algo que só um app Android oferece.
