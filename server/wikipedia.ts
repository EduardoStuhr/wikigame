import * as cheerio from 'cheerio/slim';
import sanitizeHtml from 'sanitize-html';
import type { ArticlePayload, WikiSearchResult } from '../shared/types.ts';

const WIKI_API_URL = 'https://pt.wikipedia.org/w/api.php';
const USER_AGENT = 'WikiRaceBR/1.0 (https://wikigame-8ey.pages.dev; jogo educativo multiplayer)';

const BLOCKED_NAMESPACES = new Set([
  'arquivo',
  'ficheiro',
  'file',
  'imagem',
  'image',
  'ajuda',
  'help',
  'wikipédia',
  'wikipedia',
  'especial',
  'special',
  'categoria',
  'category',
  'predefinição',
  'predefinicao',
  'template',
  'portal',
  'discussão',
  'discussao',
  'talk',
  'usuário',
  'usuario',
  'usuária',
  'usuaria',
  'user',
  'mediawiki',
  'módulo',
  'modulo',
  'module',
  'anexo',
  'livro',
  'wikiprojeto',
  'tópico',
  'topico',
  'media',
  'timedtext',
  'wp',
  'ajuda discussão',
  'wikipédia discussão',
  'categoria discussão',
  'predefinição discussão',
  'usuário discussão',
  'arquivo discussão',
]);

const STRIP_SECTION_HEADINGS = new Set([
  'referências',
  'referencias',
  'notas',
  'notas e referências',
  'notas e referencias',
  'bibliografia',
  'ligações externas',
  'ligacoes externas',
  'fontes',
  'leitura adicional',
  'leituras adicionais',
  'ver também e referências',
]);

// Fallback pool of rich, well-connected PT-BR Wikipedia articles used ONLY if live random API fails
const FALLBACK_RICH_ARTICLES = [
  'Brasil',
  'Futebol',
  'Copa do Mundo FIFA',
  'Banana',
  'Café',
  'Amazônia',
  'Música popular brasileira',
  'Sistema Solar',
  'Segunda Guerra Mundial',
  'Rio de Janeiro',
  'São Paulo',
  'Cinema do Brasil',
  'Oceano Atlântico',
  'Teoria da relatividade',
  'Língua portuguesa',
  'Jogos Olímpicos',
  'Chocolate',
  'Computador',
  'Internet',
  'Machado de Assis',
  'Carnaval do Brasil',
  'Arquitetura',
  'Astronomia',
  'Dinosauro',
  'Japão',
  'Itália',
  'França',
  'Egito Antigo',
  'Floresta',
  'Eletricidade',
];

export interface CachedArticle extends ArticlePayload {
  validLinks: Set<string>;
  cachedAt: number;
}

const ARTICLE_CACHE = new Map<string, CachedArticle>();
const MAX_CACHE_ENTRIES = 12;
const CACHE_TTL_MS = 15 * 60 * 1000;

export function normalizeWikiTitle(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isBlockedNamespace(title: string): boolean {
  const trimmed = title.trim();
  if (!trimmed) return true;
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx > 0) {
    const prefix = trimmed.slice(0, colonIdx).trim().toLowerCase();
    if (BLOCKED_NAMESPACES.has(prefix)) {
      return true;
    }
  }
  return false;
}

async function wikiFetchJson<T>(params: Record<string, string>): Promise<T> {
  const url = new URL(WIKI_API_URL);
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Erro HTTP ${res.status} na API da Wikipédia`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function setCache(key: string, value: CachedArticle): void {
  if (ARTICLE_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = ARTICLE_CACHE.keys().next().value;
    if (oldestKey) ARTICLE_CACHE.delete(oldestKey);
  }
  ARTICLE_CACHE.set(key, value);
}

function getCache(key: string): CachedArticle | null {
  const hit = ARTICLE_CACHE.get(key);
  if (!hit) return null;
  if (Date.now() - hit.cachedAt > CACHE_TTL_MS) {
    ARTICLE_CACHE.delete(key);
    return null;
  }
  return hit;
}

export async function searchWikipediaArticles(query: string): Promise<WikiSearchResult[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean) return [];

  interface PrefixSearchResponse {
    query?: {
      pages?: Array<{
        title: string;
        index?: number;
        description?: string;
      }>;
    };
  }

  const data = await wikiFetchJson<PrefixSearchResponse>({
    action: 'query',
    generator: 'prefixsearch',
    gpssearch: clean,
    gpsnamespace: '0',
    gpslimit: '8',
    prop: 'description',
  });

  const pages = data.query?.pages ?? [];
  return pages
    .sort((a, b) => (a.index ?? 999) - (b.index ?? 999))
    .map((p) => ({
      title: p.title,
      description: p.description ?? '',
    }));
}

export interface CanonicalResolution {
  title: string;
  pageId: number;
  summary: string;
}

export async function resolveCanonicalArticle(title: string): Promise<CanonicalResolution | null> {
  const clean = title.trim().slice(0, 200);
  if (!clean || isBlockedNamespace(clean)) return null;

  interface QueryResponse {
    query?: {
      pages?: Array<{
        pageid?: number;
        title?: string;
        missing?: boolean;
        extract?: string;
      }>;
    };
  }

  const data = await wikiFetchJson<QueryResponse>({
    action: 'query',
    redirects: '1',
    titles: clean,
    prop: 'extracts',
    exintro: '1',
    explaintext: '1',
    exsentences: '2',
  });

  const page = data.query?.pages?.[0];
  if (!page || page.missing || !page.pageid || !page.title) {
    return null;
  }

  return {
    title: page.title,
    pageId: page.pageid,
    summary: (page.extract ?? '').trim().slice(0, 260),
  };
}

export async function fetchSanitizedArticle(requestedTitle: string): Promise<CachedArticle> {
  const lookupKey = normalizeWikiTitle(requestedTitle);
  const cached = getCache(lookupKey);
  if (cached) return cached;

  interface ParseResponse {
    error?: { code: string; info: string };
    parse?: {
      title: string;
      pageid: number;
      text: string;
    };
  }

  const data = await wikiFetchJson<ParseResponse>({
    action: 'parse',
    page: requestedTitle.trim(),
    redirects: '1',
    prop: 'text',
    disableeditsection: '1',
    disabletoc: '1',
  });

  if (data.error || !data.parse) {
    throw new Error(`Artigo "${requestedTitle}" não encontrado na Wikipédia em português.`);
  }

  const canonicalTitle = data.parse.title;
  const pageId = data.parse.pageid;
  const canonicalKey = normalizeWikiTitle(canonicalTitle);

  const canonicalCached = getCache(canonicalKey);
  if (canonicalCached) {
    setCache(lookupKey, canonicalCached);
    return canonicalCached;
  }

  const $ = cheerio.load(data.parse.text);

  // Remove disruptive Wikipedia chrome, navigation, edit tools, footnotes, and maintenance boxes
  const selectorsToRemove = [
    '.mw-editsection',
    '.navbox',
    '.navbox-styles',
    '.vertical-navbox',
    '.sistersitebox',
    '.mbox-small',
    '.ambox',
    '.tmbox',
    '.ombox',
    '.cmbox',
    '.fmbox',
    '.dmbox',
    '.hatnote',
    '.dablink',
    '.reflist',
    '.references',
    'ol.references',
    'sup.reference',
    '.mw-references-wrap',
    '.toc',
    '#toc',
    '.metadata',
    '.noprint',
    '.mw-empty-elt',
    '.portal',
    '.portal-bar',
    '.authority-control',
    '.catlinks',
    '.printfooter',
    '.mw-jump-link',
    '.magnify',
    '.mw-ext-cite-error',
    '.mw-cite-backlink',
    '.nounderlines',
    '.spoken-wikipedia',
    '.geo-inline',
    '#coordinates',
    '.coordinates',
    'style',
    'script',
    'noscript',
    'iframe',
    'object',
    'embed',
    'form',
    'input',
    'button',
    'select',
    'textarea',
    'audio',
    'video',
    'map',
    'area',
    '.gallery',
    '.thumb',
    '.mw-file-element',
    'figure',
    'img',
    'svg',
  ];
  $(selectorsToRemove.join(', ')).remove();

  // Strip trailing reference/external-link sections completely (h2 and following siblings until next h2)
  $('h2, .mw-heading2').each((_, el) => {
    const headingText = $(el).text().replace(/\[.*?\]/g, '').trim().toLowerCase();
    if (STRIP_SECTION_HEADINGS.has(headingText)) {
      let cursor = $(el).next();
      while (cursor.length > 0 && !cursor.is('h2') && !cursor.hasClass('mw-heading2')) {
        const next = cursor.next();
        cursor.remove();
        cursor = next;
      }
      $(el).remove();
    }
  });

  // Clean up Wikipedia's .mw-heading wrappers while preserving h2/h3/h4
  $('.mw-heading').each((_, el) => {
    const innerHeading = $(el).find('h2, h3, h4, h5').first();
    if (innerHeading.length > 0) {
      $(el).replaceWith(innerHeading);
    }
  });

  // Extract a clean short summary from the first meaningful paragraph
  let summary = '';
  $('p').each((_, el) => {
    if (summary) return;
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text.length >= 40) {
      summary = text.slice(0, 240);
    }
  });

  // Process all anchor links: keep only valid internal Portuguese Wikipedia article links
  const validLinks = new Set<string>();

  $('a').each((_, el) => {
    const $a = $(el);
    const href = $a.attr('href') ?? '';
    const classes = $a.attr('class') ?? '';

    const isRedLink = classes.includes('new') || href.includes('redlink=1') || href.includes('action=edit');
    const isInternalWiki = href.startsWith('/wiki/') && !isRedLink;

    if (!isInternalWiki) {
      // Replace external / anchor / red links with their plain text so prose remains natural
      $a.replaceWith($a.text());
      return;
    }

    const rawPath = href.slice('/wiki/'.length).split('#')[0].split('?')[0];
    let decodedTitle = '';
    try {
      decodedTitle = decodeURIComponent(rawPath).replace(/_/g, ' ').trim();
    } catch {
      $a.replaceWith($a.text());
      return;
    }

    if (!decodedTitle || isBlockedNamespace(decodedTitle)) {
      $a.replaceWith($a.text());
      return;
    }

    const normalized = normalizeWikiTitle(decodedTitle);
    // Avoid self-links pointing right back to the exact current article
    if (normalized === canonicalKey) {
      $a.replaceWith($a.text());
      return;
    }

    validLinks.add(normalized);
    $a.attr('href', '#wiki-link');
    $a.attr('data-wiki-target', decodedTitle);
    $a.attr('class', 'wiki-internal-link');
    $a.removeAttr('title');
    $a.removeAttr('target');
    $a.removeAttr('rel');
    $a.removeAttr('style');
  });

  // Keep infoboxes readable and compact without inline styles
  $('table').each((_, el) => {
    const $table = $(el);
    const cls = $table.attr('class') ?? '';
    if (cls.includes('infobox')) {
      $table.attr('class', 'wiki-infobox');
    } else if (cls.includes('wikitable')) {
      $table.attr('class', 'wiki-table');
    } else if (cls.includes('navbox') || cls.includes('metadata')) {
      $table.remove();
      return;
    } else {
      $table.attr('class', 'wiki-table');
    }
  });

  const rawCleanedHtml = $('.mw-parser-output').length > 0
    ? $('.mw-parser-output').html() ?? ''
    : $.root().html() ?? '';

  // Strict server-side allowlist sanitization (XSS defense-in-depth)
  const safeHtml = sanitizeHtml(rawCleanedHtml, {
    allowedTags: [
      'p',
      'h2',
      'h3',
      'h4',
      'ul',
      'ol',
      'li',
      'dl',
      'dt',
      'dd',
      'b',
      'strong',
      'i',
      'em',
      'u',
      's',
      'sub',
      'sup',
      'blockquote',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'caption',
      'a',
      'span',
      'div',
      'br',
      'hr',
    ],
    allowedAttributes: {
      a: ['href', 'data-wiki-target', 'class'],
      table: ['class'],
      th: ['colspan', 'rowspan'],
      td: ['colspan', 'rowspan'],
    },
    allowedSchemes: [],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs): sanitizeHtml.Tag => {
        if (!attribs['data-wiki-target']) {
          return { tagName: 'span', attribs: {} };
        }
        return {
          tagName,
          attribs: {
            href: '#wiki-link',
            'data-wiki-target': attribs['data-wiki-target'],
            class: 'wiki-internal-link',
          },
        };
      },
    },
  });

  const article: CachedArticle = {
    title: canonicalTitle,
    pageId,
    html: safeHtml,
    summary,
    linkCount: validLinks.size,
    validLinks,
    cachedAt: Date.now(),
  };

  setCache(canonicalKey, article);
  setCache(lookupKey, article);
  return article;
}

export async function getRandomPlayableArticlePair(): Promise<{
  start: CanonicalResolution;
  target: CanonicalResolution;
}> {
  interface RandomRichResponse {
    query?: {
      pages?: Array<{
        pageid?: number;
        title?: string;
        length?: number;
        links?: Array<{ title: string }>;
        extract?: string;
      }>;
    };
  }

  const candidates: CanonicalResolution[] = [];
  const seen = new Set<number>();

  // Try up to 3 fast batches from Wikipedia PT random API to pick rich, well-linked articles
  for (let attempt = 0; attempt < 3 && candidates.length < 2; attempt++) {
    try {
      const data = await wikiFetchJson<RandomRichResponse>({
        action: 'query',
        generator: 'random',
        grnnamespace: '0',
        grnlimit: '15',
        prop: 'info|links|extracts',
        plnamespace: '0',
        pllimit: '40',
        exintro: '1',
        explaintext: '1',
        exsentences: '2',
      });

      const pages = data.query?.pages ?? [];
      for (const page of pages) {
        if (!page.pageid || !page.title || seen.has(page.pageid)) continue;
        if (isBlockedNamespace(page.title)) continue;
        // Skip disambiguation pages & stubs
        const lowerTitle = page.title.toLowerCase();
        if (lowerTitle.includes('(desambiguação)') || lowerTitle.startsWith('lista de ')) continue;
        const linkCount = page.links?.length ?? 0;
        const byteLength = page.length ?? 0;
        if (byteLength >= 4500 && linkCount >= 18) {
          seen.add(page.pageid);
          candidates.push({
            title: page.title,
            pageId: page.pageid,
            summary: (page.extract ?? '').trim().slice(0, 260),
          });
        }
      }
    } catch {
      break;
    }
  }

  // Ensure start article actually parses with abundant links; fallback cleanly if needed
  for (let i=0; i<8 && candidates.length < 2; i++) {
    const pick = FALLBACK_RICH_ARTICLES[Math.floor(Math.random() * FALLBACK_RICH_ARTICLES.length)];
    const resolved = await resolveCanonicalArticle(pick);
    if (resolved && !seen.has(resolved.pageId)) {
      seen.add(resolved.pageId);
      candidates.push(resolved);
    }
  }

  return {
    start: candidates[0] ?? (()=>{throw new Error('Wikipédia indisponível')})(),
    target: candidates[1] ?? (()=>{throw new Error('Wikipédia indisponível')})(),
  };
}
