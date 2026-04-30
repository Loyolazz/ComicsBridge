# ComicsBridge

PWA pessoal para estudar inglês lendo HQs em CBZ, CBR ou PDF. Você cadastra um capítulo com dois arquivos, um em inglês e outro em português, e o leitor mantém a mesma página quando você troca de idioma.

## O que já vem pronto

- Biblioteca de capítulos com upload do par inglês/pt-br em `.cbz`, `.cbr` ou `.pdf`.
- Leitor de CBZ/CBR/PDF com página sincronizada entre idiomas.
- Modo individual e modo comparativo lado a lado.
- Progresso salvo automaticamente por capítulo.
- Anotações por página para frases difíceis.
- Vocabulário por página com status de estudo.
- Biblioteca com busca, ordenação e progresso separado para EN/PT.
- Banco SQLite local e arquivos da HQ organizados em `data/uploads/Titulo/EN` e `data/uploads/Titulo/PT`.
- PWA instalável no iOS/Android pelo navegador.

## Como rodar

```bash
npm install
npm run dev
```

Abra `http://localhost:5173`.

Para usar em modo produção:

```bash
npm run preview
```

O servidor de produção fica em `http://localhost:3333`.

## Observações

- O projeto usa o SQLite nativo do Node 22, então mantenha Node `22.5+`.
- Para `.cbr`, o servidor usa `bsdtar`, que já vem no macOS.
- Os arquivos da HQ e o banco ficam em `data/`, que está fora do Git por padrão.
- Para acessar pelo celular na mesma rede, rode `npm run dev` e abra o endereço de rede mostrado pelo Vite.
