// Windows only allows 260-character paths, and the C++ build inside node_modules/*/android/.cxx
// goes past that when the project folder is deep ("ninja: error: mkdir(...)"). This puts that
// output in a short folder at the root of the same drive. It does nothing on macOS and Linux.
// The app module also needs Windows long paths turned on and the SDK package "cmake;3.31.6".
const { withProjectBuildGradle } = require('expo/config-plugins');

const MARK = '// with-short-cxx-path';
const BLOCK = `
${MARK}
if (System.getProperty('os.name').toLowerCase().contains('windows')) {
  subprojects { sub ->
    def shorten = {
      sub.androidComponents.finalizeDsl { android ->
        android.externalNativeBuild.cmake.buildStagingDirectory =
            new File(rootDir.toPath().root.toFile(), ".cxx/\${Integer.toHexString(sub.projectDir.path.hashCode())}")
      }
    }
    sub.pluginManager.withPlugin('com.android.application') {
      shorten()
      // The app's own C++ has names longer than 260 characters by themselves. Only ninja 1.12+
      // can write them (with Windows long paths on), and CMake 3.31 is the SDK package with it.
      if (new File(System.getenv('ANDROID_HOME') ?: '', 'cmake/3.31.6').isDirectory()) {
        sub.androidComponents.finalizeDsl { android -> android.externalNativeBuild.cmake.version = '3.31.6' }
      }
    }
    sub.pluginManager.withPlugin('com.android.library') { shorten() }
  }
}
`;

module.exports = (config) =>
  withProjectBuildGradle(config, (mod) => {
    // Before the "apply plugin" lines: those already configure the app.
    if (!mod.modResults.contents.includes(MARK)) {
      mod.modResults.contents = mod.modResults.contents.replace(/^apply plugin/m, () => `${BLOCK}\napply plugin`);
    }
    return mod;
  });
