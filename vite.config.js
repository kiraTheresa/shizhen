export default {
  server: {
    proxy: { '/api': 'http://127.0.0.1:7316' },
    fs: { deny: ['**/.git/**', '**/.venv/**', '**/data/**', '**/models/**', '**/.env*'] },
  },
}
