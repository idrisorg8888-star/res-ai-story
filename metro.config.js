const { getDefaultConfig } = require('expo/metro-config');
const { resolve } = require('metro-resolver');
const { builtinModules } = require('module');
const fs = require('fs');
const path = require('path');

const projectRoot = __dirname;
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

const ROOT_ORIGIN = path.join(projectRoot, 'App.js');
const MOBILE_NODE_MODULES = path.join(projectRoot, 'mobile', 'node_modules');
const ROOT_NODE_MODULES = path.join(projectRoot, 'node_modules');

config.watchFolders = [
  path.resolve(projectRoot, 'mobile'),
  path.resolve(projectRoot, 'packages', 'core'),
];

config.resolver.nodeModulesPaths = [
  ROOT_NODE_MODULES,
  MOBILE_NODE_MODULES,
];

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // 1. Block Node.js core modules (including subpaths like fs/promises, path/posix, node:fs) & Electron
  if (isNodeCoreModule(moduleName)) {
    return { type: 'empty' };
  }

  // 2. Force singleton React / React Native / Expo packages to resolve strictly from root node_modules
  //    so Metro never bundles two copies (which triggers "[runtime not ready]: TypeError: property is not writable").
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
