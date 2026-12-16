const names =
  'DOMException process Buffer URL URLSearchParams AbortSignal AbortController setTimeout clearTimeout console fetch Response Request TextDecoder TextEncoder structuredClone setInterval clearInterval performance Headers crypto FormData Blob ReadableStream queueMicrotask'
export default [
  {
    languageOptions: { globals: Object.fromEntries(names.split(' ').map((n) => [n, 'readonly'])) },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
    },
  },
]
