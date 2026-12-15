import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { DICT } from '../i18n.js';

const base = new URL(process.env.READER_URL || 'https://flowreadmd.com/reader/');
if (!base.pathname.endsWith('/')) throw Error('READER_URL needs a trailing slash');
const source = readFileSync('index.html', 'utf8');
const codes = Object.keys(DICT);
const url = code => new URL(code ? code + '/' : './', base).href;
const escape = value => value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const links = [...codes,''].map(code =>
  `<link rel="alternate" hreflang="${code || 'x-default'}" href="${url(code)}">`).join('\n');
copyFileSync('media/social.png','dist/social.png');
copyFileSync('media/cover-zh.png','dist/cover-zh.png');
for (const code of ['', ...codes]) {
  const lang = code || 'en';
  const l = DICT[lang];
  const image = new URL(lang.startsWith('zh')?'cover-zh.png':'social.png',base).href;
  const schema = {
    '@context':'https://schema.org', '@type':'WebApplication', name:'Flow Reader',
    url:url(code), inLanguage:lang, description:l.metaDescription, image,
    applicationCategory:'ProductivityApplication', operatingSystem:'Web',
    sameAs:'https://github.com/flowreadmd/markdown-reader'
  };
  const head = `<link rel="canonical" href="${url(code)}">
${links}
<meta property="og:title" content="${escape(l.pageTitle)}">
<meta property="og:description" content="${escape(l.metaDescription)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url(code)}">
<meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script>`;
  // Pre-render the same bindings used by applyStatic, including accessibility labels.
  const page = source.replace('<html lang="zh-CN">',`<html lang="${lang}" data-locale="${code}">`)
    .replace(/<(\w+)([^>]* data-i18n(-html)?="(\w+)"[^>]*)>[\s\S]*?<\/\1>/g,
      (_,tag,attrs,html,key)=>`<${tag}${attrs}>${html?l[key]:escape(l[key])}</${tag}>`)
    .replace(/<[^>]+ data-i18n-attr="([^"]+)"[^>]*>/g,(tag,bindings)=>{
      for(const pair of bindings.split(';')){
        const [attr,key]=pair.split(':');
        tag=tag.replace(new RegExp(' '+attr+'="[^"]*"'),' '+attr+'="'+escape(l[key])+'"');
      }
      return tag;
    })
    .replace(/(href|src)="(?!https?:|\?|#)/g,(_,attr)=>attr+'="'+(code?'../':''))
    .replace('</head>',head+'\n</head>');
  mkdirSync('dist/'+code,{recursive:true});
  writeFileSync('dist/'+code+'/index.html',page);
}
writeFileSync('dist/sitemap.xml','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
  ['',...codes].map(code=>'<url><loc>'+url(code)+'</loc></url>').join('\n')+'\n</urlset>\n');
