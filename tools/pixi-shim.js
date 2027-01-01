// PixiJS 5 names that rmmz_core.js needs while it loads, before any plugin can
// run. js/plugins/PixiV8.js replaces the code that uses them.
(() => {
    PIXI.BaseTexture = function() {};
    PIXI.ObjectRenderer = function() {};
    PIXI.Renderer = { registerPlugin: () => {} };
    PIXI.BLEND_MODES = { NORMAL: 0, ADD: 1, MULTIPLY: 2, SCREEN: 3 };
    PIXI.filters = {
        AlphaFilter: PIXI.AlphaFilter,
        // The legacy mode blurs as PixiJS 5 did.
        BlurFilter: function(strength = 8, quality = 4, resolution = 1, kernelSize = 5) {
            return new PIXI.BlurFilter({
                strength,
                quality,
                resolution,
                kernelSize,
                legacy: true
            });
        }
    };
    // PixiJS 8 has an accessor here. Sprite_Name and Window_NameEdit define a
    // method with this name, which the accessor would swallow.
    Object.defineProperty(PIXI.Container.prototype, "name", {
        value: null,
        writable: true,
        configurable: true
    });
})();
