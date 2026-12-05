// The dog trial on /hello-world-2. GET ?exp= returns the tally; POST adds a visit and/or
// taps to one arm and returns the tally after it. The body is read as text because
// navigator.sendBeacon posts text/plain.
import { NextResponse } from 'next/server';
import { EXPERIMENTS, LIVE, parseEvent } from '@/lib/hello-world-2/trial';
import { readTally, record } from '@/lib/hello-world-2/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const exp = new URL(req.url).searchParams.get('exp') ?? LIVE;
  if (!EXPERIMENTS.includes(exp)) return NextResponse.json({ error: 'unknown experiment' }, { status: 400 });
  return NextResponse.json({ tally: await readTally(exp) });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = JSON.parse(await req.text());
  } catch {
    return NextResponse.json({ error: 'not JSON' }, { status: 400 });
  }
  const event = parseEvent(body);
  if (!event) return NextResponse.json({ error: 'not a trial event' }, { status: 400 });
  await record(event);
  return NextResponse.json({ tally: await readTally(event.exp) });
}
