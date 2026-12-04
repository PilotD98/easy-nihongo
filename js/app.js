/* App entry point. Registering the language pack must come first: everything
   in core/ reads it. The shared boot sequence lives in core/boot.js. */
import './lang/pack.js';
import { boot } from '../core/boot.js';

boot();
