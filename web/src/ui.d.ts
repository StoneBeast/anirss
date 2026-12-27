declare module '*/app/www/ui.mjs' {
  export function fmtDate(ts: number, short?: boolean): string
  export function fmtBytes(size: number): string
  export function fmtSpeed(size: number): string
  export function icon(name: string, size?: number, cls?: string): string
  export function relTime(ts: number): string
  export function untilTime(ts?: number): string
}
