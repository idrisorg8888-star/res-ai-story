const { getDefaultConfig } = require('expo/metro-config');
const { resolve } = require('metro-resolver');
const { builtinModules } = require('module');
const fs = require('fs');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..');
const config = getDefaultConfig(projectRoot);

const NODE_CORE_MODULES = new Set([
  ...builtinModules,
  ...builtinModules.map((mod) => `node:${mod}`),
  'electron',
]);

function isNodeCoreModule(moduleName) {
  if (NODE_CORE_MODULES.has(moduleName)) return true;
  const normalized = moduleName.startsWith('node:') ? moduleName.slice(5) : moduleName;
  const top = normalized.split('/')[0];
  return builtinModules.includes(top) || top === 'electron';
}

const SINGLETON_PACKAGES = [
  'react',
  'react-dom',
  'scheduler',
  'react-native',
  '@react-native',
  'expo',
  'expo-modules-core',
  '@expo',
  'react-devtools-core',
  'react-native-nitro-modules',
  'munim-ffmpeg',
  'react-native-svg',
];

function isSingletonModule(moduleName) {
  return SINGLETON_PACKAGES.some(
    (pkg) => moduleName === pkg || moduleName.startsWith(`${pkg}/`)
  );
}

const ROOT_ORIGIN = path.join(workspaceRoot, 'App.js');
const MOBILE_NODE_MODULES = path.join(projectRoot, 'node_modules');
const ROOT_NODE_MODULES = path.join(workspaceRoot, 'node_modules');

config.watchFolders = [
  path.resolve(workspaceRoot, 'packages', 'core'),
  path.resolve(workspaceRoot, 'src', 'components'),
  ROOT_NODE_MODULES,
];

config.resolver.nodeModulesPaths = [
  ROOT_NODE_MODULES,
  MOBILE_NODE_MODULES,
];

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (isNodeCoreModule(moduleName)) {
    return { type: 'empty' };
  }

  const effectiveContext = isSingletonModule(moduleName)
    ? { ...context, originModulePath: ROOT_ORIGIN, resolveRequest: resolve }
    : { ...context, resolveRequest: resolve };

  const res = resolve(effectiveContext, moduleName, platform);

  if (res && res.type === 'sourceFile' && res.filePath) {
    const relFromMobile = path.relative(MOBILE_NODE_MODULES, res.filePath);
    if (!relFromMobile.startsWith('..') && !path.isAbsolute(relFromMobile)) {
      const topPkg = relFromMobile.startsWith('@')
        ? relFromMobile.split(path.sep).slice(0, 2).join('/')
        : relFromMobile.split(path.sep)[0];
      if (SINGLETON_PACKAGES.includes(topPkg)) {
        const dedupedPath = path.join(ROOT_NODE_MODULES, relFromMobile);
        if (fs.existsSync(dedupedPath)) {
          return { type: 'sourceFile', filePath: dedupedPath };
        }
      }
    }
  }

  return res;
};

module.exports = config;
