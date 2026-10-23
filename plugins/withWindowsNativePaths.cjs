const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = config => withAppBuildGradle(config, mod => {
  const marker = '// Cinewave Windows C++ paths';
  if (mod.modResults.contents.includes(marker)) {
    mod.modResults.contents = mod.modResults.contents.replace(/CMAKE_OBJECT_PATH_MAX=\d+/g, 'CMAKE_OBJECT_PATH_MAX=240');
    return mod;
  }
  if (mod.modResults.language !== 'groovy') throw new Error('Cinewave native path plugin requires a Groovy app build file.');
  const settings = `android {
    ${marker}
    if (System.getProperty("os.name").toLowerCase().contains("windows")) {
        defaultConfig {
            externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=240" } }
        }
        externalNativeBuild {
            cmake { buildStagingDirectory file(System.getenv("CINEWAVE_CXX_DIR") ?: "\u0024{rootDir}/../.native-cxx") }
        }
    }
`;
  if (!mod.modResults.contents.includes('android {')) throw new Error('Android build block was not found.');
  mod.modResults.contents = mod.modResults.contents.replace('android {', settings);
  return mod;
});
