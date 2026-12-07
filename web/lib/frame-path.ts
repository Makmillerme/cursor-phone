const MARKER = "/api/frame/";

export function framePath(target: string) {
  const resolved = new URL(target);
  if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
    throw new Error("Можна відкрити лише http або https");
  }
  const proto = resolved.protocol.slice(0, -1);
  return `${MARKER}${proto}/${resolved.host}${resolved.pathname}${resolved.search}${resolved.hash}`;
}

export function targetFromProxyUrl(proxyUrl: string) {
  const url = new URL(proxyUrl);
  const rest = url.pathname.startsWith(MARKER) ? url.pathname.slice(MARKER.length) : "";
  const slash = rest.indexOf("/");
  if (slash <= 0) throw new Error("Невірна адреса");
  const proto = rest.slice(0, slash);
  if (proto !== "http" && proto !== "https") throw new Error("Можна відкрити лише http або https");
  const after = rest.slice(slash + 1);
  const hostEnd = after.indexOf("/");
  const host = hostEnd === -1 ? after : after.slice(0, hostEnd);
  const path = hostEnd === -1 ? "/" : after.slice(hostEnd);
  if (!host || host.includes("@") || /\s/.test(host)) throw new Error("Невірний хост");
  return new URL(`${proto}://${host}${path}${url.search}`);
}

export function proxied(value: string, page: string) {
  const trimmed = value.trim();
  if (!trimmed || /^(?:data:|blob:|mailto:|javascript:|#)/i.test(trimmed)) return trimmed;
  if (trimmed.includes(MARKER)) return trimmed;
  const schemeRelative = trimmed.startsWith("//");
  const absolute = /^https?:\/\//i.test(trimmed);
  const rooted = trimmed.startsWith("/");
  if (!schemeRelative && !absolute && !rooted) return trimmed;
  try {
    const resolved = schemeRelative ? new URL(`https:${trimmed}`) : new URL(trimmed, page);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return trimmed;
    return framePath(resolved.toString());
  } catch {
    return trimmed;
  }
}

function realUrl(value: string, page: string) {
  if (!value || /^(?:data:|blob:|mailto:|javascript:|#)/i.test(value.trim())) return null;
  try {
    const raw = value.trim().startsWith("//") ? `https:${value.trim()}` : value.trim();
    const resolved = new URL(raw, page);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

export function rewriteSrcset(value: string, page: string) {
  return value
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return part;
      const space = trimmed.search(/\s/);
      const url = space === -1 ? trimmed : trimmed.slice(0, space);
      const rest = space === -1 ? "" : trimmed.slice(space);
      return `${proxied(url, page)}${rest}`;
    })
    .join(", ");
}

const URL_ATTR = /^(?:href|src|action|poster|formaction|cite|data-src|data-srcset|srcset|data|xlink:href)$/i;

function rewriteAttrs(attrs: string, page: string, tag: string) {
  return attrs.replace(
    /\s([^\s=/>]+)\s*=\s*(["'])(.*?)\2/gi,
    (match, name: string, quote: string, value: string) => {
      const key = name.toLowerCase();
      if (key === "integrity") return "";
      if (key === "srcset" || key === "data-srcset") {
        return ` ${name}=${quote}${rewriteSrcset(value, page)}${quote}`;
      }
      if (!URL_ATTR.test(key)) return match;
      const embedded = tag === "iframe" || tag === "embed" || tag === "frame";
      if (embedded && (key === "src" || key === "data")) {
        const real = realUrl(value, page);
        if (!real) return match;
        return ` ${name}=${quote}${real}${quote}`;
      }
      const next = proxied(value, page);
      let browse = "";
      if ((tag === "a" || tag === "area") && key === "href") {
        const real = realUrl(value, page);
        if (real) browse = ` data-browse=${quote}${real.replace(/["']/g, "")}${quote}`;
      }
      if (next === value && !browse) return match;
      return ` ${name}=${quote}${next}${quote}${browse}`;
    },
  );
}

function rewriteTag(tag: string, page: string) {
  return tag.replace(/^<([^\s/>]+)([^>]*)>$/i, (_, name: string, attrs: string) => {
    return `<${name}${rewriteAttrs(attrs, page, name.toLowerCase())}>`;
  });
}

export function rewriteCss(css: string, page: string) {
  return css
    .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, quote: string, value: string) => {
      const next = proxied(value.trim(), page);
      if (next === value.trim()) return match;
      return `url(${quote}${next}${quote})`;
    })
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (match, quote: string, value: string) => {
      const next = proxied(value.trim(), page);
      if (next === value.trim()) return match;
      return `@import ${quote}${next}${quote}`;
    });
}

function pageBase(html: string, page: string) {
  const match = html.match(/<base\b[^>]*href\s*=\s*(["'])(.*?)\1/i);
  if (!match) return page;
  try {
    return new URL(match[2], page).toString();
  } catch {
    return page;
  }
}

function clientBootstrap(page: string) {
  const encoded = JSON.stringify(page).replace(/</g, "\\u003c");
  return `<script>(function(){
var PAGE=${encoded};
function path(abs){
  var url=new URL(abs);
  return location.origin+"/api/frame/"+url.protocol.replace(":","")+"/"+url.host+url.pathname+url.search+url.hash;
}
function proxied(value){
  if(value==null) return value;
  var raw=String(value).trim();
  if(!raw||/^(data:|blob:|mailto:|javascript:|#)/i.test(raw)) return raw;
  if(raw.indexOf("/api/frame/")!==-1) return raw;
  var scheme=raw.slice(0,2)==="//";
  var absUrl=/^https?:\\/\\//i.test(raw);
  var rooted=raw.charAt(0)==="/";
  if(!scheme&&!absUrl&&!rooted) return raw;
  try{
    var abs=scheme?new URL("https:"+raw).href:new URL(raw,PAGE).href;
    if(!/^https?:/i.test(abs)) return raw;
    return path(abs);
  }catch(e){return raw;}
}
function proxiedSrcset(value){
  return String(value).split(",").map(function(part){
    var trimmed=part.trim();
    var space=trimmed.search(/\\s/);
    var url=space===-1?trimmed:trimmed.slice(0,space);
    var rest=space===-1?"":trimmed.slice(space);
    return proxied(url)+rest;
  }).join(", ");
}
function hook(ctor,prop,mapper){
  if(!ctor) return;
  var desc=Object.getOwnPropertyDescriptor(ctor.prototype,prop);
  if(!desc||!desc.set||!desc.get) return;
  Object.defineProperty(ctor.prototype,prop,{configurable:true,enumerable:desc.enumerable,get:function(){return desc.get.call(this);},set:function(value){desc.set.call(this,(mapper||proxied)(value));}});
}
hook(window.HTMLImageElement,"src");
hook(window.HTMLScriptElement,"src");
hook(window.HTMLLinkElement,"href");
hook(window.HTMLMediaElement,"src");
hook(window.HTMLSourceElement,"src");
hook(window.HTMLSourceElement,"srcset",proxiedSrcset);
hook(window.HTMLImageElement,"srcset",proxiedSrcset);
hook(window.HTMLEmbedElement,"src");
hook(window.HTMLObjectElement,"data");
hook(window.HTMLAnchorElement,"href");
hook(window.HTMLFormElement,"action");
hook(window.HTMLVideoElement,"poster");
if(window.HTMLIFrameElement){
  hook(window.HTMLIFrameElement,"src",function(value){try{return new URL(String(value),PAGE).href;}catch(e){return value;}});
}
var setAttribute=Element.prototype.setAttribute;
Element.prototype.setAttribute=function(name,value){
  var key=String(name).toLowerCase();
  var tag=this.tagName||"";
  if((tag==="IFRAME"||tag==="EMBED"||tag==="FRAME")&&(key==="src"||key==="data")){
    try{value=new URL(String(value),PAGE).href;}catch(e){}
  } else if(key==="srcset"||key==="data-srcset") value=proxiedSrcset(value);
  else if(/^(href|src|action|poster|formaction|cite|data-src|data)$/.test(key)) value=proxied(value);
  return setAttribute.call(this,name,value);
};
var open=XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open=function(method,url){
  var args=[method,proxied(url)].concat([].slice.call(arguments,2));
  return open.apply(this,args);
};
var origFetch=window.fetch;
window.fetch=function(input,init){
  if(typeof input==="string"||input instanceof URL) return origFetch.call(this,proxied(String(input)),init);
  if(input&&typeof input.url==="string"){
    try{return origFetch.call(this,new Request(proxied(input.url),input),init);}catch(e){}
  }
  return origFetch.call(this,input,init);
};
if(navigator.serviceWorker){
  navigator.serviceWorker.register=function(){return Promise.reject(new Error("disabled"));};
}
var push=history.pushState;
history.pushState=function(state,title,url){
  if(url==null) return push.call(this,state,title,url);
  return push.call(this,state,title,proxied(String(url)));
};
var replace=history.replaceState;
history.replaceState=function(state,title,url){
  if(url==null) return replace.call(this,state,title,url);
  return replace.call(this,state,title,proxied(String(url)));
};
document.addEventListener("click",function(event){
  if(event.defaultPrevented) return;
  var node=event.target;
  while(node&&node.tagName!=="A"&&node.tagName!=="AREA") node=node.parentElement;
  if(!node) return;
  var target=node.getAttribute("data-browse");
  if(!target) return;
  event.preventDefault();
  parent.postMessage({type:"cursor-phone-browse",url:target},location.origin);
});
})();</script>`;
}

export function rewriteSvg(svg: string, page: string) {
  const withCss = svg.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (block, body: string) =>
    block.replace(body, () => rewriteCss(body, page)),
  );
  return withCss.replace(
    /\s(?:href|xlink:href|src)\s*=\s*(["'])(.*?)\1/gi,
    (match, quote: string, value: string) => {
      const next = proxied(value, page);
      if (next === value) return match;
      const attr = match.slice(0, match.indexOf(quote));
      return `${attr}${quote}${next}${quote}`;
    },
  );
}

export function rewriteHtml(html: string, page: string) {
  const base = pageBase(html, page);
  let next = html.replace(/<base\b[^>]*>/gi, "");
  next = next.replace(/<meta\b[^>]*http-equiv\s*=\s*(["'])content-security-policy\1[^>]*>/gi, "");
  next = next.replace(/<meta\b[^>]*content\s*=\s*(["'])[^"']*content-security-policy[^"']*\1[^>]*>/gi, "");
  const kept: string[] = [];
  const hold = (value: string) => {
    kept.push(value);
    return `%%PHBLOCK${kept.length - 1}%%`;
  };
  next = next.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (block) =>
    hold(block.replace(/<script\b([^>]*)>/i, (_, attrs: string) => `<script${rewriteAttrs(attrs, base, "script")}>`)),
  );
  next = next.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, (block) =>
    hold(
      block.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/i, (_, attrs: string, body: string) => {
        return `<style${rewriteAttrs(attrs, base, "style")}>${rewriteCss(body, base)}</style>`;
      }),
    ),
  );
  next = next.replace(/<[a-zA-Z][\w:-]*\b[^>]*>/g, (tag) => rewriteTag(tag, base));
  next = next.replace(/%%PHBLOCK(\d+)%%/g, (_, index: string) => kept[Number(index)] ?? "");
  const boot = clientBootstrap(base);
  if (/<head[^>]*>/i.test(next)) return next.replace(/<head[^>]*>/i, (match) => `${match}${boot}`);
  return `${boot}${next}`;
}

export function youtubeEmbed(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return /^[\w-]{6,}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host !== "youtube.com" && host !== "m.youtube.com" && host !== "youtube-nocookie.com" && host !== "music.youtube.com") {
    return null;
  }
  const embed = url.pathname.match(/^\/embed\/([\w-]{6,})/);
  if (embed) return `https://www.youtube-nocookie.com/embed/${embed[1]}`;
  const shorts = url.pathname.match(/^\/shorts\/([\w-]{6,})/);
  if (shorts) return `https://www.youtube-nocookie.com/embed/${shorts[1]}`;
  const watch = url.searchParams.get("v") ?? "";
  if (url.pathname === "/watch" && /^[\w-]{6,}$/.test(watch)) {
    return `https://www.youtube-nocookie.com/embed/${watch}`;
  }
  return null;
}

export function youtubeCatalog(value: string) {
  if (youtubeEmbed(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const host = url.hostname.replace(/^www\./, "");
  return host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com";
}

export function allowsEmbed(xfo: string | null, csp: string | null, origin: string) {
  const frame = (xfo ?? "").toLowerCase();
  if (frame.includes("deny") || frame.includes("sameorigin")) return false;
  const match = (csp ?? "").match(/frame-ancestors\s+([^;]+)/i);
  if (!match) return true;
  const sources = match[1].toLowerCase().split(/\s+/).filter(Boolean);
  if (sources.includes("'none'")) return false;
  if (sources.includes("*")) return true;
  let host = "";
  try {
    host = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  return sources.some((source) => source.includes(host));
}
