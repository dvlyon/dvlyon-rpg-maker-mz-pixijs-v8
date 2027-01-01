/**
 * Builds js/libs/pixi.js for RPG Maker MZ from the official pixi.js package.
 *
 * The MZ core scripts create their display objects with ES5 constructors, such
 * as `PIXI.Sprite.call(this, texture)`. PixiJS 8 ships native classes, and a
 * native class throws when it is called without `new`. This script turns the
 * classes of the official bundle into constructor functions, which can be
 * called both ways, and adds the few PixiJS 5 names that rmmz_core.js looks up
 * while it loads. Nothing else in PixiJS is changed.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const babel = require("@babel/core");

const pixiDir = path.join(__dirname, "..", "node_modules", "pixi.js");
const version = require(path.join(pixiDir, "package.json")).version;
const input = path.join(pixiDir, "dist", "pixi.min.js");
const output = path.join(__dirname, "..", "js", "libs", "pixi.js");
const shim = path.join(__dirname, "pixi-shim.js");

const result = babel.transformSync(fs.readFileSync(input, "utf8"), {
    babelrc: false,
    configFile: false,
    compact: true,
    comments: false,
    sourceType: "script",
    parserOpts: { strictMode: false },
    assumptions: {
        // Calls the parent constructor on `this` instead of a new object.
        superIsCallableConstructor: true,
        noClassCalls: true
    },
    plugins: ["@babel/plugin-transform-classes"]
});

const banner = [
    "/*!",
    ` * PixiJS - v${version}, built for RPG Maker MZ by tools/build-pixi.js`,
    " *",
    " * PixiJS is licensed under the MIT License.",
    " * http://www.opensource.org/licenses/mit-license",
    " */"
].join("\n");

const code = [banner, result.code, fs.readFileSync(shim, "utf8")].join("\n");

if (/\bclass\s+[\w$]*\s*(extends\b|\{)/.test(result.code)) {
    throw new Error("Some classes were not converted.");
}

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, code);
console.log(`Wrote ${output} (PixiJS ${version}, ${code.length} characters)`);
