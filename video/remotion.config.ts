import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setCrf(17);
Config.setOverwriteOutput(true);
// The 3D scenes need a real GPU context; software GL renders them 20x slower.
Config.setChromiumOpenGlRenderer('angle');
