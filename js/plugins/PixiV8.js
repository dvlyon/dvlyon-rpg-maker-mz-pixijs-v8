//=============================================================================
// RPG Maker MZ - PixiJS 8 Renderer
//=============================================================================

/*:
 * @target MZ
 * @plugindesc Runs the game on PixiJS 8.
 * @author dvlyon
 * @url https://github.com/dvlyon/dvlyon-rpg-maker-mz-pixijs-v8
 *
 * @help PixiV8.js
 *
 * This plugin adapts the RPG Maker MZ core scripts (1.10.0) to PixiJS 8.
 *
 * It needs the PixiJS 8 build that comes with it in js/libs/pixi.js.
 * Put it at the top of the plugin list, above every other plugin.
 *
 * Plugins that call PixiJS directly must support PixiJS 8 themselves.
 *
 * It does not provide plugin commands.
 */

(() => {
    "use strict";

    if (!PIXI.VERSION || !PIXI.VERSION.startsWith("8.")) {
        throw new Error("PixiV8.js needs the PixiJS 8 build of js/libs/pixi.js.");
    }

    //-------------------------------------------------------------------------
    // Container
    //
    // PixiJS 5 called updateTransform on every visible object before rendering
    // it, and the core scripts rely on that. PixiJS 8 does not, so we do it
    // ourselves. See prepareToRender.

    const _Container_updateTransform = PIXI.Container.prototype.updateTransform;
    PIXI.Container.prototype.updateTransform = function(options) {
        return options ? _Container_updateTransform.call(this, options) : this;
    };

    Object.defineProperty(PIXI.Container.prototype, "worldVisible", {
        get: function() {
            for (let item = this; item; item = item.parent) {
                if (!item.visible) {
                    return false;
                }
            }
            return true;
        },
        configurable: true
    });

    function prepareToRender(container) {
        if (!container.visible) {
            return;
        }
        container.updateTransform();
        releaseDestroyedSource(container);
        for (const child of container.children) {
            prepareToRender(child);
        }
    }

    function releaseDestroyedSource(container) {
        const texture = container.texture;
        if (texture && texture.source && texture.source.destroyed) {
            clearTexture(texture);
        }
    }

    function markStructureAsChanged(container) {
        const renderGroup = container.renderGroup || container.parentRenderGroup;
        if (renderGroup) {
            renderGroup.structureDidChange = true;
        }
    }

    // [Note] PixiJS 8 uses "origin" as a transform property. In the core
    //   scripts it is the scroll position.
    function defineScrollOrigin(prototype) {
        Object.defineProperty(prototype, "origin", {
            value: null,
            writable: true,
            configurable: true
        });
    }

    //-------------------------------------------------------------------------
    // BitmapSource
    //
    // The texture source for Bitmap. PixiJS 8 uploads a source each time
    // update is called. A bitmap is often drawn to many times in a frame, so
    // we upload it once, just before rendering.

    const dirtySources = new Set();

    class BitmapSource extends PIXI.ImageSource {
        update() {
            dirtySources.add(this);
        }

        upload() {
            super.update();
        }

        destroy() {
            dirtySources.delete(this);
            super.destroy();
        }
    }

    function uploadDirtySources() {
        for (const source of dirtySources) {
            source.upload();
        }
        dirtySources.clear();
    }

    //-------------------------------------------------------------------------
    // Texture functions

    const emptySource = new PIXI.TextureSource({ width: 1, height: 1 });

    function createEmptyTexture() {
        return new PIXI.Texture({
            source: emptySource,
            frame: new Rectangle(),
            dynamic: true
        });
    }

    function clearTexture(texture) {
        setTexture(texture, emptySource, new Rectangle());
    }

    function setTexture(texture, source, frame) {
        if (texture.source !== source) {
            texture.source = source;
        }
        texture.frame.copyFrom(frame);
        texture.orig.width = frame.width;
        texture.orig.height = frame.height;
        texture.update();
    }

    //-------------------------------------------------------------------------
    // Graphics

    let pixiApp = null;

    // [Note] The initialization of PixiJS 8 is asynchronous, so we finish it
    //   before the core scripts start.
    async function createPixiApp() {
        const app = new PIXI.Application();
        await app.init({
            preference: "webgl",
            width: 816,
            height: 624,
            autoStart: false,
            accessibilityOptions: { activateOnTab: false },
            eventFeatures: {
                move: false,
                globalMove: false,
                click: false,
                wheel: false
            }
        });
        if (app.renderer.type !== PIXI.RendererType.WEBGL) {
            throw new Error("WebGL is not available.");
        }
        app.ticker.remove(app.render, app);
        app.render = renderApp;
        return app;
    }

    function renderApp() {
        prepareStage(this.stage);
        this.renderer.render({ container: this.stage });
    }

    function prepareStage(stage) {
        prepareToRender(stage);
        uploadDirtySources();
        resetRendererState();
    }

    // [Note] Effekseer shares the WebGL context and changes its state when it
    //   loads effects, so PixiJS must not trust the state it remembers.
    function resetRendererState() {
        if (Graphics.effekseer) {
            const renderer = Graphics.app.renderer;
            renderer.gl.disable(renderer.gl.STENCIL_TEST);
            renderer.resetState();
        }
    }

    const _SceneManager_run = SceneManager.run;
    SceneManager.run = async function(sceneClass) {
        try {
            pixiApp = await createPixiApp();
        } catch (e) {
            console.error(e);
        }
        _SceneManager_run.call(this, sceneClass);
    };

    Graphics._createCanvas = function() {
        this._canvas = pixiApp ? pixiApp.canvas : document.createElement("canvas");
        this._canvas.id = "gameCanvas";
        this._updateCanvas();
        document.body.appendChild(this._canvas);
    };

    Graphics._createPixiApp = function() {
        this._app = pixiApp;
        if (this._app) {
            this._app.ticker.add(ticker => this._onTick(ticker.deltaTime));
        }
    };

    //-------------------------------------------------------------------------
    // Bitmap

    Bitmap.snap = function(stage) {
        const width = Graphics.width;
        const height = Graphics.height;
        const bitmap = new Bitmap(width, height);
        if (stage) {
            const renderer = Graphics.app.renderer;
            const renderTexture = PIXI.RenderTexture.create({ width, height });
            prepareStage(stage);
            renderer.render({
                container: stage,
                target: renderTexture,
                clearColor: [0, 0, 0, 0]
            });
            const canvas = renderer.extract.canvas(renderTexture);
            bitmap.context.drawImage(canvas, 0, 0);
            canvas.width = 0;
            canvas.height = 0;
            renderTexture.destroy(true);
        }
        bitmap.baseTexture.update();
        return bitmap;
    };

    const _Bitmap_resize = Bitmap.prototype.resize;
    Bitmap.prototype.resize = function() {
        _Bitmap_resize.apply(this, arguments);
        this.baseTexture.resize(this.canvas.width, this.canvas.height);
    };

    Bitmap.prototype._createBaseTexture = function(source) {
        this._baseTexture = new BitmapSource({ resource: source });
        this._updateScaleMode();
    };

    Bitmap.prototype._updateScaleMode = function() {
        if (this._baseTexture) {
            this._baseTexture.scaleMode = this._smooth ? "linear" : "nearest";
        }
    };

    // This bitmap was created before the plugin was loaded.
    ImageManager._emptyBitmap = new Bitmap(1, 1);

    //-------------------------------------------------------------------------
    // Sprite

    const blendModeNames = ["normal", "add", "multiply", "screen"];

    function blendModeName(blendMode) {
        if (typeof blendMode === "string") {
            return blendMode;
        }
        return blendModeNames[blendMode] || "normal";
    }

    const containerBlendMode = Object.getOwnPropertyDescriptor(
        PIXI.Container.prototype,
        "blendMode"
    );

    Sprite.prototype.initialize = function(bitmap) {
        PIXI.Sprite.call(this, createEmptyTexture());
        delete this.label; // It hides Sprite_Gauge.prototype.label.
        this.allowChildren = true;
        this.spriteId = Sprite._counter++;
        this._bitmap = bitmap;
        this._frame = new Rectangle();
        this._hue = 0;
        this._blendColor = [0, 0, 0, 0];
        this._colorTone = [0, 0, 0, 0];
        this._colorFilter = null;
        this._hidden = false;
        this.blendMode = 0;
        this._onBitmapChange();
    };

    // [Note] PixiJS 8 passes the blend mode on to the children unless they have
    //   their own. Setting it on every sprite prevents that.
    Object.defineProperty(Sprite.prototype, "blendMode", {
        get: function() {
            return this._blendMode;
        },
        set: function(value) {
            if (this._blendMode !== value) {
                this._blendMode = value;
                containerBlendMode.set.call(this, blendModeName(value));
            }
            if (this._colorFilter) {
                this._colorFilter.blendMode = blendModeName(value);
            }
        },
        configurable: true
    });

    const _Sprite_onBitmapChange = Sprite.prototype._onBitmapChange;
    Sprite.prototype._onBitmapChange = function() {
        _Sprite_onBitmapChange.call(this);
        if (!this._bitmap) {
            clearTexture(this.texture);
        }
    };

    // The part of the frame that is outside the bitmap is not displayed. The
    // pivot keeps the rest in place.
    Sprite.prototype._refresh = function() {
        const source = this._bitmap ? this._bitmap.baseTexture : null;
        if (!this.texture) {
            return;
        }
        const width = source ? source.width : 0;
        const height = source ? source.height : 0;
        const left = Math.floor(this._frame.x);
        const top = Math.floor(this._frame.y);
        const right = left + Math.floor(this._frame.width);
        const bottom = top + Math.floor(this._frame.height);
        const x = left.clamp(0, width);
        const y = top.clamp(0, height);
        const w = right.clamp(x, width) - x;
        const h = bottom.clamp(y, height) - y;
        this.pivot.set(left - x, top - y);
        if (source) {
            setTexture(this.texture, source, new Rectangle(x, y, w, h));
        }
    };

    Sprite.prototype._createColorFilter = function() {
        this._colorFilter = new ColorFilter();
        this.filters = [...(this.filters || []), this._colorFilter];
    };

    //-------------------------------------------------------------------------
    // Tilemap

    defineScrollOrigin(Tilemap.prototype);

    Tilemap.prototype._updateBitmaps = function() {
        if (this._needsBitmapsUpdate && this.isReady()) {
            this._lowerLayer.setBitmaps(this._bitmaps);
            this._upperLayer.setBitmaps(this._bitmaps);
            this._needsBitmapsUpdate = false;
            this._needsRepaint = true;
        }
    };

    // [Note] The order of the children is part of the structure that PixiJS 8
    //   caches, so we must tell it about changes.
    Tilemap.prototype._sortChildren = function() {
        const children = this.children;
        for (let i = 1; i < children.length; i++) {
            if (this._compareChildOrder(children[i - 1], children[i]) > 0) {
                children.sort(this._compareChildOrder.bind(this));
                markStructureAsChanged(this);
                break;
            }
        }
    };

    //-------------------------------------------------------------------------
    // Tilemap.Layer
    //
    // Each layer draws its tiles with one mesh. The mesh reads the tileset
    // images directly.

    Tilemap.Layer.MAX_TILESETS = 9;

    Tilemap.Layer.prototype.initialize = function() {
        PIXI.Container.call(this);
        this._elements = [];
        this._bitmaps = [];
        this._needsVertexUpdate = false;
        this._createMesh();
    };

    Tilemap.Layer.prototype.destroy = function() {
        const geometry = this._geometry;
        const shader = this._shader;
        this._bitmaps = [];
        this._mesh = null;
        this._geometry = null;
        this._shader = null;
        PIXI.Container.prototype.destroy.call(this, { children: true });
        if (geometry) {
            geometry.destroy(true);
            shader.destroy();
        }
    };

    Tilemap.Layer.prototype.setBitmaps = function(bitmaps) {
        this._bitmaps = bitmaps.slice(0, Tilemap.Layer.MAX_TILESETS);
    };

    Tilemap.Layer.prototype.isReady = function() {
        return (
            this._bitmaps.length > 0 &&
            this._bitmaps.every(bitmap => bitmap && bitmap.isReady())
        );
    };

    Tilemap.Layer.prototype.updateTransform = function() {
        this._updateTilesets();
        if (this._needsVertexUpdate) {
            this._updateVertexBuffer();
            this._needsVertexUpdate = false;
        }
    };

    Tilemap.Layer.prototype._createMesh = function() {
        const usage = PIXI.BufferUsage.COPY_DST;
        const stride = Tilemap.Layer.VERTEX_STRIDE;
        const buffer = new PIXI.Buffer({
            data: new Float32Array(stride / 4),
            usage: PIXI.BufferUsage.VERTEX | usage
        });
        const indexBuffer = new PIXI.Buffer({
            data: new Uint32Array(6),
            usage: PIXI.BufferUsage.INDEX | usage
        });
        const attribute = (format, offset) => {
            return { buffer, format, stride, offset: offset * 4 };
        };
        this._vertexBuffer = buffer;
        this._indexBuffer = indexBuffer;
        this._geometry = new PIXI.Geometry({
            attributes: {
                aTextureId: attribute("float32", 0),
                aFrame: attribute("float32x4", 1),
                aSource: attribute("float32x2", 5),
                aPosition: attribute("float32x2", 7)
            },
            indexBuffer
        });
        // [Note] PixiJS would go through all the vertices to get the bounds.
        this._tileBounds = new PIXI.Bounds(0, 0, 0, 0);
        Object.defineProperty(this._geometry, "bounds", {
            get: () => this._tileBounds
        });
        this._shader = this._createShader();
        this._mesh = new PIXI.Mesh({
            geometry: this._geometry,
            shader: this._shader
        });
        this._mesh.visible = false;
        this.addChild(this._mesh);
    };

    Tilemap.Layer.prototype._createShader = function() {
        const resources = {};
        for (let i = 0; i < Tilemap.Layer.MAX_TILESETS; i++) {
            resources["uTileset" + i] = emptySource;
        }
        return new PIXI.Shader({
            glProgram: PIXI.GlProgram.from({
                vertex: this._vertexSrc(),
                fragment: this._fragmentSrc(),
                name: "rpg-tilemap"
            }),
            resources
        });
    };

    Tilemap.Layer.prototype._vertexSrc = function() {
        return `#version 300 es
            in float aTextureId;
            in vec4 aFrame;
            in vec2 aSource;
            in vec2 aPosition;
            uniform mat3 uProjectionMatrix;
            uniform mat3 uWorldTransformMatrix;
            uniform vec4 uWorldColorAlpha;
            uniform mat3 uTransformMatrix;
            uniform vec4 uColor;
            out vec4 vFrame;
            out vec2 vTextureCoord;
            out vec4 vColor;
            flat out int vTextureId;
            void main(void) {
                mat3 matrix = uProjectionMatrix * uWorldTransformMatrix;
                vec3 position = matrix * uTransformMatrix * vec3(aPosition, 1.0);
                gl_Position = vec4(position.xy, 0.0, 1.0);
                vFrame = aFrame;
                vTextureCoord = aSource;
                vTextureId = int(aTextureId);
                vColor = uColor * uWorldColorAlpha;
            }`;
    };

    Tilemap.Layer.prototype._fragmentSrc = function() {
        const ids = [...Array(Tilemap.Layer.MAX_TILESETS).keys()];
        const samplers = ids.map(i => `uniform sampler2D uTileset${i};`);
        const branches = ids.map(
            i => `else if (vTextureId == ${i}) { color = getTile(uTileset${i}); }`
        );
        return `#version 300 es
            in vec4 vFrame;
            in vec2 vTextureCoord;
            in vec4 vColor;
            flat in int vTextureId;
            ${samplers.join("\n")}
            out vec4 finalColor;
            vec4 getTile(sampler2D tileset) {
                ivec2 point = ivec2(clamp(vTextureCoord, vFrame.xy, vFrame.zw));
                if (any(greaterThanEqual(point, textureSize(tileset, 0)))) {
                    return vec4(0.0);
                }
                return texelFetch(tileset, point, 0);
            }
            void main(void) {
                vec4 color = vec4(0.0);
                if (vTextureId < 0) { color = vec4(0.0, 0.0, 0.0, 0.5); }
                ${branches.join("\n")}
                finalColor = color * vColor;
            }`;
    };

    Tilemap.Layer.prototype._updateTilesets = function() {
        const resources = this._shader.resources;
        for (let i = 0; i < Tilemap.Layer.MAX_TILESETS; i++) {
            const bitmap = this._bitmaps[i];
            const source = (bitmap && bitmap.baseTexture) || emptySource;
            if (resources["uTileset" + i] !== source) {
                resources["uTileset" + i] = source;
            }
        }
    };

    Tilemap.Layer.prototype._updateIndexBuffer = function() {
        const numElements = this._elements.length;
        const indexArray = new Uint32Array(numElements * 6);
        for (let i = 0; i < numElements; i++) {
            indexArray.set([0, 1, 2, 0, 2, 3].map(n => i * 4 + n), i * 6);
        }
        this._indexBuffer.data = indexArray;
    };

    Tilemap.Layer.prototype._updateVertexBuffer = function() {
        const numElements = this._elements.length;
        this._mesh.visible = numElements > 0;
        if (numElements === 0) {
            return;
        }
        const required = numElements * Tilemap.Layer.VERTEX_STRIDE;
        const vertexArray = new Float32Array(required);
        const bounds = this._tileBounds;
        let index = 0;
        bounds.clear();
        for (const [setNumber, sx, sy, dx, dy, w, h] of this._elements) {
            for (const [cx, cy] of [[0, 0], [w, 0], [w, h], [0, h]]) {
                vertexArray[index++] = setNumber;
                vertexArray[index++] = sx + 0.5;
                vertexArray[index++] = sy + 0.5;
                vertexArray[index++] = sx + w - 0.5;
                vertexArray[index++] = sy + h - 0.5;
                vertexArray[index++] = sx + cx;
                vertexArray[index++] = sy + cy;
                vertexArray[index++] = dx + cx;
                vertexArray[index++] = dy + cy;
            }
            bounds.addFrame(dx, dy, dx + w, dy + h);
        }
        this._vertexBuffer.data = vertexArray;
        if (this._indexBuffer.data.length !== numElements * 6) {
            this._updateIndexBuffer();
        }
        this._mesh.onViewUpdate();
    };

    //-------------------------------------------------------------------------
    // TilingSprite

    defineScrollOrigin(TilingSprite.prototype);

    TilingSprite.prototype.initialize = function(bitmap) {
        PIXI.TilingSprite.call(this, {
            texture: createEmptyTexture(),
            width: 0,
            height: 0
        });
        this.allowChildren = true;
        this._bitmap = bitmap;
        this._frame = new Rectangle();

        this.origin = new Point();
        this._onBitmapChange();
    };

    const _TilingSprite_move = TilingSprite.prototype.move;
    TilingSprite.prototype.move = function() {
        _TilingSprite_move.apply(this, arguments);
        this.onViewUpdate();
    };

    const _TilingSprite_onBitmapChange = TilingSprite.prototype._onBitmapChange;
    TilingSprite.prototype._onBitmapChange = function() {
        _TilingSprite_onBitmapChange.call(this);
        if (!this._bitmap) {
            clearTexture(this.texture);
        }
    };

    TilingSprite.prototype._onBitmapLoad = function() {
        this._refresh();
    };

    TilingSprite.prototype._refresh = function() {
        if (this.texture && this._bitmap && this._bitmap.baseTexture) {
            const frame = this._frame.clone();
            if (frame.width === 0 && frame.height === 0) {
                frame.width = this._bitmap.width;
                frame.height = this._bitmap.height;
            }
            setTexture(this.texture, this._bitmap.baseTexture, frame);
        }
    };

    //-------------------------------------------------------------------------
    // ScreenSprite

    // [Note] PixiJS 8 still has the PixiJS 5 drawing functions, but it does not
    //   fill a shape until endFill is called, and setColor does not call it.
    const _ScreenSprite_setColor = ScreenSprite.prototype.setColor;
    ScreenSprite.prototype.setColor = function() {
        const last = [this._red, this._green, this._blue].join();
        _ScreenSprite_setColor.apply(this, arguments);
        if ([this._red, this._green, this._blue].join() !== last) {
            this._graphics.endFill();
        }
    };

    //-------------------------------------------------------------------------
    // Window

    defineScrollOrigin(Window.prototype);

    // [Note] The filter area is in local coordinates in PixiJS 8.
    Window.prototype._updateFilterArea = function() {
        const filterArea = this._clientArea.filterArea;
        filterArea.x = this.origin.x;
        filterArea.y = this.origin.y;
        filterArea.width = this.innerWidth;
        filterArea.height = this.innerHeight;
    };

    //-------------------------------------------------------------------------
    // WindowLayer
    //
    // A window hides the parts of the windows behind it, even where it is
    // transparent. We mask those parts with the shapes of the windows in front.

    WindowLayer.prototype.updateTransform = function() {
        const shapes = [];
        for (const win of this.children.filter(child => child._isWindow).reverse()) {
            win.renderable = win.openness > 0;
            if (win.visible && win.renderable) {
                const shape = this._windowShape(win);
                this._updateWindowMask(win, shape, shapes);
                shapes.push(shape);
            }
        }
        this._moveWindowsToBack();
    };

    WindowLayer.prototype._windowShape = function(win) {
        const height = (win.height * win.openness) / 255;
        const y = win.y + (win.height - height) / 2;
        return new Rectangle(win.x, y, win.width, height);
    };

    WindowLayer.prototype._updateWindowMask = function(win, shape, shapesInFront) {
        const overlaps = shapesInFront.filter(
            other =>
                other.x < shape.x + shape.width &&
                shape.x < other.x + other.width &&
                other.y < shape.y + shape.height &&
                shape.y < other.y + other.height
        );
        const key = overlaps
            .map(r => [r.x - win.x, r.y - win.y, r.width, r.height].join())
            .join(";");
        if (key === (win._pixiMaskKey || "")) {
            return;
        }
        win._pixiMaskKey = key;
        if (!key) {
            // PixiJS displays the graphics again when it is not a mask.
            win._pixiMask.clear();
            win.mask = null;
            return;
        }
        if (!win._pixiMask) {
            win._pixiMask = new PIXI.Graphics();
            win.addChild(win._pixiMask);
        }
        win._pixiMask.clear();
        for (const r of overlaps) {
            win._pixiMask.rect(r.x - win.x, r.y - win.y, r.width, r.height);
            win._pixiMask.fill(0xffffff);
        }
        win.setMask({ mask: win._pixiMask, inverse: true });
    };

    // Children that are not windows are displayed in front of the windows.
    WindowLayer.prototype._moveWindowsToBack = function() {
        for (const child of this.children) {
            if (!child._isWindow && child.zIndex === 0) {
                child.zIndex = 1;
                this.sortableChildren = true;
            }
        }
    };

    //-------------------------------------------------------------------------
    // ColorFilter

    ColorFilter.prototype.initialize = function() {
        PIXI.Filter.call(this, {
            glProgram: PIXI.GlProgram.from({
                vertex: PIXI.defaultFilterVert,
                fragment: this._fragmentSrc(),
                name: "rpg-color-filter"
            }),
            resources: {
                colorUniforms: {
                    hue: { value: 0, type: "f32" },
                    colorTone: { value: [0, 0, 0, 0], type: "vec4<f32>" },
                    blendColor: { value: [0, 0, 0, 0], type: "vec4<f32>" },
                    brightness: { value: 255, type: "f32" }
                }
            }
        });
        this.uniforms = this.resources.colorUniforms.uniforms;
    };

    // The shader in the core scripts is written for WebGL 1.
    const _ColorFilter_fragmentSrc = ColorFilter.prototype._fragmentSrc;
    ColorFilter.prototype._fragmentSrc = function() {
        const src = _ColorFilter_fragmentSrc.call(this);
        return src
            .replace("varying vec2 vTextureCoord;", "in vec2 vTextureCoord;out vec4 finalColor;")
            .replace(/\buSampler\b/g, "uTexture")
            .replace(/\btexture2D\b/g, "texture")
            .replace(/\bsample\b/g, "texel")
            .replace(/\bgl_FragColor\b/g, "finalColor");
    };

    //-------------------------------------------------------------------------
    // Sprite_Animation

    const _Sprite_Animation_initialize = Sprite_Animation.prototype.initialize;
    Sprite_Animation.prototype.initialize = function() {
        _Sprite_Animation_initialize.apply(this, arguments);
        this.renderPipeId = "customRender";
        this.batched = false;
    };

    // Called by PixiJS 8 when it is this object's turn to be drawn.
    Sprite_Animation.prototype.render = function(renderer) {
        this._render({ gl: renderer.gl, view: renderer.canvas, pixi: renderer });
    };

    Sprite_Animation.prototype.resetViewport = function(renderer) {
        const viewport = renderer.pixi.renderTarget.adaptor._viewPortCache;
        const { x, y, width, height } = viewport;
        renderer.gl.viewport(x, y, width, height);
    };

    Sprite_Animation.prototype.onBeforeRender = function(renderer) {
        renderer.pixi.geometry.resetState();
    };

    // [Note] We cannot use renderer.resetState here because it would also
    //   forget the render target that is in use.
    Sprite_Animation.prototype.onAfterRender = function(renderer) {
        const { texture, geometry, buffer, state, shader } = renderer.pixi;
        for (const system of [texture, geometry, buffer, state, shader]) {
            system.resetState();
        }
    };

    //-------------------------------------------------------------------------
    // Spriteset_Base

    Spriteset_Base.prototype.createBaseFilters = function() {
        this._baseColorFilter = new ColorFilter();
        this._baseSprite.filters = [this._baseColorFilter];
    };

    Spriteset_Base.prototype.createOverallFilters = function() {
        this._overallColorFilter = new ColorFilter();
        this.filters = [this._overallColorFilter];
    };

    //-------------------------------------------------------------------------
    // Blurred backgrounds
    //
    // PixiJS 8 blurs in the transparent area around the screen, which darkens
    // the edges of the background unless the edge pixels are repeated.

    for (const sceneClass of [Scene_MenuBase, Spriteset_Battle]) {
        const _createBackground = sceneClass.prototype.createBackground;
        sceneClass.prototype.createBackground = function() {
            _createBackground.call(this);
            this._backgroundFilter.repeatEdgePixels = true;
        };
    }
})();
