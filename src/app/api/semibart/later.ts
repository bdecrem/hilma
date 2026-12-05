// CASBS Quest: emails go out after the answer (src/lib/semibart/notify.ts). Every route that can
// cause one imports this file once, which hands notify.ts next/server's after().
import { after } from 'next/server'
import { registerLater } from '@/lib/semibart/notify'
registerLater(work => after(work))
