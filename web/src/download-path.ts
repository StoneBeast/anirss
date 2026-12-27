export function substituteName(path: string, name: string) {
  const safe = name.replace(/[\\/:*?"<>|]+/g, '_').replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120)
  return path.replace(/\$?\{\{\s*name\s*\}\}|\$\{\s*name\s*\}/gi, () => safe || '${name}')
}
