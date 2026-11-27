import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = (p) => resolve(import.meta.dirname, p);
const ler = (p) => readFileSync(raiz(p), 'utf8');

// Uma página, três idiomas. index.html, en/index.html e es/index.html só têm <!-- @pagina -->:
// o plugin põe src/pagina.html no lugar, inclui as seções (<!-- @secao hero --> vira src/sections/hero.html,
// também dentro das próprias seções) e troca cada {{chave}} pelo texto de src/i18n/<idioma>.json.
const SITE = 'https://renandlsantos.github.io/rds-grupo-site/';
const EMAIL = 'contato@rdsgrupo.com';
const CNPJ = '41.552.081/0001-10';
const IDIOMAS = [
  { cod: 'pt', lang: 'pt-BR', pasta: '', sigla: 'PT', nome: 'Português' },
  { cod: 'en', lang: 'en', pasta: 'en/', sigla: 'EN', nome: 'English' },
  { cod: 'es', lang: 'es', pasta: 'es/', sigla: 'ES', nome: 'Español' },
];

const escapa = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MARCA = /<!--\s*@secao\s+([\w-]+)\s*-->/g;
const inclui = (html) => html.replace(MARCA, (_, nome) => inclui(ler(`src/sections/${nome}.html`)));

function idiomaDe(caminho) {
  const pasta = caminho.replace(/^\//, '').split('/')[0];
  return IDIOMAS.find((i) => i.pasta === `${pasta}/`) ?? IDIOMAS[0];
}

function monta(html, caminho) {
  if (!html.includes('<!-- @pagina -->')) return inclui(html);
  const idioma = idiomaDe(caminho);
  const dic = JSON.parse(ler(`src/i18n/${idioma.cod}.json`));
  const r = idioma.pasta ? '../' : './';

  const alternates = [
    `<link rel="canonical" href="${SITE}${idioma.pasta}">`,
    ...IDIOMAS.map((i) => `<link rel="alternate" hreflang="${i.lang}" href="${SITE}${i.pasta}">`),
    `<link rel="alternate" hreflang="x-default" href="${SITE}">`,
  ].join('\n  ');

  // seletor discreto PT · EN · ES: a sigla aparece, o nome completo fica para leitor de tela
  const idiomas = `<nav class="idiomas" aria-label="${escapa(dic['idioma.rotulo'])}">${IDIOMAS.map((i) => {
    const atual = i.cod === idioma.cod ? ' aria-current="page"' : '';
    return `<a class="idiomas__link" href="${r}${i.pasta}" hreflang="${i.lang}" lang="${i.lang}"${atual}><span aria-hidden="true">${i.sigla}</span><span class="so-leitor">${i.nome}</span></a>`;
  }).join('<span class="idiomas__sep" aria-hidden="true">·</span>')}</nav>`;

  const crus = { alternates, idiomas };
  const fixos = { lang: idioma.lang, raiz: r, email: EMAIL, cnpj: CNPJ };

  const pagina = inclui(ler('src/pagina.html'));
  const faltando = new Set();
  const pronto = pagina.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, chave) => {
    if (chave in crus) return crus[chave];
    if (chave in fixos) return escapa(fixos[chave]);
    if (chave in dic) return escapa(dic[chave]);
    faltando.add(chave);
    return '';
  });
  if (faltando.size) throw new Error(`[i18n] chaves faltando em ${idioma.cod}.json: ${[...faltando].join(', ')}`);
  return html.replace('<!-- @pagina -->', pronto);
}

const pagina = () => ({
  name: 'pagina',
  transformIndexHtml: { order: 'pre', handler: (html, ctx) => monta(html, ctx.path) },
  handleHotUpdate({ file, server }) {
    if (/\/src\/(sections|i18n)\//.test(file) || file.endsWith('/src/pagina.html')) server.ws.send({ type: 'full-reload' });
  },
});

export default defineConfig({
  plugins: [pagina()],
  // base relativa: o dist/ abre em qualquer pasta da hospedagem, não só na raiz do domínio
  base: './',
  server: { port: 5183, strictPort: true },
  preview: { port: 5183, strictPort: true },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    // o Three.js vem num pedaço próprio, carregado depois da página (import dinâmico em main.js)
    chunkSizeWarningLimit: 800,
    // uma página por idioma, todas com o mesmo JS e o mesmo CSS
    rollupOptions: {
      input: { pt: raiz('index.html'), en: raiz('en/index.html'), es: raiz('es/index.html') },
    },
  },
});
