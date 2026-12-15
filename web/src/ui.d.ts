declare module '*/app/www/ui.mjs' {
  export function fmtDate(ts: number): string
  export function fmtBytes(size: number): string
  export function icon(name: string, size?: number): string
  export function relTime(ts: number): string
  export function untilTime(ts?: number): string
}
