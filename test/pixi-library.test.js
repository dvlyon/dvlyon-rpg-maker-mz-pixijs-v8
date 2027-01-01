"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const file = path.join(__dirname, "..", "js", "libs", "pixi.js");
const pixiVersion = require("../package.json").devDependencies["pixi.js"];

function loadPixi() {
    const context = vm.createContext({
        console,
        setTimeout,
        clearTimeout,
        performance,
        URL,
        navigator: { userAgent: "" },
        document: { baseURI: "http://localhost/" }
    });
    context.window = context.self = context;
    vm.runInContext(fs.readFileSync(file, "utf8"), context);
    return vm.runInContext("PIXI", context);
}

test("is the PixiJS version in package.json", () => {
    assert.strictEqual(loadPixi().VERSION, pixiVersion);
});

test("has the PixiJS 5 names that the core scripts need while they load", () => {
    const PIXI = loadPixi();
    assert.strictEqual(typeof PIXI.BaseTexture, "function");
    assert.strictEqual(typeof PIXI.ObjectRenderer, "function");
    assert.strictEqual(typeof PIXI.Renderer.registerPlugin, "function");
    assert.strictEqual(PIXI.BLEND_MODES.SCREEN, 3);
    assert.strictEqual(typeof PIXI.filters.AlphaFilter, "function");
    assert.strictEqual(typeof PIXI.filters.BlurFilter, "function");
});

test("lets ES5 constructors extend the classes", () => {
    const PIXI = loadPixi();
    for (const name of ["Container", "Sprite", "TilingSprite", "Filter"]) {
        const base = PIXI[name];
        const Child = function(options) {
            base.call(this, options);
        };
        Child.prototype = Object.create(base.prototype);
        const child = new Child({});
        assert.ok(child instanceof base, name);
    }
});

test("lets a subclass define methods called name", () => {
    const PIXI = loadPixi();
    const prototype = Object.create(PIXI.Container.prototype);
    prototype.name = () => "name";
    assert.strictEqual(prototype.name(), "name");
});
