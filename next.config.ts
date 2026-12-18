import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  devIndicators: false,
  // The Openlab chat route reads the constitution from apps/ at runtime.
  outputFileTracingIncludes: {
    '/api/openlab/chat': ['./apps/openlab/01-constitution/constitution.md'],
    // a book's share card reads the game's font at request time
    '/semibart/book/[id]/og': ['./src/fonts/jersey-15/Jersey15-400.ttf'],
    '/openlab/about': ['./apps/openlab/README.md'],
    // osai reads its documents from apps/osai/content at request time.
    '/osai': ['./apps/osai/content/**/*'],
    '/osai/memo': ['./apps/osai/content/**/*'],
    '/api/osai/chat': ['./apps/osai/content/**/*'],
    // The DRUM share card renders at request time and reads its fonts from src/fonts.
    '/drum/og': ['./src/fonts/archivo-black/ArchivoBlack-400.ttf', './src/fonts/dm-mono/DMMono-400.ttf'],
    // The board shows Ola's one-page overview, read at request time (src/lib/venture/overview.ts).
    '/kochito/kit/notes': ['./apps/activist-ai/OVERVIEW.md'],
    '/kochito/kit/overview': ['./apps/activist-ai/OVERVIEW.md'],
  },
  async rewrites() {
    return {
      beforeFiles: [
        // decremental.com and www.decremental.com share the bartin16 landing at root;
        // the project list itself lives at decremental.com/projects (no rewrite needed).
        {
          source: '/',
          has: [{ type: 'host', value: 'decremental.com' }],
          destination: '/hi',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.decremental.com' }],
          destination: '/hi',
        },
        // intheamber.com root → /amber feed
        {
          source: '/',
          has: [{ type: 'host', value: 'intheamber.com' }],
          destination: '/amber',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.intheamber.com' }],
          destination: '/amber',
        },
        // bartin16.xyz root → /hi (CASBS door page)
        {
          source: '/',
          has: [{ type: 'host', value: 'bartin16.xyz' }],
          destination: '/hi',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.bartin16.xyz' }],
          destination: '/hi',
        },
        // first100.dev root → /first100
        {
          source: '/',
          has: [{ type: 'host', value: 'first100.dev' }],
          destination: '/first100',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.first100.dev' }],
          destination: '/first100',
        },
        // nowwhat.ac and nowwhat.wtf root → /nowwhat
        {
          source: '/',
          has: [{ type: 'host', value: 'nowwhat.ac' }],
          destination: '/nowwhat',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.nowwhat.ac' }],
          destination: '/nowwhat',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'nowwhat.wtf' }],
          destination: '/nowwhat',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.nowwhat.wtf' }],
          destination: '/nowwhat',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'nowwhat.cc' }],
          destination: '/nowwhat',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.nowwhat.cc' }],
          destination: '/nowwhat',
        },
        // ola.cx's front page is Ola's landing page (2026-11-15), a static site built
        // by apps/activist-ai/site/build.mjs into public/ola-site/. Only "/" moves;
        // every other path on ola.cx still serves this app until the move off ola.cx.
        {
          source: '/',
          has: [{ type: 'host', value: 'ola.cx' }],
          destination: '/ola-site/index.html',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.ola.cx' }],
          destination: '/ola-site/index.html',
        },
        // How Ola works (the architecture), linked from the letter (OLA-219)
        {
          source: '/architecture',
          has: [{ type: 'host', value: 'ola.cx' }],
          destination: '/ola-site/architecture.html',
        },
        {
          source: '/architecture',
          has: [{ type: 'host', value: 'www.ola.cx' }],
          destination: '/ola-site/architecture.html',
        },
        // ola.cx universal-link manifest — Dolly (apps/dolly) opens
        // https://ola.cx/dolly/today, the daily text's link, on its map.
        {
          source: '/.well-known/apple-app-site-association',
          has: [{ type: 'host', value: 'ola.cx' }],
          destination: '/api/dolly/aasa',
        },
        {
          source: '/.well-known/apple-app-site-association',
          has: [{ type: 'host', value: 'www.ola.cx' }],
          destination: '/api/dolly/aasa',
        },
        // feynd.cc universal-link manifest — Apple fetches this exact path
        // to let https://feynd.cc/peck open the Dodo app.
        {
          source: '/.well-known/apple-app-site-association',
          has: [{ type: 'host', value: 'feynd.cc' }],
          destination: '/api/f2/aasa',
        },
        {
          source: '/.well-known/apple-app-site-association',
          has: [{ type: 'host', value: 'www.feynd.cc' }],
          destination: '/api/f2/aasa',
        },
        // feynd.cc root → /f2 (the F2 web app)
        {
          source: '/',
          has: [{ type: 'host', value: 'feynd.cc' }],
          destination: '/f2',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.feynd.cc' }],
          destination: '/f2',
        },
        // dodogo.cc root → /dodo (the Dodo project site)
        {
          source: '/',
          has: [{ type: 'host', value: 'dodogo.cc' }],
          destination: '/dodo',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.dodogo.cc' }],
          destination: '/dodo',
        },
        // dodo.foo — the primary Dodo domain, same site as dodogo.cc
        {
          source: '/',
          has: [{ type: 'host', value: 'dodo.foo' }],
          destination: '/dodo',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.dodo.foo' }],
          destination: '/dodo',
        },
        // jambot.to root → /jam (Jam — Jambot in the browser)
        {
          source: '/',
          has: [{ type: 'host', value: 'jambot.to' }],
          destination: '/jam',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.jambot.to' }],
          destination: '/jam',
        },
        // onething.ink root → /onething (one sentence a day, by text)
        {
          source: '/',
          has: [{ type: 'host', value: 'onething.ink' }],
          destination: '/onething',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.onething.ink' }],
          destination: '/onething',
        },
        // casbs.ola.cx is CASBS Agents (own repo, bdecrem/Casbs-agents), which runs on the Mac
        // Studio behind casbs-agents.tunn3l.sh. Every address on this host is forwarded there,
        // cookies included (Bart, 2026-12-14: "it's all one system, casbs is just a different
        // door into it"). It moves to ola.cx itself once the other pages have left (OLA-108).
        {
          source: '/',
          has: [{ type: 'host', value: 'casbs.ola.cx' }],
          destination: 'https://casbs-agents.tunn3l.sh/',
        },
        {
          source: '/:path*',
          has: [{ type: 'host', value: 'casbs.ola.cx' }],
          destination: 'https://casbs-agents.tunn3l.sh/:path*',
        },
        // casbs.quest root → /semibart (CASBS Quest, the game, on its own domain since 2026-12-03)
        {
          source: '/',
          has: [{ type: 'host', value: 'casbs.quest' }],
          destination: '/semibart',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.casbs.quest' }],
          destination: '/semibart',
        },
        // wrongnote.xyz root → the Wrong Note landing page (alt 7 is its default look).
        // The page is static; ?alt=0 to 7 shows another look, each a static page of its own (/landing/N).
        {
          source: '/',
          has: [{ type: 'host', value: 'wrongnote.xyz' }, { type: 'query', key: 'alt', value: '(?<look>[0-7])' }],
          destination: '/design/wrong-note/landing/:look',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.wrongnote.xyz' }, { type: 'query', key: 'alt', value: '(?<look>[0-7])' }],
          destination: '/design/wrong-note/landing/:look',
        },
        {
          source: '/design/wrong-note/landing',
          has: [{ type: 'query', key: 'alt', value: '(?<look>[0-7])' }],
          destination: '/design/wrong-note/landing/:look',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'wrongnote.xyz' }],
          destination: '/design/wrong-note/landing',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.wrongnote.xyz' }],
          destination: '/design/wrong-note/landing',
        },
        // takt.pizza root → /takt (the Takt landing page)
        {
          source: '/',
          has: [{ type: 'host', value: 'takt.pizza' }],
          destination: '/takt',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.takt.pizza' }],
          destination: '/takt',
        },
        // clerkpdf.com root → /kochito/pdf (ClerkPDF, the accessible PDF service; a Kochito Labs product on its own domain)
        {
          source: '/',
          has: [{ type: 'host', value: 'clerkpdf.com' }],
          destination: '/kochito/pdf',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.clerkpdf.com' }],
          destination: '/kochito/pdf',
        },
        // appadopt.com root → /kochito/apps (AppAdopt, Shopify app maintenance; a Kochito Labs product on its own domain)
        {
          source: '/',
          has: [{ type: 'host', value: 'appadopt.com' }],
          destination: '/kochito/apps',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.appadopt.com' }],
          destination: '/kochito/apps',
        },
        // app.kochitolabs.com root → /kochito/kit (Kit's page for Bart, behind a login: src/lib/kochito/app-auth.ts)
        {
          source: '/',
          has: [{ type: 'host', value: 'app.kochitolabs.com' }],
          destination: '/kochito/kit',
        },
        // the board's tracker, issue pages and notes (round two, 2026-11-17)
        { source: '/issues', has: [{ type: 'host', value: 'app.kochitolabs.com' }], destination: '/kochito/kit/issues' },
        { source: '/issues/:id', has: [{ type: 'host', value: 'app.kochitolabs.com' }], destination: '/kochito/kit/issues/:id' },
        { source: '/notes/:slug', has: [{ type: 'host', value: 'app.kochitolabs.com' }], destination: '/kochito/kit/notes/:slug' },
        { source: '/overview', has: [{ type: 'host', value: 'app.kochitolabs.com' }], destination: '/kochito/kit/overview' },
        { source: '/notes', has: [{ type: 'host', value: 'app.kochitolabs.com' }], destination: '/kochito/kit/notes' },
        { source: '/plan', has: [{ type: 'host', value: 'app.kochitolabs.com' }], destination: '/kochito/kit/plan' },
        { source: '/learning', has: [{ type: 'host', value: 'app.kochitolabs.com' }], destination: '/kochito/kit/learning' },
        // kochitolabs.com root → /kochito (the company's site; /pdf and /apps below)
        {
          source: '/',
          has: [{ type: 'host', value: 'kochitolabs.com' }],
          destination: '/kochito',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.kochitolabs.com' }],
          destination: '/kochito',
        },
        // tokensurfers.app + brainrot.surf root → /surf (Token Surfers)
        {
          source: '/',
          has: [{ type: 'host', value: 'tokensurfers.app' }],
          destination: '/surf',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.tokensurfers.app' }],
          destination: '/surf',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'brainrot.surf' }],
          destination: '/surf',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.brainrot.surf' }],
          destination: '/surf',
        },
        // dogear.bar root → /book-scout (the Dog-Ear app)
        {
          source: '/',
          has: [{ type: 'host', value: 'dogear.bar' }],
          destination: '/book-scout',
        },
        {
          source: '/',
          has: [{ type: 'host', value: 'www.dogear.bar' }],
          destination: '/book-scout',
        },
      ],
      afterFiles: [
        // Polly moved to its own backend on 2026-09-30 (../polly, its own repo;
        // polly-iota.vercel.app). App builds from before the move still call
        // this host, so /api/polly/* is forwarded there — cookies included.
        // Hannelore (apps/sorge, named Sorge until 2026-12-08) runs on the Mac mini behind
        // sorge.tunn3l.sh. ola.cx/hannelore is forwarded there, cookies included, so Bart and
        // Jim have a plain address. The old ola.cx/sorge addresses redirect (see redirects()).
        { source: '/hannelore', destination: 'https://sorge.tunn3l.sh/hannelore/' },
        { source: '/hannelore/:path*', destination: 'https://sorge.tunn3l.sh/hannelore/:path*' },
        // The FDA study (apps/fda-study) runs on the Mac mini behind fda-study.tunn3l.sh, like Hannelore:
        // ola.cx/fda-study is forwarded there, cookies included.
        { source: '/fda-study', destination: 'https://fda-study.tunn3l.sh/fda-study/' },
        { source: '/fda-study/:path*', destination: 'https://fda-study.tunn3l.sh/fda-study/:path*' },
        // Calm Filter's pages (apps/calm-filter/server: the team's landing page, stories, reviews, Known Knowledge)
        // run in its check server on the Mac mini behind calm-mini.tunn3l.sh, like Hannelore; cookies included.
        { source: '/calm-filter', destination: 'https://calm-mini.tunn3l.sh/calm-filter/' },
        { source: '/calm-filter/:path*', destination: 'https://calm-mini.tunn3l.sh/calm-filter/:path*' },
        {
          source: '/api/polly/:path*',
          destination: 'https://polly-iota.vercel.app/api/polly/:path*',
        },
        // intheamber.com/anything → /amber/anything (only if no file matched above)
        // Exclude paths already under /amber/* — those resolve to actual routes;
        // without this, dynamic routes (e.g. /amber/noon/[date]) get caught by this
        // rewrite and become /amber/amber/... which 404s.
        {
          source: '/:path((?!amber(?:/|$)).*)',
          has: [{ type: 'host', value: 'intheamber.com' }],
          destination: '/amber/:path',
        },
        {
          source: '/:path((?!amber(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.intheamber.com' }],
          destination: '/amber/:path',
        },
        // first100.dev/anything → /first100/anything
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'first100.dev' }],
          destination: '/first100/:path+',
        },
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'www.first100.dev' }],
          destination: '/first100/:path+',
        },
        // nowwhat.ac/anything → /nowwhat/anything
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'nowwhat.ac' }],
          destination: '/nowwhat/:path+',
        },
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'www.nowwhat.ac' }],
          destination: '/nowwhat/:path+',
        },
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'nowwhat.wtf' }],
          destination: '/nowwhat/:path+',
        },
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'www.nowwhat.wtf' }],
          destination: '/nowwhat/:path+',
        },
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'nowwhat.cc' }],
          destination: '/nowwhat/:path+',
        },
        {
          source: '/:path+',
          has: [{ type: 'host', value: 'www.nowwhat.cc' }],
          destination: '/nowwhat/:path+',
        },
        // dodogo.cc/anything → /dodo/anything (og image, icon)
        {
          source: '/:path((?!(?:dodo|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'dodogo.cc' }],
          destination: '/dodo/:path',
        },
        {
          source: '/:path((?!(?:dodo|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.dodogo.cc' }],
          destination: '/dodo/:path',
        },
        // dodo.foo/anything → /dodo/anything
        {
          source: '/:path((?!(?:dodo|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'dodo.foo' }],
          destination: '/dodo/:path',
        },
        {
          source: '/:path((?!(?:dodo|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.dodo.foo' }],
          destination: '/dodo/:path',
        },
        // jambot.to/anything → /jam/anything (opengraph-image etc.)
        {
          source: '/:path((?!(?:jam|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'jambot.to' }],
          destination: '/jam/:path',
        },
        {
          source: '/:path((?!(?:jam|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.jambot.to' }],
          destination: '/jam/:path',
        },
        // onething.ink/anything → /onething/anything (opengraph-image etc.)
        {
          source: '/:path((?!(?:onething|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'onething.ink' }],
          destination: '/onething/:path',
        },
        {
          source: '/:path((?!(?:onething|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.onething.ink' }],
          destination: '/onething/:path',
        },
        // casbs.quest/anything → /semibart/anything (demo.html, coffee, a book's page)
        {
          source: '/:path((?!(?:semibart|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'casbs.quest' }],
          destination: '/semibart/:path',
        },
        {
          source: '/:path((?!(?:semibart|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.casbs.quest' }],
          destination: '/semibart/:path',
        },
        // takt.pizza/anything → /takt/anything (opengraph-image, icons, /hands)
        {
          source: '/:path((?!(?:takt|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'takt.pizza' }],
          destination: '/takt/:path',
        },
        {
          source: '/:path((?!(?:takt|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.takt.pizza' }],
          destination: '/takt/:path',
        },
        // clerkpdf.com and appadopt.com /anything → /kochito/anything (sample pages /s/<slug>, /pdf, /apps, icons)
        {
          source: '/:path((?!(?:kochito|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'clerkpdf.com' }],
          destination: '/kochito/:path',
        },
        {
          source: '/:path((?!(?:kochito|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.clerkpdf.com' }],
          destination: '/kochito/:path',
        },
        {
          source: '/:path((?!(?:kochito|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'appadopt.com' }],
          destination: '/kochito/:path',
        },
        {
          source: '/:path((?!(?:kochito|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.appadopt.com' }],
          destination: '/kochito/:path',
        },
        // kochitolabs.com/anything → /kochito/anything (/pdf, /apps, og images)
        {
          source: '/:path((?!(?:kochito|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'kochitolabs.com' }],
          destination: '/kochito/:path',
        },
        {
          source: '/:path((?!(?:kochito|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.kochitolabs.com' }],
          destination: '/kochito/:path',
        },
        // tokensurfers.app + brainrot.surf /anything → /surf/anything (gallery, /a/<slug>, og)
        {
          source: '/:path((?!(?:surf|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'tokensurfers.app' }],
          destination: '/surf/:path',
        },
        {
          source: '/:path((?!(?:surf|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.tokensurfers.app' }],
          destination: '/surf/:path',
        },
        {
          source: '/:path((?!(?:surf|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'brainrot.surf' }],
          destination: '/surf/:path',
        },
        {
          source: '/:path((?!(?:surf|api|_next)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.brainrot.surf' }],
          destination: '/surf/:path',
        },
        // feynd.cc/anything → /f2/anything
        // Excludes /f2/* (avoid /f2/f2/…) AND /api/* and /_next/* — afterFiles
        // rewrites run BEFORE dynamic routes, so without the api exclusion the
        // catch-all swallows /api/f2/topics/[id] etc. before they can match.
        {
          source: '/:path((?!(?:f2|api|_next|dodo)(?:/|$)).*)',
          has: [{ type: 'host', value: 'feynd.cc' }],
          destination: '/f2/:path',
        },
        {
          source: '/:path((?!(?:f2|api|_next|dodo)(?:/|$)).*)',
          has: [{ type: 'host', value: 'www.feynd.cc' }],
          destination: '/f2/:path',
        },
      ],
      fallback: [],
    }
  },
  async redirects() {
    return [
      // CASBS Quest: the SCAN FOR COFFEE sticker on Lana's door is a real QR code, and a version 1
      // code only holds capitals, so it says HTTPS://OLA.CX/COFFEE. Both spellings land on the page.
      { source: '/coffee', destination: '/semibart/coffee', permanent: false },
      { source: '/COFFEE', destination: '/semibart/coffee', permanent: false },
      // seminar project "Make your idea playable" became "Custom newsfeed" (2026-11-26)
      { source: '/seminar/playable', destination: '/seminar/newsfeed', permanent: false },
      // the board's Numbers page became Learning (2026-11-18); old links and bookmarks follow
      { source: '/numbers', has: [{ type: 'host', value: 'app.kochitolabs.com' }], destination: '/learning', permanent: false },
      { source: '/kochito/kit/numbers', destination: '/kochito/kit/learning', permanent: false },
      // Sorge became Hannelore (2026-12-08): every old address, deep links included, goes to the new one
      { source: '/sorge', destination: '/hannelore', permanent: true },
      { source: '/sorge/:path*', destination: '/hannelore/:path*', permanent: true },
      // www.decremental.com/anything → decremental.com/anything (except root which rewrites above)
      {
        source: '/:path+',
        has: [{ type: 'host', value: 'www.decremental.com' }],
        destination: 'https://decremental.com/:path+',
        permanent: true,
      },
      // The journal lives at onething.ink only. Served from the vercel host too,
      // it was a second origin with its own cookie jar: sign in on one, and the
      // other looks signed out. (API routes stay — the cron calls them here.)
      {
        source: '/onething',
        has: [{ type: 'host', value: 'hilma-nine.vercel.app' }],
        destination: 'https://onething.ink/',
        permanent: true,
      },
      {
        source: '/onething/:path+',
        has: [{ type: 'host', value: 'hilma-nine.vercel.app' }],
        destination: 'https://onething.ink/:path+',
        permanent: true,
      },
    ]
  },
}

export default nextConfig
