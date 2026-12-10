'use strict';
// Video-only recorder adapter; no fonts, images or cached layers are used.
module.exports = { atlasById: () => null, markBadAtlas: () => {}, badAtlas: new Set(), rampList: {}, imageById: new Map(), layerById: new Map() };
