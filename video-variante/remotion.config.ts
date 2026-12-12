import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(96);
Config.setCrf(18);
Config.setOverwriteOutput(true);
Config.setChromiumOpenGlRenderer('angle');
