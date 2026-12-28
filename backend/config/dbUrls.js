'use strict';

/**
 * Discovers all configured PostgreSQL failover URLs in numeric order:
 * DATABASE_URL_1, DATABASE_URL_2, DATABASE_URL_3, DATABASE_URL_4, ...
 * Also strips Neon query flags incompatible with node-postgres ssl config.
 */
function getConfiguredDatabaseEntries(env = process.env) {
  const numbered = Object.keys(env)
    .map((key) => {
      const m = /^DATABASE_URL_(\d+)$/.exec(key);
      return m ? { key, index: parseInt(m[1], 10), url: env[key] } : null;
    })
    .filter((entry) => entry && entry.url && String(entry.url).trim().length > 0)
    .sort((a, b) => a.index - b.index);

  if (numbered.length > 0) {
    return numbered.map((entry) => ({
      ...entry,
      label: `DB${entry.index}`,
      url: String(entry.url).trim(),
    }));
  }

  if (env.DATABASE_URL && String(env.DATABASE_URL).trim().length > 0) {
    return [
      {
        key: 'DATABASE_URL',
        index: 1,
        label: 'DB1',
        url: String(env.DATABASE_URL).trim(),
      },
    ];
  }

  return [];
}

function getDatabaseUrls(env = process.env) {
  return getConfiguredDatabaseEntries(env).map((entry) => entry.url);
}

function cleanDatabaseUrl(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/[?&]sslmode=[^&]*/g, '')
    .replace(/[?&]channel_binding=[^&]*/g, '')
    .replace(/\?&/, '?')
    .replace(/[?&]+$/, '');
}

module.exports = {
  getConfiguredDatabaseEntries,
  getDatabaseUrls,
  cleanDatabaseUrl,
};
