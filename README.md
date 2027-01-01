# RPG Maker MZ PixiJS V8

Runs an RPG Maker MZ game on PixiJS 8.

This repository does not contain the RPG Maker MZ core scripts or assets. You
need your own copy of RPG Maker MZ.

It is made for version 1.10.0 of the core scripts.

## Install

1. Make a copy of your project, or at least of its `js` folder.
2. Copy `js/libs/pixi.js` from this repository over the one in your project.
3. Copy `js/plugins/PixiV8.js` into the `js/plugins` folder of your project.
4. Open the Plugin Manager in RPG Maker MZ, add `PixiV8`, and move it to the
   top of the list.

To go back to PixiJS 5, remove the plugin and restore the `js/libs/pixi.js`
from your copy.

Plugins that use only the core scripts should keep working. Plugins that call
PixiJS directly, for example for their own filters or meshes, must support
PixiJS 8 themselves.

## PixiJS library

`js/libs/pixi.js` is the official PixiJS bundle with two changes:

- Its classes are constructor functions, because the core scripts create their
  objects with calls such as `PIXI.Sprite.call(this, texture)`.
- It has the few PixiJS 5 names that the core scripts use while they load. See
  `tools/pixi-shim.js`.

On its own it does not run a game. It needs the plugin.

To build it again, for example after changing the `pixi.js` version in
`package.json`:

```
npm install
npm run build
npm test
```

## License

[MPL-2.0](LICENSE). PixiJS is under the [MIT License](js/libs/pixi.LICENSE.txt).
