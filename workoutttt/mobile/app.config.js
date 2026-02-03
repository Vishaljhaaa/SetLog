module.exports = {
  name: 'LogSets',
  slug: 'mobile',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  splash: {
    image: './assets/splash-icon.png',
    resizeMode: 'contain',
    backgroundColor: '#05070D'
  },
  updates: {
    fallbackToCacheTimeout: 0
  },
  assetBundlePatterns: ['**/*'],
  ios: {
    supportsTablet: true
  },
  android: {
    package: 'com.anonymous.mobile'
  },
  extra: {
    eas: {
      projectId: 'local'
    }
  },
  experiments: {
    unstable_newArchitecture: false
  }
};
