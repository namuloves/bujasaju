// eslint-disable-next-line @typescript-eslint/no-require-imports -- Expo's Metro config is CommonJS.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Mounted macOS volumes can put AppleDouble metadata beside route files.
config.resolver.blockList.push(/(?:^|[/\\])\._[^/\\]+$/);

module.exports = config;
