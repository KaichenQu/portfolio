/**
 * A picture alone in a page, so a phone shows it at its natural size to pan and pinch. An SVG
 * opened by itself has no viewport setting and is shrunk back to the screen. `title` is markup.
 */
export const zoomPage = (title: string, picture: string, style = "") =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>body{margin:0}img,svg{display:block;max-width:none}${style}</style>${picture}`;
