# RPG Maker MZ PixiJS V8

Runs an RPG Maker MZ game on PixiJS 8.

This repository does not contain the RPG Maker MZ core scripts or assets. You
need your own copy of RPG Maker MZ.

## PixiJS library

`js/libs/pixi.js` is the official PixiJS bundle with two changes:

- Its classes are constructor functions, because the core scripts create their
  objects with calls such as `PIXI.Sprite.call(this, texture)`.
- It has the few PixiJS 5 names that the core scripts use while they load. See
  `tools/pixi-shim.js`.

On its own it does not run a game.

To build it again, for example after changing the `pixi.js` version in
`package.json`:

```
npm install
npm run build
npm test
```

## License

[MPL-2.0](LICENSE). PixiJS is under the [MIT License](js/libs/pixi.LICENSE.txt).
