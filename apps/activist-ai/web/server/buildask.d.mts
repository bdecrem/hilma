// Types for ./buildask.mjs (the web app imports it; the front desk uses it as plain JS).
export type BuildRequest = { start: string } | { other: true } | { bad: string }
export declare const isBuildCommand: (cmd: unknown) => boolean
export declare function buildRequestOf(cmd: unknown): BuildRequest | null
export declare function buildAskOf(action: string, resources: unknown): { start?: string; bad?: string } | null
export declare function buildRules(): { action: string; resource: string; effect: 'allow' | 'ask' | 'deny' }[]
