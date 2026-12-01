// ola.cx/semibart/coffee — where the SCAN FOR COFFEE sticker on Lana's door (Study 49) leads: the free
// coffee offer, seen through to its receipt. The sticker's QR code says HTTPS://OLA.CX/COFFEE, which
// next.config.ts redirects here. Static file: public/semibart/coffee.html
export async function GET(req: Request) {
  const res = await fetch(new URL('/semibart/coffee.html', req.url))
  if (!res.ok) return new Response('semibart coffee page missing', { status: 502 })
  return new Response(await res.text(), {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300, s-maxage=3600' },
  })
}
