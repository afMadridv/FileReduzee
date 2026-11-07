import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
// Gradientes y sombras suaves: más calidad de JPEG intermedio evita bandas.
Config.setJpegQuality(92);
